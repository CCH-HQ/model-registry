import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { Glob } from "bun";
import Decimal from "decimal.js";
import type { Icon, Tariff } from "../schemas/index.ts";
import { type ResolveInheritanceOptions, resolveInheritance } from "./inheritance.ts";
import { evaluateLifecycle } from "./lifecycle.ts";
import { findServiceRecord } from "./loader.ts";
import {
  encodeJsonPointer,
  getByJsonPointer,
  type LoadedRecord,
  makeDiagnostic,
  parseFlexibleTimestamp,
  type RegistryCatalog,
  type RuleDiagnostic,
} from "./types.ts";

const Dec = Decimal.clone({ precision: 34, rounding: Decimal.ROUND_HALF_EVEN });

/** Type alias matching external callers expecting `LoadedCatalog`. */
export type LoadedCatalog = RegistryCatalog;

/** Type alias matching external callers expecting `ValidationIssue`. */
export type ValidationIssue = RuleDiagnostic;

export interface DataLintOptions {
  /** Evaluation date/timestamp (ISO date or datetime) for retirement-vs-coverage checks. Defaults to today (UTC YYYY-MM-DD). */
  asOf?: string;
  /** Optional repository root directory; when provided, also runs `lintMarkdownLinks(rootDir)`. */
  rootDir?: string;
  /** Optional pinned predecessor snapshots for inheritance resolution during `descriptionBasis` checks. */
  inheritanceOptions?: ResolveInheritanceOptions;
}

type Quote = NonNullable<Tariff["quotes"][string]>;

const TOKEN_UNIT_RE = /^per_(?:1?[mMkK])_tokens$/i;
const FREE_OR_PROMO_RE =
  /\b(?:free|promo|promotional|beta[_-]?free|complimentary|zero[_-]?cost)\b|免费|限时免费/i;
const DISTINCT_SOURCE_NOTE_RE =
  /\b(?:snapshot|revision|archive|archived|historical|distinct)\b|快照|归档|历史版本/i;

const MARKDOWN_LINT_GLOBS = [
  "README*.md",
  "CONTRIBUTING*.md",
  "AGENTS.md",
  ".github/**/*.md",
  ".github/**/*.yml",
  ".github/**/*.yaml",
  ".agents/skills/**/*.md",
  ".agents/skills/**/*.jsonc",
] as const;

const LOCAL_LINK_PATTERNS: RegExp[] = [
  /file:\/\/\/[^\s)"'`>]+/i,
  /\]\(\s*(?:file:\/\/|\/home\/|\/Users\/|[A-Za-z]:[\\/])[^)]*\)/i,
  /(?:^|[\s"'([=`,])(?:\/home\/[A-Za-z0-9._-]+\/|\/Users\/[A-Za-z0-9._-]+\/|[A-Za-z]:\\[-A-Za-z0-9._\\]+)/,
];

function stripFragment(ref: string): string {
  const hashIdx = ref.indexOf("#");
  return hashIdx >= 0 ? ref.slice(0, hashIdx) : ref;
}

function isCacheReadCharge(key: string): boolean {
  const lower = key.toLowerCase();
  return lower === "cache_read" || lower.startsWith("cache_read_") || lower === "cacheread";
}

function isCacheWriteCharge(key: string): boolean {
  const lower = key.toLowerCase();
  return lower === "cache_write" || lower.startsWith("cache_write_") || lower === "cachewrite";
}

const NON_COMMERCIAL_CHARGE_STATUSES = new Set(["free", "included", "not_applicable", "unknown"]);

function extractNumericCharge(spec: unknown): Decimal | undefined {
  if (typeof spec === "string") {
    try {
      return new Dec(spec);
    } catch {
      return undefined;
    }
  }
  if (spec && typeof spec === "object" && !Array.isArray(spec)) {
    const obj = spec as { price?: unknown; status?: unknown };
    if (typeof obj.status === "string" && NON_COMMERCIAL_CHARGE_STATUSES.has(obj.status)) {
      return undefined;
    }
    if (typeof obj.price === "string") {
      try {
        return new Dec(obj.price);
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

function extractChargeUnit(spec: unknown, fallbackUnit: string): string {
  if (spec && typeof spec === "object" && !Array.isArray(spec)) {
    const u = (spec as { unit?: unknown }).unit;
    if (typeof u === "string" && u.length > 0) {
      return u;
    }
  }
  return fallbackUnit;
}

interface ExtractedRateMap {
  contextLabel: string;
  pointerSegments: string[];
  unit: string;
  charges: Record<string, unknown>;
  /** True when the enclosing rule itself explicitly carries free/promotional semantics. */
  explicitFree: boolean;
}

const VOLUME_BAND_SHORTHAND_KEYS = new Set([
  "input",
  "fresh_input",
  "freshInput",
  "output",
  "cache_read",
  "cacheRead",
  "cache_write",
  "cacheWrite",
  "reasoning",
]);

/**
 * Centralized extraction of all commercial charge tables inside a currency quote:
 * base `charges`, every named `rateTables` entry, `peak`/`offPeak` schedules,
 * `volume` rule bands, and `absolute_replace` modifier tables.
 */
function extractQuoteCommercialRateMaps(
  ccy: string,
  quote: Quote,
  inheritedUnit: string,
): ExtractedRateMap[] {
  const maps: ExtractedRateMap[] = [];
  const quoteUnit = quote.unit ?? inheritedUnit;

  if (quote.charges) {
    maps.push({
      contextLabel: "charges",
      pointerSegments: ["quotes", ccy, "charges"],
      unit: quoteUnit,
      charges: quote.charges as Record<string, unknown>,
      explicitFree: false,
    });
  }
  if (quote.peak) {
    maps.push({
      contextLabel: "peak",
      pointerSegments: ["quotes", ccy, "peak"],
      unit: quoteUnit,
      charges: quote.peak as Record<string, unknown>,
      explicitFree: false,
    });
  }
  if (quote.offPeak) {
    maps.push({
      contextLabel: "offPeak",
      pointerSegments: ["quotes", ccy, "offPeak"],
      unit: quoteUnit,
      charges: quote.offPeak as Record<string, unknown>,
      explicitFree: false,
    });
  }
  if (quote.rateTables) {
    for (const [tableName, tableCharges] of Object.entries(quote.rateTables)) {
      maps.push({
        contextLabel: `rateTables.${tableName}`,
        pointerSegments: ["quotes", ccy, "rateTables", tableName],
        unit: quoteUnit,
        charges: tableCharges as Record<string, unknown>,
        explicitFree: false,
      });
    }
  }
  if (quote.rules) {
    for (const [ruleKey, rule] of Object.entries(quote.rules)) {
      if (rule.kind === "volume") {
        const ruleUnit = rule.unit ?? quoteUnit;
        for (const [bandKey, band] of Object.entries(rule.bands)) {
          const bandObj = band as Record<string, unknown>;
          const bandUnit =
            (typeof bandObj.unit === "string" && bandObj.unit.length > 0
              ? bandObj.unit
              : undefined) ?? ruleUnit;
          if (bandObj.charges && typeof bandObj.charges === "object") {
            maps.push({
              contextLabel: `volume.${ruleKey}.${bandKey}`,
              pointerSegments: ["quotes", ccy, "rules", ruleKey, "bands", bandKey, "charges"],
              unit: bandUnit,
              charges: bandObj.charges as Record<string, unknown>,
              explicitFree: false,
            });
          } else {
            const shorthand: Record<string, unknown> = {};
            for (const [k, v] of Object.entries(bandObj)) {
              if (VOLUME_BAND_SHORTHAND_KEYS.has(k)) {
                shorthand[k] = v;
              }
            }
            if (Object.keys(shorthand).length > 0) {
              maps.push({
                contextLabel: `volume.${ruleKey}.${bandKey}`,
                pointerSegments: ["quotes", ccy, "rules", ruleKey, "bands", bandKey],
                unit: bandUnit,
                charges: shorthand,
                explicitFree: false,
              });
            }
          }
        }
      } else if (
        (rule.kind === "service_tier" ||
          rule.kind === "promotion" ||
          rule.kind === "region_adjustment" ||
          rule.kind === "surcharge") &&
        rule.effect === "absolute_replace" &&
        rule.charges
      ) {
        const ruleNote = "note" in rule && typeof rule.note === "string" ? rule.note : "";
        const ruleExplicitFree =
          (rule.kind === "promotion" && FREE_OR_PROMO_RE.test(rule.name)) ||
          FREE_OR_PROMO_RE.test(ruleNote);
        maps.push({
          contextLabel: `rules.${ruleKey}`,
          pointerSegments: ["quotes", ccy, "rules", ruleKey, "charges"],
          unit: rule.unit ?? quoteUnit,
          charges: rule.charges as Record<string, unknown>,
          explicitFree: ruleExplicitFree,
        });
      }
    }
  }

  return maps;
}

function isPublicTariffQuote(quote: Quote): boolean {
  const status = quote.pricingStatus;
  if (status === "inquiry_only" || status === "not_applicable" || status === "unknown") {
    return false;
  }
  if (status === "free") {
    return true;
  }
  const hasCharges = quote.charges !== undefined && Object.keys(quote.charges).length > 0;
  const hasPeak = quote.peak !== undefined && Object.keys(quote.peak).length > 0;
  const hasOffPeak = quote.offPeak !== undefined && Object.keys(quote.offPeak).length > 0;
  const hasTables = quote.rateTables !== undefined && Object.keys(quote.rateTables).length > 0;
  const hasRules = quote.rules !== undefined && Object.keys(quote.rules).length > 0;
  return hasCharges || hasPeak || hasOffPeak || hasTables || hasRules;
}

function isTariffActiveAt(tariff: Tariff, asOf: string): boolean {
  const asOfParsed = parseFlexibleTimestamp(asOf);
  if (!asOfParsed) {
    return true;
  }
  const term = tariff.term;
  if (!term) {
    return true;
  }
  if (term.effectiveFrom) {
    const fromParsed = parseFlexibleTimestamp(term.effectiveFrom);
    if (fromParsed && fromParsed.earliestPossibleMs > asOfParsed.latestPossibleMs) {
      return false;
    }
  }
  if (term.effectiveUntil) {
    const untilParsed = parseFlexibleTimestamp(term.effectiveUntil);
    if (untilParsed && untilParsed.latestPossibleMs <= asOfParsed.earliestPossibleMs) {
      return false;
    }
  }
  return true;
}

function targetsMatchForReconciliation(
  bindingTarget: string | undefined,
  tariffTarget: string | undefined,
): boolean {
  if (!bindingTarget || !tariffTarget) {
    return false;
  }
  if (bindingTarget === tariffTarget) {
    return true;
  }
  const bHasSnap = bindingTarget.includes("#snapshots/");
  const tHasSnap = tariffTarget.includes("#snapshots/");
  if (bHasSnap && tHasSnap) {
    return false;
  }
  return stripFragment(bindingTarget) === stripFragment(tariffTarget);
}

export function normalizeUrlForDedup(raw: string): string {
  const trimmed = raw.trim();
  try {
    const u = new URL(trimmed);
    const protocol = u.protocol.toLowerCase();
    const hostname = u.hostname.toLowerCase();
    const port =
      (protocol === "https:" && u.port === "443") || (protocol === "http:" && u.port === "80")
        ? ""
        : u.port
          ? `:${u.port}`
          : "";
    const pathname = u.pathname.replace(/\/+$/, "");
    return `${protocol}//${hostname}${port}${pathname}${u.search}${u.hash}`;
  } catch {
    return trimmed.replace(/\/+$/, "");
  }
}

export interface WatchSourceCoverageEntity {
  id: string;
  file: string;
  name: string;
}

export interface WatchSourcesCoverageSummary {
  /** Model vendor orgs (publishing >=1 model/family or holding role `"lab"`) missing `watchSources`. */
  missingVendorOrgs: WatchSourceCoverageEntity[];
  /** API providers (`providers/<ns>/<id>/provider.jsonc`) missing `watchSources`. */
  missingProviders: WatchSourceCoverageEntity[];
  /** Total model vendor orgs counted in the catalog. */
  totalVendorOrgs: number;
  /** Vendor orgs that define at least one `watchSources` entry. */
  coveredVendorOrgs: number;
  /** Total API providers counted in the catalog. */
  totalProviders: number;
  /** Providers that define at least one `watchSources` entry. */
  coveredProviders: number;
  /** Total `watchSources` URL entries across all orgs and providers. */
  totalWatchSourceUrls: number;
}

/**
 * Audit `watchSources` coverage across model vendor organizations (any org publishing
 * >=1 model or family, or holding role `"lab"`) and all API providers.
 */
export function findVendorsMissingWatchSources(
  catalog: RegistryCatalog,
): WatchSourcesCoverageSummary {
  const vendorOrgIds = new Set<string>();
  for (const modelRec of catalog.models.values()) {
    const pub =
      modelRec.data.publisher ?? catalog.families.get(modelRec.data.family)?.data.publisher;
    if (pub) {
      vendorOrgIds.add(pub);
    }
  }
  for (const familyRec of catalog.families.values()) {
    vendorOrgIds.add(familyRec.data.publisher);
  }
  for (const [orgId, orgRec] of catalog.orgs.entries()) {
    if (orgRec.data.roles.includes("lab")) {
      vendorOrgIds.add(orgId);
    }
  }

  const missingVendorOrgs: WatchSourceCoverageEntity[] = [];
  let totalVendorOrgs = 0;
  let coveredVendorOrgs = 0;
  let totalWatchSourceUrls = 0;

  for (const [orgId, orgRec] of catalog.orgs.entries()) {
    const count = orgRec.data.watchSources?.length ?? 0;
    totalWatchSourceUrls += count;
    if (!vendorOrgIds.has(orgId)) {
      continue;
    }
    totalVendorOrgs += 1;
    if (count > 0) {
      coveredVendorOrgs += 1;
    } else {
      missingVendorOrgs.push({
        id: orgRec.id,
        file: orgRec.file,
        name: orgRec.data.name,
      });
    }
  }

  const missingProviders: WatchSourceCoverageEntity[] = [];
  let totalProviders = 0;
  let coveredProviders = 0;

  for (const provRec of catalog.providers.values()) {
    const count = provRec.data.watchSources?.length ?? 0;
    totalWatchSourceUrls += count;
    totalProviders += 1;
    if (count > 0) {
      coveredProviders += 1;
    } else {
      missingProviders.push({
        id: provRec.id,
        file: provRec.file,
        name: provRec.data.name,
      });
    }
  }

  missingVendorOrgs.sort((a, b) => a.id.localeCompare(b.id));
  missingProviders.sort((a, b) => a.id.localeCompare(b.id));

  return {
    missingVendorOrgs,
    missingProviders,
    totalVendorOrgs,
    coveredVendorOrgs,
    totalProviders,
    coveredProviders,
    totalWatchSourceUrls,
  };
}

function expandOrgLineage(catalog: RegistryCatalog, seedOrgs: Iterable<string>): Set<string> {
  const result = new Set<string>();
  const queue = [...seedOrgs];
  while (queue.length > 0) {
    const orgId = queue.shift()!;
    if (result.has(orgId)) {
      continue;
    }
    result.add(orgId);
    const org = catalog.orgs.get(orgId)?.data;
    if (org?.parentOrg && !result.has(org.parentOrg)) {
      queue.push(org.parentOrg);
    }
  }
  return result;
}

function getModelPublisherOrgs(catalog: RegistryCatalog, modelRef: string): Set<string> {
  const baseModelId = stripFragment(modelRef);
  const model = catalog.models.get(baseModelId)?.data;
  if (!model) {
    return new Set();
  }
  const seeds: string[] = [];
  if (model.publisher) {
    seeds.push(model.publisher);
  }
  const fam = catalog.families.get(model.family)?.data;
  if (fam?.publisher) {
    seeds.push(fam.publisher);
  }
  return expandOrgLineage(catalog, seeds);
}

function orgLineagesOverlap(
  catalog: RegistryCatalog,
  orgId: string,
  targetLineage: Set<string>,
): boolean {
  if (targetLineage.size === 0) {
    return false;
  }
  for (const ancestor of expandOrgLineage(catalog, [orgId])) {
    if (targetLineage.has(ancestor)) {
      return true;
    }
  }
  return false;
}

function unwrapResolvedMap(map: Record<string, { value: unknown }>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, entry] of Object.entries(map)) {
    out[k] = entry.value;
  }
  return out;
}

function inspectRateMapZeroPrices(rateMap: ExtractedRateMap): {
  prices: Decimal[];
  hasZeroInputAndOutput: boolean;
  allExplicitZero: boolean;
} {
  const prices: Decimal[] = [];
  for (const val of Object.values(rateMap.charges)) {
    const n = extractNumericCharge(val);
    if (n !== undefined) {
      prices.push(n);
    }
  }
  const inp = extractNumericCharge(
    rateMap.charges.input ?? rateMap.charges.fresh_input ?? rateMap.charges.freshInput,
  );
  const out = extractNumericCharge(rateMap.charges.output);
  const hasZeroInputAndOutput = Boolean(
    inp !== undefined && out !== undefined && inp.eq(0) && out.eq(0),
  );
  const allExplicitZero = prices.length > 0 && prices.every((p) => p.eq(0));
  return { prices, hasZeroInputAndOutput, allExplicitZero };
}

/**
 * Rule 9 (`LINT_NO_HARDCODED_LOCAL_LINKS`):
 * Scan repository documentation, GitHub workflows/templates, and agent skills for hardcoded
 * local filesystem paths (`file:///`, `/home/...`, `/Users/...`, `C:\...`).
 * Lines containing `lint-allow-local-path` are intentionally skipped for self-documenting examples.
 */
export function lintMarkdownLinks(rootDir: string): RuleDiagnostic[] {
  const diagnostics: RuleDiagnostic[] = [];
  if (!existsSync(rootDir)) {
    return diagnostics;
  }

  const matchedFiles = new Set<string>();
  for (const pattern of MARKDOWN_LINT_GLOBS) {
    const glob = new Glob(pattern);
    for (const relPath of glob.scanSync({ cwd: rootDir, dot: true, onlyFiles: true })) {
      const normalized = relPath.replace(/\\/g, "/");
      // Negative skill example fixtures (examples/bad.jsonc) intentionally demonstrate forbidden patterns.
      if (/(?:^|\/)examples\/bad\.jsonc$/.test(normalized)) {
        continue;
      }
      matchedFiles.add(normalized);
    }
  }

  for (const relFile of [...matchedFiles].sort()) {
    const absFile = path.join(rootDir, relFile);
    let text: string;
    try {
      text = readFileSync(absFile, "utf8");
    } catch {
      continue;
    }

    const lines = text.split(/\r?\n/);
    for (let idx = 0; idx < lines.length; idx++) {
      const line = lines[idx]!;
      if (line.includes("lint-allow-local-path")) {
        continue;
      }

      let firstMatch: { index: number; text: string } | undefined;
      for (const re of LOCAL_LINK_PATTERNS) {
        const m = re.exec(line);
        if (m && (firstMatch === undefined || m.index < firstMatch.index)) {
          firstMatch = { index: m.index, text: m[0].trim() };
        }
      }

      if (firstMatch) {
        diagnostics.push({
          ruleId: "LINT_NO_HARDCODED_LOCAL_LINKS",
          severity: "error",
          file: relFile,
          line: idx + 1,
          column: firstMatch.index + 1,
          message: `Hardcoded local filesystem path/link '${firstMatch.text}' found in '${relFile}:${idx + 1}'.`,
          fix: "Replace local filesystem links (`file:///`, `/home/...`, `/Users/...`, `C:\\...`) with repository-relative paths or canonical HTTPS URLs.",
        });
      }
    }
  }

  return diagnostics;
}

/**
 * Run automated real-world data-lint rules across a loaded `RegistryCatalog` to catch recurring
 * real audit bugs (mispriced cache writes, inverted I/O rates, fabricated zero prices for unpriced
 * models, unpriced bindings carrying offers, duplicate source URLs, arena executor/unit mismatches,
 * retired models marked active in coverage, missing tariff coverage, invalid `descriptionBasis`
 * pointers, and optional hardcoded local markdown links when `options.rootDir` is passed).
 */
export function validateDataLint(
  catalog: RegistryCatalog,
  options: DataLintOptions = {},
): RuleDiagnostic[] {
  const diagnostics: RuleDiagnostic[] = [];
  const asOf = options.asOf ?? new Date().toISOString().slice(0, 10);

  // --- Rules 1, 2, 3, 8: Tariff checks ---
  for (const tariffRec of catalog.tariffs.values()) {
    const tariff = tariffRec.data;

    // Rule 8: LINT_TARIFF_MISSING_COVERAGE
    // Allow either tariff-level `coverage` or per-quote `coverage` on every currency quote.
    if (!tariff.coverage) {
      const quoteEntries = Object.entries(tariff.quotes);
      if (quoteEntries.length === 0) {
        diagnostics.push(
          makeDiagnostic({
            ruleId: "LINT_TARIFF_MISSING_COVERAGE",
            severity: "error",
            file: tariffRec.file,
            raw: tariffRec.raw,
            pointer: "/coverage",
            message: `Tariff '${tariffRec.id}' is missing required 'coverage' ('complete' or 'partial').`,
            fix: `Add '"coverage": "complete"' (when all published charges are encoded) or '"coverage": "partial"' (when some published tiers/charges are omitted).`,
          }),
        );
      } else {
        for (const [ccy, quote] of quoteEntries) {
          if (!quote.coverage) {
            diagnostics.push(
              makeDiagnostic({
                ruleId: "LINT_TARIFF_MISSING_COVERAGE",
                severity: "error",
                file: tariffRec.file,
                raw: tariffRec.raw,
                pointer: encodeJsonPointer(["quotes", ccy, "coverage"]),
                message: `Tariff '${tariffRec.id}' quote '${ccy}' is missing required 'coverage' ('complete' or 'partial'), and no tariff-level 'coverage' fallback is set.`,
                fix: `Set '"coverage": "complete"' (or '"partial"') either at tariff root '/coverage' or on quote '/quotes/${ccy}/coverage'.`,
              }),
            );
          }
        }
      }
    }

    const baseTargetModelId = tariff.target ? stripFragment(tariff.target) : undefined;
    const targetModel = baseTargetModelId ? catalog.models.get(baseTargetModelId)?.data : undefined;
    let effectiveOutputModalities: string[] | undefined;
    const rawOutputModalities = targetModel?.modalities?.output;
    if (Array.isArray(rawOutputModalities)) {
      effectiveOutputModalities = rawOutputModalities;
    } else if (baseTargetModelId && targetModel?.inherits) {
      effectiveOutputModalities = resolveInheritance(
        catalog,
        baseTargetModelId,
        options.inheritanceOptions,
      ).modalities.output?.value;
    } else if (rawOutputModalities && typeof rawOutputModalities === "object") {
      effectiveOutputModalities = rawOutputModalities.replace ?? rawOutputModalities.add;
    }
    const isNonTextOutputModel = Boolean(
      effectiveOutputModalities &&
        effectiveOutputModalities.length > 0 &&
        !effectiveOutputModalities.includes("text"),
    );

    const tariffAllowsInvertedIo = Boolean(tariff.notes?.includes("[allow-inverted-io]"));
    const tariffExplicitFree = [tariff.serviceMode, tariff.offer, tariff.notes].some(
      (s) => typeof s === "string" && FREE_OR_PROMO_RE.test(s),
    );

    for (const [ccy, quote] of Object.entries(tariff.quotes)) {
      const quotePtr = encodeJsonPointer(["quotes", ccy]);
      const inheritedUnit = tariff.unit ?? "";
      const allowInvertedIo =
        tariffAllowsInvertedIo || Boolean(quote.notes?.includes("[allow-inverted-io]"));
      const rateMaps = extractQuoteCommercialRateMaps(ccy, quote, inheritedUnit);

      // Rule 1: LINT_CACHE_WRITE_MISPRICED_AS_READ
      if (quote.rules) {
        for (const [ruleKey, rule] of Object.entries(quote.rules)) {
          if (
            rule.kind !== "service_tier" &&
            rule.kind !== "promotion" &&
            rule.kind !== "region_adjustment" &&
            rule.kind !== "surcharge"
          ) {
            continue;
          }
          if (rule.effect !== "multiplier" || !rule.multiplier || !Array.isArray(rule.affects)) {
            continue;
          }
          const ruleNote = "note" in rule && typeof rule.note === "string" ? rule.note : "";
          if (
            ruleNote.includes("[allow-cache-write-discount]") ||
            quote.notes?.includes("[allow-cache-write-discount]") ||
            tariff.notes?.includes("[allow-cache-write-discount]")
          ) {
            continue;
          }

          let mult: Decimal;
          try {
            mult = new Dec(rule.multiplier);
          } catch {
            continue;
          }

          const affectsCacheRead = rule.affects.some(isCacheReadCharge);
          const affectsCacheWrite = rule.affects.some(isCacheWriteCharge);
          const isCacheNamedRule =
            /cache/i.test(ruleKey) ||
            (rule.kind === "service_tier" && /cache/i.test(rule.tier)) ||
            (rule.kind === "promotion" && /cache/i.test(rule.name));

          const bothReadAndWriteDiscounted = mult.lt(1) && affectsCacheRead && affectsCacheWrite;
          const cacheRuleDeeplyDiscountsWrite =
            mult.lt("0.5") && isCacheNamedRule && affectsCacheWrite;

          if (bothReadAndWriteDiscounted || cacheRuleDeeplyDiscountsWrite) {
            diagnostics.push(
              makeDiagnostic({
                ruleId: "LINT_CACHE_WRITE_MISPRICED_AS_READ",
                severity: "error",
                file: tariffRec.file,
                raw: tariffRec.raw,
                pointer: encodeJsonPointer(["quotes", ccy, "rules", ruleKey]),
                message: `Tariff '${tariffRec.id}' quote '${ccy}' rule '${ruleKey}' applies discount multiplier '${rule.multiplier}' to cache_write (${rule.affects.join(", ")}). Context-cache read discounts must not be applied to cache_write charges.`,
                fix: "Encode explicit cache_read and cache_write charges directly with multiplier '1' (or restrict the discount multiplier to ['cache_read'] only).",
              }),
            );
          }
        }
      }

      // Rule 2: LINT_INVERTED_OUTPUT_BELOW_INPUT (across charges, rateTables, peak/offPeak, volume bands, absolute_replace modifiers)
      if (!allowInvertedIo && !isNonTextOutputModel) {
        for (const rateMap of rateMaps) {
          const inputSpec =
            rateMap.charges.input ?? rateMap.charges.fresh_input ?? rateMap.charges.freshInput;
          const outputSpec = rateMap.charges.output;
          const inpUnit = extractChargeUnit(inputSpec, rateMap.unit);
          const outUnit = extractChargeUnit(outputSpec, rateMap.unit);
          if (!TOKEN_UNIT_RE.test(inpUnit) || !TOKEN_UNIT_RE.test(outUnit) || inpUnit !== outUnit) {
            continue;
          }
          const inp = extractNumericCharge(inputSpec);
          const out = extractNumericCharge(outputSpec);
          if (!inp || !out) {
            continue;
          }
          if (
            !targetModel &&
            out.eq(0) &&
            /\b(?:rerank|embed)/i.test(`${tariff.offer} ${tariff.target ?? ""}`)
          ) {
            continue;
          }
          if (inp.gt(0) && out.lt(inp)) {
            const outputPtr = Object.hasOwn(rateMap.charges, "output")
              ? [...rateMap.pointerSegments, "output"]
              : rateMap.pointerSegments;
            diagnostics.push(
              makeDiagnostic({
                ruleId: "LINT_INVERTED_OUTPUT_BELOW_INPUT",
                severity: "error",
                file: tariffRec.file,
                raw: tariffRec.raw,
                pointer: encodeJsonPointer(outputPtr),
                message: `Tariff '${tariffRec.id}' quote '${ccy}' (${rateMap.contextLabel}) has output rate '${out.toString()}' lower than input rate '${inp.toString()}' (${inpUnit}).`,
                fix: "Verify input vs output token rates against the official pricing table (columns are frequently swapped). If genuinely intentional, add '[allow-inverted-io]' with official citation in tariff/quote notes.",
              }),
            );
          }
        }
      }

      // Rule 3: LINT_FAKE_ZERO_PRICE_FOR_UNPRICED (across charges, rateTables, peak/offPeak, volume bands, absolute_replace modifiers)
      const quoteExplicitFree =
        quote.pricingStatus === "free" ||
        tariffExplicitFree ||
        (typeof quote.notes === "string" && FREE_OR_PROMO_RE.test(quote.notes));

      if (!quoteExplicitFree) {
        const offendingMaps: ExtractedRateMap[] = [];
        for (const rateMap of rateMaps) {
          if (rateMap.explicitFree) {
            continue;
          }
          const { hasZeroInputAndOutput, allExplicitZero } = inspectRateMapZeroPrices(rateMap);
          if (hasZeroInputAndOutput || allExplicitZero) {
            offendingMaps.push(rateMap);
          }
        }
        if (offendingMaps.length > 0) {
          const firstBad = offendingMaps[0]!;
          const labels = offendingMaps.map((m) => m.contextLabel).join(", ");
          diagnostics.push(
            makeDiagnostic({
              ruleId: "LINT_FAKE_ZERO_PRICE_FOR_UNPRICED",
              severity: "error",
              file: tariffRec.file,
              raw: tariffRec.raw,
              pointer:
                offendingMaps.length === 1 ? encodeJsonPointer(firstBad.pointerSegments) : quotePtr,
              message: `Tariff '${tariffRec.id}' quote '${ccy}' (${labels}) encodes zero-value numeric charges without explicit verified free-tier or promotional evidence.`,
              fix: `Never fabricate "0" prices for unpriced or inquiry-only models. Remove the tariff and mark the binding 'pricingStatus: "unpriced"' (and coverage 'status: "unpriced"'), or if officially free, set 'pricingStatus: "free"' with free-tier evidence.`,
            }),
          );
        }
      }
    }
  }

  // --- Rule 4: LINT_UNPRICED_BINDING_WITH_OFFERS ---
  const activePublicTariffsByService = new Map<string, Array<{ id: string; tariff: Tariff }>>();
  for (const tRec of catalog.tariffs.values()) {
    const tariff = tRec.data;
    if (!isTariffActiveAt(tariff, asOf)) {
      continue;
    }
    const hasPublicQuote = Object.values(tariff.quotes).some((q) => isPublicTariffQuote(q));
    if (!hasPublicQuote) {
      continue;
    }
    const tSvc = tariff.service
      ? (findServiceRecord(catalog, tariff.service)?.id ?? tariff.service)
      : tRec.parentId;
    if (!tSvc) {
      continue;
    }
    const list = activePublicTariffsByService.get(tSvc) ?? [];
    list.push({ id: tRec.id, tariff });
    activePublicTariffsByService.set(tSvc, list);
  }

  for (const bRec of catalog.bindings.values()) {
    const b = bRec.data;
    if (b.pricingStatus !== "unpriced" && b.pricingStatus !== "inquiry_only") {
      continue;
    }
    const hasInlineOffers = Array.isArray(b.offers) && b.offers.length > 0;
    if (hasInlineOffers) {
      const pointer =
        bRec.inline && bRec.localKey
          ? encodeJsonPointer(["bindings", bRec.localKey, "offers"])
          : "/offers";
      diagnostics.push(
        makeDiagnostic({
          ruleId: "LINT_UNPRICED_BINDING_WITH_OFFERS",
          severity: "error",
          file: bRec.file,
          raw: bRec.raw,
          pointer,
          message: `Binding '${bRec.id}' declares pricingStatus='${b.pricingStatus}' but also attaches non-empty offers [${b.offers!.join(", ")}].`,
          fix: `Remove 'offers' while pricingStatus is '${b.pricingStatus}', or switch pricingStatus to 'published' when official pricing is added.`,
        }),
      );
      continue;
    }

    if (b.status === "retired") {
      continue;
    }
    const bSvc = b.service
      ? (findServiceRecord(catalog, b.service)?.id ?? b.service)
      : bRec.parentId;
    if (!bSvc) {
      continue;
    }
    const svcTariffs = activePublicTariffsByService.get(bSvc) ?? [];
    const matchingPublicTariffIds: string[] = [];
    for (const { id: tariffId, tariff } of svcTariffs) {
      const targetMatched = targetsMatchForReconciliation(b.target, tariff.target);
      const callIdMatched = Boolean(b.callId && tariff.callIds?.includes(b.callId));
      if (!targetMatched && !callIdMatched) {
        continue;
      }
      if (b.accessRegion && tariff.accessRegion && b.accessRegion !== tariff.accessRegion) {
        continue;
      }
      if (
        b.processingScope &&
        tariff.processingScope &&
        b.processingScope !== tariff.processingScope
      ) {
        continue;
      }
      matchingPublicTariffIds.push(tariffId);
    }

    if (matchingPublicTariffIds.length > 0) {
      const pointer =
        bRec.inline && bRec.localKey
          ? encodeJsonPointer(["bindings", bRec.localKey, "pricingStatus"])
          : "/pricingStatus";
      diagnostics.push(
        makeDiagnostic({
          ruleId: "LINT_UNPRICED_BINDING_WITH_OFFERS",
          severity: "error",
          file: bRec.file,
          raw: bRec.raw,
          pointer,
          message: `Binding '${bRec.id}' declares pricingStatus='${b.pricingStatus}' but matching active public tariff(s) exist on the same service: [${matchingPublicTariffIds.sort().join(", ")}].`,
          fix: `Update binding pricingStatus to 'published' (or omit it once priced), or remove/supersede the contradictory public tariff if the model is truly '${b.pricingStatus}'.`,
        }),
      );
    }
  }

  // --- Rule 5: LINT_DUPLICATE_SOURCE_URL ---
  const sourcesByNsUrl = new Map<
    string,
    Array<{
      id: string;
      ns: string;
      file: string;
      raw: string;
      normUrl: string;
      revision?: string;
      notes?: string;
    }>
  >();
  for (const [id, rec] of catalog.sources.entries()) {
    const withoutPrefix = id.startsWith("source:") ? id.slice("source:".length) : id;
    const ns = withoutPrefix.split("/")[0] ?? "";
    const normUrl = normalizeUrlForDedup(rec.data.url);
    const key = `${ns}::${normUrl}`;
    const list = sourcesByNsUrl.get(key) ?? [];
    list.push({
      id,
      ns,
      file: rec.file,
      raw: rec.raw,
      normUrl,
      revision: rec.data.revision?.trim(),
      notes: rec.data.notes?.trim(),
    });
    sourcesByNsUrl.set(key, list);
  }

  for (const group of sourcesByNsUrl.values()) {
    if (group.length < 2) {
      continue;
    }
    const sorted = [...group].sort((a, b) => a.id.localeCompare(b.id));

    // Check if every entry in the group is explicitly disambiguated by a unique revision or snapshot/revision note
    const allHaveUniqueRevision =
      sorted.every((item) => Boolean(item.revision)) &&
      new Set(sorted.map((item) => item.revision)).size === sorted.length;
    const allHaveDistinctSnapshotNotes =
      sorted.every((item) => Boolean(item.notes && DISTINCT_SOURCE_NOTE_RE.test(item.notes))) &&
      new Set(sorted.map((item) => item.notes)).size === sorted.length;

    if (allHaveUniqueRevision || allHaveDistinctSnapshotNotes) {
      continue;
    }

    for (const item of sorted) {
      const others = sorted.filter((o) => o.id !== item.id).map((o) => o.id);
      diagnostics.push(
        makeDiagnostic({
          ruleId: "LINT_DUPLICATE_SOURCE_URL",
          severity: "error",
          file: item.file,
          raw: item.raw,
          pointer: "/url",
          message: `Source '${item.id}' shares duplicate normalized URL '${item.normUrl}' within namespace '${item.ns}' with ${others.join(", ")}.`,
          fix: "Deduplicate into a single reusable source record per URL within the namespace, or document distinct `revision` / snapshot `notes` if preserving separate historical snapshots.",
        }),
      );
    }
  }

  // --- Rule 6: LINT_BENCHMARK_EXECUTOR_UNIT_MISMATCH ---
  for (const resRec of catalog.results.values()) {
    const res = resRec.data;
    const bench = catalog.benchmarks.get(res.benchmark)?.data;
    if (!bench) {
      continue;
    }

    if (bench.unit && res.score.unit && res.score.unit !== bench.unit) {
      diagnostics.push(
        makeDiagnostic({
          ruleId: "LINT_BENCHMARK_EXECUTOR_UNIT_MISMATCH",
          severity: "error",
          file: resRec.file,
          raw: resRec.raw,
          pointer: "/score/unit",
          message: `Result '${resRec.id}' declares score.unit='${res.score.unit}', which mismatches benchmark '${res.benchmark}' unit='${bench.unit}'.`,
          fix: `Align result 'score.unit' with benchmark unit '${bench.unit}' (or omit redundant score.unit if inherited).`,
        }),
      );
    }

    const benchKind = bench.kind as string | undefined;
    const isArenaOrLeaderboard =
      benchKind === "arena" ||
      benchKind === "leaderboard" ||
      benchKind === "dynamic_leaderboard" ||
      benchKind === "human_preference" ||
      res.resultKind === "human_preference_rating" ||
      res.resultKind === "leaderboard_rank" ||
      res.method === "arena_voting";

    if (isArenaOrLeaderboard) {
      const publisherLineage = getModelPublisherOrgs(catalog, res.target.model);
      if (orgLineagesOverlap(catalog, res.executor, publisherLineage)) {
        diagnostics.push(
          makeDiagnostic({
            ruleId: "LINT_BENCHMARK_EXECUTOR_UNIT_MISMATCH",
            severity: "error",
            file: resRec.file,
            raw: resRec.raw,
            pointer: "/executor",
            message: `Result '${resRec.id}' on ${benchKind} benchmark '${res.benchmark}' lists model publisher '${res.executor}' as executor. Model publishers cannot execute third-party arenas or public leaderboards for their own model '${res.target.model}'.`,
            fix: `Set 'executor' to the arena/leaderboard operator (e.g. '${bench.maintainer}'). Keep 'reporter' as the reporting org if the vendor quoted the leaderboard score.`,
          }),
        );
      } else if (
        bench.maintainer &&
        (res.resultKind === "human_preference_rating" ||
          res.resultKind === "leaderboard_rank" ||
          (res.resultKind as string) === "arena_leaderboard") &&
        res.executor !== bench.maintainer
      ) {
        diagnostics.push(
          makeDiagnostic({
            ruleId: "LINT_BENCHMARK_EXECUTOR_UNIT_MISMATCH",
            severity: "error",
            file: resRec.file,
            raw: resRec.raw,
            pointer: "/executor",
            message: `Result '${resRec.id}' (${res.resultKind}) on '${res.benchmark}' lists executor '${res.executor}', which does not match benchmark maintainer '${bench.maintainer}'.`,
            fix: `Set 'executor' to benchmark maintainer '${bench.maintainer}'.`,
          }),
        );
      }
    }
  }

  // --- Rule 7: LINT_RETIRED_MODEL_ACTIVE_COVERAGE ---
  for (const covRec of catalog.coverages.values()) {
    const models = covRec.data.models ?? [];
    for (let idx = 0; idx < models.length; idx++) {
      const entry = models[idx]!;
      if (entry.status !== "covered" || !entry.modelRef) {
        continue;
      }
      if (!catalog.models.has(entry.modelRef)) {
        continue;
      }
      const life = evaluateLifecycle(catalog, entry.modelRef, { asOf });
      if (life.status === "retired") {
        diagnostics.push(
          makeDiagnostic({
            ruleId: "LINT_RETIRED_MODEL_ACTIVE_COVERAGE",
            severity: "error",
            file: covRec.file,
            raw: covRec.raw,
            pointer: `/models/${idx}/status`,
            message: `Coverage manifest '${covRec.id}' marks '${entry.officialName}' (${entry.modelRef}) as 'covered', but its lifecycle status is 'retired' as of ${asOf}${life.reason ? ` (${life.reason})` : ""}.`,
            fix: `Update coverage entry status to 'retired_historical' so retired models are not counted as active covered models.`,
          }),
        );
      }
    }
  }

  // --- Rule 10: LINT_DESCRIPTION_BASIS_POINTER ---
  const checkDescriptionBasis = (
    entityId: string,
    file: string,
    raw: string,
    entityData: unknown,
    basisMap: Record<string, { factPaths: string[] }> | undefined,
    basePointer = "",
    inheritedView?: unknown,
  ): void => {
    if (!basisMap) {
      return;
    }
    for (const [locale, basis] of Object.entries(basisMap)) {
      const basisPtr = `${basePointer}${encodeJsonPointer(["descriptionBasis", locale])}`;
      for (let i = 0; i < basis.factPaths.length; i++) {
        const fp = basis.factPaths[i]!;
        const directLookup = getByJsonPointer(entityData, fp);
        if (directLookup.found) {
          continue;
        }
        if (inheritedView !== undefined && getByJsonPointer(inheritedView, fp).found) {
          continue;
        }
        diagnostics.push(
          makeDiagnostic({
            ruleId: "LINT_DESCRIPTION_BASIS_POINTER",
            severity: "error",
            file,
            raw,
            pointer: `${basisPtr}/factPaths/${i}`,
            message: `descriptionBasis['${locale}'] on '${entityId}' references JSON Pointer '${fp}' that does not exist on the entity${inheritedView !== undefined ? " (even after resolving inherits)" : ""}.`,
            fix: `Fix or remove stale JSON Pointer '${fp}' in descriptionBasis['${locale}'].factPaths and recompute factFingerprint.`,
          }),
        );
      }
    }
  };

  for (const rec of catalog.models.values()) {
    if (!rec.data.descriptionBasis) {
      continue;
    }
    let inheritedView: Record<string, unknown> | undefined;
    if (rec.data.inherits) {
      const resolved = resolveInheritance(catalog, rec.id, options.inheritanceOptions);
      const mergedModalities: Record<string, unknown> = { ...(rec.data.modalities ?? {}) };
      if (resolved.modalities.input) mergedModalities.input = resolved.modalities.input.value;
      if (resolved.modalities.output) mergedModalities.output = resolved.modalities.output.value;
      if (resolved.modalities.inputFormats) {
        mergedModalities.inputFormats = resolved.modalities.inputFormats.value;
      }
      if (resolved.modalities.outputFormats) {
        mergedModalities.outputFormats = resolved.modalities.outputFormats.value;
      }
      if (resolved.modalities.ingestionPaths) {
        mergedModalities.ingestionPaths = unwrapResolvedMap(resolved.modalities.ingestionPaths);
      }
      inheritedView = {
        ...rec.data,
        features: { ...unwrapResolvedMap(resolved.features), ...(rec.data.features ?? {}) },
        limits: { ...unwrapResolvedMap(resolved.limits), ...(rec.data.limits ?? {}) },
        modalities: mergedModalities,
        reasoning: { ...unwrapResolvedMap(resolved.reasoning), ...(rec.data.reasoning ?? {}) },
        parameters: { ...unwrapResolvedMap(resolved.parameters), ...(rec.data.parameters ?? {}) },
      };
    }
    checkDescriptionBasis(
      rec.id,
      rec.file,
      rec.raw,
      rec.data,
      rec.data.descriptionBasis,
      "",
      inheritedView,
    );
  }

  for (const rec of catalog.snapshots.values()) {
    if (!rec.data.descriptionBasis) {
      continue;
    }
    checkDescriptionBasis(
      rec.id,
      rec.file,
      rec.raw,
      rec.data,
      rec.data.descriptionBasis,
      rec.inline && rec.localKey ? `/snapshots/${rec.localKey}` : "",
    );
  }

  for (const collection of [
    catalog.orgs,
    catalog.families,
    catalog.providers,
    catalog.benchmarks,
    catalog.resources,
  ] as const) {
    for (const rec of collection.values()) {
      const basis = (rec.data as { descriptionBasis?: Record<string, { factPaths: string[] }> })
        .descriptionBasis;
      if (!basis) {
        continue;
      }
      checkDescriptionBasis(rec.id, rec.file, rec.raw, rec.data, basis);
    }
  }

  // --- Rule 11 & Rule 12: Mandatory Vendor/Provider Icons + 3-Variant SVG Completeness ---
  diagnostics.push(...validateEntityIcons(catalog));

  // --- Rule 9 (when rootDir is explicitly passed) ---
  if (options.rootDir) {
    diagnostics.push(...lintMarkdownLinks(options.rootDir));
  }

  return diagnostics;
}

/**
 * Organization roles considered model vendors / API providers that MUST provide an icon.
 * Benchmark-only or dataset-only organizations without vendor roles or owned models/families are exempt.
 */
export const VENDOR_ICON_ROLES = new Set<string>([
  "lab",
  "provider",
  "cloud",
  "reseller",
  "aggregator",
  "community_author",
]);

/** Core repository icon variants expected when committing redistributable (`allowed`) SVGs. */
export const CORE_ICON_VARIANTS = ["color", "mono", "square-bg"] as const;
export type CoreIconVariant = (typeof CORE_ICON_VARIANTS)[number];

export interface IconCoverageEntity {
  id: string;
  file: string;
  name: string;
}

export interface IconCoverageSummary {
  totalVendorOrgs: number;
  vendorOrgsWithIcon: number;
  vendorOrgsWithRedistributableSvg: number;
  vendorOrgsWithFull3VariantSvg: number;
  missingVendorOrgs: IconCoverageEntity[];
  totalProviders: number;
  providersWithIconOrFallback: number;
  providersWithOwnIcon: number;
  providersWithOwnRedistributableSvg: number;
  providersWithFull3VariantSvg: number;
  missingProviders: IconCoverageEntity[];
}

function buildIconsByParent(catalog: RegistryCatalog): Map<string, LoadedRecord<Icon>[]> {
  const byParent = new Map<string, LoadedRecord<Icon>[]>();
  for (const iconRec of catalog.icons.values()) {
    if (!iconRec.parentId) continue;
    let list = byParent.get(iconRec.parentId);
    if (!list) {
      list = [];
      byParent.set(iconRec.parentId, list);
    }
    list.push(iconRec);
  }
  for (const list of byParent.values()) {
    list.sort((a, b) => a.file.localeCompare(b.file));
  }
  return byParent;
}

function buildVendorOrgIds(catalog: RegistryCatalog): Set<string> {
  const vendorOrgIds = new Set<string>();
  const familyPublishers = new Map<string, string>();
  for (const fam of catalog.families.values()) {
    familyPublishers.set(fam.id, fam.data.publisher);
    vendorOrgIds.add(fam.data.publisher);
  }
  for (const model of catalog.models.values()) {
    if (model.data.publisher) {
      vendorOrgIds.add(model.data.publisher);
    } else if (model.data.family) {
      const famPub = familyPublishers.get(model.data.family);
      if (famPub) vendorOrgIds.add(famPub);
    }
  }
  for (const orgRec of catalog.orgs.values()) {
    if (orgRec.data.roles.some((role) => VENDOR_ICON_ROLES.has(role))) {
      vendorOrgIds.add(orgRec.id);
    }
  }
  return vendorOrgIds;
}

function isRedistributableSvgRecord(rec: LoadedRecord<Icon>): boolean {
  if (rec.data.redistribution !== "allowed" && rec.data.redistribution !== "originalOnly") {
    return false;
  }
  if (rec.data.file !== undefined || rec.data.recipe !== undefined) {
    return true;
  }
  const siblingSvg = path.join(path.dirname(rec.absPath), `${rec.data.variant}.svg`);
  return existsSync(siblingSvg);
}

function iconCoversCoreVariant(rec: LoadedRecord<Icon>): boolean {
  if (isRedistributableSvgRecord(rec)) {
    return true;
  }
  return rec.data.fallback !== undefined;
}

function hasFull3VariantSvg(entityIcons: readonly LoadedRecord<Icon>[]): boolean {
  const covered = new Set<string>();
  for (const rec of entityIcons) {
    if (isRedistributableSvgRecord(rec)) {
      covered.add(rec.data.variant);
    }
  }
  return CORE_ICON_VARIANTS.every((variant) => covered.has(variant));
}

function resolveProviderFallbackCandidates(provData: {
  iconFallbackOrg?: string;
  brandOwner?: string;
  operator: string;
}): string[] {
  const candidates: string[] = [];
  for (const ref of [provData.iconFallbackOrg, provData.brandOwner, provData.operator]) {
    if (ref && !candidates.includes(ref)) {
      candidates.push(ref);
    }
  }
  return candidates;
}

/**
 * Compute repository-wide icon coverage metrics for vendor organizations and API providers.
 * Shares the exact classification logic enforced by `VENDOR_MISSING_ICON` and
 * `ICON_SVG_INCOMPLETE_VARIANTS`.
 */
export function computeIconCoverage(catalog: RegistryCatalog): IconCoverageSummary {
  const iconsByParent = buildIconsByParent(catalog);
  const vendorOrgIds = buildVendorOrgIds(catalog);

  let totalVendorOrgs = 0;
  let vendorOrgsWithIcon = 0;
  let vendorOrgsWithRedistributableSvg = 0;
  let vendorOrgsWithFull3VariantSvg = 0;
  const missingVendorOrgs: IconCoverageEntity[] = [];

  for (const orgRec of catalog.orgs.values()) {
    if (!vendorOrgIds.has(orgRec.id)) continue;
    totalVendorOrgs += 1;
    const entityIcons = iconsByParent.get(orgRec.id) ?? [];
    if (entityIcons.length > 0) {
      vendorOrgsWithIcon += 1;
      if (entityIcons.some((rec) => isRedistributableSvgRecord(rec))) {
        vendorOrgsWithRedistributableSvg += 1;
      }
      if (hasFull3VariantSvg(entityIcons)) {
        vendorOrgsWithFull3VariantSvg += 1;
      }
    } else {
      missingVendorOrgs.push({ id: orgRec.id, file: orgRec.file, name: orgRec.data.name });
    }
  }

  let totalProviders = 0;
  let providersWithIconOrFallback = 0;
  let providersWithOwnIcon = 0;
  let providersWithOwnRedistributableSvg = 0;
  let providersWithFull3VariantSvg = 0;
  const missingProviders: IconCoverageEntity[] = [];

  for (const provRec of catalog.providers.values()) {
    totalProviders += 1;
    const ownIcons = iconsByParent.get(provRec.id) ?? [];
    if (ownIcons.length > 0) {
      providersWithOwnIcon += 1;
      providersWithIconOrFallback += 1;
      if (ownIcons.some((rec) => isRedistributableSvgRecord(rec))) {
        providersWithOwnRedistributableSvg += 1;
      }
      if (hasFull3VariantSvg(ownIcons)) {
        providersWithFull3VariantSvg += 1;
      }
      continue;
    }

    const candidates = resolveProviderFallbackCandidates(provRec.data);
    const hasFallbackIcon = candidates.some(
      (orgId) => catalog.orgs.has(orgId) && (iconsByParent.get(orgId)?.length ?? 0) > 0,
    );
    if (hasFallbackIcon) {
      providersWithIconOrFallback += 1;
    } else {
      missingProviders.push({ id: provRec.id, file: provRec.file, name: provRec.data.name });
    }
  }

  missingVendorOrgs.sort((a, b) => a.id.localeCompare(b.id));
  missingProviders.sort((a, b) => a.id.localeCompare(b.id));

  return {
    totalVendorOrgs,
    vendorOrgsWithIcon,
    vendorOrgsWithRedistributableSvg,
    vendorOrgsWithFull3VariantSvg,
    missingVendorOrgs,
    totalProviders,
    providersWithIconOrFallback,
    providersWithOwnIcon,
    providersWithOwnRedistributableSvg,
    providersWithFull3VariantSvg,
    missingProviders,
  };
}

function getRequiredCoreVariantsForAllowedEntity(
  entityIcons: readonly LoadedRecord<Icon>[],
  allowedIcons: readonly LoadedRecord<Icon>[],
): CoreIconVariant[] {
  const byVariant = new Map<string, LoadedRecord<Icon>>();
  for (const rec of entityIcons) {
    byVariant.set(rec.data.variant, rec);
  }
  const nonMonoAllowed = allowedIcons.filter((r) => r.data.variant !== "mono");
  const nonSquareBgAllowed = allowedIcons.filter((r) => r.data.variant !== "square-bg");

  // Respect explicit brand modification restrictions (layoutOnly/prohibited/pending forbid mono
  // recoloring; colorOnly/prohibited/pending forbid square-bg badge layout wrapping). All other
  // `allowed` entities must cover all 3 core variants.
  const monoForbidden =
    (nonMonoAllowed.length > 0 &&
      nonMonoAllowed.every(
        (r) =>
          r.data.modification === "layoutOnly" ||
          r.data.modification === "prohibited" ||
          r.data.modification === "pending",
      )) ||
    byVariant.get("mono")?.data.modification === "prohibited" ||
    byVariant.get("mono")?.data.modification === "pending";
  const squareBgForbidden =
    (nonSquareBgAllowed.length > 0 &&
      nonSquareBgAllowed.every(
        (r) =>
          r.data.modification === "colorOnly" ||
          r.data.modification === "prohibited" ||
          r.data.modification === "pending",
      )) ||
    byVariant.get("square-bg")?.data.modification === "prohibited" ||
    byVariant.get("square-bg")?.data.modification === "pending";

  const required: CoreIconVariant[] = ["color"];
  if (!monoForbidden) required.push("mono");
  if (!squareBgForbidden) required.push("square-bg");
  return required;
}

function validateEntityIcons(catalog: RegistryCatalog): RuleDiagnostic[] {
  const diagnostics: RuleDiagnostic[] = [];
  const iconsByParent = buildIconsByParent(catalog);
  const vendorOrgIds = buildVendorOrgIds(catalog);

  // Rule 11a: Every vendor org MUST have at least one icon record
  for (const orgRec of catalog.orgs.values()) {
    if (!vendorOrgIds.has(orgRec.id)) continue;
    const entityIcons = iconsByParent.get(orgRec.id) ?? [];
    if (entityIcons.length === 0) {
      const orgDir = path.posix.dirname(orgRec.file);
      diagnostics.push(
        makeDiagnostic({
          ruleId: "VENDOR_MISSING_ICON",
          severity: "error",
          file: orgRec.file,
          raw: orgRec.raw,
          pointer: "/roles",
          message: `Vendor org '${orgRec.id}' (${orgRec.data.name}) has no icon record under '${orgDir}/icons/'. Every model vendor or provider organization must provide an icon.`,
          fix: `Add '${orgDir}/icons/color.jsonc' (recommended: clean sanitized SVG with 'redistribution: "allowed"' covering 'color', 'mono', and 'square-bg' variants, or a verified official 'linkOnly' metadata record with 'rightsUrl' when trademark terms restrict redistribution).`,
        }),
      );
    }
  }

  // Rule 11b: Every provider MUST have its own icon record OR a valid fallback org with an icon record
  for (const provRec of catalog.providers.values()) {
    const ownIcons = iconsByParent.get(provRec.id) ?? [];
    if (ownIcons.length > 0) continue;

    const candidates = resolveProviderFallbackCandidates(provRec.data);
    const hasFallbackIcon = candidates.some(
      (orgId) => catalog.orgs.has(orgId) && (iconsByParent.get(orgId)?.length ?? 0) > 0,
    );
    if (!hasFallbackIcon) {
      const provDir = path.posix.dirname(provRec.file);
      diagnostics.push(
        makeDiagnostic({
          ruleId: "VENDOR_MISSING_ICON",
          severity: "error",
          file: provRec.file,
          raw: provRec.raw,
          pointer: provRec.data.iconFallbackOrg ? "/iconFallbackOrg" : "/operator",
          message: `Provider '${provRec.id}' (${provRec.data.name}) has no own icon record under '${provDir}/icons/' and none of its fallback orgs (${candidates.join(", ")}) have an icon record.`,
          fix: `Add '${provDir}/icons/color.jsonc' (recommended: sanitized SVG covering 'color', 'mono', and 'square-bg') or reference a valid 'iconFallbackOrg' / 'operator' / 'brandOwner' org that provides an icon.`,
        }),
      );
    }
  }

  // Rule 12: ICON_SVG_INCOMPLETE_VARIANTS — entities committing redistributable (`allowed`) SVGs
  // MUST cover the 3 core repository variants (`color`, `mono`, `square-bg`).
  const checkAllowedVariantCompleteness = (entityId: string): void => {
    const entityIcons = iconsByParent.get(entityId) ?? [];
    const allowedIcons = entityIcons.filter((r) => r.data.redistribution === "allowed");
    if (allowedIcons.length === 0) return;

    const requiredVariants = getRequiredCoreVariantsForAllowedEntity(entityIcons, allowedIcons);
    const coveredVariants = new Set<string>();
    for (const rec of entityIcons) {
      if (iconCoversCoreVariant(rec)) {
        coveredVariants.add(rec.data.variant);
      }
    }

    const missingVariants = requiredVariants.filter((v) => !coveredVariants.has(v));
    if (missingVariants.length === 0) return;

    const anchor = allowedIcons[0]!;
    const iconsDir = path.posix.dirname(anchor.file);
    diagnostics.push(
      makeDiagnostic({
        ruleId: "ICON_SVG_INCOMPLETE_VARIANTS",
        severity: "error",
        file: anchor.file,
        raw: anchor.raw,
        pointer: "/variant",
        message: `Entity '${entityId}' commits redistributable SVG icon(s) ('redistribution: "allowed"') under '${iconsDir}/' but is missing required core variant(s): ${missingVariants.join(", ")}.`,
        fix: `Add ${missingVariants.map((v) => `'${iconsDir}/${v}.jsonc'`).join(", ")} (committed sanitized '.svg' or deterministic 'recipe' JSONC) and verify with 'bun run icons:build && bun run icons:check'.`,
      }),
    );
  };

  for (const orgRec of catalog.orgs.values()) {
    checkAllowedVariantCompleteness(orgRec.id);
  }
  for (const provRec of catalog.providers.values()) {
    checkAllowedVariantCompleteness(provRec.id);
  }

  return diagnostics;
}
