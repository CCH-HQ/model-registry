#!/usr/bin/env bun
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { validateEntityDescription } from "../../../../rules/descriptions.ts";
import { resolveHardRetirementDeadline } from "../../../../rules/lifecycle.ts";
import {
  type Benchmark,
  collectJsoncDiagnostics,
  type Event,
  parseEntityJsonc,
  type Result,
} from "../../../../schemas/index.ts";

type TargetKind = "event" | "result" | "benchmark";

function parseNamespace(ref: string): string | undefined {
  const match = /^[a-z]+:([a-z0-9-]+)\//.exec(ref);
  return match?.[1];
}

function loadRepoBenchmark(benchmarkRef: string, repoRoot: string): Benchmark | undefined {
  const match = /^benchmark:([a-z0-9-]+)\/([a-z0-9._-]+)$/.exec(benchmarkRef);
  if (!match) return undefined;
  const benchPath = path.join(repoRoot, "benchmarks", match[1]!, match[2]!, "benchmark.jsonc");
  if (!existsSync(benchPath)) return undefined;
  try {
    return parseEntityJsonc("benchmark", readFileSync(benchPath, "utf8"), { file: benchPath });
  } catch {
    return undefined;
  }
}

function auditEvent(event: Event, errors: string[], warnings: string[]): void {
  const lifecycleKinds = new Set(["deprecation", "retirement_notice", "retirement_confirmed"]);

  // 1. Third-party authority forbidden for lifecycle notices
  if (lifecycleKinds.has(event.kind) && event.authority === "third_party_report") {
    errors.push(
      `[AUTH_THIRD_PARTY_LIFECYCLE] Event kind '${event.kind}' cannot use authority='third_party_report'; require vendor_official, provider_official, upstream_notice, or official_social.`,
    );
  }

  // 2. Hard retirement requires unambiguous timezone (never synthesize UTC midnight)
  if (event.retirement?.retirementKind === "hard") {
    const resolved = resolveHardRetirementDeadline(event.retirement);
    if (!resolved.ok) {
      errors.push(
        `[LIFE_HARD_RETIREMENT_MISSING_TIMEZONE] Hard retirement date '${event.retirement.date ?? "(missing)"}' lacks an explicit ISO offset or valid IANA timezoneNote (${resolved.reason}).`,
      );
    }
  }

  // 3. Reject inferred retirements from HTTP 404 / legacy UI badge / successor launch
  if (lifecycleKinds.has(event.kind)) {
    const text = `${event.rawStatusText} ${event.notes ?? ""}`;
    if (
      /(?:\bHTTP\s*404\b|\b404\s*(?:error|not found)\b|\blegacy\s*badge\b|\bsuccessor\s*(?:launch|release)\b|\binferred\s+from\b)/i.test(
        text,
      )
    ) {
      errors.push(
        `[EVENT_INFERRED_RETIREMENT_FORBIDDEN] Lifecycle event '${event.kind}' cites weak inference (404 / legacy badge / successor launch) instead of an explicit official deprecation/shutdown notice.`,
      );
    }
  }

  // 4. Warn if retirement_notice / retirement_confirmed lacks retirement block
  if (
    (event.kind === "retirement_notice" || event.kind === "retirement_confirmed") &&
    !event.retirement
  ) {
    warnings.push(
      `[EVENT_MISSING_RETIREMENT_DETAIL] Event kind '${event.kind}' should include a 'retirement' object with retirementKind and date/rawDateText.`,
    );
  }
}

function auditResult(result: Result, repoRoot: string, errors: string[], warnings: string[]): void {
  const targetModelRef = result.target.model;
  const targetNs = parseNamespace(targetModelRef);
  const reporterNs = parseNamespace(result.reporter);
  const executorNs = parseNamespace(result.executor);

  // 1. Third-party independence verification
  if (result.reporterRelation === "third_party_independent") {
    if (targetNs && (reporterNs === targetNs || executorNs === targetNs)) {
      errors.push(
        `[RESULT_INDEPENDENCE_VIOLATION] reporterRelation='third_party_independent' conflicts with target namespace '${targetNs}' (reporter='${result.reporter}', executor='${result.executor}'). Use 'self_reported' when the model lab reports the score.`,
      );
    }
  }

  // 2. Dynamic leaderboard / arena snapshotDate advisory
  if (
    (result.resultKind === "leaderboard_rank" ||
      result.resultKind === "human_preference_rating" ||
      result.resultKind === "composite_index") &&
    !result.snapshotDate
  ) {
    warnings.push(
      `[RESULT_RECOMMEND_SNAPSHOT_DATE] resultKind='${result.resultKind}' should record 'snapshotDate' when available to pin dynamic leaderboard/arena state.`,
    );
  }

  // 3. Benchmark definition cross-check (real grok-3 Arena executor & unit audit fixes)
  const repoBenchmark = loadRepoBenchmark(result.benchmark, repoRoot);
  const isArena = repoBenchmark?.kind === "arena" || /arena/i.test(result.benchmark);

  if (isArena) {
    if (result.resultKind !== "human_preference_rating") {
      errors.push(
        `[RESULT_KIND_BENCHMARK_MISMATCH] Arena benchmark '${result.benchmark}' must use resultKind='human_preference_rating' (got '${result.resultKind}').`,
      );
    }
    if (result.method !== "arena_voting") {
      errors.push(
        `[RESULT_METHOD_ARENA_MISMATCH] Arena benchmark '${result.benchmark}' should use method='arena_voting' (got '${result.method}').`,
      );
    }
    if (targetNs && executorNs === targetNs) {
      errors.push(
        `[LINT_BENCHMARK_EXECUTOR_UNIT_MISMATCH] Arena result sets executor='${result.executor}' (same lab namespace '${targetNs}' as target '${targetModelRef}'). Arena votes are executed by the arena operator (e.g. 'org:lmarena/lmarena'), even when reporterRelation is 'self_reported'.`,
      );
    }
    if (result.score.unit && result.score.unit !== (repoBenchmark?.unit ?? "elo")) {
      errors.push(
        `[LINT_BENCHMARK_EXECUTOR_UNIT_MISMATCH] Arena score.unit='${result.score.unit}' disagrees with benchmark unit '${repoBenchmark?.unit ?? "elo"}'.`,
      );
    }
  }

  if (repoBenchmark) {
    if (
      result.reporterRelation === "benchmark_maintainer" &&
      result.reporter !== repoBenchmark.maintainer
    ) {
      errors.push(
        `[RESULT_MAINTAINER_MISMATCH] reporterRelation='benchmark_maintainer' requires reporter='${repoBenchmark.maintainer}' (got '${result.reporter}').`,
      );
    }
    if (result.score.unit && result.score.unit !== repoBenchmark.unit) {
      errors.push(
        `[LINT_BENCHMARK_EXECUTOR_UNIT_MISMATCH] score.unit='${result.score.unit}' does not match benchmark '${repoBenchmark.id}' unit '${repoBenchmark.unit}'.`,
      );
    }
  } else {
    warnings.push(
      `[BENCHMARK_LOCAL_NOT_FOUND] Benchmark '${result.benchmark}' not found locally; skipped benchmark file cross-check.`,
    );
  }
}

function main(): number {
  const args = process.argv.slice(2);
  let filePath: string | undefined;
  let explicitKind: TargetKind | undefined;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg === "--kind") {
      const next = argvKind(args[++i]);
      if (!next) {
        console.error("Invalid --kind. Expected event, result, or benchmark.");
        return 1;
      }
      explicitKind = next;
    } else if (arg === "--help" || arg === "-h") {
      console.log(
        "Usage: bun run .agents/skills/verify-events-and-results/scripts/check-event-result.ts <file.jsonc> [--kind event|result|benchmark]",
      );
      return 0;
    } else if (!arg.startsWith("-") && !filePath) {
      filePath = arg;
    } else {
      console.error(`Unknown argument: ${arg}`);
      return 1;
    }
  }

  if (!filePath) {
    console.error("Missing <file.jsonc> path.");
    return 1;
  }

  const absPath = path.resolve(filePath);
  const displayPath = path.relative(process.cwd(), absPath) || filePath;
  const repoRoot = path.resolve(import.meta.dir, "../../../..");

  let raw: string;
  try {
    raw = readFileSync(absPath, "utf8");
  } catch (err) {
    console.error(`Failed to read ${displayPath}: ${err instanceof Error ? err.message : err}`);
    return 1;
  }

  const errors: string[] = [];
  const warnings: string[] = [];

  if (/file:\/\/\//i.test(raw)) {
    errors.push(
      "[LINT_NO_HARDCODED_LOCAL_LINKS] Hardcoded file:/// URI found; use repo-relative or https:// URLs.",
    );
  }

  const { diagnostics: jsoncDiags, value: parsedRaw } = collectJsoncDiagnostics(raw, {
    file: displayPath,
  });
  for (const diag of jsoncDiags) {
    errors.push(`[${diag.code}] line ${diag.line}:${diag.column}: ${diag.message}`);
  }
  if (jsoncDiags.length > 0) {
    for (const e of errors) console.error(`  ERROR ${e}`);
    return 1;
  }

  const obj =
    parsedRaw && typeof parsedRaw === "object" ? (parsedRaw as Record<string, unknown>) : {};
  const kind: TargetKind =
    explicitKind ??
    ("resultKind" in obj && "benchmark" in obj
      ? "result"
      : "maintainer" in obj && "direction" in obj
        ? "benchmark"
        : "event");

  try {
    if (kind === "event") {
      const event = parseEntityJsonc("event", raw, { file: displayPath });
      auditEvent(event, errors, warnings);
    } else if (kind === "result") {
      const result = parseEntityJsonc("result", raw, { file: displayPath });
      auditResult(result, repoRoot, errors, warnings);
    } else {
      const benchmark = parseEntityJsonc("benchmark", raw, { file: displayPath });
      const descDiags = validateEntityDescription({
        entityId: benchmark.id,
        file: displayPath,
        raw,
        entityData: benchmark,
        description: benchmark.description,
        isFormalModel: false,
      });
      for (const d of descDiags) {
        if (d.severity === "error") errors.push(`[${d.ruleId}] ${d.message}`);
        else warnings.push(`[${d.ruleId}] ${d.message}`);
      }
    }
  } catch (err) {
    errors.push(
      `[SCHEMA_${kind.toUpperCase()}] ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  console.log(`Event/Result Audit: ${displayPath} (kind=${kind})`);
  for (const w of warnings) {
    console.log(`  WARN  ${w}`);
  }
  for (const e of errors) {
    console.error(`  ERROR ${e}`);
  }
  if (errors.length === 0) {
    console.log(`  PASS  0 errors, ${warnings.length} warnings.`);
    return 0;
  }
  console.error(`  FAIL  ${errors.length} errors, ${warnings.length} warnings.`);
  return 1;
}

function argvKind(val: string | undefined): TargetKind | undefined {
  if (val === "event" || val === "result" || val === "benchmark") return val;
  return undefined;
}

process.exit(main());
