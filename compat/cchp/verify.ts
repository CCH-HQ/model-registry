/**
 * Entrypoint for `bun run compat:cchp`.
 *
 * Runs:
 * 1. Baseline integrity + exact 34/32/24/38/27/8/18/6/9/17/154/243/15 locks & boundary isolation
 * 2. Strict two-way target-path mapping completeness diff (zero missing, zero extra)
 * 3. Decimal half-even precision / underflow / overflow / FX self-checks
 * 4. Alias 1000x scale self-checks (`maps` -> `google_maps_grounding`, etc.)
 * 5. Variant `(provider, region, offering)` collision & dual capacity bounds self-checks
 * 6. Non-blocking open-vocab T24 compatibility report (never fails source data for new vocab terms)
 */

import { resolve } from "node:path";

import { CCHP_BASELINE_PROVENANCE, CCHP_CAPACITY_BOUNDS } from "./baseline.ts";
import {
  auditAliasScale,
  auditBaselineIntegrity,
  auditCapacityBounds,
  auditDecimalPrecision,
  auditVocabCompatibility,
  detectVariantKeyCollisions,
} from "./checks.ts";
import { diffFieldMappings } from "./field-mapping.ts";

export interface CompatVerifySummary {
  readonly ok: boolean;
  readonly errors: readonly string[];
  readonly baseline: ReturnType<typeof auditBaselineIntegrity>;
  readonly fieldMapping: ReturnType<typeof diffFieldMappings>;
  readonly vocab: ReturnType<typeof auditVocabCompatibility>;
}

function runSelfChecks(): string[] {
  const errors: string[] = [];

  // 1. Decimal precision half-even self-checks
  const usdTieToZero = auditDecimalPrecision("0.00000000005", "usd_price");
  if (
    !usdTieToZero.precisionLoss ||
    !usdTieToZero.nonZeroRoundedToZero ||
    usdTieToZero.rounded !== "0"
  ) {
    errors.push("Decimal self-check failed: USD 0.00000000005 half-even underflow");
  }
  const usdTieToEven = auditDecimalPrecision("0.00000000015", "usd_price");
  if (
    !usdTieToEven.precisionLoss ||
    usdTieToEven.nonZeroRoundedToZero ||
    usdTieToEven.rounded !== "0.0000000002"
  ) {
    errors.push("Decimal self-check failed: USD 0.00000000015 half-even tie to even");
  }
  const usdOverflow = auditDecimalPrecision("922337203.6854775808", "usd_price");
  if (!usdOverflow.overflow) {
    errors.push("Decimal self-check failed: USD int64 overflow detection");
  }
  const usdFx = auditDecimalPrecision("0.002", "usd_price", { currency: "CNY" });
  if (!usdFx.requiresFx) {
    errors.push("Decimal self-check failed: non-USD requiresFx detection");
  }
  const multHalfEven = auditDecimalPrecision("1.0000025", "multiplier");
  if (!multHalfEven.precisionLoss || multHalfEven.rounded !== "1.000002") {
    errors.push("Decimal self-check failed: multiplier 1e6 half-even rounding");
  }

  // 2. Alias 1000x self-checks
  const mapsOk = auditAliasScale("maps", "google_maps_grounding", "per_request", 1000, "0.025");
  if (!mapsOk.ok || mapsOk.convertedSampleUsd?.rounded !== "25") {
    errors.push(`Alias self-check failed: ${mapsOk.message}`);
  }
  const mapsWrongScale = auditAliasScale("maps", "google_maps_grounding", "per_request", 1);
  if (mapsWrongScale.ok || mapsWrongScale.conversionErrorFactor !== 1000) {
    errors.push("Alias self-check failed: maps scale=1 must flag 1000x mismatch");
  }

  // 3. Variant collision self-check (Frankfurt global vs EU)
  const collision = detectVariantKeyCollisions([
    {
      provider: "alibaba-bailian",
      region: "eu-central-1",
      processingScope: "global",
      label: "Frankfurt Global",
    },
    {
      provider: "alibaba-bailian",
      region: "eu-central-1",
      processingScope: "eu",
      label: "Frankfurt EU",
    },
  ]);
  if (!collision.hasCollisions || collision.collisions.length !== 1) {
    errors.push("Variant collision self-check failed: Frankfurt global vs EU must collide");
  }

  // 4. Dual capacity bounds self-check (Website 48 MiB vs Go 128 MiB)
  const capBetween = auditCapacityBounds({
    tableBytes: CCHP_CAPACITY_BOUNDS.websiteMaxBytes + 1,
  });
  if (capBetween.websiteOk || !capBetween.goOk || capBetween.ok) {
    errors.push("Capacity self-check failed: 48 MiB + 1 must fail Website but pass Go");
  }

  return errors;
}

export function runCompatVerification(repoRoot: string): CompatVerifySummary {
  const baseline = auditBaselineIntegrity(repoRoot);
  const fieldMapping = diffFieldMappings();
  const selfCheckErrors = runSelfChecks();
  const vocab = auditVocabCompatibility(repoRoot);

  const errors: string[] = [...baseline.errors, ...selfCheckErrors];

  if (!fieldMapping.ok) {
    if (fieldMapping.missingFromMapping.length > 0) {
      errors.push(
        `Field mapping missing ${fieldMapping.missingFromMapping.length} paths: ${fieldMapping.missingFromMapping.slice(0, 10).join(", ")}`,
      );
    }
    if (fieldMapping.extraInMapping.length > 0) {
      errors.push(
        `Field mapping has ${fieldMapping.extraInMapping.length} extra paths: ${fieldMapping.extraInMapping.slice(0, 10).join(", ")}`,
      );
    }
    if (fieldMapping.duplicateTargetPaths.length > 0) {
      errors.push(
        `Field mapping has duplicate paths: ${fieldMapping.duplicateTargetPaths.join(", ")}`,
      );
    }
    for (const inv of fieldMapping.invalidEntries) {
      errors.push(`Field mapping invalid entry ${inv.targetPath}: ${inv.reason}`);
    }
  }

  if (vocab.parseErrors.length > 0) {
    for (const pe of vocab.parseErrors) {
      errors.push(`Vocab JSONC parse error in ${pe.file}: ${pe.message}`);
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    baseline,
    fieldMapping,
    vocab,
  };
}

function formatSummary(summary: CompatVerifySummary): string {
  const c = summary.baseline.counts;
  const fm = summary.fieldMapping;
  const lines: string[] = [
    "=== CCHP CPT Appendix A & B Compatibility Baseline Verification ===",
    `Schema: ${CCHP_BASELINE_PROVENANCE.schemaV1} (rev ${CCHP_BASELINE_PROVENANCE.cptRevision}, Go ${CCHP_BASELINE_PROVENANCE.goCompatVersion} / ${CCHP_BASELINE_PROVENANCE.schemaV2})`,
    `Pinned commits: website=${CCHP_BASELINE_PROVENANCE.websitePinnedCommit.slice(0, 12)}, go=${CCHP_BASELINE_PROVENANCE.goPinnedCommit.slice(0, 12)}`,
    `Baseline locks: PricingModel(web=${c.websitePricingModelFields}, go=${c.goCptModelFields}) | Nested(${c.nestedTypes} types, ${c.nestedFieldsTotal} fields) | Ent(Model=${c.entModelFields}, Compat=${c.modelCompatibilityFields}, ${c.companionEntTables} billing tables=${c.companionEntFieldsTotal} fields)`,
    `Closed vocab locks: capabilities=${c.capabilities}, protocols(go=${c.goProtocols}/web=${c.websiteProtocols}), triggers(go=${c.goTriggers}/web=${c.websiteTrackTriggers}), units(go=${c.goPriceUnits}/web=${c.websitePriceUnits})`,
    `Charge catalog locks: static_keys=${c.goStaticChargeKeys} (web=${c.websiteChargeKeys}), pairs=${c.goChargeUnitPairs}, aliases=${c.chargeAliases} (maps 1000x verified)`,
    `Two-way mapping coverage: ${fm.mappedCount}/${fm.expectedCount} paths (missing=${fm.missingFromMapping.length}, extra=${fm.extraInMapping.length}, dup=${fm.duplicateTargetPaths.length}, invalid=${fm.invalidEntries.length})`,
    `Mapping ownership: direct=${fm.ownerCounts.direct}, derived=${fm.ownerCounts.derived}, policy=${fm.ownerCounts.policy}, legacy=${fm.ownerCounts.legacy}`,
    `Self-checks: decimal(1e10/1e6 ROUND_HALF_EVEN), alias(1000x), variant-collision(Frankfurt), capacity(48MiB/128MiB) -> ${summary.ok ? "PASS" : "FAIL"}`,
    `Open-vocab T24 report (non-blocking): total=${summary.vocab.totals.totalTerms}, supported_both=${summary.vocab.totals.supportedBoth}, supported_go_only=${summary.vocab.totals.supportedGoOnly}, unmapped_in_cchp_v1=${summary.vocab.totals.unmappedInCchpV1}`,
  ];

  for (const [domain, report] of Object.entries(summary.vocab.domains)) {
    const dirState = report.directoryPresent ? `${report.totalTerms} terms` : "not present yet";
    lines.push(
      `  - vocab/${domain} (${dirState}): both=${report.supportedBoth.length}, go_only=${report.supportedGoOnly.length}, unmapped_v1=${report.unmappedInCchpV1.length}`,
    );
  }

  if (summary.errors.length > 0) {
    lines.push("ERRORS:");
    for (const err of summary.errors) {
      lines.push(`  ! ${err}`);
    }
  } else {
    lines.push("RESULT: PASS");
  }

  return lines.join("\n");
}

if (import.meta.main) {
  const repoRoot = resolve(import.meta.dir, "..", "..");
  const summary = runCompatVerification(repoRoot);
  console.log(formatSummary(summary));
  process.exit(summary.ok ? 0 : 1);
}
