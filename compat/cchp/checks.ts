/**
 * Independent CCHP compatibility checks:
 * - Baseline integrity & architectural boundary verification
 * - Decimal half-even precision / underflow / overflow / FX audit (1e10 USD, 1e6 multiplier)
 * - (provider, region, offering) variant key collision detection
 * - Dual-side capacity bounds audit (Website 48 MiB & Go 128 MiB + entity limits)
 * - Non-blocking open-vocab T24 compatibility classification
 * - Charge alias scale conversion audit (incl. 1000x maps -> google_maps_grounding)
 */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import Decimal from "decimal.js";
import { getNodeValue, type ParseError, parseTree, printParseErrorCode } from "jsonc-parser";

import {
  CCHP_BASELINE_COUNTS,
  CCHP_CAPABILITIES,
  CCHP_CAPACITY_BOUNDS,
  CCHP_CHARGE_ALIASES,
  CCHP_DECIMAL_LIMITS,
  COMPANION_ENT_BILLING_TABLES,
  ENT_MODEL_FIELDS,
  GO_CHARGE_UNIT_PAIRS,
  GO_CPT_MODEL_FIELDS,
  GO_PRICE_UNITS,
  GO_PROTOCOLS,
  GO_STATIC_CHARGE_KEYS,
  GO_TRIGGERS,
  MODEL_COMPATIBILITY_FIELDS,
  NESTED_TYPE_SPECS,
  WEBSITE_CHARGE_KEYS,
  WEBSITE_MISSING_PRICE_UNITS,
  WEBSITE_MISSING_PROTOCOLS,
  WEBSITE_MISSING_TRIGGERS,
  WEBSITE_ONLY_PRICING_MODEL_FIELDS,
  WEBSITE_PRICE_UNITS,
  WEBSITE_PRICING_MODEL_FIELDS,
  WEBSITE_PROTOCOLS,
  WEBSITE_TRACK_TRIGGERS,
} from "./baseline.ts";

const HighPrecisionDecimal = Decimal.clone({
  precision: 64,
  rounding: Decimal.ROUND_HALF_EVEN,
});

const MAX_INT64_DECIMAL = new HighPrecisionDecimal(CCHP_DECIMAL_LIMITS.maxSignedInt64);
const STRICT_DECIMAL_RE = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/;

function formatPlainDecimal(value: Decimal): string {
  if (value.isZero()) {
    return "0";
  }
  const fixed = value.toFixed();
  if (!fixed.includes(".")) {
    return fixed;
  }
  const trimmed = fixed.replace(/\.?0+$/, "");
  return trimmed === "-0" || trimmed === "" ? "0" : trimmed;
}

export type DecimalAuditKind = "usd_price" | "multiplier";

export interface DecimalAuditOptions {
  readonly currency?: string;
}

export interface DecimalAuditResult {
  readonly kind: DecimalAuditKind;
  readonly scale: number;
  readonly exact: string;
  readonly rounded: string;
  readonly scaledInt64: string | null;
  readonly precisionLoss: boolean;
  readonly nonZeroRoundedToZero: boolean;
  readonly overflow: boolean;
  readonly requiresFx: boolean;
  readonly currency: string | null;
}

/**
 * Audits a raw decimal string against CCHP Go fixed-point parsing rules (`cpt/decimal.go`):
 * - `usd_price`: 1e10 (10 fractional decimals), ROUND_HALF_EVEN, non-negative signed int64
 * - `multiplier`: 1e6 PPM (6 fractional decimals), ROUND_HALF_EVEN, non-negative signed int64
 *
 * NEVER mutates source data.
 */
export function auditDecimalPrecision(
  rawDecimal: string,
  kind: DecimalAuditKind,
  options?: DecimalAuditOptions,
): DecimalAuditResult {
  if (!STRICT_DECIMAL_RE.test(rawDecimal)) {
    throw new Error(
      `Invalid decimal literal '${rawDecimal}': expected plain base-10 decimal string without whitespace or scientific notation`,
    );
  }

  const scale =
    kind === "usd_price"
      ? CCHP_DECIMAL_LIMITS.usdScaleDecimals
      : CCHP_DECIMAL_LIMITS.multiplierScaleDecimals;
  const scaleFactor = new HighPrecisionDecimal(10).pow(scale);
  const value = new HighPrecisionDecimal(rawDecimal);
  const scaled = value.times(scaleFactor);
  const roundedScaled = scaled.toDecimalPlaces(0, Decimal.ROUND_HALF_EVEN);
  const roundedValue = roundedScaled.div(scaleFactor);

  const exact = formatPlainDecimal(value);
  const rounded = formatPlainDecimal(roundedValue);
  const precisionLoss = !roundedValue.equals(value);
  const nonZeroRoundedToZero = !value.isZero() && roundedScaled.isZero();
  const overflow = value.isNegative() || roundedScaled.gt(MAX_INT64_DECIMAL);

  const normalizedCurrency =
    options?.currency !== undefined ? options.currency.trim().toUpperCase() : null;
  const requiresFx =
    kind === "usd_price" && normalizedCurrency !== null && normalizedCurrency !== "USD";

  return {
    kind,
    scale,
    exact,
    rounded,
    scaledInt64: overflow ? null : roundedScaled.toFixed(0),
    precisionLoss,
    nonZeroRoundedToZero,
    overflow,
    requiresFx,
    currency: normalizedCurrency,
  };
}

export interface VariantKeyEntry {
  readonly provider: string;
  readonly region?: string;
  readonly offering?: string;
  readonly processingScope?: string;
  readonly label: string;
}

export interface VariantKeyCollision {
  readonly variantKey: string;
  readonly provider: string;
  readonly region: string;
  readonly offering: string;
  readonly entries: readonly VariantKeyEntry[];
  readonly processingScopes: readonly string[];
  readonly reason: string;
}

export interface InvalidVariantKeyIssue {
  readonly label: string;
  readonly field: "provider" | "region" | "offering";
  readonly value: string;
  readonly reason: string;
}

export interface VariantCollisionAuditResult {
  readonly ok: boolean;
  readonly hasCollisions: boolean;
  readonly totalEntries: number;
  readonly uniqueKeys: number;
  readonly collisions: readonly VariantKeyCollision[];
  readonly invalidKeys: readonly InvalidVariantKeyIssue[];
}

export function buildCchpVariantKey(entry: {
  readonly provider: string;
  readonly region?: string;
  readonly offering?: string;
}): string {
  return `${entry.provider}|${entry.region ?? ""}|${entry.offering ?? ""}`;
}

/**
 * Detects collisions on Go CPT's 3-tuple `Variant.Key()` (`provider|region|offering`),
 * e.g. when Frankfurt `global` vs `eu` processing-scope rows share the same
 * `(provider, region, offering)` tuple.
 */
export function detectVariantKeyCollisions(
  entries: readonly VariantKeyEntry[],
): VariantCollisionAuditResult {
  const byKey = new Map<string, VariantKeyEntry[]>();
  const invalidKeys: InvalidVariantKeyIssue[] = [];

  for (const entry of entries) {
    const components: Array<readonly ["provider" | "region" | "offering", string]> = [
      ["provider", entry.provider],
      ["region", entry.region ?? ""],
      ["offering", entry.offering ?? ""],
    ];

    for (const [field, value] of components) {
      if (field === "provider" && value.trim() === "") {
        invalidKeys.push({
          label: entry.label,
          field,
          value,
          reason: "provider must be non-empty",
        });
      }
      if (value !== value.trim()) {
        invalidKeys.push({
          label: entry.label,
          field,
          value,
          reason: `${field} must not have leading or trailing whitespace`,
        });
      }
      if (value.includes("|")) {
        invalidKeys.push({
          label: entry.label,
          field,
          value,
          reason: `${field} must not contain '|' delimiter`,
        });
      }
    }

    const key = buildCchpVariantKey(entry);
    const group = byKey.get(key);
    if (group) {
      group.push(entry);
    } else {
      byKey.set(key, [entry]);
    }
  }

  const collisions: VariantKeyCollision[] = [];
  for (const [variantKey, group] of byKey.entries()) {
    if (group.length > 1) {
      const first = group[0];
      if (!first) continue;
      const scopes = Array.from(
        new Set(
          group
            .map((item) => item.processingScope)
            .filter((scope): scope is string => typeof scope === "string" && scope.length > 0),
        ),
      ).sort();

      const scopeHint =
        scopes.length > 1
          ? ` Colliding entries have distinct processing scopes (${scopes.join(", ")}) that CCHP Variant.Key() cannot separate without an explicit offering discriminator.`
          : "";

      collisions.push({
        variantKey,
        provider: first.provider,
        region: first.region ?? "",
        offering: first.offering ?? "",
        entries: group,
        processingScopes: scopes,
        reason: `Multiple pricing variants (${group.map((g) => g.label).join(", ")}) collide on CCHP Variant.Key() '${variantKey}'.${scopeHint}`,
      });
    }
  }

  return {
    ok: collisions.length === 0 && invalidKeys.length === 0,
    hasCollisions: collisions.length > 0,
    totalEntries: entries.length,
    uniqueKeys: byKey.size,
    collisions,
    invalidKeys,
  };
}

export interface CapacityStats {
  readonly models?: number;
  readonly resources?: number;
  readonly maxVariantsPerModel?: number;
  readonly maxAliasesPerModel?: number;
  readonly maxAliasBytes?: number;
  readonly maxTracksPerVariant?: number;
  readonly maxTriggersPerTrack?: number;
  readonly maxTierBindings?: number;
  readonly maxTriggerGroupsPerTierBinding?: number;
  readonly maxHeaderPatternBytes?: number;
  readonly maxScheduleWindows?: number;
  readonly tableBytes?: number;
}

export interface CapacityViolation {
  readonly metric: string;
  readonly scope: "both" | "website" | "go";
  readonly actual: number;
  readonly limit: number;
  readonly message: string;
}

export interface CapacityAuditResult {
  readonly ok: boolean;
  readonly websiteOk: boolean;
  readonly goOk: boolean;
  readonly violations: readonly CapacityViolation[];
}

/**
 * Checks entity and payload size statistics against BOTH Website (48 MiB) and Go (128 MiB)
 * bounds independently so producer/consumer asymmetry is never masked.
 */
export function auditCapacityBounds(stats: CapacityStats): CapacityAuditResult {
  const violations: CapacityViolation[] = [];

  const sharedChecks: Array<readonly [string, number | undefined, number]> = [
    ["models", stats.models, CCHP_CAPACITY_BOUNDS.maxModels],
    ["resources", stats.resources, CCHP_CAPACITY_BOUNDS.maxResources],
    ["maxVariantsPerModel", stats.maxVariantsPerModel, CCHP_CAPACITY_BOUNDS.maxVariantsPerModel],
    ["maxAliasesPerModel", stats.maxAliasesPerModel, CCHP_CAPACITY_BOUNDS.maxAliasesPerModel],
    ["maxAliasBytes", stats.maxAliasBytes, CCHP_CAPACITY_BOUNDS.maxAliasBytes],
    ["maxTracksPerVariant", stats.maxTracksPerVariant, CCHP_CAPACITY_BOUNDS.maxTracksPerVariant],
    ["maxTriggersPerTrack", stats.maxTriggersPerTrack, CCHP_CAPACITY_BOUNDS.maxTriggersPerTrack],
    ["maxTierBindings", stats.maxTierBindings, CCHP_CAPACITY_BOUNDS.maxTierBindings],
    [
      "maxTriggerGroupsPerTierBinding",
      stats.maxTriggerGroupsPerTierBinding,
      CCHP_CAPACITY_BOUNDS.maxTriggerGroupsPerTierBinding,
    ],
    [
      "maxHeaderPatternBytes",
      stats.maxHeaderPatternBytes,
      CCHP_CAPACITY_BOUNDS.maxHeaderPatternBytes,
    ],
    ["maxScheduleWindows", stats.maxScheduleWindows, CCHP_CAPACITY_BOUNDS.maxScheduleWindows],
  ];

  for (const [metric, actual, limit] of sharedChecks) {
    if (actual !== undefined && actual > limit) {
      violations.push({
        metric,
        scope: "both",
        actual,
        limit,
        message: `${metric} (${actual}) exceeds CCHP limit (${limit})`,
      });
    }
  }

  if (stats.tableBytes !== undefined) {
    if (stats.tableBytes > CCHP_CAPACITY_BOUNDS.websiteMaxBytes) {
      violations.push({
        metric: "tableBytes",
        scope: "website",
        actual: stats.tableBytes,
        limit: CCHP_CAPACITY_BOUNDS.websiteMaxBytes,
        message: `tableBytes (${stats.tableBytes}) exceeds Website 48 MiB limit (${CCHP_CAPACITY_BOUNDS.websiteMaxBytes})`,
      });
    }
    if (stats.tableBytes > CCHP_CAPACITY_BOUNDS.goMaxBytes) {
      violations.push({
        metric: "tableBytes",
        scope: "go",
        actual: stats.tableBytes,
        limit: CCHP_CAPACITY_BOUNDS.goMaxBytes,
        message: `tableBytes (${stats.tableBytes}) exceeds Go 128 MiB limit (${CCHP_CAPACITY_BOUNDS.goMaxBytes})`,
      });
    }
  }

  const websiteOk = violations.every((v) => v.scope !== "website" && v.scope !== "both");
  const goOk = violations.every((v) => v.scope !== "go" && v.scope !== "both");

  return {
    ok: violations.length === 0,
    websiteOk,
    goOk,
    violations,
  };
}

export type VocabSupportStatus = "supported_both" | "supported_go_only" | "unmapped_in_cchp_v1";

export type AuditedVocabDomain =
  | "price-units"
  | "features"
  | "protocols"
  | "triggers"
  | "charge-keys";

export interface VocabTermCompatibility {
  readonly domain: AuditedVocabDomain;
  readonly code: string;
  readonly key: string | null;
  readonly file: string;
  readonly status: VocabSupportStatus;
}

export interface VocabDomainReport {
  readonly domain: AuditedVocabDomain;
  readonly directoryPresent: boolean;
  readonly totalTerms: number;
  readonly supportedBoth: readonly string[];
  readonly supportedGoOnly: readonly string[];
  readonly unmappedInCchpV1: readonly string[];
  readonly missingFromOpenVocab: readonly string[];
  readonly terms: readonly VocabTermCompatibility[];
}

export interface VocabCompatibilityReport {
  readonly nonBlocking: true;
  readonly rootDir: string;
  readonly domains: Record<AuditedVocabDomain, VocabDomainReport>;
  readonly totals: {
    readonly totalTerms: number;
    readonly supportedBoth: number;
    readonly supportedGoOnly: number;
    readonly unmappedInCchpV1: number;
  };
  readonly parseErrors: readonly { readonly file: string; readonly message: string }[];
}

function collectJsoncFilesRecursive(dir: string): string[] {
  const results: string[] = [];
  const entries = readdirSync(dir).sort();
  for (const name of entries) {
    const full = join(dir, name);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      results.push(...collectJsoncFilesRecursive(full));
    } else if (stat.isFile() && name.endsWith(".jsonc")) {
      results.push(full);
    }
  }
  return results;
}

const DOMAIN_BASELINE_SETS: Record<
  AuditedVocabDomain,
  { readonly go: ReadonlySet<string>; readonly website: ReadonlySet<string> }
> = {
  "price-units": {
    go: new Set<string>(GO_PRICE_UNITS),
    website: new Set<string>(WEBSITE_PRICE_UNITS),
  },
  features: {
    go: new Set<string>(CCHP_CAPABILITIES),
    website: new Set<string>(CCHP_CAPABILITIES),
  },
  protocols: {
    go: new Set<string>(GO_PROTOCOLS),
    website: new Set<string>(WEBSITE_PROTOCOLS),
  },
  triggers: {
    go: new Set<string>(GO_TRIGGERS),
    website: new Set<string>(WEBSITE_TRACK_TRIGGERS),
  },
  "charge-keys": {
    go: new Set<string>(GO_STATIC_CHARGE_KEYS),
    website: new Set<string>(WEBSITE_CHARGE_KEYS),
  },
};

const AUDITED_VOCAB_DOMAINS: readonly AuditedVocabDomain[] = [
  "price-units",
  "features",
  "protocols",
  "triggers",
  "charge-keys",
];

/**
 * Reads open-vocab `.jsonc` files under `rootDir/vocab/<domain>/` using `jsonc-parser`
 * and classifies each term into `supported_both | supported_go_only | unmapped_in_cchp_v1`.
 *
 * Per T24: new valid open-vocab terms NOT yet supported by CCHP v1 are cleanly reported
 * as `unmapped_in_cchp_v1` WITHOUT failing source data!
 */
export function auditVocabCompatibility(rootDir: string): VocabCompatibilityReport {
  const parseErrors: { file: string; message: string }[] = [];
  const domains = {} as Record<AuditedVocabDomain, VocabDomainReport>;

  let totalTerms = 0;
  let totalSupportedBoth = 0;
  let totalSupportedGoOnly = 0;
  let totalUnmapped = 0;

  for (const domain of AUDITED_VOCAB_DOMAINS) {
    const domainDir = join(rootDir, "vocab", domain);
    const baseline = DOMAIN_BASELINE_SETS[domain];
    const directoryPresent = existsSync(domainDir) && statSync(domainDir).isDirectory();
    const terms: VocabTermCompatibility[] = [];
    const seenCodes = new Set<string>();

    if (directoryPresent) {
      const files = collectJsoncFilesRecursive(domainDir);
      for (const filePath of files) {
        const relFile = relative(rootDir, filePath).split("\\").join("/");
        const content = readFileSync(filePath, "utf8");
        const errors: ParseError[] = [];
        const root = parseTree(content, errors, {
          disallowComments: false,
          allowTrailingComma: false,
          allowEmptyContent: false,
        });

        if (errors.length > 0 || !root) {
          const msg =
            errors.length > 0
              ? errors
                  .map((e) => `${printParseErrorCode(e.error)} at offset ${e.offset}`)
                  .join("; ")
              : "empty JSONC document";
          parseErrors.push({ file: relFile, message: msg });
          continue;
        }

        const raw: unknown = getNodeValue(root);
        if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
          parseErrors.push({ file: relFile, message: "expected top-level JSON object" });
          continue;
        }

        const record = raw as Record<string, unknown>;
        const rawCode =
          typeof record.code === "string" && record.code.trim() !== ""
            ? record.code.trim()
            : typeof record.key === "string" && record.key.trim() !== ""
              ? record.key.trim()
              : null;
        const rawKey = typeof record.key === "string" ? record.key.trim() : null;

        if (!rawCode) {
          parseErrors.push({ file: relFile, message: "missing string 'code' (or fallback 'key')" });
          continue;
        }

        seenCodes.add(rawCode);
        const inGo = baseline.go.has(rawCode);
        const inWebsite = baseline.website.has(rawCode);

        let status: VocabSupportStatus;
        if (inGo && inWebsite) {
          status = "supported_both";
        } else if (inGo) {
          status = "supported_go_only";
        } else {
          status = "unmapped_in_cchp_v1";
        }

        terms.push({
          domain,
          code: rawCode,
          key: rawKey,
          file: relFile,
          status,
        });
      }
    }

    const supportedBoth = terms
      .filter((t) => t.status === "supported_both")
      .map((t) => t.code)
      .sort();
    const supportedGoOnly = terms
      .filter((t) => t.status === "supported_go_only")
      .map((t) => t.code)
      .sort();
    const unmappedInCchpV1 = terms
      .filter((t) => t.status === "unmapped_in_cchp_v1")
      .map((t) => t.code)
      .sort();
    const missingFromOpenVocab = [...baseline.go].filter((code) => !seenCodes.has(code)).sort();

    totalTerms += terms.length;
    totalSupportedBoth += supportedBoth.length;
    totalSupportedGoOnly += supportedGoOnly.length;
    totalUnmapped += unmappedInCchpV1.length;

    domains[domain] = {
      domain,
      directoryPresent,
      totalTerms: terms.length,
      supportedBoth,
      supportedGoOnly,
      unmappedInCchpV1,
      missingFromOpenVocab,
      terms,
    };
  }

  return {
    nonBlocking: true,
    rootDir,
    domains,
    totals: {
      totalTerms,
      supportedBoth: totalSupportedBoth,
      supportedGoOnly: totalSupportedGoOnly,
      unmappedInCchpV1: totalUnmapped,
    },
    parseErrors,
  };
}

export interface AliasScaleAuditResult {
  readonly ok: boolean;
  readonly known: boolean;
  readonly alias: string;
  readonly sourceUnit: string;
  readonly providedTargetKey: string;
  readonly providedScale: number;
  readonly expectedTargetKey: string | null;
  readonly expectedTargetUnit: string | null;
  readonly expectedScale: number | null;
  readonly targetKeyMatches: boolean;
  readonly scaleMatches: boolean;
  readonly conversionErrorFactor: number | null;
  readonly convertedSampleUsd: DecimalAuditResult | null;
  readonly message: string;
}

/**
 * Verifies a charge alias conversion against the locked 15 CCHP `knownChargeAliases`
 * (`internal/platform/catalog/billable.go`), catching scale mistakes such as mapping
 * `maps` (`per_request`) -> `google_maps_grounding` (`per_k_calls`) without `scale = 1000`.
 */
export function auditAliasScale(
  alias: string,
  targetKey: string,
  unit: string,
  scale: number,
  samplePriceUsd?: string,
): AliasScaleAuditResult {
  const exactMatch = CCHP_CHARGE_ALIASES.find(
    (item) => item.sourceKey === alias && item.sourceUnit === unit,
  );

  if (!exactMatch) {
    const keyOnlyMatch = CCHP_CHARGE_ALIASES.find((item) => item.sourceKey === alias);
    const message = keyOnlyMatch
      ? `Alias '${alias}' is locked for source unit '${keyOnlyMatch.sourceUnit}', not '${unit}'`
      : `Unknown CCHP charge alias ('${alias}', '${unit}')`;
    return {
      ok: false,
      known: false,
      alias,
      sourceUnit: unit,
      providedTargetKey: targetKey,
      providedScale: scale,
      expectedTargetKey: keyOnlyMatch?.targetKey ?? null,
      expectedTargetUnit: keyOnlyMatch?.targetUnit ?? null,
      expectedScale: keyOnlyMatch?.priceScale ?? null,
      targetKeyMatches: false,
      scaleMatches: false,
      conversionErrorFactor: null,
      convertedSampleUsd: null,
      message,
    };
  }

  const targetKeyMatches = exactMatch.targetKey === targetKey;
  const scaleMatches = exactMatch.priceScale === scale;
  const conversionErrorFactor =
    scale === 0 ? Number.POSITIVE_INFINITY : exactMatch.priceScale / scale;

  let convertedSampleUsd: DecimalAuditResult | null = null;
  if (samplePriceUsd !== undefined) {
    if (!STRICT_DECIMAL_RE.test(samplePriceUsd)) {
      throw new Error(`Invalid samplePriceUsd '${samplePriceUsd}'`);
    }
    const scaled = new HighPrecisionDecimal(samplePriceUsd).times(scale);
    convertedSampleUsd = auditDecimalPrecision(formatPlainDecimal(scaled), "usd_price", {
      currency: "USD",
    });
  }

  const problems: string[] = [];
  if (!targetKeyMatches) {
    problems.push(`expected targetKey '${exactMatch.targetKey}', got '${targetKey}'`);
  }
  if (!scaleMatches) {
    problems.push(
      `expected priceScale ${exactMatch.priceScale} (${exactMatch.sourceUnit} -> ${exactMatch.targetUnit}), got ${scale} (${conversionErrorFactor}x error)`,
    );
  }

  const ok = targetKeyMatches && scaleMatches;
  return {
    ok,
    known: true,
    alias,
    sourceUnit: unit,
    providedTargetKey: targetKey,
    providedScale: scale,
    expectedTargetKey: exactMatch.targetKey,
    expectedTargetUnit: exactMatch.targetUnit,
    expectedScale: exactMatch.priceScale,
    targetKeyMatches,
    scaleMatches,
    conversionErrorFactor: scaleMatches ? 1 : conversionErrorFactor,
    convertedSampleUsd,
    message: ok
      ? `Alias '${alias}' (${unit}) -> '${targetKey}' (${exactMatch.targetUnit}) scale ${scale}x verified`
      : `Alias '${alias}' (${unit}) mismatch: ${problems.join("; ")}`,
  };
}

export interface BaselineIntegrityResult {
  readonly ok: boolean;
  readonly errors: readonly string[];
  readonly counts: {
    readonly websitePricingModelFields: number;
    readonly goCptModelFields: number;
    readonly nestedTypes: number;
    readonly nestedFieldsTotal: number;
    readonly entModelFields: number;
    readonly modelCompatibilityFields: number;
    readonly companionEntTables: number;
    readonly companionEntFieldsTotal: number;
    readonly capabilities: number;
    readonly goProtocols: number;
    readonly websiteProtocols: number;
    readonly goTriggers: number;
    readonly websiteTrackTriggers: number;
    readonly goPriceUnits: number;
    readonly websitePriceUnits: number;
    readonly websiteChargeKeys: number;
    readonly goStaticChargeKeys: number;
    readonly goChargeUnitPairs: number;
    readonly chargeAliases: number;
  };
}

function assertUniqueAndCount(
  label: string,
  values: readonly string[],
  expectedCount: number,
  errors: string[],
): Set<string> {
  const set = new Set<string>();
  for (const v of values) {
    if (set.has(v)) {
      errors.push(`${label}: duplicate entry '${v}'`);
    }
    set.add(v);
  }
  if (set.size !== expectedCount) {
    errors.push(`${label}: expected ${expectedCount} unique entries, got ${set.size}`);
  }
  return set;
}

function assertExactDelta(
  label: string,
  superset: ReadonlySet<string>,
  subset: ReadonlySet<string>,
  expectedDelta: readonly string[],
  errors: string[],
): void {
  const unexpectedInSubset = [...subset].filter((x) => !superset.has(x)).sort();
  if (unexpectedInSubset.length > 0) {
    errors.push(
      `${label}: subset contains unknown items not in superset: ${unexpectedInSubset.join(", ")}`,
    );
  }
  const actualDelta = [...superset].filter((x) => !subset.has(x)).sort();
  const expectedSorted = [...expectedDelta].sort();
  if (
    actualDelta.length !== expectedSorted.length ||
    actualDelta.some((val, idx) => val !== expectedSorted[idx])
  ) {
    errors.push(
      `${label}: expected delta [${expectedSorted.join(", ")}], got [${actualDelta.join(", ")}]`,
    );
  }
}

function scanImports(dir: string, forbiddenPattern: RegExp, label: string, errors: string[]): void {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) {
    return;
  }
  const entries = readdirSync(dir).sort();
  for (const name of entries) {
    const full = join(dir, name);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      scanImports(full, forbiddenPattern, label, errors);
    } else if (stat.isFile() && (name.endsWith(".ts") || name.endsWith(".mts"))) {
      const content = readFileSync(full, "utf8");
      const importLines = content
        .split("\n")
        .filter((line) => /^\s*(?:import|export)\b/.test(line));
      for (const line of importLines) {
        if (forbiddenPattern.test(line)) {
          errors.push(`${label}: forbidden cross-boundary import in ${full}: ${line.trim()}`);
        }
      }
    }
  }
}

/**
 * Verifies every frozen set, count, subset delta, `(charge_key, unit)` pair invariant,
 * 15 alias targets/scales, and architectural isolation (`compat/cchp/` <-> `schemas/`).
 */
export function auditBaselineIntegrity(repoRoot?: string): BaselineIntegrityResult {
  const errors: string[] = [];

  const websiteModelSet = assertUniqueAndCount(
    "WEBSITE_PRICING_MODEL_FIELDS",
    WEBSITE_PRICING_MODEL_FIELDS,
    CCHP_BASELINE_COUNTS.websitePricingModelFields,
    errors,
  );
  const goModelSet = assertUniqueAndCount(
    "GO_CPT_MODEL_FIELDS",
    GO_CPT_MODEL_FIELDS,
    CCHP_BASELINE_COUNTS.goCptModelFields,
    errors,
  );
  assertExactDelta(
    "PricingModel Website vs Go",
    websiteModelSet,
    goModelSet,
    WEBSITE_ONLY_PRICING_MODEL_FIELDS,
    errors,
  );

  // 24 nested types
  const nestedNames = new Set<string>();
  let nestedFieldsTotal = 0;
  for (const spec of NESTED_TYPE_SPECS) {
    if (nestedNames.has(spec.name)) {
      errors.push(`NESTED_TYPE_SPECS: duplicate type '${spec.name}'`);
    }
    nestedNames.add(spec.name);
    const unionSet = new Set(spec.fields);
    if (unionSet.size !== spec.fields.length) {
      errors.push(`NESTED_TYPE_SPECS.${spec.name}: duplicate field in union fields`);
    }
    nestedFieldsTotal += unionSet.size;
    for (const f of spec.goFields) {
      if (!unionSet.has(f)) {
        errors.push(`NESTED_TYPE_SPECS.${spec.name}: goField '${f}' not in union fields`);
      }
    }
    for (const f of spec.websiteFields) {
      if (!unionSet.has(f)) {
        errors.push(`NESTED_TYPE_SPECS.${spec.name}: websiteField '${f}' not in union fields`);
      }
    }
  }
  if (nestedNames.size !== CCHP_BASELINE_COUNTS.nestedTypes) {
    errors.push(
      `NESTED_TYPE_SPECS: expected ${CCHP_BASELINE_COUNTS.nestedTypes} types, got ${nestedNames.size}`,
    );
  }

  assertUniqueAndCount(
    "ENT_MODEL_FIELDS",
    ENT_MODEL_FIELDS,
    CCHP_BASELINE_COUNTS.entModelFields,
    errors,
  );
  assertUniqueAndCount(
    "MODEL_COMPATIBILITY_FIELDS",
    MODEL_COMPATIBILITY_FIELDS,
    CCHP_BASELINE_COUNTS.modelCompatibilityFields,
    errors,
  );

  const companionNames = new Set<string>();
  let companionEntFieldsTotal = 0;
  for (const table of COMPANION_ENT_BILLING_TABLES) {
    if (companionNames.has(table.table)) {
      errors.push(`COMPANION_ENT_BILLING_TABLES: duplicate table '${table.table}'`);
    }
    companionNames.add(table.table);
    const fieldSet = new Set(table.fields);
    if (fieldSet.size !== table.fields.length) {
      errors.push(`COMPANION_ENT_BILLING_TABLES.${table.table}: duplicate field`);
    }
    companionEntFieldsTotal += fieldSet.size;
  }
  if (companionNames.size !== CCHP_BASELINE_COUNTS.companionEntTables) {
    errors.push(
      `COMPANION_ENT_BILLING_TABLES: expected ${CCHP_BASELINE_COUNTS.companionEntTables} tables, got ${companionNames.size}`,
    );
  }

  assertUniqueAndCount(
    "CCHP_CAPABILITIES",
    CCHP_CAPABILITIES,
    CCHP_BASELINE_COUNTS.capabilities,
    errors,
  );

  const goProtoSet = assertUniqueAndCount(
    "GO_PROTOCOLS",
    GO_PROTOCOLS,
    CCHP_BASELINE_COUNTS.goProtocols,
    errors,
  );
  const webProtoSet = assertUniqueAndCount(
    "WEBSITE_PROTOCOLS",
    WEBSITE_PROTOCOLS,
    CCHP_BASELINE_COUNTS.websiteProtocols,
    errors,
  );
  assertExactDelta(
    "Protocols Go vs Website",
    goProtoSet,
    webProtoSet,
    WEBSITE_MISSING_PROTOCOLS,
    errors,
  );

  const goTriggerSet = assertUniqueAndCount(
    "GO_TRIGGERS",
    GO_TRIGGERS,
    CCHP_BASELINE_COUNTS.goTriggers,
    errors,
  );
  const webTriggerSet = assertUniqueAndCount(
    "WEBSITE_TRACK_TRIGGERS",
    WEBSITE_TRACK_TRIGGERS,
    CCHP_BASELINE_COUNTS.websiteTrackTriggers,
    errors,
  );
  assertExactDelta(
    "Triggers Go vs Website",
    goTriggerSet,
    webTriggerSet,
    WEBSITE_MISSING_TRIGGERS,
    errors,
  );

  const goUnitSet = assertUniqueAndCount(
    "GO_PRICE_UNITS",
    GO_PRICE_UNITS,
    CCHP_BASELINE_COUNTS.goPriceUnits,
    errors,
  );
  const webUnitSet = assertUniqueAndCount(
    "WEBSITE_PRICE_UNITS",
    WEBSITE_PRICE_UNITS,
    CCHP_BASELINE_COUNTS.websitePriceUnits,
    errors,
  );
  assertExactDelta(
    "PriceUnits Go vs Website",
    goUnitSet,
    webUnitSet,
    WEBSITE_MISSING_PRICE_UNITS,
    errors,
  );

  const webChargeKeySet = assertUniqueAndCount(
    "WEBSITE_CHARGE_KEYS",
    WEBSITE_CHARGE_KEYS,
    CCHP_BASELINE_COUNTS.websiteChargeKeys,
    errors,
  );
  const goChargeKeySet = assertUniqueAndCount(
    "GO_STATIC_CHARGE_KEYS",
    GO_STATIC_CHARGE_KEYS,
    CCHP_BASELINE_COUNTS.goStaticChargeKeys,
    errors,
  );
  for (const key of webChargeKeySet) {
    if (!goChargeKeySet.has(key)) {
      errors.push(`WEBSITE_CHARGE_KEYS: '${key}' not found in GO_STATIC_CHARGE_KEYS`);
    }
  }

  // Verify 243 (charge_key, unit) pairs
  const pairSet = new Set<string>();
  const keysCoveredByPairs = new Set<string>();
  for (const [key, unit] of GO_CHARGE_UNIT_PAIRS) {
    const sig = `${key}\0${unit}`;
    if (pairSet.has(sig)) {
      errors.push(`GO_CHARGE_UNIT_PAIRS: duplicate pair (${key}, ${unit})`);
    }
    pairSet.add(sig);
    keysCoveredByPairs.add(key);
    if (!goChargeKeySet.has(key)) {
      errors.push(`GO_CHARGE_UNIT_PAIRS: unknown key '${key}'`);
    }
    if (!goUnitSet.has(unit)) {
      errors.push(`GO_CHARGE_UNIT_PAIRS: unknown unit '${unit}'`);
    }
  }
  if (pairSet.size !== CCHP_BASELINE_COUNTS.goChargeUnitPairs) {
    errors.push(
      `GO_CHARGE_UNIT_PAIRS: expected ${CCHP_BASELINE_COUNTS.goChargeUnitPairs} pairs, got ${pairSet.size}`,
    );
  }
  for (const key of goChargeKeySet) {
    if (!keysCoveredByPairs.has(key)) {
      errors.push(`GO_STATIC_CHARGE_KEYS: key '${key}' has zero entries in GO_CHARGE_UNIT_PAIRS`);
    }
  }

  // Verify 15 charge aliases
  const aliasSet = new Set<string>();
  for (const alias of CCHP_CHARGE_ALIASES) {
    const sig = `${alias.sourceKey}\0${alias.sourceUnit}`;
    if (aliasSet.has(sig)) {
      errors.push(`CCHP_CHARGE_ALIASES: duplicate alias (${alias.sourceKey}, ${alias.sourceUnit})`);
    }
    aliasSet.add(sig);
    if (!goUnitSet.has(alias.sourceUnit)) {
      errors.push(`CCHP_CHARGE_ALIASES: unknown sourceUnit '${alias.sourceUnit}'`);
    }
    const targetSig = `${alias.targetKey}\0${alias.targetUnit}`;
    if (!pairSet.has(targetSig)) {
      errors.push(
        `CCHP_CHARGE_ALIASES: alias (${alias.sourceKey}, ${alias.sourceUnit}) targets invalid pair (${alias.targetKey}, ${alias.targetUnit})`,
      );
    }
    if (!Number.isFinite(alias.priceScale) || alias.priceScale <= 0) {
      errors.push(
        `CCHP_CHARGE_ALIASES: invalid priceScale ${alias.priceScale} on '${alias.sourceKey}'`,
      );
    }
  }
  if (aliasSet.size !== CCHP_BASELINE_COUNTS.chargeAliases) {
    errors.push(
      `CCHP_CHARGE_ALIASES: expected ${CCHP_BASELINE_COUNTS.chargeAliases} aliases, got ${aliasSet.size}`,
    );
  }

  // Explicitly lock the 1000x maps -> google_maps_grounding & enterprise_web_search aliases
  const mapsAudit = auditAliasScale("maps", "google_maps_grounding", "per_request", 1000);
  if (!mapsAudit.ok) {
    errors.push(`Locked alias invariant failed: ${mapsAudit.message}`);
  }
  const enterpriseAudit = auditAliasScale(
    "enterprise_web_search",
    "google_search_grounding",
    "per_request",
    1000,
  );
  if (!enterpriseAudit.ok) {
    errors.push(`Locked alias invariant failed: ${enterpriseAudit.message}`);
  }

  // Architectural boundary check
  if (repoRoot) {
    scanImports(
      join(repoRoot, "compat", "cchp"),
      /["'](?:\.\.\/)*schemas(?:\/|["'])/,
      "compat/cchp architectural boundary",
      errors,
    );
    scanImports(
      join(repoRoot, "schemas"),
      /["'](?:\.\.\/)*compat\/cchp(?:\/|["'])/,
      "schemas architectural boundary",
      errors,
    );
  }

  return {
    ok: errors.length === 0,
    errors,
    counts: {
      websitePricingModelFields: WEBSITE_PRICING_MODEL_FIELDS.length,
      goCptModelFields: GO_CPT_MODEL_FIELDS.length,
      nestedTypes: NESTED_TYPE_SPECS.length,
      nestedFieldsTotal,
      entModelFields: ENT_MODEL_FIELDS.length,
      modelCompatibilityFields: MODEL_COMPATIBILITY_FIELDS.length,
      companionEntTables: COMPANION_ENT_BILLING_TABLES.length,
      companionEntFieldsTotal,
      capabilities: CCHP_CAPABILITIES.length,
      goProtocols: GO_PROTOCOLS.length,
      websiteProtocols: WEBSITE_PROTOCOLS.length,
      goTriggers: GO_TRIGGERS.length,
      websiteTrackTriggers: WEBSITE_TRACK_TRIGGERS.length,
      goPriceUnits: GO_PRICE_UNITS.length,
      websitePriceUnits: WEBSITE_PRICE_UNITS.length,
      websiteChargeKeys: WEBSITE_CHARGE_KEYS.length,
      goStaticChargeKeys: GO_STATIC_CHARGE_KEYS.length,
      goChargeUnitPairs: GO_CHARGE_UNIT_PAIRS.length,
      chargeAliases: CCHP_CHARGE_ALIASES.length,
    },
  };
}
