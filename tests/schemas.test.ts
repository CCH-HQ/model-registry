import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { Glob } from "bun";
import {
  benchmarkSchema,
  bilingualText,
  bindingSchema,
  calendarSchema,
  collectJsoncDiagnostics,
  coverageSchema,
  currencyCode,
  decimalString,
  ENTITY_SCHEMAS,
  editJsoncPath,
  eventSchema,
  evidencePointerMap,
  familySchema,
  featureValue,
  flexibleTimestamp,
  getSchemaTopLevelKeys,
  historySchema,
  httpsUrl,
  iconSchema,
  isoDate,
  isoDateTimeOffset,
  JsoncDiagnosticError,
  modelSchema,
  nonEmptyString,
  nonNegativeDecimalString,
  orgSchema,
  parseEntityJsonc,
  parseJsonc,
  providerSchema,
  REF_KINDS,
  refSchema,
  resourceSchema,
  resultSchema,
  SCHEMA_FIELD_DOCS,
  SCHEMA_NAMES,
  serviceSchema,
  setPatch,
  snapshotSchema,
  sourceSchema,
  tariffSchema,
  trustPolicySchema,
  vocabSchema,
  watchSourceFormatSchema,
  watchSourceKindSchema,
  watchSourceSchema,
  watchSourceScopeSchema,
} from "../schemas/index.ts";
import { SCHEMA_FIELD_DOCS as PRIMITIVES_FIELD_DOCS } from "../schemas/primitives.ts";
import { runFieldsGen, validateFieldDocsCoverage } from "../tools/fields-gen.ts";
import { buildJsonSchema, runSchemaGen } from "../tools/schema-gen.ts";

const REPO_ROOT = path.resolve(import.meta.dir, "..");

function expectJsoncError(fn: () => unknown): JsoncDiagnosticError {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(JsoncDiagnosticError);
    return err as JsoncDiagnosticError;
  }
  throw new Error("Expected JsoncDiagnosticError to be thrown, but none was thrown");
}

describe("schemas/jsonc — strict JSONC parser & comment-preserving editor", () => {
  test("parses valid JSONC with single-line and block comments and safe integers", () => {
    const raw = `// Leading header comment
{
  /* block comment */
  "name": "DeepSeek-V4.1-Flash",
  "contextTokens": 128000,
  "zero": 0,
  "neg": -42,
  "maxSafe": ${Number.MAX_SAFE_INTEGER},
  "minSafe": ${Number.MIN_SAFE_INTEGER},
  "price": "0.2" // decimal string price
}
`;
    const parsed = parseJsonc(raw, { file: "test.jsonc" }) as Record<string, unknown>;
    expect(parsed.name).toBe("DeepSeek-V4.1-Flash");
    expect(parsed.contextTokens).toBe(128000);
    expect(parsed.zero).toBe(0);
    expect(parsed.neg).toBe(-42);
    expect(parsed.maxSafe).toBe(Number.MAX_SAFE_INTEGER);
    expect(parsed.minSafe).toBe(Number.MIN_SAFE_INTEGER);
    expect(parsed.price).toBe("0.2");
  });

  test("rejects trailing commas in objects and arrays with exact 1-based line:column", () => {
    const objTrailing = '{\n  "a": 1,\n  "b": 2,\n}\n';
    const errObj = expectJsoncError(() => parseJsonc(objTrailing, { file: "obj.jsonc" }));
    expect(errObj.code).toBe("JSONC_TRAILING_COMMA");
    expect(errObj.file).toBe("obj.jsonc");
    expect(errObj.line).toBe(3);
    expect(errObj.column).toBe(9);
    expect(errObj.fix.length).toBeGreaterThan(0);

    const arrTrailing = '{\n  "items": [\n    "x",\n    // trailing comment\n  ]\n}\n';
    const errArr = expectJsoncError(() => parseJsonc(arrTrailing, { file: "arr.jsonc" }));
    expect(errArr.code).toBe("JSONC_TRAILING_COMMA");
    expect(errArr.line).toBe(3);
    expect(errArr.column).toBe(8);
  });

  test("rejects syntax errors with exact 1-based line:column", () => {
    const bad = '{\n  "a": 1\n  "b": 2\n}\n';
    const err = expectJsoncError(() => parseJsonc(bad, { file: "syntax.jsonc" }));
    expect(err.code).toBe("JSONC_SYNTAX_ERROR");
    expect(err.file).toBe("syntax.jsonc");
    expect(err.line).toBe(3);
    expect(err.column).toBe(3);
  });

  test("rejects empty or comment-only documents", () => {
    const errCommentOnly = expectJsoncError(() =>
      parseJsonc("// only a comment\n", { file: "empty.jsonc" }),
    );
    expect(errCommentOnly.code).toBe("JSONC_EMPTY_DOCUMENT");
    expect(errCommentOnly.line).toBe(1);
    expect(errCommentOnly.column).toBe(1);

    const errBlank = expectJsoncError(() => parseJsonc("   \n  "));
    expect(errBlank.code).toBe("JSONC_EMPTY_DOCUMENT");
  });

  test("rejects duplicate keys at any nesting depth including Unicode-escaped keys", () => {
    // 1. Root duplicate
    const dupRoot = '{\n  "id": "a",\n  "id": "b"\n}\n';
    const errRoot = expectJsoncError(() => parseJsonc(dupRoot, { file: "dup-root.jsonc" }));
    expect(errRoot.code).toBe("JSONC_DUPLICATE_KEY");
    expect(errRoot.line).toBe(3);
    expect(errRoot.column).toBe(3);
    expect(errRoot.pointer).toBe("/id");

    // 2. Deeply nested duplicate inside array element with RFC 6901 escaping
    const dupNested =
      '{\n  "rules": [\n    {\n      "a/b": 1,\n      "nested": {\n        "k~1": "x",\n        "k~1": "y"\n      }\n    }\n  ]\n}\n';
    const errNested = expectJsoncError(() => parseJsonc(dupNested));
    expect(errNested.code).toBe("JSONC_DUPLICATE_KEY");
    expect(errNested.line).toBe(7);
    expect(errNested.column).toBe(9);
    expect(errNested.pointer).toBe("/rules/0/nested/k~01");

    // 3. Unicode-escaped duplicate key ("a" === "\u0061")
    const dupEscaped = '{\n  "nested": {\n    "alpha": 1,\n    "\\u0061lpha": 2\n  }\n}\n';
    const errEscaped = expectJsoncError(() => parseJsonc(dupEscaped));
    expect(errEscaped.code).toBe("JSONC_DUPLICATE_KEY");
    expect(errEscaped.line).toBe(4);
    expect(errEscaped.column).toBe(5);
    expect(errEscaped.pointer).toBe("/nested/alpha");
    expect(errEscaped.message).toContain("unescaped");
  });

  test("rejects floats, exponent literals, -0, and unsafe integers with 'Use a decimal string'", () => {
    const cases: Array<{ raw: string; pointer: string; line: number; col: number }> = [
      { raw: '{\n  "price": 0.25\n}\n', pointer: "/price", line: 2, col: 12 },
      { raw: '{\n  "price": 1.0\n}\n', pointer: "/price", line: 2, col: 12 },
      { raw: '{\n  "price": 1e3\n}\n', pointer: "/price", line: 2, col: 12 },
      { raw: '{\n  "negZero": -0\n}\n', pointer: "/negZero", line: 2, col: 14 },
      { raw: '{\n  "big": 9007199254740992\n}\n', pointer: "/big", line: 2, col: 10 },
      { raw: '{\n  "bigNeg": -9007199254740992\n}\n', pointer: "/bigNeg", line: 2, col: 13 },
    ];

    for (const c of cases) {
      const err = expectJsoncError(() => parseJsonc(c.raw));
      expect(err.code).toBe("JSONC_UNSAFE_NUMBER");
      expect(err.message).toContain("Use a decimal string");
      expect(err.pointer).toBe(c.pointer);
      expect(err.line).toBe(c.line);
      expect(err.column).toBe(c.col);
    }

    // Opt-in allowFiniteFloats permits canonical geometry decimals but still rejects unsafe integers
    const geom = parseJsonc('{ "scale": 0.68, "paddingRatio": 0.16 }', {
      allowFiniteFloats: true,
    }) as Record<string, unknown>;
    expect(geom.scale).toBe(0.68);
    expect(geom.paddingRatio).toBe(0.16);
    const unsafeWithFloatFlag = expectJsoncError(() =>
      parseJsonc('{ "big": 9007199254740992 }', { allowFiniteFloats: true }),
    );
    expect(unsafeWithFloatFlag.code).toBe("JSONC_UNSAFE_NUMBER");
    expect(unsafeWithFloatFlag.message).toContain("Use a decimal string");
  });

  test("editJsoncPath preserves comments, formatting, and untouched bytes while re-validating strictly", () => {
    const original = `// Header comment — must stay byte-identical
{
  // Name comment
  "name": "Example",
  "quotes": {
    /* Inline block comment */
    "CNY": {
      "input": "2", // keep this comment
      "output": "8"
    }
  }
}
`;
    const edited = editJsoncPath(original, ["quotes", "CNY", "output"], "12", {
      file: "tariff.jsonc",
    });

    expect(edited).toContain("// Header comment — must stay byte-identical");
    expect(edited).toContain("// Name comment");
    expect(edited).toContain("/* Inline block comment */");
    expect(edited).toContain('"input": "2", // keep this comment');
    expect(edited).toContain('"output": "12"');
    expect((parseJsonc(edited) as { quotes: { CNY: { output: string } } }).quotes.CNY.output).toBe(
      "12",
    );

    // Rejects writing a float through editJsoncPath
    const floatEditErr = expectJsoncError(() =>
      editJsoncPath(original, ["quotes", "CNY", "output"], 12.5),
    );
    expect(floatEditErr.code).toBe("JSONC_UNSAFE_NUMBER");
    expect(floatEditErr.message).toContain("Use a decimal string");

    // Rejects empty path
    const emptyPathErr = expectJsoncError(() => editJsoncPath(original, [], "x"));
    expect(emptyPathErr.code).toBe("JSONC_INVALID_EDIT");
  });
});

describe("schemas/primitives — Zod 4 strict io:input primitives", () => {
  test("nonEmptyString, decimalString, nonNegativeDecimalString reject coercion & malformed values", () => {
    expect(nonEmptyString.safeParse("ok").success).toBe(true);
    expect(nonEmptyString.safeParse("   \t\n ").success).toBe(false);
    expect(nonEmptyString.safeParse(123).success).toBe(false);

    for (const good of ["0", "0.006", "12.50", "-0.5", "1000000"]) {
      expect(decimalString.safeParse(good).success).toBe(true);
    }
    for (const bad of [0.5, 1, "01", ".5", "1.", "1e3", "+1", "", " 1"]) {
      expect(decimalString.safeParse(bad).success).toBe(false);
    }

    expect(nonNegativeDecimalString.safeParse("0").success).toBe(true);
    expect(nonNegativeDecimalString.safeParse("0.2").success).toBe(true);
    expect(nonNegativeDecimalString.safeParse("-0.1").success).toBe(false);
  });

  test("currencyCode, httpsUrl, isoDate, isoDateTimeOffset, flexibleTimestamp", () => {
    expect(currencyCode.safeParse("CNY").success).toBe(true);
    expect(currencyCode.safeParse("USD").success).toBe(true);
    expect(currencyCode.safeParse("usd").success).toBe(false);
    expect(currencyCode.safeParse("US").success).toBe(false);

    expect(httpsUrl.safeParse("https://api-docs.deepseek.com/quick_start/pricing").success).toBe(
      true,
    );
    expect(httpsUrl.safeParse("http://example.com").success).toBe(false);
    expect(httpsUrl.safeParse("javascript:alert(1)").success).toBe(false);

    expect(isoDate.safeParse("2026-04-15").success).toBe(true);
    expect(isoDate.safeParse("2024-02-29").success).toBe(true);
    expect(isoDate.safeParse("2026-02-30").success).toBe(false);

    expect(isoDateTimeOffset.safeParse("2026-04-15T12:00:00+08:00").success).toBe(true);
    expect(isoDateTimeOffset.safeParse("2026-04-15T04:00:00Z").success).toBe(true);
    expect(isoDateTimeOffset.safeParse("2026-04-15T12:00:00").success).toBe(false);

    for (const ts of ["2026", "2026-04", "2026-04-15", "2026-04-15T12:00:00+08:00"]) {
      expect(flexibleTimestamp.safeParse(ts).success).toBe(true);
    }
    for (const bad of ["2026-13", "2026-04-15T00:00:00", "2026/04/15", "Q2 2026"]) {
      expect(flexibleTimestamp.safeParse(bad).success).toBe(false);
    }
  });

  test("refSchema supports all 11 entity kinds with optional #fragment", () => {
    expect(REF_KINDS.length).toBe(11);
    for (const kind of REF_KINDS) {
      const schema = refSchema(kind);
      expect(schema.safeParse(`${kind}:acme/item-1`).success).toBe(true);
      expect(schema.safeParse(`${kind}:acme/item-1#frag/sub`).success).toBe(true);
      expect(schema.safeParse("other:acme/item-1").success).toBe(false);
      expect(schema.safeParse(`${kind}:ACME/item`).success).toBe(false);
      expect(schema.safeParse(`${kind}:no-slash`).success).toBe(false);
    }
    expect(refSchema("vocab").safeParse("vocab:price-units/core/per-m-tokens").success).toBe(true);
    expect(refSchema("service").safeParse("service:deepseek/deepseek/api").success).toBe(true);
    expect(refSchema("result").safeParse("result:swebench/verified/deepseek-v4").success).toBe(
      true,
    );
  });

  test("bilingualText, featureValue, setPatch, evidencePointerMap", () => {
    expect(bilingualText.safeParse({ "zh-CN": "中文", en: "English" }).success).toBe(true);
    expect(bilingualText.safeParse({ "zh-CN": "中文", en: "English", ja: "日本語" }).success).toBe(
      true,
    );
    expect(bilingualText.safeParse({ "zh-CN": "只有中文" }).success).toBe(false);
    expect(bilingualText.safeParse({ "zh-CN": "中文", en: "English", ja: "   " }).success).toBe(
      false,
    );

    expect(featureValue.safeParse(true).success).toBe(true);
    expect(featureValue.safeParse(false).success).toBe(true);
    expect(featureValue.safeParse("unknown").success).toBe(true);
    expect(featureValue.safeParse("true").success).toBe(false);

    expect(setPatch.safeParse({ add: ["json-schema"] }).success).toBe(true);
    expect(setPatch.safeParse({ add: ["a"], remove: ["b"] }).success).toBe(true);
    expect(setPatch.safeParse({ replace: ["only"] }).success).toBe(true);
    expect(setPatch.safeParse({}).success).toBe(false);
    expect(setPatch.safeParse({ replace: ["a"], add: ["b"] }).success).toBe(false);

    expect(
      evidencePointerMap.safeParse({
        "/quotes/CNY": "source:deepseek/pricing-2026-04",
        "/limits/contextWindow": [
          "https://api-docs.deepseek.com/quick_start/pricing",
          {
            source: "source:deepseek/pricing-2026-04",
            locator: "#context-window",
            observedAt: "2026-04-15",
          },
        ],
      }).success,
    ).toBe(true);
    expect(evidencePointerMap.safeParse({ quotes: "source:deepseek/pricing" }).success).toBe(false);
    expect(evidencePointerMap.safeParse({ "/quotes": [] }).success).toBe(false);
  });
});

describe("schemas/entities — all 19 strict entity schemas (positive & negative cases)", () => {
  test("1. org schema", () => {
    const valid = {
      name: "DeepSeek",
      localizedNames: { "zh-CN": "深度求索" },
      roles: ["lab", "provider"],
      description: { "zh-CN": "中国人工智能研究实验室。", en: "Chinese AI research lab." },
      homepage: "https://www.deepseek.com",
      country: "CN",
      verifiedDomains: ["deepseek.com", "api-docs.deepseek.com"],
      accounts: { github: ["deepseek-ai"], x: ["deepseek_ai"] },
      sources: ["source:deepseek/about"],
    };
    expect(orgSchema.safeParse(valid).success).toBe(true);
    expect(orgSchema.safeParse({ ...valid, extraField: true }).success).toBe(false);
    expect(orgSchema.safeParse({ ...valid, roles: [] }).success).toBe(false);
    expect(orgSchema.safeParse({ ...valid, homepage: "http://insecure.example.com" }).success).toBe(
      false,
    );
  });

  test("2. family schema", () => {
    const valid = {
      name: "DeepSeek-V4",
      publisher: "org:deepseek/deepseek",
      description: {
        "zh-CN": "第四代通用大语言模型家族。",
        en: "Fourth-generation general LLM family.",
      },
      positioning: ["flagship", "fast"],
      pointerScope: "subtree",
      recommendations: [
        {
          target: "model:deepseek/v4.1-flash",
          kind: "official",
          source: "source:deepseek/v4.1-flash-release",
          reviewedAt: "2026-04-15",
        },
      ],
    };
    expect(familySchema.safeParse(valid).success).toBe(true);
    expect(familySchema.safeParse({ ...valid, unknownKey: 1 }).success).toBe(false);
    expect(familySchema.safeParse({ ...valid, publisher: "provider:deepseek/api" }).success).toBe(
      false,
    );
  });

  test("3. model schema — pinned single/multi inherits, non-text models, community derivation, descriptionBasis", () => {
    const llmValid = {
      name: "DeepSeek-V4.1-Flash",
      family: "family:deepseek/v4",
      publisher: "org:deepseek/deepseek",
      revision: "2026-04-15",
      tasks: ["chat", "reasoning"],
      positioning: ["fast", "flagship"],
      stage: "ga",
      release: {
        date: "2026-04-15",
        source: "source:deepseek/v4.1-flash-release",
        sourceKind: "official_blog",
      },
      inherits: [
        { from: "model:deepseek/v4", revision: "2026-03-01", priority: 1 },
        { from: "model:deepseek/v4-vision", revision: "2026-03-10", priority: 2 },
      ],
      modalities: {
        input: ["text", "image"],
        output: ["text"],
        inputFormats: { add: ["pdf"], remove: ["legacy-xml"] },
        ingestionPaths: { pdf: "server_ocr" },
      },
      limits: {
        contextWindow: { raw: "128K", exact: 131072 },
        maxOutputTokens: 8192,
        thinkingIncludedInOutput: true,
      },
      reasoning: {
        supported: true,
        toggleable: true,
        defaultEffort: "medium",
        effortLevels: ["low", "medium", "high"],
        thinkingIncludedInOutput: true,
      },
      features: {
        function_calling: true,
        structured_outputs: { state: "conditional", conditions: ["non-reasoning mode"] },
        computer_use: "unknown",
        web_search: false,
      },
      parameters: {
        temperature: {
          behavior: "ignored",
          when: "thinking=enabled",
          note: "No-op in thinking mode",
        },
      },
      description: {
        "zh-CN":
          "DeepSeek-V4.1-Flash 是 DeepSeek-V4 系列面向低延迟高吞吐场景的快速通用模型，主打多步推理与工具调用。",
        en: "DeepSeek-V4.1-Flash is the fast, high-throughput member of the DeepSeek-V4 family focused on multi-step reasoning and tool use.",
      },
      descriptionBasis: {
        "zh-CN": {
          factPaths: ["/limits/contextWindow", "/features/function_calling"],
          revision: "2026-04-15",
          factFingerprint: "sha256:abcdef0123456789",
          reviewedAt: "2026-04-15",
        },
        en: {
          factPaths: ["/limits/contextWindow", "/features/function_calling"],
          revision: "2026-04-15",
          factFingerprint: "sha256:abcdef0123456789",
          reviewedAt: "2026-04-15",
        },
      },
      evidence: {
        "/limits/contextWindow": "source:deepseek/v4.1-flash-release",
      },
    };
    expect(modelSchema.safeParse(llmValid).success).toBe(true);

    // Non-text model (video/image/audio) works cleanly WITHOUT forcing contextWindow or maxOutputTokens
    const videoModelValid = {
      name: "Kling-2.1-Pro",
      family: "family:kuaishou/kling",
      tasks: ["video-generation"],
      release: {
        date: "2026-02",
        source: "https://klingai.com/release-notes",
      },
      modalities: { input: ["text", "image"], output: ["video"] },
      limits: {
        maxDurationSeconds: "10",
        resolutions: ["1920x1080"],
        aspectRatios: ["16:9", "9:16"],
        frameRates: ["30"],
      },
      description: {
        "zh-CN": "支持文生视频与图生视频的 1080p 视频生成模型。",
        en: "1080p text-to-video and image-to-video generation model.",
      },
    };
    expect(modelSchema.safeParse(videoModelValid).success).toBe(true);

    // Community derived model
    const derivedValid = {
      name: "DeepSeek-V4-GGUF-Q4_K_M",
      family: "family:deepseek/v4",
      tasks: ["chat"],
      release: { dateStatus: "pending", source: "https://huggingface.co/unsloth/DeepSeek-V4-GGUF" },
      derivedFrom: [
        {
          baseModel: "model:deepseek/v4",
          method: "quantized",
          author: "org:unsloth/unsloth",
          modelCard: "https://huggingface.co/unsloth/DeepSeek-V4-GGUF",
          license: "MIT",
          quantization: "Q4_K_M",
        },
      ],
      architecture: {
        openWeights: true,
        license: "MIT",
        parameters: {
          total: { raw: "671B", approximate: true },
          activePerToken: { raw: "37B", approximate: true },
        },
      },
      description: { "zh-CN": "社区 4-bit 量化版本。", en: "Community 4-bit quantized build." },
    };
    expect(modelSchema.safeParse(derivedValid).success).toBe(true);

    // Negatives: unpinned inherits (missing revision), release missing both date & pending, unknown top-level key
    expect(
      modelSchema.safeParse({
        ...videoModelValid,
        inherits: { from: "model:kuaishou/kling-2.0" },
      }).success,
    ).toBe(false);
    expect(
      modelSchema.safeParse({
        ...videoModelValid,
        release: { source: "https://klingai.com/release-notes" },
      }).success,
    ).toBe(false);
    expect(modelSchema.safeParse({ ...videoModelValid, unexpected: "nope" }).success).toBe(false);
  });

  test("4. snapshot schema", () => {
    const valid = {
      key: "20260415",
      model: "model:deepseek/v4.1-flash",
      officialName: "DeepSeek-V4.1-Flash-20260415",
      revision: "2026-04-15",
      releasedAt: "2026-04-15",
      source: "source:deepseek/v4.1-flash-release",
      predecessorSnapshot: { snapshot: "20260301", revision: "2026-03-01" },
      changes: { "zh-CN": "提升长上下文稳定性。", en: "Improved long-context stability." },
    };
    expect(snapshotSchema.safeParse(valid).success).toBe(true);
    expect(snapshotSchema.safeParse({ ...valid, extra: true }).success).toBe(false);
    expect(snapshotSchema.safeParse({ key: "20260415" }).success).toBe(false);
  });

  test("5. provider schema", () => {
    const valid = {
      name: "DeepSeek Official API",
      operator: "org:deepseek/deepseek",
      brandOwner: "org:deepseek/deepseek",
      iconFallbackOrg: "org:deepseek/deepseek",
      description: { "zh-CN": "深度求索官方 API 服务。", en: "Official DeepSeek API platform." },
      homepage: "https://platform.deepseek.com",
      supportedCurrencies: ["CNY", "USD"],
    };
    expect(providerSchema.safeParse(valid).success).toBe(true);
    expect(providerSchema.safeParse({ ...valid, supportedCurrencies: ["cny"] }).success).toBe(
      false,
    );
    expect(providerSchema.safeParse({ ...valid, rogue: 1 }).success).toBe(false);
  });

  test("6. service schema — 5-axis channel taxonomy", () => {
    const valid = {
      name: "AWS Bedrock EU Frankfurt",
      provider: "provider:aws/bedrock",
      seller: "org:amazon/aws",
      operator: "org:amazon/aws",
      billingEntity: "org:amazon/aws-emea",
      channel: {
        origin: "partner",
        sale: "direct",
        operation: "managedPartner",
        routing: "native",
        authorization: "confirmed",
      },
      protocols: ["aws-bedrock-converse", "anthropic-messages"],
      accessRegion: "eu-central-1",
      processingScope: "eu",
    };
    expect(serviceSchema.safeParse(valid).success).toBe(true);
    // Missing one of the 5 channel axes fails
    expect(
      serviceSchema.safeParse({
        ...valid,
        channel: {
          origin: "partner",
          sale: "direct",
          operation: "managedPartner",
          routing: "native",
        },
      }).success,
    ).toBe(false);
    expect(serviceSchema.safeParse({ ...valid, protocols: [] }).success).toBe(false);
  });

  test("7. binding schema — verified vs undisclosed target refinements", () => {
    const verifiedValid = {
      callId: "deepseek-chat",
      service: "service:deepseek/api",
      aliasKind: "rolling",
      target: "model:deepseek/v4.1-flash#snapshots/20260415",
      targetState: "verified",
      status: "active",
      offers: ["deepseek-chat-standard"],
      observedAt: "2026-04-15",
    };
    expect(bindingSchema.safeParse(verifiedValid).success).toBe(true);

    // Undisclosed target without `target` is valid
    expect(
      bindingSchema.safeParse({
        callId: "auto-best",
        targetState: "undisclosed",
      }).success,
    ).toBe(true);

    // Verified target WITHOUT `target` fails refinement
    expect(
      bindingSchema.safeParse({
        callId: "deepseek-chat",
        targetState: "verified",
      }).success,
    ).toBe(false);
  });

  test("8. tariff schema — multi-currency native quotes, whole_request & graduated tiers, holiday schedule, combinations", () => {
    const valid = {
      offer: "deepseek-chat-standard",
      service: "service:deepseek/api",
      callIds: ["deepseek-chat"],
      observedOn: "2026-04-15",
      unit: "per_M_tokens",
      coverage: "complete",
      quotes: {
        CNY: {
          source: "source:deepseek/pricing-cn-2026-04",
          unit: "per_M_tokens",
          charges: {
            input: "2",
            cacheRead: "0.2",
            output: "8",
          },
          rateTables: {
            peak: { input: "2", output: "8" },
            offPeak: { input: "1", output: "4" },
          },
          rules: {
            longContextWhole: {
              kind: "volume",
              mode: "whole_request",
              basis: "inputTokens",
              includesCacheRead: true,
              affects: ["input", "output"],
              bands: {
                standard: { lte: 128000, input: "2", output: "8" },
                extended: { gt: 128000, input: "4", output: "16" },
              },
            },
            graduatedTier: {
              kind: "volume",
              mode: "graduated",
              basis: "inputTokens",
              affects: ["input"],
              bands: {
                tier1: { lte: 200000, charges: { input: "2" } },
                tier2: { gt: 200000, charges: { input: "3" } },
              },
            },
            holidaySchedule: {
              kind: "schedule",
              timezone: "Asia/Shanghai",
              calendar: "calendar:cn/statutory-2026",
              weekdays: [1, 2, 3, 4, 5],
              exclude: ["statutoryHoliday"],
              makeupWorkdaysAsWorkdays: true,
              windows: [{ start: "00:30", end: "08:30", rate: "offPeak" }],
              defaultRate: "peak",
              timeBasis: "request_start",
            },
            priorityTier: {
              kind: "service_tier",
              tier: "priority",
              effect: "multiplier",
              affects: ["input", "output"],
              multiplier: "1.5",
              when: {
                all: [
                  { kind: "header", header: "x-tier", op: "eq", value: "priority" },
                  { not: { kind: "batch", field: "batch", op: "eq", value: true } },
                ],
              },
            },
          },
        },
        USD: {
          source: "source:deepseek/pricing-intl-2026-04",
          unit: "per_M_tokens",
          charges: {
            input: "0.28",
            cacheRead: "0.028",
            output: "1.12",
          },
        },
      },
      combinations: [
        {
          kind: "stack",
          order: ["longContextWhole", "holidaySchedule"],
          basis: "previous_result",
          charges: ["input", "output"],
        },
        { kind: "exclusive", members: ["holidaySchedule", "priorityTier"] },
        { kind: "replace", target: "graduatedTier", replacedBy: "longContextWhole" },
        {
          kind: "unconfirmed",
          members: ["graduatedTier", "priorityTier"],
          reason: "Awaiting official clarification on combined billing order.",
        },
      ],
      evidence: {
        "/quotes/CNY/charges": "source:deepseek/pricing-cn-2026-04",
        "/quotes/USD/charges": "source:deepseek/pricing-intl-2026-04",
      },
    };
    expect(tariffSchema.safeParse(valid).success).toBe(true);

    // Negatives: numeric float price instead of decimal string, lowercase currency key, empty quotes
    expect(
      tariffSchema.safeParse({
        offer: "bad-numeric",
        quotes: {
          USD: { source: "https://example.com/p", charges: { input: 0.28 } },
        },
      }).success,
    ).toBe(false);
    expect(
      tariffSchema.safeParse({
        offer: "bad-currency",
        quotes: {
          usd: { source: "https://example.com/p", charges: { input: "0.28" } },
        },
      }).success,
    ).toBe(false);
    expect(tariffSchema.safeParse({ offer: "empty-quotes", quotes: {} }).success).toBe(false);
  });

  test("9. resource schema", () => {
    const valid = {
      name: "OpenAI Code Interpreter Container",
      owner: "provider:openai/openai",
      category: "container_runtime",
      description: {
        "zh-CN": "Code Interpreter 沙箱容器。",
        en: "Code Interpreter sandbox container.",
      },
      meter: "per_container",
      invocationModes: ["responses_api"],
      quotes: {
        USD: {
          source: "source:openai/pricing-2026",
          unit: "per_container",
          charges: { container: "0.03" },
        },
      },
      sources: ["source:openai/pricing-2026"],
    };
    expect(resourceSchema.safeParse(valid).success).toBe(true);
    expect(resourceSchema.safeParse({ ...valid, quotes: {} }).success).toBe(false);
    expect(resourceSchema.safeParse({ ...valid, category: "invalid" }).success).toBe(false);
  });

  test("10. calendar schema (locked interface)", () => {
    const valid = {
      id: "calendar:cn/statutory-2026",
      name: { "zh-CN": "2026 年中国法定节假日", en: "China 2026 Statutory Holidays" },
      timezone: "Asia/Shanghai",
      coveredFrom: "2026-01-01",
      coveredThrough: "2026-12-31",
      statutoryHolidays: [{ date: "2026-01-01", name: "元旦" }],
      makeupWorkdays: [{ date: "2026-01-04", name: "元旦调休上班" }],
      sources: ["source:cn/state-council-holidays-2026"],
    };
    expect(calendarSchema.safeParse(valid).success).toBe(true);
    // coveredFrom > coveredThrough fails refinement
    expect(
      calendarSchema.safeParse({
        ...valid,
        coveredFrom: "2026-12-31",
        coveredThrough: "2026-01-01",
      }).success,
    ).toBe(false);
  });

  test("11. benchmark schema (locked interface)", () => {
    const valid = {
      id: "benchmark:swebench/verified",
      name: "SWE-bench Verified",
      maintainer: "org:swebench/princeton-nlp",
      version: "2024-08",
      task: "coding",
      subsets: [{ key: "full", name: "500 human-validated tasks", sampleCount: 500 }],
      metric: "resolved_rate",
      unit: "percent",
      range: { min: "0", max: "100" },
      direction: "higher_is_better",
      description: {
        "zh-CN": "人工核验的真实 GitHub Issue 修复评测基准。",
        en: "Human-validated real-world GitHub issue resolution benchmark.",
      },
      sources: ["source:benchmarks/swebench-verified"],
    };
    expect(benchmarkSchema.safeParse(valid).success).toBe(true);
    expect(benchmarkSchema.safeParse({ ...valid, direction: "sideways" }).success).toBe(false);
    expect(benchmarkSchema.safeParse({ ...valid, range: { min: 0, max: 100 } }).success).toBe(
      false,
    );
  });

  test("12. result schema", () => {
    const valid = {
      benchmark: "benchmark:swebench/verified",
      resultKind: "benchmark_score",
      reporterRelation: "benchmark_maintainer",
      executor: "org:swebench/princeton-nlp",
      reporter: "org:swebench/princeton-nlp",
      method: "official_harness",
      target: { model: "model:deepseek/v4.1-flash", snapshot: "20260415" },
      evaluatedAt: "2026-04-16",
      observedAt: "2026-04-16T10:00:00Z",
      config: {
        thinking: true,
        effort: "high",
        temperature: "0",
        harnessVersion: "1.2.0",
        runs: 1,
      },
      score: {
        value: "74.6",
        metric: "resolved_rate",
        unit: "percent",
        sampleSize: 500,
      },
      source: "source:benchmarks/swebench-leaderboard-2026-04",
    };
    expect(resultSchema.safeParse(valid).success).toBe(true);
    expect(resultSchema.safeParse({ ...valid, score: { value: 74.6 } }).success).toBe(false);
    expect(resultSchema.safeParse({ ...valid, reporterRelation: "hearsay" }).success).toBe(false);
  });

  test("13. source schema (locked interface)", () => {
    const valid = {
      id: "source:deepseek/pricing-cn-2026-04",
      url: "https://api-docs.deepseek.com/zh-cn/quick_start/pricing",
      kind: "pricing_page",
      publisher: "org:deepseek/deepseek",
      title: "DeepSeek API Models & Pricing",
      publishedAt: "2026-04-15",
      retrievedAt: "2026-04-15T09:00:00+08:00",
      authorityScope: ["pricing", "limits"],
    };
    expect(sourceSchema.safeParse(valid).success).toBe(true);
    expect(sourceSchema.safeParse({ ...valid, url: "http://insecure.example.com" }).success).toBe(
      false,
    );
    expect(sourceSchema.safeParse({ ...valid, kind: "rumor_mill" }).success).toBe(false);
  });

  test("14. event schema — retirementKind (hard|tentative|not_before|pending) refinements", () => {
    const base = {
      kind: "retirement_notice" as const,
      subject: "model:openai/gpt-4o-mini",
      scope: { level: "model_global" as const },
      authority: "vendor_official" as const,
      announcedAt: "2026-03-01",
      checkedAt: "2026-04-15",
      source: "source:openai/deprecations-2026",
      locator: "#gpt-4o-mini",
      rawStatusText: "Planned retirement on 2026-10-01.",
    };

    for (const retirementKind of ["hard", "tentative", "not_before"] as const) {
      expect(
        eventSchema.safeParse({
          ...base,
          retirement: { date: "2026-10-01", retirementKind },
        }).success,
      ).toBe(true);
    }
    expect(
      eventSchema.safeParse({
        ...base,
        retirement: { retirementKind: "pending" },
      }).success,
    ).toBe(true);

    // hard without date fails; pending WITH date fails
    expect(eventSchema.safeParse({ ...base, retirement: { retirementKind: "hard" } }).success).toBe(
      false,
    );
    expect(
      eventSchema.safeParse({
        ...base,
        retirement: { retirementKind: "pending", date: "2026-10-01" },
      }).success,
    ).toBe(false);
  });

  test("15. icon schema (locked interface) — rights & derived recipe refinements", () => {
    const officialValid = {
      variant: "color",
      source: "https://example.com/brand",
      rightsUrl: "https://example.com/brand/trademarks",
      redistribution: "allowed",
      modification: "allowed",
      origin: "official",
      file: "color.svg",
      viewBox: "0 0 24 24",
      themes: ["light", "dark"],
    };
    expect(iconSchema.safeParse(officialValid).success).toBe(true);

    const derivedValid = {
      ...officialValid,
      variant: "square-bg",
      origin: "derived",
      file: "square-bg.svg",
      recipe: {
        sourceVariant: "color",
        recipeVersion: "1.0.0",
        canvas: 64,
        background: "#FFFFFF",
        scale: 0.68,
        offsetX: 0,
        offsetY: 0,
        cornerRadius: 12,
        paddingRatio: 0.16,
      },
    };
    expect(iconSchema.safeParse(derivedValid).success).toBe(true);

    // Derived icon without recipe fails refinement
    expect(
      iconSchema.safeParse({
        ...officialValid,
        variant: "mono",
        origin: "derived",
      }).success,
    ).toBe(false);

    // linkOnly with local file fails refinement
    expect(
      iconSchema.safeParse({
        ...officialValid,
        redistribution: "linkOnly",
        file: "color.svg",
      }).success,
    ).toBe(false);
  });

  test("16. vocab schema (locked interface)", () => {
    const valid = {
      domain: "price-units",
      key: "per-m-tokens",
      code: "per_M_tokens",
      name: { "zh-CN": "每百万 Token", en: "Per Million Tokens" },
      definition: { "zh-CN": "按每 1,000,000 个 Token 计费。", en: "Billed per 1,000,000 tokens." },
      examples: ["input", "output"],
      dimension: "tokens",
      denominator: "1000000",
    };
    expect(vocabSchema.safeParse(valid).success).toBe(true);
    expect(vocabSchema.safeParse({ ...valid, parent: "model:acme/x" }).success).toBe(false);
  });

  test("17. history schema — bitemporal effective + recordedAt & pointer patches", () => {
    const valid = {
      changeId: "2026-04-15-price-drop",
      subject: "provider:deepseek/deepseek",
      subjectPath: "providers/deepseek/deepseek/tariffs/deepseek-chat.jsonc",
      revision: "2026-04-15",
      previousRevision: "2026-03-01",
      changeKind: "pricing_change",
      effective: {
        kind: "effective",
        from: "2026-04-15T00:00:00+08:00",
        until: "2026-09-01T00:00:00+08:00",
      },
      recordedAt: "2026-04-15T09:15:00+08:00",
      actor: { id: "maintainer:ding", role: "maintainer" },
      reason: "Official DeepSeek April price adjustment",
      patches: [
        {
          op: "replace",
          path: "/quotes/CNY/charges/input",
          oldValue: "4",
          newValue: "2",
        },
      ],
      sources: ["source:deepseek/pricing-cn-2026-04"],
    };
    expect(historySchema.safeParse(valid).success).toBe(true);
    // Naive recordedAt (without timezone offset) fails
    expect(
      historySchema.safeParse({
        ...valid,
        recordedAt: "2026-04-15T09:15:00",
      }).success,
    ).toBe(false);
    // Patch path not starting with '/' fails
    expect(
      historySchema.safeParse({
        ...valid,
        patches: [{ op: "replace", path: "quotes/CNY", newValue: "2" }],
      }).success,
    ).toBe(false);
  });

  test("18. coverage schema — covered / excluded with reason / pending refinements", () => {
    const valid = {
      lab: "org:deepseek/deepseek",
      group: "cn_frontier",
      baselineDate: "2026-04-15",
      scope: { includeRetired: true, includePreview: true },
      officialCatalogs: [
        {
          url: "https://api-docs.deepseek.com/quick_start/pricing",
          kind: "pricing_page",
          checkedAt: "2026-04-15",
        },
      ],
      models: [
        {
          officialName: "DeepSeek-V4.1-Flash",
          callId: "deepseek-chat",
          modelRef: "model:deepseek/v4.1-flash",
          status: "covered",
        },
        {
          officialName: "DeepSeek-Internal-Canary",
          status: "excluded",
          reason: "Private invite-only endpoint not publicly documented.",
        },
      ],
      pricingUnits: [
        {
          unit: "per_M_tokens",
          serviceRef: "service:deepseek/api",
          tariffOffer: "deepseek-chat-standard",
          status: "covered",
        },
      ],
    };
    expect(coverageSchema.safeParse(valid).success).toBe(true);
    // Covered model without modelRef fails refinement
    expect(
      coverageSchema.safeParse({
        ...valid,
        models: [{ officialName: "MissingRef", status: "covered" }],
      }).success,
    ).toBe(false);
    // Excluded model without reason fails refinement
    expect(
      coverageSchema.safeParse({
        ...valid,
        models: [{ officialName: "NoReason", status: "excluded" }],
      }).success,
    ).toBe(false);
  });

  test("19. trust-policy schema — validates real governance/trust-policy.jsonc", () => {
    const tpPath = path.join(REPO_ROOT, "governance", "trust-policy.jsonc");
    const raw = readFileSync(tpPath, "utf8");
    const parsed = parseEntityJsonc("trust-policy", raw, { file: "governance/trust-policy.jsonc" });
    expect(parsed.schemaVersion).toBe("1.0.0");
    expect(parsed.protectedPaths).toContain("schemas/**");
    expect(parsed.principals.length).toBeGreaterThanOrEqual(1);

    // Negative cases
    expect(trustPolicySchema.safeParse({ ...parsed, extraKey: true }).success).toBe(false);
    expect(trustPolicySchema.safeParse({ ...parsed, protectedPaths: [] }).success).toBe(false);
  });
});

describe("live repository corpus validation (vocab, calendars, benchmarks, sources)", () => {
  test("every real JSONC file in vocab/, calendars/, benchmarks/, and sources/ passes strict JSONC & Zod schemas", () => {
    const suites: Array<[string, string, keyof typeof ENTITY_SCHEMAS]> = [
      ["vocab", "vocab/**/*.jsonc", "vocab"],
      ["calendars", "calendars/**/*.jsonc", "calendar"],
      ["benchmarks", "benchmarks/**/*.jsonc", "benchmark"],
      ["sources", "sources/**/*.jsonc", "source"],
    ];

    let totalChecked = 0;
    for (const [, pattern, schemaName] of suites) {
      for (const relPath of new Glob(pattern).scanSync(REPO_ROOT)) {
        const raw = readFileSync(path.join(REPO_ROOT, relPath), "utf8");
        expect(() => parseEntityJsonc(schemaName, raw, { file: relPath })).not.toThrow();
        totalChecked += 1;
      }
    }
    expect(totalChecked).toBeGreaterThan(0);
  });

  test("all 6 .agents/skills/*/examples/good.jsonc files pass strict parseEntityJsonc with zero errors", () => {
    const skillExamples: Record<string, keyof typeof ENTITY_SCHEMAS> = {
      ".agents/skills/maintain-offers/examples/good.jsonc": "tariff",
      ".agents/skills/manage-entities/examples/good.jsonc": "vocab",
      ".agents/skills/manage-icons/examples/good.jsonc": "icon",
      ".agents/skills/record-model/examples/good.jsonc": "model",
      ".agents/skills/verify-events-and-results/examples/good.jsonc": "event",
      ".agents/skills/write-descriptions/examples/good.jsonc": "model",
    };

    const discovered = [
      ...new Glob(".agents/skills/*/examples/good.jsonc").scanSync(REPO_ROOT),
    ].sort();
    expect(discovered).toEqual(Object.keys(skillExamples).sort());

    for (const [relPath, schemaName] of Object.entries(skillExamples)) {
      const raw = readFileSync(path.join(REPO_ROOT, relPath), "utf8");
      const { diagnostics, value } = collectJsoncDiagnostics(raw, {
        file: relPath,
        allowFiniteFloats: schemaName === "icon",
      });
      expect(diagnostics, `${relPath} JSONC syntax`).toEqual([]);
      if (Array.isArray(value)) {
        expect(value.length, `${relPath} should be non-empty array`).toBeGreaterThan(0);
        for (const item of value) {
          expect(() => ENTITY_SCHEMAS[schemaName].parse(item)).not.toThrow();
        }
      } else {
        expect(() => parseEntityJsonc(schemaName, raw, { file: relPath })).not.toThrow();
      }
    }
  });
});

describe("JSON Schema Draft 2020-12 export & bilingual field dictionary invariants", () => {
  test("all 19 schemas export cleanly to JSON Schema Draft 2020-12 with additionalProperties: false and zero drift", async () => {
    expect(SCHEMA_NAMES.length).toBe(19);
    expect(Object.keys(ENTITY_SCHEMAS).length).toBe(19);

    for (const name of SCHEMA_NAMES) {
      const js = buildJsonSchema(name);
      expect(js.$schema).toBe("https://json-schema.org/draft/2020-12/schema");
      expect(js.type).toBe("object");
      expect(js.additionalProperties).toBe(false);
      const props = js.properties as Record<string, { description?: string }>;
      for (const key of getSchemaTopLevelKeys(ENTITY_SCHEMAS[name])) {
        expect(props[key]?.description).toBeTruthy();
      }
    }

    const checkResult = await runSchemaGen({ check: true });
    expect(checkResult.ok).toBe(true);
    expect(checkResult.drifted).toEqual([]);
    expect(checkResult.extra).toEqual([]);
  });

  test("SCHEMA_FIELD_DOCS covers every top-level key across all 19 schemas and docs/fields/*.md has zero drift", async () => {
    expect(PRIMITIVES_FIELD_DOCS).toBe(SCHEMA_FIELD_DOCS);
    const errors = validateFieldDocsCoverage();
    expect(errors).toEqual([]);

    const checkResult = await runFieldsGen({ check: true });
    expect(checkResult.ok).toBe(true);
    expect(checkResult.drifted).toEqual([]);
    expect(checkResult.extra).toEqual([]);
  });
});

describe("watchSourceSchema, org.watchSources & provider.watchSources", () => {
  const baseOrg = {
    name: "OpenAI",
    roles: ["lab", "provider"],
    description: {
      "zh-CN": "OpenAI 是专注基础语言、推理与多模态模型研发的研究实验室与开发者 API 提供商。",
      en: "OpenAI is a research lab and developer API provider building language, reasoning, and multimodal foundation models.",
    },
    homepage: "https://openai.com/",
  };

  const baseProvider = {
    name: "OpenRouter",
    operator: "org:openrouter/openrouter",
    description: {
      "zh-CN": "OpenRouter 提供多上游模型聚合与统一美元结算的兼容 API 路由平台。",
      en: "OpenRouter operates a multi-upstream aggregation API gateway with unified USD billing.",
    },
    homepage: "https://openrouter.ai/",
  };

  test("accepts valid org.watchSources and provider.watchSources covering all kinds, formats, scopes, and real examples", () => {
    const allKinds = watchSourceKindSchema.options;
    const allFormats = watchSourceFormatSchema.options;
    const allScopes = watchSourceScopeSchema.options;
    const allKindEntries = allKinds.map((kind, i) => ({
      url: `https://example.com/watch/${kind}`,
      kind,
      format: allFormats[i % allFormats.length],
      scope: [allScopes[i % allScopes.length]],
      authRequired: kind === "models_api",
      official: kind !== "cloud_catalog",
      provider: "provider:openai/openai",
      label: `Watch ${kind}`,
      notes: `Watcher note for ${kind}`,
    }));

    const parsedOrgAllKinds = orgSchema.parse({
      ...baseOrg,
      watchSources: allKindEntries,
    });
    expect(parsedOrgAllKinds.watchSources?.length).toBe(allKinds.length);

    // Real-world examples across vendors & providers
    const realOrg = orgSchema.parse({
      ...baseOrg,
      watchSources: [
        {
          url: "https://github.com/openai/codex/blob/main/codex-rs/models-manager/models.json",
          kind: "sdk_config",
          format: "json",
          scope: ["new_models", "model_specs"],
          authRequired: false,
          official: true,
          label: "OpenAI Codex CLI models.json",
        },
        {
          url: "https://openai.com/news/",
          kind: "news_blog",
          format: "html",
          scope: ["new_models", "changelog"],
          authRequired: false,
          official: true,
          label: "OpenAI News",
        },
        {
          url: "https://api-docs.deepseek.com/updates",
          kind: "changelog",
          format: "html",
          scope: ["new_models", "changelog"],
          authRequired: false,
          official: true,
        },
        {
          url: "https://docs.z.ai/release-notes/new-released",
          kind: "changelog",
          format: "html",
          scope: ["new_models", "changelog"],
        },
        {
          url: "https://platform.kimi.com/docs/pricing/chat",
          kind: "pricing_page",
          format: "html",
          scope: ["pricing"],
        },
        {
          url: "https://platform.minimax.io/docs/pricing/overview",
          kind: "pricing_page",
          format: "html",
          scope: ["pricing"],
        },
      ],
    });
    expect(realOrg.watchSources?.length).toBe(6);

    const realProvider = providerSchema.parse({
      ...baseProvider,
      watchSources: [
        {
          url: "https://openrouter.ai/api/v1/models",
          kind: "models_api",
          format: "json",
          scope: ["new_models", "model_specs", "pricing"],
          authRequired: false,
          official: true,
          provider: "provider:openrouter/openrouter",
          label: "OpenRouter Public Models API",
          notes: "Returns active model catalog with pricing and context lengths.",
        },
        {
          url: "https://openrouter.ai/docs/llms.txt",
          kind: "llms_txt",
          format: "markdown",
          scope: ["new_models", "model_specs"],
          authRequired: false,
          official: true,
        },
      ],
    });
    expect(realProvider.watchSources?.length).toBe(2);

    // Minimal entry (only required url + kind) is valid
    const minimal = watchSourceSchema.parse({
      url: "https://example.com/feed.xml",
      kind: "rss_atom",
    });
    expect(minimal.kind).toBe("rss_atom");
    expect(minimal.format).toBeUndefined();
    expect(minimal.scope).toBeUndefined();
  });

  test("strictly rejects unknown properties, empty arrays, non-HTTPS URLs, and invalid enums/refs", () => {
    // Unknown property on watchSourceSchema
    expect(() =>
      watchSourceSchema.parse({
        url: "https://openai.com/news/",
        kind: "news_blog",
        pollIntervalSeconds: 300,
      }),
    ).toThrow();

    // Empty watchSources array on org and provider
    expect(() => orgSchema.parse({ ...baseOrg, watchSources: [] })).toThrow();
    expect(() => providerSchema.parse({ ...baseProvider, watchSources: [] })).toThrow();

    // Non-HTTPS URLs
    for (const badUrl of [
      "http://openai.com/news/",
      "ftp://openai.com/models.json",
      "file:///etc/hosts",
      "not-a-url",
      "",
    ]) {
      expect(() => watchSourceSchema.parse({ url: badUrl, kind: "news_blog" })).toThrow();
    }

    // Invalid kind, format, scope, empty scope
    expect(() =>
      watchSourceSchema.parse({ url: "https://openai.com/news/", kind: "scraper" }),
    ).toThrow();
    expect(() =>
      watchSourceSchema.parse({
        url: "https://openai.com/news/",
        kind: "news_blog",
        format: "pdf",
      }),
    ).toThrow();
    expect(() =>
      watchSourceSchema.parse({
        url: "https://openai.com/news/",
        kind: "news_blog",
        scope: [],
      }),
    ).toThrow();
    expect(() =>
      watchSourceSchema.parse({
        url: "https://openai.com/news/",
        kind: "news_blog",
        scope: ["unknown_scope"],
      }),
    ).toThrow();

    // Invalid provider ref & empty label/notes & wrong boolean types
    expect(() =>
      watchSourceSchema.parse({
        url: "https://openai.com/news/",
        kind: "news_blog",
        provider: "org:openai/openai",
      }),
    ).toThrow();
    expect(() =>
      watchSourceSchema.parse({
        url: "https://openai.com/news/",
        kind: "news_blog",
        label: "   ",
      }),
    ).toThrow();
    expect(() =>
      watchSourceSchema.parse({
        url: "https://openai.com/news/",
        kind: "news_blog",
        notes: "",
      }),
    ).toThrow();
    expect(() =>
      watchSourceSchema.parse({
        url: "https://openai.com/news/",
        kind: "news_blog",
        authRequired: "false",
      }),
    ).toThrow();
  });
});
