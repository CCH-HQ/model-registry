#!/usr/bin/env bun
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  classifyRegistryFile,
  computeCoverageReport,
  computeFactFingerprint,
  computeIconCoverage,
  computeImpactClosure,
  evaluateLifecycle,
  findServiceRecord,
  findVendorsMissingWatchSources,
  formatCoverageFraction,
  formatCoverageReport,
  lintMarkdownLinks,
  loadRegistry,
  normalizeInherits,
  type RegistryCatalog,
  type RuleDiagnostic,
  replayHistory,
  resolveFamilyPointers,
  resolveInheritance,
  validateCatalog,
  validateDataLint,
} from "../rules/index.ts";
import { ENTITY_SCHEMAS, parseEntityJsonc, parseJsonc, type SchemaName } from "../schemas/index.ts";

export interface CliResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

interface ParsedArgs {
  positionals: string[];
  flags: Record<string, string | boolean>;
}

function parseArgs(argv: readonly string[]): ParsedArgs {
  const positionals: string[] = [];
  const flags: Record<string, string | boolean> = {};
  const valueFlags = new Set([
    "root",
    "base",
    "as-of",
    "known-at",
    "principal",
    "operation",
    "write-mode",
  ]);

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg.startsWith("--")) {
      const eqIdx = arg.indexOf("=");
      if (eqIdx > 2) {
        const key = arg.slice(2, eqIdx);
        const val = arg.slice(eqIdx + 1);
        flags[key] = val;
      } else {
        const key = arg.slice(2);
        const next = argv[i + 1];
        if (valueFlags.has(key) && next !== undefined && !next.startsWith("--")) {
          flags[key] = next;
          i += 1;
        } else {
          flags[key] = true;
        }
      }
    } else {
      positionals.push(arg);
    }
  }
  return { positionals, flags };
}

function getStringFlag(flags: Record<string, string | boolean>, name: string): string | undefined {
  const val = flags[name];
  return typeof val === "string" ? val : undefined;
}

function getBoolFlag(flags: Record<string, string | boolean>, name: string): boolean {
  return flags[name] === true || flags[name] === "true";
}

export type GitChangeStatus = "A" | "M" | "D" | "R" | "C" | "T" | "U";

export interface GitChangeEntry {
  status: GitChangeStatus;
  /** Repo-relative POSIX path in current tree (or deleted path for status `D`). */
  path: string;
  /** Previous repo-relative POSIX path for renames (`R`) or copies (`C`). */
  previousPath?: string;
  /** True when the file existed in the compared base commit (false for newly added / untracked files). */
  existedInBase: boolean;
}

export interface GitDiffSummary {
  /** Resolved Git commit/tree ref compared against the working tree (when available). */
  compareBase?: string;
  /** Repo-root prefix when `rootDir` is a subdirectory of a Git repository. */
  repoPrefix: string;
  /** Structured change entries from `git diff --name-status` + untracked files. */
  entries: GitChangeEntry[];
  /** Deduplicated sorted list of all changed/added/deleted/renamed current paths. */
  changedFiles: string[];
  /** Deduplicated sorted list of deleted paths and rename source paths no longer at their old path. */
  removedFiles: string[];
}

function formatExecError(err: unknown): string {
  if (err && typeof err === "object") {
    const stderr = (err as { stderr?: unknown }).stderr;
    if (typeof stderr === "string" && stderr.trim().length > 0) {
      return stderr.trim();
    }
    if (Buffer.isBuffer(stderr) && stderr.toString("utf8").trim().length > 0) {
      return stderr.toString("utf8").trim();
    }
  }
  return err instanceof Error ? err.message : String(err);
}

function execGitStrict(rootDir: string, args: string[]): string {
  return execFileSync("git", args, {
    cwd: rootDir,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function execGitOptional(rootDir: string, args: string[]): string | undefined {
  try {
    return execGitStrict(rootDir, args);
  } catch {
    return undefined;
  }
}

function normalizeGitPath(p: string): string {
  return p.replace(/\\/g, "/").replace(/^\.\//, "");
}

function parseNameStatusZ(raw: string): GitChangeEntry[] {
  const entries: GitChangeEntry[] = [];
  if (!raw) {
    return entries;
  }
  const tokens = raw.split("\0");
  let i = 0;
  while (i < tokens.length) {
    const statusToken = tokens[i++];
    if (!statusToken) {
      break;
    }
    const code = statusToken[0] as GitChangeStatus;
    if (code === "R" || code === "C") {
      const oldPath = tokens[i++];
      const newPath = tokens[i++];
      if (oldPath !== undefined && newPath !== undefined) {
        entries.push({
          status: code,
          path: normalizeGitPath(newPath),
          previousPath: normalizeGitPath(oldPath),
          existedInBase: code === "R",
        });
      }
    } else {
      const filePath = tokens[i++];
      if (filePath !== undefined) {
        entries.push({
          status: code,
          path: normalizeGitPath(filePath),
          existedInBase: code !== "A",
        });
      }
    }
  }
  return entries;
}

/**
 * Inspect Git status/diff with `-z --name-status -M` so deleted, renamed, modified, and added
 * files are tracked accurately. When `baseRef` is explicitly provided, invalid/missing refs
 * or Git execution failures ALWAYS throw an actionable error instead of returning an empty diff.
 */
export function getGitDiff(rootDir: string, baseRef?: string): GitDiffSummary {
  let compareBase: string | undefined;
  let repoPrefix = "";

  if (baseRef !== undefined) {
    const trimmedBase = baseRef.trim();
    if (!trimmedBase) {
      throw new Error("Flag '--base' requires a non-empty Git ref (commit, branch, or tag).");
    }
    try {
      execGitStrict(rootDir, ["rev-parse", "--verify", "--quiet", `${trimmedBase}^{object}`]);
    } catch (err) {
      throw new Error(
        `Failed to resolve Git base ref '${trimmedBase}': ${formatExecError(err)}. Fetch the ref (e.g. 'git fetch origin main') or pass a valid commit/branch ref to '--base'.`,
      );
    }

    const prefixOut = execGitOptional(rootDir, ["rev-parse", "--show-prefix"]);
    repoPrefix = prefixOut ? prefixOut.trim() : "";

    const mergeBaseOut = execGitOptional(rootDir, ["merge-base", trimmedBase, "HEAD"]);
    compareBase =
      mergeBaseOut && mergeBaseOut.trim().length > 0 ? mergeBaseOut.trim() : trimmedBase;
  } else {
    const insideWt = execGitOptional(rootDir, ["rev-parse", "--is-inside-work-tree"]);
    if (!insideWt || insideWt.trim() !== "true") {
      return { repoPrefix: "", entries: [], changedFiles: [], removedFiles: [] };
    }
    const prefixOut = execGitOptional(rootDir, ["rev-parse", "--show-prefix"]);
    repoPrefix = prefixOut ? prefixOut.trim() : "";
    const headVerify = execGitOptional(rootDir, ["rev-parse", "--verify", "--quiet", "HEAD"]);
    if (headVerify && headVerify.trim().length > 0) {
      compareBase = "HEAD";
    }
  }

  const entries: GitChangeEntry[] = [];
  const seenPaths = new Set<string>();

  if (compareBase) {
    let diffRaw: string;
    try {
      diffRaw = execGitStrict(rootDir, [
        "diff",
        "-z",
        "--name-status",
        "-M",
        "--relative",
        compareBase,
      ]);
    } catch (err) {
      if (baseRef !== undefined) {
        throw new Error(
          `Failed to compute Git diff against base ref '${baseRef}': ${formatExecError(err)}`,
        );
      }
      diffRaw = "";
    }
    for (const entry of parseNameStatusZ(diffRaw)) {
      entries.push(entry);
      seenPaths.add(entry.path);
    }
  } else {
    // Unborn repository with no HEAD commit yet: combine staged + unstaged diffs.
    for (const diffArgs of [
      ["diff", "-z", "--name-status", "-M", "--relative", "--cached"],
      ["diff", "-z", "--name-status", "-M", "--relative"],
    ]) {
      const raw = execGitOptional(rootDir, diffArgs);
      if (raw) {
        for (const entry of parseNameStatusZ(raw)) {
          if (!seenPaths.has(entry.path)) {
            entries.push(entry);
            seenPaths.add(entry.path);
          }
        }
      }
    }
  }

  // Always include untracked files as newly added (`status: "A"`, `existedInBase: false`).
  let untrackedRaw: string | undefined;
  try {
    untrackedRaw = execGitStrict(rootDir, ["ls-files", "-z", "--others", "--exclude-standard"]);
  } catch (err) {
    if (baseRef !== undefined) {
      throw new Error(`Failed to list untracked Git files: ${formatExecError(err)}`);
    }
  }
  if (untrackedRaw) {
    for (const token of untrackedRaw.split("\0")) {
      if (!token) continue;
      const norm = normalizeGitPath(token);
      if (!seenPaths.has(norm)) {
        seenPaths.add(norm);
        entries.push({
          status: "A",
          path: norm,
          existedInBase: false,
        });
      }
    }
  }

  const changedSet = new Set<string>();
  const removedSet = new Set<string>();
  for (const entry of entries) {
    changedSet.add(entry.path);
    if (entry.status === "D") {
      removedSet.add(entry.path);
    } else if (entry.status === "R" && entry.previousPath) {
      removedSet.add(entry.previousPath);
    }
  }

  return {
    compareBase,
    repoPrefix,
    entries,
    changedFiles: [...changedSet].sort(),
    removedFiles: [...removedSet].sort(),
  };
}

interface BaseRemovedMetadata {
  removedIds: string[];
  deletedModelFamilies: string[];
  deletedEventSubjects: string[];
}

/**
 * Materialize the `compareBase` Git tree into a short-lived temporary directory and compute its
 * reverse-dependency graph so incremental `impact` and `check --changed` compute the true union
 * of base and current reverse-dependency graphs even when dependents were retargeted away from a
 * deleted or renamed entity.
 */
export function loadBaseReverseDeps(
  rootDir: string,
  compareBase: string | undefined,
  repoPrefix: string,
): ReadonlyMap<string, ReadonlySet<string>> | undefined {
  if (!compareBase) return undefined;
  const tmpDir = mkdtempSync(path.join(os.tmpdir(), "mr-base-graph-"));
  try {
    const cleanPrefix = repoPrefix.replace(/\/+$/, "");
    const archiveArgs = ["archive", "--format=tar", compareBase];
    if (cleanPrefix) {
      archiveArgs.push(cleanPrefix);
    }
    const tarBuf = execFileSync("git", archiveArgs, {
      cwd: rootDir,
      maxBuffer: 256 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    });
    execFileSync("tar", ["-xf", "-", "-C", tmpDir], {
      input: tarBuf,
      stdio: ["pipe", "ignore", "pipe"],
    });
    const baseRoot = cleanPrefix ? path.join(tmpDir, cleanPrefix) : tmpDir;
    if (!existsSync(baseRoot)) return undefined;
    const baseCatalog = loadRegistry(baseRoot);
    return baseCatalog.reverseDeps;
  } catch {
    return undefined;
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
}

/**
 * Inspect deleted or renamed-from registry files at `compareBase` to recover inline child entity IDs
 * (`#snapshots/*`, `#bindings/*`, `#offers/*`) and parent/subject metadata for impact reporting.
 */
function inspectBaseRemovedFiles(
  rootDir: string,
  compareBase: string | undefined,
  repoPrefix: string,
  removedFiles: readonly string[],
): BaseRemovedMetadata {
  const removedIds = new Set<string>();
  const deletedModelFamilies = new Set<string>();
  const deletedEventSubjects = new Set<string>();

  for (const oldPath of removedFiles) {
    const classified = classifyRegistryFile(oldPath);
    if (classified) {
      removedIds.add(classified.id);
    }
    if (!compareBase) {
      continue;
    }
    const raw = execGitOptional(rootDir, ["show", `${compareBase}:${repoPrefix}${oldPath}`]);
    if (!raw) {
      continue;
    }
    let parsedValue: unknown;
    try {
      parsedValue = parseJsonc(raw, { file: oldPath, allowFiniteFloats: true });
    } catch {
      continue;
    }
    if (!parsedValue || typeof parsedValue !== "object" || Array.isArray(parsedValue)) {
      continue;
    }
    const obj = parsedValue as Record<string, unknown>;
    if (classified?.kind === "model") {
      if (typeof obj.family === "string") {
        deletedModelFamilies.add(obj.family);
      }
      if (obj.snapshots && typeof obj.snapshots === "object" && !Array.isArray(obj.snapshots)) {
        for (const sKey of Object.keys(obj.snapshots as Record<string, unknown>)) {
          removedIds.add(`${classified.id}#snapshots/${sKey}`);
        }
      }
    } else if (classified?.kind === "service") {
      if (obj.bindings && typeof obj.bindings === "object" && !Array.isArray(obj.bindings)) {
        for (const bKey of Object.keys(obj.bindings as Record<string, unknown>)) {
          removedIds.add(`${classified.id}#bindings/${bKey}`);
        }
      }
      if (obj.offers && typeof obj.offers === "object" && !Array.isArray(obj.offers)) {
        for (const oKey of Object.keys(obj.offers as Record<string, unknown>)) {
          removedIds.add(`${classified.id}#offers/${oKey}`);
        }
      }
    } else if (classified?.kind === "event") {
      if (typeof obj.subject === "string") {
        deletedEventSubjects.add(obj.subject);
      }
    }
  }

  return {
    removedIds: [...removedIds].sort(),
    deletedModelFamilies: [...deletedModelFamilies].sort(),
    deletedEventSubjects: [...deletedEventSubjects].sort(),
  };
}

export interface FindMatch {
  id: string;
  kind: string;
  name: string;
  file: string;
  score: number;
  matchedOn: string[];
}

/** Fuzzy & exact deduplicated search across names, IDs, aliases, callIds, providers, and families. */
export function findInCatalog(catalog: RegistryCatalog, query: string): FindMatch[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    return [];
  }
  const tokens = q.split(/\s+/).filter(Boolean);
  const results = new Map<string, FindMatch>();

  const scoreCandidate = (_label: string, value: string): number => {
    const v = value.toLowerCase();
    if (v === q) return 100;
    if (v.startsWith(q)) return 80;
    if (v.includes(q)) return 60;
    if (tokens.length > 1 && tokens.every((t) => v.includes(t))) return 45;
    // Subsequence fuzzy score for short identifiers (e.g. `dsv4` -> `deepseek-v4`)
    let ti = 0;
    for (let i = 0; i < v.length && ti < q.length; i++) {
      if (v[i] === q[ti]) ti += 1;
    }
    if (ti === q.length && q.length >= 3) return 25;
    return 0;
  };

  const consider = (
    id: string,
    kind: string,
    name: string,
    file: string,
    fields: Array<{ label: string; value: string }>,
  ): void => {
    let bestScore = 0;
    const matchedOn: string[] = [];
    for (const f of fields) {
      const s = scoreCandidate(f.label, f.value);
      if (s > 0) {
        if (s > bestScore) bestScore = s;
        matchedOn.push(`${f.label}=${f.value}`);
      }
    }
    if (bestScore === 0) return;

    const existing = results.get(id);
    if (!existing) {
      results.set(id, { id, kind, name, file, score: bestScore, matchedOn });
    } else {
      existing.score = Math.max(existing.score, bestScore);
      for (const m of matchedOn) {
        if (!existing.matchedOn.includes(m)) {
          existing.matchedOn.push(m);
        }
      }
    }
  };

  for (const rec of catalog.orgs.values()) {
    const fields: Array<{ label: string; value: string }> = [
      { label: "id", value: rec.id },
      { label: "name", value: rec.data.name },
    ];
    for (const [loc, val] of Object.entries(rec.data.localizedNames ?? {})) {
      fields.push({ label: `localizedNames.${loc}`, value: val });
    }
    for (const alias of rec.data.aliases ?? []) {
      fields.push({ label: "alias", value: alias });
    }
    consider(rec.id, "org", rec.data.name, rec.file, fields);
  }

  for (const rec of catalog.families.values()) {
    consider(rec.id, "family", rec.data.name, rec.file, [
      { label: "id", value: rec.id },
      { label: "name", value: rec.data.name },
      { label: "publisher", value: rec.data.publisher },
      ...(rec.data.tags ?? []).map((t) => ({ label: "tag", value: t })),
    ]);
  }

  for (const rec of catalog.models.values()) {
    consider(rec.id, "model", rec.data.name, rec.file, [
      { label: "id", value: rec.id },
      { label: "name", value: rec.data.name },
      { label: "family", value: rec.data.family },
      ...(rec.data.publisher ? [{ label: "publisher", value: rec.data.publisher }] : []),
      ...(rec.data.tags ?? []).map((t) => ({ label: "tag", value: t })),
    ]);
  }

  for (const rec of catalog.snapshots.values()) {
    consider(rec.id, "snapshot", rec.data.officialName ?? rec.data.key, rec.file, [
      { label: "id", value: rec.id },
      { label: "key", value: rec.data.key },
      ...(rec.data.officialName ? [{ label: "officialName", value: rec.data.officialName }] : []),
    ]);
  }

  for (const rec of catalog.providers.values()) {
    consider(rec.id, "provider", rec.data.name, rec.file, [
      { label: "id", value: rec.id },
      { label: "name", value: rec.data.name },
      { label: "operator", value: rec.data.operator },
    ]);
  }

  for (const rec of catalog.services.values()) {
    consider(rec.id, "service", rec.data.name, rec.file, [
      { label: "id", value: rec.id },
      { label: "name", value: rec.data.name },
      ...(rec.data.provider ? [{ label: "provider", value: rec.data.provider }] : []),
      { label: "operator", value: rec.data.operator },
    ]);
  }

  for (const rec of catalog.bindings.values()) {
    consider(rec.id, "binding", rec.data.callId, rec.file, [
      { label: "id", value: rec.id },
      { label: "callId", value: rec.data.callId },
      ...(rec.data.target ? [{ label: "target", value: rec.data.target }] : []),
    ]);
  }

  for (const rec of catalog.tariffs.values()) {
    consider(rec.id, "tariff", rec.data.offer, rec.file, [
      { label: "id", value: rec.id },
      { label: "offer", value: rec.data.offer },
      ...(rec.data.callIds ?? []).map((c) => ({ label: "callId", value: c })),
      ...(rec.data.target ? [{ label: "target", value: rec.data.target }] : []),
    ]);
  }

  for (const rec of catalog.benchmarks.values()) {
    consider(rec.id, "benchmark", rec.data.name, rec.file, [
      { label: "id", value: rec.id },
      { label: "name", value: rec.data.name },
      { label: "task", value: rec.data.task },
    ]);
  }

  for (const rec of catalog.resources.values()) {
    consider(rec.id, "resource", rec.data.name, rec.file, [
      { label: "id", value: rec.id },
      { label: "name", value: rec.data.name },
      { label: "category", value: rec.data.category },
    ]);
  }

  return [...results.values()].sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}

function resolveScaffoldTarget(
  kind: string,
  pathOrId: string,
): { relPath: string; canonicalId: string; localKey: string } {
  // If user passed an explicit `.jsonc` relative path, derive canonical identity via `classifyRegistryFile()`
  if (pathOrId.endsWith(".jsonc")) {
    const clean = pathOrId.replace(/\\/g, "/").replace(/^\.\//, "");
    const classified = classifyRegistryFile(clean);
    if (!classified) {
      throw new Error(
        `Path '${clean}' does not match any canonical registry file layout for kind '${kind}'.`,
      );
    }
    if (classified.kind !== kind) {
      throw new Error(
        `Path '${clean}' classifies as kind '${classified.kind}', which does not match requested kind '${kind}'.`,
      );
    }
    const localKey =
      classified.localKey ??
      classified.id.slice(Math.max(classified.id.lastIndexOf("/"), classified.id.indexOf(":")) + 1);
    return { relPath: clean, canonicalId: classified.id, localKey };
  }

  const stripped = pathOrId.includes(":") ? pathOrId.slice(pathOrId.indexOf(":") + 1) : pathOrId;
  const parts = stripped.split("/").filter(Boolean);
  const last = parts[parts.length - 1] ?? "item";

  switch (kind) {
    case "org": {
      const [ns, id] = parts.length >= 2 ? [parts[0]!, parts[1]!] : [parts[0]!, parts[0]!];
      return { relPath: `org/${ns}/${id}/org.jsonc`, canonicalId: `org:${ns}/${id}`, localKey: id };
    }
    case "family": {
      const [ns, id] = parts.length >= 2 ? [parts[0]!, parts[1]!] : ["example", parts[0]!];
      return {
        relPath: `families/${ns}/${id}/family.jsonc`,
        canonicalId: `family:${ns}/${id}`,
        localKey: id,
      };
    }
    case "model": {
      const [ns, id] = parts.length >= 2 ? [parts[0]!, parts[1]!] : ["example", parts[0]!];
      return {
        relPath: `models/${ns}/${id}/model.jsonc`,
        canonicalId: `model:${ns}/${id}`,
        localKey: id,
      };
    }
    case "snapshot": {
      const [ns, id, key] =
        parts.length >= 3 ? [parts[0]!, parts[1]!, parts[2]!] : ["example", "model", last];
      return {
        relPath: `models/${ns}/${id}/snapshots/${key}.jsonc`,
        canonicalId: `model:${ns}/${id}#snapshots/${key}`,
        localKey: key,
      };
    }
    case "provider": {
      const [ns, id] = parts.length >= 2 ? [parts[0]!, parts[1]!] : [parts[0]!, parts[0]!];
      return {
        relPath: `providers/${ns}/${id}/provider.jsonc`,
        canonicalId: `provider:${ns}/${id}`,
        localKey: id,
      };
    }
    case "service": {
      const [ns, id, key] =
        parts.length >= 3
          ? [parts[0]!, parts[1]!, parts[2]!]
          : [parts[0]!, parts[0]!, parts[1] ?? "api"];
      return {
        relPath: `providers/${ns}/${id}/services/${key}/service.jsonc`,
        canonicalId: `service:${ns}/${id}/${key}`,
        localKey: key,
      };
    }
    case "binding": {
      const [ns, id, svc, key] =
        parts.length >= 4
          ? [parts[0]!, parts[1]!, parts[2]!, parts[3]!]
          : ["example", "example", "api", last];
      return {
        relPath: `providers/${ns}/${id}/services/${svc}/bindings/${key}.jsonc`,
        canonicalId: `service:${ns}/${id}/${svc}#bindings/${key}`,
        localKey: key,
      };
    }
    case "tariff": {
      const [ns, id, svc, key] =
        parts.length >= 4
          ? [parts[0]!, parts[1]!, parts[2]!, parts[3]!]
          : ["example", "example", "api", last];
      return {
        relPath: `providers/${ns}/${id}/services/${svc}/prices/${key}.jsonc`,
        canonicalId: `service:${ns}/${id}/${svc}#prices/${key}`,
        localKey: key,
      };
    }
    case "resource": {
      const [ns, id] = parts.length >= 2 ? [parts[0]!, parts[1]!] : ["example", parts[0]!];
      return {
        relPath: `resources/${ns}/${id}/resource.jsonc`,
        canonicalId: `resource:${ns}/${id}`,
        localKey: id,
      };
    }
    case "calendar": {
      const [ns, id] = parts.length >= 2 ? [parts[0]!, parts[1]!] : ["global", parts[0]!];
      return {
        relPath: `calendars/${ns}/${id}.jsonc`,
        canonicalId: `calendar:${ns}/${id}`,
        localKey: id,
      };
    }
    case "benchmark": {
      const [ns, id] = parts.length >= 2 ? [parts[0]!, parts[1]!] : ["core", parts[0]!];
      return {
        relPath: `benchmarks/${ns}/${id}/benchmark.jsonc`,
        canonicalId: `benchmark:${ns}/${id}`,
        localKey: id,
      };
    }
    case "result": {
      const [ns, bench, key] =
        parts.length >= 3 ? [parts[0]!, parts[1]!, parts[2]!] : ["core", "bench", last];
      return {
        relPath: `benchmarks/${ns}/${bench}/results/${key}.jsonc`,
        canonicalId: `result:${ns}/${bench}/${key}`,
        localKey: key,
      };
    }
    case "source": {
      const [ns, key] = parts.length >= 2 ? [parts[0]!, parts[1]!] : ["core", parts[0]!];
      return {
        relPath: `sources/${ns}/${key}.jsonc`,
        canonicalId: `source:${ns}/${key}`,
        localKey: key,
      };
    }
    case "event": {
      const [ns, id, key] =
        parts.length >= 3 ? [parts[0]!, parts[1]!, parts[2]!] : ["example", "model", last];
      return {
        relPath: `models/${ns}/${id}/events/${key}.jsonc`,
        canonicalId: `model:${ns}/${id}#events/${key}`,
        localKey: key,
      };
    }
    case "vocab": {
      const [domain, ns, key] =
        parts.length >= 3 ? [parts[0]!, parts[1]!, parts[2]!] : ["tasks", "core", last];
      return {
        relPath: `vocab/${domain}/${ns}/${key}.jsonc`,
        canonicalId: `vocab:${domain}/${ns}/${key}`,
        localKey: key,
      };
    }
    case "coverage": {
      const [ns, key] = parts.length >= 2 ? [parts[0]!, parts[1]!] : [parts[0]!, parts[0]!];
      return {
        relPath: `coverage/${ns}/${key}.jsonc`,
        canonicalId: `coverage:${ns}/${key}`,
        localKey: key,
      };
    }
    default:
      throw new Error(
        `Unsupported entity kind '${kind}'. Supported kinds: org, family, model, snapshot, provider, service, binding, tariff, resource, calendar, benchmark, result, source, event, vocab, coverage.`,
      );
  }
}

function buildScaffoldTemplate(kind: string, canonicalId: string, localKey: string): string {
  const today = new Date().toISOString().slice(0, 10);
  const nowIso = `${today}T00:00:00Z`;

  switch (kind) {
    case "org":
      return `{
  // Organization canonical record (${canonicalId})
  "name": "${localKey}",
  "roles": ["lab"],
  "description": {
    "zh-CN": "请填写该机构的原创简体中文介绍。",
    "en": "Write an original English description of this organization."
  },
  "homepage": "https://${localKey}.example.org",
  "verifiedDomains": ["${localKey}.example.org"],
  "watchSources": [
    {
      "url": "https://${localKey}.example.org/news/",
      "kind": "news_blog",
      "format": "html",
      "scope": ["new_models", "changelog"],
      "authRequired": false,
      "official": true
    }
  ]
}
`;
    case "family":
      return `{
  // Model family record (${canonicalId})
  "name": "${localKey}",
  "publisher": "org:example/example",
  "description": {
    "zh-CN": "请填写该模型系列的原创简体中文概述。",
    "en": "Write an original English overview of this model family."
  }
}
`;
    case "model":
      return `{
  // Public AI model record (${canonicalId})
  // See docs/fields/model.md and .agents/skills/write-descriptions/SKILL.md
  "name": "${localKey}",
  "family": "family:example/example",
  "publisher": "org:example/example",
  "revision": "r1",
  "stage": "ga",
  "release": {
    "date": "${today}",
    "source": "https://example.org/blog/${localKey}",
    "sourceKind": "official_blog"
  },
  "modalities": {
    "input": ["text"],
    "output": ["text"]
  },
  "description": {
    "zh-CN": "请结合已核实结构化参数撰写 120-240 字的原创简体中文模型介绍，不包含价格、跑分或营销最高级。",
    "en": "Write an original 70-140 word English model description grounded strictly in verified structured specs without live prices, benchmark scores, or time-decaying superlatives."
  }
}
`;
    case "snapshot":
      return `{
  // Model snapshot record (${canonicalId})
  "key": "${localKey}",
  "releasedAt": "${today}",
  "source": "https://example.org/changelog/${localKey}"
}
`;
    case "provider":
      return `{
  // Provider record (${canonicalId})
  "name": "${localKey}",
  "operator": "org:example/example",
  "description": {
    "zh-CN": "请填写该服务商的原创简体中文介绍。",
    "en": "Write an original English description of this provider."
  },
  "homepage": "https://${localKey}.example.org",
  "supportedCurrencies": ["USD"],
  "watchSources": [
    {
      "url": "https://${localKey}.example.org/pricing",
      "kind": "pricing_page",
      "format": "html",
      "scope": ["pricing", "new_models"],
      "authRequired": false,
      "official": true
    }
  ]
}
`;
    case "service":
      return `{
  // Provider service deployment (${canonicalId}) — 5-axis channel taxonomy
  "name": "${localKey}",
  "seller": "org:example/example",
  "operator": "org:example/example",
  "billingEntity": "org:example/example",
  "channel": {
    "origin": "own",
    "sale": "direct",
    "operation": "selfHosted",
    "routing": "native",
    "authorization": "confirmed"
  },
  "protocols": ["openai-compatible"]
}
`;
    case "binding":
      return `{
  // Verbatim callId binding (${canonicalId})
  "callId": "${localKey}",
  "aliasKind": "canonical",
  "target": "model:example/model",
  "targetState": "verified",
  "status": "active",
  "observedAt": "${today}"
}
`;
    case "tariff":
      return `{
  // Pricing tariff (${canonicalId}) — exact decimal strings, independent native currencies
  "offer": "${localKey}",
  "unit": "per_M_tokens",
  "coverage": "complete",
  "quotes": {
    "USD": {
      "source": "https://example.org/pricing",
      "charges": {
        "input": "1.00",
        "output": "2.00"
      }
    }
  }
}
`;
    case "resource":
      return `{
  // Metered companion resource (${canonicalId})
  "name": "${localKey}",
  "owner": "org:example/example",
  "category": "builtin_tool",
  "description": {
    "zh-CN": "请填写该计费资源的原创简体中文说明。",
    "en": "Write an original English description of this metered resource."
  },
  "meter": "per_call",
  "sources": ["https://example.org/pricing"]
}
`;
    case "calendar":
      return `{
  // Statutory holiday calendar (${canonicalId})
  "id": "${canonicalId}",
  "name": {
    "zh-CN": "${localKey}",
    "en": "${localKey}"
  },
  "timezone": "UTC",
  "coveredFrom": "${today.slice(0, 4)}-01-01",
  "coveredThrough": "${today.slice(0, 4)}-12-31",
  "statutoryHolidays": [],
  "makeupWorkdays": [],
  "sources": ["https://example.org/holidays"]
}
`;
    case "benchmark":
      return `{
  // Benchmark definition (${canonicalId})
  "id": "${canonicalId}",
  "name": "${localKey}",
  "maintainer": "org:example/example",
  "version": "1.0",
  "task": "coding",
  "metric": "pass@1",
  "unit": "percent",
  "direction": "higher_is_better",
  "description": {
    "zh-CN": "请填写该评测基准的原创简体中文说明。",
    "en": "Write an original English description of this benchmark."
  },
  "sources": ["https://example.org/benchmark"]
}
`;
    case "result":
      return `{
  // Scoped benchmark result (${canonicalId})
  "benchmark": "benchmark:core/example",
  "resultKind": "benchmark_score",
  "reporterRelation": "self_reported",
  "executor": "org:example/example",
  "reporter": "org:example/example",
  "method": "official_harness",
  "target": {
    "model": "model:example/model"
  },
  "observedAt": "${today}",
  "config": {
    "temperature": "0"
  },
  "score": {
    "value": "75.0"
  },
  "source": "https://example.org/eval"
}
`;
    case "source":
      return `{
  // Primary source record (${canonicalId})
  "id": "${canonicalId}",
  "url": "https://example.org/announcement",
  "kind": "official_blog",
  "title": "${localKey}",
  "retrievedAt": "${nowIso}"
}
`;
    case "event":
      return `{
  // Scoped lifecycle event (${canonicalId})
  "kind": "deprecation",
  "subject": "model:example/model",
  "scope": {
    "level": "model_global"
  },
  "authority": "vendor_official",
  "announcedAt": "${today}",
  "checkedAt": "${today}",
  "source": "https://example.org/deprecations",
  "locator": "section-1",
  "rawStatusText": "Verbatim vendor status quote here."
}
`;
    case "vocab": {
      const domain = canonicalId.slice("vocab:".length).split("/")[0] ?? "tasks";
      return `{
  // Controlled vocabulary entry (${canonicalId})
  "domain": "${domain}",
  "key": "${localKey}",
  "code": "${localKey}",
  "name": {
    "zh-CN": "${localKey}",
    "en": "${localKey}"
  },
  "definition": {
    "zh-CN": "请填写术语定义。",
    "en": "Write a concise controlled vocabulary definition."
  },
  "examples": ["example-usage"]
}
`;
    }
    case "coverage":
      return `{
  // Per-lab official catalog coverage manifest (${canonicalId})
  "lab": "org:example/example",
  "group": "intl_frontier",
  "baselineDate": "${today}",
  "scope": {
    "includeRetired": false,
    "includeOpenWeightsOnly": true,
    "includePreview": true
  },
  "officialCatalogs": [
    {
      "url": "https://example.org/docs/models",
      "kind": "models_docs",
      "checkedAt": "${today}"
    }
  ],
  "models": [],
  "pricingUnits": []
}
`;
    default:
      throw new Error(`Unsupported scaffold kind '${kind}'`);
  }
}

export interface HistoryDiffReport {
  /** Subjects modified in non-history entity paths that have history logs or are history-tracked kinds. */
  changedSubjects: string[];
  /** Newly added `history/**` files in the diff. */
  addedHistoryFiles: string[];
  /** Existing `history/**` files that were modified, renamed, or deleted (append-only policy violation). */
  modifiedExistingHistoryFiles: string[];
  /** Subjects in `changedSubjects` whose `history/` had no newly added revision in the diff. */
  missingHistoryUpdates: string[];
}

export interface ImpactReport {
  baseRef?: string;
  changedFiles: string[];
  removedFiles: string[];
  changedIds: string[];
  transitiveDependents: string[];
  inheritedModels: Array<{
    modelId: string;
    predecessorId: string;
    pinnedRevision: string;
    drifted: boolean;
  }>;
  descriptionBasisDrift: Array<{
    modelId: string;
    locale: string;
    recorded: string;
    computed: string;
  }>;
  affectedOffersAndBindings: string[];
  familyPointerImpacts: Array<{
    familyId: string;
    latestAnnounced: string | string[] | null;
    latestStable: string | string[] | null;
  }>;
  retirementImpacts: Array<{ subject: string; status: string; scheduledDate?: string }>;
  historyDiff: HistoryDiffReport;
}

const HISTORY_TRACKED_KINDS = new Set(["model", "tariff"]);

function inferSubjectFromHistoryPath(histPath: string): string | undefined {
  const parts = normalizeGitPath(histPath).split("/");
  if (parts[0] !== "history" || parts.length < 5) {
    return undefined;
  }
  const category = parts[1];
  if (category === "models" && parts.length === 5) {
    return `model:${parts[2]}/${parts[3]}`;
  }
  if (category === "families" && parts.length === 5) {
    return `family:${parts[2]}/${parts[3]}`;
  }
  if (category === "orgs" && parts.length === 5) {
    return `org:${parts[2]}/${parts[3]}`;
  }
  return undefined;
}

function computeHistoryDiff(
  catalog: RegistryCatalog,
  normFiles: readonly string[],
  normRemovedFiles: readonly string[],
  gitEntries?: readonly GitChangeEntry[],
): HistoryDiffReport {
  const existingHistorySubjects = new Set<string>();
  const existingHistorySubjectPaths = new Set<string>();
  const subjectByPath = new Map<string, string>();
  for (const histRec of catalog.histories.values()) {
    existingHistorySubjects.add(histRec.data.subject);
    const normSubjPath = normalizeGitPath(histRec.data.subjectPath);
    existingHistorySubjectPaths.add(normSubjPath);
    subjectByPath.set(normSubjPath, histRec.data.subject);
  }

  const addedHistorySet = new Set<string>();
  const modifiedExistingHistorySet = new Set<string>();

  if (gitEntries && gitEntries.length > 0) {
    for (const entry of gitEntries) {
      const isHistPath = entry.path.startsWith("history/");
      const isPrevHistPath = Boolean(entry.previousPath?.startsWith("history/"));
      if (isHistPath) {
        if ((entry.status === "A" || entry.status === "C") && !entry.existedInBase) {
          addedHistorySet.add(entry.path);
        } else {
          modifiedExistingHistorySet.add(entry.path);
          if (isPrevHistPath && entry.previousPath) {
            modifiedExistingHistorySet.add(entry.previousPath);
          }
        }
      } else if (isPrevHistPath && entry.previousPath) {
        modifiedExistingHistorySet.add(entry.previousPath);
      }
    }
  } else {
    const removedSet = new Set(normRemovedFiles);
    for (const f of normFiles) {
      if (!f.startsWith("history/")) continue;
      if (removedSet.has(f) || !catalog.fileToIds.has(f)) {
        modifiedExistingHistorySet.add(f);
      } else {
        addedHistorySet.add(f);
      }
    }
    for (const f of normRemovedFiles) {
      if (f.startsWith("history/")) {
        modifiedExistingHistorySet.add(f);
      }
    }
  }

  // Collect modified non-history subjects that are history-tracked or already have history logs
  const changedSubjectsSet = new Set<string>();
  const nonHistoryPaths = new Set<string>([...normFiles, ...normRemovedFiles]);
  for (const f of nonHistoryPaths) {
    if (f.startsWith("history/")) continue;
    const currentIds = catalog.fileToIds.get(f);
    if (currentIds && currentIds.length > 0) {
      for (const id of currentIds) {
        const rec = catalog.allRecords.get(id);
        if (!rec) continue;
        // Skip inline children (e.g. #snapshots/* inside model.jsonc) unless explicitly history-tracked
        if (rec.inline && !existingHistorySubjects.has(rec.id)) {
          continue;
        }
        if (
          HISTORY_TRACKED_KINDS.has(rec.kind) ||
          existingHistorySubjects.has(rec.id) ||
          existingHistorySubjectPaths.has(f)
        ) {
          changedSubjectsSet.add(rec.id);
        }
      }
    } else {
      const classified = classifyRegistryFile(f);
      if (
        classified &&
        (HISTORY_TRACKED_KINDS.has(classified.kind) ||
          existingHistorySubjects.has(classified.id) ||
          existingHistorySubjectPaths.has(f))
      ) {
        changedSubjectsSet.add(classified.id);
      } else if (existingHistorySubjectPaths.has(f)) {
        const knownSubj = subjectByPath.get(f);
        if (knownSubj) {
          changedSubjectsSet.add(knownSubj);
        }
      }
    }
  }

  // Determine which subjects received a newly appended history file in this diff
  const subjectsWithAddedHistory = new Set<string>();
  for (const histFile of addedHistorySet) {
    const histIds = catalog.fileToIds.get(histFile) ?? [];
    let matched = false;
    for (const hid of histIds) {
      const hRec = catalog.histories.get(hid);
      if (!hRec) continue;
      matched = true;
      subjectsWithAddedHistory.add(hRec.data.subject);
      const normSubjPath = normalizeGitPath(hRec.data.subjectPath);
      for (const id of catalog.fileToIds.get(normSubjPath) ?? []) {
        const subjRec = catalog.allRecords.get(id);
        if (subjRec && !subjRec.inline) {
          subjectsWithAddedHistory.add(id);
        }
      }
      const classifiedSubj = classifyRegistryFile(normSubjPath);
      if (classifiedSubj) {
        subjectsWithAddedHistory.add(classifiedSubj.id);
      }
    }
    if (!matched) {
      const inferred = inferSubjectFromHistoryPath(histFile);
      if (inferred) {
        subjectsWithAddedHistory.add(inferred);
      }
    }
  }

  const changedSubjects = [...changedSubjectsSet].sort();
  const missingHistoryUpdates = changedSubjects.filter(
    (subj) => !subjectsWithAddedHistory.has(subj),
  );

  return {
    changedSubjects,
    addedHistoryFiles: [...addedHistorySet].sort(),
    modifiedExistingHistoryFiles: [...modifiedExistingHistorySet].sort(),
    missingHistoryUpdates,
  };
}

export interface AnalyzeImpactOptions {
  baseRef?: string;
  asOf?: string;
  removedFiles?: readonly string[];
  removedIds?: readonly string[];
  baseReverseDeps?: ReadonlyMap<string, ReadonlySet<string>>;
  deletedModelFamilies?: readonly string[];
  deletedEventSubjects?: readonly string[];
  gitEntries?: readonly GitChangeEntry[];
}

/** Compute cross-file impact analysis for a set of changed/removed files (Spec §9.4). */
export function analyzeImpact(
  catalog: RegistryCatalog,
  changedFiles: string[],
  options: AnalyzeImpactOptions = {},
): ImpactReport {
  const closure = computeImpactClosure(catalog, {
    changedFiles,
    removedFiles: options.removedFiles,
    removedIds: options.removedIds,
    baseReverseDeps: options.baseReverseDeps,
  });

  const normFiles = closure.normalizedChangedFiles;
  const normRemovedFiles = closure.normalizedRemovedFiles;
  const changedIds = closure.seedIds;
  const transitiveDependents = [...closure.transitiveDependents].sort();
  const impactedUnion = closure.impactedIds;

  // 1. Inherited models whose predecessor changed or drifted
  const inheritedModels: ImpactReport["inheritedModels"] = [];
  for (const [mId, mRec] of catalog.models.entries()) {
    const norm = normalizeInherits(mRec.data.inherits);
    if (!norm) continue;
    let driftSet: Set<string> | undefined;
    try {
      const resolved = resolveInheritance(catalog, mId);
      driftSet = new Set(resolved.driftWarnings.map((d) => d.predecessorId));
    } catch {
      // History replay for a pinned revision can fail when a PR deletes/corrupts history files;
      // fall back to direct revision comparison so `impact` still reports the full impact & violation.
      driftSet = undefined;
    }
    for (const pred of norm.predecessors) {
      if (changedIds.has(pred.from) || impactedUnion.has(mId)) {
        const predCurrentRev = catalog.models.get(pred.from)?.data.revision;
        const drifted = driftSet
          ? driftSet.has(pred.from)
          : predCurrentRev !== undefined
            ? predCurrentRev !== pred.revision
            : true;
        if (changedIds.has(pred.from) || drifted) {
          inheritedModels.push({
            modelId: mId,
            predecessorId: pred.from,
            pinnedRevision: pred.revision,
            drifted,
          });
        }
      }
    }
  }

  // 2. descriptionBasis drift on impacted models
  const descriptionBasisDrift: ImpactReport["descriptionBasisDrift"] = [];
  for (const mId of impactedUnion) {
    const mRec = catalog.models.get(mId);
    if (!mRec?.data.descriptionBasis) continue;
    for (const [locale, basis] of Object.entries(mRec.data.descriptionBasis)) {
      const computed = computeFactFingerprint(mRec.data, basis.factPaths);
      if (basis.factFingerprint !== computed) {
        descriptionBasisDrift.push({
          modelId: mId,
          locale,
          recorded: basis.factFingerprint,
          computed,
        });
      }
    }
  }

  // 3. Affected offers / tariffs and call bindings
  const affectedOffersAndBindings = [...impactedUnion]
    .filter((id) => catalog.bindings.has(id) || catalog.tariffs.has(id))
    .sort();

  // 4. Family pointer impacts (including families of deleted models recovered from baseRef)
  const affectedFamilies = new Set<string>();
  for (const famId of options.deletedModelFamilies ?? []) {
    if (catalog.families.has(famId)) {
      affectedFamilies.add(famId);
    }
  }
  for (const id of impactedUnion) {
    if (catalog.families.has(id)) {
      affectedFamilies.add(id);
    } else if (catalog.models.has(id)) {
      const famId = catalog.models.get(id)!.data.family;
      if (catalog.families.has(famId)) {
        affectedFamilies.add(famId);
      }
    }
  }
  const asOf = options.asOf ?? new Date().toISOString();
  const familyPointerImpacts: ImpactReport["familyPointerImpacts"] = [];
  for (const famId of [...affectedFamilies].sort()) {
    const ptrs = resolveFamilyPointers(catalog, famId, { asOf });
    familyPointerImpacts.push({
      familyId: famId,
      latestAnnounced:
        ptrs.latestAnnounced.status === "resolved"
          ? (ptrs.latestAnnounced.target ?? null)
          : ptrs.latestAnnounced.status === "tied"
            ? ptrs.latestAnnounced.candidates
            : null,
      latestStable:
        ptrs.latestStable.status === "resolved"
          ? (ptrs.latestStable.target ?? null)
          : ptrs.latestStable.status === "tied"
            ? ptrs.latestStable.candidates
            : null,
    });
  }

  // 5. Retirement impacts on impacted models/services/events (including deleted events' subjects)
  const retirementImpacts: ImpactReport["retirementImpacts"] = [];
  const retirementSubjects = new Set<string>(options.deletedEventSubjects ?? []);
  for (const id of impactedUnion) {
    if (catalog.models.has(id) || catalog.services.has(id)) {
      retirementSubjects.add(id);
    } else if (catalog.events.has(id)) {
      retirementSubjects.add(catalog.events.get(id)!.data.subject);
    }
  }
  for (const subj of [...retirementSubjects].sort()) {
    const ev = evaluateLifecycle(catalog, subj, { asOf });
    if (ev.status === "deprecated" || ev.status === "retired" || ev.scheduledRetirement) {
      retirementImpacts.push({
        subject: subj,
        status: ev.status,
        scheduledDate: ev.scheduledRetirement?.date,
      });
    }
  }

  // 6. Structured history diff audit (P2-12)
  const historyDiff = computeHistoryDiff(catalog, normFiles, normRemovedFiles, options.gitEntries);

  return {
    baseRef: options.baseRef,
    changedFiles: normFiles,
    removedFiles: normRemovedFiles,
    changedIds: [...changedIds].sort(),
    transitiveDependents,
    inheritedModels,
    descriptionBasisDrift,
    affectedOffersAndBindings,
    familyPointerImpacts,
    retirementImpacts,
    historyDiff,
  };
}

function formatDiagnostic(d: RuleDiagnostic): string {
  const loc =
    d.line !== undefined
      ? d.column !== undefined
        ? `${d.file}:${d.line}:${d.column}`
        : `${d.file}:${d.line}`
      : d.file;
  const tag = d.severity.toUpperCase();
  const base = `[${tag}] ${loc} [${d.ruleId}] ${d.message}`;
  return d.fix ? `${base}\n  fix: ${d.fix}` : base;
}

const HELP_TEXT = `Usage: bun run registry <command> [options]

Commands:
  find <query> [--root <dir>] [--json]
      Fuzzy/exact dedup search across names, IDs, aliases, callIds, providers, families.

  new <kind> <path-or-id> [--root <dir>] [--force]
      Scaffold a minimal valid JSONC template with field hints & comments.

  impact [--base <ref>] [--as-of <iso>] [--root <dir>] [--json]
      Compute reverse-dependency, inheritance, descriptionBasis, offer/binding,
      family pointer, and retirement impacts for changed files.

  check [--changed] [--base <ref>] [--as-of <iso>] [--known-at <iso>] [--root <dir>] [--json]
      Run full or incremental (--changed) L1+L2+L3 + data-lint validation.

  lint [--as-of <iso>] [--root <dir>] [--json]
      Run automated real-world data-lint rules and repository markdown local-link checks.

  history replay <entityRef> [--as-of <iso>] [--known-at <iso>] [--root <dir>] [--json]
      Reconstruct bitemporal state at (asOf, knownAt) from structured history logs.

  coverage [--root <dir>] [--json]
      Generate per-lab model, pricing, binding, benchmark, and SVG icon coverage report.

  stats [--root <dir>] [--json]
      Print concise catalog entity totals and watchSources coverage counts.
`;

/** Programmatic CLI entrypoint for `tools/registry.ts` (cleanly testable without spawning shells). */
export function runCli(argv: readonly string[]): CliResult {
  const { positionals, flags } = parseArgs(argv);
  const cmd = positionals[0];
  const rootDir = path.resolve(getStringFlag(flags, "root") ?? process.cwd());
  const asJson = getBoolFlag(flags, "json");

  if (!cmd || cmd === "help" || getBoolFlag(flags, "help")) {
    return { exitCode: 0, stdout: HELP_TEXT, stderr: "" };
  }

  try {
    switch (cmd) {
      case "find": {
        const query = positionals.slice(1).join(" ").trim();
        if (!query) {
          return {
            exitCode: 1,
            stdout: "",
            stderr: "Error: 'find' requires a <query> argument.\n",
          };
        }
        const catalog = loadRegistry(rootDir);
        const matches = findInCatalog(catalog, query);
        if (asJson) {
          return { exitCode: 0, stdout: `${JSON.stringify(matches, null, 2)}\n`, stderr: "" };
        }
        if (matches.length === 0) {
          return { exitCode: 0, stdout: `No matches found for "${query}".\n`, stderr: "" };
        }
        const lines = matches.map(
          (m) =>
            `${m.id} (${m.kind}) — ${m.name} [${m.file}] (score=${m.score}; ${m.matchedOn.slice(0, 3).join(", ")})`,
        );
        return { exitCode: 0, stdout: `${lines.join("\n")}\n`, stderr: "" };
      }

      case "new": {
        const kind = positionals[1];
        const target = positionals[2];
        if (!kind || !target) {
          return {
            exitCode: 1,
            stdout: "",
            stderr: "Error: 'new' requires <kind> and <path-or-id>.\n",
          };
        }
        const { relPath, canonicalId, localKey } = resolveScaffoldTarget(kind, target);
        const absPath = path.join(rootDir, relPath);
        if (existsSync(absPath) && !getBoolFlag(flags, "force")) {
          return {
            exitCode: 1,
            stdout: "",
            stderr: `Error: File already exists: ${relPath} (pass --force to overwrite).\n`,
          };
        }
        const content = buildScaffoldTemplate(kind, canonicalId, localKey);
        if (Object.hasOwn(ENTITY_SCHEMAS, kind)) {
          try {
            parseEntityJsonc(kind as SchemaName, content, { file: relPath });
          } catch (err) {
            const detail = err instanceof Error ? err.message : String(err);
            return {
              exitCode: 1,
              stdout: "",
              stderr: `Error: Generated scaffold for '${relPath}' (${canonicalId}) failed schema validation: ${detail}\n`,
            };
          }
        }
        mkdirSync(path.dirname(absPath), { recursive: true });
        writeFileSync(absPath, content, "utf8");
        const msg = asJson
          ? `${JSON.stringify({ created: relPath, canonicalId, kind }, null, 2)}\n`
          : `Created ${relPath} (${canonicalId})\n`;
        return { exitCode: 0, stdout: msg, stderr: "" };
      }

      case "impact": {
        if (flags.base === true) {
          return {
            exitCode: 1,
            stdout: "",
            stderr: "Error: Flag '--base' requires a Git ref argument.\n",
          };
        }
        const baseRef = getStringFlag(flags, "base");
        const asOf = getStringFlag(flags, "as-of");
        const gitDiff = getGitDiff(rootDir, baseRef);
        const baseMeta = inspectBaseRemovedFiles(
          rootDir,
          gitDiff.compareBase,
          gitDiff.repoPrefix,
          gitDiff.removedFiles,
        );
        const baseReverseDeps =
          gitDiff.changedFiles.length > 0 || gitDiff.removedFiles.length > 0
            ? loadBaseReverseDeps(rootDir, gitDiff.compareBase, gitDiff.repoPrefix)
            : undefined;
        const catalog = loadRegistry(rootDir);
        const report = analyzeImpact(catalog, gitDiff.changedFiles, {
          baseRef,
          asOf,
          removedFiles: gitDiff.removedFiles,
          removedIds: baseMeta.removedIds,
          baseReverseDeps,
          deletedModelFamilies: baseMeta.deletedModelFamilies,
          deletedEventSubjects: baseMeta.deletedEventSubjects,
          gitEntries: gitDiff.entries,
        });
        if (asJson) {
          return { exitCode: 0, stdout: `${JSON.stringify(report, null, 2)}\n`, stderr: "" };
        }
        const hd = report.historyDiff;
        const lines: string[] = [
          `Impact Report (${baseRef ? `base=${baseRef}` : "working tree"}):`,
          `  Changed files (${report.changedFiles.length}): ${report.changedFiles.join(", ") || "none"}`,
          ...(report.removedFiles.length > 0
            ? [
                `  Removed/renamed-from files (${report.removedFiles.length}): ${report.removedFiles.join(", ")}`,
              ]
            : []),
          `  Changed entities (${report.changedIds.length}): ${report.changedIds.join(", ") || "none"}`,
          `  Transitive dependents (${report.transitiveDependents.length}): ${report.transitiveDependents.join(", ") || "none"}`,
          `  Inherited models affected (${report.inheritedModels.length}): ${
            report.inheritedModels
              .map(
                (m) =>
                  `${m.modelId}<-${m.predecessorId}@${m.pinnedRevision}${m.drifted ? " [DRIFT]" : ""}`,
              )
              .join(", ") || "none"
          }`,
          `  descriptionBasis drift (${report.descriptionBasisDrift.length}): ${
            report.descriptionBasisDrift.map((d) => `${d.modelId}[${d.locale}]`).join(", ") ||
            "none"
          }`,
          `  Affected offers/bindings (${report.affectedOffersAndBindings.length}): ${
            report.affectedOffersAndBindings.join(", ") || "none"
          }`,
          `  Family pointer impacts (${report.familyPointerImpacts.length}): ${
            report.familyPointerImpacts
              .map(
                (f) =>
                  `${f.familyId}(announced=${Array.isArray(f.latestAnnounced) ? f.latestAnnounced.join("|") : (f.latestAnnounced ?? "none")}, stable=${Array.isArray(f.latestStable) ? f.latestStable.join("|") : (f.latestStable ?? "none")})`,
              )
              .join("; ") || "none"
          }`,
          `  Retirement impacts (${report.retirementImpacts.length}): ${
            report.retirementImpacts
              .map(
                (r) => `${r.subject}:${r.status}${r.scheduledDate ? `(${r.scheduledDate})` : ""}`,
              )
              .join(", ") || "none"
          }`,
          "  History diff:",
          `    Changed subjects (${hd.changedSubjects.length}): ${hd.changedSubjects.join(", ") || "none"}`,
          `    Added history files (${hd.addedHistoryFiles.length}): ${hd.addedHistoryFiles.join(", ") || "none"}`,
          `    Modified/deleted existing history files (${hd.modifiedExistingHistoryFiles.length})${hd.modifiedExistingHistoryFiles.length > 0 ? " [VIOLATION]" : ""}: ${hd.modifiedExistingHistoryFiles.join(", ") || "none"}`,
          `    Missing history updates (${hd.missingHistoryUpdates.length}): ${hd.missingHistoryUpdates.join(", ") || "none"}`,
        ];
        return { exitCode: 0, stdout: `${lines.join("\n")}\n`, stderr: "" };
      }

      case "check": {
        const changedOnly = getBoolFlag(flags, "changed");
        if (flags.base === true) {
          return {
            exitCode: 1,
            stdout: "",
            stderr: "Error: Flag '--base' requires a Git ref argument.\n",
          };
        }
        const baseRef = getStringFlag(flags, "base");
        const asOf = getStringFlag(flags, "as-of");
        const knownAt = getStringFlag(flags, "known-at");

        let changedFiles: string[] | undefined;
        let removedFiles: string[] | undefined;
        let removedIds: string[] | undefined;
        let baseReverseDeps: ReadonlyMap<string, ReadonlySet<string>> | undefined;
        if (changedOnly) {
          const gitDiff = getGitDiff(rootDir, baseRef);
          changedFiles = gitDiff.changedFiles;
          removedFiles = gitDiff.removedFiles;
          if (changedFiles.length === 0 && removedFiles.length === 0) {
            const payload = {
              passed: true,
              errorCount: 0,
              warningCount: 0,
              scopedFiles: [],
              diagnostics: [],
            };
            return {
              exitCode: 0,
              stdout: asJson
                ? `${JSON.stringify(payload, null, 2)}\n`
                : "OK: 0 changed files detected; 0 errors, 0 warnings.\n",
              stderr: "",
            };
          }
          const baseMeta = inspectBaseRemovedFiles(
            rootDir,
            gitDiff.compareBase,
            gitDiff.repoPrefix,
            removedFiles,
          );
          removedIds = baseMeta.removedIds;
          baseReverseDeps = loadBaseReverseDeps(rootDir, gitDiff.compareBase, gitDiff.repoPrefix);
        }

        const catalog = loadRegistry(rootDir);
        const report = validateCatalog(catalog, {
          asOf,
          knownAt,
          changedFiles,
          removedFiles,
          removedIds,
          baseReverseDeps,
        });
        if (asJson) {
          const payload = {
            passed: report.passed,
            errorCount: report.errorCount,
            warningCount: report.warningCount,
            scopedFiles: report.scopedFiles,
            diagnostics: report.diagnostics,
          };
          return {
            exitCode: report.passed ? 0 : 1,
            stdout: `${JSON.stringify(payload, null, 2)}\n`,
            stderr: "",
          };
        }

        const lines = report.diagnostics.map(formatDiagnostic);
        const summary = `${report.passed ? "PASS" : "FAIL"}: ${catalog.allRecords.size} record(s) loaded, ${report.errorCount} error(s), ${report.warningCount} warning(s).`;
        lines.push(summary);
        return {
          exitCode: report.passed ? 0 : 1,
          stdout: `${lines.join("\n")}\n`,
          stderr: "",
        };
      }

      case "lint": {
        const asOf = getStringFlag(flags, "as-of");
        const catalog = loadRegistry(rootDir, { includeCoverage: true });
        const diagnostics = [...validateDataLint(catalog, { asOf }), ...lintMarkdownLinks(rootDir)];
        diagnostics.sort((a, b) => {
          const fCmp = a.file.localeCompare(b.file);
          if (fCmp !== 0) return fCmp;
          const lCmp = (a.line ?? 0) - (b.line ?? 0);
          if (lCmp !== 0) return lCmp;
          const cCmp = (a.column ?? 0) - (b.column ?? 0);
          if (cCmp !== 0) return cCmp;
          return a.ruleId.localeCompare(b.ruleId);
        });
        const errorCount = diagnostics.filter((d) => d.severity === "error").length;
        const warningCount = diagnostics.filter((d) => d.severity === "warning").length;
        const passed = errorCount === 0;

        if (asJson) {
          const payload = {
            passed,
            errorCount,
            warningCount,
            diagnostics,
          };
          return {
            exitCode: passed ? 0 : 1,
            stdout: `${JSON.stringify(payload, null, 2)}\n`,
            stderr: "",
          };
        }

        const lines = diagnostics.map(formatDiagnostic);
        lines.push(
          `${passed ? "PASS" : "FAIL"}: data-lint checked ${catalog.allRecords.size} record(s) + repo markdown links, ${errorCount} error(s), ${warningCount} warning(s).`,
        );
        return {
          exitCode: passed ? 0 : 1,
          stdout: `${lines.join("\n")}\n`,
          stderr: "",
        };
      }

      case "history": {
        const sub = positionals[1];
        if (sub !== "replay") {
          return {
            exitCode: 1,
            stdout: "",
            stderr:
              "Error: Expected 'history replay <entityRef> [--as-of <iso>] [--known-at <iso>]'.\n",
          };
        }
        const entityRef = positionals[2];
        if (!entityRef) {
          return {
            exitCode: 1,
            stdout: "",
            stderr: "Error: 'history replay' requires an <entityRef> argument.\n",
          };
        }
        const catalog = loadRegistry(rootDir);
        const normRef = entityRef.startsWith("service:")
          ? (findServiceRecord(catalog, entityRef)?.id ?? entityRef)
          : entityRef;
        const entries = [...catalog.histories.values()]
          .filter((h) => h.data.subject === normRef || h.data.subject === entityRef)
          .map((h) => h.data);

        if (entries.length === 0) {
          return {
            exitCode: 1,
            stdout: "",
            stderr: `Error: No history entries found for '${entityRef}'.\n`,
          };
        }

        const asOf = getStringFlag(flags, "as-of") ?? new Date().toISOString();
        const knownAt = getStringFlag(flags, "known-at");
        const replayed = replayHistory(entries, { asOf, knownAt });
        const output = {
          subject: normRef,
          asOf,
          knownAt: knownAt ?? null,
          ...replayed,
        };
        return {
          exitCode: 0,
          stdout: `${JSON.stringify(output, null, 2)}\n`,
          stderr: "",
        };
      }

      case "coverage": {
        const catalog = loadRegistry(rootDir, { includeCoverage: true });
        const report = computeCoverageReport(catalog);
        if (asJson) {
          return { exitCode: 0, stdout: `${JSON.stringify(report, null, 2)}\n`, stderr: "" };
        }
        return {
          exitCode: 0,
          stdout: formatCoverageReport(report),
          stderr: "",
        };
      }

      case "stats": {
        const catalog = loadRegistry(rootDir, { includeCoverage: true });
        const watchCoverage = findVendorsMissingWatchSources(catalog);
        const iconCoverage = computeIconCoverage(catalog);
        const vendorIconPct = formatCoverageFraction(
          iconCoverage.vendorOrgsWithIcon,
          iconCoverage.totalVendorOrgs,
        ).percentage;
        const providerIconPct = formatCoverageFraction(
          iconCoverage.providersWithIconOrFallback,
          iconCoverage.totalProviders,
        ).percentage;
        const payload = {
          totalRecords: catalog.allRecords.size,
          orgs: catalog.orgs.size,
          families: catalog.families.size,
          models: catalog.models.size,
          snapshots: catalog.snapshots.size,
          providers: catalog.providers.size,
          services: catalog.services.size,
          bindings: catalog.bindings.size,
          tariffs: catalog.tariffs.size,
          resources: catalog.resources.size,
          benchmarks: catalog.benchmarks.size,
          results: catalog.results.size,
          sources: catalog.sources.size,
          events: catalog.events.size,
          icons: catalog.icons.size,
          vocabs: catalog.vocabs.size,
          histories: catalog.histories.size,
          coverages: catalog.coverages.size,
          watchSources: {
            coveredVendorOrgs: watchCoverage.coveredVendorOrgs,
            totalVendorOrgs: watchCoverage.totalVendorOrgs,
            coveredProviders: watchCoverage.coveredProviders,
            totalProviders: watchCoverage.totalProviders,
            totalUrls: watchCoverage.totalWatchSourceUrls,
            missingVendorOrgs: watchCoverage.missingVendorOrgs.map((e) => e.id),
            missingProviders: watchCoverage.missingProviders.map((e) => e.id),
          },
          iconCoverage: {
            vendorOrgs: {
              total: iconCoverage.totalVendorOrgs,
              withIcon: iconCoverage.vendorOrgsWithIcon,
              coveragePct: vendorIconPct,
              withRedistributableSvg: iconCoverage.vendorOrgsWithRedistributableSvg,
              withFull3VariantSvg: iconCoverage.vendorOrgsWithFull3VariantSvg,
              missing: iconCoverage.missingVendorOrgs.map((e) => e.id),
            },
            providers: {
              total: iconCoverage.totalProviders,
              withIconOrFallback: iconCoverage.providersWithIconOrFallback,
              coveragePct: providerIconPct,
              withOwnIcon: iconCoverage.providersWithOwnIcon,
              withOwnRedistributableSvg: iconCoverage.providersWithOwnRedistributableSvg,
              withFull3VariantSvg: iconCoverage.providersWithFull3VariantSvg,
              missing: iconCoverage.missingProviders.map((e) => e.id),
            },
          },
        };
        if (asJson) {
          return { exitCode: 0, stdout: `${JSON.stringify(payload, null, 2)}\n`, stderr: "" };
        }
        const lines = [
          `Registry Stats (${catalog.allRecords.size} total records):`,
          `  orgs: ${catalog.orgs.size} | families: ${catalog.families.size} | models: ${catalog.models.size} | snapshots: ${catalog.snapshots.size}`,
          `  providers: ${catalog.providers.size} | services: ${catalog.services.size} | bindings: ${catalog.bindings.size} | tariffs: ${catalog.tariffs.size} | resources: ${catalog.resources.size}`,
          `  benchmarks: ${catalog.benchmarks.size} | results: ${catalog.results.size} | sources: ${catalog.sources.size} | events: ${catalog.events.size} | icons: ${catalog.icons.size} | vocabs: ${catalog.vocabs.size} | histories: ${catalog.histories.size} | coverages: ${catalog.coverages.size}`,
          `  watchSources: ${watchCoverage.coveredVendorOrgs}/${watchCoverage.totalVendorOrgs} vendor orgs, ${watchCoverage.coveredProviders}/${watchCoverage.totalProviders} providers, ${watchCoverage.totalWatchSourceUrls} total URLs`,
          `  iconCoverage: vendor orgs ${iconCoverage.vendorOrgsWithIcon}/${iconCoverage.totalVendorOrgs} (${vendorIconPct}, ${iconCoverage.vendorOrgsWithRedistributableSvg}/${iconCoverage.totalVendorOrgs} redistributable SVG, ${iconCoverage.vendorOrgsWithFull3VariantSvg}/${iconCoverage.totalVendorOrgs} full 3-variant SVG) | providers ${iconCoverage.providersWithIconOrFallback}/${iconCoverage.totalProviders} (${providerIconPct}, ${iconCoverage.providersWithOwnRedistributableSvg}/${iconCoverage.totalProviders} own redistributable SVG)`,
        ];
        return { exitCode: 0, stdout: `${lines.join("\n")}\n`, stderr: "" };
      }

      default:
        return {
          exitCode: 1,
          stdout: "",
          stderr: `Error: Unknown command '${cmd}'. Run 'bun run registry --help' for usage.\n`,
        };
    }
  } catch (err) {
    return {
      exitCode: 1,
      stdout: "",
      stderr: `Error: ${err instanceof Error ? err.message : String(err)}\n`,
    };
  }
}

if (import.meta.main) {
  const res = runCli(process.argv.slice(2));
  if (res.stdout) process.stdout.write(res.stdout);
  if (res.stderr) process.stderr.write(res.stderr);
  process.exit(res.exitCode);
}
