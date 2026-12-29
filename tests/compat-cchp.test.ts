import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import {
  CCHP_BASELINE_COUNTS,
  CCHP_BASELINE_PROVENANCE,
  CCHP_CAPABILITIES,
  CCHP_CAPACITY_BOUNDS,
  CCHP_CHARGE_ALIASES,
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
} from "../compat/cchp/baseline.ts";
import {
  auditAliasScale,
  auditBaselineIntegrity,
  auditCapacityBounds,
  auditDecimalPrecision,
  auditVocabCompatibility,
  detectVariantKeyCollisions,
} from "../compat/cchp/checks.ts";
import {
  collectExpectedTargetPaths,
  diffFieldMappings,
  FIELD_MAPPING_BY_PATH,
  FIELD_MAPPINGS,
  type FieldMappingEntry,
} from "../compat/cchp/field-mapping.ts";
import { runCompatVerification } from "../compat/cchp/verify.ts";

const REPO_ROOT = resolve(import.meta.dir, "..");

describe("CCHP CPT Appendix A & B baseline locks", () => {
  test("locks exact provenance and all cardinalities (34/32/24/38/27/8/18/6/9/17/154/243/15)", () => {
    expect(CCHP_BASELINE_PROVENANCE.schemaV1).toBe("cchp.pricing-table/v1");
    expect(CCHP_BASELINE_PROVENANCE.schemaV2).toBe("cchp.pricing-table/v2");
    expect(CCHP_BASELINE_PROVENANCE.cptRevision).toBe(2);
    expect(CCHP_BASELINE_PROVENANCE.currency).toBe("USD");

    const integrity = auditBaselineIntegrity(REPO_ROOT);
    expect(integrity.errors).toEqual([]);
    expect(integrity.ok).toBe(true);

    expect(WEBSITE_PRICING_MODEL_FIELDS).toHaveLength(34);
    expect(GO_CPT_MODEL_FIELDS).toHaveLength(32);
    expect(NESTED_TYPE_SPECS).toHaveLength(24);
    expect(ENT_MODEL_FIELDS).toHaveLength(38);
    expect(MODEL_COMPATIBILITY_FIELDS).toHaveLength(27);
    expect(COMPANION_ENT_BILLING_TABLES).toHaveLength(8);
    expect(CCHP_CAPABILITIES).toHaveLength(18);
    expect(GO_PROTOCOLS).toHaveLength(6);
    expect(WEBSITE_PROTOCOLS).toHaveLength(5);
    expect(GO_TRIGGERS).toHaveLength(9);
    expect(WEBSITE_TRACK_TRIGGERS).toHaveLength(6);
    expect(GO_PRICE_UNITS).toHaveLength(17);
    expect(WEBSITE_PRICE_UNITS).toHaveLength(15);
    expect(WEBSITE_CHARGE_KEYS).toHaveLength(45);
    expect(GO_STATIC_CHARGE_KEYS).toHaveLength(154);
    expect(GO_CHARGE_UNIT_PAIRS).toHaveLength(243);
    expect(CCHP_CHARGE_ALIASES).toHaveLength(15);

    expect(integrity.counts.nestedFieldsTotal).toBe(155);
    expect(integrity.counts.companionEntFieldsTotal).toBe(73);
    expect(integrity.counts).toMatchObject({
      websitePricingModelFields: CCHP_BASELINE_COUNTS.websitePricingModelFields,
      goCptModelFields: CCHP_BASELINE_COUNTS.goCptModelFields,
      nestedTypes: CCHP_BASELINE_COUNTS.nestedTypes,
      entModelFields: CCHP_BASELINE_COUNTS.entModelFields,
      modelCompatibilityFields: CCHP_BASELINE_COUNTS.modelCompatibilityFields,
      companionEntTables: CCHP_BASELINE_COUNTS.companionEntTables,
      capabilities: CCHP_BASELINE_COUNTS.capabilities,
      goProtocols: CCHP_BASELINE_COUNTS.goProtocols,
      goTriggers: CCHP_BASELINE_COUNTS.goTriggers,
      goPriceUnits: CCHP_BASELINE_COUNTS.goPriceUnits,
      goStaticChargeKeys: CCHP_BASELINE_COUNTS.goStaticChargeKeys,
      goChargeUnitPairs: CCHP_BASELINE_COUNTS.goChargeUnitPairs,
      chargeAliases: CCHP_BASELINE_COUNTS.chargeAliases,
    });
  });

  test("locks exact Website vs Go field and closed-enum deltas", () => {
    const goModelSet = new Set<string>(GO_CPT_MODEL_FIELDS);
    const websiteOnly = WEBSITE_PRICING_MODEL_FIELDS.filter((f) => !goModelSet.has(f)).sort();
    expect(websiteOnly).toEqual([...WEBSITE_ONLY_PRICING_MODEL_FIELDS].sort());
    expect(websiteOnly).toEqual(["delisted_at", "model_origin"]);

    const webProtoSet = new Set<string>(WEBSITE_PROTOCOLS);
    expect(GO_PROTOCOLS.filter((p) => !webProtoSet.has(p))).toEqual([...WEBSITE_MISSING_PROTOCOLS]);
    expect([...WEBSITE_MISSING_PROTOCOLS]).toEqual(["mistral"]);

    const webTriggerSet = new Set<string>(WEBSITE_TRACK_TRIGGERS);
    expect(GO_TRIGGERS.filter((t) => !webTriggerSet.has(t))).toEqual([...WEBSITE_MISSING_TRIGGERS]);
    expect([...WEBSITE_MISSING_TRIGGERS]).toEqual([
      "output_tokens_above",
      "output_tokens_below",
      "schedule_window",
    ]);

    const webUnitSet = new Set<string>(WEBSITE_PRICE_UNITS);
    expect(GO_PRICE_UNITS.filter((u) => !webUnitSet.has(u))).toEqual([
      ...WEBSITE_MISSING_PRICE_UNITS,
    ]);
    expect([...WEBSITE_MISSING_PRICE_UNITS]).toEqual(["per_credit", "per_megapixel"]);
  });

  test("locks exact 154 static charge keys and 243 (charge_key, unit) pairs against Go expansion rules", () => {
    const imageQualities = ["low", "medium", "high", "hd", "xhigh", "max"];
    const imageBuckets = ["512px", "1024px", "2048px", "4096px", "8192px"];
    const videoTiers = ["480p", "540p", "720p", "768p", "1080p", "2k", "4k"];
    const videoModes = ["std", "pro", "fast"];

    const keySet = new Set<string>(GO_STATIC_CHARGE_KEYS);
    const pairSet = new Set<string>(GO_CHARGE_UNIT_PAIRS.map(([k, u]) => `${k}|${u}`));

    // Spot-check all 6 quality-only & 30 bucket x quality image keys
    for (const q of imageQualities) {
      expect(keySet.has(`image_output_${q}`)).toBe(true);
      expect(pairSet.has(`image_output_${q}|per_image`)).toBe(true);
      for (const b of imageBuckets) {
        expect(keySet.has(`image_output_${b}_${q}`)).toBe(true);
        expect(pairSet.has(`image_output_${b}_${q}|per_image`)).toBe(true);
      }
    }

    // Spot-check video expansion matrix (base, audio, tier, mode, tier+mode, tier+mode+audio)
    expect(pairSet.has("video_output|per_request")).toBe(true);
    expect(pairSet.has("video_output|per_M_tokens")).toBe(true);
    expect(pairSet.has("video_output|per_second")).toBe(true);
    expect(pairSet.has("video_output|per_minute")).toBe(true);
    expect(pairSet.has("video_output_audio|per_M_tokens")).toBe(true);
    expect(pairSet.has("video_output_audio|per_request")).toBe(false);

    for (const tier of videoTiers) {
      expect(pairSet.has(`video_output_${tier}|per_M_tokens`)).toBe(true);
      expect(pairSet.has(`video_output_${tier}_audio|per_M_tokens`)).toBe(false);
      for (const mode of videoModes) {
        expect(keySet.has(`video_output_${tier}_${mode}`)).toBe(true);
        expect(keySet.has(`video_output_${tier}_${mode}_audio`)).toBe(true);
        expect(pairSet.has(`video_output_${tier}_${mode}|per_second`)).toBe(true);
        expect(pairSet.has(`video_output_${tier}_${mode}|per_minute`)).toBe(true);
        expect(pairSet.has(`video_output_${tier}_${mode}|per_M_tokens`)).toBe(false);
      }
    }

    // Verify all 8 companion Ent billing tables exact field counts
    const tableCounts = Object.fromEntries(
      COMPANION_ENT_BILLING_TABLES.map((t) => [t.table, t.fields.length]),
    );
    expect(tableCounts).toEqual({
      ModelAlias: 12,
      ModelChargeBase: 13,
      ModelPriceTrack: 11,
      ModelPriceTrackCharge: 4,
      ModelPriceTierCharge: 16,
      ResourcePrice: 8,
      PriceUnit: 3,
      ChargeCatalog: 6,
    });
  });
});

describe("Two-way target-path field mapping completeness", () => {
  test("covers 100% of Appendix A.4, A.5, and B target paths with zero missing/extra drift", () => {
    const expected = collectExpectedTargetPaths();
    // 34 PricingModel + 155 nested + 38 ent.Model + 27 ent.ModelCompatibility + 73 companion Ent = 327
    expect(expected).toHaveLength(327);

    const diff = diffFieldMappings();
    expect(diff.ok).toBe(true);
    expect(diff.expectedCount).toBe(327);
    expect(diff.mappedCount).toBe(327);
    expect(diff.missingFromMapping).toEqual([]);
    expect(diff.extraInMapping).toEqual([]);
    expect(diff.duplicateTargetPaths).toEqual([]);
    expect(diff.invalidEntries).toEqual([]);

    // Spot-check critical pitfall mappings
    expect(FIELD_MAPPING_BY_PATH.get("PricingModel.model_origin")?.owner).toBe("policy");
    expect(FIELD_MAPPING_BY_PATH.get("PricingModel.delisted_at")?.owner).toBe("legacy");
    expect(FIELD_MAPPING_BY_PATH.get("ent.Model.provider_family")?.owner).toBe("legacy");
    expect(FIELD_MAPPING_BY_PATH.get("ent.Model.context_window")?.defaultConfidence).toBe("lossy");
    expect(FIELD_MAPPING_BY_PATH.get("ent.Model.org_disabled")?.owner).toBe("policy");
    expect(FIELD_MAPPING_BY_PATH.get("ent.ModelCompatibility.variantPriority")?.owner).toBe(
      "policy",
    );
  });

  test("strictly flags missing, extra, duplicate, and source-less direct/derived mappings", () => {
    const missingOne = FIELD_MAPPINGS.slice(1);
    const missingDiff = diffFieldMappings(missingOne);
    expect(missingDiff.ok).toBe(false);
    expect(missingDiff.missingFromMapping).toEqual([FIELD_MAPPINGS[0]!.targetPath]);

    const rogueEntry: FieldMappingEntry = {
      targetPath: "PricingModel.nonexistent_field",
      type: "string",
      requiredIf: "never",
      owner: "policy",
      sourcePaths: [],
      rule: "rogue test entry",
      defaultConfidence: "unknown",
      loss: "none",
      fixtures: [],
    };
    const extraDiff = diffFieldMappings([...FIELD_MAPPINGS, rogueEntry]);
    expect(extraDiff.ok).toBe(false);
    expect(extraDiff.extraInMapping).toEqual(["PricingModel.nonexistent_field"]);

    const dupDiff = diffFieldMappings([...FIELD_MAPPINGS, FIELD_MAPPINGS[0]!]);
    expect(dupDiff.ok).toBe(false);
    expect(dupDiff.duplicateTargetPaths).toEqual([FIELD_MAPPINGS[0]!.targetPath]);

    const invalidDirect: FieldMappingEntry[] = FIELD_MAPPINGS.map((entry) =>
      entry.targetPath === "PricingModel.display_name" ? { ...entry, sourcePaths: [] } : entry,
    );
    const invalidDiff = diffFieldMappings(invalidDirect);
    expect(invalidDiff.ok).toBe(false);
    expect(invalidDiff.invalidEntries).toHaveLength(1);
    expect(invalidDiff.invalidEntries[0]?.targetPath).toBe("PricingModel.display_name");
  });
});

describe("Charge alias scale conversion checks (15 locked aliases)", () => {
  test("verifies maps -> google_maps_grounding 1000x scale and rejects 1x underbilling", () => {
    const ok = auditAliasScale("maps", "google_maps_grounding", "per_request", 1000, "0.025");
    expect(ok.ok).toBe(true);
    expect(ok.known).toBe(true);
    expect(ok.expectedTargetKey).toBe("google_maps_grounding");
    expect(ok.expectedTargetUnit).toBe("per_k_calls");
    expect(ok.expectedScale).toBe(1000);
    expect(ok.conversionErrorFactor).toBe(1);
    expect(ok.convertedSampleUsd?.rounded).toBe("25");
    expect(ok.convertedSampleUsd?.precisionLoss).toBe(false);

    const wrongScale = auditAliasScale("maps", "google_maps_grounding", "per_request", 1, "0.025");
    expect(wrongScale.ok).toBe(false);
    expect(wrongScale.scaleMatches).toBe(false);
    expect(wrongScale.conversionErrorFactor).toBe(1000);
    expect(wrongScale.message).toContain("1000x error");

    const enterpriseOk = auditAliasScale(
      "enterprise_web_search",
      "google_search_grounding",
      "per_request",
      1000,
      "0.035",
    );
    expect(enterpriseOk.ok).toBe(true);
    expect(enterpriseOk.convertedSampleUsd?.rounded).toBe("35");

    const wrongUnit = auditAliasScale("maps", "google_maps_grounding", "per_k_calls", 1000);
    expect(wrongUnit.ok).toBe(false);
    expect(wrongUnit.known).toBe(false);
    expect(wrongUnit.message).toContain("per_request");

    // All 15 locked aliases pass against themselves
    for (const spec of CCHP_CHARGE_ALIASES) {
      const check = auditAliasScale(
        spec.sourceKey,
        spec.targetKey,
        spec.sourceUnit,
        spec.priceScale,
      );
      expect(check.ok).toBe(true);
    }
  });
});

describe("Decimal half-even precision, underflow, overflow, and FX audit", () => {
  test("audits USD prices at 1e10 scale with ROUND_HALF_EVEN without mutating inputs", () => {
    const exactRes = auditDecimalPrecision("2.5000", "usd_price", { currency: "USD" });
    expect(exactRes).toMatchObject({
      exact: "2.5",
      rounded: "2.5",
      scaledInt64: "25000000000",
      precisionLoss: false,
      nonZeroRoundedToZero: false,
      overflow: false,
      requiresFx: false,
    });

    // Exact 1e-10 smallest non-zero unit
    const minUnit = auditDecimalPrecision("0.0000000001", "usd_price");
    expect(minUnit.precisionLoss).toBe(false);
    expect(minUnit.nonZeroRoundedToZero).toBe(false);
    expect(minUnit.scaledInt64).toBe("1");

    // Half-even tie at 0.5 units -> rounds to even (0) -> non-zero underflow!
    const tieZero = auditDecimalPrecision("0.00000000005", "usd_price");
    expect(tieZero.rounded).toBe("0");
    expect(tieZero.scaledInt64).toBe("0");
    expect(tieZero.precisionLoss).toBe(true);
    expect(tieZero.nonZeroRoundedToZero).toBe(true);

    // Strictly below 0.5 units -> underflow
    const subHalf = auditDecimalPrecision("0.00000000004", "usd_price");
    expect(subHalf.rounded).toBe("0");
    expect(subHalf.nonZeroRoundedToZero).toBe(true);

    // Half-even tie at 1.5 units -> rounds to even (2)
    const tieUp = auditDecimalPrecision("0.00000000015", "usd_price");
    expect(tieUp.rounded).toBe("0.0000000002");
    expect(tieUp.scaledInt64).toBe("2");
    expect(tieUp.precisionLoss).toBe(true);
    expect(tieUp.nonZeroRoundedToZero).toBe(false);

    // Half-even tie at 2.5 units -> rounds to even (2)
    const tieDown = auditDecimalPrecision("0.00000000025", "usd_price");
    expect(tieDown.rounded).toBe("0.0000000002");
    expect(tieDown.scaledInt64).toBe("2");
    expect(tieDown.precisionLoss).toBe(true);

    // Int64 boundary & overflow
    const maxExact = auditDecimalPrecision("922337203.6854775807", "usd_price");
    expect(maxExact.overflow).toBe(false);
    expect(maxExact.scaledInt64).toBe("9223372036854775807");

    const overflowDirect = auditDecimalPrecision("922337203.6854775808", "usd_price");
    expect(overflowDirect.overflow).toBe(true);
    expect(overflowDirect.scaledInt64).toBeNull();

    const overflowViaRounding = auditDecimalPrecision("922337203.68547758076", "usd_price");
    expect(overflowViaRounding.overflow).toBe(true);
    expect(overflowViaRounding.precisionLoss).toBe(true);

    // Negative price flagged as overflow (Go ParseUSDUnits rejects negatives)
    const negative = auditDecimalPrecision("-0.01", "usd_price");
    expect(negative.overflow).toBe(true);

    // Non-USD requires FX
    const cnyPrice = auditDecimalPrecision("14.5", "usd_price", { currency: "CNY" });
    expect(cnyPrice.requiresFx).toBe(true);
    expect(cnyPrice.exact).toBe("14.5");
  });

  test("audits multipliers at 1e6 PPM scale with ROUND_HALF_EVEN and rejects invalid strings", () => {
    const exactMult = auditDecimalPrecision("1.5", "multiplier");
    expect(exactMult).toMatchObject({
      exact: "1.5",
      rounded: "1.5",
      scaledInt64: "1500000",
      precisionLoss: false,
      nonZeroRoundedToZero: false,
      overflow: false,
      requiresFx: false,
    });

    const underflow = auditDecimalPrecision("0.0000005", "multiplier");
    expect(underflow.rounded).toBe("0");
    expect(underflow.precisionLoss).toBe(true);
    expect(underflow.nonZeroRoundedToZero).toBe(true);

    const tieUp = auditDecimalPrecision("1.0000015", "multiplier");
    expect(tieUp.rounded).toBe("1.000002");
    expect(tieUp.precisionLoss).toBe(true);

    const tieDown = auditDecimalPrecision("1.0000025", "multiplier");
    expect(tieDown.rounded).toBe("1.000002");
    expect(tieDown.precisionLoss).toBe(true);

    const multMax = auditDecimalPrecision("9223372036854.775807", "multiplier");
    expect(multMax.overflow).toBe(false);

    const multOverflow = auditDecimalPrecision("9223372036854.775808", "multiplier");
    expect(multOverflow.overflow).toBe(true);

    expect(() => auditDecimalPrecision("1e-5", "usd_price")).toThrow();
    expect(() => auditDecimalPrecision(" 1.0 ", "usd_price")).toThrow();
    expect(() => auditDecimalPrecision("", "multiplier")).toThrow();
  });
});

describe("Variant (provider, region, offering) collision detection", () => {
  test("detects Frankfurt global vs EU processing scope collision on Variant.Key()", () => {
    const result = detectVariantKeyCollisions([
      {
        provider: "alibaba-bailian",
        region: "eu-central-1",
        processingScope: "global",
        label: "Qwen3-VL-Plus Frankfurt Global",
      },
      {
        provider: "alibaba-bailian",
        region: "eu-central-1",
        processingScope: "eu",
        label: "Qwen3-VL-Plus Frankfurt EU",
      },
      {
        provider: "alibaba-bailian",
        region: "ap-southeast-1",
        processingScope: "global",
        label: "Qwen3-VL-Plus Singapore",
      },
    ]);

    expect(result.ok).toBe(false);
    expect(result.hasCollisions).toBe(true);
    expect(result.totalEntries).toBe(3);
    expect(result.uniqueKeys).toBe(2);
    expect(result.collisions).toHaveLength(1);
    expect(result.collisions[0]?.variantKey).toBe("alibaba-bailian|eu-central-1|");
    expect(result.collisions[0]?.processingScopes).toEqual(["eu", "global"]);
    expect(result.collisions[0]?.reason).toContain("distinct processing scopes");
  });

  test("passes when disambiguated via offering and flags invalid '|' delimiter", () => {
    const clean = detectVariantKeyCollisions([
      {
        provider: "alibaba-bailian",
        region: "eu-central-1",
        offering: "scope:global",
        processingScope: "global",
        label: "Frankfurt Global",
      },
      {
        provider: "alibaba-bailian",
        region: "eu-central-1",
        offering: "scope:eu",
        processingScope: "eu",
        label: "Frankfurt EU",
      },
    ]);
    expect(clean.ok).toBe(true);
    expect(clean.hasCollisions).toBe(false);

    const invalid = detectVariantKeyCollisions([
      {
        provider: "bad|provider",
        region: " eu-central-1 ",
        label: "Malformed key",
      },
    ]);
    expect(invalid.ok).toBe(false);
    expect(invalid.invalidKeys).toHaveLength(2);
  });
});

describe("Capacity bounds audit (Website 48 MiB & Go 128 MiB)", () => {
  test("passes at exact upper bounds and distinguishes Website vs Go payload limits", () => {
    const atLimit = auditCapacityBounds({
      models: CCHP_CAPACITY_BOUNDS.maxModels,
      resources: CCHP_CAPACITY_BOUNDS.maxResources,
      maxVariantsPerModel: CCHP_CAPACITY_BOUNDS.maxVariantsPerModel,
      maxAliasesPerModel: CCHP_CAPACITY_BOUNDS.maxAliasesPerModel,
      maxAliasBytes: CCHP_CAPACITY_BOUNDS.maxAliasBytes,
      maxTracksPerVariant: CCHP_CAPACITY_BOUNDS.maxTracksPerVariant,
      maxTriggersPerTrack: CCHP_CAPACITY_BOUNDS.maxTriggersPerTrack,
      maxTierBindings: CCHP_CAPACITY_BOUNDS.maxTierBindings,
      maxTriggerGroupsPerTierBinding: CCHP_CAPACITY_BOUNDS.maxTriggerGroupsPerTierBinding,
      maxHeaderPatternBytes: CCHP_CAPACITY_BOUNDS.maxHeaderPatternBytes,
      maxScheduleWindows: CCHP_CAPACITY_BOUNDS.maxScheduleWindows,
      tableBytes: CCHP_CAPACITY_BOUNDS.websiteMaxBytes,
    });
    expect(atLimit.ok).toBe(true);
    expect(atLimit.websiteOk).toBe(true);
    expect(atLimit.goOk).toBe(true);

    // 60 MiB: exceeds Website (48 MiB) but within Go (128 MiB)
    const middleBytes = auditCapacityBounds({ tableBytes: 60 * 1024 * 1024 });
    expect(middleBytes.ok).toBe(false);
    expect(middleBytes.websiteOk).toBe(false);
    expect(middleBytes.goOk).toBe(true);
    expect(middleBytes.violations).toHaveLength(1);
    expect(middleBytes.violations[0]?.scope).toBe("website");

    // 140 MiB + entity overflows: fails both Website & Go
    const overflow = auditCapacityBounds({
      models: 20_001,
      resources: 257,
      maxVariantsPerModel: 257,
      maxAliasesPerModel: 257,
      maxTracksPerVariant: 33,
      maxTriggersPerTrack: 9,
      maxTierBindings: 17,
      maxScheduleWindows: 33,
      tableBytes: 140 * 1024 * 1024,
    });
    expect(overflow.ok).toBe(false);
    expect(overflow.websiteOk).toBe(false);
    expect(overflow.goOk).toBe(false);
    expect(overflow.violations.length).toBe(10);
  });
});

describe("T24 open-vocab compatibility delta reporting (non-blocking)", () => {
  test("classifies supported_both, supported_go_only, and new unmapped_in_cchp_v1 terms cleanly without failing verification", () => {
    const tempRoot = mkdtempSync(join(tmpdir(), "cchp-t24-vocab-"));
    try {
      const writeVocab = (relPath: string, content: string) => {
        const full = join(tempRoot, relPath);
        mkdirSync(resolve(full, ".."), { recursive: true });
        writeFileSync(full, content, "utf8");
      };

      // price-units: both, go-only, and brand new T24 unit
      writeVocab(
        "vocab/price-units/core/per-m-tokens.jsonc",
        `// Standard token unit\n{ "domain": "price-units", "key": "per-m-tokens", "code": "per_M_tokens" }\n`,
      );
      writeVocab(
        "vocab/price-units/core/per-credit.jsonc",
        `{ "domain": "price-units", "key": "per-credit", "code": "per_credit" }\n`,
      );
      writeVocab(
        "vocab/price-units/core/per-page.jsonc",
        `// New open-vocab unit not in CCHP v1 (T24)\n{ "domain": "price-units", "key": "per-page", "code": "per_page" }\n`,
      );

      // features: both + new unmapped feature
      writeVocab(
        "vocab/features/core/vision.jsonc",
        `{ "domain": "features", "key": "vision", "code": "vision" }\n`,
      );
      writeVocab(
        "vocab/features/anthropic/adaptive-thinking.jsonc",
        `{ "domain": "features", "key": "adaptive-thinking", "code": "adaptive_thinking" }\n`,
      );

      // protocols: both, go-only (mistral), and new unmapped protocol
      writeVocab(
        "vocab/protocols/openai/openai-responses.jsonc",
        `{ "domain": "protocols", "key": "openai-responses", "code": "openai-responses" }\n`,
      );
      writeVocab(
        "vocab/protocols/mistral/mistral.jsonc",
        `{ "domain": "protocols", "key": "mistral", "code": "mistral" }\n`,
      );
      writeVocab(
        "vocab/protocols/aws/bedrock-converse.jsonc",
        `{ "domain": "protocols", "key": "bedrock-converse", "code": "aws-bedrock-converse" }\n`,
      );

      // triggers: both, go-only (schedule_window), and new unmapped trigger
      writeVocab(
        "vocab/triggers/core/input-tokens-above.jsonc",
        `{ "domain": "triggers", "key": "input-tokens-above", "code": "input_tokens_above" }\n`,
      );
      writeVocab(
        "vocab/triggers/core/schedule-window.jsonc",
        `{ "domain": "triggers", "key": "schedule-window", "code": "schedule_window" }\n`,
      );
      writeVocab(
        "vocab/triggers/core/processing-scope-matches.jsonc",
        `{ "domain": "triggers", "key": "processing-scope-matches", "code": "processing_scope_matches" }\n`,
      );

      // charge-keys: both (prompt), go-only (video_output_480p), and new unmapped charge key
      writeVocab(
        "vocab/charge-keys/core/prompt.jsonc",
        `{ "domain": "charge-keys", "key": "prompt", "code": "prompt" }\n`,
      );
      writeVocab(
        "vocab/charge-keys/media/video-output-480p.jsonc",
        `{ "domain": "charge-keys", "key": "video-output-480p", "code": "video_output_480p" }\n`,
      );
      writeVocab(
        "vocab/charge-keys/ocr/ocr-page-input.jsonc",
        `{ "domain": "charge-keys", "key": "ocr-page-input", "code": "ocr_page_input" }\n`,
      );

      const vocabReport = auditVocabCompatibility(tempRoot);
      expect(vocabReport.nonBlocking).toBe(true);
      expect(vocabReport.parseErrors).toEqual([]);

      expect(vocabReport.domains["price-units"].supportedBoth).toEqual(["per_M_tokens"]);
      expect(vocabReport.domains["price-units"].supportedGoOnly).toEqual(["per_credit"]);
      expect(vocabReport.domains["price-units"].unmappedInCchpV1).toEqual(["per_page"]);

      expect(vocabReport.domains.features.supportedBoth).toEqual(["vision"]);
      expect(vocabReport.domains.features.unmappedInCchpV1).toEqual(["adaptive_thinking"]);

      expect(vocabReport.domains.protocols.supportedBoth).toEqual(["openai-responses"]);
      expect(vocabReport.domains.protocols.supportedGoOnly).toEqual(["mistral"]);
      expect(vocabReport.domains.protocols.unmappedInCchpV1).toEqual(["aws-bedrock-converse"]);

      expect(vocabReport.domains.triggers.supportedBoth).toEqual(["input_tokens_above"]);
      expect(vocabReport.domains.triggers.supportedGoOnly).toEqual(["schedule_window"]);
      expect(vocabReport.domains.triggers.unmappedInCchpV1).toEqual(["processing_scope_matches"]);

      expect(vocabReport.domains["charge-keys"].supportedBoth).toEqual(["prompt"]);
      expect(vocabReport.domains["charge-keys"].supportedGoOnly).toEqual(["video_output_480p"]);
      expect(vocabReport.domains["charge-keys"].unmappedInCchpV1).toEqual(["ocr_page_input"]);

      expect(vocabReport.totals).toEqual({
        totalTerms: 14,
        supportedBoth: 5,
        supportedGoOnly: 4,
        unmappedInCchpV1: 5,
      });

      // Crucial T24 guarantee: unmapped open-vocab terms MUST NOT fail verification!
      const verifyResult = runCompatVerification(tempRoot);
      expect(verifyResult.ok).toBe(true);
      expect(verifyResult.errors).toEqual([]);
      expect(verifyResult.vocab.totals.unmappedInCchpV1).toBe(5);
    } finally {
      rmSync(tempRoot, { recursive: true, force: true });
    }
  });

  test("passes full verification against live model-registry workspace", () => {
    const summary = runCompatVerification(REPO_ROOT);
    expect(summary.errors).toEqual([]);
    expect(summary.ok).toBe(true);
  });
});
