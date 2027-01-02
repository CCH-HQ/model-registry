import { describe, expect, setDefaultTimeout, test } from "bun:test";

setDefaultTimeout(360_000);

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadRegistry, validateCatalog } from "../rules/index.ts";
import { SCHEMA_NAMES } from "../schemas/index.ts";
import {
  buildOfficialOnlyCatalog,
  buildOfficialSnapshot,
  buildRelease,
  isCommunityDerivativeModel,
  isOpenSourceModel,
  isResellerService,
  RELEASE_ENTITY_KINDS,
  RELEASE_FORMAT_VERSION,
  type ReleaseManifest,
  type ReleaseSnapshot,
  runBuildReleaseCli,
} from "../tools/build-release.ts";

const REPO_ROOT = path.resolve(import.meta.dir, "..");

function makeTempDir(prefix: string): string {
  return mkdtempSync(path.join(os.tmpdir(), prefix));
}

function sha256File(filePath: string): string {
  return createHash("sha256").update(readFileSync(filePath)).digest("hex");
}

function writeJsonc(filePath: string, data: unknown): void {
  mkdirSync(path.dirname(filePath), { recursive: true });
  writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

/** Build a minimal, schema-valid synthetic catalog fixture including unpriced preview models (`gpt-ada` & `seedworld-1-0-preview`). */
function createSyntheticUnpricedFixture(): string {
  const root = makeTempDir("mr-release-unpriced-");

  // Sources
  writeJsonc(path.join(root, "sources/openai/gpt-ada-launch.jsonc"), {
    id: "source:openai/gpt-ada-launch",
    url: "https://openai.com/index/gpt-ada-preview/",
    kind: "official_blog",
    title: "OpenAI GPT-Ada Research Preview Announcement",
    publisher: "org:openai/openai",
    retrievedAt: "2026-12-20",
    authorityScope: ["models"],
    language: "en",
  });
  writeJsonc(path.join(root, "sources/openai/gpt-5-pricing.jsonc"), {
    id: "source:openai/gpt-5-pricing",
    url: "https://openai.com/api/pricing/",
    kind: "pricing_page",
    title: "OpenAI API Pricing",
    publisher: "org:openai/openai",
    retrievedAt: "2026-12-20",
    authorityScope: ["models", "pricing"],
    language: "en",
  });
  writeJsonc(path.join(root, "sources/bytedance/seedworld-preview.jsonc"), {
    id: "source:bytedance/seedworld-preview",
    url: "https://seed.bytedance.com/en/blog/seedworld-1-0-preview",
    kind: "official_blog",
    title: "ByteDance SeedWorld 1.0 Preview",
    publisher: "org:bytedance/seed",
    retrievedAt: "2026-12-20",
    authorityScope: ["models", "pricing"],
    language: "en",
  });

  // Orgs
  writeJsonc(path.join(root, "org/openai/openai/org.jsonc"), {
    name: "OpenAI",
    roles: ["lab", "provider", "company"],
    description: {
      "zh-CN":
        "OpenAI 是总部位于美国旧金山的前沿人工智能研究实验室与商业 API 服务提供商，研发并运营 GPT 系列通用推理与多模态基础模型。",
      en: "OpenAI is a San Francisco-based frontier artificial intelligence research laboratory and commercial API provider developing the GPT foundation model series.",
    },
    homepage: "https://openai.com/",
    country: "US",
    sources: ["source:openai/gpt-5-pricing"],
  });
  writeJsonc(path.join(root, "org/openai/openai/icons/color.jsonc"), {
    variant: "color",
    source: "https://openai.com/brand",
    rightsUrl: "https://openai.com/brand",
    redistribution: "linkOnly",
    modification: "prohibited",
    origin: "official",
    themes: ["light", "dark"],
  });
  writeJsonc(path.join(root, "org/bytedance/seed/org.jsonc"), {
    name: "ByteDance Seed",
    roles: ["lab", "provider", "company"],
    description: {
      "zh-CN":
        "ByteDance Seed 是字节跳动旗下基础模型研究团队，负责研发豆包、Seed 与 SeedWorld 系列多模态与世界建模基础模型，并通过火山引擎方舟对外开放 API 服务。",
      en: "ByteDance Seed is ByteDance's foundation model research team developing the Doubao, Seed, and SeedWorld multimodal and world-modeling series served via Volcengine Ark.",
    },
    homepage: "https://seed.bytedance.com/",
    country: "CN",
    sources: ["source:bytedance/seedworld-preview"],
  });
  writeJsonc(path.join(root, "org/bytedance/seed/icons/color.jsonc"), {
    variant: "color",
    source: "https://seed.bytedance.com/",
    rightsUrl: "https://seed.bytedance.com/",
    redistribution: "linkOnly",
    modification: "prohibited",
    origin: "official",
    themes: ["light", "dark"],
  });

  // Families
  writeJsonc(path.join(root, "families/openai/gpt/family.jsonc"), {
    name: "GPT",
    publisher: "org:openai/openai",
    description: {
      "zh-CN":
        "GPT 是 OpenAI 面向通用语言理解、软件工程、多步推理与多模态交互的核心基础模型产品线，覆盖正式商业模型与早期研究预览版本。",
      en: "GPT is OpenAI's primary foundation model lineage spanning general language understanding, software engineering, multi-step reasoning, and early research preview releases.",
    },
    positioning: ["flagship", "reasoning"],
    pointerScope: "subtree",
    sources: ["source:openai/gpt-5-pricing"],
  });
  writeJsonc(path.join(root, "families/bytedance/seedworld/family.jsonc"), {
    name: "SeedWorld",
    publisher: "org:bytedance/seed",
    description: {
      "zh-CN":
        "SeedWorld 是 ByteDance Seed 推出的交互式多模态世界模型产品线，面向文本、图像与视频联合理解及可控环境生成任务。",
      en: "SeedWorld is ByteDance Seed's interactive multimodal world-model family designed for joint text, image, and video understanding alongside controllable environment generation.",
    },
    positioning: ["multimodal"],
    pointerScope: "subtree",
    sources: ["source:bytedance/seedworld-preview"],
  });

  // Priced model: openai/gpt-5
  writeJsonc(path.join(root, "models/openai/gpt-5/model.jsonc"), {
    name: "GPT-5",
    family: "family:openai/gpt",
    publisher: "org:openai/openai",
    tasks: ["text-generation", "code", "reasoning"],
    positioning: ["flagship", "reasoning"],
    stage: "ga",
    release: {
      date: "2026-08-01",
      dateStatus: "confirmed",
      source: "source:openai/gpt-5-pricing",
      sourceKind: "official_blog",
    },
    architecture: {
      openWeights: false,
    },
    limits: {
      contextWindow: 400000,
      maxOutputTokens: 128000,
    },
    modalities: {
      input: ["text", "image"],
      output: ["text"],
    },
    description: {
      "zh-CN":
        "GPT-5 是 OpenAI 于 2026 年 8 月 1 日正式发布的 GPT 系列通用与推理旗舰模型，承接上一代通用模型定位并面向生产级软件开发、复杂文档分析与多模态理解场景。该闭源模型支持 400K token 上下文窗口与最高 128K 输出上限，兼容文本与图像输入，适合长链路任务编排、结构化工具调用与高可靠企业级自动化工作流。",
      en: "GPT-5 is OpenAI's general-purpose flagship reasoning model in the GPT family, released on August 1, 2026 as the production successor for software engineering, complex document synthesis, and multimodal analysis. Offered as a proprietary model with a 400,000-token context window and 128,000-token maximum output limit, it accepts text and image inputs while focusing on reliable multi-step problem solving, structured tool use, and sustained enterprise automation workflows.",
    },
    sources: ["source:openai/gpt-5-pricing"],
  });

  // Unpriced preview model 1: openai/gpt-ada
  writeJsonc(path.join(root, "models/openai/gpt-ada/model.jsonc"), {
    name: "GPT-Ada",
    family: "family:openai/gpt",
    publisher: "org:openai/openai",
    tasks: ["text-generation", "reasoning"],
    positioning: ["reasoning"],
    stage: "preview",
    release: {
      date: "2026-12-15",
      dateStatus: "confirmed",
      source: "source:openai/gpt-ada-launch",
      sourceKind: "official_blog",
    },
    architecture: {
      openWeights: false,
    },
    modalities: {
      input: ["text"],
      output: ["text"],
    },
    description: {
      "zh-CN":
        "GPT-Ada 是 OpenAI 于 2026 年 12 月 15 日公布的 GPT 系列早期研究预览模型，定位面向前沿科学推导与形式化验证场景的定向评估版本，区别于常规通用旗舰模型。该闭源预览版本目前仅披露核心文本推理能力与安全评测信息，尚未公开完整上下文规格参数与公开 API 调用配置，适合持续跟踪前沿研究进展与评测动态。",
      en: "GPT-Ada is an early research preview model in OpenAI's GPT family announced on December 15, 2026 for targeted evaluation across scientific reasoning and formal verification tasks, distinct from general-purpose production flagship models. Offered as a proprietary preview release with text input and text output, its official announcement focuses on research capabilities and safety evaluations without publishing full context limits or general developer endpoint specifications yet.",
    },
    sources: ["source:openai/gpt-ada-launch"],
  });

  // Unpriced preview model 2: bytedance/seedworld-1-0-preview
  writeJsonc(path.join(root, "models/bytedance/seedworld-1-0-preview/model.jsonc"), {
    name: "SeedWorld 1.0 Preview",
    family: "family:bytedance/seedworld",
    publisher: "org:bytedance/seed",
    tasks: ["video-generation", "image-understanding"],
    positioning: ["multimodal"],
    stage: "preview",
    release: {
      date: "2026-12-18",
      dateStatus: "confirmed",
      source: "source:bytedance/seedworld-preview",
      sourceKind: "official_blog",
    },
    architecture: {
      openWeights: false,
    },
    modalities: {
      input: ["text", "image", "video"],
      output: ["text", "video"],
    },
    description: {
      "zh-CN":
        "SeedWorld 1.0 Preview 是 ByteDance Seed 于 2026 年 12 月 18 日发布的 SeedWorld 系列首个交互式世界模型预览版，面向跨模态时空理解与可控视频环境模拟场景。该闭源预览版本接受文本、图像与视频输入并输出文本及视频序列，已在火山引擎方舟登记官方调用标识以供受邀团队开展多模态世界建模与仿真原型验证。",
      en: "SeedWorld 1.0 Preview is ByteDance Seed's inaugural interactive world-model preview in the SeedWorld family, released on December 18, 2026 for multimodal spatiotemporal understanding and controllable video environment simulation. Offered as a proprietary preview model accepting text, image, and video inputs while generating text and video outputs, it exposes a registered Volcengine Ark call identifier for early simulation prototyping and multimodal world-modeling evaluation.",
    },
    sources: ["source:bytedance/seedworld-preview"],
  });

  // Providers + Services + Bindings + Tariff (for gpt-5 ONLY initially)
  writeJsonc(path.join(root, "providers/openai/openai-api/provider.jsonc"), {
    name: "OpenAI API",
    operator: "org:openai/openai",
    brandOwner: "org:openai/openai",
    description: {
      "zh-CN": "OpenAI API 是 OpenAI 直接运营的第一方开发者模型推理平台。",
      en: "OpenAI API is OpenAI's first-party commercial developer model inference platform.",
    },
    homepage: "https://platform.openai.com/",
    supportedCurrencies: ["USD"],
    sources: ["source:openai/gpt-5-pricing"],
  });
  writeJsonc(path.join(root, "providers/openai/openai-api/services/api/service.jsonc"), {
    name: "OpenAI Platform API",
    provider: "provider:openai/openai-api",
    operator: "org:openai/openai",
    seller: "org:openai/openai",
    billingEntity: "org:openai/openai",
    channel: {
      origin: "own",
      sale: "direct",
      operation: "selfHosted",
      routing: "native",
      authorization: "notApplicable",
    },
    protocols: ["openai-compatible"],
    endpoints: [
      {
        url: "https://api.openai.com/v1/chat/completions",
        protocol: "openai-compatible",
        accessRegion: "global",
      },
    ],
    accessRegion: "global",
    processingScope: "global",
    sources: ["source:openai/gpt-5-pricing"],
  });
  writeJsonc(path.join(root, "providers/openai/openai-api/services/api/bindings/gpt-5.jsonc"), {
    callId: "gpt-5",
    service: "service:openai/openai-api/api",
    target: "model:openai/gpt-5",
    targetState: "verified",
    status: "active",
    pricingStatus: "published",
    offers: ["gpt-5"],
  });
  writeJsonc(path.join(root, "providers/openai/openai-api/services/api/prices/gpt-5.jsonc"), {
    offer: "gpt-5",
    service: "service:openai/openai-api/api",
    target: "model:openai/gpt-5",
    seller: "org:openai/openai",
    billingEntity: "org:openai/openai",
    callIds: ["gpt-5"],
    unit: "per_M_tokens",
    coverage: "complete",
    quotes: {
      USD: {
        source: "source:openai/gpt-5-pricing",
        pricingStatus: "public",
        charges: {
          input: "1.25",
          output: "10.00",
        },
      },
    },
  });

  writeJsonc(path.join(root, "providers/bytedance/volcengine-ark/provider.jsonc"), {
    name: "Volcengine Ark",
    operator: "org:bytedance/seed",
    brandOwner: "org:bytedance/seed",
    description: {
      "zh-CN": "火山引擎方舟是字节跳动面向中国内地开发者提供的第一方大模型 API 平台。",
      en: "Volcengine Ark is ByteDance's first-party foundation model API platform for mainland China developers.",
    },
    homepage: "https://www.volcengine.com/",
    supportedCurrencies: ["CNY"],
    sources: ["source:bytedance/seedworld-preview"],
  });
  writeJsonc(path.join(root, "providers/bytedance/volcengine-ark/services/ark-cn/service.jsonc"), {
    name: "Volcengine Ark CN",
    provider: "provider:bytedance/volcengine-ark",
    operator: "org:bytedance/seed",
    seller: "org:bytedance/seed",
    billingEntity: "org:bytedance/seed",
    channel: {
      origin: "own",
      sale: "direct",
      operation: "selfHosted",
      routing: "native",
      authorization: "notApplicable",
    },
    protocols: ["openai-compatible"],
    endpoints: [
      {
        url: "https://ark.cn-beijing.volces.com/api/v1/chat/completions",
        protocol: "openai-compatible",
        accessRegion: "cn-mainland",
      },
    ],
    accessRegion: "cn-mainland",
    processingScope: "cn-mainland",
    sources: ["source:bytedance/seedworld-preview"],
  });
  writeJsonc(
    path.join(
      root,
      "providers/bytedance/volcengine-ark/services/ark-cn/bindings/seedworld-1-0-preview.jsonc",
    ),
    {
      callId: "doubao-seed-world-1-0-preview-261215",
      service: "service:bytedance/volcengine-ark/ark-cn",
      target: "model:bytedance/seedworld-1-0-preview",
      targetState: "verified",
      status: "active",
      pricingStatus: "unpriced",
    },
  );

  // Coverage manifests (exercising new "unpriced" pricing unit status)
  writeJsonc(path.join(root, "coverage/openai/api-2026-12.jsonc"), {
    lab: "org:openai/openai",
    group: "intl_frontier",
    baselineDate: "2026-12-20",
    scope: { includePreview: true },
    officialCatalogs: [
      {
        url: "https://platform.openai.com/docs/models",
        kind: "models_docs",
        checkedAt: "2026-12-20",
      },
    ],
    models: [
      {
        officialName: "GPT-5",
        callId: "gpt-5",
        modelRef: "model:openai/gpt-5",
        status: "covered",
      },
      {
        officialName: "GPT-Ada",
        modelRef: "model:openai/gpt-ada",
        status: "covered",
      },
    ],
    pricingUnits: [
      {
        unit: "per_M_tokens",
        serviceRef: "service:openai/openai-api/api",
        tariffOffer: "gpt-5",
        status: "covered",
      },
      {
        unit: "GPT-Ada API pricing",
        serviceRef: "service:openai/openai-api/api",
        status: "unpriced",
        reason: "Invite-only research preview without published API pricing yet.",
      },
    ],
  });

  writeJsonc(path.join(root, "coverage/bytedance/ark-2026-12.jsonc"), {
    lab: "org:bytedance/seed",
    group: "cn_frontier",
    baselineDate: "2026-12-20",
    scope: { includePreview: true },
    officialCatalogs: [
      {
        url: "https://www.volcengine.com/docs/82379",
        kind: "models_docs",
        checkedAt: "2026-12-20",
      },
    ],
    models: [
      {
        officialName: "SeedWorld 1.0 Preview",
        callId: "doubao-seed-world-1-0-preview-261215",
        modelRef: "model:bytedance/seedworld-1-0-preview",
        status: "covered",
      },
    ],
    pricingUnits: [
      {
        unit: "SeedWorld 1.0 Preview API pricing",
        serviceRef: "service:bytedance/volcengine-ark/ark-cn",
        status: "unpriced",
        reason: "Preview call ID is live without a published public tariff table yet.",
      },
    ],
  });

  // Copy real editor schemas so schema bundling is exercised on synthetic fixture too
  mkdirSync(path.join(root, "editor"), { recursive: true });
  for (const name of SCHEMA_NAMES) {
    const src = path.join(REPO_ROOT, "editor", `${name}.schema.json`);
    writeFileSync(path.join(root, "editor", `${name}.schema.json`), readFileSync(src));
  }

  return root;
}

describe("deterministic JSON release artifact builder", () => {
  test("produces byte-for-byte identical outputs across two independent runs with same asOf and commit", () => {
    const outA = makeTempDir("mr-dist-a-");
    const outB = makeTempDir("mr-dist-b-");
    const fixedAsOf = "2026-12-30T00:00:00Z";
    const fixedCommit = "0123456789abcdef0123456789abcdef01234567";

    try {
      const resA = buildRelease({
        rootDir: REPO_ROOT,
        outDir: outA,
        asOf: fixedAsOf,
        commit: fixedCommit,
      });
      const resB = buildRelease({
        rootDir: REPO_ROOT,
        outDir: outB,
        asOf: fixedAsOf,
        commit: fixedCommit,
      });

      expect(resA.filesWritten).toEqual(resB.filesWritten);
      expect(resA.counts).toEqual(resB.counts);
      expect(resA.officialCounts).toEqual(resB.officialCounts);

      // Verify exact byte-for-byte identity for every single file (including registry.official.json)
      for (const relPath of resA.filesWritten) {
        const bytesA = readFileSync(path.join(outA, ...relPath.split("/")));
        const bytesB = readFileSync(path.join(outB, ...relPath.split("/")));
        expect(bytesA.equals(bytesB)).toBe(true);
      }

      // Verify expected artifact structure: 18 by-kind files + 19 schema files + registry + registry.official + manifest + SHA256SUMS
      expect(resA.counts.schemas).toBe(SCHEMA_NAMES.length);
      for (const kind of RELEASE_ENTITY_KINDS) {
        expect(existsSync(path.join(outA, "by-kind", `${kind}.json`))).toBe(true);
      }
      for (const name of SCHEMA_NAMES) {
        expect(existsSync(path.join(outA, "schemas", `${name}.schema.json`))).toBe(true);
      }
      expect(existsSync(path.join(outA, "registry.json"))).toBe(true);
      expect(existsSync(path.join(outA, "registry.official.json"))).toBe(true);
      expect(existsSync(path.join(outA, "manifest.json"))).toBe(true);
      expect(existsSync(path.join(outA, "SHA256SUMS.txt"))).toBe(true);
    } finally {
      rmSync(outA, { recursive: true, force: true });
      rmSync(outB, { recursive: true, force: true });
    }
  }, 360_000);

  test("validates JSON structure, SHA-256 integrity, computed views, and zero local filesystem path leaks", () => {
    const outDir = makeTempDir("mr-dist-verify-");
    const fixedAsOf = "2026-12-30T00:00:00Z";
    const fixedCommit = "abcdef0123456789abcdef0123456789abcdef01";

    try {
      const res = buildRelease({
        rootDir: REPO_ROOT,
        outDir,
        asOf: fixedAsOf,
        commit: fixedCommit,
      });

      // 1. Parse and validate registry.json
      const registryRaw = readFileSync(path.join(outDir, "registry.json"), "utf8");
      expect(registryRaw.endsWith("\n")).toBe(true);
      const snapshot = JSON.parse(registryRaw) as ReleaseSnapshot;

      expect(snapshot.formatVersion).toBe(RELEASE_FORMAT_VERSION);
      expect(snapshot.commit).toBe(fixedCommit);
      expect(snapshot.asOf).toBe(fixedAsOf);
      expect(snapshot.counts.models).toBeGreaterThan(100);
      expect(snapshot.counts.tariffs).toBeGreaterThan(100);
      expect(snapshot.counts.schemas).toBe(19);

      // 2. Parse every by-kind/*.json and confirm counts match registry.json
      for (const kind of RELEASE_ENTITY_KINDS) {
        const kindPath = path.join(outDir, "by-kind", `${kind}.json`);
        const kindRaw = readFileSync(kindPath, "utf8");
        expect(kindRaw.endsWith("\n")).toBe(true);
        const kindDoc = JSON.parse(kindRaw) as {
          formatVersion: string;
          commit: string;
          asOf: string;
          kind: string;
          count: number;
          items: unknown[];
        };
        expect(kindDoc.formatVersion).toBe(RELEASE_FORMAT_VERSION);
        expect(kindDoc.commit).toBe(fixedCommit);
        expect(kindDoc.asOf).toBe(fixedAsOf);
        expect(kindDoc.kind).toBe(kind);
        expect(kindDoc.count).toBe(snapshot.counts[kind]);
        expect(kindDoc.items).toHaveLength(snapshot.counts[kind]);
      }

      // 3. Parse every copied schemas/*.schema.json
      for (const name of SCHEMA_NAMES) {
        const schemaRaw = readFileSync(path.join(outDir, "schemas", `${name}.schema.json`), "utf8");
        const parsed = JSON.parse(schemaRaw) as Record<string, unknown>;
        expect(typeof parsed.$schema).toBe("string");
      }

      // 4. Verify manifest.json byte sizes and SHA-256 digests against disk
      const manifest = JSON.parse(
        readFileSync(path.join(outDir, "manifest.json"), "utf8"),
      ) as ReleaseManifest;
      expect(manifest.formatVersion).toBe(RELEASE_FORMAT_VERSION);
      expect(manifest.commit).toBe(fixedCommit);
      expect(manifest.asOf).toBe(fixedAsOf);
      expect(manifest.counts).toEqual(snapshot.counts);
      expect(manifest.files.length).toBe(2 + RELEASE_ENTITY_KINDS.length + SCHEMA_NAMES.length);

      for (const entry of manifest.files) {
        const absFile = path.join(outDir, ...entry.path.split("/"));
        const buf = readFileSync(absFile);
        expect(entry.bytes).toBe(buf.byteLength);
        expect(entry.sha256).toBe(sha256File(absFile));
      }

      // 5. Verify SHA256SUMS.txt matches every file in <out>/ (including manifest.json)
      const sumsRaw = readFileSync(path.join(outDir, "SHA256SUMS.txt"), "utf8");
      expect(sumsRaw.endsWith("\n")).toBe(true);
      const sumLines = sumsRaw.trimEnd().split("\n");
      expect(sumLines.length).toBe(manifest.files.length + 1);

      const coveredBySums = new Set<string>();
      for (const line of sumLines) {
        const match = /^([0-9a-f]{64}) {2}(.+)$/.exec(line);
        expect(match).not.toBeNull();
        const [, expectedDigest, relPath] = match!;
        expect(relPath).not.toBe("SHA256SUMS.txt");
        coveredBySums.add(relPath!);
        const absFile = path.join(outDir, ...relPath!.split("/"));
        expect(sha256File(absFile)).toBe(expectedDigest!);
      }
      expect(coveredBySums.has("manifest.json")).toBe(true);
      expect(coveredBySums.has("registry.json")).toBe(true);
      expect(coveredBySums.has("registry.official.json")).toBe(true);

      // 5b. Parse and verify registry.official.json (official-only snapshot invariants)
      const officialRaw = readFileSync(path.join(outDir, "registry.official.json"), "utf8");
      expect(officialRaw.endsWith("\n")).toBe(true);
      const officialSnapshot = JSON.parse(officialRaw) as ReleaseSnapshot;

      expect(snapshot.scope).toBeUndefined();
      expect(snapshot.computed.externalRoutingAliases).toBeUndefined();
      expect(officialSnapshot.scope).toBe("official_only");
      expect(officialSnapshot.formatVersion).toBe(RELEASE_FORMAT_VERSION);
      expect(officialSnapshot.commit).toBe(fixedCommit);
      expect(officialSnapshot.asOf).toBe(fixedAsOf);
      expect(manifest.officialCounts).toEqual(officialSnapshot.counts);
      expect(res.officialCounts).toEqual(officialSnapshot.counts);
      expect(officialSnapshot.counts.models).toBeGreaterThan(100);
      expect(officialSnapshot.counts.models).toBeLessThan(snapshot.counts.models);
      expect(officialSnapshot.counts.services).toBeLessThan(snapshot.counts.services);
      expect(officialSnapshot.counts.tariffs).toBeLessThan(snapshot.counts.tariffs);
      expect(officialSnapshot.counts.bindings).toBeLessThan(snapshot.counts.bindings);

      // ZERO reseller services, providers, bindings, tariffs, coverages, or orgs
      const officialOrgRefs = new Set(officialSnapshot.entities.orgs.map((r) => r.ref));
      const officialProviderRefs = new Set(officialSnapshot.entities.providers.map((r) => r.ref));
      const officialServiceRefs = new Set(officialSnapshot.entities.services.map((r) => r.ref));
      const officialModelRefs = new Set(officialSnapshot.entities.models.map((r) => r.ref));

      for (const excludedService of [
        "service:openrouter/openrouter/api",
        "service:aihubmix/aihubmix/api",
        "service:novita/novita-ai/serverless",
        "service:livekit/inference/gateway",
        "service:deepinfra/deepinfra/partner",
        "service:nousresearch/inference-api/router",
        "service:venice/venice/anonymized",
      ]) {
        expect(officialServiceRefs.has(excludedService)).toBe(false);
      }
      for (const excludedProvider of [
        "provider:openrouter/openrouter",
        "provider:aihubmix/aihubmix",
        "provider:novita/novita-ai",
        "provider:livekit/inference",
        "provider:nousresearch/inference-api",
      ]) {
        expect(officialProviderRefs.has(excludedProvider)).toBe(false);
      }
      for (const excludedOrg of [
        "org:openrouter/openrouter",
        "org:aihubmix/aihubmix",
        "org:novita/novita",
        "org:livekit/livekit",
        "org:bartowski/bartowski",
        "org:unsloth/unsloth",
        "org:mlx-community/mlx-community",
        "org:lmstudio-community/lmstudio-community",
        "org:ggml-org/ggml-org",
        "org:redhatai/redhatai",
      ]) {
        expect(officialOrgRefs.has(excludedOrg)).toBe(false);
      }

      // Kept non-reseller commercial 1P & direct cloud services ARE present
      for (const keptService of [
        "service:openai/openai-api/api",
        "service:anthropic/anthropic/messages-api",
        "service:amazon/bedrock/nova-first-party",
        "service:amazon/bedrock/partner-models",
        "service:google/vertex-ai/partner-models",
        "service:microsoft/azure-ai-foundry/foundry-models",
        "service:deepinfra/deepinfra/serverless",
        "service:venice/venice/private",
      ]) {
        expect(officialServiceRefs.has(keptService)).toBe(true);
      }

      // ZERO undeployed open-weight models or community derivatives
      for (const excludedModel of [
        "model:01-ai/yi-1-5-34b-chat",
        "model:arcee/afm-4-5b-base",
        "model:unsloth/llama-3-3-70b-instruct-gguf",
        "model:thinkingmachines/inkling-2-mini-base",
      ]) {
        expect(officialModelRefs.has(excludedModel)).toBe(false);
      }
      for (const modelRec of officialSnapshot.entities.models) {
        expect(modelRec.ref.startsWith("model:bartowski/")).toBe(false);
        expect(modelRec.ref.startsWith("model:unsloth/")).toBe(false);
        expect(modelRec.ref.startsWith("model:mlx-community/")).toBe(false);
        expect(modelRec.ref.startsWith("model:lmstudio-community/")).toBe(false);
        expect(modelRec.ref.startsWith("model:ggml-org/")).toBe(false);
        expect(modelRec.ref.startsWith("model:redhatai/")).toBe(false);
      }

      // Commercially deployed open-weight models + proprietary/preview models ARE kept
      for (const keptModel of [
        "model:openai/gpt-ada",
        "model:bytedance/seedworld-1-0-preview",
        "model:anthropic/claude-opus-5-6",
        "model:openai/gpt-6.3-astra",
        "model:meta/llama-3-3-70b-instruct",
        "model:deepseek/deepseek-v3.2",
        "model:openai/gpt-oss-120b",
        "model:hexgrad/kokoro-82m",
        "model:thinkingmachines/inkling-2-mini",
      ]) {
        expect(officialModelRefs.has(keptModel)).toBe(true);
      }

      // externalRoutingAliases contains pure verified call-ID strings with zero reseller IDs
      const routingAliases = officialSnapshot.computed.externalRoutingAliases;
      expect(routingAliases).toBeDefined();
      expect(Object.keys(routingAliases!).length).toBeGreaterThan(50);
      expect(routingAliases!["model:anthropic/claude-opus-5-6"]).toContain(
        "anthropic/claude-opus-5.6",
      );
      expect(routingAliases!["model:openai/gpt-6.3-astra"]).toContain("openai/gpt-6.3-astra");
      for (const [modelRef, aliases] of Object.entries(routingAliases!)) {
        expect(officialModelRefs.has(modelRef)).toBe(true);
        expect(aliases.length).toBeGreaterThan(0);
        for (const alias of aliases) {
          expect(typeof alias).toBe("string");
          expect(alias.startsWith("provider:")).toBe(false);
          expect(alias.startsWith("service:")).toBe(false);
          expect(alias.startsWith("org:")).toBe(false);
        }
      }

      // Recomputed computed views strictly match official entity counts
      expect(Object.keys(officialSnapshot.computed.familyPointers).length).toBe(
        officialSnapshot.counts.families,
      );
      expect(Object.keys(officialSnapshot.computed.modelLifecycle).length).toBe(
        officialSnapshot.counts.models,
      );
      expect(Object.keys(officialSnapshot.computed.modelPricingSummary).length).toBe(
        officialSnapshot.counts.models,
      );
      expect(officialSnapshot.computed.coverageSummary.labs.length).toBe(
        officialSnapshot.counts.coverages,
      );

      // Exhaustive zero-dangling-ref check across ALL 18 entity collections in registry.official.json
      const allOfficialRefs = new Set<string>();
      const officialShortServices = new Set<string>();
      for (const [kind, records] of Object.entries(officialSnapshot.entities)) {
        for (const rec of records) {
          allOfficialRefs.add(rec.ref);
          if (kind === "services") {
            const parts = rec.ref.slice("service:".length).split("/");
            if (parts.length === 3) {
              officialShortServices.add(`service:${parts[0]}/${parts[2]}`);
            }
          }
        }
      }
      const refRe =
        /^(org|family|model|provider|service|resource|calendar|benchmark|result|source|vocab|coverage):[a-z0-9._-]+(?:\/[a-z0-9._-]+)+(?:#[a-z0-9._/-]+)?$/;
      const danglingRefs: string[] = [];
      const walkRefs = (val: unknown, ctx: string): void => {
        if (typeof val === "string") {
          if (refRe.test(val)) {
            const base = val.split("#")[0]!;
            if (
              !allOfficialRefs.has(val) &&
              !allOfficialRefs.has(base) &&
              !officialShortServices.has(base)
            ) {
              danglingRefs.push(`${ctx} -> ${val}`);
            }
          }
          return;
        }
        if (Array.isArray(val)) {
          for (const item of val) walkRefs(item, ctx);
          return;
        }
        if (val !== null && typeof val === "object") {
          for (const [k, child] of Object.entries(val)) walkRefs(child, `${ctx}.${k}`);
        }
      };
      for (const [kind, records] of Object.entries(officialSnapshot.entities)) {
        for (const rec of records) {
          walkRefs(rec.data, `${kind}[${rec.ref}]`);
          if (rec.parentRef && !allOfficialRefs.has(rec.parentRef)) {
            danglingRefs.push(`${kind}[${rec.ref}].parentRef -> ${rec.parentRef}`);
          }
        }
      }
      expect(danglingRefs).toEqual([]);

      // Official catalog itself passes full validateCatalog with 0 errors
      const fullCatalog = loadRegistry(REPO_ROOT, { includeCoverage: true });
      const { catalog: officialCatalog } = buildOfficialOnlyCatalog(fullCatalog);
      const officialValidation = validateCatalog(officialCatalog, { asOf: fixedAsOf });
      expect(officialValidation.passed).toBe(true);
      expect(officialValidation.errorCount).toBe(0);

      // 6. Verify computed views on live catalog
      expect(Object.keys(snapshot.computed.familyPointers).length).toBe(snapshot.counts.families);
      expect(Object.keys(snapshot.computed.modelLifecycle).length).toBe(snapshot.counts.models);
      expect(Object.keys(snapshot.computed.modelPricingSummary).length).toBe(
        snapshot.counts.models,
      );
      expect(snapshot.computed.coverageSummary.labs.length).toBe(snapshot.counts.coverages);

      // Priced single-currency model
      const gpt54 = snapshot.computed.modelPricingSummary["model:openai/gpt-5.4"];
      expect(gpt54).toBeDefined();
      expect(gpt54!.hasPublicTariff).toBe(true);
      expect(gpt54!.tariffCount).toBeGreaterThanOrEqual(1);
      expect(gpt54!.currencies).toContain("USD");
      expect(gpt54!.coveragePricingStatus).toBe("covered");

      // Priced multi-currency model
      const doubaoLite =
        snapshot.computed.modelPricingSummary["model:bytedance/doubao-seed-2-0-lite"];
      expect(doubaoLite).toBeDefined();
      expect(doubaoLite!.hasPublicTariff).toBe(true);
      expect(doubaoLite!.tariffCount).toBeGreaterThanOrEqual(2);
      expect(doubaoLite!.currencies).toEqual(["CNY", "USD"]);
      expect(doubaoLite!.coveragePricingStatus).toBe("covered");

      // Inquiry-only gated preview model (no public tariff)
      const mythos = snapshot.computed.modelPricingSummary["model:anthropic/claude-mythos-preview"];
      expect(mythos).toBeDefined();
      expect(mythos!.hasPublicTariff).toBe(false);
      expect(mythos!.tariffCount).toBe(0);
      expect(mythos!.currencies).toEqual([]);
      expect(mythos!.coveragePricingStatus).toBe("inquiry_only");

      // Inquiry-only tariff stub model (tariff exists with pricingStatus: inquiry_only, no public quote)
      const sparkX1 = snapshot.computed.modelPricingSummary["model:iflytek/spark-x1"];
      expect(sparkX1).toBeDefined();
      expect(sparkX1!.hasPublicTariff).toBe(false);
      expect(sparkX1!.tariffCount).toBe(0);
      expect(sparkX1!.currencies).toEqual([]);
      expect(sparkX1!.coveragePricingStatus).toBe("inquiry_only");

      // Open-weights-only model without any public API tariff (community GGUF weights)
      const unslothGguf =
        snapshot.computed.modelPricingSummary["model:unsloth/llama-3-3-70b-instruct-gguf"];
      expect(unslothGguf).toBeDefined();
      expect(unslothGguf!.hasPublicTariff).toBe(false);
      expect(unslothGguf!.tariffCount).toBe(0);
      expect(unslothGguf!.coveragePricingStatus).toBe("open_weights_only");

      // General invariant: an open-weights model like gpt-oss-120b reports "open_weights_only"
      // when unhosted, or "covered" once a verified 3P serverless provider publishes a public tariff.
      const gptOss = snapshot.computed.modelPricingSummary["model:openai/gpt-oss-120b"];
      expect(gptOss).toBeDefined();
      expect(gptOss!.coveragePricingStatus).toBe(
        gptOss!.hasPublicTariff ? "covered" : "open_weights_only",
      );

      // 7. Zero machine-specific / local filesystem paths leaked anywhere in generated outputs
      const forbiddenSubstrings = [
        REPO_ROOT,
        outDir,
        os.homedir(),
        "file://",
        "C:\\\\",
        '"absPath"',
      ];
      // Match local filesystem prefixes (`/home/...`, `/Users/...`) without false-positives on web URLs like `https://dev.hume.ai/home/overview`.
      const localPathRegex = /(?:^|["'\s(,])\/(?:home|Users)\//;
      for (const relPath of res.filesWritten) {
        const content = readFileSync(path.join(outDir, ...relPath.split("/")), "utf8");
        for (const forbidden of forbiddenSubstrings) {
          expect(content.includes(forbidden)).toBe(false);
        }
        expect(localPathRegex.test(content)).toBe(false);
      }
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  }, 360_000);

  test("handles unpriced preview models (gpt-ada & seedworld-1-0-preview) cleanly and flips to priced additively", () => {
    const fixtureRoot = createSyntheticUnpricedFixture();
    const outBefore = makeTempDir("mr-dist-unpriced-before-");
    const outAfter = makeTempDir("mr-dist-unpriced-after-");
    const fixedAsOf = "2026-12-30T00:00:00Z";

    try {
      buildRelease({
        rootDir: fixtureRoot,
        outDir: outBefore,
        asOf: fixedAsOf,
        commit: "1111111111111111111111111111111111111111",
      });

      const snapBefore = JSON.parse(
        readFileSync(path.join(outBefore, "registry.json"), "utf8"),
      ) as ReleaseSnapshot;

      // Priced model
      expect(snapBefore.computed.modelPricingSummary["model:openai/gpt-5"]).toEqual({
        hasPublicTariff: true,
        tariffCount: 1,
        currencies: ["USD"],
        coveragePricingStatus: "covered",
        tariffRefs: ["service:openai/openai-api/api#prices/gpt-5"],
      });

      // Unpriced preview models
      expect(snapBefore.computed.modelPricingSummary["model:openai/gpt-ada"]).toEqual({
        hasPublicTariff: false,
        tariffCount: 0,
        currencies: [],
        coveragePricingStatus: "unpriced",
        tariffRefs: [],
      });

      expect(
        snapBefore.computed.modelPricingSummary["model:bytedance/seedworld-1-0-preview"],
      ).toEqual({
        hasPublicTariff: false,
        tariffCount: 0,
        currencies: [],
        coveragePricingStatus: "unpriced",
        tariffRefs: [],
      });

      // Verify zero temp fixture paths leaked into generated outputs
      const beforeRaw = readFileSync(path.join(outBefore, "registry.json"), "utf8");
      expect(beforeRaw.includes(fixtureRoot)).toBe(false);
      expect(beforeRaw.includes(outBefore)).toBe(false);

      // Now add a public tariff and flip binding pricingStatus to "published" additively
      writeJsonc(
        path.join(
          fixtureRoot,
          "providers/bytedance/volcengine-ark/services/ark-cn/bindings/seedworld-1-0-preview.jsonc",
        ),
        {
          callId: "doubao-seed-world-1-0-preview-261215",
          service: "service:bytedance/volcengine-ark/ark-cn",
          target: "model:bytedance/seedworld-1-0-preview",
          targetState: "verified",
          status: "active",
          pricingStatus: "published",
          offers: ["seedworld-1-0-preview"],
        },
      );
      writeJsonc(
        path.join(
          fixtureRoot,
          "providers/bytedance/volcengine-ark/services/ark-cn/prices/seedworld-1-0-preview.jsonc",
        ),
        {
          offer: "seedworld-1-0-preview",
          service: "service:bytedance/volcengine-ark/ark-cn",
          target: "model:bytedance/seedworld-1-0-preview",
          seller: "org:bytedance/seed",
          billingEntity: "org:bytedance/seed",
          callIds: ["doubao-seed-world-1-0-preview-261215"],
          unit: "per_M_tokens",
          coverage: "complete",
          quotes: {
            CNY: {
              source: "source:bytedance/seedworld-preview",
              pricingStatus: "public",
              charges: {
                input: "8.00",
                output: "24.00",
              },
            },
          },
        },
      );

      buildRelease({
        rootDir: fixtureRoot,
        outDir: outAfter,
        asOf: fixedAsOf,
        commit: "2222222222222222222222222222222222222222",
      });

      const snapAfter = JSON.parse(
        readFileSync(path.join(outAfter, "registry.json"), "utf8"),
      ) as ReleaseSnapshot;

      expect(
        snapAfter.computed.modelPricingSummary["model:bytedance/seedworld-1-0-preview"],
      ).toEqual({
        hasPublicTariff: true,
        tariffCount: 1,
        currencies: ["CNY"],
        coveragePricingStatus: "covered",
        tariffRefs: ["service:bytedance/volcengine-ark/ark-cn#prices/seedworld-1-0-preview"],
      });
      // gpt-ada remains unpriced
      expect(snapAfter.computed.modelPricingSummary["model:openai/gpt-ada"]?.hasPublicTariff).toBe(
        false,
      );
    } finally {
      rmSync(fixtureRoot, { recursive: true, force: true });
      rmSync(outBefore, { recursive: true, force: true });
      rmSync(outAfter, { recursive: true, force: true });
    }
  });

  test("CLI supports SOURCE_DATE_EPOCH determinism, --help, and fails cleanly on invalid catalog", () => {
    const out1 = makeTempDir("mr-cli-sde-1-");
    const out2 = makeTempDir("mr-cli-sde-2-");
    const badRoot = makeTempDir("mr-cli-bad-");
    const badOut = makeTempDir("mr-cli-bad-out-");
    const prevSde = process.env.SOURCE_DATE_EPOCH;

    try {
      const helpRes = runBuildReleaseCli(["--help"]);
      expect(helpRes.exitCode).toBe(0);
      expect(helpRes.stdout).toContain("--out");
      expect(helpRes.stdout).toContain("--as-of");
      expect(helpRes.stdout).toContain("--commit");

      // Deterministic via SOURCE_DATE_EPOCH
      process.env.SOURCE_DATE_EPOCH = "1798588800";
      const r1 = runBuildReleaseCli([
        "--root",
        REPO_ROOT,
        "--out",
        out1,
        "--commit",
        "deadbeefdeadbeefdeadbeefdeadbeefdeadbeef",
      ]);
      const r2 = runBuildReleaseCli([
        "--root",
        REPO_ROOT,
        "--out",
        out2,
        "--commit",
        "deadbeefdeadbeefdeadbeefdeadbeefdeadbeef",
      ]);

      expect(r1.exitCode).toBe(0);
      expect(r2.exitCode).toBe(0);
      expect(
        readFileSync(path.join(out1, "SHA256SUMS.txt")).equals(
          readFileSync(path.join(out2, "SHA256SUMS.txt")),
        ),
      ).toBe(true);

      // Invalid catalog fails cleanly without emitting registry.json
      writeJsonc(path.join(badRoot, "org/broken/bad/org.jsonc"), {
        name: "",
        kind: "invalid_kind",
      });
      const badRes = runBuildReleaseCli(["--root", badRoot, "--out", badOut]);
      expect(badRes.exitCode).toBe(1);
      expect(badRes.stderr).toContain("Catalog validation failed");
      expect(existsSync(path.join(badOut, "registry.json"))).toBe(false);
    } finally {
      if (prevSde === undefined) {
        delete process.env.SOURCE_DATE_EPOCH;
      } else {
        process.env.SOURCE_DATE_EPOCH = prevSde;
      }
      rmSync(out1, { recursive: true, force: true });
      rmSync(out2, { recursive: true, force: true });
      rmSync(badRoot, { recursive: true, force: true });
      rmSync(badOut, { recursive: true, force: true });
    }
  }, 360_000);

  test("synthetic official-only filter excludes resellers, community derivatives, and undeployed open-weights while preserving externalRoutingAliases", () => {
    const root = makeTempDir("mr-official-synth-");
    const outDir = makeTempDir("mr-official-synth-out-");
    const fixedAsOf = "2026-12-30T00:00:00Z";
    const fixedCommit = "3333333333333333333333333333333333333333";

    try {
      // Sources
      writeJsonc(path.join(root, "sources/acme/main.jsonc"), {
        id: "source:acme/main",
        url: "https://acme.example.com/models",
        kind: "api_docs",
        publisher: "org:acme/acme",
        title: "Acme Official Models",
        retrievedAt: "2026-12-30T00:00:00Z",
        authorityScope: [
          "model:acme/closed-preview",
          "model:acme/open-deployed",
          "model:acme/open-undeployed",
        ],
      });
      writeJsonc(path.join(root, "sources/cloud/pricing.jsonc"), {
        id: "source:cloud/pricing",
        url: "https://cloud.example.com/pricing",
        kind: "pricing_page",
        publisher: "org:cloud/cloud",
        title: "Direct Cloud Pricing",
        retrievedAt: "2026-12-30T00:00:00Z",
      });
      writeJsonc(path.join(root, "sources/router/catalog.jsonc"), {
        id: "source:router/catalog",
        url: "https://router.example.com/models",
        kind: "api_docs",
        publisher: "org:router/router",
        title: "Router Reseller Catalog",
        retrievedAt: "2026-12-30T00:00:00Z",
      });
      writeJsonc(path.join(root, "sources/comm/gguf.jsonc"), {
        id: "source:comm/gguf",
        url: "https://huggingface.co/comm/open-deployed-gguf",
        kind: "model_card",
        publisher: "org:comm/comm",
        title: "Community GGUF Quant",
        retrievedAt: "2026-12-30T00:00:00Z",
      });

      // Orgs: 1 official lab, 1 direct cloud, 1 pure reseller, 1 community quantizer
      writeJsonc(path.join(root, "org/acme/acme/org.jsonc"), {
        name: "Acme AI",
        roles: ["lab", "provider", "company"],
        description: {
          "zh-CN": "Acme AI 是研发通用语言与多模态基础模型的前沿实验室。",
          en: "Acme AI is a frontier research lab developing general language and multimodal models.",
        },
        homepage: "https://acme.example.com/",
        sources: ["source:acme/main"],
      });
      writeJsonc(path.join(root, "org/cloud/cloud/org.jsonc"), {
        name: "Direct Cloud",
        roles: ["provider", "company"],
        description: {
          "zh-CN": "Direct Cloud 是提供自托管无服务器模型推理的云服务商。",
          en: "Direct Cloud is a commercial cloud inference provider operating self-hosted serverless endpoints.",
        },
        homepage: "https://cloud.example.com/",
        sources: ["source:acme/main"],
      });
      writeJsonc(path.join(root, "org/router/router/org.jsonc"), {
        name: "Proxy Router",
        roles: ["reseller", "aggregator"],
        description: {
          "zh-CN": "Proxy Router 是聚合上游供应商接口的第三方转售路由网关。",
          en: "Proxy Router is a third-party reseller routing gateway aggregating upstream inference providers.",
        },
        homepage: "https://router.example.com/",
        sources: ["source:router/catalog"],
      });
      writeJsonc(path.join(root, "org/comm/comm/org.jsonc"), {
        name: "Community Quantizer",
        roles: ["community_author"],
        description: {
          "zh-CN": "Community Quantizer 是发布社区 GGUF 量化权重衍生版本的作者组织。",
          en: "Community Quantizer is a community publisher distributing quantized GGUF weight derivatives.",
        },
        homepage: "https://huggingface.co/comm",
        sources: ["source:comm/gguf"],
      });
      for (const [orgPath, domain] of [
        ["org/acme/acme", "https://acme.example.com"],
        ["org/cloud/cloud", "https://cloud.example.com"],
        ["org/router/router", "https://router.example.com"],
        ["org/comm/comm", "https://huggingface.co/comm"],
      ] as const) {
        writeJsonc(path.join(root, orgPath, "icons/color.jsonc"), {
          variant: "color",
          source: `${domain}/brand`,
          rightsUrl: `${domain}/brand`,
          redistribution: "linkOnly",
          modification: "prohibited",
          origin: "official",
          themes: ["light", "dark"],
        });
      }

      // Families
      writeJsonc(path.join(root, "families/acme/core/family.jsonc"), {
        name: "Acme Core",
        publisher: "org:acme/acme",
        description: {
          "zh-CN": "Acme Core 是 Acme AI 的主力基础模型产品线。",
          en: "Acme Core is Acme AI's flagship foundation model family.",
        },
        positioning: ["flagship"],
        pointerScope: "subtree",
        sources: ["source:acme/main"],
      });
      writeJsonc(path.join(root, "families/comm/quants/family.jsonc"), {
        name: "Community Quants",
        publisher: "org:comm/comm",
        description: {
          "zh-CN": "Community Quants 收录社区量化打包模型。",
          en: "Community Quants groups community-quantized derivative checkpoints.",
        },
        positioning: ["open_weights"],
        pointerScope: "subtree",
        sources: ["source:comm/gguf"],
      });

      // Models:
      // 1. Proprietary preview model with zero tariffs -> KEPT
      writeJsonc(path.join(root, "models/acme/closed-preview/model.jsonc"), {
        name: "Acme Closed Preview",
        family: "family:acme/core",
        publisher: "org:acme/acme",
        tasks: ["text-generation"],
        positioning: ["flagship"],
        stage: "preview",
        release: {
          date: "2026-12-20",
          dateStatus: "confirmed",
          source: "source:acme/main",
          sourceKind: "api_docs",
        },
        architecture: { openWeights: false },
        modalities: { input: ["text"], output: ["text"] },
        description: {
          "zh-CN":
            "Acme Closed Preview 是 Acme AI 推出的闭源商业预览模型，面向文本生成与复杂多步推理评估，当前处于早期定向预览阶段，尚未公布公开价目表但属于官方商业预览产品。",
          en: "Acme Closed Preview is Acme AI's proprietary commercial preview model designed for text generation and multi-step reasoning evaluation, currently in early preview without a published public price table yet.",
        },
        sources: ["source:acme/main"],
      });
      // 2. Open-weight model deployed on direct cloud -> KEPT
      writeJsonc(path.join(root, "models/acme/open-deployed/model.jsonc"), {
        name: "Acme Open Deployed",
        family: "family:acme/core",
        publisher: "org:acme/acme",
        tasks: ["text-generation"],
        positioning: ["open_weights"],
        stage: "open_weights_only",
        release: {
          date: "2026-12-15",
          dateStatus: "confirmed",
          source: "source:acme/main",
          sourceKind: "api_docs",
        },
        architecture: {
          openWeights: true,
          weightsUrl: "https://huggingface.co/acme/open-deployed",
        },
        modalities: { input: ["text"], output: ["text"] },
        description: {
          "zh-CN":
            "Acme Open Deployed 是 Acme AI 发布的开源权重语言模型，已在 Direct Cloud 提供商业自托管无服务器 API 部署与公开按量计费，适用于通用文本生成与指令跟随。",
          en: "Acme Open Deployed is an open-weight language model released by Acme AI with verified commercial self-hosted serverless API deployment and public pay-as-you-go pricing on Direct Cloud.",
        },
        sources: ["source:acme/main"],
      });
      // 3. Open-weight model ONLY on reseller (no non-reseller commercial deployment) -> EXCLUDED
      writeJsonc(path.join(root, "models/acme/open-undeployed/model.jsonc"), {
        name: "Acme Open Undeployed",
        family: "family:acme/core",
        publisher: "org:acme/acme",
        tasks: ["text-generation"],
        positioning: ["open_weights"],
        stage: "open_weights_only",
        release: {
          date: "2026-12-10",
          dateStatus: "confirmed",
          source: "source:acme/main",
          sourceKind: "api_docs",
        },
        architecture: {
          openWeights: true,
          weightsUrl: "https://huggingface.co/acme/open-undeployed",
        },
        modalities: { input: ["text"], output: ["text"] },
        description: {
          "zh-CN":
            "Acme Open Undeployed 是 Acme AI 发布的纯开源权重检查点，仅在模型仓库提供权重下载供研究与本地部署，尚无任何非转售商商业 API 服务上线。",
          en: "Acme Open Undeployed is an open-weight checkpoint released by Acme AI solely for weight downloads and local research experimentation, without any non-reseller commercial API deployment.",
        },
        sources: ["source:acme/main"],
      });
      // 4. Community derivative quantization -> EXCLUDED
      writeJsonc(path.join(root, "models/comm/open-deployed-gguf/model.jsonc"), {
        name: "Acme Open Deployed GGUF",
        family: "family:comm/quants",
        publisher: "org:comm/comm",
        tasks: ["text-generation"],
        positioning: ["open_weights"],
        stage: "open_weights_only",
        release: {
          date: "2026-12-16",
          dateStatus: "confirmed",
          source: "source:comm/gguf",
          sourceKind: "model_card",
        },
        derivedFrom: [
          {
            baseModel: "model:acme/open-deployed",
            method: "quantization",
            author: "org:comm/comm",
            modelCard: "https://huggingface.co/comm/open-deployed-gguf",
            license: "Apache-2.0",
          },
        ],
        architecture: {
          openWeights: true,
          weightsUrl: "https://huggingface.co/comm/open-deployed-gguf",
        },
        modalities: { input: ["text"], output: ["text"] },
        description: {
          "zh-CN":
            "Acme Open Deployed GGUF 是由社区量化作者基于 Acme Open Deployed 制作的 GGUF 量化衍生权重包，供本地消费级硬件与开源推理框架离线加载使用。",
          en: "Acme Open Deployed GGUF is a community-quantized GGUF derivative of Acme Open Deployed packaged for offline inference on consumer hardware and open-source local runtimes.",
        },
        sources: ["source:comm/gguf"],
      });

      // Provider 1: Direct Cloud with BOTH a direct selfHosted service AND a resale partner service
      writeJsonc(path.join(root, "providers/cloud/cloud-ai/provider.jsonc"), {
        name: "Direct Cloud AI",
        operator: "org:cloud/cloud",
        brandOwner: "org:cloud/cloud",
        description: {
          "zh-CN": "Direct Cloud AI 是提供自托管模型推理与合作伙伴转售通道的推理平台。",
          en: "Direct Cloud AI operates both self-hosted serverless inference and partner resale endpoints.",
        },
        homepage: "https://cloud.example.com/",
        supportedCurrencies: ["USD"],
        sources: ["source:acme/main"],
      });
      writeJsonc(path.join(root, "providers/cloud/cloud-ai/services/direct/service.jsonc"), {
        name: "Direct Cloud Serverless",
        provider: "provider:cloud/cloud-ai",
        seller: "org:cloud/cloud",
        operator: "org:cloud/cloud",
        billingEntity: "org:cloud/cloud",
        channel: {
          origin: "external",
          sale: "direct",
          operation: "selfHosted",
          routing: "native",
          authorization: "notApplicable",
        },
        protocols: ["openai-compatible"],
        endpoints: [
          {
            url: "https://api.cloud.example.com/v1/chat/completions",
            protocol: "openai-compatible",
            accessRegion: "global",
          },
        ],
        accessRegion: "global",
        processingScope: "global",
        sources: ["source:acme/main"],
      });
      writeJsonc(path.join(root, "providers/cloud/cloud-ai/services/partner/service.jsonc"), {
        name: "Direct Cloud Resell Partner",
        provider: "provider:cloud/cloud-ai",
        seller: "org:cloud/cloud",
        operator: "org:cloud/cloud",
        billingEntity: "org:cloud/cloud",
        channel: {
          origin: "external",
          sale: "resale",
          operation: "upstream",
          routing: "relay",
          authorization: "unverified",
        },
        protocols: ["openai-compatible"],
        endpoints: [
          {
            url: "https://partner.cloud.example.com/v1/chat/completions",
            protocol: "openai-compatible",
            accessRegion: "global",
          },
        ],
        accessRegion: "global",
        processingScope: "global",
        sources: ["source:router/catalog"],
      });
      writeJsonc(
        path.join(root, "providers/cloud/cloud-ai/services/direct/bindings/open-deployed.jsonc"),
        {
          callId: "acme/open-deployed",
          service: "service:cloud/cloud-ai/direct",
          target: "model:acme/open-deployed",
          targetState: "verified",
          status: "active",
          pricingStatus: "published",
          offers: ["open-deployed"],
        },
      );
      writeJsonc(
        path.join(root, "providers/cloud/cloud-ai/services/direct/prices/open-deployed.jsonc"),
        {
          offer: "open-deployed",
          service: "service:cloud/cloud-ai/direct",
          target: "model:acme/open-deployed",
          seller: "org:cloud/cloud",
          billingEntity: "org:cloud/cloud",
          callIds: ["acme/open-deployed"],
          unit: "per_M_tokens",
          coverage: "complete",
          quotes: {
            USD: {
              source: "source:cloud/pricing",
              pricingStatus: "public",
              charges: { input: "0.50", output: "1.50" },
            },
          },
        },
      );
      // Partner resale binding maps an extra alias for open-deployed
      writeJsonc(
        path.join(root, "providers/cloud/cloud-ai/services/partner/bindings/open-deployed.jsonc"),
        {
          callId: "partner-acme-open-deployed",
          service: "service:cloud/cloud-ai/partner",
          target: "model:acme/open-deployed",
          targetState: "verified",
          status: "active",
          pricingStatus: "published",
          offers: ["open-deployed"],
        },
      );

      // Provider 2: Pure Reseller Router
      writeJsonc(path.join(root, "providers/router/router/provider.jsonc"), {
        name: "Proxy Router API",
        operator: "org:router/router",
        brandOwner: "org:router/router",
        description: {
          "zh-CN": "Proxy Router API 是多上游模型聚合转售平台。",
          en: "Proxy Router API is a multi-upstream aggregator reseller platform.",
        },
        homepage: "https://router.example.com/",
        supportedCurrencies: ["USD"],
        sources: ["source:router/catalog"],
      });
      writeJsonc(path.join(root, "providers/router/router/services/api/service.jsonc"), {
        name: "Proxy Router Unified API",
        provider: "provider:router/router",
        seller: "org:router/router",
        operator: "org:router/router",
        billingEntity: "org:router/router",
        channel: {
          origin: "external",
          sale: "resale",
          operation: "upstream",
          routing: "aggregate",
          authorization: "unverified",
        },
        protocols: ["openai-compatible"],
        endpoints: [
          {
            url: "https://router.example.com/v1/chat/completions",
            protocol: "openai-compatible",
            accessRegion: "global",
          },
        ],
        accessRegion: "global",
        processingScope: "global",
        sources: ["source:router/catalog"],
      });
      // Reseller binding for kept model (both a duplicate callId and a distinct routing alias)
      writeJsonc(
        path.join(root, "providers/router/router/services/api/bindings/open-deployed-dup.jsonc"),
        {
          callId: "acme/open-deployed",
          service: "service:router/router/api",
          target: "model:acme/open-deployed",
          targetState: "verified",
          status: "active",
          pricingStatus: "published",
          offers: ["open-deployed"],
        },
      );
      writeJsonc(
        path.join(root, "providers/router/router/services/api/bindings/closed-preview.jsonc"),
        {
          callId: "acme/closed-preview-router",
          service: "service:router/router/api",
          target: "model:acme/closed-preview",
          targetState: "verified",
          status: "active",
          pricingStatus: "published",
          offers: ["closed-preview"],
        },
      );
      // Reseller binding for undeployed open-weight model (MUST NOT make it commercially deployed!)
      writeJsonc(
        path.join(root, "providers/router/router/services/api/bindings/open-undeployed.jsonc"),
        {
          callId: "acme/open-undeployed",
          service: "service:router/router/api",
          target: "model:acme/open-undeployed",
          targetState: "verified",
          status: "active",
          pricingStatus: "published",
          offers: ["open-undeployed"],
        },
      );
      writeJsonc(
        path.join(root, "providers/router/router/services/api/prices/closed-preview.jsonc"),
        {
          offer: "closed-preview",
          service: "service:router/router/api",
          target: "model:acme/closed-preview",
          seller: "org:router/router",
          billingEntity: "org:router/router",
          callIds: ["acme/closed-preview-router"],
          unit: "per_M_tokens",
          coverage: "complete",
          quotes: {
            USD: {
              source: "source:router/catalog",
              pricingStatus: "public",
              charges: { input: "9.99", output: "29.99" },
            },
          },
        },
      );

      // Copy editor schemas
      mkdirSync(path.join(root, "editor"), { recursive: true });
      for (const name of SCHEMA_NAMES) {
        writeFileSync(
          path.join(root, "editor", `${name}.schema.json`),
          readFileSync(path.join(REPO_ROOT, "editor", `${name}.schema.json`)),
        );
      }

      const catalog = loadRegistry(root, { includeCoverage: true });
      expect(catalog.diagnostics).toEqual([]);
      expect(
        isResellerService(catalog, catalog.services.get("service:cloud/cloud-ai/direct")!),
      ).toBe(false);
      expect(
        isResellerService(catalog, catalog.services.get("service:cloud/cloud-ai/partner")!),
      ).toBe(true);
      expect(isResellerService(catalog, catalog.services.get("service:router/router/api")!)).toBe(
        true,
      );
      expect(isOpenSourceModel(catalog, catalog.models.get("model:acme/closed-preview")!)).toBe(
        false,
      );
      expect(isOpenSourceModel(catalog, catalog.models.get("model:acme/open-deployed")!)).toBe(
        true,
      );
      expect(
        isCommunityDerivativeModel(catalog, catalog.models.get("model:comm/open-deployed-gguf")!),
      ).toBe(true);

      const official = buildOfficialSnapshot(catalog, {
        commit: fixedCommit,
        asOf: fixedAsOf,
        schemaCount: SCHEMA_NAMES.length,
      });

      expect(official.scope).toBe("official_only");
      expect(official.entities.models.map((m) => m.ref)).toEqual([
        "model:acme/closed-preview",
        "model:acme/open-deployed",
      ]);
      expect(official.entities.providers.map((p) => p.ref)).toEqual(["provider:cloud/cloud-ai"]);
      expect(official.entities.services.map((s) => s.ref)).toEqual([
        "service:cloud/cloud-ai/direct",
      ]);
      expect(official.entities.bindings.map((b) => b.ref)).toEqual([
        "service:cloud/cloud-ai/direct#bindings/open-deployed",
      ]);
      expect(official.entities.tariffs.map((t) => t.ref)).toEqual([
        "service:cloud/cloud-ai/direct#prices/open-deployed",
      ]);
      expect(official.entities.orgs.map((o) => o.ref)).toEqual([
        "org:acme/acme",
        "org:cloud/cloud",
      ]);
      expect(official.entities.sources.map((s) => s.ref)).toEqual([
        "source:acme/main",
        "source:cloud/pricing",
      ]);
      // source.authorityScope pruned of dropped open-undeployed model
      expect(
        (official.entities.sources[0]!.data as { authorityScope?: string[] }).authorityScope,
      ).toEqual(["model:acme/closed-preview", "model:acme/open-deployed"]);
      // externalRoutingAliases excludes duplicate "acme/open-deployed" and excluded models
      expect(official.computed.externalRoutingAliases).toEqual({
        "model:acme/closed-preview": ["acme/closed-preview-router"],
        "model:acme/open-deployed": ["partner-acme-open-deployed"],
      });

      // End-to-end buildRelease also writes registry.official.json matching buildOfficialSnapshot
      const built = buildRelease({
        rootDir: root,
        outDir,
        asOf: fixedAsOf,
        commit: fixedCommit,
      });
      const onDiskOfficial = JSON.parse(
        readFileSync(path.join(outDir, "registry.official.json"), "utf8"),
      ) as ReleaseSnapshot;
      expect(onDiskOfficial).toEqual(official);
      expect(built.manifest.officialCounts).toEqual(official.counts);
      expect(built.filesWritten).toContain("registry.official.json");
    } finally {
      rmSync(root, { recursive: true, force: true });
      rmSync(outDir, { recursive: true, force: true });
    }
  });
});
