import { afterEach, describe, expect, setDefaultTimeout, test } from "bun:test";

setDefaultTimeout(120_000);

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  deepCloneJson,
  deleteByJsonPointer,
  encodeJsonPointer,
  evaluateBindingAt,
  evaluateLifecycle,
  generateHistoryEntry,
  getByJsonPointer,
  getTransitiveDependents,
  loadRegistry,
  parseFlexibleTimestamp,
  type RegistryCatalog,
  replayHistory,
  resolveEntityRef,
  resolveFamilyPointers,
  resolveHardRetirementDeadline,
  resolveInheritance,
  setByJsonPointer,
  splitJsonPointer,
  validateCatalog,
  validateHistory,
  validateInheritance,
  validateRegistry,
  zonedLocalDateTimeToEpochMs,
} from "../rules/index.ts";
import {
  flexibleTimestamp,
  type History,
  isoDate,
  isoDateTimeOffset,
  isValidFlexibleTimestamp,
  isValidIsoDate,
  isValidIsoDateTimeOffset,
  type Model,
  parseValidatedTimestampParts,
} from "../schemas/index.ts";

const REPO_ROOT = path.resolve(import.meta.dir, "..");

let cachedLiveCatalog: RegistryCatalog | undefined;
function getLiveCatalog(): RegistryCatalog {
  if (!cachedLiveCatalog) {
    cachedLiveCatalog = loadRegistry(REPO_ROOT, { includeCoverage: true });
  }
  return cachedLiveCatalog;
}

const tempDirs: string[] = [];

function createTempRegistry(files: Record<string, unknown>): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "model-registry-codex-temporal-"));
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
    },
    "sources/acme/launch.jsonc": {
      id: "source:acme/launch",
      title: "Acme Official Press Release",
      url: "https://acme.ai/news/launch",
      kind: "press_release",
      publisher: "org:acme/acme",
      retrievedAt: "2026-01-01",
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

describe("Codex Temporal & Structural Regression Suite", () => {
  describe("P2-04: Align timestamp validation between schemas/primitives.ts and rules/types.ts", () => {
    test("rejects impossible calendar dates and accepts leap dates & minute-precision datetimes identically in Zod and runtime", () => {
      const validCases = [
        "2026",
        "2026-01",
        "2026-12",
        "2026-04-15",
        "2024-02-29",
        "2000-02-29",
        "2026-01-01T10:00Z",
        "2026-01-01T10:00+08:00",
        "2026-01-01T10:00-05:30",
        "2024-02-29T23:59Z",
        "2026-01-01T10:00:00Z",
        "2026-01-01T10:00:00.5Z",
        "2026-01-01T10:00:00.123456+09:00",
      ];

      const invalidCases = [
        "2026-00",
        "2026-13",
        "2026-02-29",
        "2026-02-31",
        "1900-02-29",
        "2026-04-31",
        "2026-02-29T10:00Z",
        "2026-02-31T10:00:00Z",
        "2026-01-01T24:00Z",
        "2026-01-01T10:60Z",
        "2026-01-01T10:00:60Z",
        "2026-01-01T10:00:00+24:00",
        "2026-01-01T10:00:00",
        "2026/01/01",
      ];

      for (const ts of validCases) {
        expect(flexibleTimestamp.safeParse(ts).success).toBe(true);
        expect(isValidFlexibleTimestamp(ts)).toBe(true);
        expect(parseValidatedTimestampParts(ts)).toBeDefined();
        expect(parseFlexibleTimestamp(ts)).toBeDefined();
      }

      for (const ts of invalidCases) {
        expect(flexibleTimestamp.safeParse(ts).success).toBe(false);
        expect(isValidFlexibleTimestamp(ts)).toBe(false);
        expect(parseValidatedTimestampParts(ts)).toBeUndefined();
        expect(parseFlexibleTimestamp(ts)).toBeUndefined();
      }

      // Specific minute-precision instant parity
      const minuteUtc = parseFlexibleTimestamp("2026-01-01T10:00Z");
      expect(minuteUtc?.precision).toBe("datetime");
      expect(minuteUtc?.instantMs).toBe(Date.UTC(2026, 0, 1, 10, 0, 0, 0));

      const minuteOffset = parseFlexibleTimestamp("2026-01-01T10:00+08:00");
      expect(minuteOffset?.precision).toBe("datetime");
      expect(minuteOffset?.instantMs).toBe(Date.UTC(2026, 0, 1, 2, 0, 0, 0));

      expect(isoDate.safeParse("2026-02-31").success).toBe(false);
      expect(isValidIsoDate("2026-02-31")).toBe(false);
      expect(isoDate.safeParse("2024-02-29").success).toBe(true);
      expect(isValidIsoDate("2024-02-29")).toBe(true);

      expect(isoDateTimeOffset.safeParse("2026-01-01T10:00Z").success).toBe(true);
      expect(isValidIsoDateTimeOffset("2026-01-01T10:00Z")).toBe(true);
      expect(isoDateTimeOffset.safeParse("2026-02-31T10:00Z").success).toBe(false);
      expect(isValidIsoDateTimeOffset("2026-02-31T10:00Z")).toBe(false);
    });
  });

  describe("P2-05: RFC 6901 JSON Pointer '' (root) vs '/' (empty-string key)", () => {
    test("splits, encodes, gets, sets, and deletes '' vs '/' per RFC 6901 §5", () => {
      expect(splitJsonPointer("")).toEqual([]);
      expect(splitJsonPointer("/")).toEqual([""]);
      expect(splitJsonPointer("//")).toEqual(["", ""]);
      expect(splitJsonPointer("/a~1b/c~0d")).toEqual(["a/b", "c~d"]);

      expect(encodeJsonPointer([])).toBe("");
      expect(encodeJsonPointer([""])).toBe("/");
      expect(encodeJsonPointer(["", ""])).toBe("//");
      expect(encodeJsonPointer(["a/b", "c~d"])).toBe("/a~1b/c~0d");

      const doc = { "": 42, a: 1 };
      // Root pointer "" returns whole document
      expect(getByJsonPointer(doc, "")).toEqual({ found: true, value: doc });
      // Pointer "/" resolves member key "" (42), NOT the whole document!
      expect(getByJsonPointer(doc, "/")).toEqual({ found: true, value: 42 });
      expect(getByJsonPointer({ a: 1 }, "/")).toEqual({ found: false, value: undefined });

      // setByJsonPointer on "" replaces whole root; on "/" modifies only key ""
      expect(setByJsonPointer(doc, "", { replaced: true }, "replace")).toEqual({ replaced: true });
      expect(setByJsonPointer(doc, "/", 99, "replace")).toEqual({ "": 99, a: 1 });
      expect(setByJsonPointer({ a: 1 }, "/", 7, "add")).toEqual({ "": 7, a: 1 });
      expect(() => setByJsonPointer({ a: 1 }, "/", 7, "replace")).toThrow();

      // deleteByJsonPointer on "" returns undefined; on "/" removes only key ""
      expect(deleteByJsonPointer(doc, "")).toBeUndefined();
      expect(deleteByJsonPointer(doc, "/")).toEqual({ a: 1 });
      expect(() => deleteByJsonPointer({ a: 1 }, "/")).toThrow();
    });

    test("generateHistoryEntry initial_record decomposes top-level keys without using '/' as root", () => {
      const initial = { name: "Alpha", revision: "r1" };
      const entry = generateHistoryEntry({
        changeId: "chg-init",
        subject: "model:acme/alpha",
        subjectPath: "models/acme/alpha/model.jsonc",
        revision: "r1",
        changeKind: "initial_record",
        effective: { kind: "effective", from: "2026-01-01T00:00:00Z" },
        recordedAt: "2026-01-01T00:00:00Z",
        actor: { id: "maintainer:test", role: "maintainer" },
        reason: "Initial import",
        sources: ["https://acme.ai/alpha"],
        before: undefined,
        after: initial,
      });

      expect(entry.patches.some((p) => p.path === "/")).toBe(false);
      expect(entry.patches.map((p) => p.path)).toEqual(["/name", "/revision"]);
      const replayed = replayHistory([entry], { asOf: "2026-06-01T00:00:00Z" });
      expect(replayed.state).toEqual(initial);
    });
  });

  describe("P2-03: Preserve .999 ms on date-only hard retirement local 23:59:59.999", () => {
    test("GPT-4.1 2027-01-14 America/Los_Angeles resolves to 2027-01-15T07:59:59.999Z", () => {
      const live = getLiveCatalog();
      const gpt41Event = live.events.get("model:openai/gpt-4.1#events/2026-deprecation");
      expect(gpt41Event).toBeDefined();

      const deadline = resolveHardRetirementDeadline(gpt41Event!.data.retirement!);
      expect(deadline.ok).toBe(true);
      expect(deadline.timezone).toBe("America/Los_Angeles");
      expect(deadline.deadlineMs).toBe(Date.parse("2027-01-15T07:59:59.999Z"));

      // At .000Z and .998Z it is still deprecated (NOT retired 999 ms too early!)
      expect(
        evaluateLifecycle(live, "model:openai/gpt-4.1", { asOf: "2027-01-15T07:59:59.000Z" })
          .status,
      ).toBe("deprecated");
      expect(
        evaluateLifecycle(live, "model:openai/gpt-4.1", { asOf: "2027-01-15T07:59:59.998Z" })
          .status,
      ).toBe("deprecated");

      // At .999Z and 08:00:00Z it is auto-retired
      const atBoundary = evaluateLifecycle(live, "model:openai/gpt-4.1", {
        asOf: "2027-01-15T07:59:59.999Z",
      });
      expect(atBoundary.status).toBe("retired");
      expect(atBoundary.autoRetired).toBe(true);
    });

    test("preserves .999 ms accurately across spring-forward, fall-back, and midnight-jump DST transitions", () => {
      // US Pacific spring-forward day 2026-03-08 (PDT = UTC-7 by evening)
      expect(zonedLocalDateTimeToEpochMs(2026, 3, 8, 23, 59, 59, "America/Los_Angeles", 999)).toBe(
        Date.parse("2026-03-09T06:59:59.999Z"),
      );

      // US Pacific fall-back day 2026-11-01 (PST = UTC-8 by evening)
      expect(zonedLocalDateTimeToEpochMs(2026, 11, 1, 23, 59, 59, "America/Los_Angeles", 999)).toBe(
        Date.parse("2026-11-02T07:59:59.999Z"),
      );

      // America/Havana jumps 2026-03-08 00:00 -> 01:00 (midnight does not exist on Mar 8);
      // 2026-03-07 23:59:59.999 CST (UTC-5) must resolve cleanly to 2026-03-08T04:59:59.999Z
      expect(zonedLocalDateTimeToEpochMs(2026, 3, 7, 23, 59, 59, "America/Havana", 999)).toBe(
        Date.parse("2026-03-08T04:59:59.999Z"),
      );

      // Asia/Shanghai non-DST
      const cnDeadline = resolveHardRetirementDeadline({
        date: "2026-09-01",
        retirementKind: "hard",
        timezoneNote: "Asia/Shanghai",
      });
      expect(cnDeadline.deadlineMs).toBe(Date.parse("2026-09-01T15:59:59.999Z"));
    });
  });

  describe("P2-02: Date-only family queries must never include tomorrow's release", () => {
    test("live family:openai/gpt-voyager excludes GPT-Ada (2026-12-21) on asOf='2026-12-20' and includes it on '2026-12-21'", () => {
      const live = getLiveCatalog();

      const dayBefore = resolveFamilyPointers(live, "family:openai/gpt-voyager", {
        asOf: "2026-12-20",
      });
      expect(dayBefore.latestAnnounced.status).toBe("empty");
      expect(dayBefore.latestAnnounced.target).toBeUndefined();

      const releaseDay = resolveFamilyPointers(live, "family:openai/gpt-voyager", {
        asOf: "2026-12-21",
      });
      expect(releaseDay.latestAnnounced.status).toBe("resolved");
      expect(releaseDay.latestAnnounced.target).toBe("model:openai/gpt-ada");
    });

    test("consistent boundary across date-only and year-month queries", () => {
      const dir = createTempRegistry({
        ...makeBaseFixtures(),
        "models/acme/m-jan/model.jsonc": {
          name: "M Jan",
          family: "family:acme/alpha",
          publisher: "org:acme/acme",
          stage: "ga",
          release: { date: "2026-05-01", source: "source:acme/launch" },
          description: GOOD_DESC,
        },
        "models/acme/m-next/model.jsonc": {
          name: "M Next",
          family: "family:acme/alpha",
          publisher: "org:acme/acme",
          stage: "ga",
          release: { date: "2026-05-10", source: "source:acme/launch" },
          description: GOOD_DESC,
        },
        "models/acme/m-next-year/model.jsonc": {
          name: "M Next Year",
          family: "family:acme/alpha",
          publisher: "org:acme/acme",
          stage: "ga",
          release: { date: "2027-01", source: "source:acme/launch" },
          description: GOOD_DESC,
        },
      });
      const cat = loadRegistry(dir);

      expect(
        resolveFamilyPointers(cat, "family:acme/alpha", { asOf: "2026-05-09" }).latestAnnounced
          .target,
      ).toBe("model:acme/m-jan");
      expect(
        resolveFamilyPointers(cat, "family:acme/alpha", { asOf: "2026-05-10" }).latestAnnounced
          .target,
      ).toBe("model:acme/m-next");
      expect(
        resolveFamilyPointers(cat, "family:acme/alpha", { asOf: "2026-12" }).latestAnnounced.target,
      ).toBe("model:acme/m-next");
      expect(
        resolveFamilyPointers(cat, "family:acme/alpha", { asOf: "2027-01" }).latestAnnounced.target,
      ).toBe("model:acme/m-next-year");
    });
  });

  describe("P1-07: Explicit #prices/<key> tariff fragment resolution and reverseDeps", () => {
    test("resolves existing #prices/<key> to canonical tariff ID, rejects missing #prices/<key>, and records reverseDeps from history", () => {
      const live = getLiveCatalog();

      const missing = resolveEntityRef(
        live,
        "service",
        "service:deepseek/api/platform",
        "#prices/does-not-exist",
      );
      expect(missing.resolved).toBe(false);
      expect(missing.canonicalTargetId).toBe("service:deepseek/api/platform#prices/does-not-exist");

      const existing = resolveEntityRef(
        live,
        "service",
        "service:deepseek/api/platform",
        "#prices/deepseek-flash",
      );
      expect(existing.resolved).toBe(true);
      expect(existing.canonicalTargetId).toBe(
        "service:deepseek/api/platform#prices/deepseek-flash",
      );

      const revDeps = live.reverseDeps.get("service:deepseek/api/platform#prices/deepseek-flash");
      expect(revDeps?.has("history:tariffs/deepseek/deepseek-flash/0001-initial")).toBe(true);

      const impacted = getTransitiveDependents(live, [
        "service:deepseek/api/platform#prices/deepseek-flash",
      ]);
      expect(impacted.has("history:tariffs/deepseek/deepseek-flash/0001-initial")).toBe(true);
    });

    test("flags REF_UNRESOLVED on dangling service#prices/<key> reference in loader", () => {
      const dir = createTempRegistry({
        ...makeBaseFixtures(),
        "history/tariffs/acme/missing/0001-initial.jsonc": {
          changeId: "acme-missing-0001",
          subject: "service:acme/api/global#prices/does-not-exist",
          subjectPath: "providers/acme/api/services/global/prices/does-not-exist.jsonc",
          revision: "r1",
          changeKind: "initial_record",
          effective: { kind: "effective", from: "2026-01-01" },
          recordedAt: "2026-01-01T00:00:00Z",
          actor: { id: "maintainer:test", role: "maintainer" },
          reason: "Initial",
          patches: [{ op: "add", path: "/offer", newValue: "missing" }],
          sources: ["source:acme/launch"],
        },
      });

      const report = validateRegistry(dir);
      const unresolved = report.diagnostics.filter((d) => d.ruleId === "REF_UNRESOLVED");
      expect(
        unresolved.some((d) => d.message.includes("service:acme/api/global#prices/does-not-exist")),
      ).toBe(true);
    });
  });

  describe("P1-12: Unified temporal binding selection and target model/snapshot lifecycle checks", () => {
    test("enforces effective.from, effective.until, and target model retirement on live bindings", () => {
      const live = getLiveCatalog();

      // 1. gemini-4-argon: effective.from = 2026-10-13, effective.until = 2026-12-15
      const argonBefore = evaluateBindingAt(
        live,
        "service:google/gemini-api/generativelanguage",
        "gemini-4-argon",
        "2026-10-01",
      );
      expect(argonBefore.status).toBe("not_found");
      expect(argonBefore.reason).toBe("before_effective_from");

      const argonActive = evaluateBindingAt(
        live,
        "service:google/gemini-api/generativelanguage",
        "gemini-4-argon",
        "2026-12-14",
      );
      expect(argonActive.status).toBe("resolved");
      expect(argonActive.target).toBe("model:google/gemini-4-argon");

      const argonAtUntil = evaluateBindingAt(
        live,
        "service:google/gemini-api/generativelanguage",
        "gemini-4-argon",
        "2026-12-15",
      );
      expect(argonAtUntil.status).toBe("retired");
      expect(argonAtUntil.reason).toBe("binding_effective_ended");

      const argonAfter = evaluateBindingAt(
        live,
        "service:google/gemini-api/generativelanguage",
        "gemini-4-argon",
        "2026-12-30",
      );
      expect(argonAfter.status).toBe("retired");

      // 2. claude-sonnet-5-6: effective.from = 2026-12-21
      const sonnetEarly = evaluateBindingAt(
        live,
        "service:anthropic/anthropic/messages-api",
        "claude-sonnet-5-6",
        "2026-01-01",
      );
      expect(sonnetEarly.status).toBe("not_found");
      expect(sonnetEarly.reason).toBe("before_effective_from");

      const sonnetLaunch = evaluateBindingAt(
        live,
        "service:anthropic/anthropic/messages-api",
        "claude-sonnet-5-6",
        "2026-12-21",
      );
      expect(sonnetLaunch.status).toBe("resolved");
      expect(sonnetLaunch.target).toBe("model:anthropic/claude-sonnet-5-6");

      // 3. claude-opus-4-5-20251101: scoped model hard retirement 2027-01-22 UTC
      const opusActive = evaluateBindingAt(
        live,
        "service:anthropic/anthropic/messages-api",
        "claude-opus-4-5-20251101",
        "2026-12-30",
      );
      expect(opusActive.status).toBe("resolved");

      const opusRetired = evaluateBindingAt(
        live,
        "service:anthropic/anthropic/messages-api",
        "claude-opus-4-5-20251101",
        "2027-01-24",
      );
      expect(opusRetired.status).toBe("retired");
    });

    test("families.latestAvailable reuses temporal binding windows and snapshot/model lifecycle", () => {
      const dir = createTempRegistry({
        ...makeBaseFixtures(),
        "models/acme/m1/model.jsonc": {
          name: "M1",
          family: "family:acme/alpha",
          publisher: "org:acme/acme",
          stage: "ga",
          release: { date: "2026-01-01", source: "source:acme/launch" },
          description: GOOD_DESC,
        },
        "models/acme/m2/model.jsonc": {
          name: "M2",
          family: "family:acme/alpha",
          publisher: "org:acme/acme",
          stage: "ga",
          release: { date: "2026-02-01", source: "source:acme/launch" },
          description: GOOD_DESC,
        },
        "models/acme/m3/model.jsonc": {
          name: "M3",
          family: "family:acme/alpha",
          publisher: "org:acme/acme",
          stage: "ga",
          release: { date: "2026-03-01", source: "source:acme/launch" },
          description: GOOD_DESC,
        },
        "providers/acme/api/services/global/bindings/m1.jsonc": {
          callId: "m1",
          target: "model:acme/m1",
          targetState: "verified",
          effective: { from: "2026-01-01" },
          status: "active",
        },
        // m2 expired on 2026-04-01
        "providers/acme/api/services/global/bindings/m2.jsonc": {
          callId: "m2",
          target: "model:acme/m2",
          targetState: "verified",
          effective: { from: "2026-02-01", until: "2026-04-01" },
          status: "deprecated",
        },
        // m3 binding does not become effective until 2026-06-01
        "providers/acme/api/services/global/bindings/m3.jsonc": {
          callId: "m3",
          target: "model:acme/m3",
          targetState: "verified",
          effective: { from: "2026-06-01" },
          status: "active",
        },
      });
      const cat = loadRegistry(dir);

      // On 2026-03-15: m2 is active; m3 binding is not yet effective!
      expect(
        resolveFamilyPointers(cat, "family:acme/alpha", { asOf: "2026-03-15" }).latestAvailable
          .target,
      ).toBe("model:acme/m2");

      // On 2026-05-01: m2 binding expired, m3 binding not yet effective -> falls back to m1!
      expect(
        resolveFamilyPointers(cat, "family:acme/alpha", { asOf: "2026-05-01" }).latestAvailable
          .target,
      ).toBe("model:acme/m1");

      // On 2026-07-01: m3 binding is now effective!
      expect(
        resolveFamilyPointers(cat, "family:acme/alpha", { asOf: "2026-07-01" }).latestAvailable
          .target,
      ).toBe("model:acme/m3");
    });
  });

  describe("P1-13: Separate latest-source parity from historical asOf replay validation", () => {
    test("live catalog validates cleanly at historical asOf='2026-12-01' with zero HIST_REPLAY_MISMATCH errors", () => {
      const live = getLiveCatalog();
      const histDiags = validateHistory(live, "2026-12-01");
      expect(histDiags.filter((d) => d.ruleId === "HIST_REPLAY_MISMATCH")).toEqual([]);
      expect(histDiags.filter((d) => d.severity === "error")).toEqual([]);

      const fullReport = validateCatalog(live, { asOf: "2026-12-01" });
      expect(fullReport.diagnostics.filter((d) => d.ruleId === "HIST_REPLAY_MISMATCH")).toEqual([]);
    });

    test("always checks latest-source parity unconditionally AND validates historical replay mechanics", () => {
      const actor = { id: "maintainer:test", role: "maintainer" as const };
      const modelV1 = {
        name: "Alpha",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        revision: "r1",
        stage: "ga" as const,
        release: { date: "2026-02-01", source: "source:acme/launch" },
        limits: { contextWindow: 64000 },
        description: GOOD_DESC,
      };
      const modelV2 = {
        ...modelV1,
        revision: "r2",
        limits: { contextWindow: 128000 },
      };

      const e1 = generateHistoryEntry({
        changeId: "chg-1",
        subject: "model:acme/alpha",
        subjectPath: "models/acme/alpha/model.jsonc",
        revision: "r1",
        changeKind: "initial_record",
        effective: { kind: "effective", from: "2026-02-01" },
        recordedAt: "2026-02-01T00:00:00Z",
        actor,
        reason: "Initial record",
        sources: ["source:acme/launch"],
        before: undefined,
        after: modelV1,
      });
      const e2 = generateHistoryEntry({
        changeId: "chg-2",
        subject: "model:acme/alpha",
        subjectPath: "models/acme/alpha/model.jsonc",
        revision: "r2",
        previousRevision: "r1",
        changeKind: "fact_update",
        effective: { kind: "effective", from: "2026-03-01" },
        recordedAt: "2026-03-01T00:00:00Z",
        actor,
        reason: "Expand context window",
        sources: ["source:acme/launch"],
        before: modelV1,
        after: modelV2,
      });

      // Valid repo: current source == modelV2; querying before model existed (2026-01-01) or at r1 (2026-02-15) passes!
      const validDir = createTempRegistry({
        ...makeBaseFixtures(),
        "models/acme/alpha/model.jsonc": modelV2,
        "history/models/acme/alpha/0001-initial.jsonc": e1,
        "history/models/acme/alpha/0002-update.jsonc": e2,
      });
      const validCat = loadRegistry(validDir);
      expect(validateHistory(validCat, "2026-01-01")).toEqual([]);
      expect(validateHistory(validCat, "2026-02-15")).toEqual([]);
      expect(validateHistory(validCat, "2026-02-15", "2026-02-15T00:00:00Z")).toEqual([]);

      // Divergent current source: MUST still emit HIST_REPLAY_MISMATCH even when historical asOf is passed!
      const divergentDir = createTempRegistry({
        ...makeBaseFixtures(),
        "models/acme/alpha/model.jsonc": { ...modelV2, limits: { contextWindow: 256000 } },
        "history/models/acme/alpha/0001-initial.jsonc": e1,
        "history/models/acme/alpha/0002-update.jsonc": e2,
      });
      const divergentDiags = validateHistory(loadRegistry(divergentDir), "2026-01-01");
      expect(divergentDiags.some((d) => d.ruleId === "HIST_REPLAY_MISMATCH")).toBe(true);

      // Broken historical patch: caught as HIST_REPLAY_ERROR during historical validation!
      const brokenPatch: History = {
        ...e2,
        changeId: "chg-broken",
        patches: [{ op: "replace", path: "/limits/nonExistentKey", oldValue: 1, newValue: 2 }],
      };
      const brokenDir = createTempRegistry({
        ...makeBaseFixtures(),
        "models/acme/alpha/model.jsonc": modelV1,
        "history/models/acme/alpha/0001-initial.jsonc": e1,
        "history/models/acme/alpha/0002-broken.jsonc": brokenPatch,
      });
      const brokenDiags = validateHistory(loadRegistry(brokenDir), "2026-03-15");
      expect(brokenDiags.some((d) => d.ruleId === "HIST_REPLAY_ERROR")).toBe(true);
    });
  });

  describe("P1-14: Never attribute live newer predecessor data to an unavailable pinned revision", () => {
    test("refuses to copy live newer Nova Pro fields to Nova Premier pin 2024-12-03 and emits INHERIT_PINNED_REVISION_UNAVAILABLE error", () => {
      const live = getLiveCatalog();
      const novaProRec = live.models.get("model:amazon/nova-pro");
      expect(novaProRec).toBeDefined();

      // Shallow-clone catalog maps so we never mutate cachedLiveCatalog
      const mutatedModels = new Map(live.models);
      const mutatedNovaPro: Model = deepCloneJson(novaProRec!.data);
      mutatedNovaPro.revision = "2026-12-30";
      mutatedNovaPro.features = {
        ...(mutatedNovaPro.features ?? {}),
        hypothetical_future_feature: true,
      };
      mutatedModels.set("model:amazon/nova-pro", {
        ...novaProRec!,
        data: mutatedNovaPro,
      });

      const mutatedCatalog: RegistryCatalog = {
        ...live,
        models: mutatedModels,
      };

      const resolved = resolveInheritance(mutatedCatalog, "model:amazon/nova-premier");

      // MUST NOT copy newer live feature while claiming inheritedRevision: 2024-12-03!
      expect(resolved.features.hypothetical_future_feature).toBeUndefined();
      // Direct fields defined on Nova Premier itself still resolve cleanly
      expect(resolved.features.distillation?.value).toBe(true);
      expect(resolved.features.distillation?.basis).toBe("direct");

      // Drift warning explicitly reports usedPinnedData: false
      expect(resolved.driftWarnings).toHaveLength(1);
      expect(resolved.driftWarnings[0]).toMatchObject({
        modelId: "model:amazon/nova-premier",
        predecessorId: "model:amazon/nova-pro",
        pinnedRevision: "2024-12-03",
        currentRevision: "2026-12-30",
        usedPinnedData: false,
        reviewRequired: true,
      });

      // Blocking ERROR diagnostic emitted
      const errDiag = resolved.diagnostics.find(
        (d) => d.ruleId === "INHERIT_PINNED_REVISION_UNAVAILABLE",
      );
      expect(errDiag).toBeDefined();
      expect(errDiag?.severity).toBe("error");

      // Catalog-level validateInheritance also surfaces the blocking error
      const allDiags = validateInheritance(mutatedCatalog);
      expect(
        allDiags.some(
          (d) => d.ruleId === "INHERIT_PINNED_REVISION_UNAVAILABLE" && d.severity === "error",
        ),
      ).toBe(true);
    });

    test("reconstructs exact pinned revision cleanly when archived in history/ without copying newer live fields", () => {
      const predR1: Model = {
        name: "Base Model",
        family: "family:acme/alpha",
        publisher: "org:acme/acme",
        revision: "r1",
        stage: "ga",
        release: { date: "2026-01-01", source: "source:acme/launch" },
        limits: { contextWindow: 128000 },
        features: { vision: true },
        description: GOOD_DESC,
      };
      const predR2: Model = {
        ...predR1,
        revision: "r2",
        limits: { contextWindow: 512000 },
        features: { vision: true, brand_new_r2_feature: true },
      };

      const actor = { id: "maintainer:test", role: "maintainer" as const };
      const h1 = generateHistoryEntry({
        changeId: "pred-r1",
        subject: "model:acme/base",
        subjectPath: "models/acme/base/model.jsonc",
        revision: "r1",
        changeKind: "initial_record",
        effective: { kind: "effective", from: "2026-01-01" },
        recordedAt: "2026-01-01T00:00:00Z",
        actor,
        reason: "Initial r1",
        sources: ["source:acme/launch"],
        before: undefined,
        after: predR1,
      });
      const h2 = generateHistoryEntry({
        changeId: "pred-r2",
        subject: "model:acme/base",
        subjectPath: "models/acme/base/model.jsonc",
        revision: "r2",
        previousRevision: "r1",
        changeKind: "fact_update",
        effective: { kind: "effective", from: "2026-06-01" },
        recordedAt: "2026-06-01T00:00:00Z",
        actor,
        reason: "Upgrade to r2",
        sources: ["source:acme/launch"],
        before: predR1,
        after: predR2,
      });

      const dir = createTempRegistry({
        ...makeBaseFixtures(),
        "models/acme/base/model.jsonc": predR2,
        "models/acme/child/model.jsonc": {
          name: "Child Model",
          family: "family:acme/alpha",
          publisher: "org:acme/acme",
          revision: "r1",
          stage: "ga",
          release: { date: "2026-02-01", source: "source:acme/launch" },
          inherits: { from: "model:acme/base", revision: "r1" },
          description: GOOD_DESC,
        },
        "history/models/acme/base/0001-r1.jsonc": h1,
        "history/models/acme/base/0002-r2.jsonc": h2,
      });

      const cat = loadRegistry(dir);
      const resolved = resolveInheritance(cat, "model:acme/child");
      expect(resolved.limits.contextWindow?.value).toBe(128000);
      expect(resolved.features.vision?.value).toBe(true);
      expect(resolved.features.brand_new_r2_feature).toBeUndefined();
      expect(resolved.driftWarnings[0]?.usedPinnedData).toBe(true);
      expect(resolved.diagnostics.some((d) => d.ruleId === "INH_PREDECESSOR_DRIFT")).toBe(true);
      expect(
        resolved.diagnostics.some((d) => d.ruleId === "INHERIT_PINNED_REVISION_UNAVAILABLE"),
      ).toBe(false);
    });
  });
});
