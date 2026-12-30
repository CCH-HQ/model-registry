import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  computeCoverageReport,
  computeFactFingerprint,
  computeIconCoverage,
  findVendorsMissingWatchSources,
  formatCoverageReport,
  lintMarkdownLinks,
  loadRegistry,
  validateCatalog,
  validateDataLint,
} from "../rules/index.ts";
import { bindingInlineSchema, bindingSchema, coverageSchema } from "../schemas/index.ts";
import { runCli } from "../tools/registry.ts";

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

function createTempRegistry(files: Record<string, unknown | string>): string {
  const dir = mkdtempSync(path.join(tmpdir(), "model-registry-lint-"));
  tempDirs.push(dir);
  for (const [relPath, content] of Object.entries(files)) {
    const absPath = path.join(dir, relPath);
    mkdirSync(path.dirname(absPath), { recursive: true });
    const text = typeof content === "string" ? content : `${JSON.stringify(content, null, 2)}\n`;
    writeFileSync(absPath, text, "utf8");
  }
  return dir;
}

const GOOD_DESC = {
  "zh-CN":
    "这是一个面向多模态理解与复杂推理任务的通用大语言模型，提供高吞吐长上下文处理能力、结构化函数调用与稳定的代码生成能力，支持通过标准化接口完成企业级文档分析、工具编排与多轮对话任务，适合研发自动化、知识问答以及跨语言内容处理等典型生产工作流，在保持较低延迟的同时兼顾输出一致性与工程可维护性。",
  en: "This general-purpose multimodal large language model targets complex reasoning, structured tool orchestration, and software engineering workflows. It provides high-throughput long-context processing, deterministic JSON outputs, and reliable multi-turn instruction following across technical analysis, document synthesis, and multilingual comprehension tasks. Designed for production API workloads, it balances predictable latency with consistent adherence to developer-specified schemas and system constraints across enterprise automation, coding assistance, and knowledge extraction pipelines without relying on specialized post-processing layers.",
};

function makeBaseFixtures(): Record<string, unknown | string> {
  const modelBase = {
    name: "Acme 1",
    family: "family:acme/alpha",
    publisher: "org:acme/acme",
    revision: "r1",
    stage: "ga",
    release: {
      date: "2026-01-10",
      source: "source:acme/model-card",
      sourceKind: "model_card",
    },
    modalities: { input: ["text"], output: ["text"] },
    limits: { contextWindow: 200000, maxOutputTokens: 16384 },
    description: GOOD_DESC,
    sources: ["source:acme/model-card"],
  };
  const fp = computeFactFingerprint(modelBase, ["/limits/contextWindow", "/modalities/output"]);

  return {
    "org/acme/acme/org.jsonc": {
      name: "Acme AI",
      localizedNames: { "zh-CN": "阿克米人工智能" },
      roles: ["lab", "provider"],
      description: GOOD_DESC,
      homepage: "https://acme.ai",
      verifiedDomains: ["acme.ai", "docs.acme.ai", "api.acme.ai"],
    },
    "org/acme/acme/icons/color.jsonc": {
      variant: "color",
      source: "https://acme.ai/brand-kit/logo.svg",
      rightsUrl: "https://acme.ai/brand-guidelines",
      redistribution: "linkOnly",
      modification: "prohibited",
      origin: "official",
      themes: ["light", "dark"],
    },
    "org/arena/arena/org.jsonc": {
      name: "Open Arena",
      roles: ["benchmark_org"],
      description: GOOD_DESC,
      homepage: "https://arena.example",
      verifiedDomains: ["arena.example"],
    },
    "sources/acme/model-card.jsonc": {
      id: "source:acme/model-card",
      url: "https://docs.acme.ai/models/acme-1",
      kind: "model_card",
      title: "Acme 1 Model Card",
      publisher: "org:acme/acme",
      retrievedAt: "2026-01-10T00:00:00Z",
    },
    "sources/acme/pricing.jsonc": {
      id: "source:acme/pricing",
      url: "https://docs.acme.ai/pricing",
      kind: "pricing_page",
      title: "Acme API Pricing",
      publisher: "org:acme/acme",
      retrievedAt: "2026-01-10T00:00:00Z",
    },
    "sources/arena/leaderboard.jsonc": {
      id: "source:arena/leaderboard",
      url: "https://arena.example/leaderboard",
      kind: "third_party",
      title: "Open Arena Leaderboard",
      publisher: "org:arena/arena",
      retrievedAt: "2026-02-01T00:00:00Z",
    },
    "families/acme/alpha/family.jsonc": {
      name: "Acme Alpha",
      publisher: "org:acme/acme",
      description: GOOD_DESC,
    },
    "models/acme/acme-1/model.jsonc": {
      ...modelBase,
      descriptionBasis: {
        "zh-CN": {
          factPaths: ["/limits/contextWindow", "/modalities/output"],
          factFingerprint: fp,
          reviewedAt: "2026-01-10",
        },
        en: {
          factPaths: ["/limits/contextWindow", "/modalities/output"],
          factFingerprint: fp,
          reviewedAt: "2026-01-10",
        },
      },
    },
    "providers/acme/api/provider.jsonc": {
      name: "Acme API",
      operator: "org:acme/acme",
      description: GOOD_DESC,
      homepage: "https://api.acme.ai",
      verifiedDomains: ["api.acme.ai", "acme.ai", "docs.acme.ai"],
      supportedCurrencies: ["USD"],
    },
    "providers/acme/api/services/global/service.jsonc": {
      name: "Acme Global API",
      seller: "org:acme/acme",
      operator: "org:acme/acme",
      billingEntity: "org:acme/acme",
      channel: {
        origin: "own",
        sale: "direct",
        operation: "selfHosted",
        routing: "native",
        authorization: "confirmed",
      },
      protocols: ["openai-chat-completions"],
      accessRegion: "global",
      processingScope: "global",
      markets: ["global"],
      bindings: {
        "acme-1": {
          callId: "acme-1",
          targetState: "verified",
          target: "model:acme/acme-1",
          status: "active",
          pricingStatus: "published",
          offers: ["tariff:acme/api/global/acme-1"],
          observedAt: "2026-01-10",
          checkedAt: "2026-01-10",
          sources: ["source:acme/pricing"],
        },
      },
    },
    "providers/acme/api/services/global/prices/acme-1.jsonc": {
      offer: "acme-1-standard",
      service: "service:acme/api/global",
      target: "model:acme/acme-1",
      seller: "org:acme/acme",
      billingEntity: "org:acme/acme",
      callIds: ["acme-1"],
      observedOn: "2026-01-10",
      unit: "per_M_tokens",
      coverage: "complete",
      quotes: {
        USD: {
          source: "source:acme/pricing",
          unit: "per_M_tokens",
          pricingStatus: "public",
          charges: {
            input: "1.50",
            output: "6.00",
            cache_read: "0.15",
            cache_write: "1.875",
          },
        },
      },
    },
  };
}

describe("Deliverable A: first-class unpriced / public-info-only model support", () => {
  test("coverageSchema accepts pricingUnits status 'unpriced' with or without reason", () => {
    const parsed = coverageSchema.safeParse({
      lab: "org:acme/acme",
      group: "intl_frontier",
      baselineDate: "2026-06-01",
      scope: { includeRetired: false, includeOpenWeightsOnly: true, includePreview: true },
      officialCatalogs: [
        { url: "https://docs.acme.ai/models", kind: "models_docs", checkedAt: "2026-06-01" },
      ],
      models: [],
      pricingUnits: [
        { unit: "GPT-Ada Preview", status: "unpriced" },
        {
          unit: "SeedWorld 1.0 Preview",
          status: "unpriced",
          reason: "Research preview; official API pricing not published yet.",
        },
      ],
    });
    expect(parsed.success).toBe(true);
  });

  test("bindingSchema & bindingInlineSchema accept pricingStatus values and reject invalid values", () => {
    for (const pricingStatus of [
      "published",
      "unpriced",
      "inquiry_only",
      "free_preview",
    ] as const) {
      const inline = bindingInlineSchema.safeParse({
        callId: "doubao-seed-world-1-0-preview-261215",
        targetState: "verified",
        target: "model:acme/gpt-ada",
        status: "active",
        pricingStatus,
        observedAt: "2026-06-01",
        checkedAt: "2026-06-01",
      });
      expect(inline.success).toBe(true);

      const standalone = bindingSchema.safeParse({
        service: "service:acme/api/global",
        callId: "doubao-seed-world-1-0-preview-261215",
        targetState: "verified",
        target: "model:acme/gpt-ada",
        status: "active",
        pricingStatus,
        observedAt: "2026-06-01",
        checkedAt: "2026-06-01",
      });
      expect(standalone.success).toBe(true);
    }

    const bad = bindingInlineSchema.safeParse({
      callId: "gpt-ada-preview",
      targetState: "verified",
      target: "model:acme/gpt-ada",
      status: "active",
      pricingStatus: "tbd",
      observedAt: "2026-06-01",
      checkedAt: "2026-06-01",
    });
    expect(bad.success).toBe(false);
  });

  test("unpriced preview models (gpt-ada / seedworld-1-0-preview) pass with 0 tariffs, exclude unpriced from denominator, and transition cleanly when pricing launches", () => {
    const files = makeBaseFixtures();
    files["models/acme/gpt-ada/model.jsonc"] = {
      name: "GPT-Ada Preview",
      family: "family:acme/alpha",
      publisher: "org:acme/acme",
      revision: "preview-1",
      stage: "preview",
      release: {
        date: "2026-05-01",
        source: "source:acme/model-card",
        sourceKind: "model_card",
      },
      modalities: { input: ["text"], output: ["text"] },
      limits: { contextWindow: 128000, maxOutputTokens: 8192 },
      description: GOOD_DESC,
      sources: ["source:acme/model-card"],
    };
    files["models/acme/seedworld-1-0-preview/model.jsonc"] = {
      name: "SeedWorld 1.0 Preview",
      family: "family:acme/alpha",
      publisher: "org:acme/acme",
      revision: "preview-1",
      stage: "preview",
      release: {
        date: "2026-05-15",
        source: "source:acme/model-card",
        sourceKind: "model_card",
      },
      modalities: { input: ["text", "image"], output: ["text"] },
      limits: { contextWindow: 128000, maxOutputTokens: 8192 },
      description: GOOD_DESC,
      sources: ["source:acme/model-card"],
    };
    const svc = files["providers/acme/api/services/global/service.jsonc"] as {
      bindings: Record<string, unknown>;
    };
    svc.bindings["gpt-ada"] = {
      callId: "gpt-ada-preview",
      targetState: "verified",
      target: "model:acme/gpt-ada",
      status: "active",
      pricingStatus: "unpriced",
      observedAt: "2026-05-01",
      checkedAt: "2026-06-01",
      sources: ["source:acme/model-card"],
    };
    svc.bindings["seedworld-1-0-preview"] = {
      callId: "seedworld-1-0-preview-260515",
      targetState: "verified",
      target: "model:acme/seedworld-1-0-preview",
      status: "active",
      pricingStatus: "unpriced",
      observedAt: "2026-05-15",
      checkedAt: "2026-06-01",
      sources: ["source:acme/model-card"],
    };
    files["coverage/acme/acme.jsonc"] = {
      lab: "org:acme/acme",
      group: "intl_frontier",
      baselineDate: "2026-06-01",
      scope: { includeRetired: false, includeOpenWeightsOnly: true, includePreview: true },
      officialCatalogs: [
        { url: "https://docs.acme.ai/models", kind: "models_docs", checkedAt: "2026-06-01" },
      ],
      models: [
        { officialName: "Acme 1", status: "covered", modelRef: "model:acme/acme-1" },
        { officialName: "GPT-Ada Preview", status: "covered", modelRef: "model:acme/gpt-ada" },
        {
          officialName: "SeedWorld 1.0 Preview",
          status: "covered",
          modelRef: "model:acme/seedworld-1-0-preview",
        },
      ],
      pricingUnits: [
        {
          unit: "Acme 1 API",
          status: "covered",
          serviceRef: "service:acme/api/global",
          tariffOffer: "acme-1-standard",
        },
        {
          unit: "GPT-Ada API",
          status: "unpriced",
          reason: "Public research preview; official pricing not published yet.",
        },
        {
          unit: "SeedWorld 1.0 Preview API",
          status: "unpriced",
          reason: "Invite preview; official pricing not published yet.",
        },
      ],
    };

    // Stage 1: Unpriced preview models with 0 tariffs
    const catalog1 = loadRegistry(createTempRegistry(files), { includeCoverage: true });
    expect(catalog1.diagnostics).toEqual([]);
    const validation1 = validateCatalog(catalog1, { asOf: "2026-06-01" });
    expect(validation1.passed).toBe(true);
    expect(validation1.errorCount).toBe(0);
    expect(validateDataLint(catalog1, { asOf: "2026-06-01" })).toEqual([]);

    const report1 = computeCoverageReport(catalog1);
    expect(report1.labs).toHaveLength(1);
    const lab1 = report1.labs[0];
    expect(lab1?.pricing.unpriced).toBe(2);
    expect(lab1?.pricing.numerator).toBe(1);
    expect(lab1?.pricing.denominator).toBe(1);
    expect(lab1?.pricing.percentage).toBe("100%");
    expect(report1.summary.pricingUnpriced).toBe(2);
    expect(formatCoverageReport(report1)).toContain("unpriced=2");

    // Stage 2: Pricing launches later for GPT-Ada -> switch pricingStatus to published + add tariff
    svc.bindings["gpt-ada"] = {
      callId: "gpt-ada-preview",
      targetState: "verified",
      target: "model:acme/gpt-ada",
      status: "active",
      pricingStatus: "published",
      offers: ["tariff:acme/api/global/gpt-ada"],
      observedAt: "2026-05-01",
      checkedAt: "2026-06-15",
      sources: ["source:acme/pricing"],
    };
    files["providers/acme/api/services/global/prices/gpt-ada.jsonc"] = {
      offer: "gpt-ada-standard",
      service: "service:acme/api/global",
      target: "model:acme/gpt-ada",
      seller: "org:acme/acme",
      billingEntity: "org:acme/acme",
      callIds: ["gpt-ada-preview"],
      observedOn: "2026-06-15",
      unit: "per_M_tokens",
      coverage: "complete",
      quotes: {
        USD: {
          source: "source:acme/pricing",
          unit: "per_M_tokens",
          pricingStatus: "public",
          charges: { input: "2.00", output: "8.00" },
        },
      },
    };
    const cov2 = files["coverage/acme/acme.jsonc"] as {
      pricingUnits: Array<Record<string, unknown>>;
    };
    cov2.pricingUnits[1] = {
      unit: "GPT-Ada API",
      status: "covered",
      serviceRef: "service:acme/api/global",
      tariffOffer: "gpt-ada-standard",
    };

    const catalog2 = loadRegistry(createTempRegistry(files), { includeCoverage: true });
    expect(catalog2.diagnostics).toEqual([]);
    const validation2 = validateCatalog(catalog2, { asOf: "2026-06-15" });
    expect(validation2.passed).toBe(true);
    expect(validation2.errorCount).toBe(0);

    const report2 = computeCoverageReport(catalog2);
    expect(report2.summary.pricingUnpriced).toBe(1);
    expect(report2.summary.pricing.numerator).toBe(2);
    expect(report2.summary.pricing.denominator).toBe(2);
    expect(report2.summary.pricing.percentage).toBe("100%");
  });
});

describe("Deliverable B: automated real-world data-lint rules", () => {
  test("Rule 1 (LINT_CACHE_WRITE_MISPRICED_AS_READ): catches Bailian-style cache_write discount and stays clean on valid rules", () => {
    // Negative 1a: multiplier 0.1 applied to BOTH cache_read and cache_write
    const badFiles1 = makeBaseFixtures();
    const badTariff1 = badFiles1[
      "providers/acme/api/services/global/prices/acme-1.jsonc"
    ] as Record<string, unknown>;
    badTariff1.quotes = {
      USD: {
        source: "source:acme/pricing",
        unit: "per_M_tokens",
        pricingStatus: "public",
        charges: { input: "1.50", output: "6.00", cache_read: "0.15", cache_write: "1.875" },
        rules: {
          context_cache: {
            kind: "service_tier",
            tier: "context_cache",
            effect: "multiplier",
            affects: ["cache_read", "cache_write"],
            multiplier: "0.1",
          },
        },
      },
    };
    const badCat1 = loadRegistry(createTempRegistry(badFiles1));
    expect(badCat1.diagnostics).toEqual([]);
    expect(
      validateDataLint(badCat1).some((d) => d.ruleId === "LINT_CACHE_WRITE_MISPRICED_AS_READ"),
    ).toBe(true);

    // Negative 1b: cache-named rule deeply discounts cache_write_5m alone
    const badFiles2 = makeBaseFixtures();
    const badTariff2 = badFiles2[
      "providers/acme/api/services/global/prices/acme-1.jsonc"
    ] as Record<string, unknown>;
    badTariff2.quotes = {
      USD: {
        source: "source:acme/pricing",
        unit: "per_M_tokens",
        pricingStatus: "public",
        charges: { input: "1.50", output: "6.00", cache_write_5m: "1.875" },
        rules: {
          prompt_cache: {
            kind: "service_tier",
            tier: "prompt_cache",
            effect: "multiplier",
            affects: ["cache_write_5m"],
            multiplier: "0.25",
          },
        },
      },
    };
    const badCat2 = loadRegistry(createTempRegistry(badFiles2));
    expect(badCat2.diagnostics).toEqual([]);
    expect(
      validateDataLint(badCat2).some((d) => d.ruleId === "LINT_CACHE_WRITE_MISPRICED_AS_READ"),
    ).toBe(true);

    // Positive 1a: multiplier "1" on [cache_read, cache_write] (explicit charges already encoded)
    const goodFiles1 = makeBaseFixtures();
    const goodTariff1 = goodFiles1[
      "providers/acme/api/services/global/prices/acme-1.jsonc"
    ] as Record<string, unknown>;
    goodTariff1.quotes = {
      USD: {
        source: "source:acme/pricing",
        unit: "per_M_tokens",
        pricingStatus: "public",
        charges: { input: "1.50", output: "6.00", cache_read: "0.15", cache_write: "1.875" },
        rules: {
          context_cache: {
            kind: "service_tier",
            tier: "context_cache",
            effect: "multiplier",
            affects: ["cache_read", "cache_write"],
            multiplier: "1",
          },
        },
      },
    };
    const goodCat1 = loadRegistry(createTempRegistry(goodFiles1));
    expect(goodCat1.diagnostics).toEqual([]);
    expect(
      validateDataLint(goodCat1).filter((d) => d.ruleId === "LINT_CACHE_WRITE_MISPRICED_AS_READ"),
    ).toEqual([]);

    // Positive 1b: multiplier "0.1" affecting cache_read only
    const goodFiles2 = makeBaseFixtures();
    const goodTariff2 = goodFiles2[
      "providers/acme/api/services/global/prices/acme-1.jsonc"
    ] as Record<string, unknown>;
    goodTariff2.quotes = {
      USD: {
        source: "source:acme/pricing",
        unit: "per_M_tokens",
        pricingStatus: "public",
        charges: { input: "1.50", output: "6.00", cache_read: "0.15" },
        rules: {
          context_cache: {
            kind: "service_tier",
            tier: "context_cache",
            effect: "multiplier",
            affects: ["cache_read"],
            multiplier: "0.1",
          },
        },
      },
    };
    const goodCat2 = loadRegistry(createTempRegistry(goodFiles2));
    expect(goodCat2.diagnostics).toEqual([]);
    expect(
      validateDataLint(goodCat2).filter((d) => d.ruleId === "LINT_CACHE_WRITE_MISPRICED_AS_READ"),
    ).toEqual([]);
  });

  test("Rule 2 (LINT_INVERTED_OUTPUT_BELOW_INPUT): catches swapped input/output rates while allowing non-text-output models and explicit overrides", () => {
    // Negative 2a: flat charges with output < input (BytePlus seed-2-0-mini style bug)
    const badFlat = makeBaseFixtures();
    (
      badFlat["providers/acme/api/services/global/prices/acme-1.jsonc"] as {
        quotes: { USD: { charges: Record<string, string> } };
      }
    ).quotes.USD.charges = { input: "1.20", output: "0.30" };
    const badFlatCat = loadRegistry(createTempRegistry(badFlat));
    expect(badFlatCat.diagnostics).toEqual([]);
    expect(
      validateDataLint(badFlatCat).some((d) => d.ruleId === "LINT_INVERTED_OUTPUT_BELOW_INPUT"),
    ).toBe(true);

    // Negative 2b: volume band with output < input
    const badBand = makeBaseFixtures();
    (
      badBand["providers/acme/api/services/global/prices/acme-1.jsonc"] as Record<string, unknown>
    ).quotes = {
      USD: {
        source: "source:acme/pricing",
        unit: "per_M_tokens",
        pricingStatus: "public",
        rules: {
          context_tier: {
            kind: "volume",
            mode: "whole_request",
            basis: "input_tokens",
            affects: ["input", "output"],
            unit: "per_M_tokens",
            bands: {
              up_to_128k: { gt: 0, lte: 128000, charges: { input: "2.00", output: "0.50" } },
            },
          },
        },
      },
    };
    const badBandCat = loadRegistry(createTempRegistry(badBand));
    expect(badBandCat.diagnostics).toEqual([]);
    expect(
      validateDataLint(badBandCat).some((d) => d.ruleId === "LINT_INVERTED_OUTPUT_BELOW_INPUT"),
    ).toBe(true);

    // Positive 2a: explicit [allow-inverted-io] override
    const allowedOverride = makeBaseFixtures();
    const tOverride = allowedOverride[
      "providers/acme/api/services/global/prices/acme-1.jsonc"
    ] as Record<string, unknown>;
    tOverride.notes = "[allow-inverted-io] Official promotional output discount verified in docs.";
    (tOverride.quotes as { USD: { charges: Record<string, string> } }).USD.charges = {
      input: "1.20",
      output: "0.30",
    };
    const overrideCat = loadRegistry(createTempRegistry(allowedOverride));
    expect(overrideCat.diagnostics).toEqual([]);
    expect(
      validateDataLint(overrideCat).filter((d) => d.ruleId === "LINT_INVERTED_OUTPUT_BELOW_INPUT"),
    ).toEqual([]);

    // Positive 2b: non-text-output reranker model with input > 0 and output == 0
    const rerankFiles = makeBaseFixtures();
    rerankFiles["models/acme/acme-rerank/model.jsonc"] = {
      name: "Acme Rerank",
      family: "family:acme/alpha",
      publisher: "org:acme/acme",
      revision: "r1",
      stage: "ga",
      release: {
        date: "2026-01-10",
        source: "source:acme/model-card",
        sourceKind: "model_card",
      },
      modalities: { input: ["text"], output: ["structured-data"] },
      limits: { contextWindow: 32768 },
      description: GOOD_DESC,
      sources: ["source:acme/model-card"],
    };
    rerankFiles["providers/acme/api/services/global/prices/acme-rerank.jsonc"] = {
      offer: "acme-rerank-standard",
      service: "service:acme/api/global",
      target: "model:acme/acme-rerank",
      seller: "org:acme/acme",
      billingEntity: "org:acme/acme",
      callIds: ["acme-rerank"],
      observedOn: "2026-01-10",
      unit: "per_M_tokens",
      coverage: "complete",
      quotes: {
        USD: {
          source: "source:acme/pricing",
          unit: "per_M_tokens",
          pricingStatus: "public",
          charges: { input: "0.02", output: "0" },
        },
      },
    };
    const rerankCat = loadRegistry(createTempRegistry(rerankFiles));
    expect(rerankCat.diagnostics).toEqual([]);
    expect(
      validateDataLint(rerankCat).filter((d) => d.ruleId === "LINT_INVERTED_OUTPUT_BELOW_INPUT"),
    ).toEqual([]);
  });

  test("Rule 3 (LINT_FAKE_ZERO_PRICE_FOR_UNPRICED): rejects fabricated zero prices and allows verified free tiers", () => {
    // Negative: fabricated 0/0 price without free-tier evidence
    const badZero = makeBaseFixtures();
    (
      badZero["providers/acme/api/services/global/prices/acme-1.jsonc"] as {
        quotes: { USD: { charges: Record<string, string> } };
      }
    ).quotes.USD.charges = { input: "0", output: "0" };
    const badZeroCat = loadRegistry(createTempRegistry(badZero));
    expect(badZeroCat.diagnostics).toEqual([]);
    expect(
      validateDataLint(badZeroCat).some((d) => d.ruleId === "LINT_FAKE_ZERO_PRICE_FOR_UNPRICED"),
    ).toBe(true);

    // Positive: verified free tier using pricingStatus: "free"
    const goodFree = makeBaseFixtures();
    (
      goodFree["providers/acme/api/services/global/prices/acme-1.jsonc"] as Record<string, unknown>
    ).quotes = {
      USD: {
        source: "source:acme/pricing",
        unit: "per_M_tokens",
        pricingStatus: "free",
        charges: { input: "0", output: "0" },
        notes: "Published as permanently free tier.",
      },
    };
    const goodFreeCat = loadRegistry(createTempRegistry(goodFree));
    expect(goodFreeCat.diagnostics).toEqual([]);
    expect(
      validateDataLint(goodFreeCat).filter((d) => d.ruleId === "LINT_FAKE_ZERO_PRICE_FOR_UNPRICED"),
    ).toEqual([]);
  });

  test("Rule 4 (LINT_UNPRICED_BINDING_WITH_OFFERS): rejects unpriced/inquiry_only bindings that attach offers", () => {
    for (const pricingStatus of ["unpriced", "inquiry_only"] as const) {
      const badFiles = makeBaseFixtures();
      const svc = badFiles["providers/acme/api/services/global/service.jsonc"] as {
        bindings: Record<string, Record<string, unknown>>;
      };
      svc.bindings["acme-1"] = {
        callId: "acme-1",
        targetState: "verified",
        target: "model:acme/acme-1",
        status: "active",
        pricingStatus,
        offers: ["tariff:acme/api/global/acme-1"],
        observedAt: "2026-01-10",
        checkedAt: "2026-01-10",
        sources: ["source:acme/pricing"],
      };
      const badCat = loadRegistry(createTempRegistry(badFiles));
      expect(badCat.diagnostics).toEqual([]);
      expect(
        validateDataLint(badCat).some((d) => d.ruleId === "LINT_UNPRICED_BINDING_WITH_OFFERS"),
      ).toBe(true);
    }

    const goodCat = loadRegistry(createTempRegistry(makeBaseFixtures()));
    expect(goodCat.diagnostics).toEqual([]);
    expect(
      validateDataLint(goodCat).filter((d) => d.ruleId === "LINT_UNPRICED_BINDING_WITH_OFFERS"),
    ).toEqual([]);
  });

  test("Rule 5 (LINT_DUPLICATE_SOURCE_URL): catches duplicate normalized URLs in same namespace while allowing cross-namespace or distinct revisions", () => {
    // Negative: two sources in sources/acme/ share normalized URL (case + trailing slash difference)
    const dupFiles = makeBaseFixtures();
    dupFiles["sources/acme/pricing-copy.jsonc"] = {
      id: "source:acme/pricing-copy",
      url: "https://DOCS.ACME.AI/pricing/",
      kind: "pricing_page",
      title: "Acme API Pricing Duplicate",
      publisher: "org:acme/acme",
      retrievedAt: "2026-01-12T00:00:00Z",
    };
    const dupCat = loadRegistry(createTempRegistry(dupFiles));
    expect(dupCat.diagnostics).toEqual([]);
    const dupIssues = validateDataLint(dupCat).filter(
      (d) => d.ruleId === "LINT_DUPLICATE_SOURCE_URL",
    );
    expect(dupIssues).toHaveLength(2);

    // Positive 5a: same URL in same namespace disambiguated by unique revisions
    const revFiles = makeBaseFixtures();
    (revFiles["sources/acme/pricing.jsonc"] as Record<string, unknown>).revision = "2026-01-10";
    revFiles["sources/acme/pricing-r2.jsonc"] = {
      id: "source:acme/pricing-r2",
      url: "https://docs.acme.ai/pricing",
      kind: "pricing_page",
      title: "Acme API Pricing Revision 2",
      publisher: "org:acme/acme",
      revision: "2026-06-01",
      retrievedAt: "2026-06-01T00:00:00Z",
    };
    const revCat = loadRegistry(createTempRegistry(revFiles));
    expect(revCat.diagnostics).toEqual([]);
    expect(
      validateDataLint(revCat).filter((d) => d.ruleId === "LINT_DUPLICATE_SOURCE_URL"),
    ).toEqual([]);

    // Positive 5b: same URL in a DIFFERENT namespace is allowed
    const crossNsFiles = makeBaseFixtures();
    crossNsFiles["sources/arena/acme-pricing-ref.jsonc"] = {
      id: "source:arena/acme-pricing-ref",
      url: "https://docs.acme.ai/pricing",
      kind: "pricing_page",
      title: "Acme Pricing Reference",
      publisher: "org:acme/acme",
      retrievedAt: "2026-01-10T00:00:00Z",
    };
    const crossNsCat = loadRegistry(createTempRegistry(crossNsFiles));
    expect(crossNsCat.diagnostics).toEqual([]);
    expect(
      validateDataLint(crossNsCat).filter((d) => d.ruleId === "LINT_DUPLICATE_SOURCE_URL"),
    ).toEqual([]);
  });

  test("Rule 6 (LINT_BENCHMARK_EXECUTOR_UNIT_MISMATCH): catches score.unit mismatch and self-executed arena leaderboard results", () => {
    const arenaBenchmark = {
      id: "benchmark:arena/text-arena",
      name: "Open Text Arena",
      maintainer: "org:arena/arena",
      version: "rolling",
      task: "text-generation",
      metric: "elo_rating",
      unit: "elo",
      direction: "higher_is_better",
      description: GOOD_DESC,
      sources: ["source:arena/leaderboard"],
    };

    // Negative 6a: unit mismatch ("percent" vs benchmark "elo")
    const unitMismatchFiles = makeBaseFixtures();
    unitMismatchFiles["benchmarks/arena/text-arena/benchmark.jsonc"] = arenaBenchmark;
    unitMismatchFiles["results/arena/text-arena/acme-1-bad-unit.jsonc"] = {
      benchmark: "benchmark:arena/text-arena",
      resultKind: "human_preference_rating",
      reporterRelation: "benchmark_maintainer",
      executor: "org:arena/arena",
      reporter: "org:arena/arena",
      method: "arena_voting",
      target: { model: "model:acme/acme-1" },
      observedAt: "2026-02-01",
      config: {},
      score: { value: "1410", unit: "percent" },
      source: "source:arena/leaderboard",
    };
    const unitCat = loadRegistry(createTempRegistry(unitMismatchFiles));
    expect(unitCat.diagnostics).toEqual([]);
    expect(
      validateDataLint(unitCat).some((d) => d.ruleId === "LINT_BENCHMARK_EXECUTOR_UNIT_MISMATCH"),
    ).toBe(true);

    // Negative 6b: arena leaderboard result executed by model's own publisher (grok-3 bug)
    const selfExecFiles = makeBaseFixtures();
    selfExecFiles["benchmarks/arena/text-arena/benchmark.jsonc"] = arenaBenchmark;
    selfExecFiles["results/acme/text-arena/acme-1-self-arena.jsonc"] = {
      benchmark: "benchmark:arena/text-arena",
      resultKind: "human_preference_rating",
      reporterRelation: "self_reported",
      executor: "org:acme/acme",
      reporter: "org:acme/acme",
      method: "arena_voting",
      target: { model: "model:acme/acme-1" },
      observedAt: "2026-02-01",
      config: {},
      score: { value: "1410", unit: "elo" },
      source: "source:arena/leaderboard",
    };
    const selfExecCat = loadRegistry(createTempRegistry(selfExecFiles));
    expect(selfExecCat.diagnostics).toEqual([]);
    expect(
      validateDataLint(selfExecCat).some(
        (d) => d.ruleId === "LINT_BENCHMARK_EXECUTOR_UNIT_MISMATCH",
      ),
    ).toBe(true);

    // Positive: arena maintainer as executor, vendor as reporter, matching unit
    const goodArenaFiles = makeBaseFixtures();
    goodArenaFiles["benchmarks/arena/text-arena/benchmark.jsonc"] = arenaBenchmark;
    goodArenaFiles["results/arena/text-arena/acme-1-good.jsonc"] = {
      benchmark: "benchmark:arena/text-arena",
      resultKind: "human_preference_rating",
      reporterRelation: "third_party_independent",
      executor: "org:arena/arena",
      reporter: "org:acme/acme",
      method: "arena_voting",
      target: { model: "model:acme/acme-1" },
      observedAt: "2026-02-01",
      config: {},
      score: { value: "1410", unit: "elo" },
      source: "source:arena/leaderboard",
    };
    const goodArenaCat = loadRegistry(createTempRegistry(goodArenaFiles));
    expect(goodArenaCat.diagnostics).toEqual([]);
    expect(
      validateDataLint(goodArenaCat).filter(
        (d) => d.ruleId === "LINT_BENCHMARK_EXECUTOR_UNIT_MISMATCH",
      ),
    ).toEqual([]);
  });

  test("Rule 7 (LINT_RETIRED_MODEL_ACTIVE_COVERAGE): flags retired models still marked 'covered' in coverage manifests", () => {
    const files = makeBaseFixtures();
    files["models/acme/acme-1/events/2026-03-01-retirement.jsonc"] = {
      kind: "deprecation",
      subject: "model:acme/acme-1",
      scope: { level: "model_global" },
      authority: "vendor_official",
      announcedAt: "2026-02-01",
      checkedAt: "2026-06-01",
      source: "source:acme/model-card",
      locator: "Deprecations — Acme 1",
      rawStatusText: "Acme 1 will be hard-retired on 2026-03-01",
      retirement: {
        date: "2026-03-01",
        retirementKind: "hard",
        rawDateText: "March 1, 2026",
        timezoneNote: "UTC",
      },
    };
    files["coverage/acme/acme.jsonc"] = {
      lab: "org:acme/acme",
      group: "intl_frontier",
      baselineDate: "2026-06-01",
      scope: { includeRetired: false, includeOpenWeightsOnly: true, includePreview: true },
      officialCatalogs: [
        { url: "https://docs.acme.ai/models", kind: "models_docs", checkedAt: "2026-06-01" },
      ],
      models: [{ officialName: "Acme 1", status: "covered", modelRef: "model:acme/acme-1" }],
      pricingUnits: [],
    };

    const cat = loadRegistry(createTempRegistry(files), { includeCoverage: true });
    expect(cat.diagnostics).toEqual([]);
    // Negative: as of 2026-06-01 model is retired -> fires error
    expect(
      validateDataLint(cat, { asOf: "2026-06-01" }).some(
        (d) => d.ruleId === "LINT_RETIRED_MODEL_ACTIVE_COVERAGE",
      ),
    ).toBe(true);
    // Positive before retirement date (2026-02-15)
    expect(
      validateDataLint(cat, { asOf: "2026-02-15" }).filter(
        (d) => d.ruleId === "LINT_RETIRED_MODEL_ACTIVE_COVERAGE",
      ),
    ).toEqual([]);

    // Positive: updating coverage entry to retired_historical clears error
    (files["coverage/acme/acme.jsonc"] as { models: Array<Record<string, unknown>> }).models[0] = {
      officialName: "Acme 1",
      status: "retired_historical",
      modelRef: "model:acme/acme-1",
    };
    const fixedCat = loadRegistry(createTempRegistry(files), { includeCoverage: true });
    expect(fixedCat.diagnostics).toEqual([]);
    expect(
      validateDataLint(fixedCat, { asOf: "2026-06-01" }).filter(
        (d) => d.ruleId === "LINT_RETIRED_MODEL_ACTIVE_COVERAGE",
      ),
    ).toEqual([]);
  });

  test("Rule 8 (LINT_TARIFF_MISSING_COVERAGE): flags tariffs omitting coverage field", () => {
    const badFiles = makeBaseFixtures();
    const tariff = badFiles["providers/acme/api/services/global/prices/acme-1.jsonc"] as Record<
      string,
      unknown
    >;
    delete tariff.coverage;

    const badCat = loadRegistry(createTempRegistry(badFiles));
    expect(badCat.diagnostics).toEqual([]);
    expect(validateDataLint(badCat).some((d) => d.ruleId === "LINT_TARIFF_MISSING_COVERAGE")).toBe(
      true,
    );

    const goodCat = loadRegistry(createTempRegistry(makeBaseFixtures()));
    expect(goodCat.diagnostics).toEqual([]);
    expect(
      validateDataLint(goodCat).filter((d) => d.ruleId === "LINT_TARIFF_MISSING_COVERAGE"),
    ).toEqual([]);
  });

  test("Rule 9 (LINT_NO_HARDCODED_LOCAL_LINKS): flags file:///, /home/, /Users/, and Windows local paths in docs/skills/workflows", () => {
    const badDir = createTempRegistry({
      "README.md": [
        "# Repo",
        "See [Guide](file:///home/alice/repo/docs/guide.md) for details.",
        "Relative [Good](./docs/guide.md) link is fine.",
      ].join("\n"),
      ".agents/skills/demo/SKILL.md": [
        "# Demo Skill",
        "Read /Users/bob/model-registry/schemas/index.ts directly.",
        "Example allowed line: file:///home/example/ignored (lint-allow-local-path)",
      ].join("\n"),
      ".github/workflows/check.yml":
        "name: Check\n# Bad path: C:\\Users\\dev\\registry\\out.json\n",
      ".agents/skills/demo/examples/good.jsonc":
        '{\n  "notes": "Leaked local path file:///home/alice/repo/model.jsonc"\n}\n',
      ".agents/skills/demo/examples/bad.jsonc":
        '{\n  "notes": "Intentional negative fixture file:///home/user/repo/bad.jsonc"\n}\n',
    });

    const issues = lintMarkdownLinks(badDir);
    expect(issues).toHaveLength(4);
    expect(issues.every((d) => d.ruleId === "LINT_NO_HARDCODED_LOCAL_LINKS")).toBe(true);
    expect(issues.map((d) => d.file)).toEqual([
      ".agents/skills/demo/SKILL.md",
      ".agents/skills/demo/examples/good.jsonc",
      ".github/workflows/check.yml",
      "README.md",
    ]);

    const cleanDir = createTempRegistry({
      "README.md": "# Clean\nSee [Guide](./docs/guide.md) and https://example.com/docs.\n",
      ".agents/skills/demo/SKILL.md": "# Clean Skill\nUse `schemas/index.ts`.\n",
      ".agents/skills/demo/examples/bad.jsonc":
        '{\n  "notes": "Intentional negative fixture file:///home/user/repo/bad.jsonc"\n}\n',
      ".github/workflows/check.yml": "name: Check\njobs:\n  test:\n    runs-on: ubuntu-latest\n",
    });
    expect(lintMarkdownLinks(cleanDir)).toEqual([]);
  });

  test("Rule 10 (LINT_DESCRIPTION_BASIS_POINTER): flags broken pointers while resolving inherited fields via model.inherits", () => {
    // Negative: non-existent factPath pointer
    const badFiles = makeBaseFixtures();
    const m = badFiles["models/acme/acme-1/model.jsonc"] as {
      descriptionBasis: Record<
        string,
        { factPaths: string[]; factFingerprint: string; reviewedAt: string }
      >;
    };
    const enBasis = m.descriptionBasis.en;
    if (enBasis) {
      enBasis.factPaths = ["/limits/doesNotExist"];
    }
    const badCat = loadRegistry(createTempRegistry(badFiles));
    expect(badCat.diagnostics).toEqual([]);
    expect(
      validateDataLint(badCat).some((d) => d.ruleId === "LINT_DESCRIPTION_BASIS_POINTER"),
    ).toBe(true);

    // Positive: child model inherits /limits/contextWindow from parent via inherits
    const inheritFiles = makeBaseFixtures();
    const childBase = {
      name: "Acme 1 Turbo",
      family: "family:acme/alpha",
      publisher: "org:acme/acme",
      revision: "r1",
      stage: "ga",
      release: {
        date: "2026-02-01",
        source: "source:acme/model-card",
        sourceKind: "model_card",
      },
      inherits: { from: "model:acme/acme-1", revision: "r1" },
      description: GOOD_DESC,
      sources: ["source:acme/model-card"],
    };
    inheritFiles["models/acme/acme-1-turbo/model.jsonc"] = {
      ...childBase,
      descriptionBasis: {
        "zh-CN": {
          factPaths: ["/limits/contextWindow"],
          factFingerprint: computeFactFingerprint(childBase, ["/limits/contextWindow"]),
          reviewedAt: "2026-02-01",
        },
        en: {
          factPaths: ["/limits/contextWindow"],
          factFingerprint: computeFactFingerprint(childBase, ["/limits/contextWindow"]),
          reviewedAt: "2026-02-01",
        },
      },
    };
    const inheritCat = loadRegistry(createTempRegistry(inheritFiles));
    expect(inheritCat.diagnostics).toEqual([]);
    expect(
      validateDataLint(inheritCat).filter((d) => d.ruleId === "LINT_DESCRIPTION_BASIS_POINTER"),
    ).toEqual([]);
  });

  test("CLI integration: `registry lint` and `registry check` wire data-lint + markdown local-link checks", () => {
    const cleanFiles = makeBaseFixtures();
    cleanFiles["README.md"] = "# Clean Registry\nSee [Guide](./docs/guide.md).\n";
    const cleanDir = createTempRegistry(cleanFiles);

    const lintOk = runCli(["lint", "--root", cleanDir, "--as-of", "2026-06-01", "--json"]);
    expect(lintOk.exitCode).toBe(0);
    const lintOkPayload = JSON.parse(lintOk.stdout) as { passed: boolean; errorCount: number };
    expect(lintOkPayload.passed).toBe(true);
    expect(lintOkPayload.errorCount).toBe(0);

    const checkOk = runCli(["check", "--root", cleanDir, "--as-of", "2026-06-01", "--json"]);
    expect(checkOk.exitCode).toBe(0);

    // Seed both a data-lint error (missing tariff coverage) and a local markdown link
    const dirtyFiles = makeBaseFixtures();
    delete (
      dirtyFiles["providers/acme/api/services/global/prices/acme-1.jsonc"] as Record<
        string,
        unknown
      >
    ).coverage;
    dirtyFiles["README.md"] = "# Dirty\n[broken](file:///home/tester/registry/README.md)\n";
    const dirtyDir = createTempRegistry(dirtyFiles);

    const lintFail = runCli(["lint", "--root", dirtyDir, "--as-of", "2026-06-01", "--json"]);
    expect(lintFail.exitCode).toBe(1);
    const lintFailPayload = JSON.parse(lintFail.stdout) as {
      passed: boolean;
      diagnostics: Array<{ ruleId: string }>;
    };
    expect(lintFailPayload.passed).toBe(false);
    const lintRuleIds = lintFailPayload.diagnostics.map((d) => d.ruleId);
    expect(lintRuleIds).toContain("LINT_TARIFF_MISSING_COVERAGE");
    expect(lintRuleIds).toContain("LINT_NO_HARDCODED_LOCAL_LINKS");

    const checkFail = runCli(["check", "--root", dirtyDir, "--as-of", "2026-06-01", "--json"]);
    expect(checkFail.exitCode).toBe(1);
    const checkFailPayload = JSON.parse(checkFail.stdout) as {
      diagnostics: Array<{ ruleId: string }>;
    };
    expect(checkFailPayload.diagnostics.map((d) => d.ruleId)).toContain(
      "LINT_TARIFF_MISSING_COVERAGE",
    );
  });

  test("findVendorsMissingWatchSources reports uncovered vendors & providers while Phase 1 validateDataLint stays warning-free", () => {
    const dir = createTempRegistry(makeBaseFixtures());
    const catalog = loadRegistry(dir);

    // Phase 1 keeps validateDataLint warning-free until Phase 2 backfill completes
    const lintDiags = validateDataLint(catalog);
    expect(lintDiags).toEqual([]);

    // Helper still accurately detects org:acme/acme (lab + publisher) and provider:acme/api, excluding org:arena/arena (benchmark_org)
    const missing = findVendorsMissingWatchSources(catalog);
    expect(missing.totalVendorOrgs).toBe(1);
    expect(missing.coveredVendorOrgs).toBe(0);
    expect(missing.missingVendorOrgs.map((o) => o.id)).toEqual(["org:acme/acme"]);
    expect(missing.totalProviders).toBe(1);
    expect(missing.coveredProviders).toBe(0);
    expect(missing.missingProviders.map((p) => p.id)).toEqual(["provider:acme/api"]);
    expect(missing.totalWatchSourceUrls).toBe(0);
  });

  test("Rule 11 (VENDOR_MISSING_ICON): enforces icon coverage on vendor orgs & providers while exempting benchmark-only orgs", () => {
    // 1. Base fixtures: org:acme/acme has linkOnly icon, provider:acme/api falls back to org:acme/acme,
    //    org:arena/arena is benchmark_org without icon -> PASS
    const okFiles = makeBaseFixtures();
    const okDir = createTempRegistry(okFiles);
    const okCatalog = loadRegistry(okDir);
    expect(okCatalog.diagnostics).toEqual([]);
    expect(validateDataLint(okCatalog).filter((d) => d.ruleId === "VENDOR_MISSING_ICON")).toEqual(
      [],
    );

    // 2. Vendor org missing icon triggers VENDOR_MISSING_ICON in both registry lint and registry check
    const missingVendorFiles = makeBaseFixtures();
    delete missingVendorFiles["org/acme/acme/icons/color.jsonc"];
    const missingVendorDir = createTempRegistry(missingVendorFiles);
    const missingVendorCatalog = loadRegistry(missingVendorDir);
    const lintDiags = validateDataLint(missingVendorCatalog);
    const missingIconDiags = lintDiags.filter((d) => d.ruleId === "VENDOR_MISSING_ICON");
    expect(missingIconDiags.map((d) => d.file).sort()).toEqual([
      "org/acme/acme/org.jsonc",
      "providers/acme/api/provider.jsonc",
    ]);
    expect(missingIconDiags.every((d) => d.severity === "error")).toBe(true);

    const checkReport = validateCatalog(missingVendorCatalog, { asOf: "2026-06-01" });
    expect(checkReport.passed).toBe(false);
    expect(checkReport.diagnostics.some((d) => d.ruleId === "VENDOR_MISSING_ICON")).toBe(true);

    // 3. Company org with NO vendor roles that owns a family IS a vendor org -> must have icon
    const familyOwnerFiles = makeBaseFixtures();
    familyOwnerFiles["org/gamma/gamma/org.jsonc"] = {
      name: "Gamma Corp",
      roles: ["company"],
      description: GOOD_DESC,
      homepage: "https://gamma.example",
    };
    familyOwnerFiles["families/gamma/g1/family.jsonc"] = {
      name: "Gamma 1",
      publisher: "org:gamma/gamma",
      description: GOOD_DESC,
    };
    const familyOwnerCatalog = loadRegistry(createTempRegistry(familyOwnerFiles));
    expect(
      validateDataLint(familyOwnerCatalog)
        .filter((d) => d.ruleId === "VENDOR_MISSING_ICON")
        .map((d) => d.file),
    ).toEqual(["org/gamma/gamma/org.jsonc"]);

    // 4. Provider with NO own icon whose operator (non-vendor company org) lacks an icon fails,
    //    unless it either adds its own icon OR sets iconFallbackOrg to an org with an icon
    const orphanProviderFiles = makeBaseFixtures();
    orphanProviderFiles["org/shell/shell/org.jsonc"] = {
      name: "Shell Holdings",
      roles: ["company"],
      description: GOOD_DESC,
      homepage: "https://shell.example",
    };
    orphanProviderFiles["providers/shell/api/provider.jsonc"] = {
      name: "Shell API",
      operator: "org:shell/shell",
      description: GOOD_DESC,
      homepage: "https://api.shell.example",
      supportedCurrencies: ["USD"],
    };
    const orphanProviderCatalog = loadRegistry(createTempRegistry(orphanProviderFiles));
    expect(
      validateDataLint(orphanProviderCatalog)
        .filter((d) => d.ruleId === "VENDOR_MISSING_ICON")
        .map((d) => d.file),
    ).toEqual(["providers/shell/api/provider.jsonc"]);

    // 4b. Setting iconFallbackOrg to org:acme/acme (which has an icon) satisfies provider requirement
    (
      orphanProviderFiles["providers/shell/api/provider.jsonc"] as Record<string, unknown>
    ).iconFallbackOrg = "org:acme/acme";
    const fallbackProviderCatalog = loadRegistry(createTempRegistry(orphanProviderFiles));
    expect(
      validateDataLint(fallbackProviderCatalog).filter((d) => d.ruleId === "VENDOR_MISSING_ICON"),
    ).toEqual([]);
  });

  test("Rule 12 (ICON_SVG_INCOMPLETE_VARIANTS): enforces 3 core variants for redistributable SVGs and respects brand restrictions", () => {
    const sampleSvg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect x="2" y="2" width="20" height="20" rx="4" fill="#3B82F6"/></svg>\n';

    // 1. Single allowed color SVG without mono & square-bg -> fails ICON_SVG_INCOMPLETE_VARIANTS
    const incompleteFiles = makeBaseFixtures();
    incompleteFiles["org/acme/acme/icons/color.svg"] = sampleSvg;
    incompleteFiles["org/acme/acme/icons/color.jsonc"] = {
      variant: "color",
      source: "https://acme.ai/brand-kit/logo.svg",
      rightsUrl: "https://acme.ai/brand-kit/LICENSE",
      redistribution: "allowed",
      modification: "allowed",
      origin: "official",
      file: "color.svg",
      viewBox: "0 0 24 24",
      themes: ["light", "dark"],
      license: "MIT",
    };
    const incompleteCatalog = loadRegistry(createTempRegistry(incompleteFiles));
    const incompleteDiags = validateDataLint(incompleteCatalog).filter(
      (d) => d.ruleId === "ICON_SVG_INCOMPLETE_VARIANTS",
    );
    expect(incompleteDiags).toHaveLength(1);
    expect(incompleteDiags[0]?.severity).toBe("error");
    expect(incompleteDiags[0]?.file).toBe("org/acme/acme/icons/color.jsonc");
    expect(incompleteDiags[0]?.message).toContain("mono");
    expect(incompleteDiags[0]?.message).toContain("square-bg");

    // 2. Complete 3-variant set (color.svg + mono recipe + square-bg recipe) -> PASS
    const completeFiles = {
      ...incompleteFiles,
      "org/acme/acme/icons/mono.jsonc": {
        variant: "mono",
        source: "https://acme.ai/brand-kit/logo.svg",
        rightsUrl: "https://acme.ai/brand-kit/LICENSE",
        redistribution: "allowed",
        modification: "allowed",
        origin: "derived",
        themes: ["any"],
        license: "MIT",
        recipe: {
          sourceVariant: "color",
          recipeVersion: "1.0.0",
          canvas: 24,
          scale: 0.9,
          monoColor: "currentColor",
          paddingRatio: 0.05,
        },
      },
      "org/acme/acme/icons/square-bg.jsonc": {
        variant: "square-bg",
        source: "https://acme.ai/brand-kit/logo.svg",
        rightsUrl: "https://acme.ai/brand-kit/LICENSE",
        redistribution: "allowed",
        modification: "allowed",
        origin: "derived",
        themes: ["light", "dark"],
        license: "MIT",
        recipe: {
          sourceVariant: "color",
          recipeVersion: "1.0.0",
          canvas: 64,
          scale: 0.68,
          background: "#0B0F17",
          cornerRadius: 12,
          paddingRatio: 0.16,
        },
      },
    };
    const completeDir = createTempRegistry(completeFiles);
    const completeCatalog = loadRegistry(completeDir);
    expect(completeCatalog.diagnostics).toEqual([]);
    expect(
      validateDataLint(completeCatalog).filter(
        (d) => d.ruleId === "ICON_SVG_INCOMPLETE_VARIANTS" || d.ruleId === "VENDOR_MISSING_ICON",
      ),
    ).toEqual([]);

    // Verify icon coverage stats and `registry stats` CLI output
    const coverage = computeIconCoverage(completeCatalog);
    expect(coverage.totalVendorOrgs).toBe(1);
    expect(coverage.vendorOrgsWithIcon).toBe(1);
    expect(coverage.vendorOrgsWithRedistributableSvg).toBe(1);
    expect(coverage.vendorOrgsWithFull3VariantSvg).toBe(1);
    expect(coverage.totalProviders).toBe(1);
    expect(coverage.providersWithIconOrFallback).toBe(1);
    expect(coverage.providersWithOwnRedistributableSvg).toBe(0);

    const statsText = runCli(["stats", "--root", completeDir]);
    expect(statsText.exitCode).toBe(0);
    expect(statsText.stdout).toContain("iconCoverage: vendor orgs 1/1 (100%");
    expect(statsText.stdout).toContain("1/1 redistributable SVG, 1/1 full 3-variant SVG");
    expect(statsText.stdout).toContain("providers 1/1 (100%");

    const statsJson = runCli(["stats", "--root", completeDir, "--json"]);
    expect(statsJson.exitCode).toBe(0);
    const payload = JSON.parse(statsJson.stdout) as {
      iconCoverage: {
        vendorOrgs: {
          total: number;
          withIcon: number;
          coveragePct: string;
          withRedistributableSvg: number;
          withFull3VariantSvg: number;
          missing: string[];
        };
        providers: {
          total: number;
          withIconOrFallback: number;
          coveragePct: string;
          withOwnIcon: number;
          withOwnRedistributableSvg: number;
          withFull3VariantSvg: number;
          missing: string[];
        };
      };
    };
    expect(payload.iconCoverage.vendorOrgs.withFull3VariantSvg).toBe(1);
    expect(payload.iconCoverage.vendorOrgs.coveragePct).toBe("100%");
    expect(payload.iconCoverage.providers.coveragePct).toBe("100%");

    // 3. layoutOnly brand restriction exempts mono when color + square-bg are provided
    const layoutOnlyFiles = {
      ...incompleteFiles,
      "org/acme/acme/icons/color.jsonc": {
        ...(incompleteFiles["org/acme/acme/icons/color.jsonc"] as Record<string, unknown>),
        modification: "layoutOnly",
      },
      "org/acme/acme/icons/square-bg.jsonc": {
        variant: "square-bg",
        source: "https://acme.ai/brand-kit/logo.svg",
        rightsUrl: "https://acme.ai/brand-kit/LICENSE",
        redistribution: "allowed",
        modification: "layoutOnly",
        origin: "derived",
        themes: ["light", "dark"],
        license: "MIT",
        recipe: {
          sourceVariant: "color",
          recipeVersion: "1.0.0",
          canvas: 64,
          scale: 0.68,
          background: "#0B0F17",
          cornerRadius: 12,
          paddingRatio: 0.16,
        },
      },
    };
    const layoutOnlyCatalog = loadRegistry(createTempRegistry(layoutOnlyFiles));
    expect(
      validateDataLint(layoutOnlyCatalog).filter(
        (d) => d.ruleId === "ICON_SVG_INCOMPLETE_VARIANTS",
      ),
    ).toEqual([]);

    // 4. prohibited modification exempts derived mono/square-bg when redistribution is allowed
    const prohibitedFiles = {
      ...incompleteFiles,
      "org/acme/acme/icons/color.jsonc": {
        ...(incompleteFiles["org/acme/acme/icons/color.jsonc"] as Record<string, unknown>),
        modification: "prohibited",
      },
    };
    const prohibitedCatalog = loadRegistry(createTempRegistry(prohibitedFiles));
    expect(
      validateDataLint(prohibitedCatalog).filter(
        (d) => d.ruleId === "ICON_SVG_INCOMPLETE_VARIANTS",
      ),
    ).toEqual([]);
  });
});
