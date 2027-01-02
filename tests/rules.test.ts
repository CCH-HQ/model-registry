import { afterEach, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { findZhTranslatedNumeralIssues } from "../rules/descriptions.ts";
import {
  applySetPatch,
  checkSourceAuthority,
  compareReleaseTimestamps,
  computeCoverageReport,
  computeFactFingerprint,
  detectPriceConflicts,
  evaluateBindingAt,
  evaluateLifecycle,
  evaluateSchedule,
  evaluateTariff,
  evaluateTrustPolicy,
  findVendorsMissingWatchSources,
  formatCoverageFraction,
  generateHistoryEntry,
  getReleaseEvidencePriority,
  getTransitiveDependents,
  loadRegistry,
  matchesChannel,
  replayHistory,
  resolveBenchmarkResultTarget,
  resolveFamilyPointers,
  resolveInheritance,
  resolveLongestPointerEvidence,
  resolveReleaseEvidence,
  validateAuthority,
  validateBenchmarkResults,
  validateCatalog,
  validateCombinations,
  validateDescriptions,
  validateEntityDescription,
  validateHistory,
  validatePointerAuthority,
  validatePricing,
  validateRegistry,
  validateVolumeBands,
  validateWatchSources,
} from "../rules/index.ts";
import {
  type Calendar,
  type ENTITY_SCHEMAS,
  type History,
  type Model,
  parseEntityJsonc,
  type Tariff,
} from "../schemas/index.ts";
import { runCli } from "../tools/registry.ts";

const tempDirs: string[] = [];

function createTempRegistry(files: Record<string, unknown>): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "model-registry-rules-test-"));
  tempDirs.push(dir);
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel);
    mkdirSync(path.dirname(abs), { recursive: true });
    const text = typeof content === "string" ? content : `${JSON.stringify(content, null, 2)}\n`;
    writeFileSync(abs, text, "utf8");
  }
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

const GOOD_DESC = {
  "zh-CN":
    "这是一个面向多模态理解与复杂推理任务的通用大语言模型，提供高吞吐长上下文处理能力、结构化函数调用与稳定的代码生成能力，支持通过标准化接口完成企业级文档分析、工具编排与多轮对话任务，适合研发自动化、知识问答以及跨语言内容处理等典型生产工作流，在保持较低延迟的同时兼顾输出一致性与工程可维护性。",
  en: "This general-purpose multimodal large language model targets complex reasoning, structured tool orchestration, and software engineering workflows. It provides high-throughput long-context processing, deterministic JSON outputs, and reliable multi-turn instruction following across technical analysis, document synthesis, and multilingual comprehension tasks. Designed for production API workloads, it balances predictable latency with consistent adherence to developer-specified schemas and system constraints across enterprise automation, coding assistance, and knowledge extraction pipelines without relying on specialized post-processing layers.",
};

function makeBaseFixtures(): Record<string, unknown> {
  return {
    "org/acme/acme/org.jsonc": {
      name: "Acme AI",
      localizedNames: { "zh-CN": "阿克米人工智能" },
      roles: ["lab", "provider"],
      description: GOOD_DESC,
      homepage: "https://acme.ai",
      verifiedDomains: ["acme.ai", "docs.acme.ai"],
      aliases: ["Acme Labs"],
    },
    "org/acme/acme/icons/color.jsonc": {
      variant: "color",
      source: "https://acme.ai/brand",
      rightsUrl: "https://acme.ai/brand",
      redistribution: "linkOnly",
      modification: "prohibited",
      origin: "official",
      themes: ["light", "dark"],
    },
    "org/reseller/hub/org.jsonc": {
      name: "ThirdParty Reseller Hub",
      roles: ["aggregator"],
      description: GOOD_DESC,
      homepage: "https://reseller-hub.example",
      verifiedDomains: ["reseller-hub.example"],
    },
    "org/reseller/hub/icons/color.jsonc": {
      variant: "color",
      source: "https://reseller-hub.example/brand",
      rightsUrl: "https://reseller-hub.example/brand",
      redistribution: "linkOnly",
      modification: "prohibited",
      origin: "official",
      themes: ["light", "dark"],
    },
    "families/acme/alpha/family.jsonc": {
      name: "Acme Alpha",
      publisher: "org:acme/acme",
      description: GOOD_DESC,
    },
    "providers/acme/api/provider.jsonc": {
      name: "Acme API",
      operator: "org:acme/acme",
      description: GOOD_DESC,
      homepage: "https://api.acme.ai",
      verifiedDomains: ["api.acme.ai", "acme.ai"],
      supportedCurrencies: ["USD", "CNY"],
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
    },
  };
}

describe("1. Loader, duplicate/conflict rejection & dependency graph", () => {
  test("discovers entities while isolating coverage/ outside entity discovery (§2.3)", () => {
    const dir = createTempRegistry({
      ...makeBaseFixtures(),
      "models/acme/alpha-1/model.jsonc": {
        name: "Alpha 1",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        revision: "r1",
        stage: "ga",
        release: {
          date: "2026-01-10",
          source: "https://acme.ai/blog/alpha-1",
          sourceKind: "official_blog",
        },
        description: GOOD_DESC,
      },
      "coverage/acme/acme.jsonc": {
        lab: "org:acme/acme",
        group: "intl_frontier",
        baselineDate: "2026-12-29",
        scope: { includeRetired: false, includeOpenWeightsOnly: true, includePreview: true },
        officialCatalogs: [
          { url: "https://acme.ai/models", kind: "models_docs", checkedAt: "2026-12-29" },
        ],
        models: [{ officialName: "Alpha 1", modelRef: "model:acme/alpha-1", status: "covered" }],
        pricingUnits: [],
      },
    });

    const catalog = loadRegistry(dir);
    expect(catalog.orgs.has("org:acme/acme")).toBe(true);
    expect(catalog.models.has("model:acme/alpha-1")).toBe(true);
    expect(catalog.coverages.has("coverage:acme/acme")).toBe(true);
    // Coverage manifest MUST stay outside allRecords entity discovery
    expect(catalog.allRecords.has("coverage:acme/acme")).toBe(false);

    // Reverse dependency graph maps org:acme/acme -> family -> model
    const impacted = getTransitiveDependents(catalog, ["org:acme/acme"]);
    expect(impacted.has("family:acme/alpha")).toBe(true);
    expect(impacted.has("model:acme/alpha-1")).toBe(true);
  });

  test("rejects inline vs sidecar conflicts, self-declared trusted:true, and unresolved refs", () => {
    const dir = createTempRegistry({
      ...makeBaseFixtures(),
      "models/acme/alpha-1/model.jsonc": {
        name: "Alpha 1",
        family: "family:acme/missing-family",
        publisher: "org:acme/acme",
        release: { date: "2026-01-10", source: "https://acme.ai/blog/alpha-1" },
        snapshots: {
          "2026-01": { releasedAt: "2026-01-10", source: "https://acme.ai/blog/alpha-1" },
        },
        description: GOOD_DESC,
      },
      "models/acme/alpha-1/snapshots/2026-01.jsonc": {
        key: "2026-01",
        releasedAt: "2026-01-10",
        source: "https://acme.ai/blog/alpha-1",
      },
      "sources/acme/bad-trusted.jsonc": `{
        "id": "source:acme/bad-trusted",
        "url": "https://acme.ai/s",
        "kind": "official_blog",
        "title": "Bad",
        "retrievedAt": "2026-01-10T00:00:00Z",
        "trusted": true
      }`,
    });

    const report = validateRegistry(dir);
    expect(report.passed).toBe(false);
    expect(report.diagnostics.some((d) => d.ruleId === "LOAD_INLINE_SIDECAR_CONFLICT")).toBe(true);
    expect(report.diagnostics.some((d) => d.ruleId === "REF_UNRESOLVED")).toBe(true);
    expect(report.diagnostics.some((d) => d.ruleId === "TRUST_SELF_DECLARED_FORBIDDEN")).toBe(true);
  });
});

describe("2. Families DAG, pointers, UTC comparison & release priority (T04–T07)", () => {
  test("T04: detects multi-hop family.parent cycles and ignores snapshot dates in latestAnnounced", () => {
    const dir = createTempRegistry({
      ...makeBaseFixtures(),
      "families/acme/fam-a/family.jsonc": {
        name: "Fam A",
        publisher: "org:acme/acme",
        parent: "family:acme/fam-b",
        description: GOOD_DESC,
      },
      "families/acme/fam-b/family.jsonc": {
        name: "Fam B",
        publisher: "org:acme/acme",
        parent: "family:acme/fam-c",
        description: GOOD_DESC,
      },
      "families/acme/fam-c/family.jsonc": {
        name: "Fam C",
        publisher: "org:acme/acme",
        parent: "family:acme/fam-a",
        description: GOOD_DESC,
      },
      "models/acme/m1/model.jsonc": {
        name: "M1",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        stage: "ga",
        release: { date: "2026-01-10", source: "https://acme.ai/m1" },
        snapshots: {
          "2026-06": { releasedAt: "2026-06-01", source: "https://acme.ai/m1-s" },
        },
        description: GOOD_DESC,
      },
      "models/acme/m2/model.jsonc": {
        name: "M2",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        stage: "ga",
        release: { date: "2026-03-01", source: "https://acme.ai/m2" },
        description: GOOD_DESC,
      },
    });

    const report = validateRegistry(dir);
    expect(report.diagnostics.some((d) => d.ruleId === "FAM_CYCLE")).toBe(true);

    // M1 has a newer snapshot (2026-06-01) than M2's release (2026-03-01),
    // but snapshots MUST NEVER alter latestAnnounced!
    const ptrs = resolveFamilyPointers(report.catalog, "family:acme/alpha", {
      asOf: "2026-12-01T00:00:00Z",
    });
    expect(ptrs.latestAnnounced.status).toBe("resolved");
    expect(ptrs.latestAnnounced.target).toBe("model:acme/m2");
  });

  test("T05: latestAnnounced includes preview, latestStable picks GA only, recommended does not alter latestAnnounced", () => {
    const dir = createTempRegistry({
      ...makeBaseFixtures(),
      "families/acme/alpha/family.jsonc": {
        name: "Acme Alpha",
        publisher: "org:acme/acme",
        description: GOOD_DESC,
        recommendations: [
          {
            target: "model:acme/alpha-1",
            kind: "official",
            scope: "production",
            rationale: { "zh-CN": "官方推荐生产使用", en: "Official production recommendation" },
            source: "https://acme.ai/docs/models",
            reviewedAt: "2026-05-01",
          },
        ],
      },
      "models/acme/alpha-1/model.jsonc": {
        name: "Alpha 1",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        stage: "ga",
        release: { date: "2026-02-01", source: "https://acme.ai/a1" },
        description: GOOD_DESC,
      },
      "models/acme/alpha-2-preview/model.jsonc": {
        name: "Alpha 2 Preview",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        stage: "preview",
        release: { date: "2026-04-01", source: "https://acme.ai/a2p" },
        description: GOOD_DESC,
      },
      "providers/acme/api/services/global/bindings/alpha-1.jsonc": {
        callId: "alpha-1",
        target: "model:acme/alpha-1",
        targetState: "verified",
        status: "active",
      },
    });

    const catalog = loadRegistry(dir);
    const ptrs = resolveFamilyPointers(catalog, "family:acme/alpha", {
      asOf: "2026-05-01T00:00:00Z",
      scope: { service: "service:acme/api/global" },
    });
    expect(ptrs.latestAnnounced.target).toBe("model:acme/alpha-2-preview");
    expect(ptrs.latestStable.target).toBe("model:acme/alpha-1");
    expect(ptrs.latestAvailable.target).toBe("model:acme/alpha-1");
    expect(ptrs.recommended[0]?.target).toBe("model:acme/alpha-1");
    expect(ptrs.recommended[0]?.kind).toBe("official");
  });

  test("T06: UTC offset comparison (6h30m diff) and same-day date-only tied unless overridden", () => {
    const cmp = compareReleaseTimestamps("2026-01-02T00:30:00+09:00", "2026-01-01T22:00:00Z");
    expect(cmp.order).toBe("earlier");
    // 2026-01-02T00:30+09:00 = 2026-01-01T15:30Z -> 6h30m (23,400,000ms) earlier than 22:00Z
    expect(cmp.diffMs).toBe(-23_400_000);

    const tie = compareReleaseTimestamps("2026-01-01", "2026-01-01");
    expect(tie.order).toBe("tied");

    const dir = createTempRegistry({
      ...makeBaseFixtures(),
      "models/acme/m-a/model.jsonc": {
        name: "M A",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        stage: "ga",
        release: { date: "2026-01-01", source: "https://acme.ai/ma" },
        description: GOOD_DESC,
      },
      "models/acme/m-b/model.jsonc": {
        name: "M B",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        stage: "ga",
        release: { date: "2026-01-01", source: "https://acme.ai/mb" },
        description: GOOD_DESC,
      },
    });
    const catalog = loadRegistry(dir);
    const ptrs = resolveFamilyPointers(catalog, "family:acme/alpha", {
      asOf: "2026-06-01T00:00:00Z",
    });
    expect(ptrs.latestAnnounced.status).toBe("tied");
    expect(ptrs.latestAnnounced.candidates).toEqual(["model:acme/m-a", "model:acme/m-b"]);
  });

  test("T07: release evidence priority press_release > official_blog > api_changelog > model_card > official_social", () => {
    expect(getReleaseEvidencePriority("press_release")).toBe(1);
    expect(getReleaseEvidencePriority("official_blog")).toBe(2);
    expect(getReleaseEvidencePriority("api_changelog")).toBe(3);
    expect(getReleaseEvidencePriority("model_card")).toBe(4);
    expect(getReleaseEvidencePriority("official_social")).toBe(5);

    // Date-only official_blog (priority 2) + datetime official_social (priority 5):
    // MUST keep blog date-only (NEVER splice social clock time!)
    const kept = resolveReleaseEvidence({
      date: "2026-03-10",
      source: "https://acme.ai/blog/launch",
      sourceKind: "official_blog",
      earlierSignals: [
        {
          date: "2026-03-10T09:15:00Z",
          source: "https://x.com/acme/status/1",
          sourceKind: "official_social",
        },
      ],
    });
    expect(kept.authoritativeDate).toBe("2026-03-10");
    expect(kept.priorityInversion).toBe(false);
    expect(kept.earliestSignal?.date).toBe("2026-03-10T09:15:00Z");

    // Inversion when earlierSignal is press_release (priority 1) while primary is official_social (priority 5)
    const inverted = resolveReleaseEvidence({
      date: "2026-03-10",
      source: "https://x.com/acme/status/1",
      sourceKind: "official_social",
      earlierSignals: [
        {
          date: "2026-03-09",
          source: "https://acme.ai/press/launch",
          sourceKind: "press_release",
        },
      ],
    });
    expect(inverted.priorityInversion).toBe(true);
    expect(inverted.authoritativeKind).toBe("press_release");
  });
});

describe("3. Pinned capability inheritance & revision drift (T08–T09)", () => {
  test("T08: multi-predecessor inheritance, explicit false removal, unknown masking, and setPatch ops", () => {
    expect(applySetPatch(["a", "b", "c"], { remove: ["b"], add: ["d"] })).toEqual(["a", "c", "d"]);
    expect(applySetPatch(["a", "b"], { replace: ["x"] })).toEqual(["x"]);

    const dir = createTempRegistry({
      ...makeBaseFixtures(),
      "models/acme/base-a/model.jsonc": {
        name: "Base A",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        revision: "r1",
        release: { date: "2026-01-01", source: "https://acme.ai/ba" },
        features: {
          toolCalling: true,
          structuredOutput: true,
          webSearch: true,
        },
        modalities: {
          input: ["text", "image"],
          output: ["text"],
        },
        limits: { contextWindow: 128000, maxOutputTokens: 8192 },
        description: GOOD_DESC,
      },
      "models/acme/child/model.jsonc": {
        name: "Child",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        revision: "r1",
        release: { date: "2026-02-01", source: "https://acme.ai/child" },
        inherits: { from: "model:acme/base-a", revision: "r1" },
        features: {
          structuredOutput: false, // explicit removal
          webSearch: "unknown", // masks inherited true
        },
        modalities: {
          input: { add: ["audio"], remove: ["image"] },
        },
        description: GOOD_DESC,
      },
    });

    const catalog = loadRegistry(dir);
    const resolved = resolveInheritance(catalog, "model:acme/child");
    expect(resolved.features.toolCalling?.value).toBe(true);
    expect(resolved.features.toolCalling?.basis).toBe("inherited");
    expect(resolved.features.structuredOutput?.value).toBe(false);
    expect(resolved.features.structuredOutput?.basis).toBe("direct");
    expect(resolved.features.webSearch?.value).toBe("unknown");
    expect(resolved.features.webSearch?.basis).toBe("unknown");
    expect(resolved.modalities.input?.value).toEqual(["text", "audio"]);
    expect(resolved.limits.contextWindow?.value).toBe(128000);
    expect(resolved.driftWarnings).toHaveLength(0);
  });

  test("T09: predecessor revision drift keeps pinned rev1 data and emits review_required warning", () => {
    const dir = createTempRegistry({
      ...makeBaseFixtures(),
      "models/acme/base/model.jsonc": {
        name: "Base",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        revision: "r2",
        release: { date: "2026-01-01", source: "https://acme.ai/base" },
        limits: { contextWindow: 256000 },
        description: GOOD_DESC,
      },
      "models/acme/child/model.jsonc": {
        name: "Child",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        revision: "r1",
        release: { date: "2026-02-01", source: "https://acme.ai/child" },
        inherits: { from: "model:acme/base", revision: "r1" },
        description: GOOD_DESC,
      },
    });

    const catalog = loadRegistry(dir);
    const pinnedR1: Model = {
      ...catalog.models.get("model:acme/base")!.data,
      revision: "r1",
      limits: { contextWindow: 128000 },
    };

    const resolved = resolveInheritance(catalog, "model:acme/child", {
      pinnedRevisions: { "model:acme/base": { r1: pinnedR1 } },
    });
    expect(resolved.limits.contextWindow?.value).toBe(128000); // stays pinned at r1!
    expect(resolved.limits.contextWindow?.reviewRequired).toBe(true);
    expect(resolved.driftWarnings).toHaveLength(1);
    expect(resolved.driftWarnings[0]?.pinnedRevision).toBe("r1");
    expect(resolved.driftWarnings[0]?.currentRevision).toBe("r2");
    expect(resolved.diagnostics.some((d) => d.ruleId === "INH_PREDECESSOR_DRIFT")).toBe(true);
  });
});

describe("4. Source authority, JSON Pointer no-fallback & community derivedFrom (T10, T11, T25)", () => {
  test("T10 & T11: reseller cannot authorize lab facts; child pointer failure NEVER falls back to parent", () => {
    const dir = createTempRegistry({
      ...makeBaseFixtures(),
      "sources/acme/official-pricing.jsonc": {
        id: "source:acme/official-pricing",
        url: "https://acme.ai/pricing",
        kind: "pricing_page",
        publisher: "org:acme/acme",
        title: "Acme Official Pricing",
        retrievedAt: "2026-01-10T00:00:00Z",
      },
      "sources/reseller/blog.jsonc": {
        id: "source:reseller/blog",
        url: "https://reseller-hub.example/acme-prices",
        kind: "third_party",
        publisher: "org:reseller/hub",
        title: "Reseller Unofficial Post",
        retrievedAt: "2026-01-10T00:00:00Z",
      },
      "models/acme/alpha-1/model.jsonc": {
        name: "Alpha 1",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        release: { date: "2026-01-10", source: "https://acme.ai/blog/alpha-1" },
        description: GOOD_DESC,
      },
      "providers/acme/api/services/global/prices/alpha-1.jsonc": {
        offer: "alpha-1",
        target: "model:acme/alpha-1",
        quotes: {
          USD: {
            source: "source:acme/official-pricing",
            charges: { input: "1", output: "2" },
          },
        },
        evidence: {
          "/quotes/USD": "source:acme/official-pricing",
          "/quotes/USD/charges/input": "source:reseller/blog",
        },
      },
    });

    const catalog = loadRegistry(dir);
    const authOrgs = new Set(["org:acme/acme"]);

    // Longest-segment-prefix matching must not match `/quotes/CNY` against `/quotes/CNY2`
    const m = resolveLongestPointerEvidence({ "/quotes/CNY": "https://acme.ai/p" }, "/quotes/CNY2");
    expect(m).toBeUndefined();

    // Reseller source fails authority check for Acme
    expect(checkSourceAuthority(catalog, "source:reseller/blog", authOrgs).authorized).toBe(false);

    // Child pointer `/quotes/USD/charges/input` fails -> MUST NOT fall back to valid parent `/quotes/USD`!
    const tariffEv = catalog.tariffs.get("service:acme/api/global#prices/alpha-1")!.data.evidence;
    const childCheck = validatePointerAuthority(
      catalog,
      tariffEv,
      "/quotes/USD/charges/input",
      authOrgs,
    );
    expect(childCheck.authorized).toBe(false);
    expect(childCheck.matchedPointer).toBe("/quotes/USD/charges/input");

    const report = validateCatalog(catalog);
    expect(report.diagnostics.some((d) => d.ruleId === "AUTH_CHILD_SOURCE_UNAUTHORIZED")).toBe(
      true,
    );
  });

  test("T25: community derivedFrom validates author, traceable baseModel, and modelCard", () => {
    const dir = createTempRegistry({
      ...makeBaseFixtures(),
      "models/acme/base/model.jsonc": {
        name: "Base",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        release: { date: "2026-01-01", source: "https://acme.ai/base" },
        description: GOOD_DESC,
      },
      "models/acme/quant/model.jsonc": {
        name: "Base GGUF",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        release: { date: "2026-01-05", source: "https://acme.ai/quant" },
        derivedFrom: [
          {
            baseModel: "model:acme/base",
            method: "quantized",
            modelCard: "https://huggingface.co/community/base-gguf",
            license: "Apache-2.0",
            quantization: "Q4_K_M",
          },
        ],
        description: GOOD_DESC,
      },
    });

    const report = validateRegistry(dir);
    expect(report.diagnostics.some((d) => d.ruleId === "AUTH_DERIVATIVE_MISSING_AUTHOR")).toBe(
      true,
    );
  });
});

describe("5. Scoped lifecycle, hard retirement, rolling aliases & snapshot pinning (T12–T14)", () => {
  test("T12 & T13: postponement/withdrawal precedence, scope isolation, hard-only auto-retirement with IANA tz", () => {
    const dir = createTempRegistry({
      ...makeBaseFixtures(),
      "providers/acme/api/services/cn/service.jsonc": {
        name: "Acme CN API",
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
        accessRegion: "cn",
        processingScope: "cn",
      },
      "models/acme/m1/model.jsonc": {
        name: "M1",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        stage: "ga",
        release: { date: "2026-01-01", source: "https://acme.ai/m1" },
        description: GOOD_DESC,
      },
      // Original hard retirement on global service: 2026-06-01 Asia/Shanghai
      "models/acme/m1/events/01-retire.jsonc": {
        kind: "deprecation",
        subject: "model:acme/m1",
        scope: { level: "service", service: "service:acme/api/global" },
        authority: "vendor_official",
        announcedAt: "2026-03-01",
        checkedAt: "2026-03-01",
        source: "https://acme.ai/deprecations",
        locator: "m1-retire",
        rawStatusText: "M1 retires 2026-06-01 Asia/Shanghai on Global API.",
        retirement: {
          date: "2026-06-01",
          retirementKind: "hard",
          timezoneNote: "Asia/Shanghai",
        },
      },
      // Postponed to 2026-09-01 Asia/Shanghai
      "models/acme/m1/events/02-postpone.jsonc": {
        kind: "lifecycle_correction",
        subject: "model:acme/m1",
        scope: { level: "service", service: "service:acme/api/global" },
        authority: "vendor_official",
        announcedAt: "2026-05-15",
        checkedAt: "2026-05-15",
        source: "https://acme.ai/deprecations",
        locator: "m1-postpone",
        rawStatusText: "Postponed M1 shutdown to 2026-09-01 Asia/Shanghai.",
        supersedes: "model:acme/m1#events/01-retire",
        retirement: {
          date: "2026-09-01",
          retirementKind: "hard",
          timezoneNote: "Asia/Shanghai",
        },
      },
      // Tentative notice on CN service MUST NEVER auto-retire!
      "models/acme/m1/events/03-tentative-cn.jsonc": {
        kind: "deprecation",
        subject: "model:acme/m1",
        scope: { level: "service", service: "service:acme/api/cn" },
        authority: "vendor_official",
        announcedAt: "2026-03-01",
        checkedAt: "2026-03-01",
        source: "https://acme.ai/deprecations",
        locator: "m1-cn",
        rawStatusText: "Tentative retirement not before 2026-06-01.",
        retirement: {
          date: "2026-06-01",
          retirementKind: "not_before",
          timezoneNote: "Asia/Shanghai",
        },
      },
    });

    const catalog = loadRegistry(dir);

    // At 2026-07-01: original 2026-06-01 was superseded by postponement -> NOT retired yet!
    const julyGlobal = evaluateLifecycle(catalog, "model:acme/m1", {
      asOf: "2026-07-01T00:00:00Z",
      scope: { level: "service", service: "service:acme/api/global" },
    });
    expect(julyGlobal.status).toBe("deprecated");

    // 999ms before 2026-09-01T23:59:59.999+08:00 (= 2026-09-01T15:59:59.000Z) -> still deprecated
    const beforeCutoff = evaluateLifecycle(catalog, "model:acme/m1", {
      asOf: "2026-09-01T15:59:59.000Z",
      scope: { level: "service", service: "service:acme/api/global" },
    });
    expect(beforeCutoff.status).toBe("deprecated");

    // At 2026-09-01T23:59:59.999+08:00 (= 2026-09-01T15:59:59.999Z) -> auto-retired on global!
    const atCutoff = evaluateLifecycle(catalog, "model:acme/m1", {
      asOf: "2026-09-01T15:59:59.999Z",
      scope: { level: "service", service: "service:acme/api/global" },
    });
    expect(atCutoff.status).toBe("retired");

    // Scope isolation: CN service (not_before) and global model remain NOT retired!
    const cnAtOct = evaluateLifecycle(catalog, "model:acme/m1", {
      asOf: "2026-10-01T00:00:00Z",
      scope: { level: "service", service: "service:acme/api/cn" },
    });
    expect(cnAtOct.status).toBe("deprecated"); // NEVER auto-retires!

    const modelGlobalAtOct = evaluateLifecycle(catalog, "model:acme/m1", {
      asOf: "2026-10-01T00:00:00Z",
    });
    expect(modelGlobalAtOct.status).toBe("ga");
  });

  test("T13: date-only hard retirement without valid IANA timezone is rejected and never auto-retires", () => {
    const dir = createTempRegistry({
      ...makeBaseFixtures(),
      "models/acme/m1/model.jsonc": {
        name: "M1",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        stage: "ga",
        release: { date: "2026-01-01", source: "https://acme.ai/m1" },
        description: GOOD_DESC,
      },
      "models/acme/m1/events/bad-retire.jsonc": {
        kind: "deprecation",
        subject: "model:acme/m1",
        scope: { level: "model_global" },
        authority: "vendor_official",
        announcedAt: "2026-02-01",
        checkedAt: "2026-02-01",
        source: "https://acme.ai/deprecations",
        locator: "bad",
        rawStatusText: "Retiring 2026-04-01.",
        retirement: { date: "2026-04-01", retirementKind: "hard" },
      },
    });

    const report = validateRegistry(dir);
    expect(
      report.diagnostics.some((d) => d.ruleId === "LIFE_HARD_RETIREMENT_MISSING_TIMEZONE"),
    ).toBe(true);
    const ev = evaluateLifecycle(report.catalog, "model:acme/m1", { asOf: "2026-12-01T00:00:00Z" });
    expect(ev.status).not.toBe("retired");
  });

  test("T14: rolling alias switch keeps old callId valid, undisclosed -> undecided, benchmark stays pinned to snapshot", () => {
    const dir = createTempRegistry({
      ...makeBaseFixtures(),
      "benchmarks/acme/swe/benchmark.jsonc": {
        id: "benchmark:acme/swe",
        name: "SWE",
        maintainer: "org:acme/acme",
        version: "1.0",
        task: "coding",
        metric: "pass@1",
        unit: "percent",
        direction: "higher_is_better",
        description: GOOD_DESC,
        sources: ["https://acme.ai/swe"],
      },
      "models/acme/alpha/model.jsonc": {
        name: "Alpha",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        stage: "ga",
        release: { date: "2026-01-01", source: "https://acme.ai/alpha" },
        snapshots: {
          "2026-01": { releasedAt: "2026-01-01", source: "https://acme.ai/alpha-01" },
          "2026-05": { releasedAt: "2026-05-01", source: "https://acme.ai/alpha-05" },
        },
        description: GOOD_DESC,
      },
      "providers/acme/api/services/global/bindings/alpha-latest-old.jsonc": {
        callId: "alpha-latest",
        aliasKind: "rolling",
        target: "model:acme/alpha#snapshots/2026-01",
        targetState: "verified",
        observedAt: "2026-01-01",
        status: "active",
      },
      "providers/acme/api/services/global/bindings/alpha-latest-new.jsonc": {
        callId: "alpha-latest",
        aliasKind: "rolling",
        target: "model:acme/alpha#snapshots/2026-05",
        targetState: "verified",
        observedAt: "2026-05-01",
        status: "active",
      },
      "providers/acme/api/services/global/bindings/alpha-old.jsonc": {
        callId: "alpha-2026-01",
        aliasKind: "pinned",
        target: "model:acme/alpha#snapshots/2026-01",
        targetState: "verified",
        status: "active",
      },
      "benchmarks/acme/swe/results/alpha-jan.jsonc": {
        benchmark: "benchmark:acme/swe",
        resultKind: "benchmark_score",
        reporterRelation: "self_reported",
        executor: "org:acme/acme",
        reporter: "org:acme/acme",
        method: "official_harness",
        target: { model: "model:acme/alpha", snapshot: "2026-01" },
        observedAt: "2026-01-15",
        config: { temperature: "0" },
        score: { value: "78.4" },
        source: "https://acme.ai/evals/alpha-jan",
      },
    });

    const catalog = loadRegistry(dir);
    // Query strictly inside the undisclosed switch gap (2026-01-01 .. 2026-05-01) -> undecided!
    const rollingGap = evaluateBindingAt(
      catalog,
      "service:acme/api/global",
      "alpha-latest",
      "2026-03-15T00:00:00Z",
    );
    expect(rollingGap.status).toBe("undecided");

    // Still-usable older callId remains valid/resolved!
    const oldPinned = evaluateBindingAt(
      catalog,
      "service:acme/api/global",
      "alpha-2026-01",
      "2026-05-10T00:00:00Z",
    );
    expect(oldPinned.status).toBe("resolved");
    expect(oldPinned.target).toBe("model:acme/alpha#snapshots/2026-01");

    const resTarget = resolveBenchmarkResultTarget(catalog, "result:acme/swe/alpha-jan");
    expect(resTarget?.pinned).toBe(true);
    expect(resTarget?.model).toBe("model:acme/alpha");
    expect(resTarget?.snapshot).toBe("2026-01");
  });
});

describe("6. Exact Pricing Engine: Bailian 5 cases, DeepSeek schedules, Anthropic 100k, Combinations (T10, T15–T19)", () => {
  test("T10: 5-axis independent matchesChannel rejects unknown when excluding", () => {
    const ch = {
      origin: "own" as const,
      sale: "direct" as const,
      operation: "selfHosted" as const,
      routing: "native" as const,
      authorization: "confirmed" as const,
    };
    expect(matchesChannel(ch, { origin: ["own"], excludeSale: ["resale"] })).toBe(true);
    expect(matchesChannel({ ...ch, sale: "unknown" }, { excludeSale: ["resale"] })).toBe(false);
    expect(
      matchesChannel(
        { ...ch, sale: "unknown" },
        { excludeSale: ["resale"], allowUnknownWhenExcluding: true },
      ),
    ).toBe(true);
  });

  test("T15 & T16: Alibaba Bailian Qwen3-VL-Plus 5 exact whole_request cases + missing processingScope + zero FX", () => {
    const bailianGlobal: Tariff = {
      offer: "qwen3-vl-plus-global",
      processingScope: "global",
      unit: "per_M_tokens",
      coverage: "complete",
      quotes: {
        CNY: {
          source: "https://help.aliyun.com/zh/model-studio/models",
          unit: "per_M_tokens",
          coverage: "complete",
          rules: {
            context_tier: {
              kind: "volume",
              mode: "whole_request",
              basis: "request.input_tokens",
              affects: ["input", "output"],
              bands: {
                tier_32k: { gt: 0, lte: 32000, charges: { input: "1", output: "10" } },
                tier_128k: { gt: 32000, lte: 128000, charges: { input: "1.5", output: "15" } },
                tier_256k: { gt: 128000, lte: 256000, charges: { input: "3", output: "30" } },
              },
            },
          },
        },
      },
    };

    const bailianEu: Tariff = {
      offer: "qwen3-vl-plus-eu",
      processingScope: "eu",
      unit: "per_M_tokens",
      coverage: "complete",
      quotes: {
        CNY: {
          source: "https://help.aliyun.com/zh/model-studio/models",
          unit: "per_M_tokens",
          coverage: "complete",
          rules: {
            context_tier: {
              kind: "volume",
              mode: "whole_request",
              basis: "request.input_tokens",
              affects: ["input", "output"],
              bands: {
                tier_32k: { gt: 0, lte: 32000, charges: { input: "1.499", output: "11.991" } },
              },
            },
          },
        },
      },
    };

    const tariffs = [bailianGlobal, bailianEu];

    // Case 1: Global 32,000 input + 1,000 output = 0.042 CNY
    const c1 = evaluateTariff(tariffs, {
      currency: "CNY",
      processingScope: "global",
      usage: { input: 32000, output: 1000 },
    });
    expect(c1.status).toBe("priced");
    expect(c1.total).toBe("0.042");

    // Case 2: Global 32,001 input + 1,000 output = 0.0630015 CNY
    const c2 = evaluateTariff(tariffs, {
      currency: "CNY",
      processingScope: "global",
      usage: { input: 32001, output: 1000 },
    });
    expect(c2.status).toBe("priced");
    expect(c2.total).toBe("0.0630015");

    // Case 3: Global 128,000 input + 1,000 output = 0.207 CNY
    const c3 = evaluateTariff(tariffs, {
      currency: "CNY",
      processingScope: "global",
      usage: { input: 128000, output: 1000 },
    });
    expect(c3.status).toBe("priced");
    expect(c3.total).toBe("0.207");

    // Case 4: Global 128,001 input + 1,000 output = 0.414003 CNY
    const c4 = evaluateTariff(tariffs, {
      currency: "CNY",
      processingScope: "global",
      usage: { input: 128001, output: 1000 },
    });
    expect(c4.status).toBe("priced");
    expect(c4.total).toBe("0.414003");

    // Case 5: EU 32,000 input + 1,000 output = 0.059959 CNY
    const c5 = evaluateTariff(tariffs, {
      currency: "CNY",
      processingScope: "eu",
      usage: { input: 32000, output: 1000 },
    });
    expect(c5.status).toBe("priced");
    expect(c5.total).toBe("0.059959");

    // Missing processingScope when Global & EU both exist -> undecided!
    const missingScope = evaluateTariff(tariffs, {
      currency: "CNY",
      usage: { input: 32000, output: 1000 },
    });
    expect(missingScope.status).toBe("undecided");

    // Outside coverage (0 and 256,001) -> undecided!
    expect(
      evaluateTariff(tariffs, {
        currency: "CNY",
        processingScope: "global",
        usage: { input: 0, output: 1000 },
      }).status,
    ).toBe("undecided");
    expect(
      evaluateTariff(tariffs, {
        currency: "CNY",
        processingScope: "global",
        usage: { input: 256001, output: 1000 },
      }).status,
    ).toBe("undecided");

    // Zero FX conversion (T15): querying USD on a CNY-only tariff returns unknown!
    const fxCheck = evaluateTariff(tariffs, {
      currency: "USD",
      processingScope: "global",
      usage: { input: 32000, output: 1000 },
    });
    expect(fxCheck.status).toBe("unknown");
  });

  test("§6.5: cache-inclusive threshold (Anthropic Haiku 5.5 100k: 99k+1000 vs 99k+1001) & graduated bands", () => {
    const haikuTariff: Tariff = {
      offer: "haiku-5-5",
      unit: "per_M_tokens",
      coverage: "complete",
      quotes: {
        USD: {
          source: "https://anthropic.com/pricing",
          unit: "per_M_tokens",
          rules: {
            long_context: {
              kind: "volume",
              mode: "whole_request",
              basis: "request.input_plus_cache_tokens",
              affects: ["input", "output", "cacheRead"],
              bands: {
                standard: {
                  gte: 0,
                  lte: 100000,
                  charges: { input: "1", output: "5", cacheRead: "0.1" },
                },
                extended: { gt: 100000, charges: { input: "2", output: "10", cacheRead: "0.2" } },
              },
            },
          },
        },
      },
    };

    const at100k = evaluateTariff(haikuTariff, {
      currency: "USD",
      usage: { freshInput: 99000, cacheRead: 1000, output: 0 },
    });
    expect(at100k.status).toBe("priced");
    expect(at100k.matchedBand).toBe("standard");
    expect(at100k.total).toBe("0.0991");

    const over100k = evaluateTariff(haikuTariff, {
      currency: "USD",
      usage: { freshInput: 99000, cacheRead: 1001, output: 0 },
    });
    expect(over100k.status).toBe("priced");
    expect(over100k.matchedBand).toBe("extended");
    expect(over100k.total).toBe("0.1982002");

    // Graduated marginal bands test: first 10k at $1/M, next 10k at $2/M -> 15k = 0.01 + 0.01 = 0.02
    const graduatedTariff: Tariff = {
      offer: "grad",
      unit: "per_M_tokens",
      quotes: {
        USD: {
          source: "https://acme.ai/pricing",
          rules: {
            grad: {
              kind: "volume",
              mode: "graduated",
              basis: "request.input_tokens",
              affects: ["input"],
              bands: {
                b1: { gte: 0, lte: 10000, charges: { input: "1" } },
                b2: { gt: 10000, charges: { input: "2" } },
              },
            },
          },
        },
      },
    };
    const gradRes = evaluateTariff(graduatedTariff, { currency: "USD", usage: { input: 15000 } });
    expect(gradRes.status).toBe("priced");
    expect(gradRes.total).toBe("0.02");
  });

  test("T17: DeepSeek peak/off-peak schedules with CN statutory calendar, makeupWorkdaysAsWorkdays:false, cross-midnight & expiry", () => {
    const cn2026: Calendar = {
      id: "calendar:cn/statutory-2026",
      name: { "zh-CN": "中国 2026 法定节假日", en: "China 2026 Statutory Holidays" },
      timezone: "Asia/Shanghai",
      coveredFrom: "2026-01-01",
      coveredThrough: "2026-12-31",
      statutoryHolidays: [{ date: "2026-05-01", name: "Labour Day" }],
      makeupWorkdays: [{ date: "2026-05-09", name: "Labour Day Makeup Saturday" }],
      sources: ["https://www.gov.cn/zhengce/content/202511/content_7047090.htm"],
    };

    const dsSchedule = {
      kind: "schedule" as const,
      timezone: "Asia/Shanghai",
      calendar: "calendar:cn/statutory-2026",
      timeBasis: "request_start" as const,
      weekdays: [1, 2, 3, 4, 5],
      exclude: ["statutoryHoliday" as const],
      makeupWorkdaysAsWorkdays: false,
      windows: [
        { start: "09:00", end: "12:00", rate: "peak" },
        { start: "14:00", end: "18:00", rate: "peak" },
      ],
      defaultRate: "offPeak",
    };

    // Regular Thursday 2026-05-07 10:00+08:00 -> peak; 12:00+08:00 (half-open!) -> offPeak
    expect(evaluateSchedule(dsSchedule, cn2026, "2026-05-07T10:00:00+08:00").rate).toBe("peak");
    expect(evaluateSchedule(dsSchedule, cn2026, "2026-05-07T12:00:00+08:00").rate).toBe("offPeak");
    // Statutory holiday Friday 2026-05-01 10:00 -> offPeak
    expect(evaluateSchedule(dsSchedule, cn2026, "2026-05-01T10:00:00+08:00").rate).toBe("offPeak");
    // Makeup Saturday 2026-05-09 10:00 with makeupWorkdaysAsWorkdays: false -> offPeak!
    expect(evaluateSchedule(dsSchedule, cn2026, "2026-05-09T10:00:00+08:00").rate).toBe("offPeak");
    // Same Saturday with makeupWorkdaysAsWorkdays: true -> peak!
    expect(
      evaluateSchedule(
        { ...dsSchedule, makeupWorkdaysAsWorkdays: true },
        cn2026,
        "2026-05-09T10:00:00+08:00",
      ).rate,
    ).toBe("peak");

    // Cross-midnight window 22:00-02:00 on weekdays: Saturday 01:00 belongs to Friday's window -> night_discount!
    const nightSchedule = {
      kind: "schedule" as const,
      timezone: "Asia/Shanghai",
      timeBasis: "request_start" as const,
      weekdays: [1, 2, 3, 4, 5],
      windows: [{ start: "22:00", end: "02:00", rate: "night_discount" }],
      defaultRate: "standard",
    };
    expect(evaluateSchedule(nightSchedule, undefined, "2026-05-09T01:00:00+08:00").rate).toBe(
      "night_discount",
    );

    // Expired calendar (2028 beyond coveredThrough 2026-12-31) -> undecided + calendar_expired!
    const expired = evaluateSchedule(dsSchedule, cn2026, "2028-03-01T10:00:00+08:00");
    expect(expired.status).toBe("undecided");
    expect(expired.reason).toBe("calendar_expired");
  });

  test("T18 & T19: coverage completeness, exclusive/unconfirmed combinations & conflict window bounding", () => {
    // Missing first tier (starts at 32000 instead of 0) with coverage: complete -> error!
    const bandDiags = validateVolumeBands(
      "v",
      {
        kind: "volume",
        mode: "whole_request",
        basis: "request.input_tokens",
        affects: ["input"],
        bands: {
          high: { gt: 32000, lte: 128000, charges: { input: "2" } },
        },
      },
      "complete",
      "test.jsonc",
      "{}",
      "/quotes/USD/rules/v",
    );
    expect(bandDiags.some((d) => d.ruleId === "PRICE_MISSING_FIRST_TIER")).toBe(true);

    // Exclusive vs Unconfirmed combination checks
    const comboTariff: Tariff = {
      offer: "combo-test",
      unit: "per_M_tokens",
      quotes: {
        USD: {
          source: "https://acme.ai/pricing",
          charges: { input: "10", output: "20" },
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
              name: "Spring Promo",
              effect: "multiplier",
              affects: ["input", "output"],
              multiplier: "0.8",
            },
            mystery: {
              kind: "promotion",
              name: "Partner Discount",
              effect: "multiplier",
              affects: ["input", "output"],
              multiplier: "0.9",
            },
          },
          combinations: [
            { kind: "exclusive", members: ["batch", "promo"] },
            {
              kind: "unconfirmed",
              members: ["batch", "mystery"],
              reason: "Vendor docs do not clarify stacking",
            },
          ],
        },
      },
    };

    expect(
      validateCombinations(
        comboTariff.quotes.USD!.rules,
        comboTariff.quotes.USD!.combinations,
        "t.jsonc",
        "{}",
        "/quotes/USD",
      ),
    ).toHaveLength(0);

    const exclRes = evaluateTariff(comboTariff, {
      currency: "USD",
      serviceTier: "batch",
      activeRules: ["promo"],
      usage: { input: 1_000_000 },
    });
    expect(exclRes.status).toBe("error");

    const unconfRes = evaluateTariff(comboTariff, {
      currency: "USD",
      serviceTier: "batch",
      activeRules: ["mystery"],
      usage: { input: 1_000_000 },
    });
    expect(unconfRes.status).toBe("undecided");

    // T19: Conflict window bounding keeps past settled interval intact!
    const conflicts = detectPriceConflicts(
      [
        {
          id: "t1",
          data: {
            offer: "m1",
            service: "service:acme/api/global",
            term: { kind: "effective", effectiveFrom: "2026-01-01", effectiveUntil: "2026-06-01" },
            quotes: { USD: { source: "https://acme.ai/pricing", charges: { input: "1" } } },
          },
        },
        {
          id: "t2",
          data: {
            offer: "m1",
            service: "service:acme/api/global",
            term: { kind: "effective", effectiveFrom: "2026-04-01", effectiveUntil: "2026-08-01" },
            quotes: { USD: { source: "https://acme.ai/pricing", charges: { input: "2" } } },
          },
        },
      ],
      "USD",
    );
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]?.windowFrom).toBe("2026-04-01");
    expect(conflicts[0]?.windowUntil).toBe("2026-06-01");
    expect(conflicts[0]?.settledBefore).toBe("2026-04-01");
  });
});

describe("7. Bilingual description discipline & descriptionBasis SHA-256 drift (T21)", () => {
  test("T21: catches banned phrases/placeholders/identical text and detects SHA-256 fingerprint drift", () => {
    const modelBase = {
      name: "Alpha 1",
      family: "family:acme/alpha",
      publisher: "org:acme/acme",
      revision: "r1",
      release: { date: "2026-01-10", source: "https://acme.ai/a1" },
      limits: { contextWindow: 128000 },
      description: GOOD_DESC,
    };
    const fp = computeFactFingerprint(modelBase, ["/limits/contextWindow"]);

    // Now mutate contextWindow from 128000 -> 256000 without updating descriptionBasis!
    const dir = createTempRegistry({
      ...makeBaseFixtures(),
      "models/acme/alpha-1/model.jsonc": {
        ...modelBase,
        limits: { contextWindow: 256000 },
        descriptionBasis: {
          "zh-CN": {
            factPaths: ["/limits/contextWindow"],
            factFingerprint: fp,
            reviewedAt: "2026-01-10",
          },
          en: {
            factPaths: ["/limits/contextWindow"],
            factFingerprint: fp,
            reviewedAt: "2026-01-10",
          },
        },
      },
      "models/acme/bad-copy/model.jsonc": {
        name: "Bad Copy",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        release: { date: "2026-01-10", source: "https://acme.ai/bc" },
        description: {
          "zh-CN":
            "这是全球最强的模型，仅需 $2.50/M，在 SWE-bench 上达到 92.4%，现已上线，待补充。",
          en: "World's best model available now at $2.50/M scoring 92.4% on SWE-bench. TBD.",
        },
      },
    });

    const catalog = loadRegistry(dir);
    const diags = validateDescriptions(catalog);
    expect(
      diags.some(
        (d) => d.ruleId === "DESC_BASIS_DRIFT" && d.message.includes("bilingual_review_required"),
      ),
    ).toBe(true);
    expect(diags.some((d) => d.ruleId === "DESC_PLACEHOLDER")).toBe(true);
    expect(diags.some((d) => d.ruleId === "DESC_BANNED_SUPERLATIVE")).toBe(true);
    expect(diags.some((d) => d.ruleId === "DESC_BANNED_PRICE")).toBe(true);
    expect(diags.some((d) => d.ruleId === "DESC_BANNED_BENCHMARK")).toBe(true);
    expect(diags.some((d) => d.ruleId === "DESC_BANNED_AVAILABILITY")).toBe(true);
  });

  test("DESC_ZH_TRANSLATED_NUMERAL rejects machine-translated Chinese numerals/units/tokens and allows canonical zh-CN copy & auth tokens", () => {
    const validCases = [
      "该模型知识截止时间更新至 2026 年 6 月，支持 1M token 上下文与 128K 输出上限，总参数量约 220B、单 token 激活约 12B，支持 48kHz 音频、30fps 视频与 4-bit 量化，适用于 3D 建模与多语言任务。",
      "该平台通过访问令牌、API 令牌、身份令牌、Bearer 令牌、OAuth 令牌、会话令牌与统一令牌鉴权完成认证，提供 24GB 显存加速与 10ms 低延迟推理。",
      "模型以 19 世纪数学家命名，支持统一架构、一体化部署、零样本推理、少样本适配、单步生成、双向编码、第一代与第二代演进、低比特量化、三维重建、十六进制解析、二十面体网格与三位整数答案。",
      "在数十万亿 token 语料上完成预训练，覆盖数十亿参数乃至上百亿参数模型家族，首字节响应延迟低至数十毫秒至数百毫秒，一点一滴积累并打通两点一线与三点一线工作流。",
    ];
    for (const [idx, zh] of validCases.entries()) {
      const diags = validateEntityDescription({
        entityId: `model:acme/valid-${idx}`,
        file: `models/acme/valid-${idx}/model.jsonc`,
        raw: "{}",
        entityData: {},
        description: {
          "zh-CN": zh,
          en: "Canonical English description for unit testing Arabic numerals and standard units.",
        },
        isFormalModel: false,
      });
      expect(
        diags.filter((d) => d.ruleId === "DESC_ZH_TRANSLATED_NUMERAL"),
        `valid case #${idx} must have 0 DESC_ZH_TRANSLATED_NUMERAL errors`,
      ).toEqual([]);
    }

    const invalidCases: Array<{ name: string; zh: string; expectedSubstring: string }> = [
      {
        name: "词元",
        zh: "该模型支持 128K 词元上下文窗口。",
        expectedSubstring: "词元",
      },
      {
        name: "LLM 令牌",
        zh: "该模型支持 128K 输入令牌与视觉令牌处理。",
        expectedSubstring: "令牌",
      },
      {
        name: "LLM billing 统一令牌池",
        zh: "该服务按统一令牌池与统一令牌单价结算。",
        expectedSubstring: "令牌",
      },
      {
        name: "Chinese-spelled year",
        zh: "该模型于二〇二六年发布并开源权重。",
        expectedSubstring: "二〇二六年",
      },
      {
        name: "Chinese-spelled date",
        zh: "该模型知识截止至 2025年十一月二十日。",
        expectedSubstring: "2025年十一月二十日",
      },
      {
        name: "Chinese-spelled month",
        zh: "该模型知识截止至 2026 年三月。",
        expectedSubstring: "2026 年三月",
      },
      {
        name: "Chinese-spelled percentage",
        zh: "在复杂工作流中压缩率可达百分之九十五。",
        expectedSubstring: "百分之九十五",
      },
      {
        name: "Chinese-spelled decimal",
        zh: "该数据集包含五点四小时双语语音标注。",
        expectedSubstring: "五点四",
      },
      {
        name: "Chinese-translated Hz/fps/bytes/bit units",
        zh: "支持四十八千赫兹音频、30 帧每秒视频、二十四吉字节显存与四比特量化。",
        expectedSubstring: "千赫兹",
      },
      {
        name: "Chinese-scaled parameters (Arabic)",
        zh: "该模型总计包含 700 亿参数并开放权重。",
        expectedSubstring: "700 亿参数",
      },
      {
        name: "Chinese-scaled parameters (spelled-out)",
        zh: "该模型采用二十三点九亿参数与百亿级参数架构。",
        expectedSubstring: "二十三点九亿参数",
      },
      {
        name: "Chinese-scaled token/context count",
        zh: "该模型支持 12.8 万上下文与 15 万亿 token 语料预训练。",
        expectedSubstring: "12.8 万上下文",
      },
      {
        name: "Chinese-spelled technical count >= 10",
        zh: "模型采用二十四层编码器并覆盖十四种语言。",
        expectedSubstring: "二十四层",
      },
    ];

    for (const tc of invalidCases) {
      const diags = validateEntityDescription({
        entityId: "model:acme/bad-zh",
        file: "models/acme/bad-zh/model.jsonc",
        raw: "{}",
        entityData: {},
        description: {
          "zh-CN": tc.zh,
          en: "English description for testing Chinese numeral lint rules.",
        },
        isFormalModel: false,
      });
      const hits = diags.filter((d) => d.ruleId === "DESC_ZH_TRANSLATED_NUMERAL");
      expect(hits.length, `expected DESC_ZH_TRANSLATED_NUMERAL for ${tc.name}`).toBeGreaterThan(0);
      expect(hits[0]?.severity).toBe("error");
      expect(hits.some((h) => h.message.includes(tc.expectedSubstring))).toBe(true);
    }

    // warningOverrides suppresses a specific matched term cleanly
    const overridden = validateEntityDescription({
      entityId: "model:acme/overridden",
      file: "models/acme/overridden/model.jsonc",
      raw: "{}",
      entityData: {},
      description: {
        "zh-CN": "该评测集引用了专有名词词元示例。",
        en: "Benchmark referencing an explicitly overridden term.",
      },
      descriptionBasis: {
        "zh-CN": {
          factPaths: [],
          factFingerprint: computeFactFingerprint({}, []),
          warningOverrides: [{ term: "词元", context: "Quoted proper term" }],
        },
        en: {
          factPaths: [],
          factFingerprint: computeFactFingerprint({}, []),
        },
      },
      isFormalModel: false,
    });
    expect(overridden.filter((d) => d.ruleId === "DESC_ZH_TRANSLATED_NUMERAL")).toEqual([]);

    // ReDoS regression: adversarial long runs of Chinese numerals, digits, or whitespace stay O(N)
    const redosInputs = [
      `${"一".repeat(20_000)}X`,
      `${"1".repeat(20_000)}X`,
      `100 亿${" ".repeat(20_000)}X`,
      `10 万${" ".repeat(20_000)}X`,
      `百万${" ".repeat(20_000)}X`,
    ];
    const redosStart = performance.now();
    for (const input of redosInputs) {
      expect(findZhTranslatedNumeralIssues(input)).toEqual([]);
    }
    expect(performance.now() - redosStart).toBeLessThan(200);
  });
});

describe("8. Bitemporal history replay & round-trip consistency (T28)", () => {
  test("T28: replays initial/update/errata/retraction/restoration at (asOf, knownAt) and validates replay === currentSource", () => {
    const actor = { id: "maintainer:cch-hq-core", role: "maintainer" as const };
    const v1 = { name: "Alpha", limits: { contextWindow: 64000 } };
    const v2Wrong = { name: "Alpha", limits: { contextWindow: 120000 } };
    const v2Corrected = { name: "Alpha", limits: { contextWindow: 128000 } };

    const e1 = generateHistoryEntry({
      changeId: "chg-1",
      subject: "model:acme/alpha",
      subjectPath: "models/acme/alpha/model.jsonc",
      revision: "r1",
      changeKind: "initial_record",
      effective: { kind: "effective", from: "2026-01-01T00:00:00Z" },
      recordedAt: "2026-01-01T00:00:00Z",
      actor,
      reason: "Initial import",
      sources: ["https://acme.ai/alpha"],
      before: undefined,
      after: v1,
    });
    const e2 = generateHistoryEntry({
      changeId: "chg-2",
      subject: "model:acme/alpha",
      subjectPath: "models/acme/alpha/model.jsonc",
      revision: "r2",
      previousRevision: "r1",
      changeKind: "fact_update",
      effective: { kind: "effective", from: "2026-02-01T00:00:00Z" },
      recordedAt: "2026-02-01T00:00:00Z",
      actor,
      reason: "Typo update to 120k",
      sources: ["https://acme.ai/alpha"],
      before: v1,
      after: v2Wrong,
    });
    const e3Errata: History = {
      ...generateHistoryEntry({
        changeId: "chg-3",
        subject: "model:acme/alpha",
        subjectPath: "models/acme/alpha/model.jsonc",
        revision: "r3",
        previousRevision: "r2",
        changeKind: "correction",
        effective: { kind: "effective", from: "2026-02-01T00:00:00Z" },
        recordedAt: "2026-02-10T00:00:00Z",
        actor,
        reason: "Correct contextWindow from 120k to 128k",
        sources: ["https://acme.ai/alpha"],
        before: v1,
        after: v2Corrected,
      }),
      supersedes: "chg-2",
    };

    const entries = [e1, e2, e3Errata];

    // Query asOf=2026-02-05, knownAt=2026-02-05 (before errata was recorded!) -> sees 120000
    const beforeErrata = replayHistory(entries, {
      asOf: "2026-02-05T00:00:00Z",
      knownAt: "2026-02-05T00:00:00Z",
    });
    expect((beforeErrata.state as typeof v2Wrong).limits.contextWindow).toBe(120000);

    // Query asOf=2026-02-05, knownAt=2026-02-15 (after errata recorded!) -> supersedes chg-2 -> sees 128000!
    const afterErrata = replayHistory(entries, {
      asOf: "2026-02-05T00:00:00Z",
      knownAt: "2026-02-15T00:00:00Z",
    });
    expect((afterErrata.state as typeof v2Corrected).limits.contextWindow).toBe(128000);
    expect(afterErrata.supersededChangeIds).toContain("chg-2");

    // Verify full catalog history validation catches mismatch and passes on exact match
    const modelCurrent = {
      name: "Alpha",
      family: "family:acme/alpha",
      publisher: "org:acme/acme",
      revision: "r1",
      release: { date: "2026-01-01", source: "https://acme.ai/alpha" },
      limits: { contextWindow: 128000 },
      description: GOOD_DESC,
    };
    const matchEntry = generateHistoryEntry({
      changeId: "chg-init",
      subject: "model:acme/alpha",
      subjectPath: "models/acme/alpha/model.jsonc",
      revision: "r1",
      changeKind: "initial_record",
      effective: { kind: "effective", from: "2026-01-01T00:00:00Z" },
      recordedAt: "2026-01-01T00:00:00Z",
      actor,
      reason: "Initial",
      sources: ["https://acme.ai/alpha"],
      before: undefined,
      after: modelCurrent,
    });
    const dir = createTempRegistry({
      ...makeBaseFixtures(),
      "models/acme/alpha/model.jsonc": modelCurrent,
      "history/models/acme/alpha/2026-01-01-001.jsonc": matchEntry,
    });
    expect(validateHistory(loadRegistry(dir), "2026-06-01T00:00:00Z")).toHaveLength(0);
  });
});

describe("9. Trust policy evaluation (T27)", () => {
  test("T27: allows trusted agent direct data updates and strictly blocks protected paths", () => {
    const repoRoot = path.resolve(import.meta.dir, "..");
    const policyText = readFileSync(path.join(repoRoot, "governance/trust-policy.jsonc"), "utf8");
    const dir = createTempRegistry({ "governance/trust-policy.jsonc": policyText });
    const policy = loadRegistry(dir).trustPolicy!.data;

    // Trusted agent modifying data files -> ALLOWED
    const okData = evaluateTrustPolicy(policy, {
      principal: "cch-hq-registry-bot[bot]",
      writeMode: "direct",
      changedFiles: [
        "models/acme/alpha/model.jsonc",
        "providers/acme/api/services/global/prices/a.jsonc",
      ],
      operation: "update",
    });
    expect(okData.allowed).toBe(true);

    // Trusted agent touching ANY protected path -> STRICTLY BLOCKED!
    const blockedProtected = evaluateTrustPolicy(policy, {
      principal: "cch-hq-registry-bot[bot]",
      writeMode: "direct",
      changedFiles: [
        "models/acme/alpha/model.jsonc",
        "rules/pricing.ts",
        "governance/trust-policy.jsonc",
      ],
      operation: "update",
    });
    expect(blockedProtected.allowed).toBe(false);
    expect(blockedProtected.violations.map((v) => v.file)).toEqual([
      "rules/pricing.ts",
      "governance/trust-policy.jsonc",
    ]);

    // Community cannot write direct
    const blockedCommunityDirect = evaluateTrustPolicy(policy, {
      principal: "community:default",
      writeMode: "direct",
      changedFiles: ["models/acme/alpha/model.jsonc"],
      operation: "update",
    });
    expect(blockedCommunityDirect.allowed).toBe(false);
  });
});

describe("10. Per-lab coverage calculation (T26)", () => {
  test("T26: 0/0 returns N/A (never 100%), missing USD/regional tier makes pricing < 100% even when models = 100%", () => {
    expect(formatCoverageFraction(0, 0).percentage).toBe("N/A");

    const dir = createTempRegistry({
      ...makeBaseFixtures(),
      "models/acme/m1/model.jsonc": {
        name: "M1",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        stage: "ga",
        release: { date: "2026-01-01", source: "https://acme.ai/m1" },
        description: GOOD_DESC,
      },
      "providers/acme/api/services/global/prices/m1.jsonc": {
        offer: "m1",
        target: "model:acme/m1",
        quotes: {
          CNY: { source: "https://acme.ai/pricing", charges: { input: "1", output: "2" } },
        },
      },
      "coverage/acme/acme.jsonc": {
        lab: "org:acme/acme",
        group: "cn_frontier",
        baselineDate: "2026-12-29",
        scope: { includeRetired: false, includeOpenWeightsOnly: true, includePreview: true },
        officialCatalogs: [
          { url: "https://acme.ai/models", kind: "models_docs", checkedAt: "2026-12-29" },
        ],
        models: [{ officialName: "M1", modelRef: "model:acme/m1", status: "covered" }],
        pricingUnits: [
          {
            unit: "M1 CNY global",
            serviceRef: "service:acme/api/global",
            tariffOffer: "m1",
            status: "covered",
          },
          {
            unit: "M1 USD global",
            serviceRef: "service:acme/api/global",
            tariffOffer: "m1",
            status: "covered",
          },
          { unit: "M1 Enterprise Custom", status: "inquiry_only", reason: "Contact sales" },
        ],
      },
    });

    const report = computeCoverageReport(loadRegistry(dir));
    const lab = report.labs[0]!;
    expect(lab.models.percentage).toBe("100%");
    // Missing USD quote on tariff m1 -> only 1/2 = 50% (< 100%!), while inquiry_only is tracked separately!
    expect(lab.pricing.numerator).toBe(1);
    expect(lab.pricing.denominator).toBe(2);
    expect(lab.pricing.percentage).toBe("50%");
    expect(lab.pricing.inquiryOnly).toBe(1);
    expect(lab.benchmarks.conditionCoverage.percentage).toBe("N/A");
  });
});

describe("11. CLI subcommands: find, new, impact, check, history replay, coverage", () => {
  test("exercises all 6 CLI subcommands cleanly on a git-initialized temp registry", () => {
    const modelV1 = {
      name: "Alpha One",
      family: "family:acme/alpha",
      publisher: "org:acme/acme",
      revision: "r1",
      stage: "ga",
      release: { date: "2026-01-10", source: "https://acme.ai/a1" },
      description: GOOD_DESC,
    };
    const histEntry = generateHistoryEntry({
      changeId: "chg-001",
      subject: "model:acme/alpha-1",
      subjectPath: "models/acme/alpha-1/model.jsonc",
      revision: "r1",
      changeKind: "initial_record",
      effective: { kind: "effective", from: "2026-01-10T00:00:00Z" },
      recordedAt: "2026-01-10T00:00:00Z",
      actor: { id: "maintainer:cch-hq-core", role: "maintainer" },
      reason: "Initial creation",
      sources: ["https://acme.ai/a1"],
      before: undefined,
      after: modelV1,
    });

    const dir = createTempRegistry({
      ...makeBaseFixtures(),
      "models/acme/alpha-1/model.jsonc": modelV1,
      "providers/acme/api/services/global/bindings/alpha-one.jsonc": {
        callId: "acme-alpha-1",
        target: "model:acme/alpha-1",
        targetState: "verified",
        status: "active",
      },
      "history/models/acme/alpha-1/2026-01-10-001.jsonc": histEntry,
      "coverage/acme/acme.jsonc": {
        lab: "org:acme/acme",
        group: "intl_frontier",
        baselineDate: "2026-12-29",
        scope: { includeRetired: false, includeOpenWeightsOnly: true, includePreview: true },
        officialCatalogs: [
          { url: "https://acme.ai/models", kind: "models_docs", checkedAt: "2026-12-29" },
        ],
        models: [{ officialName: "Alpha One", modelRef: "model:acme/alpha-1", status: "covered" }],
        pricingUnits: [],
      },
    });

    // Init git commit so `impact` and `check --changed` can diff cleanly
    execFileSync("git", ["init", "-q"], { cwd: dir });
    execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: dir });
    execFileSync("git", ["config", "user.name", "Test"], { cwd: dir });
    execFileSync("git", ["add", "."], { cwd: dir });
    execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: dir });

    // 1. check (full)
    const checkFull = runCli(["check", "--root", dir, "--json"]);
    expect(checkFull.exitCode).toBe(0);
    expect(JSON.parse(checkFull.stdout).passed).toBe(true);

    // 2. find (callId + alias + name)
    const findCall = runCli(["find", "acme-alpha-1", "--root", dir, "--json"]);
    expect(findCall.exitCode).toBe(0);
    expect(JSON.parse(findCall.stdout)[0].id).toBe("service:acme/api/global#bindings/alpha-one");

    const findAlias = runCli(["find", "Acme Labs", "--root", dir, "--json"]);
    expect(findAlias.exitCode).toBe(0);
    expect(JSON.parse(findAlias.stdout)[0].id).toBe("org:acme/acme");

    // 3. history replay
    const replay = runCli([
      "history",
      "replay",
      "model:acme/alpha-1",
      "--as-of",
      "2026-06-01T00:00:00Z",
      "--root",
      dir,
    ]);
    expect(replay.exitCode).toBe(0);
    expect(JSON.parse(replay.stdout).state.name).toBe("Alpha One");

    // 4. coverage
    const cov = runCli(["coverage", "--root", dir, "--json"]);
    expect(cov.exitCode).toBe(0);
    const covJson = JSON.parse(cov.stdout);
    expect(covJson.labs[0].models.percentage).toBe("100%");
    expect(covJson.labs[0].pricing.percentage).toBe("N/A");

    // 5. new (scaffold new model template)
    const scaffold = runCli(["new", "model", "model:acme/beta-1", "--root", dir, "--json"]);
    expect(scaffold.exitCode).toBe(0);
    expect(existsSync(path.join(dir, "models/acme/beta-1/model.jsonc"))).toBe(true);

    // 6. impact & check --changed after modifying model:acme/alpha-1 + matching history entry
    const modelV2 = { ...modelV1, revision: "r2" };
    const histEntry2 = generateHistoryEntry({
      changeId: "chg-002",
      subject: "model:acme/alpha-1",
      subjectPath: "models/acme/alpha-1/model.jsonc",
      revision: "r2",
      previousRevision: "r1",
      changeKind: "fact_update",
      effective: { kind: "effective", from: "2026-02-01T00:00:00Z" },
      recordedAt: "2026-02-01T00:00:00Z",
      actor: { id: "maintainer:cch-hq-core", role: "maintainer" },
      reason: "Bump revision to r2",
      sources: ["https://acme.ai/a1"],
      before: modelV1,
      after: modelV2,
    });
    writeFileSync(
      path.join(dir, "models/acme/alpha-1/model.jsonc"),
      `${JSON.stringify(modelV2, null, 2)}\n`,
    );
    writeFileSync(
      path.join(dir, "history/models/acme/alpha-1/2026-02-01-002.jsonc"),
      `${JSON.stringify(histEntry2, null, 2)}\n`,
    );
    const impact = runCli(["impact", "--base", "HEAD", "--root", dir, "--json"]);
    expect(impact.exitCode).toBe(0);
    const impactJson = JSON.parse(impact.stdout);
    expect(impactJson.changedIds).toContain("model:acme/alpha-1");
    expect(impactJson.affectedOffersAndBindings).toContain(
      "service:acme/api/global#bindings/alpha-one",
    );

    const checkChanged = runCli(["check", "--changed", "--base", "HEAD", "--root", dir, "--json"]);
    // beta-1 scaffold has example refs, so check only alpha-1 cleanly by removing beta-1 first
    rmSync(path.join(dir, "models/acme/beta-1"), { recursive: true, force: true });
    const checkChangedClean = runCli([
      "check",
      "--changed",
      "--base",
      "HEAD",
      "--root",
      dir,
      "--json",
    ]);
    expect(checkChangedClean.exitCode).toBe(0);
    expect(checkChanged.exitCode).toBe(1);

    // 7. check --known-at forwards bitemporal knowledge cutoff cleanly
    const checkKnownAt = runCli([
      "check",
      "--as-of",
      "2026-06-01T00:00:00Z",
      "--known-at",
      "2026-02-01T00:00:00Z",
      "--root",
      dir,
      "--json",
    ]);
    expect(checkKnownAt.exitCode).toBe(0);
    expect(JSON.parse(checkKnownAt.stdout).passed).toBe(true);
  });

  test("all 16 `registry new` entity scaffolds parse cleanly via parseEntityJsonc", () => {
    const dir = createTempRegistry({});
    const scaffolds: Array<[string, string, keyof typeof ENTITY_SCHEMAS]> = [
      ["org", "org:demo/lab", "org"],
      ["family", "family:demo/alpha", "family"],
      ["model", "model:demo/alpha-1", "model"],
      ["snapshot", "demo/alpha-1/2026-01", "snapshot"],
      ["provider", "provider:demo/cloud", "provider"],
      ["service", "service:demo/cloud/api", "service"],
      ["binding", "demo/cloud/api/alpha-1", "binding"],
      ["tariff", "demo/cloud/api/alpha-1", "tariff"],
      ["resource", "resource:demo/search", "resource"],
      ["calendar", "calendar:demo/holidays-2026", "calendar"],
      ["benchmark", "benchmark:demo/eval", "benchmark"],
      ["result", "result:demo/eval-alpha-1", "result"],
      ["source", "source:demo/docs", "source"],
      ["event", "event:demo/alpha-1-launch", "event"],
      ["vocab", "vocab:demo/tasks", "vocab"],
      ["coverage", "coverage:demo/lab", "coverage"],
    ];

    expect(scaffolds.length).toBe(16);
    for (const [kind, id, schemaName] of scaffolds) {
      const res = runCli(["new", kind, id, "--root", dir, "--json"]);
      expect(res.exitCode).toBe(0);
      const parsedOut = JSON.parse(res.stdout) as { created: string };
      expect(existsSync(path.join(dir, parsedOut.created))).toBe(true);
      const raw = readFileSync(path.join(dir, parsedOut.created), "utf8");
      expect(() => parseEntityJsonc(schemaName, raw, { file: parsedOut.created })).not.toThrow();
    }
  });
});

describe("12. Wave 3 audit regression fixes (pricing, authority, descriptions, coverage)", () => {
  test("T16: snake_case & camelCase cache meters compute volume basis and total without double counting", () => {
    const tariff: Tariff = {
      offer: "anthropic:haiku-5-5-snake",
      unit: "per_1m_tokens",
      coverage: "complete",
      quotes: {
        USD: {
          source: "https://docs.anthropic.com/pricing",
          charges: {
            input: "0.25",
            output: "1.25",
            cache_read: "0.025",
            cache_write_5m: "0.3125",
            cache_write_1h: "0.5",
          },
          rules: {
            ctx: {
              kind: "volume",
              mode: "whole_request",
              basis: "input_tokens",
              includesCacheRead: true,
              includesCacheWrite: true,
              affects: ["input", "output", "cache_read", "cache_write_5m", "cache_write_1h"],
              bands: {
                standard: {
                  lte: 100000,
                  charges: {
                    input: "0.25",
                    output: "1.25",
                    cache_read: "0.025",
                    cache_write_5m: "0.3125",
                    cache_write_1h: "0.5",
                  },
                },
                extended: {
                  gt: 100000,
                  charges: {
                    input: "0.5",
                    output: "2.5",
                    cache_read: "0.05",
                    cache_write_5m: "0.625",
                    cache_write_1h: "1",
                  },
                },
              },
            },
          },
        },
      },
    };

    // 60k input + 50k meters.cache_read = 110k -> extended band, total = 0.03 + 0.0025 + 0.0025 = 0.035
    const r1 = evaluateTariff(tariff, {
      currency: "USD",
      usage: { input: 60_000, output: 1_000, meters: { cache_read: 50_000 } },
    });
    expect(r1.status).toBe("priced");
    expect(r1.matchedBand).toBe("extended");
    expect(r1.total).toBe("0.035");

    // Cache write 5m + 1h included in threshold (50k + 30k + 30k = 110k -> extended)
    const r2 = evaluateTariff(tariff, {
      currency: "USD",
      usage: {
        input: 50_000,
        output: 0,
        meters: { cache_write_5m: 30_000, cache_write_1h: 30_000 },
      },
    });
    expect(r2.status).toBe("priced");
    expect(r2.matchedBand).toBe("extended");
    // 50k*0.5/1M + 30k*0.625/1M + 30k*1/1M = 0.025 + 0.01875 + 0.03 = 0.07375
    expect(r2.total).toBe("0.07375");

    // Both camelCase cacheRead and meters.cache_read must NOT double-count
    const r3 = evaluateTariff(tariff, {
      currency: "USD",
      usage: { input: 50_000, output: 0, cacheRead: 40_000, meters: { cache_read: 40_000 } },
    });
    expect(r3.status).toBe("priced");
    expect(r3.matchedBand).toBe("standard");
    // 50k*0.25/1M + 40k*0.025/1M = 0.0125 + 0.001 = 0.0135
    expect(r3.total).toBe("0.0135");
  });

  test("P1 #1: makeupWorkdaysAsWorkdays:true respects restricted weekday sets (Mon–Thu vs Mon–Fri)", () => {
    const cnCal: Calendar = {
      id: "calendar:cn/statutory-2026",
      name: { "zh-CN": "2026中国法定节假日", en: "2026 CN Holidays" },
      timezone: "Asia/Shanghai",
      coveredFrom: "2026-01-01",
      coveredThrough: "2026-12-31",
      statutoryHolidays: [{ date: "2026-02-15", name: "Spring Festival" }],
      makeupWorkdays: [{ date: "2026-02-14", name: "Spring Festival Makeup" }], // Saturday makeup workday
      sources: ["https://www.gov.cn/zhengce/2026-holidays"],
    };

    // Standard Mon–Fri [1,2,3,4,5]: Saturday makeup workday IS treated as a workday
    const standardMonFri = evaluateSchedule(
      {
        kind: "schedule",
        timezone: "Asia/Shanghai",
        calendar: "calendar:cn/statutory-2026",
        weekdays: [1, 2, 3, 4, 5],
        exclude: ["statutoryHoliday"],
        makeupWorkdaysAsWorkdays: true,
        windows: [{ start: "09:00", end: "18:00", rate: "peak" }],
        defaultRate: "offPeak",
        timeBasis: "request_start",
      },
      cnCal,
      "2026-02-14T10:00:00+08:00",
    );
    expect(standardMonFri.status).toBe("matched");
    expect(standardMonFri.rate).toBe("peak");

    // Restricted Mon–Thu [1,2,3,4]: Saturday makeup workday MUST NOT bypass restricted weekday list
    const restrictedMonThu = evaluateSchedule(
      {
        kind: "schedule",
        timezone: "Asia/Shanghai",
        calendar: "calendar:cn/statutory-2026",
        weekdays: [1, 2, 3, 4],
        exclude: ["statutoryHoliday"],
        makeupWorkdaysAsWorkdays: true,
        windows: [{ start: "09:00", end: "18:00", rate: "peak" }],
        defaultRate: "offPeak",
        timeBasis: "request_start",
      },
      cnCal,
      "2026-02-14T10:00:00+08:00",
    );
    expect(restrictedMonThu.status).toBe("matched");
    expect(restrictedMonThu.rate).toBe("offPeak");
  });

  test("P1 #2 & P2 #8: validatePricing checks both quote.combinations & tariff.combinations; graduated gt:0 rejects qty=0", () => {
    const dir = createTempRegistry({
      ...makeBaseFixtures(),
      "providers/acme/api/services/global/tariffs/combo-check.jsonc": {
        offer: "acme:combo-check",
        service: "service:acme/api/global",
        unit: "per_1m_tokens",
        coverage: "complete",
        quotes: {
          USD: {
            source: "https://acme.ai/pricing",
            charges: { input: "1", output: "2" },
            rules: {
              r1: {
                kind: "service_tier",
                tier: "priority",
                effect: "multiplier",
                multiplier: "2",
                affects: ["input"],
              },
              r2: {
                kind: "promotion",
                name: "promo",
                effect: "multiplier",
                multiplier: "0.5",
                affects: ["input"],
              },
            },
            combinations: [{ kind: "exclusive", members: ["r1", "r2"] }],
          },
        },
        combinations: [
          { kind: "stack", order: ["r1", "r2"], basis: "previous_result", charges: ["input"] },
          { kind: "exclusive", members: ["r1", "nonexistent_rule"] },
        ],
      },
    });
    const catalog = loadRegistry(dir);
    const diags = validatePricing(catalog);
    expect(diags.some((d) => d.ruleId === "PRICE_COMBINATION_UNKNOWN_RULE")).toBe(true);
    expect(diags.some((d) => d.ruleId === "PRICE_COMBINATION_CONTRADICTION")).toBe(true);

    // Graduated mode with gt:0 must return undecided on qty === 0
    const gradTariff: Tariff = {
      offer: "acme:grad-gt0",
      unit: "per_1m_tokens",
      coverage: "complete",
      quotes: {
        USD: {
          source: "https://acme.ai/pricing",
          rules: {
            grad: {
              kind: "volume",
              mode: "graduated",
              basis: "input_tokens",
              affects: ["input"],
              bands: {
                b1: { gt: 0, lte: 1000, charges: { input: "1" } },
                b2: { gt: 1000, charges: { input: "0.5" } },
              },
            },
          },
        },
      },
    };
    const zeroRes = evaluateTariff(gradTariff, { currency: "USD", usage: { input: 0 } });
    expect(zeroRes.status).toBe("undecided");
  });

  test("T20 & T25: benchmark result independence/kind validation & community derivative impersonation isolation", () => {
    const dir = createTempRegistry({
      ...makeBaseFixtures(),
      "org/community/quant/org.jsonc": {
        name: "Community Quant",
        roles: ["community_author"],
        homepage: "https://huggingface.co/community",
        description: GOOD_DESC,
      },
      "org/arena/lmsys/org.jsonc": {
        name: "Arena Org",
        roles: ["benchmark_org"],
        homepage: "https://arena.example.org",
        description: GOOD_DESC,
      },
      "models/acme/base-1/model.jsonc": {
        name: "Acme Base 1",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        stage: "ga",
        release: { date: "2026-01-01", source: "https://acme.ai/base1" },
        description: GOOD_DESC,
      },
      // Impersonation: derivedFrom.author is community, but publisher & family belong to org:acme/acme
      "models/community/impostor/model.jsonc": {
        name: "Acme Impostor GGUF",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        stage: "ga",
        release: { date: "2026-02-01", source: "https://huggingface.co/community/impostor" },
        derivedFrom: [
          {
            baseModel: "model:acme/base-1",
            method: "quantized",
            author: "org:community/quant",
            modelCard: "https://huggingface.co/community/impostor",
            license: "Apache-2.0",
            quantization: "Q4_K_M",
          },
        ],
        description: GOOD_DESC,
      },
      "benchmarks/arena/elo/benchmark.jsonc": {
        id: "benchmark:arena/elo",
        name: "Arena Elo",
        kind: "arena",
        version: "2026",
        task: "chat",
        metric: "elo",
        unit: "points",
        direction: "higher_is_better",
        maintainer: "org:arena/lmsys",
        sources: ["https://arena.example.org"],
        description: GOOD_DESC,
      },
      "benchmarks/static/math/benchmark.jsonc": {
        id: "benchmark:static/math",
        name: "Static Math",
        kind: "static_dataset",
        version: "1.0",
        task: "math",
        metric: "accuracy",
        unit: "percent",
        direction: "higher_is_better",
        maintainer: "org:arena/lmsys",
        sources: ["https://arena.example.org/math"],
        description: GOOD_DESC,
      },
      // Violation 1: benchmark_score on arena + third_party_independent with publisher as reporter/executor
      "benchmarks/arena/elo/results/bad-conflated.jsonc": {
        benchmark: "benchmark:arena/elo",
        target: { model: "model:acme/base-1" },
        resultKind: "benchmark_score",
        reporter: "org:acme/acme",
        reporterRelation: "third_party_independent",
        executor: "org:acme/acme",
        method: "vendor_eval",
        observedAt: "2026-02-01",
        config: { temperature: "0" },
        score: { value: "95.2", unit: "percent" },
        source: "https://acme.ai/blog",
      },
      // Violation 2: human_preference_rating on static_dataset + benchmark_maintainer mismatch
      "benchmarks/static/math/results/bad-maintainer.jsonc": {
        benchmark: "benchmark:static/math",
        target: { model: "model:acme/base-1" },
        resultKind: "human_preference_rating",
        reporter: "org:community/quant",
        reporterRelation: "benchmark_maintainer",
        executor: "org:community/quant",
        method: "arena_voting",
        observedAt: "2026-02-01",
        config: { temperature: "0" },
        score: { value: "1300", unit: "elo" },
        source: "https://example.org/math",
      },
      // Violation 3: self_reported by unauthorized org
      "benchmarks/static/math/results/bad-self.jsonc": {
        benchmark: "benchmark:static/math",
        target: { model: "model:acme/base-1" },
        resultKind: "benchmark_score",
        reporter: "org:community/quant",
        reporterRelation: "self_reported",
        executor: "org:community/quant",
        method: "vendor_eval",
        observedAt: "2026-02-01",
        config: { temperature: "0" },
        score: { value: "80", unit: "percent" },
        source: "https://example.org/self",
      },
    });

    const catalog = loadRegistry(dir);
    expect(catalog.diagnostics.filter((d) => d.ruleId.startsWith("SCHEMA_"))).toEqual([]);
    const authDiags = validateAuthority(catalog);
    expect(authDiags.some((d) => d.ruleId === "AUTH_DERIVATIVE_LAB_IMPERSONATION")).toBe(true);

    const benchDiags = validateBenchmarkResults(catalog);
    expect(benchDiags.some((d) => d.ruleId === "RESULT_INDEPENDENCE_VIOLATION")).toBe(true);
    expect(benchDiags.some((d) => d.ruleId === "RESULT_KIND_BENCHMARK_MISMATCH")).toBe(true);
    expect(benchDiags.some((d) => d.ruleId === "RESULT_MAINTAINER_MISMATCH")).toBe(true);
    expect(benchDiags.some((d) => d.ruleId === "RESULT_SELF_REPORTED_UNAUTHORIZED")).toBe(true);
  });

  test("P0 #2, P1 #6 & P1 #5: widened DESC_BANNED_PRICE, non-model descriptionBasis drift, and honest linkOnly icon coverage", () => {
    const dir = createTempRegistry({
      ...makeBaseFixtures(),
      "org/acme/sub-lab/org.jsonc": {
        name: "Acme Sub-Lab",
        roles: ["lab"],
        parentOrg: "org:acme/acme",
        homepage: "https://sub.acme.ai",
        description: {
          "zh-CN": "Acme 子实验室，专注 220B 参数与 4K 3D 多模态基础研究。",
          en: "Acme sub-lab focused on 220B parameter and 4K 3D multimodal research with 128K context.",
        },
      },
      "org/acme/acme/icons/color.jsonc": {
        variant: "color",
        source: "https://acme.ai/brand",
        rightsUrl: "https://acme.ai/brand",
        redistribution: "linkOnly",
        modification: "prohibited",
        origin: "official",
        themes: ["light", "dark"],
      },
      "providers/acme/api/provider.jsonc": {
        name: "Acme API",
        operator: "org:acme/acme",
        homepage: "https://api.acme.ai",
        iconFallbackOrg: "org:acme/acme",
        description: GOOD_DESC,
      },
      "resources/acme/search/resource.jsonc": {
        name: "Search Tool",
        category: "search_grounding",
        owner: "org:acme/acme",
        meter: "search_calls",
        sources: ["https://api.acme.ai/search"],
        description: {
          "zh-CN": "支持实时联网检索，标准版按 0.03 元/次计费，128K 上下文兼容。",
          en: "Provides live web search billed at CNY (0.03) per call with 1M Token context support.",
        },
      },
      "coverage/acme/sub-lab.jsonc": {
        lab: "org:acme/sub-lab",
        group: "intl_frontier",
        baselineDate: "2026-12-29",
        scope: { includeRetired: false, includeOpenWeightsOnly: true, includePreview: true },
        officialCatalogs: [
          { url: "https://acme.ai/models", kind: "models_docs", checkedAt: "2026-12-29" },
        ],
        models: [],
        pricingUnits: [],
      },
    });

    const catalog = loadRegistry(dir);
    expect(catalog.diagnostics.filter((d) => d.ruleId.startsWith("SCHEMA_"))).toEqual([]);

    // Attach in-memory descriptionBasis on org & resource to verify validateDescriptions wires descriptionBasis for non-model entities
    const resRec = catalog.resources.get("resource:acme/search")!;
    (resRec.data as Record<string, unknown>).descriptionBasis = {
      "zh-CN": {
        factPaths: ["/name", "/category"],
        factFingerprint: "sha256:0000000000000000000000000000000000000000000000000000000000000000",
      },
      en: {
        factPaths: ["/name", "/category"],
        factFingerprint: "sha256:0000000000000000000000000000000000000000000000000000000000000000",
      },
    };

    const descDiags = validateDescriptions(catalog);
    // Catches both Chinese 0.03 元/次 and English CNY (0.03) on resource, plus stale descriptionBasis
    const resErrors = descDiags.filter((d) => d.file === "resources/acme/search/resource.jsonc");
    expect(resErrors.filter((d) => d.ruleId === "DESC_BANNED_PRICE").length).toBe(2);
    expect(resErrors.filter((d) => d.ruleId === "DESC_BASIS_DRIFT").length).toBe(2);
    // Innocent technical tokens (220B, 4K, 3D, 128K) on sub-lab org must have ZERO DESC_BANNED_PRICE errors
    const orgPriceErrors = descDiags.filter(
      (d) => d.file === "org/acme/sub-lab/org.jsonc" && d.ruleId === "DESC_BANNED_PRICE",
    );
    expect(orgPriceErrors).toEqual([]);

    // Coverage: sub-lab matches parentOrg provider `provider:acme/api` whose iconFallbackOrg has ONLY linkOnly icon -> restricted (0%, NOT fallback/covered)
    const cov = computeCoverageReport(catalog);
    const subLab = cov.labs.find((l) => l.lab === "org:acme/sub-lab")!;
    expect(subLab.icons.coverage.numerator).toBe(0);
    expect(subLab.icons.coverage.denominator).toBe(2); // org:acme/sub-lab + provider:acme/api
    expect(subLab.icons.coverage.percentage).toBe("0%");
    expect(subLab.icons.restricted).toBe(1);
    expect(subLab.icons.fallback).toBe(0);
  });
});

describe("watchSources validation, coverage helper & registry stats CLI", () => {
  test("passes valid org & provider watchSources and catches WATCH_SOURCE_DUPLICATE_URL and REF_MISSING_PROVIDER", () => {
    const validFiles = makeBaseFixtures();
    (validFiles["org/acme/acme/org.jsonc"] as Record<string, unknown>).watchSources = [
      {
        url: "https://acme.ai/news/",
        kind: "news_blog",
        format: "html",
        scope: ["new_models", "changelog"],
        authRequired: false,
        official: true,
        label: "Acme Newsroom",
      },
      {
        url: "https://acme.ai/news?page=2",
        kind: "news_blog",
        format: "html",
        scope: ["new_models"],
      },
      {
        url: "https://api.acme.ai/v1/models",
        kind: "models_api",
        format: "json",
        scope: ["new_models", "model_specs"],
        authRequired: true,
        official: true,
        provider: "provider:acme/api",
      },
    ];
    (validFiles["providers/acme/api/provider.jsonc"] as Record<string, unknown>).watchSources = [
      {
        url: "https://api.acme.ai/v1/models",
        kind: "models_api",
        format: "json",
        scope: ["new_models", "pricing"],
        authRequired: false,
        official: true,
        provider: "provider:acme/api",
      },
    ];

    const validDir = createTempRegistry(validFiles);
    const validCatalog = loadRegistry(validDir);
    expect(validateWatchSources(validCatalog)).toEqual([]);

    // Now inject normalized duplicate URLs + missing provider refs on both org and provider
    const badFiles = makeBaseFixtures();
    (badFiles["org/acme/acme/org.jsonc"] as Record<string, unknown>).watchSources = [
      {
        url: "https://acme.ai/news",
        kind: "news_blog",
      },
      {
        url: "https://ACME.AI:443/news/",
        kind: "changelog",
        provider: "provider:acme/does-not-exist",
      },
    ];
    (badFiles["providers/acme/api/provider.jsonc"] as Record<string, unknown>).watchSources = [
      {
        url: "https://api.acme.ai/v1/models/",
        kind: "models_api",
      },
      {
        url: "https://api.acme.ai/v1/models",
        kind: "cloud_catalog",
        provider: "provider:ghost/api",
      },
    ];

    const badDir = createTempRegistry(badFiles);
    const badCatalog = loadRegistry(badDir);
    const diags = validateWatchSources(badCatalog);

    const orgDup = diags.filter(
      (d) => d.file === "org/acme/acme/org.jsonc" && d.ruleId === "WATCH_SOURCE_DUPLICATE_URL",
    );
    const orgMissingProv = diags.filter(
      (d) => d.file === "org/acme/acme/org.jsonc" && d.ruleId === "REF_MISSING_PROVIDER",
    );
    const provDup = diags.filter(
      (d) =>
        d.file === "providers/acme/api/provider.jsonc" && d.ruleId === "WATCH_SOURCE_DUPLICATE_URL",
    );
    const provMissingProv = diags.filter(
      (d) => d.file === "providers/acme/api/provider.jsonc" && d.ruleId === "REF_MISSING_PROVIDER",
    );

    expect(orgDup.length).toBe(1);
    expect(orgDup[0]?.severity).toBe("error");
    expect(orgDup[0]?.pointer).toBe("/watchSources/1/url");

    expect(orgMissingProv.length).toBe(1);
    expect(orgMissingProv[0]?.severity).toBe("error");
    expect(orgMissingProv[0]?.pointer).toBe("/watchSources/1/provider");

    expect(provDup.length).toBe(1);
    expect(provDup[0]?.severity).toBe("error");
    expect(provDup[0]?.pointer).toBe("/watchSources/1/url");

    expect(provMissingProv.length).toBe(1);
    expect(provMissingProv[0]?.severity).toBe("error");
    expect(provMissingProv[0]?.pointer).toBe("/watchSources/1/provider");

    // Ensure validateCatalog surfaces these diagnostics too
    const fullReport = validateCatalog(badCatalog);
    expect(fullReport.diagnostics.some((d) => d.ruleId === "WATCH_SOURCE_DUPLICATE_URL")).toBe(
      true,
    );
    expect(fullReport.diagnostics.some((d) => d.ruleId === "REF_MISSING_PROVIDER")).toBe(true);
  });

  test("findVendorsMissingWatchSources accurately distinguishes vendor orgs, non-vendor orgs, and providers, and wires into `registry stats`", () => {
    const dir = createTempRegistry({
      // Vendor org #1 (lab role + has watchSources)
      "org/alpha/alpha/org.jsonc": {
        name: "Alpha AI",
        roles: ["lab", "provider"],
        description: GOOD_DESC,
        homepage: "https://alpha.example/",
        watchSources: [
          { url: "https://alpha.example/news", kind: "news_blog" },
          { url: "https://alpha.example/pricing", kind: "pricing_page" },
        ],
      },
      // Vendor org #2 (lab role, MISSING watchSources)
      "org/beta/beta/org.jsonc": {
        name: "Beta Labs",
        roles: ["lab"],
        description: GOOD_DESC,
        homepage: "https://beta.example/",
      },
      // Vendor org #3 (company role only, NO lab role, but publishes a family -> IS a vendor org, MISSING watchSources)
      "org/gamma/gamma/org.jsonc": {
        name: "Gamma Corp",
        roles: ["company"],
        description: GOOD_DESC,
        homepage: "https://gamma.example/",
      },
      "families/gamma/gamma-1/family.jsonc": {
        name: "Gamma 1",
        publisher: "org:gamma/gamma",
        description: GOOD_DESC,
      },
      // Non-vendor org (benchmark_org, publishes no models/families -> NOT required)
      "org/arena/arena/org.jsonc": {
        name: "Arena Eval",
        roles: ["benchmark_org"],
        description: GOOD_DESC,
        homepage: "https://arena.example/",
      },
      // Provider #1 (has watchSources)
      "providers/alpha/api/provider.jsonc": {
        name: "Alpha API",
        operator: "org:alpha/alpha",
        description: GOOD_DESC,
        homepage: "https://api.alpha.example/",
        watchSources: [{ url: "https://api.alpha.example/v1/models", kind: "models_api" }],
      },
      // Provider #2 (MISSING watchSources)
      "providers/beta/api/provider.jsonc": {
        name: "Beta API",
        operator: "org:beta/beta",
        description: GOOD_DESC,
        homepage: "https://api.beta.example/",
      },
    });

    const catalog = loadRegistry(dir);
    expect(catalog.diagnostics).toEqual([]);

    const report = findVendorsMissingWatchSources(catalog);
    expect(report.totalVendorOrgs).toBe(3);
    expect(report.coveredVendorOrgs).toBe(1);
    expect(report.missingVendorOrgs.map((x) => x.id)).toEqual(["org:beta/beta", "org:gamma/gamma"]);
    expect(report.totalProviders).toBe(2);
    expect(report.coveredProviders).toBe(1);
    expect(report.missingProviders.map((x) => x.id)).toEqual(["provider:beta/api"]);
    expect(report.totalWatchSourceUrls).toBe(3);

    // CLI `registry stats` text & json output
    const statsText = runCli(["stats", "--root", dir]);
    expect(statsText.exitCode).toBe(0);
    expect(statsText.stdout).toContain(
      "watchSources: 1/3 vendor orgs, 1/2 providers, 3 total URLs",
    );

    const statsJson = runCli(["stats", "--root", dir, "--json"]);
    expect(statsJson.exitCode).toBe(0);
    const parsed = JSON.parse(statsJson.stdout) as {
      watchSources: {
        coveredVendorOrgs: number;
        totalVendorOrgs: number;
        coveredProviders: number;
        totalProviders: number;
        totalUrls: number;
        missingVendorOrgs: string[];
        missingProviders: string[];
      };
    };
    expect(parsed.watchSources).toEqual({
      coveredVendorOrgs: 1,
      totalVendorOrgs: 3,
      coveredProviders: 1,
      totalProviders: 2,
      totalUrls: 3,
      missingVendorOrgs: ["org:beta/beta", "org:gamma/gamma"],
      missingProviders: ["provider:beta/api"],
    });
  });
});
