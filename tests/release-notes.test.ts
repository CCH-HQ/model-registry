import { describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  buildReleaseNotes,
  CCH_PLUS_LINKS,
  collectGitChangelog,
  computeModelVendorCount,
  formatCount,
  type GitChangedEntry,
  normalizeUtcTimestamp,
  parseGitNameStatus,
  type ReleaseNotesManifestInput,
  type ReleaseNotesRegistryInput,
  runReleaseNotesCli,
  summarizeCatalogChanges,
} from "../tools/release-notes.ts";

const REPO_ROOT = path.resolve(import.meta.dir, "..");
const FORBIDDEN_CHECKSUM_RE = /sha256|sha-256|checksum|SHA256SUMS|SOURCE_DATE_EPOCH/i;

function makeSampleRegistry(): ReleaseNotesRegistryInput {
  return {
    entities: {
      orgs: [
        { ref: "org:openai/openai", data: { name: "OpenAI", roles: ["lab", "provider"] } },
        { ref: "org:anthropic/anthropic", data: { name: "Anthropic", roles: ["lab", "provider"] } },
        { ref: "org:google/google", data: { name: "Google", roles: ["lab", "provider"] } },
        {
          ref: "org:openrouter/openrouter",
          data: { name: "OpenRouter", roles: ["aggregator", "provider"] },
        },
        {
          ref: "org:eval-org/eval-org",
          data: { name: "Eval Org", roles: ["benchmark_org"] },
        },
      ],
      families: [
        { ref: "family:openai/gpt", data: { publisher: "org:openai/openai" } },
        { ref: "family:anthropic/claude", data: { publisher: "org:anthropic/anthropic" } },
        { ref: "family:google/gemini", data: { publisher: "org:google/google" } },
      ],
      models: [
        {
          ref: "model:openai/gpt-6-luna",
          data: { family: "family:openai/gpt", publisher: "org:openai/openai" },
        },
        {
          ref: "model:openai/gpt-6-mini",
          data: { family: "family:openai/gpt", publisher: "org:openai/openai" },
        },
        {
          // Publisher omitted -> inherited from family:anthropic/claude
          ref: "model:anthropic/claude-opus-5",
          data: { family: "family:anthropic/claude" },
        },
        {
          // Neither direct publisher nor matching family -> namespace fallback
          ref: "model:mistral/mistral-next",
          data: {},
        },
      ],
    },
  };
}

function makeSampleManifest(
  overrides: Partial<ReleaseNotesManifestInput> = {},
): ReleaseNotesManifestInput {
  return {
    formatVersion: "1.0.0",
    commit: "2222222222222222222222222222222222222222",
    asOf: "2026-12-30T03:00:00Z",
    counts: {
      orgs: 290,
      families: 447,
      models: 1581,
      snapshots: 59,
      providers: 111,
      services: 133,
      bindings: 1912,
      tariffs: 1643,
      resources: 171,
      calendars: 2,
      benchmarks: 218,
      results: 4202,
      sources: 3399,
      events: 129,
      icons: 147,
      vocabs: 187,
      histories: 3191,
      coverages: 148,
      schemas: 19,
      total: 17970,
    },
    ...overrides,
  };
}

function entry(statusCode: string, filePath: string, oldPath?: string): GitChangedEntry {
  return {
    rawStatus: statusCode === "R" ? "R100" : statusCode,
    statusCode,
    path: filePath,
    oldPath,
  };
}

describe("release-notes pure helpers", () => {
  test("computeModelVendorCount resolves direct publisher, family inheritance, and namespace fallback without counting non-model orgs", () => {
    const registry = makeSampleRegistry();
    // Distinct vendors: openai (2 models -> 1), anthropic (inherited -> 1), mistral (fallback -> 1)
    // Excluded: openrouter (no models), eval-org (no models), google (family exists, no models)
    expect(computeModelVendorCount(registry)).toBe(3);
    expect(computeModelVendorCount(undefined)).toBe(0);
    expect(computeModelVendorCount({ entities: { models: [] } })).toBe(0);
  });

  test("normalizeUtcTimestamp preserves UTC Z and converts offset timestamps to canonical UTC", () => {
    expect(normalizeUtcTimestamp("2026-12-30T03:00:00Z")).toBe("2026-12-30T03:00:00Z");
    expect(normalizeUtcTimestamp("2026-12-30T11:00:00+08:00")).toBe("2026-12-30T03:00:00Z");
    expect(normalizeUtcTimestamp("2026-12-30T03:00:00.456Z")).toBe("2026-12-30T03:00:00Z");
    expect(normalizeUtcTimestamp("2026-12-30")).toBe("2026-12-30");
  });

  test("formatCount formats integers deterministically with thousands separators", () => {
    expect(formatCount(0)).toBe("0");
    expect(formatCount(125)).toBe("125");
    expect(formatCount(1581)).toBe("1,581");
    expect(formatCount(17970)).toBe("17,970");
  });

  test("parseGitNameStatus parses both NUL-delimited and newline-delimited git diff output including renames", () => {
    const nulOut = [
      "A",
      "models/openai/gpt-6-luna/model.jsonc",
      "M",
      "providers/openai/openai/services/api/prices/gpt-6-luna.jsonc",
      "R100",
      "models/openai/gpt-old/model.jsonc",
      "models/openai/gpt-new/model.jsonc",
      "",
    ].join("\0");

    const parsedNul = parseGitNameStatus(nulOut);
    expect(parsedNul).toEqual([
      { rawStatus: "A", statusCode: "A", path: "models/openai/gpt-6-luna/model.jsonc" },
      {
        rawStatus: "M",
        statusCode: "M",
        path: "providers/openai/openai/services/api/prices/gpt-6-luna.jsonc",
      },
      {
        rawStatus: "R100",
        statusCode: "R",
        oldPath: "models/openai/gpt-old/model.jsonc",
        path: "models/openai/gpt-new/model.jsonc",
      },
    ]);

    const lineOut = [
      "A\tbenchmarks/openai/simpleqa/benchmark.jsonc",
      "D\tresults/openai/simpleqa/old.jsonc",
      "R095\torg/old-lab/old-lab/org.jsonc\torg/new-lab/new-lab/org.jsonc",
    ].join("\n");

    const parsedLines = parseGitNameStatus(lineOut);
    expect(parsedLines).toHaveLength(3);
    expect(parsedLines[2]).toEqual({
      rawStatus: "R095",
      statusCode: "R",
      oldPath: "org/old-lab/old-lab/org.jsonc",
      path: "org/new-lab/new-lab/org.jsonc",
    });
  });

  test("summarizeCatalogChanges deduplicates paired .jsonc/.svg icon files and classifies every catalog kind", () => {
    const entries: GitChangedEntry[] = [
      entry("A", "org/openai/openai/icons/color.jsonc"),
      entry("A", "org/openai/openai/icons/color.svg"),
      entry("A", "models/openai/gpt-6-luna/events/2026-12-30-launch.jsonc"),
      entry("A", "providers/openai/openai-api/services/api/events/2027-01-01-sunset.jsonc"),
      entry("A", "resources/openai/code-interpreter/resource.jsonc"),
      entry("A", "models/openai/gpt-6-luna/snapshots/2026-12-30.jsonc"),
    ];

    const summary = summarizeCatalogChanges(entries);
    expect(summary.supporting.icons.added).toBe(1);
    expect(summary.events.added).toEqual([
      "openai/gpt-6-luna (2026-12-30-launch)",
      "openai/openai-api/api (2027-01-01-sunset)",
    ]);
    expect(summary.resources.added).toEqual(["openai/code-interpreter"]);
    expect(summary.snapshotsByLab.get("openai")).toEqual({ added: 1, updated: 0, removed: 0 });
  });
});

describe("buildReleaseNotes", () => {
  test("renders exact UTC timestamp, accurate vendor/model/benchmark counts, compact small diff, cch-plus.com links, and ZERO checksum/hash strings", () => {
    const body = buildReleaseNotes({
      manifest: makeSampleManifest(),
      registry: makeSampleRegistry(),
      prevCommit: "1111111111111111111111111111111111111111",
      commit: "2222222222222222222222222222222222222222",
      repo: "CCH-HQ/model-registry",
      diffEntries: [
        entry("A", "org/moonshot/moonshot/org.jsonc"),
        entry("M", "org/openai/openai/org.jsonc"),
        entry("A", "models/openai/gpt-6-luna/model.jsonc"),
        entry("A", "models/openai/gpt-6-mini/model.jsonc"),
        entry("A", "models/openai/gpt-6-nano/model.jsonc"),
        entry("M", "models/openai/gpt-5/model.jsonc"),
        entry("A", "models/anthropic/claude-opus-5/model.jsonc"),
        entry("A", "providers/moonshot/moonshot-api/provider.jsonc"),
        entry("A", "providers/moonshot/moonshot-api/services/api/service.jsonc"),
        entry("A", "providers/openai/openai/services/api/prices/gpt-6-luna.jsonc"),
        entry("A", "providers/openai/openai/services/api/prices/gpt-6-mini.jsonc"),
        entry("A", "providers/openai/openai/services/api/bindings/gpt-6-luna.jsonc"),
        entry("A", "benchmarks/openai/frontier-math/benchmark.jsonc"),
        entry("A", "results/openai/frontier-math/gpt-6-luna-openai.jsonc"),
        entry("A", "results/openai/frontier-math/gpt-6-mini-openai.jsonc"),
        entry("D", "results/openai/frontier-math/gpt-old-openai.jsonc"),
        entry("A", "models/openai/gpt-4-turbo/events/2026-12-30-deprecation.jsonc"),
        entry("A", "families/openai/gpt-6/family.jsonc"),
        entry("A", "sources/openai/gpt-6-launch.jsonc"),
      ],
      commitSubjects: [
        "feat(catalog): add GPT-6 family, Moonshot provider, and FrontierMath scores",
      ],
    });

    // Requirement 1: ZERO checksums / hashes / SOURCE_DATE_EPOCH boilerplate
    expect(FORBIDDEN_CHECKSUM_RE.test(body)).toBe(false);

    // Requirement 2: UTC timestamp + vendor/org/provider/model/benchmark + supplementary counts
    expect(body).toContain("`2026-12-30T03:00:00Z`");
    expect(body).toContain("| **Model Vendors / Labs** | 3 | 290 orgs · 111 providers |");
    expect(body).toContain("| **Models** | 1,581 | 447 families · 59 snapshots |");
    expect(body).toContain("| **Benchmarks** | 218 | 4,202 results |");
    expect(body).toContain(
      "| **Pricing Tariffs** | 1,643 | 1,912 bindings · 133 services · 171 resources |",
    );
    expect(body).toContain("| **Total Catalog Records** | 17,970 |");

    // Requirement 3: Compact diff grouping
    expect(body).toContain("https://github.com/CCH-HQ/model-registry/compare/11111111...22222222");
    expect(body).toContain("**Organizations / Labs** (+1, ~1): added `moonshot`; updated `openai`");
    expect(body).toContain(
      "- `openai`: +3 (`gpt-6-luna`, `gpt-6-mini`, `gpt-6-nano`), ~1 updated (`gpt-5`)",
    );
    expect(body).toContain("- `anthropic`: +1 (`claude-opus-5`)");
    expect(body).toContain("**API Providers** (+1): `moonshot/moonshot-api`");
    expect(body).toContain("**Tariffs** (+2 across 1 provider): `openai` (+2)");
    expect(body).toContain("**Bindings** (+1 across 1 provider): `openai` (+1)");
    expect(body).toContain("**Benchmarks** (+1): `openai/frontier-math`");
    expect(body).toContain(
      "**Benchmark Results**: +1 net (+2 added, -1 removed) across 1 lab & 1 benchmark",
    );
    expect(body).toContain(
      "**Lifecycle Events** (+1): `openai/gpt-4-turbo (2026-12-30-deprecation)`",
    );
    expect(body).toContain("**Other Catalog Metadata**: families (+1) · sources (+1)");
    expect(body).toContain(
      "- feat(catalog): add GPT-6 family, Moonshot provider, and FrontierMath scores",
    );

    // Requirement 4: All cch-plus.com download links
    expect(body).toContain(CCH_PLUS_LINKS.cchpPricing);
    expect(body).toContain(CCH_PLUS_LINKS.newApiPricing);
    expect(body).toContain(CCH_PLUS_LINKS.newApiTieredPricing);
    expect(body).toContain(CCH_PLUS_LINKS.modelsCatalog);
  });

  test("enforces compact grouping and +N more overflow caps on a huge 700+ file multi-lab batch", () => {
    const entries: GitChangedEntry[] = [];

    // 25 labs, each with 8 added models -> 200 models + 25 orgs
    for (let labIdx = 1; labIdx <= 25; labIdx += 1) {
      const lab = `lab-${String(labIdx).padStart(2, "0")}`;
      entries.push(entry("A", `org/${lab}/${lab}/org.jsonc`));
      for (let m = 1; m <= 8; m += 1) {
        entries.push(entry("A", `models/${lab}/model-${m}/model.jsonc`));
      }
    }

    // 18 providers, each with 10 tariffs and 10 bindings -> 378 files
    for (let pIdx = 1; pIdx <= 18; pIdx += 1) {
      const prov = `prov-${String(pIdx).padStart(2, "0")}`;
      entries.push(entry("A", `providers/${prov}/${prov}/provider.jsonc`));
      for (let t = 1; t <= 10; t += 1) {
        entries.push(entry("A", `providers/${prov}/${prov}/services/api/prices/offer-${t}.jsonc`));
        entries.push(entry("A", `providers/${prov}/${prov}/services/api/bindings/bind-${t}.jsonc`));
      }
    }

    // 20 benchmarks + 150 results across 15 labs
    for (let b = 1; b <= 20; b += 1) {
      entries.push(entry("A", `benchmarks/bench-${b}/bench-${b}/benchmark.jsonc`));
    }
    for (let rLab = 1; rLab <= 15; rLab += 1) {
      const lab = `lab-${String(rLab).padStart(2, "0")}`;
      for (let s = 1; s <= 10; s += 1) {
        entries.push(entry("A", `results/${lab}/bench-${s}/score-${s}.jsonc`));
      }
    }

    const commits = Array.from({ length: 14 }, (_, idx) => `feat(batch): update wave ${idx + 1}`);

    const body = buildReleaseNotes({
      manifest: makeSampleManifest(),
      registry: makeSampleRegistry(),
      prevCommit: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      commit: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      repo: "CCH-HQ/model-registry",
      diffEntries: entries,
      commitSubjects: commits,
    });

    expect(FORBIDDEN_CHECKSUM_RE.test(body)).toBe(false);
    expect(body).not.toContain("more))");

    // Verify compact truncation across sections
    expect(body).toContain("(+13 more)"); // 25 orgs -> 12 shown + 13 more
    expect(body).toContain("+3 more)"); // 8 models per lab -> 5 shown + 3 more
    expect(body).toContain("*+10 more labs (+80)*"); // 25 labs -> 15 shown + 10 more
    expect(body).toContain("(+6 more providers)"); // 18 providers -> 12 shown + 6 more
    expect(body).toContain("(+8 more)"); // 20 benchmarks -> 12 shown + 8 more
    expect(body).toContain("(+7 more labs)"); // 15 result labs -> 8 shown + 7 more
    expect(body).toContain("*+6 more commits*"); // 14 commits -> 8 shown + 6 more

    // Count rendered lab lines under Models: must be strictly <= 15 visible + 1 overflow = 16
    const modelLabLines = body.split("\n").filter((line) => /^ {2}- `lab-\d{2}`:/.test(line));
    expect(modelLabLines).toHaveLength(15);

    // Entire release notes must stay super crisp and far below GitHub's 125 KB body limit
    expect(body.length).toBeLessThan(6000);
    expect(body.split("\n").length).toBeLessThan(70);
  });

  test("handles fallback gracefully when prevCommit === commit or when no prior commit exists", () => {
    const sameCommitBody = buildReleaseNotes({
      manifest: makeSampleManifest(),
      registry: makeSampleRegistry(),
      prevCommit: "2222222222222222222222222222222222222222",
      commit: "2222222222222222222222222222222222222222",
      repo: "CCH-HQ/model-registry",
      commitSubjects: ["chore(release): refresh snapshot"],
    });

    expect(FORBIDDEN_CHECKSUM_RE.test(sameCommitBody)).toBe(false);
    expect(sameCommitBody).toContain("Re-published snapshot from the same commit");
    expect(sameCommitBody).toContain("chore(release): refresh snapshot");
    expect(sameCommitBody).toContain(CCH_PLUS_LINKS.cchpPricing);
    expect(sameCommitBody).toContain(CCH_PLUS_LINKS.newApiPricing);
    expect(sameCommitBody).toContain(CCH_PLUS_LINKS.modelsCatalog);

    const noPrevBody = buildReleaseNotes({
      manifest: makeSampleManifest(),
      registry: makeSampleRegistry(),
      commit: "2222222222222222222222222222222222222222",
      repo: "CCH-HQ/model-registry",
    });

    expect(FORBIDDEN_CHECKSUM_RE.test(noPrevBody)).toBe(false);
    expect(noPrevBody).toContain("Initial snapshot release (no prior release commit available");
    expect(noPrevBody).toContain(CCH_PLUS_LINKS.cchpPricing);
    expect(noPrevBody).toContain(CCH_PLUS_LINKS.modelsCatalog);
  });

  test("handles non-catalog tooling/workflow-only updates cleanly", () => {
    const body = buildReleaseNotes({
      manifest: makeSampleManifest(),
      registry: makeSampleRegistry(),
      prevCommit: "1111111111111111111111111111111111111111",
      commit: "2222222222222222222222222222222222222222",
      diffEntries: [
        entry("A", "tools/release-notes.ts"),
        entry("A", "tests/release-notes.test.ts"),
        entry("M", ".github/workflows/release-artifacts.yml"),
      ],
      commitSubjects: ["chore(release): refine rolling snapshot release notes"],
    });

    expect(FORBIDDEN_CHECKSUM_RE.test(body)).toBe(false);
    expect(body).toContain("No catalog entity changes in this release.");
    expect(body).toContain("tools/release-notes.ts");
    expect(body).toContain(".github/workflows/release-artifacts.yml");
  });
});

describe("collectGitChangelog & CLI integration on a real temporary Git repository", () => {
  function runGit(cwd: string, args: string[]): string {
    return execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: "Test Bot",
        GIT_AUTHOR_EMAIL: "test@example.com",
        GIT_COMMITTER_NAME: "Test Bot",
        GIT_COMMITTER_EMAIL: "test@example.com",
      },
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  }

  test("generates release notes from real git commits, handles same-commit and missing-prev fallbacks, and writes --out file", () => {
    const tmpDir = mkdtempSync(path.join(tmpdir(), "mr-release-notes-test-"));
    try {
      runGit(tmpDir, ["init", "-b", "main"]);
      mkdirSync(path.join(tmpDir, "models/openai/gpt-5"), { recursive: true });
      writeFileSync(path.join(tmpDir, "models/openai/gpt-5/model.jsonc"), "{}\n");
      runGit(tmpDir, ["add", "."]);
      runGit(tmpDir, ["commit", "-m", "feat(catalog): seed openai gpt-5"]);
      const c1 = runGit(tmpDir, ["rev-parse", "HEAD"]);

      mkdirSync(path.join(tmpDir, "models/openai/gpt-6-luna"), { recursive: true });
      mkdirSync(path.join(tmpDir, "benchmarks/openai/frontier-math"), { recursive: true });
      mkdirSync(path.join(tmpDir, "results/openai/frontier-math"), { recursive: true });
      writeFileSync(path.join(tmpDir, "models/openai/gpt-6-luna/model.jsonc"), "{}\n");
      writeFileSync(path.join(tmpDir, "benchmarks/openai/frontier-math/benchmark.jsonc"), "{}\n");
      writeFileSync(path.join(tmpDir, "results/openai/frontier-math/gpt-6-luna.jsonc"), "{}\n");
      runGit(tmpDir, ["add", "."]);
      runGit(tmpDir, ["commit", "-m", "feat(catalog): add gpt-6-luna and frontier-math result"]);
      const c2 = runGit(tmpDir, ["rev-parse", "HEAD"]);

      const distDir = path.join(tmpDir, "dist");
      mkdirSync(distDir, { recursive: true });
      writeFileSync(
        path.join(distDir, "manifest.json"),
        JSON.stringify(makeSampleManifest({ commit: c2 }), null, 2),
      );
      writeFileSync(
        path.join(distDir, "registry.json"),
        JSON.stringify(makeSampleRegistry(), null, 2),
      );

      // 1. Normal incremental diff written to --out file
      const outPath = path.join(tmpDir, "out/notes.md");
      const resRange = runReleaseNotesCli(
        [
          "--root",
          tmpDir,
          "--manifest",
          path.join(distDir, "manifest.json"),
          "--registry",
          path.join(distDir, "registry.json"),
          "--prev-commit",
          c1,
          "--commit",
          c2,
          "--repo",
          "CCH-HQ/model-registry",
          "--out",
          outPath,
        ],
        tmpDir,
      );
      expect(resRange.exitCode).toBe(0);
      expect(resRange.stderr).toBe("");
      const written = readFileSync(outPath, "utf8");
      expect(FORBIDDEN_CHECKSUM_RE.test(written)).toBe(false);
      expect(written).toContain("`2026-12-30T03:00:00Z`");
      expect(written).toContain("- `openai`: +1 (`gpt-6-luna`)");
      expect(written).toContain("**Benchmarks** (+1): `openai/frontier-math`");
      expect(written).toContain("**Benchmark Results**: +1 added across 1 lab & 1 benchmark");
      expect(written).toContain("feat(catalog): add gpt-6-luna and frontier-math result");
      expect(written).toContain(CCH_PLUS_LINKS.cchpPricing);
      expect(written).toContain(CCH_PLUS_LINKS.newApiPricing);
      expect(written).toContain(CCH_PLUS_LINKS.newApiTieredPricing);
      expect(written).toContain(CCH_PLUS_LINKS.modelsCatalog);

      // 2. Same commit fallback via CLI
      const resSame = runReleaseNotesCli(
        [
          "--root",
          tmpDir,
          "--manifest",
          path.join(distDir, "manifest.json"),
          "--registry",
          path.join(distDir, "registry.json"),
          "--prev-commit",
          c2,
          "--commit",
          c2,
        ],
        tmpDir,
      );
      expect(resSame.exitCode).toBe(0);
      expect(FORBIDDEN_CHECKSUM_RE.test(resSame.stdout)).toBe(false);
      expect(resSame.stdout).toContain("Re-published snapshot from the same commit");

      // 3. Missing previous commit (no prior tag) via CLI
      const resNoPrev = runReleaseNotesCli(
        [
          "--root",
          tmpDir,
          "--manifest",
          path.join(distDir, "manifest.json"),
          "--registry",
          path.join(distDir, "registry.json"),
          "--commit",
          c2,
        ],
        tmpDir,
      );
      expect(resNoPrev.exitCode).toBe(0);
      expect(FORBIDDEN_CHECKSUM_RE.test(resNoPrev.stdout)).toBe(false);
      expect(resNoPrev.stdout).toContain("Initial snapshot release");

      // 4. Invalid / nonexistent prevCommit gracefully falls back to no_previous
      const missingPrev = collectGitChangelog(tmpDir, {
        prevCommit: "deadbeefdeadbeefdeadbeefdeadbeefdeadbeef",
        commit: c2,
      });
      expect(missingPrev.mode).toBe("no_previous");

      // 5. CLI --help and invalid --max-lines
      const helpRes = runReleaseNotesCli(["--help"], tmpDir);
      expect(helpRes.exitCode).toBe(0);
      expect(helpRes.stdout).toContain("Usage: bun tools/release-notes.ts");

      const badRes = runReleaseNotesCli(["--max-lines", "0"], tmpDir);
      expect(badRes.exitCode).toBe(1);
      expect(badRes.stderr).toContain("Invalid --max-lines");
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
  test("renders official-only snapshot summary cleanly when officialRegistry or manifest.officialCounts is provided, with ZERO checksums", () => {
    const manifest = makeSampleManifest({
      officialCounts: {
        models: 987,
        providers: 113,
        services: 135,
        tariffs: 1362,
        bindings: 1653,
        total: 13348,
      },
    });
    const notesWithOfficial = buildReleaseNotes({
      manifest,
      registry: makeSampleRegistry(),
      officialRegistry: {
        scope: "official_only",
        counts: {
          models: 987,
          providers: 113,
          services: 135,
          tariffs: 1362,
          bindings: 1653,
          total: 13348,
        },
        computed: {
          externalRoutingAliases: {
            "model:anthropic/claude-opus-5-6": ["anthropic/claude-opus-5.6"],
            "model:openai/gpt-6.3-astra": ["openai/gpt-6.3-astra"],
          },
        },
      },
      diffMode: "same_commit",
    });

    expect(FORBIDDEN_CHECKSUM_RE.test(notesWithOfficial)).toBe(false);
    expect(notesWithOfficial).toContain(
      "| **Official-Only Snapshot (`registry.official.json`)** | 987 | 113 providers · 135 services · 1,362 tariffs · 13,348 records · 2 models w/ routing aliases (excludes resellers & undeployed open-weights) |",
    );

    // Without officialRegistry, falls back cleanly to manifest.officialCounts
    const notesFromManifestOnly = buildReleaseNotes({
      manifest,
      registry: makeSampleRegistry(),
      diffMode: "same_commit",
    });
    expect(FORBIDDEN_CHECKSUM_RE.test(notesFromManifestOnly)).toBe(false);
    expect(notesFromManifestOnly).toContain(
      "| **Official-Only Snapshot (`registry.official.json`)** | 987 | 113 providers · 135 services · 1,362 tariffs · 13,348 records (excludes resellers & undeployed open-weights) |",
    );
  });

  test("CLI supports --official-registry flag cleanly without leaking hashes", () => {
    const tmpDir = mkdtempSync(path.join(tmpdir(), "mr-release-notes-official-cli-"));
    try {
      const distDir = path.join(tmpDir, "dist");
      mkdirSync(distDir, { recursive: true });
      writeFileSync(path.join(distDir, "manifest.json"), JSON.stringify(makeSampleManifest()));
      writeFileSync(path.join(distDir, "registry.json"), JSON.stringify(makeSampleRegistry()));
      writeFileSync(
        path.join(distDir, "registry.official.json"),
        JSON.stringify({
          scope: "official_only",
          counts: { models: 987, providers: 113, services: 135, tariffs: 1362, total: 13348 },
          computed: {
            externalRoutingAliases: {
              "model:openai/gpt-6.3-astra": ["openai/gpt-6.3-astra"],
            },
          },
        }),
      );

      const res = runReleaseNotesCli(
        [
          "--root",
          tmpDir,
          "--manifest",
          path.join(distDir, "manifest.json"),
          "--registry",
          path.join(distDir, "registry.json"),
          "--official-registry",
          path.join(distDir, "registry.official.json"),
        ],
        tmpDir,
      );
      expect(res.exitCode).toBe(0);
      expect(res.stderr).toBe("");
      expect(FORBIDDEN_CHECKSUM_RE.test(res.stdout)).toBe(false);
      expect(res.stdout).toContain("Official-Only Snapshot (`registry.official.json`)");
      expect(res.stdout).toContain("1 models w/ routing aliases");
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("release-artifacts.yml release-notes integration invariants", () => {
  const workflowText = readFileSync(
    path.join(REPO_ROOT, ".github/workflows/release-artifacts.yml"),
    "utf8",
  );

  test("resolves previous latest-json tag commit BEFORE mutating tag ref and invokes tools/release-notes.ts", () => {
    const resolveIdx = workflowText.indexOf(`gh api "repos/\${REPO}/git/ref/tags/\${RELEASE_TAG}"`);
    const patchIdx = workflowText.indexOf(
      `gh api --method PATCH "repos/\${REPO}/git/refs/tags/\${RELEASE_TAG}"`,
    );
    const notesIdx = workflowText.indexOf("bun tools/release-notes.ts");

    expect(resolveIdx).toBeGreaterThan(-1);
    expect(notesIdx).toBeGreaterThan(resolveIdx);
    expect(patchIdx).toBeGreaterThan(notesIdx);

    // Falls back to ${COMMIT_SHA}~1 when prior tag is absent or matches current commit
    expect(workflowText).toContain(`"\${COMMIT_SHA}~1^{commit}"`);
    expect(workflowText).toContain("--prev-commit");
    expect(workflowText).toContain("--commit");
    expect(workflowText).toContain("--official-registry dist/registry.official.json");

    // Keeps all 5 JSON release assets uploaded (including dist/registry.official.json in upload + create + tar)
    expect(workflowText).toContain("dist/registry.json");
    expect(workflowText).toContain("dist/registry.official.json");
    expect(workflowText).toContain("dist/manifest.json");
    expect(workflowText).toContain("dist/registry-bundle.tar.gz");
    expect(workflowText).toContain("dist/SHA256SUMS.txt");
    expect(workflowText).toContain(
      "-C dist registry.json registry.official.json manifest.json SHA256SUMS.txt by-kind schemas",
    );
    const uploadIdx = workflowText.indexOf('gh release upload "$RELEASE_TAG"');
    const createIdx = workflowText.indexOf('gh release create "$RELEASE_TAG"');
    expect(uploadIdx).toBeGreaterThan(-1);
    expect(createIdx).toBeGreaterThan(uploadIdx);
    expect(workflowText.slice(uploadIdx, createIdx)).toContain("dist/registry.official.json");
    expect(workflowText.slice(createIdx)).toContain("dist/registry.official.json");

    // Does NOT inject TARBALL_SHA or inline checksum blocks into release notes
    expect(workflowText).not.toContain("TARBALL_SHA");
    expect(workflowText).not.toContain("SHA-256 Checksums");
  });
});
