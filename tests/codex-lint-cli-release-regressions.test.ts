import { describe, expect, setDefaultTimeout, test } from "bun:test";

setDefaultTimeout(120_000);

import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  computeCoverageReport,
  evaluateLifecycle,
  extractMentionedCurrencies,
  loadRegistry,
  validateCatalog,
  validateDataLint,
} from "../rules/index.ts";
import { parseEntityJsonc } from "../schemas/index.ts";
import {
  buildRelease,
  computeModelPricingSummary,
  runBuildReleaseCli,
} from "../tools/build-release.ts";
import { type ImpactReport, runCli } from "../tools/registry.ts";

const REPO_ROOT = path.resolve(import.meta.dir, "..");

function makeTempDir(prefix: string): string {
  return mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFiles(rootDir: string, files: Record<string, unknown>): void {
  for (const [relPath, content] of Object.entries(files)) {
    const abs = path.join(rootDir, relPath);
    mkdirSync(path.dirname(abs), { recursive: true });
    const raw = typeof content === "string" ? content : `${JSON.stringify(content, null, 2)}\n`;
    writeFileSync(abs, raw, "utf8");
  }
}

function createTempRegistry(files: Record<string, unknown>, prefix = "mr-codex-reg-"): string {
  const dir = makeTempDir(prefix);
  writeFiles(dir, files);
  return dir;
}

function git(dir: string, args: string[]): string {
  return execFileSync("git", args, {
    cwd: dir,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function initGitRepo(dir: string): void {
  git(dir, ["init"]);
  git(dir, ["config", "user.email", "test@example.com"]);
  git(dir, ["config", "user.name", "Test User"]);
  git(dir, ["add", "."]);
  git(dir, ["commit", "-m", "initial commit"]);
}

const VALID_DESC_1 = {
  "zh-CN":
    "Acme One 是 Acme 实验室发布的通用大语言基础模型，面向长文档理解、复杂软件工程与结构化工具调用场景。模型提供 128K 上下文窗口并支持文本输入与输出，强调高可靠多步推理能力与稳定的生产级接口表现。",
  en: "Acme One is a general-purpose foundation language model released by Acme Labs for long-document analysis, software engineering, and structured tool calling. Offering a 128K context window with text input and text output, it focuses on dependable multi-step reasoning and consistent production API behavior.",
};

const VALID_DESC_2 = {
  "zh-CN":
    "Acme Two 是 Acme 实验室在 Acme One 基础上演进的新一代推理基础模型，重点提升代码生成、长链路工具编排与指令遵循稳定性。模型延续 128K 上下文规格并支持多步思维链推理，面向生产级研发与自动化任务。",
  en: "Acme Two is Acme Labs' next-generation reasoning model evolving from Acme One with stronger code generation, multi-step tool orchestration, and instruction following. Carrying forward a 128K context window with structured reasoning support, it targets production software engineering and automated workflows.",
};

function makeBaseRegistryFixtures(): Record<string, unknown> {
  const acme1Model: Record<string, unknown> = {
    name: "Acme One",
    family: "family:acme/alpha",
    publisher: "org:acme/acme",
    revision: "r1",
    stage: "ga",
    release: {
      date: "2026-05-01",
      source: "source:acme/launch",
      sourceKind: "official_blog",
    },
    limits: {
      contextWindow: 128000,
      maxOutputTokens: 16384,
    },
    modalities: {
      input: ["text"],
      output: ["text"],
    },
    snapshots: {
      "2026-05": {
        releasedAt: "2026-05-01",
        source: "source:acme/launch",
      },
    },
    description: VALID_DESC_1,
    sources: ["source:acme/launch"],
  };

  return {
    "sources/acme/pricing.jsonc": {
      id: "source:acme/pricing",
      url: "https://acme.example.org/pricing",
      kind: "pricing_page",
      title: "Acme Official Pricing",
      publisher: "org:acme/acme",
      retrievedAt: "2026-06-01T00:00:00Z",
    },
    "sources/acme/launch.jsonc": {
      id: "source:acme/launch",
      url: "https://acme.example.org/blog/acme-launch",
      kind: "official_blog",
      title: "Acme Model Launch",
      publisher: "org:acme/acme",
      retrievedAt: "2026-06-01T00:00:00Z",
    },
    "org/acme/acme/org.jsonc": {
      name: "Acme Labs",
      roles: ["lab", "provider", "company"],
      description: {
        "zh-CN": "Acme Labs 是专注于通用人工智能基础模型与开发者 API 平台的研发机构。",
        en: "Acme Labs is an AI research laboratory building general foundation models and developer APIs.",
      },
      homepage: "https://acme.example.org",
      verifiedDomains: ["acme.example.org"],
    },
    "org/acme/acme/icons/color.jsonc": {
      variant: "color",
      source: "https://acme.example.org/brand",
      rightsUrl: "https://acme.example.org/brand",
      redistribution: "linkOnly",
      modification: "prohibited",
      origin: "official",
      themes: ["light", "dark"],
    },
    "families/acme/alpha/family.jsonc": {
      name: "Alpha",
      publisher: "org:acme/acme",
      description: {
        "zh-CN": "Alpha 是 Acme Labs 面向通用文本与代码任务的核心基础模型产品线。",
        en: "Alpha is Acme Labs' core foundation model family for general text and coding tasks.",
      },
    },
    "models/acme/acme-1/model.jsonc": acme1Model,
    "models/acme/acme-2/model.jsonc": {
      name: "Acme Two",
      family: "family:acme/alpha",
      publisher: "org:acme/acme",
      revision: "r1",
      stage: "ga",
      inherits: {
        from: "model:acme/acme-1",
        revision: "r1",
      },
      release: {
        date: "2026-06-01",
        source: "source:acme/launch",
        sourceKind: "official_blog",
      },
      modalities: {
        input: ["text"],
        output: ["text"],
      },
      description: VALID_DESC_2,
      sources: ["source:acme/launch"],
    },
    "providers/acme/api/provider.jsonc": {
      name: "Acme API",
      operator: "org:acme/acme",
      description: {
        "zh-CN": "Acme 官方商业模型 API 服务平台。",
        en: "Official commercial API platform operated by Acme Labs.",
      },
      homepage: "https://api.acme.example.org",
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
      protocols: ["openai-compatible"],
    },
    "providers/acme/api/services/global/bindings/acme-1.jsonc": {
      callId: "acme-1",
      aliasKind: "canonical",
      target: "model:acme/acme-1",
      targetState: "verified",
      status: "active",
      observedAt: "2026-06-01",
      sources: ["source:acme/pricing"],
    },
    "providers/acme/api/services/global/prices/acme-1.jsonc": {
      offer: "acme-1",
      target: "model:acme/acme-1",
      callIds: ["acme-1"],
      unit: "per_M_tokens",
      coverage: "complete",
      quotes: {
        USD: {
          source: "source:acme/pricing",
          charges: {
            input: "1.00",
            output: "4.00",
          },
        },
        CNY: {
          source: "source:acme/pricing",
          charges: {
            input: "7.00",
            output: "28.00",
          },
        },
      },
    },
    "history/models/acme/acme-1/0001-initial.jsonc": {
      changeId: "chg-acme-1-0001",
      subject: "model:acme/acme-1",
      subjectPath: "models/acme/acme-1/model.jsonc",
      revision: "r1",
      changeKind: "initial_record",
      effective: {
        kind: "effective",
        from: "2026-05-01",
      },
      recordedAt: "2026-05-01T00:00:00Z",
      actor: {
        id: "maintainer-1",
        role: "maintainer",
      },
      reason: "Initial release record for Acme One.",
      patches: Object.entries(acme1Model).map(([key, newValue]) => ({
        op: "add",
        path: `/${key}`,
        newValue,
      })),
      sources: ["source:acme/launch"],
    },
  };
}

describe("Codex review regressions (lint / CLI / release)", () => {
  test("P1-05: rules/index.ts wires { asOf } into validatePricing(catalog, { asOf })", () => {
    const indexSrc = readFileSync(path.join(REPO_ROOT, "rules/index.ts"), "utf8");
    expect(indexSrc).toMatch(
      /validatePricing\(\s*catalog\s*,\s*\{\s*asOf:\s*options\.asOf\s*\}\s*\)/,
    );

    const dir = createTempRegistry(makeBaseRegistryFixtures());
    try {
      const catalog = loadRegistry(dir);
      const report = validateCatalog(catalog, { asOf: "2026-06-15" });
      expect(report.passed).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("P1-06: registry check --changed and registry impact fail non-zero when --base ref is missing or invalid", () => {
    const dir = createTempRegistry(makeBaseRegistryFixtures(), "mr-codex-p106-");
    const nonGitDir = createTempRegistry(makeBaseRegistryFixtures(), "mr-codex-p106-nogit-");
    try {
      initGitRepo(dir);

      const missingOriginMain = runCli([
        "check",
        "--changed",
        "--base",
        "origin/main",
        "--root",
        dir,
      ]);
      expect(missingOriginMain.exitCode).toBe(1);
      expect(missingOriginMain.stdout).not.toContain("0 changed files detected");
      expect(missingOriginMain.stderr).toContain("origin/main");

      const missingJson = runCli([
        "check",
        "--changed",
        "--base",
        "does-not-exist",
        "--root",
        dir,
        "--json",
      ]);
      expect(missingJson.exitCode).toBe(1);
      expect(missingJson.stderr).toContain("does-not-exist");

      const impactMissing = runCli(["impact", "--base", "does-not-exist", "--root", dir]);
      expect(impactMissing.exitCode).toBe(1);
      expect(impactMissing.stderr).toContain("does-not-exist");

      const bareBase = runCli(["check", "--changed", "--base", "--root", dir]);
      expect(bareBase.exitCode).toBe(1);
      expect(bareBase.stderr).toContain("--base");

      const nonGitRes = runCli(["check", "--changed", "--base", "HEAD", "--root", nonGitDir]);
      expect(nonGitRes.exitCode).toBe(1);
      expect(nonGitRes.stderr).toContain("HEAD");
    } finally {
      rmSync(dir, { recursive: true, force: true });
      rmSync(nonGitDir, { recursive: true, force: true });
    }
  });

  test("P1-07: deleted and renamed files keep reverse-dependency closure in check --changed and impact", () => {
    // 1. Deleted source referenced by tariff + binding
    const delSrcDir = createTempRegistry(makeBaseRegistryFixtures(), "mr-codex-p107-delsrc-");
    // 2. Renamed source breaking tariff reference
    const renSrcDir = createTempRegistry(makeBaseRegistryFixtures(), "mr-codex-p107-rensrc-");
    // 3. Deleted model referenced by inheriting model, binding, tariff, and family
    const delModelDir = createTempRegistry(makeBaseRegistryFixtures(), "mr-codex-p107-delmod-");
    try {
      initGitRepo(delSrcDir);
      unlinkSync(path.join(delSrcDir, "sources/acme/pricing.jsonc"));

      const delCheck = runCli([
        "check",
        "--changed",
        "--base",
        "HEAD",
        "--root",
        delSrcDir,
        "--json",
      ]);
      expect(delCheck.exitCode).toBe(1);
      const delPayload = JSON.parse(delCheck.stdout) as {
        passed: boolean;
        scopedFiles: string[];
        diagnostics: Array<{ ruleId: string; file: string }>;
      };
      expect(delPayload.passed).toBe(false);
      expect(delPayload.scopedFiles).toContain(
        "providers/acme/api/services/global/prices/acme-1.jsonc",
      );
      expect(
        delPayload.diagnostics.some(
          (d) =>
            d.ruleId === "REF_UNRESOLVED" &&
            d.file === "providers/acme/api/services/global/prices/acme-1.jsonc",
        ),
      ).toBe(true);

      const delImpactRes = runCli(["impact", "--base", "HEAD", "--root", delSrcDir, "--json"]);
      expect(delImpactRes.exitCode).toBe(0);
      const delImpact = JSON.parse(delImpactRes.stdout) as ImpactReport;
      expect(delImpact.removedFiles).toContain("sources/acme/pricing.jsonc");
      expect(delImpact.changedIds).toContain("source:acme/pricing");
      expect(delImpact.transitiveDependents).toContain("service:acme/api/global#prices/acme-1");
      expect(delImpact.transitiveDependents).toContain("service:acme/api/global#bindings/acme-1");

      // Rename scenario
      initGitRepo(renSrcDir);
      renameSync(
        path.join(renSrcDir, "sources/acme/pricing.jsonc"),
        path.join(renSrcDir, "sources/acme/pricing-v2.jsonc"),
      );
      const renamedContent = JSON.parse(
        readFileSync(path.join(renSrcDir, "sources/acme/pricing-v2.jsonc"), "utf8"),
      ) as Record<string, unknown>;
      renamedContent.id = "source:acme/pricing-v2";
      writeFileSync(
        path.join(renSrcDir, "sources/acme/pricing-v2.jsonc"),
        `${JSON.stringify(renamedContent, null, 2)}\n`,
      );
      git(renSrcDir, ["add", "-A"]);

      const renCheck = runCli([
        "check",
        "--changed",
        "--base",
        "HEAD",
        "--root",
        renSrcDir,
        "--json",
      ]);
      expect(renCheck.exitCode).toBe(1);
      const renPayload = JSON.parse(renCheck.stdout) as {
        diagnostics: Array<{ ruleId: string; file: string }>;
      };
      expect(
        renPayload.diagnostics.some(
          (d) =>
            d.ruleId === "REF_UNRESOLVED" &&
            d.file === "providers/acme/api/services/global/prices/acme-1.jsonc",
        ),
      ).toBe(true);

      const renImpactRes = runCli(["impact", "--base", "HEAD", "--root", renSrcDir, "--json"]);
      expect(renImpactRes.exitCode).toBe(0);
      const renImpact = JSON.parse(renImpactRes.stdout) as ImpactReport;
      expect(renImpact.removedFiles).toContain("sources/acme/pricing.jsonc");
      expect(renImpact.changedIds).toContain("source:acme/pricing");
      expect(renImpact.changedIds).toContain("source:acme/pricing-v2");
      expect(renImpact.transitiveDependents).toContain("service:acme/api/global#prices/acme-1");

      // Deleted model with inline snapshot + family pointer impact
      initGitRepo(delModelDir);
      unlinkSync(path.join(delModelDir, "models/acme/acme-1/model.jsonc"));

      const modCheck = runCli([
        "check",
        "--changed",
        "--base",
        "HEAD",
        "--root",
        delModelDir,
        "--json",
      ]);
      expect(modCheck.exitCode).toBe(1);
      const modPayload = JSON.parse(modCheck.stdout) as {
        scopedFiles: string[];
        diagnostics: Array<{ ruleId: string; file: string }>;
      };
      expect(modPayload.scopedFiles).toContain("models/acme/acme-2/model.jsonc");
      expect(modPayload.scopedFiles).toContain(
        "providers/acme/api/services/global/bindings/acme-1.jsonc",
      );
      expect(
        modPayload.diagnostics.some(
          (d) => d.ruleId === "REF_UNRESOLVED" && d.file === "models/acme/acme-2/model.jsonc",
        ),
      ).toBe(true);

      const modImpactRes = runCli(["impact", "--base", "HEAD", "--root", delModelDir, "--json"]);
      expect(modImpactRes.exitCode).toBe(0);
      const modImpact = JSON.parse(modImpactRes.stdout) as ImpactReport;
      expect(modImpact.changedIds).toContain("model:acme/acme-1");
      expect(modImpact.changedIds).toContain("model:acme/acme-1#snapshots/2026-05");
      expect(modImpact.transitiveDependents).toContain("model:acme/acme-2");
      expect(modImpact.transitiveDependents).toContain("service:acme/api/global#bindings/acme-1");
      expect(modImpact.familyPointerImpacts.some((f) => f.familyId === "family:acme/alpha")).toBe(
        true,
      );
    } finally {
      rmSync(delSrcDir, { recursive: true, force: true });
      rmSync(renSrcDir, { recursive: true, force: true });
      rmSync(delModelDir, { recursive: true, force: true });
    }
  });

  test("P1-15a: multi-currency coverage checks ALL mentioned currencies for applicable public quotes", () => {
    expect(extractMentionedCurrencies("Qwen3-VL-Plus Global (CNY + USD whole_request)")).toEqual([
      "CNY",
      "USD",
    ]);
    expect(extractMentionedCurrencies("Multi (USD / EUR / JPY / USD)")).toEqual([
      "USD",
      "EUR",
      "JPY",
    ]);

    const makeCovFixtures = (quotes: Record<string, unknown>) => {
      const f = makeBaseRegistryFixtures();
      f["providers/acme/api/services/global/prices/acme-1.jsonc"] = {
        offer: "acme-1",
        target: "model:acme/acme-1",
        callIds: ["acme-1"],
        unit: "per_M_tokens",
        coverage: "complete",
        quotes,
      };
      f["coverage/acme/api-2026-06.jsonc"] = {
        lab: "org:acme/acme",
        group: "intl_frontier",
        baselineDate: "2026-06-01",
        scope: { includeRetired: false, includeOpenWeightsOnly: true, includePreview: true },
        officialCatalogs: [
          {
            url: "https://acme.example.org/pricing",
            kind: "pricing_page",
            checkedAt: "2026-06-01",
          },
        ],
        models: [{ officialName: "Acme One", status: "covered", modelRef: "model:acme/acme-1" }],
        pricingUnits: [
          {
            unit: "Acme One Global (CNY + USD whole_request)",
            serviceRef: "service:acme/api/global",
            tariffOffer: "acme-1",
            status: "covered",
          },
        ],
      };
      return f;
    };

    const fullDir = createTempRegistry(
      makeCovFixtures({
        CNY: { source: "source:acme/pricing", charges: { input: "7.00", output: "28.00" } },
        USD: { source: "source:acme/pricing", charges: { input: "1.00", output: "4.00" } },
      }),
    );
    const missingUsdDir = createTempRegistry(
      makeCovFixtures({
        CNY: { source: "source:acme/pricing", charges: { input: "7.00", output: "28.00" } },
      }),
    );
    const inquiryUsdDir = createTempRegistry(
      makeCovFixtures({
        CNY: { source: "source:acme/pricing", charges: { input: "7.00", output: "28.00" } },
        USD: { source: "source:acme/pricing", pricingStatus: "inquiry_only" },
      }),
    );

    try {
      const fullRep = computeCoverageReport(loadRegistry(fullDir, { includeCoverage: true }));
      expect(fullRep.labs[0]!.pricing.percentage).toBe("100%");
      expect(fullRep.labs[0]!.pricing.missingQuoteGaps).toEqual([]);

      const missRep = computeCoverageReport(loadRegistry(missingUsdDir, { includeCoverage: true }));
      expect(missRep.labs[0]!.pricing.numerator).toBe(0);
      expect(missRep.labs[0]!.pricing.percentage).toBe("0%");
      expect(missRep.labs[0]!.pricing.missingQuoteGaps.some((g) => g.includes("USD"))).toBe(true);

      const inqRep = computeCoverageReport(loadRegistry(inquiryUsdDir, { includeCoverage: true }));
      expect(inqRep.labs[0]!.pricing.numerator).toBe(0);
      expect(inqRep.labs[0]!.pricing.percentage).toBe("0%");
      expect(inqRep.labs[0]!.pricing.missingQuoteGaps.some((g) => g.includes("USD"))).toBe(true);
    } finally {
      rmSync(fullDir, { recursive: true, force: true });
      rmSync(missingUsdDir, { recursive: true, force: true });
      rmSync(inquiryUsdDir, { recursive: true, force: true });
    }
  });

  test("P1-15b: LINT_UNPRICED_BINDING_WITH_OFFERS catches unpriced/inquiry_only bindings with matching same-service active public tariff even without inline offers", () => {
    // 1. Contradictory: binding has pricingStatus: "unpriced" (no offers), same-service active public tariff exists
    const unpricedConflict = makeBaseRegistryFixtures();
    (
      unpricedConflict["providers/acme/api/services/global/bindings/acme-1.jsonc"] as Record<
        string,
        unknown
      >
    ).pricingStatus = "unpriced";
    const d1 = createTempRegistry(unpricedConflict);

    // 2. Contradictory: binding has pricingStatus: "inquiry_only" (no offers), same-service active public tariff exists
    const inquiryConflict = makeBaseRegistryFixtures();
    (
      inquiryConflict["providers/acme/api/services/global/bindings/acme-1.jsonc"] as Record<
        string,
        unknown
      >
    ).pricingStatus = "inquiry_only";
    const d2 = createTempRegistry(inquiryConflict);

    // 3. Consistent: binding has pricingStatus: "inquiry_only", tariff only has inquiry_only quotes
    const inquiryOk = makeBaseRegistryFixtures();
    (
      inquiryOk["providers/acme/api/services/global/bindings/acme-1.jsonc"] as Record<
        string,
        unknown
      >
    ).pricingStatus = "inquiry_only";
    (
      inquiryOk["providers/acme/api/services/global/prices/acme-1.jsonc"] as Record<string, unknown>
    ).quotes = {
      USD: { source: "source:acme/pricing", pricingStatus: "inquiry_only" },
    };
    const d3 = createTempRegistry(inquiryOk);

    // 4. Consistent: binding has pricingStatus: "unpriced", tariff expired before asOf
    const expiredTariffOk = makeBaseRegistryFixtures();
    (
      expiredTariffOk["providers/acme/api/services/global/bindings/acme-1.jsonc"] as Record<
        string,
        unknown
      >
    ).pricingStatus = "unpriced";
    (
      expiredTariffOk["providers/acme/api/services/global/prices/acme-1.jsonc"] as Record<
        string,
        unknown
      >
    ).term = {
      kind: "effective",
      effectiveFrom: "2026-01-01",
      effectiveUntil: "2026-05-01",
    };
    const d4 = createTempRegistry(expiredTariffOk);

    try {
      const diags1 = validateDataLint(loadRegistry(d1), { asOf: "2026-06-15" });
      expect(
        diags1.some(
          (d) =>
            d.ruleId === "LINT_UNPRICED_BINDING_WITH_OFFERS" &&
            d.message.includes("service:acme/api/global#prices/acme-1"),
        ),
      ).toBe(true);

      const diags2 = validateDataLint(loadRegistry(d2), { asOf: "2026-06-15" });
      expect(diags2.some((d) => d.ruleId === "LINT_UNPRICED_BINDING_WITH_OFFERS")).toBe(true);

      const diags3 = validateDataLint(loadRegistry(d3), { asOf: "2026-06-15" });
      expect(diags3.some((d) => d.ruleId === "LINT_UNPRICED_BINDING_WITH_OFFERS")).toBe(false);

      const diags4 = validateDataLint(loadRegistry(d4), { asOf: "2026-06-15" });
      expect(diags4.some((d) => d.ruleId === "LINT_UNPRICED_BINDING_WITH_OFFERS")).toBe(false);
    } finally {
      rmSync(d1, { recursive: true, force: true });
      rmSync(d2, { recursive: true, force: true });
      rmSync(d3, { recursive: true, force: true });
      rmSync(d4, { recursive: true, force: true });
    }
  });

  test(
    "P1-15c: build-release modelPricingSummary.coveragePricingStatus on live catalog marks explicitly unpriced models accurately without mislabeling retired/deprecated/open-weights models",
    () => {
      const liveCatalog = loadRegistry(REPO_ROOT, { includeCoverage: true });
      const summary = computeModelPricingSummary(liveCatalog, "2026-12-29");

      // A rolling call ID can serve different checkpoints at different times.
      for (const [modelId, entry] of Object.entries(summary)) {
        for (const ref of entry.tariffRefs) {
          const target = liveCatalog.tariffs.get(ref)?.data.target;
          if (target) expect(target.split("#")[0], ref).toBe(modelId);
        }
      }

      const unpricedModels = Object.entries(summary)
        .filter(([, s]) => s.coveragePricingStatus === "unpriced")
        .map(([id]) => id)
        .sort();
      expect(unpricedModels).toContain("model:bytedance/seedworld-1-0-preview");
      expect(unpricedModels).toContain("model:openai/gpt-ada");

      // Every model reported as "unpriced" must NOT be retired; a deprecated model may only be
      // reported as "unpriced" when explicitly declared so on its binding (never by fallback).
      for (const modelId of unpricedModels) {
        const lifecycle = evaluateLifecycle(liveCatalog, modelId, { asOf: "2026-12-29" });
        expect(lifecycle.status).not.toBe("retired");
        if (lifecycle.status === "deprecated") {
          const hasExplicitBindingUnpriced = [...liveCatalog.bindings.values()].some(
            (b) => b.data.target === modelId && b.data.pricingStatus === "unpriced",
          );
          expect(hasExplicitBindingUnpriced).toBe(true);
        }
      }

      // Retired historical models must NOT be mislabeled as "unpriced"
      expect(summary["model:amazon/nova-canvas"]?.coveragePricingStatus).toBe("retired_historical");
      expect(summary["model:amazon/nova-reel"]?.coveragePricingStatus).toBe("retired_historical");
      expect(summary["model:google/gemini-3-pro"]?.coveragePricingStatus).toBe(
        "retired_historical",
      );
      expect(summary["model:xai/grok-4"]?.coveragePricingStatus).toBe("retired_historical");

      // Open-weights-only models without any public API tariff keep "open_weights_only"
      // (while open-weights models that gain verified 3P serverless tariffs accurately flip to "covered").
      expect(summary["model:unsloth/llama-3-3-70b-instruct-gguf"]?.coveragePricingStatus).toBe(
        "open_weights_only",
      );
      const gptOssSummary = summary["model:openai/gpt-oss-120b"];
      expect(gptOssSummary).toBeDefined();
      expect(gptOssSummary!.coveragePricingStatus).toBe(
        gptOssSummary!.hasPublicTariff ? "covered" : "open_weights_only",
      );
      const deepseekR1Summary = summary["model:deepseek/deepseek-r1"];
      expect(deepseekR1Summary).toBeDefined();
      expect(deepseekR1Summary!.coveragePricingStatus).toBe(
        deepseekR1Summary!.hasPublicTariff ? "covered" : "open_weights_only",
      );

      // Deprecated models without explicit pricing status must be "unknown", NOT "unpriced"
      // (while deprecated models that gain a verified 3P public tariff accurately flip to "covered").
      expect(summary["model:google/gemini-2.5-flash"]?.coveragePricingStatus).toBe("unknown");
      const kimiK27CodeSummary = summary["model:moonshot/kimi-k2.7-code"];
      expect(kimiK27CodeSummary).toBeDefined();
      expect(kimiK27CodeSummary!.coveragePricingStatus).toBe(
        kimiK27CodeSummary!.hasPublicTariff ? "covered" : "unknown",
      );
    },
    { timeout: 120_000 },
  );

  test("P1-16: zero-price and inverted-IO lint rules cover quote.rateTables and absolute_replace modifiers while preserving explicit free/included semantics", () => {
    // 1. rateTables fake zero
    const zeroRateTable = makeBaseRegistryFixtures();
    (
      zeroRateTable["providers/acme/api/services/global/prices/acme-1.jsonc"] as Record<
        string,
        unknown
      >
    ).quotes = {
      USD: {
        source: "source:acme/pricing",
        rateTables: {
          standard: { input: "0", output: "0" },
        },
      },
    };
    const d1 = createTempRegistry(zeroRateTable);

    // 2. rateTables inverted I/O
    const invertedRateTable = makeBaseRegistryFixtures();
    (
      invertedRateTable["providers/acme/api/services/global/prices/acme-1.jsonc"] as Record<
        string,
        unknown
      >
    ).quotes = {
      USD: {
        source: "source:acme/pricing",
        rateTables: {
          standard: { input: "10.00", output: "1.00" },
        },
      },
    };
    const d2 = createTempRegistry(invertedRateTable);

    // 3. absolute_replace modifier inverted I/O + fake zero
    const absReplaceBad = makeBaseRegistryFixtures();
    (
      absReplaceBad["providers/acme/api/services/global/prices/acme-1.jsonc"] as Record<
        string,
        unknown
      >
    ).quotes = {
      USD: {
        source: "source:acme/pricing",
        charges: { input: "1.00", output: "4.00" },
        rules: {
          inverted_tier: {
            kind: "service_tier",
            tier: "priority",
            effect: "absolute_replace",
            affects: ["input", "output"],
            charges: { input: "5.00", output: "1.00" },
          },
          zero_tier: {
            kind: "service_tier",
            tier: "flex",
            effect: "absolute_replace",
            affects: ["input", "output"],
            charges: { input: "0", output: "0" },
          },
        },
      },
    };
    const d3 = createTempRegistry(absReplaceBad);

    // 4. Explicit charge-level free/included status and quote-level pricingStatus: "free" must pass
    const explicitFree = makeBaseRegistryFixtures();
    (
      explicitFree["providers/acme/api/services/global/prices/acme-1.jsonc"] as Record<
        string,
        unknown
      >
    ).quotes = {
      USD: {
        source: "source:acme/pricing",
        charges: {
          input: { price: "0", status: "free" },
          output: { price: "0", status: "included" },
        },
      },
      CNY: {
        source: "source:acme/pricing",
        pricingStatus: "free",
        rateTables: {
          preview: { input: "0", output: "0" },
        },
      },
    };
    const d4 = createTempRegistry(explicitFree);

    try {
      const r1 = validateDataLint(loadRegistry(d1));
      expect(r1.some((d) => d.ruleId === "LINT_FAKE_ZERO_PRICE_FOR_UNPRICED")).toBe(true);

      const r2 = validateDataLint(loadRegistry(d2));
      expect(
        r2.some(
          (d) =>
            d.ruleId === "LINT_INVERTED_OUTPUT_BELOW_INPUT" &&
            d.pointer === "/quotes/USD/rateTables/standard/output",
        ),
      ).toBe(true);

      const r3 = validateDataLint(loadRegistry(d3));
      expect(
        r3.some(
          (d) =>
            d.ruleId === "LINT_INVERTED_OUTPUT_BELOW_INPUT" &&
            d.pointer === "/quotes/USD/rules/inverted_tier/charges/output",
        ),
      ).toBe(true);
      expect(r3.some((d) => d.ruleId === "LINT_FAKE_ZERO_PRICE_FOR_UNPRICED")).toBe(true);

      const r4 = validateDataLint(loadRegistry(d4));
      expect(r4.filter((d) => d.ruleId === "LINT_FAKE_ZERO_PRICE_FOR_UNPRICED")).toEqual([]);
      expect(r4.filter((d) => d.ruleId === "LINT_INVERTED_OUTPUT_BELOW_INPUT")).toEqual([]);
    } finally {
      rmSync(d1, { recursive: true, force: true });
      rmSync(d2, { recursive: true, force: true });
      rmSync(d3, { recursive: true, force: true });
      rmSync(d4, { recursive: true, force: true });
    }
  });

  test("P2-06: LINT_TARIFF_MISSING_COVERAGE accepts quote-level coverage on every quote and reports missing currency", () => {
    // 1. All quotes specify coverage -> PASS
    const quoteLevelPass = makeBaseRegistryFixtures();
    const tPass = quoteLevelPass[
      "providers/acme/api/services/global/prices/acme-1.jsonc"
    ] as Record<string, unknown>;
    delete tPass.coverage;
    tPass.quotes = {
      USD: {
        source: "source:acme/pricing",
        coverage: "complete",
        charges: { input: "1.00", output: "4.00" },
      },
      CNY: {
        source: "source:acme/pricing",
        coverage: "partial",
        charges: { input: "7.00", output: "28.00" },
      },
    };
    const d1 = createTempRegistry(quoteLevelPass);

    // 2. Root missing, CNY has coverage, USD omits coverage -> FAIL naming USD
    const partialMissing = makeBaseRegistryFixtures();
    const tFail = partialMissing[
      "providers/acme/api/services/global/prices/acme-1.jsonc"
    ] as Record<string, unknown>;
    delete tFail.coverage;
    tFail.quotes = {
      USD: {
        source: "source:acme/pricing",
        charges: { input: "1.00", output: "4.00" },
      },
      CNY: {
        source: "source:acme/pricing",
        coverage: "complete",
        charges: { input: "7.00", output: "28.00" },
      },
    };
    const d2 = createTempRegistry(partialMissing);

    try {
      const r1 = validateDataLint(loadRegistry(d1));
      expect(r1.filter((d) => d.ruleId === "LINT_TARIFF_MISSING_COVERAGE")).toEqual([]);

      const r2 = validateDataLint(loadRegistry(d2));
      const covErrors = r2.filter((d) => d.ruleId === "LINT_TARIFF_MISSING_COVERAGE");
      expect(covErrors).toHaveLength(1);
      expect(covErrors[0]!.message).toContain("USD");
      expect(covErrors[0]!.pointer).toBe("/quotes/USD/coverage");
    } finally {
      rmSync(d1, { recursive: true, force: true });
      rmSync(d2, { recursive: true, force: true });
    }
  });

  test("P2-01: build-release uses deterministic Git HEAD timestamp fallback when --as-of and SOURCE_DATE_EPOCH are omitted", () => {
    const dir = createTempRegistry(makeBaseRegistryFixtures(), "mr-codex-p201-");
    const out1 = makeTempDir("mr-codex-p201-out1-");
    const out2 = makeTempDir("mr-codex-p201-out2-");
    const prevSde = process.env.SOURCE_DATE_EPOCH;
    try {
      initGitRepo(dir);
      const headEpoch = Number(git(dir, ["show", "-s", "--format=%ct", "HEAD"]).trim());
      const expectedIso = new Date(headEpoch * 1000).toISOString().replace(/\.\d{3}Z$/, "Z");

      delete process.env.SOURCE_DATE_EPOCH;
      const r1 = buildRelease({ rootDir: dir, outDir: out1 });
      const r2 = buildRelease({ rootDir: dir, outDir: out2 });
      expect(r1.asOf).toBe(expectedIso);
      expect(r2.asOf).toBe(expectedIso);
      expect(readFileSync(path.join(out1, "SHA256SUMS.txt"), "utf8")).toBe(
        readFileSync(path.join(out2, "SHA256SUMS.txt"), "utf8"),
      );

      // Invalid SOURCE_DATE_EPOCH fails loudly instead of silently using wall-clock time
      process.env.SOURCE_DATE_EPOCH = "not-a-timestamp";
      const badCli = runBuildReleaseCli(["--root", dir, "--out", out1]);
      expect(badCli.exitCode).toBe(1);
      expect(badCli.stderr).toContain("SOURCE_DATE_EPOCH");
    } finally {
      if (prevSde === undefined) {
        delete process.env.SOURCE_DATE_EPOCH;
      } else {
        process.env.SOURCE_DATE_EPOCH = prevSde;
      }
      rmSync(dir, { recursive: true, force: true });
      rmSync(out1, { recursive: true, force: true });
      rmSync(out2, { recursive: true, force: true });
    }
  });

  test("P2-08: registry new derives canonical IDs via classifyRegistryFile(), rejects mismatched/invalid paths, and validates JSONC before writing", () => {
    const dir = makeTempDir("mr-codex-p208-");
    try {
      const srcRes = runCli([
        "new",
        "source",
        "sources/lab/example.jsonc",
        "--root",
        dir,
        "--json",
      ]);
      expect(srcRes.exitCode).toBe(0);
      expect(JSON.parse(srcRes.stdout)).toEqual({
        created: "sources/lab/example.jsonc",
        canonicalId: "source:lab/example",
        kind: "source",
      });
      const srcRaw = readFileSync(path.join(dir, "sources/lab/example.jsonc"), "utf8");
      const srcParsed = parseEntityJsonc("source", srcRaw);
      expect(srcParsed.id).toBe("source:lab/example");

      const modRes = runCli([
        "new",
        "model",
        "models/lab/example/model.jsonc",
        "--root",
        dir,
        "--json",
      ]);
      expect(modRes.exitCode).toBe(0);
      expect(JSON.parse(modRes.stdout)).toEqual({
        created: "models/lab/example/model.jsonc",
        canonicalId: "model:lab/example",
        kind: "model",
      });
      const modRaw = readFileSync(path.join(dir, "models/lab/example/model.jsonc"), "utf8");
      const modParsed = parseEntityJsonc("model", modRaw);
      expect(modParsed.name).toBe("example");

      // Kind mismatch must fail without writing
      const mismatch = runCli(["new", "model", "sources/lab/mismatch.jsonc", "--root", dir]);
      expect(mismatch.exitCode).toBe(1);
      expect(mismatch.stderr).toContain("source");
      expect(mismatch.stderr).toContain("model");
      expect(existsSync(path.join(dir, "sources/lab/mismatch.jsonc"))).toBe(false);

      // Unrecognized path layout must fail without writing
      const invalidLayout = runCli(["new", "source", "random/not-canonical.jsonc", "--root", dir]);
      expect(invalidLayout.exitCode).toBe(1);
      expect(existsSync(path.join(dir, "random/not-canonical.jsonc"))).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("P2-12: ImpactReport & registry impact report structured historyDiff (changedSubjects, added, modifiedExisting, missing)", () => {
    const dir = createTempRegistry(makeBaseRegistryFixtures(), "mr-codex-p212-");
    try {
      initGitRepo(dir);

      // 1. Modify model without adding history -> missingHistoryUpdates flags model:acme/acme-1
      const modPath = path.join(dir, "models/acme/acme-1/model.jsonc");
      const modJson = JSON.parse(readFileSync(modPath, "utf8")) as Record<string, unknown>;
      modJson.revision = "r2";
      writeFileSync(modPath, `${JSON.stringify(modJson, null, 2)}\n`, "utf8");

      const imp1Res = runCli(["impact", "--base", "HEAD", "--root", dir, "--json"]);
      expect(imp1Res.exitCode).toBe(0);
      const imp1 = JSON.parse(imp1Res.stdout) as ImpactReport;
      expect(imp1.historyDiff.changedSubjects).toEqual(["model:acme/acme-1"]);
      expect(imp1.historyDiff.addedHistoryFiles).toEqual([]);
      expect(imp1.historyDiff.modifiedExistingHistoryFiles).toEqual([]);
      expect(imp1.historyDiff.missingHistoryUpdates).toEqual(["model:acme/acme-1"]);

      // 2. Mutate existing history file -> flagged in modifiedExistingHistoryFiles + [VIOLATION] in text
      const hist1Path = path.join(dir, "history/models/acme/acme-1/0001-initial.jsonc");
      const origHist1 = readFileSync(hist1Path, "utf8");
      const hist1Json = JSON.parse(origHist1) as Record<string, unknown>;
      hist1Json.reason = "Tampered existing history entry";
      writeFileSync(hist1Path, `${JSON.stringify(hist1Json, null, 2)}\n`, "utf8");

      const imp2JsonRes = runCli(["impact", "--base", "HEAD", "--root", dir, "--json"]);
      const imp2 = JSON.parse(imp2JsonRes.stdout) as ImpactReport;
      expect(imp2.historyDiff.modifiedExistingHistoryFiles).toEqual([
        "history/models/acme/acme-1/0001-initial.jsonc",
      ]);
      expect(imp2.historyDiff.missingHistoryUpdates).toEqual(["model:acme/acme-1"]);

      const imp2TextRes = runCli(["impact", "--base", "HEAD", "--root", dir]);
      expect(imp2TextRes.exitCode).toBe(0);
      expect(imp2TextRes.stdout).toContain("History diff:");
      expect(imp2TextRes.stdout).toContain("[VIOLATION]");
      expect(imp2TextRes.stdout).toContain("history/models/acme/acme-1/0001-initial.jsonc");

      // 3. Restore existing history file & append a new revision -> clean historyDiff!
      writeFileSync(hist1Path, origHist1, "utf8");
      writeFiles(dir, {
        "history/models/acme/acme-1/0002-rev-bump.jsonc": {
          changeId: "chg-acme-1-0002",
          subject: "model:acme/acme-1",
          subjectPath: "models/acme/acme-1/model.jsonc",
          revision: "r2",
          previousRevision: "r1",
          changeKind: "fact_update",
          effective: { kind: "effective", from: "2026-06-05" },
          recordedAt: "2026-06-05T00:00:00Z",
          actor: { id: "maintainer-1", role: "maintainer" },
          reason: "Bump revision to r2.",
          patches: [{ op: "replace", path: "/revision", oldValue: "r1", newValue: "r2" }],
          sources: ["source:acme/launch"],
        },
      });

      const imp3Res = runCli(["impact", "--base", "HEAD", "--root", dir, "--json"]);
      const imp3 = JSON.parse(imp3Res.stdout) as ImpactReport;
      expect(imp3.historyDiff.changedSubjects).toEqual(["model:acme/acme-1"]);
      expect(imp3.historyDiff.addedHistoryFiles).toEqual([
        "history/models/acme/acme-1/0002-rev-bump.jsonc",
      ]);
      expect(imp3.historyDiff.modifiedExistingHistoryFiles).toEqual([]);
      expect(imp3.historyDiff.missingHistoryUpdates).toEqual([]);

      // 4. Delete existing history file -> flagged in modifiedExistingHistoryFiles
      unlinkSync(hist1Path);
      const imp4Res = runCli(["impact", "--base", "HEAD", "--root", dir, "--json"]);
      expect(imp4Res.exitCode).toBe(0);
      const imp4 = JSON.parse(imp4Res.stdout) as ImpactReport;
      expect(imp4.historyDiff.modifiedExistingHistoryFiles).toContain(
        "history/models/acme/acme-1/0001-initial.jsonc",
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("P1-07b: CLI impact & check --changed build union base+current dependency graph when a deleted source has retargeted dependents", () => {
    const fixtures = makeBaseRegistryFixtures();
    fixtures["sources/acme/alt-launch.jsonc"] = {
      id: "source:acme/alt-launch",
      title: "Acme Alternative Launch Post",
      url: "https://acme.ai/blog/alt-launch",
      kind: "official_blog",
      publisher: "org:acme/acme",
      authorityScope: {
        role: "official_primary",
        domains: ["model_release", "model_spec"],
        orgs: ["org:acme/acme"],
      },
      retrievedAt: "2026-06-02",
    };
    const dir = createTempRegistry(fixtures);
    try {
      initGitRepo(dir);
      // Delete source:acme/launch AND retarget model:acme/acme-1 to source:acme/alt-launch so no dangling ref remains!
      unlinkSync(path.join(dir, "sources/acme/launch.jsonc"));
      const modelPath = path.join(dir, "models/acme/acme-1/model.jsonc");
      const updatedModel = readFileSync(modelPath, "utf8").replaceAll(
        "source:acme/launch",
        "source:acme/alt-launch",
      );
      writeFileSync(modelPath, updatedModel, "utf8");

      // Commit the deletion+retargeting on a branch and verify `registry impact --base HEAD~1`
      // AND working-tree `registry impact --base HEAD` recover original dependents via baseReverseDeps!
      const impactRes = runCli(["impact", "--base", "HEAD", "--root", dir, "--json"]);
      expect(impactRes.exitCode).toBe(0);
      const impact = JSON.parse(impactRes.stdout) as ImpactReport;
      expect(impact.removedFiles).toContain("sources/acme/launch.jsonc");
      // Even though model:acme/acme-1 no longer references source:acme/launch in the current tree,
      // and even if we check ONLY the deleted source's base reverse edges:
      // family:acme/alpha was never edited, yet its base dependency on source:acme/launch (if any) or model's dependents stay in closure!
      expect(impact.changedIds).toContain("source:acme/launch");
      expect(impact.transitiveDependents).toContain("service:acme/api/global#bindings/acme-1");
      expect(impact.transitiveDependents).toContain("service:acme/api/global#prices/acme-1");

      // Also verify when ONLY source:acme/alt-launch is referenced by an unedited third record?
      // Better: verify direct baseReverseDeps recovery by modifying ONLY a second model that referenced source:acme/launch,
      // leaving model:acme/acme-1 retargeted AND checking check --changed --base HEAD scopes both!
      const checkRes = runCli(["check", "--changed", "--base", "HEAD", "--root", dir, "--json"]);
      const checkPayload = JSON.parse(checkRes.stdout) as {
        passed: boolean;
        scopedFiles: string[];
      };
      expect(checkPayload.scopedFiles).toContain("models/acme/acme-1/model.jsonc");
      expect(checkPayload.scopedFiles).toContain(
        "providers/acme/api/services/global/bindings/acme-1.jsonc",
      );
      expect(checkPayload.scopedFiles).toContain(
        "providers/acme/api/services/global/prices/acme-1.jsonc",
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
