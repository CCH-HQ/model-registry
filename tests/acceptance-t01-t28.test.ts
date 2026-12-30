import { afterEach, describe, expect, setDefaultTimeout, test } from "bun:test";

setDefaultTimeout(120_000);

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  auditAliasScale,
  auditBaselineIntegrity,
  auditCapacityBounds,
  auditDecimalPrecision,
  auditVocabCompatibility,
  detectVariantKeyCollisions,
} from "../compat/cchp/checks.ts";
import { runCompatVerification } from "../compat/cchp/verify.ts";
import {
  applySetPatch,
  collectFamilyModels,
  compareReleaseTimestamps,
  computeCoverageReport,
  computeFactFingerprint,
  detectPriceConflicts,
  evaluateBindingAt,
  evaluateLifecycle,
  evaluateTariff,
  evaluateTrustPolicy,
  formatCoverageFraction,
  getReleaseEvidencePriority,
  loadRegistry,
  matchesChannel,
  type RegistryCatalog,
  replayHistory,
  resolveBenchmarkResultTarget,
  resolveFamilyPointers,
  resolveInheritance,
  resolveLongestPointerEvidence,
  resolveReleaseEvidence,
  validateCatalog,
  validateDescriptions,
  validateEntityDescription,
  validateHistory,
  validatePointerAuthority,
  validateRegistry,
  validateVolumeBands,
} from "../rules/index.ts";
import {
  type History,
  type Model,
  modelSchema,
  parseJsonc,
  type Tariff,
  tariffSchema,
} from "../schemas/index.ts";
import { runFieldsGen, validateFieldDocsCoverage } from "../tools/fields-gen.ts";
import { inspectAndSanitizeSvg } from "../tools/icons/sanitize.ts";
import { checkIcons } from "../tools/icons/synthesize.ts";
import { runCli } from "../tools/registry.ts";
import { runSchemaGen } from "../tools/schema-gen.ts";

const REPO_ROOT = path.resolve(import.meta.dir, "..");
const ICONS_FIXTURES_ROOT = path.join(REPO_ROOT, "fixtures", "icons");
const ICONS_INVALID_ROOT = path.join(ICONS_FIXTURES_ROOT, "invalid");

let cachedLiveCatalog: RegistryCatalog | undefined;
function getLiveCatalog(): RegistryCatalog {
  if (!cachedLiveCatalog) {
    cachedLiveCatalog = loadRegistry(REPO_ROOT, { includeCoverage: true });
  }
  return cachedLiveCatalog;
}

const tempDirs: string[] = [];

function createTempRegistry(files: Record<string, unknown>): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "model-registry-t01-t28-"));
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
      verifiedDomains: ["acme.ai", "docs.acme.ai", "api.acme.ai"],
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
      roles: ["aggregator", "reseller"],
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
    "sources/acme/launch.jsonc": {
      id: "source:acme/launch",
      title: "Acme Official Press Release",
      url: "https://acme.ai/news/launch",
      kind: "press_release",
      publisher: "org:acme/acme",
      retrievedAt: "2026-01-01",
    },
    "sources/acme/pricing.jsonc": {
      id: "source:acme/pricing",
      title: "Acme Official Pricing",
      url: "https://docs.acme.ai/pricing",
      kind: "pricing_page",
      publisher: "org:acme/acme",
      retrievedAt: "2026-01-01",
    },
    "sources/reseller/leak.jsonc": {
      id: "source:reseller/leak",
      title: "Reseller Hub Unverified Listing",
      url: "https://reseller-hub.example/acme-model",
      kind: "third_party",
      publisher: "org:reseller/hub",
      retrievedAt: "2026-01-02",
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
        authorization: "notApplicable",
      },
      protocols: ["openai-chat-completions"],
      accessRegion: "global",
      processingScope: "global",
      markets: ["global"],
    },
  };
}

describe("Model Registry Formal Acceptance Suite (T01–T28)", () => {
  test("T01: Zero-code extensibility — new lab, family, model, and custom vocab/tasks pass without schema or rule changes", () => {
    const dir = createTempRegistry({
      "org/novalab/novalab/org.jsonc": {
        name: "Nova Research Lab",
        localizedNames: { "zh-CN": "新星研究实验室" },
        roles: ["lab"],
        description: GOOD_DESC,
        homepage: "https://novalab.example",
        verifiedDomains: ["novalab.example"],
      },
      "org/novalab/novalab/icons/color.jsonc": {
        variant: "color",
        source: "https://novalab.example/brand",
        rightsUrl: "https://novalab.example/brand",
        redistribution: "linkOnly",
        modification: "prohibited",
        origin: "official",
        themes: ["light", "dark"],
      },
      "sources/novalab/launch.jsonc": {
        id: "source:novalab/launch",
        title: "Nova Aurora 1 Launch",
        url: "https://novalab.example/press/aurora-1",
        kind: "press_release",
        publisher: "org:novalab/novalab",
        retrievedAt: "2026-06-01",
      },
      "families/novalab/aurora/family.jsonc": {
        name: "Aurora",
        publisher: "org:novalab/novalab",
        description: GOOD_DESC,
      },
      "vocab/tasks/novalab/quantum-synthesis.jsonc": {
        domain: "tasks",
        key: "quantum-synthesis",
        code: "quantum_synthesis",
        name: { "zh-CN": "量子回路综合", en: "Quantum Circuit Synthesis" },
        definition: {
          "zh-CN": "面向量子计算任务的门序列优化与电路综合建模能力。",
          en: "Gate sequence optimization and circuit synthesis modeling for quantum computing tasks.",
        },
        examples: ["Synthesizing Clifford+T gate decompositions from unitary specifications"],
        applicableDomains: ["model"],
      },
      "models/novalab/aurora-1/model.jsonc": {
        name: "Aurora 1",
        family: "family:novalab/aurora",
        publisher: "org:novalab/novalab",
        tasks: ["quantum-synthesis"],
        stage: "ga",
        release: {
          date: "2026-06-01",
          source: "source:novalab/launch",
          sourceKind: "press_release",
        },
        description: GOOD_DESC,
      },
    });

    const report = validateRegistry(dir);
    expect(report.passed).toBe(true);
    expect(report.errorCount).toBe(0);
    expect(report.catalog.orgs.has("org:novalab/novalab")).toBe(true);
    expect(report.catalog.families.has("family:novalab/aurora")).toBe(true);
    expect(report.catalog.models.has("model:novalab/aurora-1")).toBe(true);
    expect(report.catalog.vocabs.has("vocab:tasks/novalab/quantum-synthesis")).toBe(true);
  });

  test("T02: JSONC strictness & Schema/Docs sync — comments allowed; trailing commas, duplicate keys, unknown fields, raw floats rejected; schema:check & fields:check pass", async () => {
    // 1. Comments accepted
    const parsedWithComments = parseJsonc(`{
      // line comment
      "name": "ok",
      /* block comment */
      "count": 42
    }`) as Record<string, unknown>;
    expect(parsedWithComments).toEqual({ name: "ok", count: 42 });

    // 2. Trailing commas rejected
    expect(() => parseJsonc('{\n  "a": 1,\n}')).toThrow();

    // 3. Duplicate keys rejected (including escaped equivalents)
    expect(() => parseJsonc('{"a": 1, "a": 2}')).toThrow();
    expect(() => parseJsonc('{"a": 1, "\\u0061": 2}')).toThrow();

    // 4. Raw floats rejected by strict JSONC parser & monetary schemas
    expect(() => parseJsonc('{"price": 1.25}')).toThrow();
    const rawFloatTariff = tariffSchema.safeParse({
      offer: "float-test",
      target: "model:acme/m1",
      observedOn: "2026-01-01",
      quotes: {
        USD: {
          source: "source:acme/pricing",
          pricingStatus: "public",
          charges: { input: 1.25 },
        },
      },
    });
    expect(rawFloatTariff.success).toBe(false);

    // 5. Unknown fields rejected by strict Zod object schemas
    const unknownFieldModel = modelSchema.safeParse({
      name: "Test",
      family: "family:acme/alpha",
      release: { date: "2026-01-01", source: "source:acme/launch" },
      description: GOOD_DESC,
      rogueExtraField: true,
    });
    expect(unknownFieldModel.success).toBe(false);

    // 6. editor/*.schema.json and docs/fields/*.md match schemas/
    const schemaCheck = await runSchemaGen({ check: true });
    expect(schemaCheck.ok).toBe(true);
    expect(schemaCheck.drifted).toEqual([]);
    expect(schemaCheck.extra).toEqual([]);

    const fieldDocErrors = validateFieldDocsCoverage();
    expect(fieldDocErrors).toEqual([]);

    const fieldsCheck = await runFieldsGen({ check: true });
    expect(fieldsCheck.ok).toBe(true);
    expect(fieldsCheck.drifted).toEqual([]);
    expect(fieldsCheck.extra).toEqual([]);
  });

  test("T03: Reference integrity & inline-vs-sidecar conflict rejection", () => {
    const dir = createTempRegistry({
      ...makeBaseFixtures(),
      // Dangling family & source refs
      "models/acme/dangling/model.jsonc": {
        name: "Dangling Model",
        family: "family:acme/does-not-exist",
        publisher: "org:acme/acme",
        release: { date: "2026-02-01", source: "source:acme/missing-source" },
        description: GOOD_DESC,
      },
      // Inline snapshot colliding with sidecar snapshots/r1.jsonc
      "models/acme/snap-clash/model.jsonc": {
        name: "Snap Clash",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        release: { date: "2026-02-01", source: "source:acme/launch" },
        snapshots: {
          r1: {
            releasedAt: "2026-02-01",
            source: "source:acme/launch",
          },
        },
        description: GOOD_DESC,
      },
      "models/acme/snap-clash/snapshots/r1.jsonc": {
        key: "r1",
        releasedAt: "2026-02-01",
        source: "source:acme/launch",
      },
      // Inline service binding colliding with sidecar bindings/acme-alias.jsonc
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
          authorization: "notApplicable",
        },
        protocols: ["openai-chat-completions"],
        accessRegion: "global",
        processingScope: "global",
        markets: ["global"],
        bindings: {
          "acme-alias": {
            callId: "acme-alias",
            aliasKind: "rolling",
            target: "model:acme/snap-clash",
            targetState: "verified",
            status: "active",
            sources: ["source:acme/launch"],
          },
        },
      },
      "providers/acme/api/services/global/bindings/acme-alias.jsonc": {
        callId: "acme-alias",
        aliasKind: "rolling",
        target: "model:acme/snap-clash",
        targetState: "verified",
        status: "active",
        sources: ["source:acme/launch"],
      },
    });

    const report = validateRegistry(dir);
    expect(report.passed).toBe(false);
    expect(report.diagnostics.filter((d) => d.ruleId.startsWith("SCHEMA_"))).toEqual([]);

    const unresolvedRefs = report.diagnostics.filter((d) => d.ruleId === "REF_UNRESOLVED");
    expect(unresolvedRefs.some((d) => d.message.includes("family:acme/does-not-exist"))).toBe(true);
    expect(unresolvedRefs.some((d) => d.message.includes("source:acme/missing-source"))).toBe(true);

    const conflicts = report.diagnostics.filter((d) => d.ruleId === "LOAD_INLINE_SIDECAR_CONFLICT");
    expect(conflicts.some((d) => d.message.includes("Snapshot 'r1'"))).toBe(true);
    expect(conflicts.some((d) => d.message.includes("Binding 'acme-alias'"))).toBe(true);
  });

  test("T04: Arbitrary-depth family DAG & 4 pointers — live multi-level trees and cycle rejection", () => {
    const live = getLiveCatalog();

    // Verify real multi-level family trees in live repo
    expect(live.families.get("family:anthropic/claude-opus")?.data.parent).toBe(
      "family:anthropic/claude",
    );
    expect(live.families.get("family:google/gemini-pro")?.data.parent).toBe("family:google/gemini");
    expect(live.families.get("family:openai/gpt-5")?.data.parent).toBe("family:openai/gpt");

    // Parent subtree collects models from child families
    const claudeModels = collectFamilyModels(live, "family:anthropic/claude");
    expect(
      claudeModels.some(
        (id) => live.models.get(id)?.data.family === "family:anthropic/claude-opus",
      ),
    ).toBe(true);

    // 4 pointers compute cleanly on live multi-level families
    for (const famId of ["family:anthropic/claude", "family:google/gemini", "family:openai/gpt"]) {
      const ptrs = resolveFamilyPointers(live, famId, { asOf: "2026-12-29T00:00:00Z" });
      expect(ptrs.latestAnnounced).toBeDefined();
      expect(ptrs.latestStable).toBeDefined();
      expect(ptrs.latestAvailable).toBeDefined();
      expect(Array.isArray(ptrs.recommended)).toBe(true);
    }

    // Synthetic 4-level deep family chain validates cleanly
    const deepDir = createTempRegistry({
      ...makeBaseFixtures(),
      "families/acme/l1/family.jsonc": {
        name: "Level 1",
        publisher: "org:acme/acme",
        parent: "family:acme/alpha",
        description: GOOD_DESC,
      },
      "families/acme/l2/family.jsonc": {
        name: "Level 2",
        publisher: "org:acme/acme",
        parent: "family:acme/l1",
        description: GOOD_DESC,
      },
      "families/acme/l3/family.jsonc": {
        name: "Level 3",
        publisher: "org:acme/acme",
        parent: "family:acme/l2",
        description: GOOD_DESC,
      },
      "models/acme/deep-leaf/model.jsonc": {
        name: "Deep Leaf Model",
        family: "family:acme/l3",
        publisher: "org:acme/acme",
        stage: "ga",
        release: { date: "2026-05-01", source: "source:acme/launch" },
        description: GOOD_DESC,
      },
    });
    const deepReport = validateRegistry(deepDir);
    expect(deepReport.passed).toBe(true);
    const rootPtrs = resolveFamilyPointers(deepReport.catalog, "family:acme/alpha", {
      asOf: "2026-06-01T00:00:00Z",
    });
    expect(rootPtrs.latestStable.target).toBe("model:acme/deep-leaf");

    // Cycle rejection: A -> B -> A
    const cycleDir = createTempRegistry({
      ...makeBaseFixtures(),
      "families/acme/fam-a/family.jsonc": {
        name: "Family A",
        publisher: "org:acme/acme",
        parent: "family:acme/fam-b",
        description: GOOD_DESC,
      },
      "families/acme/fam-b/family.jsonc": {
        name: "Family B",
        publisher: "org:acme/acme",
        parent: "family:acme/fam-a",
        description: GOOD_DESC,
      },
    });
    const cycleReport = validateRegistry(cycleDir);
    expect(cycleReport.passed).toBe(false);
    expect(cycleReport.diagnostics.some((d) => d.ruleId === "FAM_CYCLE")).toBe(true);
  });

  test("T05: Family pointer semantics — latestAnnounced vs latestStable, active asOf availability, and explicit recommendations", () => {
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
            scope: "production_default",
            source: "source:acme/launch",
            reviewedAt: "2026-08-01",
          },
        ],
      },
      "models/acme/alpha-1/model.jsonc": {
        name: "Alpha 1",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        stage: "ga",
        release: { date: "2026-03-01", source: "source:acme/launch" },
        description: GOOD_DESC,
      },
      "models/acme/alpha-2/model.jsonc": {
        name: "Alpha 2",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        stage: "ga",
        release: { date: "2026-05-01", source: "source:acme/launch" },
        description: GOOD_DESC,
      },
      "models/acme/alpha-3-preview/model.jsonc": {
        name: "Alpha 3 Preview",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        stage: "preview",
        release: { date: "2026-07-01", source: "source:acme/launch" },
        description: GOOD_DESC,
      },
      "providers/acme/api/services/global/bindings/alpha-1.jsonc": {
        callId: "alpha-1",
        aliasKind: "canonical",
        target: "model:acme/alpha-1",
        targetState: "verified",
        status: "active",
        sources: ["source:acme/launch"],
      },
      "providers/acme/api/services/global/bindings/alpha-2.jsonc": {
        callId: "alpha-2",
        aliasKind: "canonical",
        target: "model:acme/alpha-2",
        targetState: "verified",
        status: "active",
        sources: ["source:acme/launch"],
      },
      "providers/acme/api/services/global/bindings/alpha-3-preview.jsonc": {
        callId: "alpha-3-preview",
        aliasKind: "canonical",
        target: "model:acme/alpha-3-preview",
        targetState: "verified",
        status: "active",
        sources: ["source:acme/launch"],
      },
      "models/acme/alpha-2/events/retire-2026-09.jsonc": {
        kind: "retirement_notice",
        subject: "model:acme/alpha-2",
        authority: "vendor_official",
        announcedAt: "2026-07-15",
        checkedAt: "2026-07-15",
        locator: "Deprecations table: alpha-2",
        rawStatusText: "Service retirement scheduled 2026-09-01T00:00:00Z",
        scope: { level: "service", service: "service:acme/api/global" },
        retirement: {
          retirementKind: "hard",
          date: "2026-09-01T00:00:00Z",
        },
        source: "source:acme/launch",
      },
      "models/acme/alpha-3-preview/events/retire-2026-09.jsonc": {
        kind: "retirement_notice",
        subject: "model:acme/alpha-3-preview",
        authority: "vendor_official",
        announcedAt: "2026-07-15",
        checkedAt: "2026-07-15",
        locator: "Deprecations table: alpha-3-preview",
        rawStatusText: "Service retirement scheduled 2026-09-01T00:00:00Z",
        scope: { level: "service", service: "service:acme/api/global" },
        retirement: {
          retirementKind: "hard",
          date: "2026-09-01T00:00:00Z",
        },
        source: "source:acme/launch",
      },
    });

    const catalog = loadRegistry(dir);
    expect(validateCatalog(catalog).errorCount).toBe(0);

    // Before 2026-09-01 retirement: preview is latestAnnounced & latestAvailable, while latestStable excludes preview
    const beforeRetire = resolveFamilyPointers(catalog, "family:acme/alpha", {
      asOf: "2026-08-15T00:00:00Z",
    });
    expect(beforeRetire.latestAnnounced.target).toBe("model:acme/alpha-3-preview");
    expect(beforeRetire.latestStable.target).toBe("model:acme/alpha-2");
    expect(beforeRetire.latestAvailable.target).toBe("model:acme/alpha-3-preview");
    expect(beforeRetire.recommended).toHaveLength(1);
    expect(beforeRetire.recommended[0]!.target).toBe("model:acme/alpha-1");

    // After 2026-09-01 retirement: alpha-2 and alpha-3-preview are retired, so latestAvailable falls back to active alpha-1
    const afterRetire = resolveFamilyPointers(catalog, "family:acme/alpha", {
      asOf: "2026-10-01T00:00:00Z",
    });
    expect(afterRetire.latestAnnounced.target).toBe("model:acme/alpha-3-preview");
    expect(afterRetire.latestStable.target).toBe("model:acme/alpha-2");
    expect(afterRetire.latestAvailable.target).toBe("model:acme/alpha-1");
    expect(afterRetire.recommended[0]!.target).toBe("model:acme/alpha-1");
  });

  test("T06: Release date UTC normalization & same-day date-only tie preservation", () => {
    // 2026-01-01T23:00:00-08:00 == 2026-01-02T07:00:00Z
    // 2026-01-02T06:00:00+08:00 == 2026-01-01T22:00:00Z
    // Difference = +9 hours = 32,400,000 ms (the US-Pacific Jan-01 timestamp is 9h LATER in UTC!)
    const cmp = compareReleaseTimestamps("2026-01-01T23:00:00-08:00", "2026-01-02T06:00:00+08:00");
    expect(cmp.order).toBe("later");
    expect(cmp.diffMs).toBe(9 * 3600 * 1000);

    const rev = compareReleaseTimestamps("2026-01-02T06:00:00+08:00", "2026-01-01T23:00:00-08:00");
    expect(rev.order).toBe("earlier");
    expect(rev.diffMs).toBe(-9 * 3600 * 1000);

    // Same-day date-only tie MUST be preserved, never broken arbitrarily
    const tie = compareReleaseTimestamps("2026-06-15", "2026-06-15");
    expect(tie.order).toBe("tied");
    expect(tie.reason).toBe("same_day_date_only");

    // Verify tie preservation flows through resolveFamilyPointers
    const dir = createTempRegistry({
      ...makeBaseFixtures(),
      "models/acme/same-day-a/model.jsonc": {
        name: "Same Day A",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        stage: "ga",
        release: { date: "2026-06-15", source: "source:acme/launch" },
        description: GOOD_DESC,
      },
      "models/acme/same-day-b/model.jsonc": {
        name: "Same Day B",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        stage: "ga",
        release: { date: "2026-06-15", source: "source:acme/launch" },
        description: GOOD_DESC,
      },
    });
    const ptrs = resolveFamilyPointers(loadRegistry(dir), "family:acme/alpha", {
      asOf: "2026-07-01T00:00:00Z",
    });
    expect(ptrs.latestStable.status).toBe("tied");
    expect(ptrs.latestStable.candidates.sort()).toEqual([
      "model:acme/same-day-a",
      "model:acme/same-day-b",
    ]);
  });

  test("T07: Release evidence priority 1..5 & conflict / priority-inversion flagging", () => {
    expect(getReleaseEvidencePriority("press_release")).toBe(1);
    expect(getReleaseEvidencePriority("official_blog")).toBe(2);
    expect(getReleaseEvidencePriority("api_changelog")).toBe(3);
    expect(getReleaseEvidencePriority("model_card")).toBe(4);
    expect(getReleaseEvidencePriority("official_social")).toBe(5);

    // Proper priority: press_release primary (date-only) + earlier official_social (datetime)
    // Authoritative date remains date-only press_release WITHOUT splicing social clock time
    const proper = resolveReleaseEvidence({
      date: "2026-03-01",
      source: "source:acme/launch",
      sourceKind: "press_release",
      earlierSignals: [
        {
          date: "2026-02-28T17:45:00Z",
          source: "https://acme.ai/social/post-1",
          sourceKind: "official_social",
        },
      ],
    });
    expect(proper.priority).toBe(1);
    expect(proper.authoritativeDate).toBe("2026-03-01");
    expect(proper.earliestSignal?.date).toBe("2026-02-28T17:45:00Z");
    expect(proper.priorityInversion).toBe(false);

    // Inverted / conflicting priority: lower-priority official_social primary vs press_release in earlierSignals
    const dir = createTempRegistry({
      ...makeBaseFixtures(),
      "sources/acme/social.jsonc": {
        id: "source:acme/social",
        title: "Acme Official Social Teaser",
        url: "https://acme.ai/social/teaser",
        kind: "official_social",
        publisher: "org:acme/acme",
        retrievedAt: "2026-03-01",
      },
      "models/acme/inverted-evidence/model.jsonc": {
        name: "Inverted Evidence Model",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        stage: "ga",
        release: {
          date: "2026-02-28T17:45:00Z",
          source: "source:acme/social",
          sourceKind: "official_social",
          earlierSignals: [
            {
              date: "2026-03-01",
              source: "source:acme/launch",
              sourceKind: "press_release",
            },
          ],
        },
        description: GOOD_DESC,
      },
    });
    const report = validateRegistry(dir);
    expect(report.diagnostics.some((d) => d.ruleId === "FAM_RELEASE_PRIORITY_INVERSION")).toBe(
      true,
    );
  });

  test("T08: Capability inheritance — direct, inherited, false removal, unknown masking, setPatch, multi-predecessor, and cycle rejection", () => {
    // Verify setPatch utility directly
    expect(
      applySetPatch(["text", "image", "audio"], { add: ["video"], remove: ["audio"] }),
    ).toEqual(["text", "image", "video"]);

    const dir = createTempRegistry({
      ...makeBaseFixtures(),
      "models/acme/base-a/model.jsonc": {
        name: "Base A",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        revision: "r1",
        stage: "ga",
        release: { date: "2026-01-01", source: "source:acme/launch" },
        limits: { maxInputTokens: 128000 },
        modalities: { input: ["text", "image", "audio"], output: ["text"] },
        features: { reasoning: true, vision: true, audio: true },
        description: GOOD_DESC,
      },
      "models/acme/base-b/model.jsonc": {
        name: "Base B",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        revision: "r1",
        stage: "ga",
        release: { date: "2026-01-02", source: "source:acme/launch" },
        limits: { maxOutputTokens: 16384 },
        features: { web_search: true, vision: false },
        description: GOOD_DESC,
      },
      "models/acme/child/model.jsonc": {
        name: "Child",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        revision: "r1",
        stage: "ga",
        release: { date: "2026-02-01", source: "source:acme/launch" },
        inherits: {
          predecessors: [
            { from: "model:acme/base-a", revision: "r1", priority: 1 },
            { from: "model:acme/base-b", revision: "r1", priority: 2 },
          ],
          fieldPriority: { "features.vision": "model:acme/base-a" },
        },
        features: {
          code_exec: true,
          audio: false,
          reasoning: "unknown",
        },
        setPatches: {
          "modalities.input": { add: ["video"], remove: ["audio"] },
        },
        description: GOOD_DESC,
      },
    });

    const catalog = loadRegistry(dir);
    const resolved = resolveInheritance(catalog, "model:acme/child");
    expect(resolved.features.code_exec?.basis).toBe("direct");
    expect(resolved.features.code_exec?.value).toBe(true);
    expect(resolved.features.web_search?.basis).toBe("inherited");
    expect(resolved.features.web_search?.inheritedFrom).toBe("model:acme/base-b");
    expect(resolved.features.vision?.basis).toBe("inherited");
    expect(resolved.features.vision?.inheritedFrom).toBe("model:acme/base-a");
    expect(resolved.features.vision?.value).toBe(true);
    expect(resolved.features.audio?.basis).toBe("direct");
    expect(resolved.features.audio?.value).toBe(false);
    expect(resolved.features.reasoning?.basis).toBe("unknown");
    expect(resolved.features.reasoning?.value).toBe("unknown");
    expect(resolved.modalities.input?.value).toEqual(["text", "image", "video"]);
    expect(resolved.limits.maxInputTokens?.value).toBe(128000);
    expect(resolved.limits.maxOutputTokens?.value).toBe(16384);

    // Cycle rejection: X -> Y -> X
    const cycleDir = createTempRegistry({
      ...makeBaseFixtures(),
      "models/acme/cyc-x/model.jsonc": {
        name: "Cycle X",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        revision: "r1",
        release: { date: "2026-01-01", source: "source:acme/launch" },
        inherits: { from: "model:acme/cyc-y", revision: "r1" },
        description: GOOD_DESC,
      },
      "models/acme/cyc-y/model.jsonc": {
        name: "Cycle Y",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        revision: "r1",
        release: { date: "2026-01-01", source: "source:acme/launch" },
        inherits: { from: "model:acme/cyc-x", revision: "r1" },
        description: GOOD_DESC,
      },
    });
    const cycleReport = validateRegistry(cycleDir);
    expect(cycleReport.passed).toBe(false);
    expect(cycleReport.diagnostics.some((d) => d.ruleId === "INH_CYCLE")).toBe(true);
  });

  test("T09: Inheritance pinned revision drift — preserves old inherited value and emits review_required warning", () => {
    const pinnedPredR1: Model = {
      name: "Pred Model",
      family: "family:acme/alpha",
      publisher: "org:acme/acme",
      revision: "r1",
      stage: "ga",
      release: { date: "2026-01-01", source: "source:acme/launch" },
      limits: { maxInputTokens: 128000 },
      features: { reasoning: true },
      description: GOOD_DESC,
    };

    const dir = createTempRegistry({
      ...makeBaseFixtures(),
      // Predecessor updated to r2 with changed limits & features
      "models/acme/pred/model.jsonc": {
        ...pinnedPredR1,
        revision: "r2",
        limits: { maxInputTokens: 512000 },
        features: { reasoning: false },
      },
      // Child still pinned to predecessor revision "r1"
      "models/acme/child/model.jsonc": {
        name: "Child Model",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        revision: "r1",
        stage: "ga",
        release: { date: "2026-02-01", source: "source:acme/launch" },
        inherits: { from: "model:acme/pred", revision: "r1" },
        description: GOOD_DESC,
      },
    });

    const catalog = loadRegistry(dir);
    const inheritanceOptions = {
      pinnedRevisions: { "model:acme/pred": { r1: pinnedPredR1 } },
    };

    // Old inherited values from r1 MUST be preserved (not silently overwritten by r2!)
    const resolved = resolveInheritance(catalog, "model:acme/child", inheritanceOptions);
    expect(resolved.limits.maxInputTokens?.value).toBe(128000);
    expect(resolved.features.reasoning?.value).toBe(true);
    expect(resolved.driftWarnings).toHaveLength(1);
    expect(resolved.driftWarnings[0]!.pinnedRevision).toBe("r1");
    expect(resolved.driftWarnings[0]!.currentRevision).toBe("r2");
    expect(resolved.driftWarnings[0]!.usedPinnedData).toBe(true);
    expect(resolved.driftWarnings[0]!.reviewRequired).toBe(true);

    const report = validateCatalog(catalog, { inheritanceOptions });
    const driftDiag = report.diagnostics.find((d) => d.ruleId === "INH_PREDECESSOR_DRIFT");
    expect(driftDiag).toBeDefined();
    expect(driftDiag?.severity).toBe("warning");
  });

  test("T10: Authority boundary & 5-axis channel filtering", () => {
    const live = getLiveCatalog();

    // Live 5-axis channels
    const openrouter = live.services.get("service:openrouter/openrouter/api")?.data.channel;
    expect(openrouter).toEqual({
      origin: "external",
      sale: "resale",
      operation: "upstream",
      routing: "aggregate",
      authorization: "unverified",
    });

    const bedrockOwn = live.services.get("service:amazon/bedrock/nova-first-party")?.data.channel;
    expect(bedrockOwn?.origin).toBe("own");
    expect(bedrockOwn?.sale).toBe("direct");

    const bedrockPartner = live.services.get("service:amazon/bedrock/partner-models")?.data.channel;
    expect(bedrockPartner?.origin).toBe("partner");
    expect(bedrockPartner?.sale).toBe("marketplace");
    expect(bedrockPartner?.operation).toBe("managedPartner");

    const anthropicDirect = live.services.get("service:anthropic/anthropic/messages-api")?.data
      .channel;
    expect(anthropicDirect).toEqual({
      origin: "own",
      sale: "direct",
      operation: "selfHosted",
      routing: "native",
      authorization: "notApplicable",
    });

    // 5-axis filter matching
    expect(matchesChannel(anthropicDirect!, { origin: ["own"], sale: ["direct"] })).toBe(true);
    expect(matchesChannel(openrouter!, { origin: ["own"] })).toBe(false);
    expect(
      matchesChannel(openrouter!, {
        origin: ["external"],
        sale: ["resale"],
        routing: ["aggregate"],
      }),
    ).toBe(true);

    // Reseller / relay source rejected as proof of official lab facts
    const dir = createTempRegistry({
      ...makeBaseFixtures(),
      "models/acme/forged-release/model.jsonc": {
        name: "Forged Release",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        stage: "ga",
        release: { date: "2026-04-01", source: "source:reseller/leak" },
        description: GOOD_DESC,
      },
    });
    const report = validateRegistry(dir);
    expect(report.passed).toBe(false);
    expect(report.diagnostics.some((d) => d.ruleId === "AUTH_UNAUTHORIZED_SOURCE")).toBe(true);
  });

  test("T11: Field-level JSON Pointer longest-prefix matching with NO fallback to parent pointer", () => {
    const dir = createTempRegistry({
      ...makeBaseFixtures(),
      "models/acme/m1/model.jsonc": {
        name: "Model 1",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        stage: "ga",
        release: { date: "2026-01-01", source: "source:acme/launch" },
        description: GOOD_DESC,
      },
      "providers/acme/api/services/global/prices/m1.jsonc": {
        offer: "m1-std",
        service: "service:acme/api/global",
        target: "model:acme/m1",
        observedOn: "2026-01-01",
        quotes: {
          USD: {
            source: "source:acme/pricing",
            pricingStatus: "public",
            charges: { input: "1", output: "2" },
          },
          CNY: {
            source: "source:acme/pricing",
            pricingStatus: "public",
            peak: { input: "7", output: "14" },
          },
        },
        evidence: {
          "/quotes": "source:acme/pricing",
          "/quotes/CNY/peak": "source:reseller/leak",
        },
      },
    });

    const catalog = loadRegistry(dir);
    const tariff = catalog.tariffs.get("service:acme/api/global#prices/m1")!.data;

    // Exact longest segment-prefix resolution + segment-boundary safety
    expect(
      resolveLongestPointerEvidence(tariff.evidence, "/quotes/CNY/peak/input")?.matchedPointer,
    ).toBe("/quotes/CNY/peak");
    expect(
      resolveLongestPointerEvidence(tariff.evidence, "/quotes/USD/charges")?.matchedPointer,
    ).toBe("/quotes");
    expect(
      resolveLongestPointerEvidence({ "/quotes/CNY": "source:acme/pricing" }, "/quotes/CNY2"),
    ).toBeUndefined();

    // Child pointer fails authority check -> MUST NOT fall back to authorized parent `/quotes`!
    const authOrgs = new Set(["org:acme/acme"]);
    const childCheck = validatePointerAuthority(
      catalog,
      tariff.evidence,
      "/quotes/CNY/peak",
      authOrgs,
    );
    expect(childCheck.authorized).toBe(false);
    expect(childCheck.matchedPointer).toBe("/quotes/CNY/peak");

    const parentCheck = validatePointerAuthority(catalog, tariff.evidence, "/quotes/USD", authOrgs);
    expect(parentCheck.authorized).toBe(true);
    expect(parentCheck.matchedPointer).toBe("/quotes");

    const report = validateCatalog(catalog);
    expect(report.passed).toBe(false);
    expect(report.diagnostics.some((d) => d.ruleId === "AUTH_CHILD_SOURCE_UNAUTHORIZED")).toBe(
      true,
    );
  });

  test("T12: Lifecycle scope isolation — service/region deprecation or retirement does NOT mark official lab model retired", () => {
    const dir = createTempRegistry({
      ...makeBaseFixtures(),
      "models/acme/m1/model.jsonc": {
        name: "Acme M1",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        stage: "ga",
        release: { date: "2026-01-01", source: "source:acme/launch" },
        description: GOOD_DESC,
      },
      "providers/acme/api/services/regional/service.jsonc": {
        name: "Acme Regional API",
        seller: "org:acme/acme",
        operator: "org:acme/acme",
        billingEntity: "org:acme/acme",
        channel: {
          origin: "own",
          sale: "direct",
          operation: "selfHosted",
          routing: "native",
          authorization: "notApplicable",
        },
        protocols: ["openai-chat-completions"],
        accessRegion: "multi-region",
        processingScope: "regional",
        markets: ["global"],
      },
      // Service-level hard retirement on global service
      "models/acme/m1/events/service-retire.jsonc": {
        kind: "retirement_notice",
        subject: "model:acme/m1",
        authority: "vendor_official",
        announcedAt: "2026-04-01",
        checkedAt: "2026-04-01",
        locator: "API deprecations: global service",
        rawStatusText: "Retiring on Acme Global API on 2026-06-01T00:00:00Z",
        scope: { level: "service", service: "service:acme/api/global" },
        retirement: { retirementKind: "hard", date: "2026-06-01T00:00:00Z" },
        source: "source:acme/launch",
      },
      // Region-level deprecation on regional service (eu-central-1 only)
      "models/acme/m1/events/region-deprecate.jsonc": {
        kind: "deprecation",
        subject: "model:acme/m1",
        authority: "vendor_official",
        announcedAt: "2026-05-01",
        checkedAt: "2026-05-01",
        locator: "API deprecations: eu-central-1",
        rawStatusText: "Deprecated in eu-central-1 effective 2026-05-15",
        newStage: "deprecated",
        effectiveFrom: "2026-05-15T00:00:00Z",
        scope: {
          level: "region",
          service: "service:acme/api/regional",
          accessRegion: "eu-central-1",
        },
        source: "source:acme/launch",
      },
    });

    const catalog = loadRegistry(dir);
    expect(validateCatalog(catalog).errorCount).toBe(0);
    const asOf = "2026-10-01T00:00:00Z";

    // Official model-global status MUST remain active/ga (NOT retired or deprecated!)
    const globalEval = evaluateLifecycle(catalog, "model:acme/m1", { asOf });
    expect(globalEval.status).toBe("ga");
    expect(globalEval.autoRetired).toBe(false);

    // Service-scoped query reflects service retirement
    const svcEval = evaluateLifecycle(catalog, "model:acme/m1", {
      asOf,
      scope: { level: "service", service: "service:acme/api/global" },
    });
    expect(svcEval.status).toBe("retired");

    // Region-scoped query reflects deprecation only for eu-central-1, not us-east-1
    const euEval = evaluateLifecycle(catalog, "model:acme/m1", {
      asOf,
      scope: {
        level: "region",
        service: "service:acme/api/regional",
        accessRegion: "eu-central-1",
      },
    });
    expect(euEval.status).toBe("deprecated");

    const usEval = evaluateLifecycle(catalog, "model:acme/m1", {
      asOf,
      scope: { level: "region", service: "service:acme/api/regional", accessRegion: "us-east-1" },
    });
    expect(usEval.status).toBe("ga");

    // Third-party reseller source claiming vendor_official global retirement -> AUTH_UNAUTHORIZED_SOURCE
    // AND third_party_report authority claiming official retirement -> AUTH_THIRD_PARTY_LIFECYCLE
    const forgedDir = createTempRegistry({
      ...makeBaseFixtures(),
      "models/acme/m1/model.jsonc": {
        name: "Acme M1",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        stage: "ga",
        release: { date: "2026-01-01", source: "source:acme/launch" },
        description: GOOD_DESC,
      },
      "models/acme/m1/events/rogue-global-retire.jsonc": {
        kind: "retirement_notice",
        subject: "model:acme/m1",
        authority: "vendor_official",
        announcedAt: "2026-04-01",
        checkedAt: "2026-04-01",
        locator: "Reseller rumor",
        rawStatusText: "Unverified retirement claim from reseller",
        scope: { level: "model_global" },
        retirement: { retirementKind: "hard", date: "2026-06-01T00:00:00Z" },
        source: "source:reseller/leak",
      },
      "models/acme/m1/events/third-party-report-retire.jsonc": {
        kind: "retirement_notice",
        subject: "model:acme/m1",
        authority: "third_party_report",
        announcedAt: "2026-04-02",
        checkedAt: "2026-04-02",
        locator: "Third-party report",
        rawStatusText: "Third-party reported retirement",
        scope: { level: "model_global" },
        retirement: { retirementKind: "hard", date: "2026-06-01T00:00:00Z" },
        source: "source:acme/launch",
      },
    });
    const forgedReport = validateRegistry(forgedDir);
    expect(forgedReport.passed).toBe(false);
    expect(forgedReport.diagnostics.filter((d) => d.ruleId.startsWith("SCHEMA_"))).toEqual([]);
    expect(forgedReport.diagnostics.some((d) => d.ruleId === "AUTH_UNAUTHORIZED_SOURCE")).toBe(
      true,
    );
    expect(forgedReport.diagnostics.some((d) => d.ruleId === "AUTH_THIRD_PARTY_LIFECYCLE")).toBe(
      true,
    );
  });

  test("T13: Hard-only auto-retirement — UTC/IANA tz auto-retires; not_before/pending/missing-tz never auto-retire; retraction/postponement overrides", () => {
    const dir = createTempRegistry({
      ...makeBaseFixtures(),
      "models/acme/m-utc/model.jsonc": {
        name: "UTC Retire",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        stage: "ga",
        release: { date: "2026-01-01", source: "source:acme/launch" },
        description: GOOD_DESC,
      },
      "models/acme/m-utc/events/hard-utc.jsonc": {
        kind: "retirement_notice",
        subject: "model:acme/m-utc",
        authority: "vendor_official",
        announcedAt: "2026-03-01",
        checkedAt: "2026-03-01",
        locator: "Deprecations: m-utc",
        rawStatusText: "Deprecated; hard retirement 2026-06-01T00:00:00Z",
        newStage: "deprecated",
        scope: { level: "model_global" },
        retirement: { retirementKind: "hard", date: "2026-06-01T00:00:00Z" },
        source: "source:acme/launch",
      },
      "models/acme/m-iana/model.jsonc": {
        name: "IANA Retire",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        stage: "ga",
        release: { date: "2026-01-01", source: "source:acme/launch" },
        description: GOOD_DESC,
      },
      "models/acme/m-iana/events/hard-iana.jsonc": {
        kind: "retirement_notice",
        subject: "model:acme/m-iana",
        authority: "vendor_official",
        announcedAt: "2026-03-01",
        checkedAt: "2026-03-01",
        locator: "Deprecations: m-iana",
        rawStatusText: "Hard retirement end of day 2026-06-01 America/Los_Angeles",
        scope: { level: "model_global" },
        retirement: {
          retirementKind: "hard",
          date: "2026-06-01",
          timezoneNote: "America/Los_Angeles",
        },
        source: "source:acme/launch",
      },
      "models/acme/m-soft/model.jsonc": {
        name: "Soft NotBefore",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        stage: "ga",
        release: { date: "2026-01-01", source: "source:acme/launch" },
        description: GOOD_DESC,
      },
      "models/acme/m-soft/events/not-before.jsonc": {
        kind: "retirement_notice",
        subject: "model:acme/m-soft",
        authority: "vendor_official",
        announcedAt: "2026-03-01",
        checkedAt: "2026-03-01",
        locator: "Deprecations: m-soft",
        rawStatusText: "Not sooner than 2026-06-01",
        scope: { level: "model_global" },
        retirement: { retirementKind: "not_before", date: "2026-06-01" },
        source: "source:acme/launch",
      },
      "models/acme/m-pending/model.jsonc": {
        name: "Pending Retire",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        stage: "ga",
        release: { date: "2026-01-01", source: "source:acme/launch" },
        description: GOOD_DESC,
      },
      "models/acme/m-pending/events/pending.jsonc": {
        kind: "retirement_notice",
        subject: "model:acme/m-pending",
        authority: "vendor_official",
        announcedAt: "2026-03-01",
        checkedAt: "2026-03-01",
        locator: "Deprecations: m-pending",
        rawStatusText: "Retirement date TBD",
        scope: { level: "model_global" },
        retirement: { retirementKind: "pending" },
        source: "source:acme/launch",
      },
      "models/acme/m-notz/model.jsonc": {
        name: "Missing TZ",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        stage: "ga",
        release: { date: "2026-01-01", source: "source:acme/launch" },
        description: GOOD_DESC,
      },
      "models/acme/m-notz/events/hard-no-tz.jsonc": {
        kind: "retirement_notice",
        subject: "model:acme/m-notz",
        authority: "vendor_official",
        announcedAt: "2026-03-01",
        checkedAt: "2026-03-01",
        locator: "Deprecations: m-notz",
        rawStatusText: "Retiring 2026-06-01 (no timezone specified)",
        scope: { level: "model_global" },
        retirement: { retirementKind: "hard", date: "2026-06-01" },
        source: "source:acme/launch",
      },
      "models/acme/m-postpone/model.jsonc": {
        name: "Postponed & Retracted",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        stage: "ga",
        release: { date: "2026-01-01", source: "source:acme/launch" },
        description: GOOD_DESC,
      },
      "models/acme/m-postpone/events/ev-1-initial.jsonc": {
        kind: "retirement_notice",
        subject: "model:acme/m-postpone",
        authority: "vendor_official",
        announcedAt: "2026-03-01",
        checkedAt: "2026-03-01",
        locator: "Deprecations: m-postpone v1",
        rawStatusText: "Hard retirement 2026-06-01T00:00:00Z",
        scope: { level: "model_global" },
        retirement: { retirementKind: "hard", date: "2026-06-01T00:00:00Z" },
        source: "source:acme/launch",
      },
      "models/acme/m-postpone/events/ev-2-postpone.jsonc": {
        kind: "lifecycle_correction",
        subject: "model:acme/m-postpone",
        authority: "vendor_official",
        announcedAt: "2026-05-01",
        checkedAt: "2026-05-01",
        locator: "Deprecations: m-postpone v2",
        rawStatusText: "Postponed hard retirement to 2026-10-01T00:00:00Z",
        scope: { level: "model_global" },
        supersedes: "ev-1-initial",
        retirement: { retirementKind: "hard", date: "2026-10-01T00:00:00Z" },
        source: "source:acme/launch",
      },
      "models/acme/m-retract/model.jsonc": {
        name: "Retracted Retire",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        stage: "ga",
        release: { date: "2026-01-01", source: "source:acme/launch" },
        description: GOOD_DESC,
      },
      "models/acme/m-retract/events/ev-1-hard.jsonc": {
        kind: "retirement_notice",
        subject: "model:acme/m-retract",
        authority: "vendor_official",
        announcedAt: "2026-03-01",
        checkedAt: "2026-03-01",
        locator: "Deprecations: m-retract v1",
        rawStatusText: "Hard retirement 2026-06-01T00:00:00Z",
        scope: { level: "model_global" },
        retirement: { retirementKind: "hard", date: "2026-06-01T00:00:00Z" },
        source: "source:acme/launch",
      },
      "models/acme/m-retract/events/ev-2-retract.jsonc": {
        kind: "lifecycle_correction",
        subject: "model:acme/m-retract",
        authority: "vendor_official",
        announcedAt: "2026-05-15",
        checkedAt: "2026-05-15",
        locator: "Deprecations: m-retract v2",
        rawStatusText: "Retirement notice retracted; model remains GA",
        scope: { level: "model_global" },
        retracts: "ev-1-hard",
        source: "source:acme/launch",
      },
    });

    const catalog = loadRegistry(dir);
    const report = validateCatalog(catalog);
    expect(report.diagnostics.filter((d) => d.ruleId.startsWith("SCHEMA_"))).toEqual([]);

    // Hard UTC instant
    expect(
      evaluateLifecycle(catalog, "model:acme/m-utc", { asOf: "2026-05-31T23:59:59Z" }).status,
    ).toBe("deprecated");
    const utcAfter = evaluateLifecycle(catalog, "model:acme/m-utc", {
      asOf: "2026-06-01T00:00:00Z",
    });
    expect(utcAfter.status).toBe("retired");
    expect(utcAfter.autoRetired).toBe(true);

    // Hard IANA timezone (2026-06-01 23:59:59 PDT = 2026-06-02T06:59:59Z)
    expect(
      evaluateLifecycle(catalog, "model:acme/m-iana", { asOf: "2026-06-02T06:59:58Z" }).status,
    ).not.toBe("retired");
    const ianaAfter = evaluateLifecycle(catalog, "model:acme/m-iana", {
      asOf: "2026-06-02T07:00:00Z",
    });
    expect(ianaAfter.status).toBe("retired");
    expect(ianaAfter.autoRetired).toBe(true);

    // not_before, pending, and hard without timezone NEVER auto-retire
    const softEval = evaluateLifecycle(catalog, "model:acme/m-soft", {
      asOf: "2027-01-01T00:00:00Z",
    });
    expect(softEval.status).not.toBe("retired");
    expect(softEval.autoRetired).toBe(false);

    const pendingEval = evaluateLifecycle(catalog, "model:acme/m-pending", {
      asOf: "2027-01-01T00:00:00Z",
    });
    expect(pendingEval.status).not.toBe("retired");
    expect(pendingEval.autoRetired).toBe(false);

    const noTzEval = evaluateLifecycle(catalog, "model:acme/m-notz", {
      asOf: "2027-01-01T00:00:00Z",
    });
    expect(noTzEval.status).not.toBe("retired");
    expect(noTzEval.autoRetired).toBe(false);

    // Static validation rejects hard retirement missing IANA timezone
    expect(
      report.diagnostics.some((d) => d.ruleId === "LIFE_HARD_RETIREMENT_MISSING_TIMEZONE"),
    ).toBe(true);

    // Postponement supersedes old deadline
    expect(
      evaluateLifecycle(catalog, "model:acme/m-postpone", { asOf: "2026-07-01T00:00:00Z" }).status,
    ).not.toBe("retired");
    expect(
      evaluateLifecycle(catalog, "model:acme/m-postpone", { asOf: "2026-10-01T00:00:00Z" }).status,
    ).toBe("retired");

    // Retraction cancels prior hard retirement
    expect(
      evaluateLifecycle(catalog, "model:acme/m-retract", { asOf: "2027-01-01T00:00:00Z" }).status,
    ).toBe("ga");
  });

  test("T14: Rolling alias target resolution & switch window undecided vs snapshot-pinned benchmark target resolution", () => {
    const dir = createTempRegistry({
      ...makeBaseFixtures(),
      "org/bench/bench/org.jsonc": {
        name: "Bench Org",
        roles: ["benchmark_org"],
        description: GOOD_DESC,
        homepage: "https://bench.example",
        verifiedDomains: ["bench.example"],
      },
      "sources/bench/spec.jsonc": {
        id: "source:bench/spec",
        title: "Bench Spec",
        url: "https://bench.example/spec",
        kind: "benchmark_paper",
        publisher: "org:bench/bench",
        retrievedAt: "2026-01-01",
      },
      "models/acme/m1/model.jsonc": {
        name: "Acme M1",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        stage: "ga",
        release: { date: "2026-01-01", source: "source:acme/launch" },
        description: GOOD_DESC,
      },
      "models/acme/m1/snapshots/2026-01.jsonc": {
        key: "2026-01",
        releasedAt: "2026-01-01",
        source: "source:acme/launch",
      },
      "models/acme/m1/snapshots/2026-06.jsonc": {
        key: "2026-06",
        releasedAt: "2026-06-01",
        source: "source:acme/launch",
      },
      // Two observations of the same rolling alias callId without exact switch boundary
      "providers/acme/api/services/global/bindings/acme-latest-v1.jsonc": {
        callId: "acme-latest",
        aliasKind: "rolling",
        target: "model:acme/m1#snapshots/2026-01",
        targetState: "verified",
        status: "active",
        observedAt: "2026-01-15",
        sources: ["source:acme/launch"],
      },
      "providers/acme/api/services/global/bindings/acme-latest-v2.jsonc": {
        callId: "acme-latest",
        aliasKind: "rolling",
        target: "model:acme/m1#snapshots/2026-06",
        targetState: "verified",
        status: "active",
        observedAt: "2026-06-15",
        sources: ["source:acme/launch"],
      },
      "benchmarks/bench/eval/benchmark.jsonc": {
        id: "benchmark:bench/eval",
        name: "Eval Suite",
        maintainer: "org:bench/bench",
        version: "1.0",
        task: "coding",
        metric: "pass_at_1",
        unit: "percent",
        direction: "higher_is_better",
        kind: "static_dataset",
        description: GOOD_DESC,
        sources: ["source:bench/spec"],
      },
      "benchmarks/bench/eval/results/m1-jan.jsonc": {
        benchmark: "benchmark:bench/eval",
        resultKind: "benchmark_score",
        reporterRelation: "self_reported",
        executor: "org:acme/acme",
        reporter: "org:acme/acme",
        method: "vendor_eval",
        target: { model: "model:acme/m1", snapshot: "2026-01" },
        observedAt: "2026-01-20",
        config: { thinking: false, runs: 1 },
        score: { value: "81.5", unit: "percent" },
        source: "source:acme/launch",
      },
    });

    const catalog = loadRegistry(dir);
    expect(validateCatalog(catalog).errorCount).toBe(0);

    const atJan = evaluateBindingAt(
      catalog,
      "service:acme/api/global",
      "acme-latest",
      "2026-01-15",
    );
    expect(atJan.status).toBe("resolved");
    expect(atJan.target).toBe("model:acme/m1#snapshots/2026-01");

    // Inside undisclosed switch window -> MUST return undecided!
    const inGap = evaluateBindingAt(
      catalog,
      "service:acme/api/global",
      "acme-latest",
      "2026-04-01",
    );
    expect(inGap.status).toBe("undecided");
    expect(inGap.reason).toBe("undisclosed_switch_window");

    const atJul = evaluateBindingAt(
      catalog,
      "service:acme/api/global",
      "acme-latest",
      "2026-07-01",
    );
    expect(atJul.status).toBe("resolved");
    expect(atJul.target).toBe("model:acme/m1#snapshots/2026-06");

    // Snapshot-pinned benchmark result remains pinned to 2026-01 even after alias moved to 2026-06
    const benchTarget = resolveBenchmarkResultTarget(catalog, "result:bench/eval/m1-jan");
    expect(benchTarget).toEqual({
      model: "model:acme/m1",
      snapshot: "2026-01",
      pinned: true,
    });
  });

  test("T15: Multi-currency native storage & ZERO FX conversion across live Chinese labs and Mistral", () => {
    const live = getLiveCatalog();

    // All 5 live Chinese labs store native CNY + USD quotes
    for (const lab of ["deepseek", "alibaba", "moonshot", "zhipu", "minimax"]) {
      const currencies = new Set(
        [...live.tariffs.entries()]
          .filter(([id]) => id.startsWith(`service:${lab}/`))
          .flatMap(([, rec]) => Object.keys(rec.data.quotes)),
      );
      expect(currencies.has("CNY")).toBe(true);
      expect(currencies.has("USD")).toBe(true);
    }

    // Live Mistral stores independent native USD & EUR quotes
    const mistralSmall = live.tariffs.get(
      "service:mistral/la-plateforme/api#prices/mistral-small-4",
    )!.data;
    expect(Object.keys(mistralSmall.quotes).sort()).toEqual(["EUR", "USD"]);

    const usdRes = evaluateTariff(mistralSmall, {
      currency: "USD",
      usage: { input: 1_000_000, output: 1_000_000 },
    });
    const eurRes = evaluateTariff(mistralSmall, {
      currency: "EUR",
      usage: { input: 1_000_000, output: 1_000_000 },
    });
    expect(usdRes.status).toBe("priced");
    expect(eurRes.status).toBe("priced");
    expect(usdRes.currency).toBe("USD");
    expect(eurRes.currency).toBe("EUR");

    // Querying an unquoted currency MUST NOT synthesize FX conversion (returns status: "unknown")!
    const jpyRes = evaluateTariff(mistralSmall, {
      currency: "JPY",
      usage: { input: 1_000_000, output: 1_000_000 },
    });
    expect(jpyRes.status).toBe("unknown");
    expect(jpyRes.reason).toBe("currency_not_quoted:JPY");

    const deepseekTariff = live.tariffs.get(
      "service:deepseek/api/platform#prices/deepseek-flash",
    )!.data;
    const dsEur = evaluateTariff(deepseekTariff, {
      currency: "EUR",
      processingScope: "cn",
      timestamp: "2026-06-15T14:00:00+08:00",
      usage: { input: 1_000_000, output: 1_000_000 },
    });
    expect(dsEur.status).toBe("unknown");
    expect(dsEur.reason).toBe("currency_not_quoted:EUR");
  });

  test("T16: Volume-band pricing (whole_request vs graduated), regional processingScope, and live Anthropic Haiku 5.5 >100k cache-inclusive threshold", () => {
    const live = getLiveCatalog();

    // 1. Live Alibaba Bailian qwen3-vl-plus Global vs EU Frankfurt exact decimal cases
    const qwenGlobal = live.tariffs.get(
      "service:alibaba/bailian/dashscope#prices/qwen3-vl-plus-global",
    )!.data;
    const qwenEu = live.tariffs.get(
      "service:alibaba/bailian/dashscope#prices/qwen3-vl-plus-eu",
    )!.data;

    // Missing processingScope MUST return undecided
    const missingScope = evaluateTariff(qwenGlobal, {
      currency: "CNY",
      usage: { input: 50_000, output: 10_000 },
    });
    expect(missingScope.status).toBe("undecided");
    expect(missingScope.reason).toContain("missing_processing_scope");

    // Global CNY whole_request 32k..128k band (1.5 in, 15 out per M): 50k*1.5/1M + 10k*15/1M = 0.075 + 0.15 = 0.225
    const globalEval = evaluateTariff(qwenGlobal, {
      currency: "CNY",
      processingScope: "global",
      usage: { input: 50_000, output: 10_000 },
    });
    expect(globalEval.status).toBe("priced");
    expect(globalEval.total).toBe("0.225");

    // EU Frankfurt CNY whole_request 32k..128k band
    const euEval = evaluateTariff(qwenEu, {
      currency: "CNY",
      processingScope: "eu",
      usage: { input: 50_000, output: 10_000 },
    });
    expect(euEval.status).toBe("priced");
    expect(euEval.total).toBe("0.29226");
    expect(euEval.total).not.toBe(globalEval.total);

    // 2. Graduated (progressive slab) vs whole_request comparison
    const graduatedTariff: Tariff = {
      offer: "graduated-demo",
      target: "model:acme/m1",
      observedOn: "2026-01-01",
      unit: "per_M_tokens",
      coverage: "complete",
      quotes: {
        USD: {
          source: "source:acme/pricing",
          pricingStatus: "public",
          unit: "per_M_tokens",
          rules: {
            vol: {
              kind: "volume",
              mode: "graduated",
              basis: "input_tokens",
              affects: ["input"],
              unit: "per_M_tokens",
              bands: {
                t1: { gt: 0, lte: 100_000, input: "1" },
                t2: { gt: 100_000, input: "2" },
              },
            },
          },
        },
      },
    };
    // 150,000 input tokens graduated: first 100k @ $1/M ($0.10) + next 50k @ $2/M ($0.10) = $0.20 (vs $0.30 whole_request)
    const gradEval = evaluateTariff(graduatedTariff, {
      currency: "USD",
      usage: { input: 150_000 },
    });
    expect(gradEval.status).toBe("priced");
    expect(gradEval.total).toBe("0.2");

    // 3. Live Anthropic Haiku 5.5 >100k cache-inclusive threshold
    const haiku55 = live.tariffs.get(
      "service:anthropic/anthropic/messages-api#prices/claude-haiku-5-5",
    )!.data;

    // Pure input <= 100k stays in standard band (0.1/M in, 0.5/M out)
    const haikuStd = evaluateTariff(haiku55, {
      currency: "USD",
      processingScope: "global_or_us_opt_in",
      usage: { input: 100_000, output: 1_000 },
    });
    expect(haikuStd.status).toBe("priced");
    expect(haikuStd.total).toBe("0.0105");

    // Cache-inclusive >100k threshold: 60,000 input + 50,000 cache_read = 110,000 > 100,000
    // Must switch the WHOLE request into extended_context rates:
    // input: 60k * 0.5 / 1M = 0.03; cache_read: 50k * 0.05 / 1M = 0.0025; output: 1k * 2.5 / 1M = 0.0025 -> total = 0.035
    const haikuCacheCross = evaluateTariff(haiku55, {
      currency: "USD",
      processingScope: "global_or_us_opt_in",
      usage: { input: 60_000, output: 1_000, meters: { cache_read: 50_000 } },
    });
    expect(haikuCacheCross.status).toBe("priced");
    expect(haikuCacheCross.matchedBand).toBe("extended_context");
    expect(haikuCacheCross.total).toBe("0.035");
  });

  test("T17: Peak/off-peak schedules & statutory holiday calendar on live DeepSeek deepseek-v4.1-flash", () => {
    const live = getLiveCatalog();
    const deepseek = live.tariffs.get("service:deepseek/api/platform#prices/deepseek-flash")!.data;
    const calendars = new Map([...live.calendars.entries()].map(([id, rec]) => [id, rec.data]));
    const usage = { input: 1_000_000, output: 1_000_000 };

    // 1. Beijing workday peak (Mon 2026-06-15 14:00+08:00) -> peak (10 CNY)
    const peak = evaluateTariff(deepseek, {
      currency: "CNY",
      processingScope: "cn",
      timestamp: "2026-06-15T14:00:00+08:00",
      usage,
      calendars,
    });
    expect(peak.status).toBe("priced");
    expect(peak.total).toBe("10");

    // 2. Beijing workday off-peak (Mon 2026-06-15 02:00+08:00) -> off-peak (5 CNY)
    const offPeak = evaluateTariff(deepseek, {
      currency: "CNY",
      processingScope: "cn",
      timestamp: "2026-06-15T02:00:00+08:00",
      usage,
      calendars,
    });
    expect(offPeak.status).toBe("priced");
    expect(offPeak.total).toBe("5");

    // 3. Statutory National Day holiday (Thu 2026-10-01 14:00+08:00) -> off-peak (5 CNY)
    const nationalDay = evaluateTariff(deepseek, {
      currency: "CNY",
      processingScope: "cn",
      timestamp: "2026-10-01T14:00:00+08:00",
      usage,
      calendars,
    });
    expect(nationalDay.status).toBe("priced");
    expect(nationalDay.total).toBe("5");

    // 4. Statutory makeup workday weekend (Sun 2026-01-04 14:00+08:00) with makeupWorkdaysAsWorkdays: false -> off-peak (5 CNY)
    const makeupSunday = evaluateTariff(deepseek, {
      currency: "CNY",
      processingScope: "cn",
      timestamp: "2026-01-04T14:00:00+08:00",
      usage,
      calendars,
    });
    expect(makeupSunday.status).toBe("priced");
    expect(makeupSunday.total).toBe("5");

    // 5. Post-2027 calendar expiry -> undecided (calendar_expired)
    const expired = evaluateTariff(deepseek, {
      currency: "CNY",
      processingScope: "cn",
      timestamp: "2028-03-15T14:00:00+08:00",
      usage,
      calendars,
    });
    expect(expired.status).toBe("undecided");
    expect(expired.reason).toBe("calendar_expired");
  });

  test("T18: Tariff coverage='complete' contiguity check & adjustment interaction policies (stack, exclusive, replace, unconfirmed)", () => {
    const live = getLiveCatalog();

    // 1. coverage: "complete" contiguity check rejects gaps & overlaps
    const gapDiags = validateVolumeBands(
      "vol",
      {
        kind: "volume",
        mode: "whole_request",
        basis: "input_tokens",
        affects: ["input"],
        bands: {
          b1: { gt: 0, lte: 32_000, input: "1" },
          b2: { gt: 64_000, lte: 128_000, input: "2" },
        },
      },
      "complete",
      "test.jsonc",
      "{}",
      "/quotes/USD/rules/vol",
    );
    expect(gapDiags.some((d) => d.ruleId === "PRICE_BAND_GAP")).toBe(true);

    const overlapDiags = validateVolumeBands(
      "vol",
      {
        kind: "volume",
        mode: "whole_request",
        basis: "input_tokens",
        affects: ["input"],
        bands: {
          b1: { gt: 0, lte: 50_000, input: "1" },
          b2: { gt: 40_000, lte: 100_000, input: "2" },
        },
      },
      "complete",
      "test.jsonc",
      "{}",
      "/quotes/USD/rules/vol",
    );
    expect(overlapDiags.some((d) => d.ruleId === "PRICE_OVERLAPPING_BANDS")).toBe(true);

    // 2. Live Anthropic claude-opus-5: stack (batch_api + us_data_residency) & exclusive (fast_mode vs batch_api)
    const opus5 = live.tariffs.get(
      "service:anthropic/anthropic/messages-api#prices/claude-opus-5",
    )!.data;
    const stacked = evaluateTariff(opus5, {
      currency: "USD",
      processingScope: "global_or_us_opt_in",
      usage: { input: 1_000_000, output: 1_000_000 },
      activeRules: ["batch_api", "us_data_residency"],
    });
    expect(stacked.status).toBe("priced");
    // (5 * 0.5 * 1.1) + (25 * 0.5 * 1.1) = 2.75 + 13.75 = 16.5
    expect(stacked.total).toBe("16.5");

    const anthropicExclusive = evaluateTariff(opus5, {
      currency: "USD",
      processingScope: "global_or_us_opt_in",
      usage: { input: 1_000_000, output: 1_000_000 },
      activeRules: ["fast_mode", "batch_api"],
    });
    expect(anthropicExclusive.status).toBe("error");
    expect(anthropicExclusive.reason).toContain("exclusive_rules_conflict");

    // 3. Live Bailian qwen3-vl-plus-global: exclusive (batch vs context_cache)
    const qwenGlobal = live.tariffs.get(
      "service:alibaba/bailian/dashscope#prices/qwen3-vl-plus-global",
    )!.data;
    const bailianExclusive = evaluateTariff(qwenGlobal, {
      currency: "CNY",
      processingScope: "global",
      usage: { input: 50_000, output: 10_000 },
      activeRules: ["batch", "context_cache"],
    });
    expect(bailianExclusive.status).toBe("error");
    expect(bailianExclusive.reason).toContain("exclusive_rules_conflict");

    // 4. Synthetic replace & unconfirmed policies
    const interactionTariff: Tariff = {
      offer: "interaction-test",
      target: "model:acme/m1",
      observedOn: "2026-01-01",
      unit: "per_M_tokens",
      quotes: {
        USD: {
          source: "source:acme/pricing",
          pricingStatus: "public",
          unit: "per_M_tokens",
          charges: { input: "10" },
          rules: {
            promo: {
              kind: "promotion",
              name: "Spring Promo",
              effect: "multiplier",
              affects: ["input"],
              multiplier: "0.8",
            },
            enterprise: {
              kind: "service_tier",
              tier: "enterprise",
              effect: "multiplier",
              affects: ["input"],
              multiplier: "0.5",
            },
            mystery: {
              kind: "service_tier",
              tier: "mystery",
              effect: "multiplier",
              affects: ["input"],
              multiplier: "0.9",
            },
          },
          combinations: [
            { kind: "replace", target: "promo", replacedBy: "enterprise" },
            {
              kind: "unconfirmed",
              members: ["enterprise", "mystery"],
              reason: "Vendor pricing docs do not state how enterprise and mystery interact",
            },
          ],
        },
      },
    };
    const replaced = evaluateTariff(interactionTariff, {
      currency: "USD",
      usage: { input: 1_000_000 },
      activeRules: ["promo", "enterprise"],
    });
    expect(replaced.status).toBe("priced");
    // enterprise replaces promo -> 10 * 0.5 = 5 (NOT 10 * 0.8 * 0.5 = 4)
    expect(replaced.total).toBe("5");

    const unconfirmed = evaluateTariff(interactionTariff, {
      currency: "USD",
      usage: { input: 1_000_000 },
      activeRules: ["enterprise", "mystery"],
    });
    expect(unconfirmed.status).toBe("undecided");
    expect(unconfirmed.reason).toContain("unconfirmed_combination");
  });

  test("T19: Pricing conflict window bounding preserves already-settled historical intervals", () => {
    const tEarly: Tariff = {
      offer: "m1-std",
      service: "service:acme/api/global",
      target: "model:acme/m1",
      observedOn: "2026-01-01",
      term: { kind: "effective", effectiveFrom: "2026-01-01", checkedAt: "2026-03-01" },
      quotes: {
        USD: {
          source: "source:acme/pricing",
          pricingStatus: "public",
          charges: { input: "1", output: "2" },
        },
      },
    };

    // Unbounded observed_snapshot price change discovered on 2026-05-01 without effectiveFrom
    const tObs: Tariff = {
      offer: "m1-std",
      service: "service:acme/api/global",
      target: "model:acme/m1",
      observedOn: "2026-05-01",
      term: { kind: "observed_snapshot", observedOn: "2026-05-01" },
      quotes: {
        USD: {
          source: "source:acme/pricing",
          pricingStatus: "public",
          charges: { input: "2", output: "4" },
        },
      },
    };

    const obsConflicts = detectPriceConflicts(
      [
        { id: "t-early", data: tEarly },
        { id: "t-obs", data: tObs },
      ],
      "USD",
    );
    expect(obsConflicts).toHaveLength(1);
    expect(obsConflicts[0]!.conflictKind).toBe("unbounded_observation_conflict");
    expect(obsConflicts[0]!.windowFrom).toBe("2026-03-01");
    expect(obsConflicts[0]!.windowUntil).toBe("2026-05-01");
    // Already-settled historical interval <= 2026-03-01 is strictly preserved!
    expect(obsConflicts[0]!.settledBefore).toBe("2026-03-01");

    // Overlapping effective intervals starting 2026-04-01 also preserve settled history before 2026-04-01
    const tOverlap: Tariff = {
      offer: "m1-std",
      service: "service:acme/api/global",
      target: "model:acme/m1",
      observedOn: "2026-04-01",
      term: { kind: "effective", effectiveFrom: "2026-04-01" },
      quotes: {
        USD: {
          source: "source:acme/pricing",
          pricingStatus: "public",
          charges: { input: "1.5", output: "3" },
        },
      },
    };
    const effConflicts = detectPriceConflicts(
      [
        { id: "t-early", data: tEarly },
        { id: "t-overlap", data: tOverlap },
      ],
      "USD",
    );
    expect(effConflicts).toHaveLength(1);
    expect(effConflicts[0]!.conflictKind).toBe("overlapping_effective");
    expect(effConflicts[0]!.windowFrom).toBe("2026-04-01");
    expect(effConflicts[0]!.settledBefore).toBe("2026-04-01");
  });

  test("T20: Benchmark separation, complete evaluation conditions, and rejection of self-reported vs independent/leaderboard conflation", () => {
    const live = getLiveCatalog();

    // 1. Live Anthropic Haiku 4.5 SWE-bench Verified complete conditions
    const swe = live.results.get(
      "result:anthropic/swebench-verified/claude-haiku-4-5-anthropic",
    )?.data;
    expect(swe).toBeDefined();
    expect(swe!.score.value).toBe("73.3");
    expect(swe!.score.sampleSize).toBe(500);
    expect(swe!.config.runs).toBe(50);
    expect(swe!.config.thinking).toBe(true);
    expect(swe!.config.maxTokens).toBe(128000);
    expect(swe!.config.toolsEnabled).toHaveLength(2);
    expect(swe!.reporterRelation).toBe("self_reported");
    expect(swe!.resultKind).toBe("benchmark_score");

    // 2. Live Anthropic Haiku 4.5 Terminal-Bench: 2 separate results (thinking OFF vs 32K thinking)
    const tbOff = live.results.get(
      "result:anthropic/terminal-bench/claude-haiku-4-5-no-thinking-anthropic",
    )?.data;
    const tb32k = live.results.get(
      "result:anthropic/terminal-bench/claude-haiku-4-5-thinking-32k-anthropic",
    )?.data;
    expect(tbOff).toBeDefined();
    expect(tb32k).toBeDefined();
    expect(tbOff!.score.value).toBe("40.21");
    expect(tbOff!.config.thinking).toBe(false);
    expect(tbOff!.config.runs).toBe(6);
    expect(tb32k!.score.value).toBe("41.75");
    expect(tb32k!.config.thinking).toBe(true);
    expect(tb32k!.config.runs).toBe(5);

    // 3. Rejection of lab-self-reported vs independent/leaderboard conflation
    const conflatedDir = createTempRegistry({
      ...makeBaseFixtures(),
      "org/arena/arena/org.jsonc": {
        name: "Public Arena Org",
        roles: ["benchmark_org"],
        description: GOOD_DESC,
        homepage: "https://arena.example",
        verifiedDomains: ["arena.example"],
      },
      "sources/arena/spec.jsonc": {
        id: "source:arena/spec",
        title: "Public Arena Methodology",
        url: "https://arena.example/methodology",
        kind: "benchmark_paper",
        publisher: "org:arena/arena",
        retrievedAt: "2026-01-01",
      },
      "models/acme/m1/model.jsonc": {
        name: "Acme M1",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        stage: "ga",
        release: { date: "2026-01-01", source: "source:acme/launch" },
        description: GOOD_DESC,
      },
      "benchmarks/arena/chat/benchmark.jsonc": {
        id: "benchmark:arena/chat",
        name: "Chat Arena",
        maintainer: "org:arena/arena",
        version: "2026.1",
        task: "chat",
        metric: "elo",
        unit: "elo",
        direction: "higher_is_better",
        kind: "arena",
        description: GOOD_DESC,
        sources: ["source:arena/spec"],
      },
      // Conflated result: lab (org:acme/acme) self-reporting its own model while claiming
      // reporterRelation: "third_party_independent" AND resultKind: "benchmark_score" on an "arena" benchmark!
      "benchmarks/arena/chat/results/conflated.jsonc": {
        benchmark: "benchmark:arena/chat",
        resultKind: "benchmark_score",
        reporterRelation: "third_party_independent",
        executor: "org:acme/acme",
        reporter: "org:acme/acme",
        method: "vendor_eval",
        target: { model: "model:acme/m1" },
        observedAt: "2026-02-01",
        config: { thinking: false },
        score: { value: "1450" },
        source: "source:acme/launch",
      },
    });
    const conflatedReport = validateRegistry(conflatedDir);
    expect(conflatedReport.diagnostics.filter((d) => d.ruleId.startsWith("SCHEMA_"))).toEqual([]);
    expect(conflatedReport.passed).toBe(false);
    expect(conflatedReport.errorCount).toBeGreaterThan(0);
  });

  test("T21: Bilingual descriptions & factFingerprint drift", () => {
    // 1. Live repo 100% pass (0 description errors)
    const live = getLiveCatalog();
    const liveDescDiags = validateDescriptions(live);
    expect(liveDescDiags.filter((d) => d.severity === "error")).toEqual([]);

    // 2. Missing locale rejected
    const missingLocale = validateEntityDescription({
      entityId: "model:acme/m1",
      file: "models/acme/m1/model.jsonc",
      raw: "{}",
      entityData: {},
      description: { en: GOOD_DESC.en },
      isFormalModel: true,
    });
    expect(missingLocale.some((d) => d.ruleId === "DESC_MISSING_LOCALE")).toBe(true);

    // 3. Identical zh-CN and en copy rejected
    const identical = validateEntityDescription({
      entityId: "model:acme/m1",
      file: "models/acme/m1/model.jsonc",
      raw: "{}",
      entityData: {},
      description: { "zh-CN": GOOD_DESC.en, en: GOOD_DESC.en },
      isFormalModel: true,
    });
    expect(identical.some((d) => d.ruleId === "DESC_IDENTICAL_BILINGUAL")).toBe(true);

    // 4. Forbidden price, benchmark score, and superlative terms rejected
    const banned = validateEntityDescription({
      entityId: "model:acme/m1",
      file: "models/acme/m1/model.jsonc",
      raw: "{}",
      entityData: {},
      description: {
        "zh-CN": "这是全球第一的通用模型，定价仅需 $3.00 / 1M tokens，在 SWE-bench 得分 85.2%。",
        en: "This is the world's best SOTA model priced at $3.00 per million tokens, scoring 85.2% on SWE-bench.",
      },
      isFormalModel: true,
    });
    expect(banned.some((d) => d.ruleId === "DESC_BANNED_SUPERLATIVE")).toBe(true);
    expect(banned.some((d) => d.ruleId === "DESC_BANNED_PRICE")).toBe(true);
    expect(banned.some((d) => d.ruleId === "DESC_BANNED_BENCHMARK")).toBe(true);

    // 5. descriptionBasis.factFingerprint drift warning when underlying fact changes
    const originalData = { limits: { maxInputTokens: 128000 } };
    const fp = computeFactFingerprint(originalData, ["/limits/maxInputTokens"]);
    const updatedData = { limits: { maxInputTokens: 256000 } };
    const driftDiags = validateEntityDescription({
      entityId: "model:acme/m1",
      file: "models/acme/m1/model.jsonc",
      raw: "{}",
      entityData: updatedData,
      description: GOOD_DESC,
      descriptionBasis: {
        "zh-CN": { factPaths: ["/limits/maxInputTokens"], factFingerprint: fp },
        en: { factPaths: ["/limits/maxInputTokens"], factFingerprint: fp },
      },
      isFormalModel: true,
    });
    const basisDrifts = driftDiags.filter((d) => d.ruleId === "DESC_BASIS_DRIFT");
    expect(basisDrifts.length).toBe(2);
    expect(basisDrifts.every((d) => d.message.includes("bilingual_review_required"))).toBe(true);
  });

  test("T22: Icon pipeline — deterministic check, strict XML allowlist, brand rights, and iconFallbackOrg provenance", async () => {
    // 1. Live repo: deterministic, redistributable open-licensed SVGs build cleanly with 0 unauthorized brand SVGs
    const liveCheck = await checkIcons({ rootDir: REPO_ROOT });
    expect(liveCheck.ok).toBe(true);
    expect(liveCheck.deterministic).toBe(true);
    expect(liveCheck.generatedFileCount).toBeGreaterThan(0);
    expect(liveCheck.violations).toEqual([]);
    for (const ent of Object.values(liveCheck.manifest.entities)) {
      for (const v of Object.values(ent.variants)) {
        if (v.status === "link_only" || v.status.startsWith("restricted_")) {
          expect(v.outputFile).toBeUndefined();
        }
      }
    }

    // 2. Fixtures repo: deterministic, 13 generated files covering mono/color/square-bg/custom + fallback provenance
    const fixtureCheck = await checkIcons({ rootDir: ICONS_FIXTURES_ROOT });
    expect(fixtureCheck.ok).toBe(true);
    expect(fixtureCheck.deterministic).toBe(true);
    expect(fixtureCheck.generatedFileCount).toBe(13);
    expect(fixtureCheck.violations).toEqual([]);

    const acmeVariants = fixtureCheck.manifest.entities["org:acme/acme"]!.variants;
    expect(acmeVariants.color?.status).toBe("ok");
    expect(acmeVariants.mono?.status).toBe("ok");
    expect(acmeVariants["square-bg"]?.status).toBe("ok");
    expect(acmeVariants.wordmark?.status).toBe("ok");

    // Verify iconFallbackOrg provenance on fixture entity using fallback
    const fallbackVariants = Object.values(fixtureCheck.manifest.entities).flatMap((e) =>
      Object.values(e.variants).filter((v) => v.provenance.resolution === "fallback"),
    );
    expect(fallbackVariants.length).toBeGreaterThan(0);

    // 3. Strict XML allowlist blocks <script>, <foreignObject>, external href="https://..."
    const scriptCheck = inspectAndSanitizeSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><script>alert(1)</script><rect width="24" height="24"/></svg>',
      { entityId: "org:test/test", variant: "color" },
    );
    expect(scriptCheck.violations.length).toBeGreaterThan(0);

    const foCheck = inspectAndSanitizeSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><foreignObject width="24" height="24"><div/></foreignObject></svg>',
      { entityId: "org:test/test", variant: "color" },
    );
    expect(foCheck.violations.length).toBeGreaterThan(0);

    const extHrefCheck = inspectAndSanitizeSvg(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><image href="https://evil.example/a.png" width="24" height="24"/></svg>',
      { entityId: "org:test/test", variant: "color" },
    );
    expect(extHrefCheck.violations.length).toBeGreaterThan(0);

    // 4. Invalid fixture suites fail cleanly for malicious SVG, linkOnly with SVG, circular fallback, & borrowed lab icons
    for (const badCase of [
      "malicious-svg",
      "link-only-with-svg",
      "circular-fallback",
      "provider-borrowed-lab",
    ]) {
      const badRes = await checkIcons({ rootDir: path.join(ICONS_INVALID_ROOT, badCase) });
      expect(badRes.ok).toBe(false);
      expect(badRes.violations.length).toBeGreaterThan(0);
    }
  });

  test("T23: CCHP Appendix A & B baseline verification — 327/327 paths, 154 charge keys, 243 pairs, 15 aliases, ROUND_HALF_EVEN, Frankfurt guard, 48/128 MiB bounds", () => {
    const compat = runCompatVerification(REPO_ROOT);
    expect(compat.ok).toBe(true);
    expect(compat.fieldMapping.ok).toBe(true);
    expect(compat.fieldMapping.expectedCount).toBe(327);
    expect(compat.fieldMapping.mappedCount).toBe(327);
    expect(compat.fieldMapping.missingFromMapping).toEqual([]);
    expect(compat.fieldMapping.extraInMapping).toEqual([]);

    const baseline = auditBaselineIntegrity();
    expect(baseline.ok).toBe(true);
    expect(baseline.counts.goStaticChargeKeys).toBe(154);
    expect(baseline.counts.goChargeUnitPairs).toBe(243);
    expect(baseline.counts.chargeAliases).toBe(15);

    // 1000x maps alias scale check (per_request -> per_k_calls: scale=1000 passes; scale=1 flags 1000x error)
    const mapsOk = auditAliasScale("maps", "google_maps_grounding", "per_request", 1000, "0.025");
    expect(mapsOk.ok).toBe(true);
    expect(mapsOk.expectedScale).toBe(1000);
    expect(mapsOk.convertedSampleUsd?.exact).toBe("25");

    const mapsWrong = auditAliasScale("maps", "google_maps_grounding", "per_request", 1);
    expect(mapsWrong.ok).toBe(false);
    expect(mapsWrong.conversionErrorFactor).toBe(1000);

    // 1e10 USD & 1e6 multiplier ROUND_HALF_EVEN (banker's rounding)
    const usdHalfEvenUp = auditDecimalPrecision("0.00000000015", "usd_price", { currency: "USD" });
    expect(usdHalfEvenUp.scale).toBe(10);
    expect(usdHalfEvenUp.rounded).toBe("0.0000000002");
    const usdHalfEvenDown = auditDecimalPrecision("0.00000000025", "usd_price", {
      currency: "USD",
    });
    expect(usdHalfEvenDown.rounded).toBe("0.0000000002");

    const multHalfEven = auditDecimalPrecision("1.1234565", "multiplier");
    expect(multHalfEven.scale).toBe(6);
    expect(multHalfEven.rounded).toBe("1.123456");

    // Frankfurt (provider, region, offering) collision guard
    const collision = detectVariantKeyCollisions([
      {
        provider: "alibaba/bailian",
        region: "eu-central-1",
        offering: "standard",
        processingScope: "global",
        label: "qwen3-vl-plus-global",
      },
      {
        provider: "alibaba/bailian",
        region: "eu-central-1",
        offering: "standard",
        processingScope: "eu_frankfurt",
        label: "qwen3-vl-plus-eu",
      },
    ]);
    expect(collision.ok).toBe(false);
    expect(collision.collisions).toHaveLength(1);

    const separated = detectVariantKeyCollisions([
      {
        provider: "alibaba/bailian",
        region: "eu-central-1",
        offering: "standard-global",
        processingScope: "global",
        label: "qwen3-vl-plus-global",
      },
      {
        provider: "alibaba/bailian",
        region: "eu-central-1",
        offering: "standard-eu",
        processingScope: "eu_frankfurt",
        label: "qwen3-vl-plus-eu",
      },
    ]);
    expect(separated.ok).toBe(true);

    // 48 MiB Website / 128 MiB Go capacity bounds
    const withinBounds = auditCapacityBounds({
      models: 20_000,
      tableBytes: 48 * 1024 * 1024,
    });
    expect(withinBounds.ok).toBe(true);

    const overWebsiteBound = auditCapacityBounds({
      models: 100,
      tableBytes: 48 * 1024 * 1024 + 1,
    });
    expect(overWebsiteBound.ok).toBe(false);
    expect(overWebsiteBound.websiteOk).toBe(false);
    expect(overWebsiteBound.goOk).toBe(true);

    const overGoBound = auditCapacityBounds({
      models: 100,
      tableBytes: 128 * 1024 * 1024 + 1,
    });
    expect(overGoBound.ok).toBe(false);
    expect(overGoBound.websiteOk).toBe(false);
    expect(overGoBound.goOk).toBe(false);
  });

  test("T24: Open-vocabulary evolution without blocking CCHP", () => {
    const dir = createTempRegistry({
      ...makeBaseFixtures(),
      "vocab/charge-keys/custom/quantum-compute-hour.jsonc": {
        domain: "charge-keys",
        key: "quantum-compute-hour",
        code: "quantum_compute_hour",
        name: { "zh-CN": "量子计算小时", en: "Quantum Compute Hour" },
        definition: {
          "zh-CN": "按量子协处理器独占小时计费的新增开放词表计费项。",
          en: "Open-vocabulary billing charge key metered per dedicated quantum co-processor hour.",
        },
        examples: ["120.00 USD per_hour for quantum_compute_hour"],
        applicableDomains: ["tariff"],
      },
      "vocab/tasks/custom/dna-folding.jsonc": {
        domain: "tasks",
        key: "dna-folding",
        code: "dna_folding",
        name: { "zh-CN": "核酸折叠预测", en: "DNA Folding Prediction" },
        definition: {
          "zh-CN": "面向生物分子结构预测的开放任务词条。",
          en: "Open-vocabulary task term for biomolecular structural folding prediction.",
        },
        examples: ["Predicting tertiary folding trajectories for synthetic nucleic acid chains"],
        applicableDomains: ["model"],
      },
    });

    // 1. Registry validation passes with zero errors
    const regReport = validateRegistry(dir);
    expect(regReport.passed).toBe(true);
    expect(regReport.errorCount).toBe(0);

    // 2. CCHP compat produces a non-blocking delta report classifying the new term as unmappedInCchpV1
    const vocabCompat = auditVocabCompatibility(dir);
    expect(vocabCompat.nonBlocking).toBe(true);
    expect(vocabCompat.parseErrors).toEqual([]);
    expect(vocabCompat.domains["charge-keys"].unmappedInCchpV1).toContain("quantum_compute_hour");

    const fullCompat = runCompatVerification(dir);
    expect(fullCompat.ok).toBe(true);
    expect(fullCompat.vocab.nonBlocking).toBe(true);
    expect(fullCompat.vocab.domains["charge-keys"].unmappedInCchpV1).toContain(
      "quantum_compute_hour",
    );
  });

  test("T25: Community derivative models (derivedFrom) — live Unsloth models pass; missing base model and lab impersonation fail", () => {
    const live = getLiveCatalog();

    // 1. Live Unsloth derivative models pass with independent publisher + traceable base model + model card
    for (const modelId of [
      "model:unsloth/llama-4-scout-17b-16e-instruct-gguf",
      "model:unsloth/llama-3-3-70b-instruct-gguf",
    ]) {
      const rec = live.models.get(modelId);
      expect(rec).toBeDefined();
      expect(rec!.data.publisher).toBe("org:unsloth/unsloth");
      expect(rec!.data.derivedFrom).toBeDefined();
      expect(rec!.data.derivedFrom!.length).toBeGreaterThan(0);
      const deriv = rec!.data.derivedFrom![0]!;
      expect(live.models.has(deriv.baseModel)).toBe(true);
      expect(deriv.modelCard.startsWith("https://")).toBe(true);
    }

    // 2. Synthetic missing base model fails validation
    const missingBaseDir = createTempRegistry({
      ...makeBaseFixtures(),
      "org/community/quant/org.jsonc": {
        name: "Quant Community",
        roles: ["community_author"],
        description: GOOD_DESC,
        homepage: "https://quant.example",
        verifiedDomains: ["quant.example", "huggingface.co"],
      },
      "sources/community/card.jsonc": {
        id: "source:community/card",
        title: "Quant Model Card",
        url: "https://huggingface.co/quant/missing-base-gguf",
        kind: "model_card",
        publisher: "org:community/quant",
        retrievedAt: "2026-03-01",
      },
      "families/community/quants/family.jsonc": {
        name: "Community Quants",
        publisher: "org:community/quant",
        description: GOOD_DESC,
      },
      "models/community/orphan-gguf/model.jsonc": {
        name: "Orphan GGUF",
        family: "family:community/quants",
        publisher: "org:community/quant",
        stage: "open_weights_only",
        release: { date: "2026-03-01", source: "source:community/card" },
        derivedFrom: [
          {
            baseModel: "model:acme/nonexistent-base",
            method: "quantization",
            author: "org:community/quant",
            license: "Apache-2.0",
            modelCard: "https://huggingface.co/quant/missing-base-gguf",
          },
        ],
        description: GOOD_DESC,
      },
    });
    const missingBaseReport = validateRegistry(missingBaseDir);
    expect(missingBaseReport.passed).toBe(false);
    expect(
      missingBaseReport.diagnostics.some(
        (d) => d.ruleId === "REF_UNRESOLVED" || d.ruleId === "AUTH_DERIVATIVE_UNTRACEABLE_BASE",
      ),
    ).toBe(true);

    // 3. Synthetic lab impersonation: community derivative falsely claiming base lab as publisher/family MUST fail
    const impersonationDir = createTempRegistry({
      ...makeBaseFixtures(),
      "org/community/quant/org.jsonc": {
        name: "Quant Community",
        roles: ["community_author"],
        description: GOOD_DESC,
        homepage: "https://quant.example",
        verifiedDomains: ["quant.example", "huggingface.co"],
      },
      "sources/community/card.jsonc": {
        id: "source:community/card",
        title: "Quant Model Card",
        url: "https://huggingface.co/quant/acme-base-gguf",
        kind: "model_card",
        publisher: "org:community/quant",
        retrievedAt: "2026-03-01",
      },
      "models/acme/base-open/model.jsonc": {
        name: "Acme Base Open",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        stage: "open_weights_only",
        release: { date: "2026-01-01", source: "source:acme/launch" },
        description: GOOD_DESC,
      },
      "models/community/acme-impostor-gguf/model.jsonc": {
        name: "Acme Base Open GGUF (Impostor)",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        stage: "open_weights_only",
        release: { date: "2026-03-01", source: "source:community/card" },
        derivedFrom: [
          {
            baseModel: "model:acme/base-open",
            method: "quantization",
            author: "org:community/quant",
            license: "Apache-2.0",
            modelCard: "https://huggingface.co/quant/acme-base-gguf",
          },
        ],
        description: GOOD_DESC,
      },
    });
    const impersonationReport = validateRegistry(impersonationDir);
    expect(impersonationReport.diagnostics.filter((d) => d.ruleId.startsWith("SCHEMA_"))).toEqual(
      [],
    );
    expect(impersonationReport.passed).toBe(false);
    expect(impersonationReport.errorCount).toBeGreaterThan(0);
  });

  test("T26: Coverage honesty — live labs >= 19, 0/0 -> N/A, inquiry_only tracked separately, never inflates to 100%", () => {
    const live = getLiveCatalog();
    const report = computeCoverageReport(live);

    expect(report.labs.length).toBeGreaterThanOrEqual(19);
    expect(report.labs).toHaveLength(live.coverages.size);
    expect(formatCoverageFraction(0, 0).percentage).toBe("N/A");

    // org:meta/meta has 0/0 pricing -> "N/A" (NEVER "100%")
    const meta = report.labs.find((l) => l.lab === "org:meta/meta");
    expect(meta).toBeDefined();
    expect(meta!.pricing.numerator).toBe(0);
    expect(meta!.pricing.denominator).toBe(0);
    expect(meta!.pricing.percentage).toBe("N/A");

    // inquiry_only tracked separately on anthropic & iflytek
    const anthropic = report.labs.find((l) => l.lab === "org:anthropic/anthropic");
    expect(anthropic).toBeDefined();
    expect(anthropic!.pricing.inquiryOnly).toBeGreaterThanOrEqual(1);

    const iflytek = report.labs.find((l) => l.lab === "org:iflytek/iflytek");
    expect(iflytek).toBeDefined();
    expect(iflytek!.pricing.inquiryOnly).toBeGreaterThanOrEqual(4);

    // Synthetic manifest: pending & inquiry_only never inflate percentage to 100%
    const dir = createTempRegistry({
      ...makeBaseFixtures(),
      "models/acme/m1/model.jsonc": {
        name: "Acme M1",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        stage: "ga",
        release: { date: "2026-01-01", source: "source:acme/launch" },
        description: GOOD_DESC,
      },
      "providers/acme/api/services/global/prices/m1.jsonc": {
        offer: "m1-std",
        service: "service:acme/api/global",
        target: "model:acme/m1",
        observedOn: "2026-01-01",
        quotes: {
          USD: {
            source: "source:acme/pricing",
            pricingStatus: "public",
            charges: { input: "1", output: "2" },
          },
        },
      },
      "coverage/acme/acme.jsonc": {
        lab: "org:acme/acme",
        group: "intl_frontier",
        baselineDate: "2026-06-01",
        scope: { includePreview: true },
        officialCatalogs: [
          {
            url: "https://docs.acme.ai/models",
            kind: "models_docs",
            checkedAt: "2026-06-01",
          },
        ],
        models: [
          { officialName: "Acme M1", modelRef: "model:acme/m1", status: "covered" },
          { officialName: "Acme M2", status: "pending" },
        ],
        pricingUnits: [
          {
            unit: "m1-std",
            serviceRef: "service:acme/api/global",
            tariffOffer: "m1-std",
            status: "covered",
          },
          { unit: "m2-std", status: "pending" },
          { unit: "enterprise-custom", status: "inquiry_only" },
        ],
      },
    });
    const synthCov = computeCoverageReport(loadRegistry(dir, { includeCoverage: true }));
    const acmeLab = synthCov.labs[0]!;
    expect(acmeLab.models.numerator).toBe(1);
    expect(acmeLab.models.denominator).toBe(2);
    expect(acmeLab.models.percentage).toBe("50%");
    expect(acmeLab.pricing.numerator).toBe(1);
    expect(acmeLab.pricing.denominator).toBe(2);
    expect(acmeLab.pricing.percentage).toBe("50%");
    expect(acmeLab.pricing.inquiryOnly).toBe(1);
  });

  test("T27: Governance & trust policy — scoped trusted-Agent allowed on data, blocked on protected paths, self-declared trusted:true blocked", () => {
    const live = getLiveCatalog();
    const policy = live.trustPolicy?.data;
    expect(policy).toBeDefined();

    // 1. Scoped trusted-Agent allowed to direct-write data files
    const allowData = evaluateTrustPolicy(policy!, {
      principal: "agent:cch-hq-registry-bot",
      writeMode: "direct",
      operation: "update",
      changedFiles: [
        "models/anthropic/claude-opus-5-6/model.jsonc",
        "providers/deepseek/deepseek/services/api/prices/deepseek-v4.1-flash.jsonc",
      ],
    });
    expect(allowData.allowed).toBe(true);
    expect(allowData.violations).toEqual([]);

    // 2. Scoped trusted-Agent blocked on schemas/**, rules/**, governance/**, .github/**
    for (const protectedFile of [
      "schemas/entities/model.ts",
      "rules/pricing.ts",
      "governance/trust-policy.jsonc",
      ".github/workflows/ci.yml",
    ]) {
      const blocked = evaluateTrustPolicy(policy!, {
        principal: "agent:cch-hq-registry-bot",
        writeMode: "direct",
        operation: "update",
        changedFiles: [protectedFile],
      });
      expect(blocked.allowed).toBe(false);
      expect(blocked.violations.length).toBeGreaterThan(0);
    }

    // 3. Community / unknown principal blocked from direct writes
    const communityDirect = evaluateTrustPolicy(policy!, {
      principal: "random-external-contributor",
      writeMode: "direct",
      operation: "update",
      changedFiles: ["models/anthropic/claude-opus-5-6/model.jsonc"],
    });
    expect(communityDirect.allowed).toBe(false);
    expect(communityDirect.violations.some((v) => v.ruleId === "TRUST_DIRECT_WRITE_DENIED")).toBe(
      true,
    );

    // 4. Self-declared `trusted: true` in PR / entity data files is strictly rejected
    const dir = createTempRegistry({
      ...makeBaseFixtures(),
      "models/acme/self-trusted/model.jsonc": {
        name: "Self Trusted",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        trusted: true,
        release: { date: "2026-01-01", source: "source:acme/launch" },
        description: GOOD_DESC,
      },
    });
    const report = validateRegistry(dir);
    expect(report.passed).toBe(false);
    expect(report.diagnostics.some((d) => d.ruleId === "TRUST_SELF_DECLARED_FORBIDDEN")).toBe(true);
  });

  test("T28: Bitemporal history replay & CLI smoke", () => {
    // 1. Live history/models/** replay matches current source (replay === current)
    const live = getLiveCatalog();
    expect(live.histories.size).toBeGreaterThan(0);
    const liveHistoryDiags = validateHistory(live);
    expect(liveHistoryDiags.filter((d) => d.severity === "error")).toEqual([]);

    // 2. Synthetic bitemporal time-travel (asOf, knownAt): initial -> errata retraction -> restoration
    const actor = { id: "agent:test", role: "trusted_agent" as const };
    const entries: History[] = [
      {
        changeId: "chg-1-initial",
        subject: "model:acme/m1",
        subjectPath: "models/acme/m1/model.jsonc",
        revision: "r1",
        changeKind: "initial_record",
        recordedAt: "2026-01-10T00:00:00Z",
        effective: { kind: "effective", from: "2026-01-01" },
        actor,
        reason: "Initial record",
        sources: ["source:acme/launch"],
        patches: [
          { op: "add", path: "/name", newValue: "M1" },
          { op: "add", path: "/limits", newValue: { maxInputTokens: 128000 } },
        ],
      },
      {
        changeId: "chg-2-wrong-update",
        subject: "model:acme/m1",
        subjectPath: "models/acme/m1/model.jsonc",
        revision: "r2",
        previousRevision: "r1",
        changeKind: "fact_update",
        recordedAt: "2026-02-01T00:00:00Z",
        effective: { kind: "effective", from: "2026-02-01" },
        actor,
        reason: "Mistaken context window update",
        sources: ["source:acme/launch"],
        patches: [
          { op: "replace", path: "/limits/maxInputTokens", oldValue: 128000, newValue: 999999 },
        ],
      },
      {
        changeId: "chg-3-retract-wrong",
        subject: "model:acme/m1",
        subjectPath: "models/acme/m1/model.jsonc",
        revision: "r3",
        previousRevision: "r2",
        changeKind: "retraction",
        recordedAt: "2026-02-05T00:00:00Z",
        effective: { kind: "effective", from: "2026-02-01" },
        actor,
        reason: "Retract mistaken context window update",
        retracts: "chg-2-wrong-update",
        sources: ["source:acme/launch"],
        patches: [
          { op: "replace", path: "/limits/maxInputTokens", oldValue: 999999, newValue: 128000 },
        ],
      },
      {
        changeId: "chg-4-restore",
        subject: "model:acme/m1",
        subjectPath: "models/acme/m1/model.jsonc",
        revision: "r4",
        previousRevision: "r3",
        changeKind: "retraction",
        recordedAt: "2026-02-10T00:00:00Z",
        effective: { kind: "effective", from: "2026-02-01" },
        actor,
        reason: "Restore update after confirming official spec",
        retracts: "chg-3-retract-wrong",
        sources: ["source:acme/launch"],
        patches: [
          { op: "replace", path: "/limits/maxInputTokens", oldValue: 128000, newValue: 999999 },
        ],
      },
    ];

    // Before retraction was known (knownAt 2026-02-03): mistaken value 999999 was visible
    const atFeb3 = replayHistory(entries, {
      asOf: "2026-02-02T00:00:00Z",
      knownAt: "2026-02-03T00:00:00Z",
      initialState: {},
    });
    expect((atFeb3.state as { limits: { maxInputTokens: number } }).limits.maxInputTokens).toBe(
      999999,
    );

    // After retraction known (knownAt 2026-02-06): mistaken update retracted -> 128000 restored
    const atFeb6 = replayHistory(entries, {
      asOf: "2026-02-02T00:00:00Z",
      knownAt: "2026-02-06T00:00:00Z",
      initialState: {},
    });
    expect((atFeb6.state as { limits: { maxInputTokens: number } }).limits.maxInputTokens).toBe(
      128000,
    );
    expect(atFeb6.retractedChangeIds).toContain("chg-2-wrong-update");

    // After retraction-of-retraction (knownAt 2026-02-12): chg-2 restored -> 999999 active again
    const atFeb12 = replayHistory(entries, {
      asOf: "2026-02-02T00:00:00Z",
      knownAt: "2026-02-12T00:00:00Z",
      initialState: {},
    });
    expect((atFeb12.state as { limits: { maxInputTokens: number } }).limits.maxInputTokens).toBe(
      999999,
    );

    // 3. CLI smoke: find, impact, check, history replay, coverage ALL exit 0
    const cliFind = runCli(["find", "claude-opus-5-6", "--root", REPO_ROOT]);
    expect(cliFind.exitCode).toBe(0);
    expect(cliFind.stdout).toContain("claude-opus-5-6");

    const cliImpact = runCli(["impact", "model:anthropic/claude-opus-5-6", "--root", REPO_ROOT]);
    expect(cliImpact.exitCode).toBe(0);
    expect(cliImpact.stdout.length).toBeGreaterThan(0);

    const cliCheck = runCli(["check", "--root", REPO_ROOT]);
    expect(cliCheck.exitCode).toBe(0);
    expect(cliCheck.stdout).toContain("PASS:");

    const cliReplay = runCli([
      "history",
      "replay",
      "model:anthropic/claude-opus-5-6",
      "--root",
      REPO_ROOT,
    ]);
    expect(cliReplay.exitCode).toBe(0);
    expect(cliReplay.stdout).toContain("model:anthropic/claude-opus-5-6");

    const cliCoverage = runCli(["coverage", "--root", REPO_ROOT]);
    expect(cliCoverage.exitCode).toBe(0);
    expect(cliCoverage.stdout).toContain(`Total (${live.coverages.size} labs)`);
  }, 300_000);
});
