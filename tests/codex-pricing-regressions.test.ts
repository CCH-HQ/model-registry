import { describe, expect, test } from "bun:test";
import path from "node:path";
import Decimal from "decimal.js";
import { loadRegistry } from "../rules/loader.ts";
import {
  detectPriceConflicts,
  evaluateTariff,
  getUnitDenominator,
  validatePricing,
} from "../rules/pricing.ts";
import type { LoadedRecord, RegistryCatalog } from "../rules/types.ts";
import { chargeSpecSchema, type Tariff, tariffSchema } from "../schemas/index.ts";
import { buildJsonSchema } from "../tools/schema-gen.ts";

const REPO_ROOT = path.resolve(import.meta.dir, "..");
const TEST_SOURCE = "https://example.com/pricing";
const liveCatalog = loadRegistry(REPO_ROOT);

function getLiveCalendars() {
  return new Map([...liveCatalog.calendars.entries()].map(([id, rec]) => [id, rec.data]));
}

function makeLoadedTariff(id: string, file: string, data: Tariff): LoadedRecord<Tariff> {
  return {
    id,
    kind: "tariff",
    file,
    absPath: path.join(REPO_ROOT, file),
    raw: JSON.stringify(data, null, 2),
    data,
  };
}

function makeSyntheticCatalog(
  tariffs: Map<string, LoadedRecord<Tariff>>,
  calendars: RegistryCatalog["calendars"] = new Map(),
): RegistryCatalog {
  return {
    rootDir: REPO_ROOT,
    orgs: new Map(),
    families: new Map(),
    models: new Map(),
    snapshots: new Map(),
    providers: new Map(),
    services: new Map(),
    bindings: new Map(),
    tariffs,
    resources: new Map(),
    calendars,
    benchmarks: new Map(),
    results: new Map(),
    sources: new Map(),
    events: new Map(),
    icons: new Map(),
    vocabs: new Map(),
    histories: new Map(),
    coverages: new Map(),
    allRecords: new Map(),
    fileToIds: new Map(),
    idToFile: new Map(),
    forwardDeps: new Map(),
    reverseDeps: new Map(),
    diagnostics: [],
  };
}

function makeMinimalTariff(overrides: Partial<Tariff> = {}): Tariff {
  return {
    offer: "test-offer",
    service: "service:test/provider/api",
    target: "model:test/model-a",
    unit: "per_M_tokens",
    coverage: "complete",
    quotes: {
      USD: {
        source: TEST_SOURCE,
        pricingStatus: "public",
        charges: {
          input: "1.00",
          output: "2.00",
        },
      },
    },
    ...overrides,
  };
}

describe("P0-01 — Pricing unit denominators & tariff-level unit inheritance", () => {
  test("all 6 live repository non-token tariffs evaluate to exact expected totals", () => {
    // 1. Cohere Rerank v3.5: 1,000 search units @ $2.00 / per_k_search_units = $2.00
    const cohereRerank = liveCatalog.tariffs.get(
      "service:cohere/cohere-api/api#prices/rerank-v3-5",
    )!.data;
    const rerankRes = evaluateTariff(cohereRerank, {
      currency: "USD",
      usage: { meters: { rerank: 1000 } },
    });
    expect(rerankRes.status).toBe("priced");
    expect(rerankRes.total).toBe("2");

    // 2. Mistral OCR 4.1: 1,000 calls @ $4.00 / per_k_calls = $4.00
    const mistralOcr = liveCatalog.tariffs.get(
      "service:mistral/la-plateforme/api#prices/mistral-ocr-4-1",
    )!.data;
    const ocrRes = evaluateTariff(mistralOcr, {
      currency: "USD",
      usage: { input: 1000 },
    });
    expect(ocrRes.status).toBe("priced");
    expect(ocrRes.total).toBe("4");

    // 3. Google Lyria 4: 1 song @ $0.10 / per_song = $0.10
    const lyria = liveCatalog.tariffs.get(
      "service:google/gemini-api/generativelanguage#prices/lyria-4",
    )!.data;
    const lyriaRes = evaluateTariff(lyria, {
      currency: "USD",
      processingScope: "global",
      usage: { meters: { audio_output: 1 } },
    });
    expect(lyriaRes.status).toBe("priced");
    expect(lyriaRes.total).toBe("0.1");

    // 4. OpenAI Sora 2: inherits tariff.unit="per_second" (quote.USD omits unit), 1 second @ $0.10 = $0.10
    const sora2 = liveCatalog.tariffs.get("service:openai/openai-api/api#prices/sora-2")!.data;
    expect(sora2.quotes.USD?.unit).toBeUndefined();
    expect(sora2.unit).toBe("per_second");
    const soraRes = evaluateTariff(sora2, {
      currency: "USD",
      usage: { meters: { video_output: 1 } },
    });
    expect(soraRes.status).toBe("priced");
    expect(soraRes.total).toBe("0.1");

    // 5. Tencent Hunyuan 3D Pro: 25 credits @ $0.02 / per_credit = $0.50
    const hunyuan3d = liveCatalog.tariffs.get(
      "service:tencent/tencent-cloud/hunyuan-3d-api#prices/hunyuan-3d-pro",
    )!.data;
    const hunyuanRes = evaluateTariff(hunyuan3d, {
      currency: "USD",
      processingScope: "multi-region",
      usage: { meters: { credit: 25 } },
    });
    expect(hunyuanRes.status).toBe("priced");
    expect(hunyuanRes.total).toBe("0.5");

    // 6. xAI Voice Transcribe 2.0: 1 hour @ $0.10 / per_hour = $0.10
    const xaiTranscribe = liveCatalog.tariffs.get(
      "service:xai/xai-api/api#prices/grok-voice-transcribe-2.0-payg",
    )!.data;
    const xaiRes = evaluateTariff(xaiTranscribe, {
      currency: "USD",
      processingScope: "global",
      usage: { meters: { transcription: 1 } },
    });
    expect(xaiRes.status).toBe("priced");
    expect(xaiRes.total).toBe("0.1");
  });

  test("enforces exact precedence: charge.denominator -> charge.unit -> quote.unit -> tariff.unit", () => {
    const tariff = makeMinimalTariff({
      unit: "per_second", // denom 1
      quotes: {
        USD: {
          source: TEST_SOURCE,
          pricingStatus: "public",
          unit: "per_k_tokens", // denom 1,000
          charges: {
            from_denom: { price: "5", unit: "per_M_tokens", denominator: "10" }, // denom 10 wins
            from_charge_unit: { price: "5", unit: "per_M_tokens" }, // denom 1,000,000 wins
            from_quote_unit: "5", // denom 1,000 wins
          },
        },
        EUR: {
          source: TEST_SOURCE,
          pricingStatus: "public",
          // quote.unit omitted -> inherits tariff.unit ("per_second" -> denom 1)
          charges: {
            from_tariff_unit: "5",
          },
        },
      },
    });

    const usd = evaluateTariff(tariff, {
      currency: "USD",
      usage: {
        meters: {
          from_denom: 10,
          from_charge_unit: 1_000_000,
          from_quote_unit: 1_000,
        },
      },
    });
    expect(usd.status).toBe("priced");
    expect(usd.breakdown?.from_denom).toBe("5");
    expect(usd.breakdown?.from_charge_unit).toBe("5");
    expect(usd.breakdown?.from_quote_unit).toBe("5");
    expect(usd.total).toBe("15");

    const eur = evaluateTariff(tariff, {
      currency: "EUR",
      usage: { meters: { from_tariff_unit: 2 } },
    });
    expect(eur.status).toBe("priced");
    expect(eur.total).toBe("10");
  });

  test("unknown or missing unit returns undecided instead of silently falling back to 1_000_000", () => {
    expect(getUnitDenominator(undefined)).toBeUndefined();
    expect(getUnitDenominator("")).toBeUndefined();
    expect(getUnitDenominator("per_mystery_widget")).toBeUndefined();
    expect(getUnitDenominator("per_0_tokens")).toBeUndefined();

    const unknownUnitTariff = makeMinimalTariff({
      unit: "per_mystery_widget",
      quotes: {
        USD: {
          source: TEST_SOURCE,
          pricingStatus: "public",
          charges: { input: "2.00" },
        },
      },
    });
    const res = evaluateTariff(unknownUnitTariff, {
      currency: "USD",
      usage: { input: 1000 },
    });
    expect(res.status).toBe("undecided");
    expect(res.reason).toBe("unsupported_unit:per_mystery_widget");

    const missingUnitTariff = makeMinimalTariff({
      unit: undefined,
      quotes: {
        USD: {
          source: TEST_SOURCE,
          pricingStatus: "public",
          charges: { input: "2.00" },
        },
      },
    });
    const missingRes = evaluateTariff(missingUnitTariff, {
      currency: "USD",
      usage: { input: 1000 },
    });
    expect(missingRes.status).toBe("undecided");
    expect(missingRes.reason).toBe("missing_unit_for_charge:input");
  });

  test("registry-wide invariant: every vocab price-unit and every live tariff quote unit is supported", () => {
    // 1. Every registered vocab/price-units/* code must be supported and match its declared denominator
    let priceUnitCount = 0;
    for (const [id, rec] of liveCatalog.vocabs) {
      if (!id.startsWith("vocab:price-units/")) {
        continue;
      }
      priceUnitCount++;
      const denom = getUnitDenominator(rec.data.code);
      expect(denom, `vocab price-unit '${rec.data.code}' must be supported`).toBeDefined();
      if (rec.data.denominator !== undefined) {
        expect(denom!.eq(new Decimal(rec.data.denominator))).toBe(true);
      }
    }
    expect(priceUnitCount).toBeGreaterThanOrEqual(20);

    // 2. Every unit used in any live public quote across providers/**/prices/*.jsonc must be supported
    const unsupported: string[] = [];
    for (const [id, rec] of liveCatalog.tariffs) {
      const t = rec.data;
      for (const [ccy, q] of Object.entries(t.quotes)) {
        if (q.pricingStatus && q.pricingStatus !== "public") {
          continue;
        }
        const quoteUnit = q.unit ?? t.unit;
        if (quoteUnit && !getUnitDenominator(quoteUnit)) {
          unsupported.push(`${id} (${ccy}): ${quoteUnit}`);
        }
        for (const [ck, spec] of Object.entries(q.charges ?? {})) {
          if (typeof spec === "object" && spec.unit && !getUnitDenominator(spec.unit)) {
            unsupported.push(`${id} (${ccy} charge ${ck}): ${spec.unit}`);
          }
        }
        for (const [rk, rule] of Object.entries(q.rules ?? {})) {
          if ("unit" in rule && rule.unit && !getUnitDenominator(rule.unit)) {
            unsupported.push(`${id} (${ccy} rule ${rk}): ${rule.unit}`);
          }
          if (rule.kind === "volume") {
            for (const [bk, band] of Object.entries(rule.bands)) {
              if (band.unit && !getUnitDenominator(band.unit)) {
                unsupported.push(`${id} (${ccy} rule ${rk} band ${bk}): ${band.unit}`);
              }
            }
          }
        }
      }
    }
    expect(unsupported).toEqual([]);
  });
});

describe("P1-10 — Zero denominator rejected by schema and runtime finite guards", () => {
  test("schema rejects zero/negative/non-canonical denominators while preserving free price='0'", () => {
    for (const bad of ["0", "0.0", "0.000", "-1", "-0.5", "01", "1e6", "Infinity", "NaN", ""]) {
      expect(chargeSpecSchema.safeParse({ price: "2", denominator: bad }).success, bad).toBe(false);
    }
    for (const good of ["1", "1000", "1000000", "0.5", "0.001", "1.25"]) {
      expect(chargeSpecSchema.safeParse({ price: "2", denominator: good }).success, good).toBe(
        true,
      );
    }
    // Free / zero-priced tiers remain valid!
    expect(chargeSpecSchema.safeParse("0").success).toBe(true);
    expect(chargeSpecSchema.safeParse({ price: "0", denominator: "1" }).success).toBe(true);
    expect(chargeSpecSchema.safeParse({ price: "0", status: "free" }).success).toBe(true);

    // JSON Schema Draft 2020-12 export succeeds without unrepresentable errors
    expect(() => buildJsonSchema("tariff")).not.toThrow();

    // Full tariff schema rejects denominator: "0"
    const invalidTariff = {
      ...makeMinimalTariff(),
      quotes: {
        USD: {
          source: TEST_SOURCE,
          pricingStatus: "public",
          charges: { input: { price: "2", denominator: "0" } },
        },
      },
    };
    expect(tariffSchema.safeParse(invalidTariff).success).toBe(false);
  });

  test("runtime guard returns undecided (never Infinity) when schema is bypassed in memory", () => {
    const bypassedTariff = makeMinimalTariff({
      quotes: {
        USD: {
          source: TEST_SOURCE,
          pricingStatus: "public",
          charges: {
            input: { price: "2", denominator: "0" },
          },
        },
      },
    });
    const res = evaluateTariff(bypassedTariff, {
      currency: "USD",
      usage: { input: 1000 },
    });
    expect(res.status).toBe("undecided");
    expect(res.total).toBeUndefined();
    expect(res.reason).toContain("invalid_denominator:input:0");

    // Static validatePricing also flags non-positive denominator if passed in memory
    const syntheticCatalog = makeSyntheticCatalog(
      new Map([
        [
          "service:test/provider/api#prices/zero-denom",
          makeLoadedTariff(
            "service:test/provider/api#prices/zero-denom",
            "providers/test/provider/services/api/prices/zero-denom.jsonc",
            bypassedTariff,
          ),
        ],
      ]),
    );
    const diags = validatePricing(syntheticCatalog);
    expect(diags.some((d) => d.ruleId === "PRICE_INVALID_DENOMINATOR")).toBe(true);
  });
});

describe("P1-08 — Tariff selection effective windows & strict commercial scope matching", () => {
  test("selects between live DeepSeek 2026 and 2027 tariffs cleanly across all 3 Codex timestamps", () => {
    const deepseek2026 = liveCatalog.tariffs.get(
      "service:deepseek/api/platform#prices/deepseek-flash",
    )!.data;
    const deepseek2027 = liveCatalog.tariffs.get(
      "service:deepseek/api/platform#prices/deepseek-flash-2027",
    )!.data;
    const calendars = getLiveCalendars();
    const usage = { input: 1_000_000, output: 1_000_000 };

    // 1. 2026-12-29 09:00 +08:00 (Tue morning peak) -> selects 2026 tariff
    const r2026 = evaluateTariff([deepseek2026, deepseek2027], {
      currency: "CNY",
      processingScope: "cn",
      timestamp: "2026-12-29T09:00:00+08:00",
      usage,
      calendars,
    });
    expect(r2026.status).toBe("priced");
    expect(r2026.matchedRateTable).toBe("peak");
    expect(r2026.total).toBe("10");

    // 2. 2027-01-01 10:00 +08:00 (New Year statutory holiday) -> selects 2027 tariff (offPeak)
    const r2027Holiday = evaluateTariff([deepseek2026, deepseek2027], {
      currency: "CNY",
      processingScope: "cn",
      timestamp: "2027-01-01T10:00:00+08:00",
      usage,
      calendars,
    });
    expect(r2027Holiday.status).toBe("priced");
    expect(r2027Holiday.matchedRateTable).toBe("offPeak");
    expect(r2027Holiday.total).toBe("5");

    // 3. 2027-01-05 10:00 +08:00 (Tue peak in 2027) -> selects 2027 tariff (peak)
    const r2027Peak = evaluateTariff([deepseek2026, deepseek2027], {
      currency: "CNY",
      processingScope: "cn",
      timestamp: "2027-01-05T10:00:00+08:00",
      usage,
      calendars,
    });
    expect(r2027Peak.status).toBe("priced");
    expect(r2027Peak.matchedRateTable).toBe("peak");
    expect(r2027Peak.total).toBe("10");

    // 4. Missing timestamp when windowed candidates exist -> undecided
    const missingTs = evaluateTariff([deepseek2026, deepseek2027], {
      currency: "CNY",
      processingScope: "cn",
      usage,
      calendars,
    });
    expect(missingTs.status).toBe("undecided");
    expect(missingTs.reason).toBe("missing_timestamp_for_effective_window");

    // 5. Out-of-window timestamp -> unknown
    const outOfWindow = evaluateTariff([deepseek2026, deepseek2027], {
      currency: "CNY",
      processingScope: "cn",
      timestamp: "2028-03-15T10:00:00+08:00",
      usage,
      calendars,
    });
    expect(outOfWindow.status).toBe("unknown");
    expect(outOfWindow.reason).toContain("outside_effective_window");
  });

  test("respects quote-level term overrides over tariff-level term", () => {
    const tariff = makeMinimalTariff({
      term: {
        kind: "effective",
        effectiveFrom: "2026-01-01",
        effectiveUntil: "2026-06-01",
      },
      quotes: {
        USD: {
          source: TEST_SOURCE,
          pricingStatus: "public",
          term: {
            kind: "effective",
            effectiveFrom: "2026-01-01",
            effectiveUntil: "2027-06-01",
          },
          charges: { input: "1.00" },
        },
      },
    });

    const active = evaluateTariff([tariff], {
      currency: "USD",
      timestamp: "2026-12-15T00:00:00Z",
      usage: { input: 1_000_000 },
    });
    expect(active.status).toBe("priced");
    expect(active.total).toBe("1");

    const ended = evaluateTariff([tariff], {
      currency: "USD",
      timestamp: "2027-07-01T00:00:00Z",
      usage: { input: 1_000_000 },
    });
    expect(ended.status).toBe("unknown");
    expect(ended.reason).toContain("outside_effective_window");
  });

  test("BytePlus Mini rejects incompatible market / accessRegion / billingEntity with status='unknown'", () => {
    const byteplusMini = liveCatalog.tariffs.get(
      "service:bytedance/volcengine-ark/byteplus-modelark#prices/seed-2-0-mini",
    )!.data;

    // Compatible scope -> priced
    const ok = evaluateTariff(byteplusMini, {
      currency: "USD",
      market: "GLOBAL",
      accessRegion: "ap-southeast",
      processingScope: "global",
      usage: { input: 1000, output: 1000 },
    });
    expect(ok.status).toBe("priced");

    // Incompatible market + accessRegion -> unknown (NEVER falls back!)
    const mismatchBoth = evaluateTariff(byteplusMini, {
      currency: "USD",
      market: "CN",
      accessRegion: "cn-beijing",
      processingScope: "global",
      usage: { input: 1000, output: 1000 },
    });
    expect(mismatchBoth.status).toBe("unknown");
    expect(mismatchBoth.reason).toBe("market_mismatch:CN");

    // Incompatible accessRegion alone -> unknown
    const mismatchRegion = evaluateTariff(byteplusMini, {
      currency: "USD",
      market: "GLOBAL",
      accessRegion: "cn-beijing",
      processingScope: "global",
      usage: { input: 1000, output: 1000 },
    });
    expect(mismatchRegion.status).toBe("unknown");
    expect(mismatchRegion.reason).toBe("access_region_mismatch:cn-beijing");

    // Incompatible billingEntity -> unknown
    const mismatchBilling = evaluateTariff(byteplusMini, {
      currency: "USD",
      market: "GLOBAL",
      accessRegion: "ap-southeast",
      processingScope: "global",
      billingEntity: "org:openai/openai",
      usage: { input: 1000, output: 1000 },
    });
    expect(mismatchBilling.status).toBe("unknown");
    expect(mismatchBilling.reason).toBe("billing_entity_mismatch:org:openai/openai");
  });
});

describe("P1-09 — Graduated billing modifiers & band completeness", () => {
  test("applies 50% batch modifier cleanly to graduated marginal rates", () => {
    const gradWithBatch = makeMinimalTariff({
      unit: "per_M_tokens",
      quotes: {
        USD: {
          source: TEST_SOURCE,
          pricingStatus: "public",
          rules: {
            tiered: {
              kind: "volume",
              mode: "graduated",
              basis: "input_tokens",
              affects: ["input"],
              bands: {
                tier1: { gte: 0, lte: 100_000, charges: { input: "0.10" } },
                tier2: { gt: 100_000, charges: { input: "0.20" } },
              },
            },
            batch: {
              kind: "service_tier",
              tier: "batch",
              effect: "multiplier",
              affects: ["input"],
              multiplier: "0.5",
            },
          },
        },
      },
    });

    // Single band: 100,000 * $0.10/M * 0.5 = $0.005 (NOT $0.01!)
    const singleBand = evaluateTariff(gradWithBatch, {
      currency: "USD",
      serviceTier: "batch",
      usage: { input: 100_000 },
    });
    expect(singleBand.status).toBe("priced");
    expect(singleBand.total).toBe("0.005");
    expect(singleBand.breakdown?.input).toBe("0.005");

    // Multi-band: (100k * $0.10/M + 50k * $0.20/M) * 0.5 = ($0.01 + $0.01) * 0.5 = $0.01
    const multiBand = evaluateTariff(gradWithBatch, {
      currency: "USD",
      serviceTier: "batch",
      usage: { input: 150_000 },
    });
    expect(multiBand.status).toBe("priced");
    expect(multiBand.total).toBe("0.01");

    // Without batch modifier: 100k * $0.10/M = $0.01
    const standard = evaluateTariff(gradWithBatch, {
      currency: "USD",
      usage: { input: 100_000 },
    });
    expect(standard.status).toBe("priced");
    expect(standard.total).toBe("0.01");
  });

  test("returns undecided for graduated band gaps and missing band rates", () => {
    const gapTariff = makeMinimalTariff({
      unit: "per_M_tokens",
      coverage: "partial",
      quotes: {
        USD: {
          source: TEST_SOURCE,
          pricingStatus: "public",
          rules: {
            tiered: {
              kind: "volume",
              mode: "graduated",
              basis: "input_tokens",
              affects: ["input"],
              bands: {
                tier1: { gte: 0, lte: 128_000, charges: { input: "0.10" } },
                tier2: { gt: 150_000, charges: { input: "0.20" } },
              },
            },
          },
        },
      },
    });

    // Request inside the 128,001..150,000 gap -> undecided (never silently prices only 128k!)
    const inGap = evaluateTariff(gapTariff, {
      currency: "USD",
      usage: { input: 140_000 },
    });
    expect(inGap.status).toBe("undecided");
    expect(inGap.total).toBeUndefined();

    // Request spanning across the gap -> undecided
    const acrossGap = evaluateTariff(gapTariff, {
      currency: "USD",
      usage: { input: 200_000 },
    });
    expect(acrossGap.status).toBe("undecided");
    expect(acrossGap.reason).toContain("graduated_band_gap:input:128001..150000");

    // Band missing a rate for one of rule.affects -> undecided
    const missingRateTariff = makeMinimalTariff({
      unit: "per_M_tokens",
      quotes: {
        USD: {
          source: TEST_SOURCE,
          pricingStatus: "public",
          rules: {
            tiered: {
              kind: "volume",
              mode: "graduated",
              basis: "input_tokens",
              affects: ["input", "output"],
              bands: {
                tier1: { gte: 0, lte: 100_000, charges: { input: "0.10", output: "0.30" } },
                tier2: { gt: 100_000, charges: { input: "0.20" } }, // output missing!
              },
            },
          },
        },
      },
    });
    const missingRate = evaluateTariff(missingRateTariff, {
      currency: "USD",
      usage: { input: 120_000, output: 120_000 },
    });
    expect(missingRate.status).toBe("undecided");
    expect(missingRate.reason).toBe("missing_graduated_rate:output:tier2");
  });
});

describe("P1-11 — Implicit context_cache activation for exclusivity enforcement", () => {
  test("Qwen4-Max rejects batch + positive snake_case/camelCase cache meters while allowing each separately", () => {
    const qwen4Max = liveCatalog.tariffs.get(
      "service:alibaba/bailian/dashscope#prices/qwen4-max",
    )!.data;

    // 1. batch + snake_case cache_read -> exclusive_rules_conflict
    const snakeRead = evaluateTariff(qwen4Max, {
      currency: "CNY",
      processingScope: "global",
      serviceTier: "batch",
      usage: { input: 10_000, output: 2_000, meters: { cache_read: 5_000 } },
    });
    expect(snakeRead.status).toBe("error");
    expect(snakeRead.reason).toContain("exclusive_rules_conflict");

    // 2. batch + snake_case cache_write -> exclusive_rules_conflict
    const snakeWrite = evaluateTariff(qwen4Max, {
      currency: "CNY",
      processingScope: "global",
      serviceTier: "batch",
      usage: { input: 10_000, output: 2_000, meters: { cache_write: 5_000 } },
    });
    expect(snakeWrite.status).toBe("error");
    expect(snakeWrite.reason).toContain("exclusive_rules_conflict");

    // 3. batch + camelCase cacheRead -> exclusive_rules_conflict
    const camelRead = evaluateTariff(qwen4Max, {
      currency: "CNY",
      processingScope: "global",
      serviceTier: "batch",
      usage: { input: 10_000, output: 2_000, cacheRead: 5_000 },
    });
    expect(camelRead.status).toBe("error");
    expect(camelRead.reason).toContain("exclusive_rules_conflict");

    // 4. batch + camelCase cacheWrite -> exclusive_rules_conflict
    const camelWrite = evaluateTariff(qwen4Max, {
      currency: "CNY",
      processingScope: "global",
      serviceTier: "batch",
      usage: { input: 10_000, output: 2_000, cacheWrite: 5_000 },
    });
    expect(camelWrite.status).toBe("error");
    expect(camelWrite.reason).toContain("exclusive_rules_conflict");

    // 5. batch + TTL cache_write_5m / cache_write_1h -> exclusive_rules_conflict
    const ttlWrite = evaluateTariff(qwen4Max, {
      currency: "CNY",
      processingScope: "global",
      serviceTier: "batch",
      usage: { input: 10_000, output: 2_000, meters: { cache_write_5m: 500 } },
    });
    expect(ttlWrite.status).toBe("error");
    expect(ttlWrite.reason).toContain("exclusive_rules_conflict");

    // 6. batch WITHOUT cache usage (and with explicit zero cache usage) -> priced (50% discount!)
    const batchOnly = evaluateTariff(qwen4Max, {
      currency: "CNY",
      processingScope: "global",
      serviceTier: "batch",
      usage: { input: 10_000, output: 2_000 },
    });
    expect(batchOnly.status).toBe("priced");
    expect(batchOnly.appliedRules).toContain("batch");

    const batchZeroCache = evaluateTariff(qwen4Max, {
      currency: "CNY",
      processingScope: "global",
      serviceTier: "batch",
      usage: { input: 10_000, output: 2_000, meters: { cache_read: 0, cache_write: 0 } },
    });
    expect(batchZeroCache.status).toBe("priced");
    expect(batchZeroCache.appliedRules).toContain("batch");

    // 7. cache usage WITHOUT batch -> priced
    const cacheOnly = evaluateTariff(qwen4Max, {
      currency: "CNY",
      processingScope: "global",
      usage: { input: 10_000, output: 2_000, meters: { cache_read: 5_000, cache_write: 1_000 } },
    });
    expect(cacheOnly.status).toBe("priced");
    expect(cacheOnly.appliedRules).toContain("context_cache");
  });
});

describe("P1-05 — Pricing calendar expiry checks in validatePricing(catalog, { asOf })", () => {
  test("live repo is clean at 2026-12-30 and 2027-06-15, warns at 2027-12-15, and errors at 2028-01-02", () => {
    // 1. Live repo at 2026-12-30: 2026 tariffs hand off seamlessly to 2027 tariffs -> 0 errors, 0 warnings
    const at2026 = validatePricing(liveCatalog, { asOf: "2026-12-30" });
    expect(at2026.filter((d) => d.severity === "error")).toEqual([]);
    expect(at2026.filter((d) => d.severity === "warning")).toEqual([]);

    // 2. Live repo at 2027-06-15: ended 2026 tariffs are superseded and ignored; 2027 calendars valid -> 0 errors, 0 warnings
    const at2027Mid = validatePricing(liveCatalog, { asOf: "2027-06-15" });
    expect(at2027Mid.filter((d) => d.severity === "error")).toEqual([]);
    expect(at2027Mid.filter((d) => d.severity === "warning")).toEqual([]);

    // 3. Live repo at 2027-12-15 (within 30 days of 2027-12-31, no 2028 successor) -> PRICING_CALENDAR_EXPIRING_SOON warnings
    const at2027Late = validatePricing(liveCatalog, { asOf: "2027-12-15" });
    const expiringSoon = at2027Late.filter((d) => d.ruleId === "PRICING_CALENDAR_EXPIRING_SOON");
    expect(expiringSoon.length).toBeGreaterThan(0);
    expect(expiringSoon.every((d) => d.severity === "warning")).toBe(true);
    expect(at2027Late.filter((d) => d.ruleId === "PRICING_CALENDAR_EXPIRED")).toEqual([]);

    // 4. Live repo at 2028-01-02: detects expired calendars on active DeepSeek offers while ignoring superseded 2026 tariffs
    const at2028 = validatePricing(liveCatalog, { asOf: "2028-01-02" });
    const expired = at2028.filter((d) => d.ruleId === "PRICING_CALENDAR_EXPIRED");
    expect(expired.length).toBeGreaterThan(0);
    expect(expired.every((d) => d.severity === "error")).toBe(true);
    expect(expired.every((d) => d.file.includes("-2027.jsonc"))).toBe(true);
    expect(expired.some((d) => d.file.endsWith("/deepseek-flash.jsonc"))).toBe(false);
    expect(expired.some((d) => d.file.endsWith("/deepseek-v4-pro.jsonc"))).toBe(false);
  });

  test("ignores ended historical tariffs and flags active tariffs referencing expired calendars", () => {
    const cal2026 = liveCatalog.calendars.get("calendar:cn/statutory-2026")!;
    const historicalTariff = makeMinimalTariff({
      offer: "legacy-scheduled",
      term: {
        kind: "effective",
        effectiveFrom: "2026-01-01",
        effectiveUntil: "2027-01-01T00:00:00+08:00",
      },
      quotes: {
        CNY: {
          source: TEST_SOURCE,
          pricingStatus: "public",
          peak: { input: "2" },
          offPeak: { input: "1" },
          rules: {
            sched: {
              kind: "schedule",
              timezone: "Asia/Shanghai",
              calendar: "calendar:cn/statutory-2026",
              weekdays: [1, 2, 3, 4, 5],
              exclude: ["statutoryHoliday"],
              windows: [{ start: "09:00", end: "18:00", rate: "peak" }],
              defaultRate: "offPeak",
              timeBasis: "request_start",
            },
          },
        },
      },
    });
    const activeOpenEndedTariff = makeMinimalTariff({
      offer: "open-ended-scheduled",
      term: {
        kind: "effective",
        effectiveFrom: "2026-01-01",
      },
      quotes: historicalTariff.quotes,
    });

    const calendars = new Map([[cal2026.id, cal2026]]);

    // Historical tariff ended 2027-01-01 with no active binding -> ignored at 2027-06-01
    const histDiags = validatePricing(
      makeSyntheticCatalog(
        new Map([
          [
            "service:test/provider/api#prices/legacy",
            makeLoadedTariff(
              "service:test/provider/api#prices/legacy",
              "providers/test/provider/services/api/prices/legacy.jsonc",
              historicalTariff,
            ),
          ],
        ]),
        calendars,
      ),
      { asOf: "2027-06-01" },
    );
    expect(histDiags).toEqual([]);

    // Active open-ended tariff still using 2026 calendar at 2027-01-05 -> PRICING_CALENDAR_EXPIRED error
    const activeDiags = validatePricing(
      makeSyntheticCatalog(
        new Map([
          [
            "service:test/provider/api#prices/open-ended",
            makeLoadedTariff(
              "service:test/provider/api#prices/open-ended",
              "providers/test/provider/services/api/prices/open-ended.jsonc",
              activeOpenEndedTariff,
            ),
          ],
        ]),
        calendars,
      ),
      { asOf: "2027-01-05" },
    );
    expect(
      activeDiags.some((d) => d.ruleId === "PRICING_CALENDAR_EXPIRED" && d.severity === "error"),
    ).toBe(true);
  });
});

describe("P2-07 — Unit-aware canonical quote conflict fingerprint", () => {
  test("detects overlapping per_k_tokens vs per_M_tokens quotes (quote-level, tariff-level, and denominator)", () => {
    const tPerK = makeMinimalTariff({
      unit: "per_k_tokens",
      term: { kind: "effective", effectiveFrom: "2026-01-01" },
      quotes: {
        USD: {
          source: TEST_SOURCE,
          pricingStatus: "public",
          unit: "per_k_tokens",
          charges: { input: "1.00", output: "2.00" },
        },
      },
    });
    const tPerM = makeMinimalTariff({
      unit: "per_M_tokens",
      term: { kind: "effective", effectiveFrom: "2026-02-01" },
      quotes: {
        USD: {
          source: TEST_SOURCE,
          pricingStatus: "public",
          unit: "per_M_tokens",
          charges: { input: "1.00", output: "2.00" },
        },
      },
    });

    const quoteUnitConflicts = detectPriceConflicts(
      [
        { id: "tariff-k", data: tPerK },
        { id: "tariff-m", data: tPerM },
      ],
      "USD",
    );
    expect(quoteUnitConflicts.length).toBe(1);
    expect(quoteUnitConflicts[0]!.conflictKind).toBe("overlapping_effective");

    // Tariff-level inherited unit difference (quote.USD omits unit)
    const tInheritedK = makeMinimalTariff({
      unit: "per_k_tokens",
      term: { kind: "effective", effectiveFrom: "2026-01-01" },
      quotes: { USD: { source: TEST_SOURCE, pricingStatus: "public", charges: { input: "1.00" } } },
    });
    const tInheritedM = makeMinimalTariff({
      unit: "per_M_tokens",
      term: { kind: "effective", effectiveFrom: "2026-02-01" },
      quotes: { USD: { source: TEST_SOURCE, pricingStatus: "public", charges: { input: "1.00" } } },
    });
    const inheritedConflicts = detectPriceConflicts(
      [
        { id: "inherited-k", data: tInheritedK },
        { id: "inherited-m", data: tInheritedM },
      ],
      "USD",
    );
    expect(inheritedConflicts.length).toBe(1);

    // Charge-level denominator difference
    const tDenom1k = makeMinimalTariff({
      term: { kind: "effective", effectiveFrom: "2026-01-01" },
      quotes: {
        USD: {
          source: TEST_SOURCE,
          pricingStatus: "public",
          charges: { input: { price: "1.00", denominator: "1000" } },
        },
      },
    });
    const tDenom1m = makeMinimalTariff({
      term: { kind: "effective", effectiveFrom: "2026-02-01" },
      quotes: {
        USD: {
          source: TEST_SOURCE,
          pricingStatus: "public",
          charges: { input: { price: "1.00", denominator: "1000000" } },
        },
      },
    });
    const denomConflicts = detectPriceConflicts(
      [
        { id: "denom-1k", data: tDenom1k },
        { id: "denom-1m", data: tDenom1m },
      ],
      "USD",
    );
    expect(denomConflicts.length).toBe(1);
  });

  test("key insertion order permutations do NOT trigger false pricing conflicts", () => {
    const tOrderA = makeMinimalTariff({
      unit: "per_M_tokens",
      term: { kind: "effective", effectiveFrom: "2026-01-01" },
      quotes: {
        USD: {
          source: TEST_SOURCE,
          pricingStatus: "public",
          unit: "per_M_tokens",
          charges: { input: "1.00", output: "2.00", cache_read: "0.10" },
          rules: {
            batch: {
              kind: "service_tier",
              tier: "batch",
              effect: "multiplier",
              affects: ["input", "output"],
              multiplier: "0.5",
            },
            promo: {
              kind: "promotion",
              name: "launch-discount",
              effect: "multiplier",
              affects: ["input"],
              multiplier: "0.9",
            },
          },
        },
      },
    });
    const tOrderB = makeMinimalTariff({
      unit: "per_M_tokens",
      term: { kind: "effective", effectiveFrom: "2026-02-01" },
      quotes: {
        USD: {
          source: TEST_SOURCE,
          pricingStatus: "public",
          unit: "per_M_tokens",
          charges: { cache_read: "0.10", output: "2.00", input: "1.00" },
          rules: {
            promo: {
              multiplier: "0.9",
              affects: ["input"],
              effect: "multiplier",
              name: "launch-discount",
              kind: "promotion",
            },
            batch: {
              multiplier: "0.5",
              affects: ["input", "output"],
              effect: "multiplier",
              tier: "batch",
              kind: "service_tier",
            },
          },
        },
      },
    });

    const conflicts = detectPriceConflicts(
      [
        { id: "order-a", data: tOrderA },
        { id: "order-b", data: tOrderB },
      ],
      "USD",
    );
    expect(conflicts).toEqual([]);
  });
});
