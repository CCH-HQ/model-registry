import { afterEach, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseEntityJsonc, type TrustPolicy } from "../schemas/index.ts";
import {
  checkCiInvariants,
  checkHistoryImmutability,
  classifyEntriesByTrustOperation,
  EMPTY_TREE_SHA,
  evaluateTrustPolicyForEntries,
  parseGitNameStatus,
  resolveGitDiffRange,
  runCheckCiInvariantsCli,
} from "../tools/check-ci-invariants.ts";

const REPO_ROOT = path.resolve(import.meta.dir, "..");
const REAL_POLICY_RAW = readFileSync(path.join(REPO_ROOT, "governance/trust-policy.jsonc"), "utf8");
const REAL_POLICY: TrustPolicy = parseEntityJsonc("trust-policy", REAL_POLICY_RAW, {
  file: "governance/trust-policy.jsonc",
});

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

function git(cwd: string, args: string[]): string {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function writeFile(root: string, relPath: string, content: string): void {
  const abs = path.join(root, relPath);
  mkdirSync(path.dirname(abs), { recursive: true });
  writeFileSync(abs, content, "utf8");
}

function initGitRepo(dir: string): void {
  git(dir, ["init", "-b", "main"]);
  git(dir, ["config", "user.email", "ci-test@example.com"]);
  git(dir, ["config", "user.name", "CI Test"]);
}

function commitAll(dir: string, message: string): string {
  git(dir, ["add", "-A"]);
  git(dir, ["commit", "-m", message]);
  return git(dir, ["rev-parse", "HEAD"]);
}

describe("parseGitNameStatus", () => {
  test("parses tab-delimited A, M, D, T, R100, and C100 entries", () => {
    const raw = [
      "A\tmodels/acme/m1/model.jsonc",
      "M\tproviders/acme/api/service.jsonc",
      "D\tmodels/acme/old/model.jsonc",
      "T\thistory/models/acme/m1/0001-initial.jsonc",
      "R100\tmodels/acme/from/model.jsonc\tmodels/acme/to/model.jsonc",
      "C095\tmodels/acme/base/model.jsonc\tmodels/acme/copy/model.jsonc",
    ].join("\n");

    const parsed = parseGitNameStatus(raw);
    expect(parsed).toEqual([
      { rawStatus: "A", statusCode: "A", path: "models/acme/m1/model.jsonc" },
      { rawStatus: "M", statusCode: "M", path: "providers/acme/api/service.jsonc" },
      { rawStatus: "D", statusCode: "D", path: "models/acme/old/model.jsonc" },
      { rawStatus: "T", statusCode: "T", path: "history/models/acme/m1/0001-initial.jsonc" },
      {
        rawStatus: "R100",
        statusCode: "R",
        oldPath: "models/acme/from/model.jsonc",
        path: "models/acme/to/model.jsonc",
      },
      {
        rawStatus: "C095",
        statusCode: "C",
        oldPath: "models/acme/base/model.jsonc",
        path: "models/acme/copy/model.jsonc",
      },
    ]);
  });

  test("parses NUL-delimited (-z) entries including spaces and UTF-8 names", () => {
    const raw = [
      "A",
      "docs/guide with spaces.md",
      "R087",
      "history/models/acme/旧文件.jsonc",
      "history/models/acme/新文件.jsonc",
      "D",
      "models/acme/removed.jsonc",
      "",
    ].join("\0");

    const parsed = parseGitNameStatus(raw);
    expect(parsed).toEqual([
      { rawStatus: "A", statusCode: "A", path: "docs/guide with spaces.md" },
      {
        rawStatus: "R087",
        statusCode: "R",
        oldPath: "history/models/acme/旧文件.jsonc",
        path: "history/models/acme/新文件.jsonc",
      },
      { rawStatus: "D", statusCode: "D", path: "models/acme/removed.jsonc" },
    ]);
  });

  test("returns empty array for empty output", () => {
    expect(parseGitNameStatus("")).toEqual([]);
  });
});

describe("History immutability enforcement (P0-02)", () => {
  test("allows appending new history/** files (A)", () => {
    const res = checkHistoryImmutability([
      { rawStatus: "A", statusCode: "A", path: "history/models/acme/m1/0002-correction.jsonc" },
      { rawStatus: "M", statusCode: "M", path: "models/acme/m1/model.jsonc" },
    ]);
    expect(res.allowed).toBe(true);
    expect(res.violations).toEqual([]);
    expect(res.addedHistoryFiles).toEqual(["history/models/acme/m1/0002-correction.jsonc"]);
  });

  test("rejects modifying (M), deleting (D), renaming (R*), or type-changing (T) existing history/** files", () => {
    const res = checkHistoryImmutability([
      { rawStatus: "A", statusCode: "A", path: "history/models/acme/m1/0002-correction.jsonc" },
      {
        rawStatus: "M",
        statusCode: "M",
        path: "history/tariffs/deepseek/flash/0001-initial.jsonc",
      },
      { rawStatus: "D", statusCode: "D", path: "history/models/xai/grok/0001-initial.jsonc" },
      {
        rawStatus: "R100",
        statusCode: "R",
        oldPath: "history/models/acme/m1/0001-initial.jsonc",
        path: "history/models/acme/m1/0001-renamed.jsonc",
      },
      { rawStatus: "T", statusCode: "T", path: "history/models/acme/m2/0001-initial.jsonc" },
    ]);

    expect(res.allowed).toBe(false);
    expect(res.addedHistoryFiles).toEqual(["history/models/acme/m1/0002-correction.jsonc"]);
    expect(res.violations.map((v) => `${v.status}:${v.file}`)).toEqual([
      "R100:history/models/acme/m1/0001-initial.jsonc",
      "T:history/models/acme/m2/0001-initial.jsonc",
      "D:history/models/xai/grok/0001-initial.jsonc",
      "M:history/tariffs/deepseek/flash/0001-initial.jsonc",
    ]);
    for (const v of res.violations) {
      expect(v.ruleId).toBe("HISTORY_IMMUTABILITY_VIOLATION");
      expect(v.reason).toContain("append-only");
    }
  });
});

describe("Per-file Git status to trust-policy operation classification (P1-03)", () => {
  test("maps A->create, M/C/T->update, D->delete, R*->delete(old)+create(new), and governance paths->governance", () => {
    const grouped = classifyEntriesByTrustOperation([
      { rawStatus: "A", statusCode: "A", path: "models/acme/new/model.jsonc" },
      { rawStatus: "M", statusCode: "M", path: "models/acme/existing/model.jsonc" },
      {
        rawStatus: "C100",
        statusCode: "C",
        oldPath: "models/acme/a/model.jsonc",
        path: "models/acme/copied/model.jsonc",
      },
      { rawStatus: "T", statusCode: "T", path: "models/acme/type/model.jsonc" },
      { rawStatus: "D", statusCode: "D", path: "models/acme/old/model.jsonc" },
      {
        rawStatus: "R100",
        statusCode: "R",
        oldPath: "models/acme/from/model.jsonc",
        path: "models/acme/to/model.jsonc",
      },
      { rawStatus: "M", statusCode: "M", path: "governance/trust-policy.jsonc" },
      { rawStatus: "A", statusCode: "A", path: ".github/workflows/new.yml" },
    ]);

    expect(grouped.get("create")).toEqual([
      ".github/workflows/new.yml",
      "models/acme/new/model.jsonc",
      "models/acme/to/model.jsonc",
    ]);
    expect(grouped.get("update")).toEqual([
      "governance/trust-policy.jsonc",
      "models/acme/copied/model.jsonc",
      "models/acme/existing/model.jsonc",
      "models/acme/type/model.jsonc",
    ]);
    expect(grouped.get("delete")).toEqual([
      "models/acme/from/model.jsonc",
      "models/acme/old/model.jsonc",
    ]);
    expect(grouped.get("governance")).toEqual([
      ".github/workflows/new.yml",
      "governance/trust-policy.jsonc",
    ]);
  });

  test("maintainer ding113 direct push on protected & governance paths + delete/rename PASSES", () => {
    const res = evaluateTrustPolicyForEntries(REAL_POLICY, {
      principal: "ding113",
      writeMode: "direct",
      entries: [
        { rawStatus: "M", statusCode: "M", path: "governance/trust-policy.jsonc" },
        { rawStatus: "M", statusCode: "M", path: ".github/workflows/ci.yml" },
        { rawStatus: "A", statusCode: "A", path: "tools/check-ci-invariants.ts" },
        { rawStatus: "D", statusCode: "D", path: "models/acme/obsolete/model.jsonc" },
        {
          rawStatus: "R100",
          statusCode: "R",
          oldPath: "models/acme/old-key/model.jsonc",
          path: "models/acme/new-key/model.jsonc",
        },
      ],
    });

    expect(res.allowed).toBe(true);
    expect(res.matchedPrincipalId).toBe("maintainer:cch-hq-core");
    expect(res.role).toBe("maintainer");
    expect(res.violations).toEqual([]);
  });

  test("trusted_agent cch-hq-registry-bot[bot] allowed on data create/update, blocked on delete, rename, and governance/**", () => {
    const okData = evaluateTrustPolicyForEntries(REAL_POLICY, {
      principal: "cch-hq-registry-bot[bot]",
      writeMode: "direct",
      entries: [
        { rawStatus: "A", statusCode: "A", path: "history/models/acme/m1/0002-correction.jsonc" },
        { rawStatus: "M", statusCode: "M", path: "models/acme/m1/model.jsonc" },
      ],
    });
    expect(okData.allowed).toBe(true);
    expect(okData.matchedPrincipalId).toBe("agent:cch-hq-registry-bot");

    const blockedDelete = evaluateTrustPolicyForEntries(REAL_POLICY, {
      principal: "cch-hq-registry-bot[bot]",
      writeMode: "direct",
      entries: [{ rawStatus: "D", statusCode: "D", path: "models/acme/m1/model.jsonc" }],
    });
    expect(blockedDelete.allowed).toBe(false);
    expect(
      blockedDelete.violations.some(
        (v) => v.ruleId === "TRUST_OPERATION_DENIED" && v.operation === "delete",
      ),
    ).toBe(true);

    const blockedRename = evaluateTrustPolicyForEntries(REAL_POLICY, {
      principal: "cch-hq-registry-bot[bot]",
      writeMode: "direct",
      entries: [
        {
          rawStatus: "R100",
          statusCode: "R",
          oldPath: "models/acme/a/model.jsonc",
          path: "models/acme/b/model.jsonc",
        },
      ],
    });
    expect(blockedRename.allowed).toBe(false);
    expect(
      blockedRename.violations.some(
        (v) => v.ruleId === "TRUST_OPERATION_DENIED" && v.operation === "delete",
      ),
    ).toBe(true);

    const blockedGovernance = evaluateTrustPolicyForEntries(REAL_POLICY, {
      principal: "cch-hq-registry-bot[bot]",
      writeMode: "direct",
      entries: [{ rawStatus: "M", statusCode: "M", path: "governance/trust-policy.jsonc" }],
    });
    expect(blockedGovernance.allowed).toBe(false);
    expect(blockedGovernance.violations.some((v) => v.ruleId === "TRUST_DENIED_PATH")).toBe(true);
    expect(
      blockedGovernance.violations.some(
        (v) => v.ruleId === "TRUST_OPERATION_DENIED" && v.operation === "governance",
      ),
    ).toBe(true);
  });

  test("community contributor PR allowed on create/update data & code, blocked on delete, governance/**, and direct push", () => {
    const okPr = evaluateTrustPolicyForEntries(REAL_POLICY, {
      principal: "external-contributor",
      writeMode: "pull_request",
      entries: [
        { rawStatus: "A", statusCode: "A", path: "models/acme/new/model.jsonc" },
        { rawStatus: "M", statusCode: "M", path: "rules/pricing.ts" },
      ],
    });
    expect(okPr.allowed).toBe(true);
    expect(okPr.matchedPrincipalId).toBe("community:default");

    const blockedGovPr = evaluateTrustPolicyForEntries(REAL_POLICY, {
      principal: "external-contributor",
      writeMode: "pull_request",
      entries: [{ rawStatus: "M", statusCode: "M", path: ".github/workflows/ci.yml" }],
    });
    expect(blockedGovPr.allowed).toBe(false);
    expect(
      blockedGovPr.violations.some(
        (v) => v.ruleId === "TRUST_OPERATION_DENIED" && v.operation === "governance",
      ),
    ).toBe(true);

    const blockedDirect = evaluateTrustPolicyForEntries(REAL_POLICY, {
      principal: "external-contributor",
      writeMode: "direct",
      entries: [{ rawStatus: "M", statusCode: "M", path: "models/acme/m1/model.jsonc" }],
    });
    expect(blockedDirect.allowed).toBe(false);
    expect(blockedDirect.violations.some((v) => v.ruleId === "TRUST_DIRECT_WRITE_DENIED")).toBe(
      true,
    );
  });
});

describe("Git diff integration: empty-tree initial push, incremental push, PR diff, and history immutability", () => {
  test("initial push (before=all-zeros) on root commit AND multi-commit branch diffs against EMPTY_TREE_SHA", () => {
    const repo = makeTempDir("mr-ci-initial-");
    initGitRepo(repo);

    // Commit 1 (root commit): adds governance/trust-policy.jsonc and .github/workflows/ci.yml
    writeFile(repo, "governance/trust-policy.jsonc", REAL_POLICY_RAW);
    writeFile(repo, ".github/workflows/ci.yml", "name: CI\n");
    writeFile(repo, "history/models/acme/m1/0001-initial.jsonc", '{"revision":"1"}\n');
    const c1 = commitAll(repo, "root commit");

    // Root commit with all-zero before SHA MUST inspect all 3 files (never 0 files!)
    const rootAsMaintainer = checkCiInvariants({
      rootDir: repo,
      eventName: "push",
      ref: "refs/heads/main",
      beforeSha: "0000000000000000000000000000000000000000",
      headSha: c1,
      actor: "ding113",
    });
    expect(rootAsMaintainer.diffRange.mode).toBe("push_initial_empty_tree");
    expect(rootAsMaintainer.diffRange.baseRef).toBe(EMPTY_TREE_SHA);
    expect(rootAsMaintainer.changedEntries.length).toBe(3);
    expect(rootAsMaintainer.historyImmutability.allowed).toBe(true);
    expect(rootAsMaintainer.passed).toBe(true);

    // Commit 2: only touches allowed data file `models/acme/m1/model.jsonc`
    writeFile(repo, "models/acme/m1/model.jsonc", '{"name":"M1"}\n');
    const c2 = commitAll(repo, "add model");

    // Multi-commit new-branch push (before=all-zeros) MUST inspect ALL 4 files across commit 1 + commit 2,
    // NOT just HEAD~1..HEAD! So trusted_agent is blocked due to commit 1's governance/ & .github/ files.
    const multiCommitAsBot = checkCiInvariants({
      rootDir: repo,
      eventName: "push",
      ref: "refs/heads/main",
      beforeSha: "0000000000000000000000000000000000000000",
      headSha: c2,
      actor: "cch-hq-registry-bot[bot]",
    });
    expect(multiCommitAsBot.diffRange.mode).toBe("push_initial_empty_tree");
    expect(multiCommitAsBot.changedEntries.length).toBe(4);
    expect(multiCommitAsBot.passed).toBe(false);
    expect(
      multiCommitAsBot.trustPolicy.violations.some(
        (v) => v.file === "governance/trust-policy.jsonc",
      ),
    ).toBe(true);
    expect(
      multiCommitAsBot.trustPolicy.violations.some((v) => v.file === ".github/workflows/ci.yml"),
    ).toBe(true);

    // Incremental push c1..c2 ONLY sees `models/acme/m1/model.jsonc` -> trusted_agent PASSES!
    const incrementalAsBot = checkCiInvariants({
      rootDir: repo,
      eventName: "push",
      ref: "refs/heads/main",
      beforeSha: c1,
      headSha: c2,
      actor: "cch-hq-registry-bot[bot]",
    });
    expect(incrementalAsBot.diffRange.mode).toBe("push_incremental");
    expect(incrementalAsBot.changedEntries).toEqual([
      { rawStatus: "A", statusCode: "A", path: "models/acme/m1/model.jsonc" },
    ]);
    expect(incrementalAsBot.passed).toBe(true);
  });

  test("incremental push enforces append-only history/** on real Git M, D, R, T operations even for ding113", () => {
    const repo = makeTempDir("mr-ci-history-");
    initGitRepo(repo);

    writeFile(repo, "governance/trust-policy.jsonc", REAL_POLICY_RAW);
    writeFile(repo, "history/models/acme/m1/0001-initial.jsonc", '{"rev":1,"note":"original"}\n');
    const c1 = commitAll(repo, "initial history");

    // 1. Adding 0002-correction.jsonc (A) PASSES
    writeFile(repo, "history/models/acme/m1/0002-correction.jsonc", '{"rev":2,"note":"fix"}\n');
    const c2 = commitAll(repo, "append correction");
    const addReport = checkCiInvariants({
      rootDir: repo,
      eventName: "push",
      ref: "refs/heads/main",
      beforeSha: c1,
      headSha: c2,
      actor: "ding113",
    });
    expect(addReport.passed).toBe(true);
    expect(addReport.historyImmutability.addedHistoryFiles).toEqual([
      "history/models/acme/m1/0002-correction.jsonc",
    ]);

    // 2. Modifying existing 0001-initial.jsonc (M) FAILS
    writeFile(repo, "history/models/acme/m1/0001-initial.jsonc", '{"rev":1,"note":"rewritten"}\n');
    const c3 = commitAll(repo, "rewrite history");
    const modReport = checkCiInvariants({
      rootDir: repo,
      eventName: "push",
      ref: "refs/heads/main",
      beforeSha: c2,
      headSha: c3,
      actor: "ding113",
    });
    expect(modReport.passed).toBe(false);
    expect(modReport.historyImmutability.allowed).toBe(false);
    expect(modReport.historyImmutability.violations[0]?.status).toBe("M");
    expect(modReport.historyImmutability.violations[0]?.file).toBe(
      "history/models/acme/m1/0001-initial.jsonc",
    );

    // 3. Renaming existing 0002-correction.jsonc (R100) FAILS
    git(repo, [
      "mv",
      "history/models/acme/m1/0002-correction.jsonc",
      "history/models/acme/m1/0002-renamed.jsonc",
    ]);
    const c4 = commitAll(repo, "rename history");
    const renameReport = checkCiInvariants({
      rootDir: repo,
      eventName: "push",
      ref: "refs/heads/main",
      beforeSha: c3,
      headSha: c4,
      actor: "ding113",
    });
    expect(renameReport.passed).toBe(false);
    expect(renameReport.historyImmutability.violations[0]?.status.startsWith("R")).toBe(true);
    expect(renameReport.historyImmutability.violations[0]?.file).toBe(
      "history/models/acme/m1/0002-correction.jsonc",
    );

    // 4. Deleting existing 0002-renamed.jsonc (D) FAILS
    unlinkSync(path.join(repo, "history/models/acme/m1/0002-renamed.jsonc"));
    const c5 = commitAll(repo, "delete history");
    const delReport = checkCiInvariants({
      rootDir: repo,
      eventName: "push",
      ref: "refs/heads/main",
      beforeSha: c4,
      headSha: c5,
      actor: "ding113",
    });
    expect(delReport.passed).toBe(false);
    expect(delReport.historyImmutability.violations[0]?.status).toBe("D");
    expect(delReport.historyImmutability.violations[0]?.file).toBe(
      "history/models/acme/m1/0002-renamed.jsonc",
    );

    // 5. Type-changing existing 0001-initial.jsonc (regular file -> symlink, T) FAILS
    unlinkSync(path.join(repo, "history/models/acme/m1/0001-initial.jsonc"));
    symlinkSync("../other.jsonc", path.join(repo, "history/models/acme/m1/0001-initial.jsonc"));
    const c6 = commitAll(repo, "typechange history");
    const typeReport = checkCiInvariants({
      rootDir: repo,
      eventName: "push",
      ref: "refs/heads/feature-branch", // even on non-main branch where trust-policy skips!
      beforeSha: c5,
      headSha: c6,
      actor: "random-user",
    });
    expect(typeReport.trustPolicy.enforced).toBe(false);
    expect(typeReport.historyImmutability.allowed).toBe(false);
    expect(typeReport.historyImmutability.violations[0]?.status).toBe("T");
    expect(typeReport.passed).toBe(false);
  });

  test("PR diff uses origin/<base>...HEAD three-dot merge-base semantics and fails on missing base", () => {
    const bareRemote = makeTempDir("mr-ci-origin-");
    git(bareRemote, ["init", "--bare"]);

    const repo = makeTempDir("mr-ci-pr-");
    initGitRepo(repo);
    git(repo, ["remote", "add", "origin", bareRemote]);

    writeFile(repo, "governance/trust-policy.jsonc", REAL_POLICY_RAW);
    writeFile(repo, "history/models/acme/m1/0001-initial.jsonc", '{"rev":1}\n');
    commitAll(repo, "base main");
    git(repo, ["push", "-u", "origin", "main"]);

    // Create feature branch
    git(repo, ["checkout", "-b", "feat/add-correction"]);
    writeFile(repo, "history/models/acme/m1/0002-correction.jsonc", '{"rev":2}\n');
    writeFile(repo, "models/acme/m1/model.jsonc", '{"name":"M1"}\n');
    commitAll(repo, "feature commit");

    // Advance origin/main independently (unrelated governance edit) to verify three-dot ignores it!
    git(repo, ["checkout", "main"]);
    writeFile(repo, ".github/workflows/unrelated.yml", "name: Unrelated\n");
    commitAll(repo, "advance main");
    git(repo, ["push", "origin", "main"]);

    // Return to feature branch and evaluate PR against origin/main
    git(repo, ["checkout", "feat/add-correction"]);
    const prReport = checkCiInvariants({
      rootDir: repo,
      eventName: "pull_request",
      baseRef: "main",
      actor: "external-contributor",
    });

    expect(prReport.diffRange.mode).toBe("pull_request");
    expect(prReport.diffRange.baseRef).toBe("origin/main");
    expect(prReport.diffRange.description).toBe("origin/main...HEAD");
    expect(prReport.changedEntries.map((e) => `${e.rawStatus}:${e.path}`).sort()).toEqual([
      "A:history/models/acme/m1/0002-correction.jsonc",
      "A:models/acme/m1/model.jsonc",
    ]);
    expect(prReport.passed).toBe(true);

    // Event-pinned PR baseSha + headSha MUST take precedence over a moving origin/main branch
    const baseMainSha = git(repo, ["rev-parse", "origin/main~1"]);
    const prHeadSha = git(repo, ["rev-parse", "feat/add-correction"]);
    const pinnedPrReport = checkCiInvariants({
      rootDir: repo,
      eventName: "pull_request",
      baseRef: "main",
      baseSha: baseMainSha,
      headSha: prHeadSha,
      actor: "external-contributor",
    });
    expect(pinnedPrReport.diffRange.mode).toBe("pull_request");
    expect(pinnedPrReport.diffRange.baseRef).toBe(baseMainSha);
    expect(pinnedPrReport.diffRange.headRef).toBe(prHeadSha);
    expect(pinnedPrReport.diffRange.description).toBe(`${baseMainSha}...${prHeadSha}`);
    expect(pinnedPrReport.changedEntries.map((e) => `${e.rawStatus}:${e.path}`).sort()).toEqual([
      "A:history/models/acme/m1/0002-correction.jsonc",
      "A:models/acme/m1/model.jsonc",
    ]);
    expect(pinnedPrReport.passed).toBe(true);

    // Missing base ref MUST throw cleanly (never silently pass with 0 files)
    expect(() =>
      resolveGitDiffRange(repo, {
        eventName: "pull_request",
        baseRef: "does-not-exist",
      }),
    ).toThrow(/Unable to resolve pull_request base ref/);
  });

  test("CLI runner supports env vars, --json, and exits non-zero on violations", () => {
    const repo = makeTempDir("mr-ci-cli-");
    initGitRepo(repo);

    writeFile(repo, "governance/trust-policy.jsonc", REAL_POLICY_RAW);
    writeFile(repo, "history/models/acme/m1/0001-initial.jsonc", '{"rev":1}\n');
    const c1 = commitAll(repo, "initial");

    writeFile(repo, "history/models/acme/m1/0001-initial.jsonc", '{"rev":1,"tampered":true}\n');
    const c2 = commitAll(repo, "tamper history");

    const failRes = runCheckCiInvariantsCli(["--root", repo], {
      EVENT_NAME: "push",
      EVENT_REF: "refs/heads/main",
      BEFORE_SHA: c1,
      HEAD_SHA: c2,
      ACTOR: "ding113",
    });
    expect(failRes.exitCode).toBe(1);
    expect(failRes.stderr).toContain("HISTORY_IMMUTABILITY_VIOLATION");

    const jsonRes = runCheckCiInvariantsCli(
      [
        "--root",
        repo,
        "--event",
        "push",
        "--before",
        "00000000",
        "--head",
        c1,
        "--actor",
        "ding113",
        "--json",
      ],
      {},
    );
    expect(jsonRes.exitCode).toBe(0);
    const parsed = JSON.parse(jsonRes.stdout) as {
      passed: boolean;
      diffRange: { mode: string; baseRef: string };
    };
    expect(parsed.passed).toBe(true);
    expect(parsed.diffRange.mode).toBe("push_initial_empty_tree");
    expect(parsed.diffRange.baseRef).toBe(EMPTY_TREE_SHA);
  });
});

describe("GitHub Actions workflow static invariants", () => {
  const ciYml = readFileSync(path.join(REPO_ROOT, ".github/workflows/ci.yml"), "utf8");
  const releaseYml = readFileSync(
    path.join(REPO_ROOT, ".github/workflows/release-artifacts.yml"),
    "utf8",
  );
  const prImpactYml = readFileSync(path.join(REPO_ROOT, ".github/workflows/pr-impact.yml"), "utf8");
  const temporalYml = readFileSync(
    path.join(REPO_ROOT, ".github/workflows/scheduled-temporal-check.yml"),
    "utf8",
  );

  test("all workflows stay on official latest action versions and invoke check-ci-invariants.ts", () => {
    for (const content of [ciYml, releaseYml, prImpactYml, temporalYml]) {
      expect(content).toContain("actions/checkout@v7");
      expect(content).toContain("oven-sh/setup-bun@v2");
      expect(content).toContain('bun-version: "1.5.0"');
      expect(content).not.toContain("set -uo pipefail");
    }
    expect(ciYml).toContain('ACTIONLINT_VERSION: "1.7.12"');
    expect(ciYml).toContain("bun run tools/check-ci-invariants.ts");
    expect(releaseYml).toContain("actions/upload-artifact@v7");
    expect(prImpactYml).toContain("actions/github-script@v9");
    expect(temporalYml).toContain("actions/upload-artifact@v7");
  });

  test("release-artifacts.yml enforces main-only freshness, explicit tag ref PATCH + verification, and reproducible tar", () => {
    expect(releaseYml).toContain(`if: \${{ github.ref == 'refs/heads/main' }}`);
    expect(releaseYml).toContain(`gh api "repos/\${REPO}/git/ref/heads/main"`);
    expect(releaseYml).toContain(
      `gh api --method PATCH "repos/\${REPO}/git/refs/tags/\${RELEASE_TAG}"`,
    );
    expect(releaseYml).not.toContain('gh release edit "$RELEASE_TAG" \\\n              --target');
    expect(releaseYml).toContain("SOURCE_DATE_EPOCH");
    expect(releaseYml).toContain("--sort=name");
    expect(releaseYml).toContain(`--mtime="@\${COMMIT_EPOCH}"`);
    expect(releaseYml).toContain("--owner=0");
    expect(releaseYml).toContain("--group=0");
    expect(releaseYml).toContain("--numeric-owner");
    expect(releaseYml).toContain("gzip -n");
    expect(releaseYml).toContain("registry.official.json");
    expect(releaseYml).toContain("dist/registry.official.json");
  });

  test("pr-impact.yml and scheduled-temporal-check.yml capture exit codes explicitly and cover temporal lint", () => {
    expect(prImpactYml).not.toContain("git fetch origin main --no-tags --quiet || true");
    expect(prImpactYml).toContain(`BASE_REF: \${{ github.base_ref }}`);
    expect(prImpactYml).toContain("|| IMPACT_RC=$?");
    expect(prImpactYml).toContain("|| CHECK_RC=$?");

    expect(temporalYml).toContain(
      'bun run registry check --as-of "$EVAL_TIME" >"$CHECK_LOG" 2>&1 || CHECK_RC=$?',
    );
    expect(temporalYml).toContain(
      'bun run registry lint --as-of "$EVAL_TIME" >"$LINT_LOG" 2>&1 || LINT_RC=$?',
    );
    expect(temporalYml).toContain(
      'bun run registry coverage >"$COVERAGE_LOG" 2>&1 || COVERAGE_RC=$?',
    );
  });
});
