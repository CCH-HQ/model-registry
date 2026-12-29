#!/usr/bin/env bun
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  evaluateTrustPolicy,
  type TrustDecision,
  type TrustOperation,
  type TrustViolation,
  type WriteMode,
} from "../rules/trust.ts";
import { matchGlobPath } from "../rules/types.ts";
import { parseEntityJsonc, type TrustPolicy } from "../schemas/index.ts";

/** Git's canonical SHA-1 empty tree object, used for complete initial/new-branch diffs. */
export const EMPTY_TREE_SHA = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";

/** Protected governance and CI control paths that require `governance` permission. */
export const GOVERNANCE_PATH_PATTERNS = ["governance/**", ".github/**"] as const;

export const HISTORY_PATH_PREFIX = "history/";

const ZERO_SHA_RE = /^0+$/;
const TRUST_OPERATION_ORDER: readonly TrustOperation[] = [
  "create",
  "update",
  "retract",
  "delete",
  "governance",
];

export interface GitChangedEntry {
  /** Raw Git `--name-status` code (e.g. `A`, `M`, `D`, `T`, `R100`, `C100`). */
  rawStatus: string;
  /** Single-letter uppercase status code (`A`, `M`, `D`, `R`, `C`, `T`, ...). */
  statusCode: string;
  /** Normalized repo-relative POSIX path (destination path for `R*`/`C*`). */
  path: string;
  /** Normalized repo-relative POSIX source path for renames (`R*`) and copies (`C*`). */
  oldPath?: string;
}

export type DiffRangeMode =
  | "pull_request"
  | "push_incremental"
  | "push_initial_empty_tree"
  | "manual_head_parent";

export interface ResolvedGitDiffRange {
  mode: DiffRangeMode;
  baseRef: string;
  headRef: string;
  diffArgs: string[];
  description: string;
}

export interface HistoryImmutabilityViolation {
  ruleId: "HISTORY_IMMUTABILITY_VIOLATION";
  status: string;
  file: string;
  newFile?: string;
  reason: string;
}

export interface HistoryImmutabilityResult {
  allowed: boolean;
  addedHistoryFiles: string[];
  violations: HistoryImmutabilityViolation[];
}

export interface OperationTrustEvaluation {
  operation: TrustOperation;
  files: string[];
  decision: TrustDecision;
}

export interface AggregatedTrustViolation extends TrustViolation {
  operation: TrustOperation;
}

export interface AggregatedTrustResult {
  enforced: boolean;
  allowed: boolean;
  writeMode: WriteMode;
  matchedPrincipalId?: string;
  role?: TrustDecision["role"];
  operationsEvaluated: OperationTrustEvaluation[];
  violations: AggregatedTrustViolation[];
}

export interface CiInvariantOptions {
  /** Repository root directory (defaults to `process.cwd()`). */
  rootDir?: string;
  /** GitHub Actions event name (`pull_request`, `push`, `workflow_dispatch`, ...). */
  eventName?: string;
  /** Git ref (e.g. `refs/heads/main`). */
  ref?: string;
  /** Pull request base branch or ref (e.g. `main` or `origin/main`). */
  baseRef?: string;
  /** Event-pinned pull request base commit SHA (`github.event.pull_request.base.sha`). */
  baseSha?: string;
  /** Previous commit SHA for `push` events (`github.event.before`). */
  beforeSha?: string;
  /** Head commit SHA or ref (defaults to `HEAD`). */
  headSha?: string;
  /** GitHub actor or principal identifier (`github.actor`). */
  actor?: string;
  /** Repo-relative path to the trust policy file (defaults to `governance/trust-policy.jsonc`). */
  policyPath?: string;
  /** Optional evaluation timestamp ISO-8601 string for principal expiry checks. */
  asOf?: string;
  /** Optional override to force-enable or skip trust-policy enforcement. */
  enforceTrust?: boolean;
}

export interface CiInvariantReport {
  passed: boolean;
  diffRange: ResolvedGitDiffRange;
  changedEntries: GitChangedEntry[];
  historyImmutability: HistoryImmutabilityResult;
  trustPolicy: AggregatedTrustResult;
}

export interface CliResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export function normalizeRepoPath(filePath: string): string {
  return filePath.replace(/\\/g, "/").replace(/^\.\//, "").replace(/^\/+/, "");
}

export function isAllZeroSha(sha: string | undefined): boolean {
  return Boolean(sha && ZERO_SHA_RE.test(sha.trim()));
}

export function isHistoryPath(filePath: string): boolean {
  return normalizeRepoPath(filePath).startsWith(HISTORY_PATH_PREFIX);
}

export function isGovernancePath(filePath: string): boolean {
  const norm = normalizeRepoPath(filePath);
  return GOVERNANCE_PATH_PATTERNS.some((pattern) => matchGlobPath(norm, pattern));
}

/**
 * Parse output from either `git diff --name-status -z` (NUL-delimited)
 * or `git diff --name-status` (newline/tab-delimited).
 */
export function parseGitNameStatus(output: string): GitChangedEntry[] {
  if (!output) {
    return [];
  }

  if (output.includes("\0")) {
    const tokens = output.split("\0");
    const entries: GitChangedEntry[] = [];
    let i = 0;
    while (i < tokens.length) {
      const rawStatus = (tokens[i] ?? "").trim();
      i += 1;
      if (!rawStatus) {
        continue;
      }
      const statusCode = rawStatus.charAt(0).toUpperCase();
      if (statusCode === "R" || statusCode === "C") {
        const oldPath = normalizeRepoPath(tokens[i] ?? "");
        const newPath = normalizeRepoPath(tokens[i + 1] ?? "");
        i += 2;
        if (newPath || oldPath) {
          entries.push({
            rawStatus,
            statusCode,
            path: newPath || oldPath,
            oldPath: oldPath || undefined,
          });
        }
      } else {
        const filePath = normalizeRepoPath(tokens[i] ?? "");
        i += 1;
        if (filePath) {
          entries.push({
            rawStatus,
            statusCode,
            path: filePath,
          });
        }
      }
    }
    return entries;
  }

  const entries: GitChangedEntry[] = [];
  for (const rawLine of output.split(/\r?\n/)) {
    const line = rawLine.trimEnd();
    if (!line) {
      continue;
    }
    const parts = line.split("\t");
    const rawStatus = (parts[0] ?? "").trim();
    if (!rawStatus) {
      continue;
    }
    const statusCode = rawStatus.charAt(0).toUpperCase();
    if (statusCode === "R" || statusCode === "C") {
      const oldPath = normalizeRepoPath(parts[1] ?? "");
      const newPath = normalizeRepoPath(parts[2] ?? "");
      if (newPath || oldPath) {
        entries.push({
          rawStatus,
          statusCode,
          path: newPath || oldPath,
          oldPath: oldPath || undefined,
        });
      }
    } else {
      const filePath = normalizeRepoPath(parts[1] ?? "");
      if (filePath) {
        entries.push({
          rawStatus,
          statusCode,
          path: filePath,
        });
      }
    }
  }
  return entries;
}

/**
 * Enforce append-only immutability for permanent records under `history/**` (P0-02).
 * Only newly added history files (`A`, or copy destinations `C*`) are allowed.
 * Modifying (`M`), deleting (`D`), renaming (`R*`), or changing type (`T`) of an existing
 * file under `history/**` fails CI immediately.
 */
export function checkHistoryImmutability(
  entries: readonly GitChangedEntry[],
): HistoryImmutabilityResult {
  const addedSet = new Set<string>();
  const violations: HistoryImmutabilityViolation[] = [];

  for (const entry of entries) {
    const code = entry.statusCode.toUpperCase();
    const normPath = normalizeRepoPath(entry.path);
    const normOldPath = entry.oldPath ? normalizeRepoPath(entry.oldPath) : undefined;

    if (code === "A" || code === "C") {
      if (isHistoryPath(normPath)) {
        addedSet.add(normPath);
      }
      continue;
    }

    if (code === "R") {
      const existingSource = normOldPath ?? normPath;
      if (isHistoryPath(existingSource)) {
        violations.push({
          ruleId: "HISTORY_IMMUTABILITY_VIOLATION",
          status: entry.rawStatus,
          file: existingSource,
          newFile: normOldPath ? normPath : undefined,
          reason: `Permanent history records under history/** are append-only; existing file '${existingSource}' cannot be renamed${normOldPath ? ` to '${normPath}'` : ""} (status '${entry.rawStatus}'). Restore the original history record and append a new correction/fact_update/effective_change entry instead.`,
        });
      } else if (isHistoryPath(normPath)) {
        addedSet.add(normPath);
      }
      continue;
    }

    if (isHistoryPath(normPath)) {
      const actionLabel =
        code === "M"
          ? "modified"
          : code === "D"
            ? "deleted"
            : code === "T"
              ? "type-changed"
              : "altered";
      violations.push({
        ruleId: "HISTORY_IMMUTABILITY_VIOLATION",
        status: entry.rawStatus,
        file: normPath,
        reason: `Permanent history records under history/** are append-only; existing file '${normPath}' cannot be ${actionLabel} (status '${entry.rawStatus}'). Restore the original history record and append a new correction/fact_update/effective_change entry instead.`,
      });
    }
  }

  violations.sort((a, b) => a.file.localeCompare(b.file) || a.status.localeCompare(b.status));

  return {
    allowed: violations.length === 0,
    addedHistoryFiles: [...addedSet].sort(),
    violations,
  };
}

/**
 * Map Git `--name-status` entries to trust-policy operations per file (P1-03):
 * - `A` -> `create`
 * - `M` / `C*` / `T` -> `update`
 * - `D` -> `delete`
 * - `R*` -> `delete` on old path + `create` on new path
 * - Any touched protected governance path (`governance/**`, `.github/**`) also requires `governance`.
 */
export function classifyEntriesByTrustOperation(
  entries: readonly GitChangedEntry[],
): Map<TrustOperation, string[]> {
  const buckets = new Map<TrustOperation, Set<string>>();

  const addOp = (op: TrustOperation, filePath: string): void => {
    const norm = normalizeRepoPath(filePath);
    if (!norm) return;
    let bucket = buckets.get(op);
    if (!bucket) {
      bucket = new Set<string>();
      buckets.set(op, bucket);
    }
    bucket.add(norm);
  };

  const addGovernanceIfNeeded = (filePath: string): void => {
    if (isGovernancePath(filePath)) {
      addOp("governance", filePath);
    }
  };

  for (const entry of entries) {
    const code = entry.statusCode.toUpperCase();
    switch (code) {
      case "A":
        addOp("create", entry.path);
        addGovernanceIfNeeded(entry.path);
        break;
      case "M":
      case "C":
      case "T":
        addOp("update", entry.path);
        addGovernanceIfNeeded(entry.path);
        break;
      case "D":
        addOp("delete", entry.path);
        addGovernanceIfNeeded(entry.path);
        break;
      case "R":
        if (entry.oldPath) {
          addOp("delete", entry.oldPath);
          addGovernanceIfNeeded(entry.oldPath);
        }
        addOp("create", entry.path);
        addGovernanceIfNeeded(entry.path);
        break;
      default:
        addOp("update", entry.path);
        addGovernanceIfNeeded(entry.path);
        break;
    }
  }

  const ordered = new Map<TrustOperation, string[]>();
  for (const op of TRUST_OPERATION_ORDER) {
    const bucket = buckets.get(op);
    if (bucket && bucket.size > 0) {
      ordered.set(op, [...bucket].sort());
    }
  }
  return ordered;
}

/**
 * Evaluate `governance/trust-policy.jsonc` across every operation group derived from the Git diff.
 */
export function evaluateTrustPolicyForEntries(
  policy: TrustPolicy,
  params: {
    principal: string;
    writeMode: WriteMode;
    entries: readonly GitChangedEntry[];
    asOf?: string;
  },
): AggregatedTrustResult {
  const byOp = classifyEntriesByTrustOperation(params.entries);
  const operationsEvaluated: OperationTrustEvaluation[] = [];
  const violations: AggregatedTrustViolation[] = [];
  const seenViolationKeys = new Set<string>();

  let matchedPrincipalId: string | undefined;
  let role: TrustDecision["role"];

  const runEvaluation = (operation: TrustOperation, files: string[]): void => {
    const decision = evaluateTrustPolicy(policy, {
      principal: params.principal,
      writeMode: params.writeMode,
      changedFiles: files,
      operation,
      asOf: params.asOf,
    });
    operationsEvaluated.push({ operation, files, decision });
    if (decision.matchedPrincipalId !== undefined) {
      matchedPrincipalId = decision.matchedPrincipalId;
    }
    if (decision.role !== undefined) {
      role = decision.role;
    }
    for (const v of decision.violations) {
      const key = `${operation}\0${v.ruleId}\0${v.file ?? ""}\0${v.reason}`;
      if (!seenViolationKeys.has(key)) {
        seenViolationKeys.add(key);
        violations.push({ ...v, operation });
      }
    }
  };

  if (byOp.size === 0) {
    runEvaluation("update", []);
  } else {
    for (const [operation, files] of byOp.entries()) {
      runEvaluation(operation, files);
    }
  }

  return {
    enforced: true,
    allowed: violations.length === 0,
    writeMode: params.writeMode,
    matchedPrincipalId,
    role,
    operationsEvaluated,
    violations,
  };
}

function gitRefExists(rootDir: string, refSpec: string): boolean {
  try {
    execFileSync("git", ["rev-parse", "--verify", "--quiet", refSpec], {
      cwd: rootDir,
      stdio: "ignore",
    });
    return true;
  } catch {
    return false;
  }
}

function resolvePullRequestBase(rootDir: string, rawBaseRef: string): string {
  const trimmed = rawBaseRef.trim() || "main";
  const preferDirect = trimmed.startsWith("origin/") || trimmed.startsWith("refs/");
  const candidates = preferDirect ? [trimmed] : [`origin/${trimmed}`, trimmed];

  for (const candidate of candidates) {
    if (gitRefExists(rootDir, `${candidate}^{commit}`)) {
      return candidate;
    }
  }

  throw new Error(
    `Unable to resolve pull_request base ref '${trimmed}' (checked ${candidates.map((c) => `'${c}'`).join(", ")}). Ensure full git history or the base branch is fetched.`,
  );
}

/**
 * Resolve the exact Git diff range for PR, incremental push, initial/new-branch push (empty tree),
 * or manual workflow dispatch.
 */
export function resolveGitDiffRange(
  rootDir: string,
  params: {
    eventName: string;
    baseRef?: string;
    baseSha?: string;
    beforeSha?: string;
    headSha?: string;
  },
): ResolvedGitDiffRange {
  const headRef = params.headSha?.trim() || "HEAD";
  if (!gitRefExists(rootDir, `${headRef}^{commit}`)) {
    throw new Error(`Unable to resolve head commit '${headRef}' in '${rootDir}'.`);
  }

  const eventName = params.eventName.trim();

  if (eventName === "pull_request") {
    const trimmedBaseSha = params.baseSha?.trim() ?? "";
    if (trimmedBaseSha) {
      if (!gitRefExists(rootDir, `${trimmedBaseSha}^{commit}`)) {
        throw new Error(
          `Unable to resolve pull_request base commit SHA '${trimmedBaseSha}' in '${rootDir}'. Ensure checkout fetches the event base commit.`,
        );
      }
      return {
        mode: "pull_request",
        baseRef: trimmedBaseSha,
        headRef,
        diffArgs: ["diff", "--name-status", "-z", "-M", `${trimmedBaseSha}...${headRef}`],
        description: `${trimmedBaseSha}...${headRef}`,
      };
    }
    const resolvedBase = resolvePullRequestBase(rootDir, params.baseRef ?? "main");
    return {
      mode: "pull_request",
      baseRef: resolvedBase,
      headRef,
      diffArgs: ["diff", "--name-status", "-z", "-M", `${resolvedBase}...${headRef}`],
      description: `${resolvedBase}...${headRef}`,
    };
  }

  if (eventName === "push") {
    const trimmedBefore = params.beforeSha?.trim() ?? "";
    if (!trimmedBefore || isAllZeroSha(trimmedBefore)) {
      return {
        mode: "push_initial_empty_tree",
        baseRef: EMPTY_TREE_SHA,
        headRef,
        diffArgs: ["diff", "--name-status", "-z", "-M", EMPTY_TREE_SHA, headRef],
        description: `${EMPTY_TREE_SHA}..${headRef}`,
      };
    }

    if (!gitRefExists(rootDir, `${trimmedBefore}^{commit}`)) {
      throw new Error(
        `Unable to resolve push before commit '${trimmedBefore}' in '${rootDir}'. Ensure checkout uses fetch-depth: 0.`,
      );
    }

    return {
      mode: "push_incremental",
      baseRef: trimmedBefore,
      headRef,
      diffArgs: ["diff", "--name-status", "-z", "-M", trimmedBefore, headRef],
      description: `${trimmedBefore}..${headRef}`,
    };
  }

  // Manual / workflow_dispatch / local invocation
  const trimmedBefore = params.beforeSha?.trim() ?? "";
  if (trimmedBefore) {
    if (isAllZeroSha(trimmedBefore)) {
      return {
        mode: "push_initial_empty_tree",
        baseRef: EMPTY_TREE_SHA,
        headRef,
        diffArgs: ["diff", "--name-status", "-z", "-M", EMPTY_TREE_SHA, headRef],
        description: `${EMPTY_TREE_SHA}..${headRef}`,
      };
    }
    if (!gitRefExists(rootDir, `${trimmedBefore}^{commit}`)) {
      throw new Error(`Unable to resolve before commit '${trimmedBefore}' in '${rootDir}'.`);
    }
    return {
      mode: "push_incremental",
      baseRef: trimmedBefore,
      headRef,
      diffArgs: ["diff", "--name-status", "-z", "-M", trimmedBefore, headRef],
      description: `${trimmedBefore}..${headRef}`,
    };
  }

  if (params.baseRef?.trim()) {
    const resolvedBase = resolvePullRequestBase(rootDir, params.baseRef);
    return {
      mode: "pull_request",
      baseRef: resolvedBase,
      headRef,
      diffArgs: ["diff", "--name-status", "-z", "-M", `${resolvedBase}...${headRef}`],
      description: `${resolvedBase}...${headRef}`,
    };
  }

  if (gitRefExists(rootDir, `${headRef}~1^{commit}`)) {
    const parentRef = `${headRef}~1`;
    return {
      mode: "manual_head_parent",
      baseRef: parentRef,
      headRef,
      diffArgs: ["diff", "--name-status", "-z", "-M", parentRef, headRef],
      description: `${parentRef}..${headRef}`,
    };
  }

  return {
    mode: "push_initial_empty_tree",
    baseRef: EMPTY_TREE_SHA,
    headRef,
    diffArgs: ["diff", "--name-status", "-z", "-M", EMPTY_TREE_SHA, headRef],
    description: `${EMPTY_TREE_SHA}..${headRef}`,
  };
}

export function getGitChangedEntries(
  rootDir: string,
  diffRange: ResolvedGitDiffRange,
): GitChangedEntry[] {
  const output = execFileSync("git", ["-c", "core.quotepath=false", ...diffRange.diffArgs], {
    cwd: rootDir,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
  return parseGitNameStatus(output);
}

export function resolveTrustEnforcementPolicy(
  eventName: string,
  ref?: string,
  override?: boolean,
): { enforce: boolean; writeMode: WriteMode } {
  const writeMode: WriteMode = eventName === "push" ? "direct" : "pull_request";
  if (override !== undefined) {
    return { enforce: override, writeMode };
  }
  if (eventName === "pull_request") {
    return { enforce: true, writeMode: "pull_request" };
  }
  if (eventName === "push") {
    if (!ref || ref === "refs/heads/main") {
      return { enforce: true, writeMode: "direct" };
    }
    return { enforce: false, writeMode: "direct" };
  }
  if (ref === "refs/heads/main") {
    return { enforce: true, writeMode: "pull_request" };
  }
  return { enforce: false, writeMode: "pull_request" };
}

export function checkCiInvariants(options: CiInvariantOptions = {}): CiInvariantReport {
  const rootDir = path.resolve(options.rootDir ?? process.cwd());
  const eventName = options.eventName?.trim() || "workflow_dispatch";
  const ref = options.ref?.trim() || undefined;
  const actor = options.actor?.trim() ?? "";
  const policyRelPath = options.policyPath ?? "governance/trust-policy.jsonc";

  const diffRange = resolveGitDiffRange(rootDir, {
    eventName,
    baseRef: options.baseRef,
    baseSha: options.baseSha,
    beforeSha: options.beforeSha,
    headSha: options.headSha,
  });

  const changedEntries = getGitChangedEntries(rootDir, diffRange);
  const historyImmutability = checkHistoryImmutability(changedEntries);

  const { enforce, writeMode } = resolveTrustEnforcementPolicy(
    eventName,
    ref,
    options.enforceTrust,
  );

  let trustPolicy: AggregatedTrustResult;
  if (!enforce) {
    trustPolicy = {
      enforced: false,
      allowed: true,
      writeMode,
      operationsEvaluated: [],
      violations: [],
    };
  } else {
    const absPolicyPath = path.resolve(rootDir, policyRelPath);
    const rawPolicy = readFileSync(absPolicyPath, "utf8");
    const policy = parseEntityJsonc("trust-policy", rawPolicy, { file: policyRelPath });
    trustPolicy = evaluateTrustPolicyForEntries(policy, {
      principal: actor,
      writeMode,
      entries: changedEntries,
      asOf: options.asOf,
    });
  }

  return {
    passed: historyImmutability.allowed && trustPolicy.allowed,
    diffRange,
    changedEntries,
    historyImmutability,
    trustPolicy,
  };
}

interface ParsedCliArgs {
  flags: Record<string, string | boolean>;
}

function parseCliArgs(argv: readonly string[]): ParsedCliArgs {
  const flags: Record<string, string | boolean> = {};
  const valueFlags = new Set([
    "root",
    "event",
    "ref",
    "base-ref",
    "before",
    "head",
    "actor",
    "policy",
    "as-of",
  ]);

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (!arg.startsWith("--")) {
      throw new Error(`Unexpected positional argument '${arg}'. Run with --help for usage.`);
    }
    const eqIdx = arg.indexOf("=");
    if (eqIdx > 2) {
      const key = arg.slice(2, eqIdx);
      const val = arg.slice(eqIdx + 1);
      flags[key] = val;
    } else {
      const key = arg.slice(2);
      if (valueFlags.has(key)) {
        const next = argv[i + 1];
        if (next === undefined || next.startsWith("--")) {
          throw new Error(`Missing value for flag '--${key}'.`);
        }
        flags[key] = next;
        i += 1;
      } else {
        flags[key] = true;
      }
    }
  }

  return { flags };
}

function getStringFlag(flags: Record<string, string | boolean>, key: string): string | undefined {
  const value = flags[key];
  return typeof value === "string" ? value : undefined;
}

const USAGE_TEXT = [
  "Usage: bun run tools/check-ci-invariants.ts [options]",
  "",
  "Enforce base-aware history/** append-only immutability (P0-02) and",
  "per-file operation trust-policy checks (P1-03) against a Git diff.",
  "",
  "Options:",
  "  --root <dir>        Repository root directory (default: cwd)",
  "  --event <name>      GitHub event name (env: EVENT_NAME / GITHUB_EVENT_NAME)",
  "  --ref <ref>         Git ref (env: EVENT_REF / GITHUB_REF)",
  "  --base-ref <ref>    PR base branch or ref (env: BASE_REF / GITHUB_BASE_REF)",
  "  --base-sha <sha>    Event-pinned PR base commit SHA (env: BASE_SHA)",
  "  --before <sha>      Push before commit SHA (env: BEFORE_SHA)",
  "  --head <ref>        Head commit SHA or ref (env: HEAD_SHA, default: HEAD)",
  "  --actor <name>      GitHub actor / principal (env: ACTOR / GITHUB_ACTOR)",
  "  --policy <path>     Trust policy path (default: governance/trust-policy.jsonc)",
  "  --as-of <iso>       Optional ISO-8601 timestamp for principal expiry checks",
  "  --enforce-trust     Force trust-policy enforcement regardless of ref",
  "  --skip-trust        Skip trust-policy enforcement (still checks history/**)",
  "  --json              Emit machine-readable JSON report",
  "  --help              Show this help message",
].join("\n");

export function runCheckCiInvariantsCli(
  argv: readonly string[],
  env: NodeJS.ProcessEnv = process.env,
): CliResult {
  try {
    const { flags } = parseCliArgs(argv);
    if (flags.help === true) {
      return { exitCode: 0, stdout: `${USAGE_TEXT}\n`, stderr: "" };
    }

    const asJson = flags.json === true;
    const enforceTrust =
      flags["enforce-trust"] === true ? true : flags["skip-trust"] === true ? false : undefined;

    const options: CiInvariantOptions = {
      rootDir: getStringFlag(flags, "root") ?? process.cwd(),
      eventName: getStringFlag(flags, "event") ?? env.EVENT_NAME ?? env.GITHUB_EVENT_NAME ?? "",
      ref: getStringFlag(flags, "ref") ?? env.EVENT_REF ?? env.GITHUB_REF ?? "",
      baseRef: getStringFlag(flags, "base-ref") ?? env.BASE_REF ?? env.GITHUB_BASE_REF ?? "",
      baseSha: getStringFlag(flags, "base-sha") ?? env.BASE_SHA ?? "",
      beforeSha: getStringFlag(flags, "before") ?? env.BEFORE_SHA ?? "",
      headSha: getStringFlag(flags, "head") ?? env.HEAD_SHA ?? "HEAD",
      actor: getStringFlag(flags, "actor") ?? env.ACTOR ?? env.GITHUB_ACTOR ?? "",
      policyPath: getStringFlag(flags, "policy") ?? "governance/trust-policy.jsonc",
      asOf: getStringFlag(flags, "as-of"),
      enforceTrust,
    };

    const report = checkCiInvariants(options);

    if (asJson) {
      return {
        exitCode: report.passed ? 0 : 1,
        stdout: `${JSON.stringify(report, null, 2)}\n`,
        stderr: "",
      };
    }

    const stdoutLines: string[] = [
      `CI invariants diff: mode=${report.diffRange.mode} range=${report.diffRange.description} changedEntries=${report.changedEntries.length}`,
      `History immutability: ${report.historyImmutability.allowed ? "PASSED" : "FAILED"} (addedHistoryFiles=${report.historyImmutability.addedHistoryFiles.length}, violations=${report.historyImmutability.violations.length})`,
    ];

    if (report.trustPolicy.enforced) {
      const opSummary = report.trustPolicy.operationsEvaluated
        .map((e) => `${e.operation}:${e.files.length}`)
        .join(", ");
      stdoutLines.push(
        `Trust policy: ${report.trustPolicy.allowed ? "PASSED" : "FAILED"} (actor=${options.actor || "none"} principal=${report.trustPolicy.matchedPrincipalId ?? "none"} role=${report.trustPolicy.role ?? "unknown"} writeMode=${report.trustPolicy.writeMode} ops=[${opSummary}])`,
      );
    } else {
      stdoutLines.push(
        `Trust policy: SKIPPED (non-main ref '${options.ref || "unknown"}'; history immutability remains enforced)`,
      );
    }

    const stderrLines: string[] = [];
    if (!report.historyImmutability.allowed) {
      stderrLines.push("History immutability violations:");
      for (const v of report.historyImmutability.violations) {
        stderrLines.push(`  - [${v.ruleId}] (${v.status} ${v.file}) ${v.reason}`);
      }
    }
    if (report.trustPolicy.enforced && !report.trustPolicy.allowed) {
      stderrLines.push("Trust-policy scope violations:");
      for (const v of report.trustPolicy.violations) {
        stderrLines.push(
          `  - [${v.ruleId}] (op=${v.operation}${v.file ? `, file=${v.file}` : ""}) ${v.reason}`,
        );
      }
    }

    return {
      exitCode: report.passed ? 0 : 1,
      stdout: `${stdoutLines.join("\n")}\n`,
      stderr: stderrLines.length > 0 ? `${stderrLines.join("\n")}\n` : "",
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      exitCode: 1,
      stdout: "",
      stderr: `[check-ci-invariants] ERROR: ${msg}\n`,
    };
  }
}

if (import.meta.main) {
  const res = runCheckCiInvariantsCli(process.argv.slice(2));
  if (res.stdout) process.stdout.write(res.stdout);
  if (res.stderr) process.stderr.write(res.stderr);
  process.exit(res.exitCode);
}
