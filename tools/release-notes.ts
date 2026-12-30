#!/usr/bin/env bun
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export const CCH_PLUS_LINKS = {
  cchpPricing: "https://cch-plus.com/pricing/v1/models.json",
  newApiPricing: "https://cch-plus.com/pricing/v1/models.newapi.json",
  newApiTieredPricing: "https://cch-plus.com/pricing/v1/models.newapi.tiers.json",
  modelsCatalog: "https://cch-plus.com/models-catalog",
} as const;

export const DEFAULT_MAX_LINES_PER_SECTION = 15;
export const DEFAULT_MAX_ITEMS_PER_GROUP = 5;
export const DEFAULT_MAX_INLINE_ITEMS = 12;
export const DEFAULT_MAX_RESULT_LABS = 8;
export const DEFAULT_MAX_COMMITS = 8;

export interface ReleaseNotesCounts {
  orgs?: number;
  families?: number;
  models?: number;
  snapshots?: number;
  providers?: number;
  services?: number;
  bindings?: number;
  tariffs?: number;
  resources?: number;
  calendars?: number;
  benchmarks?: number;
  results?: number;
  sources?: number;
  events?: number;
  icons?: number;
  vocabs?: number;
  histories?: number;
  coverages?: number;
  schemas?: number;
  total?: number;
}

export interface ReleaseNotesManifestInput {
  formatVersion?: string;
  commit?: string;
  asOf: string;
  counts: ReleaseNotesCounts;
  officialCounts?: ReleaseNotesCounts;
}

export interface ReleaseNotesOfficialRegistryInput {
  scope?: string;
  counts?: ReleaseNotesCounts;
  computed?: {
    externalRoutingAliases?: Record<string, readonly string[]>;
  };
}

export interface ReleaseNotesRegistryModel {
  ref: string;
  data?: {
    family?: string;
    publisher?: string;
    name?: string;
  };
}

export interface ReleaseNotesRegistryFamily {
  ref: string;
  data?: {
    publisher?: string;
  };
}

export interface ReleaseNotesRegistryOrg {
  ref: string;
  data?: {
    name?: string;
    roles?: readonly string[];
  };
}

export interface ReleaseNotesRegistryInput {
  entities?: {
    models?: readonly ReleaseNotesRegistryModel[];
    families?: readonly ReleaseNotesRegistryFamily[];
    orgs?: readonly ReleaseNotesRegistryOrg[];
  };
}

export interface GitChangedEntry {
  rawStatus: string;
  statusCode: string;
  path: string;
  oldPath?: string;
}

export type ChangeAction = "added" | "updated" | "removed";

export type DiffMode = "range" | "same_commit" | "no_previous";

export interface ChangeLimits {
  maxLinesPerSection?: number;
  maxItemsPerGroup?: number;
  maxInlineItems?: number;
  maxResultLabs?: number;
  maxCommits?: number;
}

export interface BuildReleaseNotesInput {
  manifest: ReleaseNotesManifestInput;
  registry?: ReleaseNotesRegistryInput;
  officialRegistry?: ReleaseNotesOfficialRegistryInput;
  modelVendorCount?: number;
  commit?: string;
  prevCommit?: string;
  repo?: string;
  diffMode?: DiffMode;
  diffEntries?: readonly GitChangedEntry[];
  commitSubjects?: readonly string[];
  limits?: ChangeLimits;
}

export interface ActionBuckets {
  added: string[];
  updated: string[];
  removed: string[];
}

export interface ActionCounts {
  added: number;
  updated: number;
  removed: number;
}

export interface CatalogChangeSummary {
  totalFiles: number;
  orgs: ActionBuckets;
  modelsByLab: Map<string, ActionBuckets>;
  snapshotsByLab: Map<string, ActionCounts>;
  providers: ActionBuckets;
  services: ActionBuckets;
  tariffsByProvider: Map<string, ActionCounts>;
  bindingsByProvider: Map<string, ActionCounts>;
  benchmarks: ActionBuckets;
  results: {
    counts: ActionCounts;
    byLab: Map<string, ActionCounts>;
    benchmarksTouched: Set<string>;
  };
  resources: ActionBuckets;
  events: ActionBuckets;
  supporting: {
    families: ActionCounts;
    sources: ActionCounts;
    icons: ActionCounts;
    coverages: ActionCounts;
    calendars: ActionCounts;
    vocabs: ActionCounts;
    histories: ActionCounts;
  };
  otherFiles: ActionBuckets;
}

export interface GitChangelogData {
  mode: DiffMode;
  prevCommit?: string;
  commit?: string;
  diffEntries: GitChangedEntry[];
  commitSubjects: string[];
}

export interface CliResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

/** Deterministic UTF-16 code-unit comparator (locale-independent). */
export function codePointCompare(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/** Deterministic thousands-separated integer formatter (locale-independent). */
export function formatCount(value: number): string {
  const safe = Number.isFinite(value) ? Math.trunc(value) : 0;
  return safe.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** Normalize an ISO timestamp string to canonical UTC `YYYY-MM-DDTHH:MM:SSZ` when possible. */
export function normalizeUtcTimestamp(raw: string): string {
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(trimmed)) {
    return trimmed;
  }
  if (trimmed.includes("T")) {
    const parsed = Date.parse(trimmed);
    if (Number.isFinite(parsed)) {
      return new Date(parsed).toISOString().replace(/\.\d{3}Z$/, "Z");
    }
  }
  return trimmed;
}

/**
 * Accurately count distinct organizations that publish or own models in `registry.json`.
 * Resolves `model.data.publisher` first, then inherits from `family.data.publisher`,
 * and falls back to the model ref namespace only if both are omitted.
 */
export function computeModelVendorCount(registry?: ReleaseNotesRegistryInput): number {
  const models = registry?.entities?.models;
  if (!models || models.length === 0) {
    return 0;
  }

  const familyPublisher = new Map<string, string>();
  for (const family of registry.entities?.families ?? []) {
    const pub = family.data?.publisher?.trim();
    if (family.ref && pub) {
      familyPublisher.set(family.ref, pub);
    }
  }

  const vendors = new Set<string>();
  for (const model of models) {
    const direct = model.data?.publisher?.trim();
    if (direct) {
      vendors.add(direct);
      continue;
    }
    const inherited = model.data?.family ? familyPublisher.get(model.data.family) : undefined;
    if (inherited) {
      vendors.add(inherited);
      continue;
    }
    if (model.ref.startsWith("model:")) {
      const ns = model.ref.slice("model:".length).split("/")[0]?.trim();
      if (ns) {
        vendors.add(`org:${ns}/${ns}`);
      }
    }
  }

  return vendors.size;
}

function normalizeRepoPath(filePath: string): string {
  return filePath.replace(/\\/g, "/").replace(/^\.\//, "").replace(/^\/+/, "");
}

/** Parse output of `git diff --name-status -z` or newline/tab-delimited `git diff --name-status`. */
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
      if (!rawStatus) continue;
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
    if (!line) continue;
    const parts = line.split("\t");
    const rawStatus = (parts[0] ?? "").trim();
    if (!rawStatus) continue;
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

function stripExt(name: string): string {
  return name.replace(/\.(jsonc|svg)$/i, "");
}

function compactScopedId(ns: string, id: string): string {
  return ns === id ? id : `${ns}/${id}`;
}

interface MutableBuckets {
  added: Set<string>;
  updated: Set<string>;
  removed: Set<string>;
}

function createMutableBuckets(): MutableBuckets {
  return {
    added: new Set<string>(),
    updated: new Set<string>(),
    removed: new Set<string>(),
  };
}

function createActionCounts(): ActionCounts {
  return { added: 0, updated: 0, removed: 0 };
}

function addToBuckets(buckets: MutableBuckets, action: ChangeAction, item: string): void {
  buckets[action].add(item);
}

function addToGroupedBuckets(
  map: Map<string, MutableBuckets>,
  group: string,
  action: ChangeAction,
  item: string,
): void {
  let bucket = map.get(group);
  if (!bucket) {
    bucket = createMutableBuckets();
    map.set(group, bucket);
  }
  bucket[action].add(item);
}

function bumpCounts(counts: ActionCounts, action: ChangeAction): void {
  counts[action] += 1;
}

function bumpGroupedCounts(
  map: Map<string, ActionCounts>,
  group: string,
  action: ChangeAction,
): void {
  let counts = map.get(group);
  if (!counts) {
    counts = createActionCounts();
    map.set(group, counts);
  }
  counts[action] += 1;
}

function finalizeBuckets(buckets: MutableBuckets): ActionBuckets {
  return {
    added: [...buckets.added].sort(codePointCompare),
    updated: [...buckets.updated].sort(codePointCompare),
    removed: [...buckets.removed].sort(codePointCompare),
  };
}

function finalizeGroupedBuckets(map: Map<string, MutableBuckets>): Map<string, ActionBuckets> {
  const result = new Map<string, ActionBuckets>();
  for (const [key, bucket] of map.entries()) {
    result.set(key, finalizeBuckets(bucket));
  }
  return result;
}

/** Classify a list of Git `--name-status` diff entries into grouped catalog changes. */
export function summarizeCatalogChanges(entries: readonly GitChangedEntry[]): CatalogChangeSummary {
  const orgs = createMutableBuckets();
  const modelsByLab = new Map<string, MutableBuckets>();
  const snapshotsByLab = new Map<string, ActionCounts>();
  const providers = createMutableBuckets();
  const services = createMutableBuckets();
  const tariffsByProvider = new Map<string, ActionCounts>();
  const bindingsByProvider = new Map<string, ActionCounts>();
  const benchmarks = createMutableBuckets();
  const resultCounts = createActionCounts();
  const resultsByLab = new Map<string, ActionCounts>();
  const benchmarksTouched = new Set<string>();
  const resources = createMutableBuckets();
  const events = createMutableBuckets();
  const otherFiles = createMutableBuckets();

  const supporting = {
    families: createActionCounts(),
    sources: createActionCounts(),
    icons: createActionCounts(),
    coverages: createActionCounts(),
    calendars: createActionCounts(),
    vocabs: createActionCounts(),
    histories: createActionCounts(),
  };

  const seenIconKeys = new Map<ChangeAction, Set<string>>([
    ["added", new Set()],
    ["updated", new Set()],
    ["removed", new Set()],
  ]);

  const classifySingle = (rawPath: string, action: ChangeAction): void => {
    const filePath = normalizeRepoPath(rawPath);
    if (!filePath) return;
    const parts = filePath.split("/");
    const top = parts[0];

    // Icons under any entity: <entity>/icons/<variant>.(jsonc|svg)
    const iconsIdx = parts.indexOf("icons");
    if (
      iconsIdx >= 1 &&
      iconsIdx === parts.length - 2 &&
      /\.(jsonc|svg)$/i.test(parts[parts.length - 1] ?? "")
    ) {
      const iconKey = `${parts.slice(0, iconsIdx + 1).join("/")}/${stripExt(parts[parts.length - 1] ?? "")}`;
      const seen = seenIconKeys.get(action)!;
      if (!seen.has(iconKey)) {
        seen.add(iconKey);
        bumpCounts(supporting.icons, action);
      }
      return;
    }

    // Lifecycle events under models or providers/services: .../events/<key>.jsonc
    const eventsIdx = parts.indexOf("events");
    if (
      eventsIdx >= 2 &&
      eventsIdx === parts.length - 2 &&
      (parts[parts.length - 1] ?? "").endsWith(".jsonc")
    ) {
      const eventKey = stripExt(parts[parts.length - 1] ?? "");
      if (top === "models" && parts.length >= 5) {
        addToBuckets(events, action, `${parts[1]}/${parts[2]} (${eventKey})`);
        return;
      }
      if (top === "providers" && parts.length >= 5) {
        const providerLabel = compactScopedId(parts[1] ?? "", parts[2] ?? "");
        const scope =
          parts[3] === "services" && parts[4] ? `${providerLabel}/${parts[4]}` : providerLabel;
        addToBuckets(events, action, `${scope} (${eventKey})`);
        return;
      }
    }

    // Organizations: org/<ns>/<id>/org.jsonc
    if (top === "org" && parts.length === 4 && parts[3] === "org.jsonc") {
      addToBuckets(orgs, action, compactScopedId(parts[1] ?? "", parts[2] ?? ""));
      return;
    }

    // Families: families/<ns>/<id>/family.jsonc
    if (top === "families" && parts.length === 4 && parts[3] === "family.jsonc") {
      bumpCounts(supporting.families, action);
      return;
    }

    // Models & Snapshots
    if (top === "models" && parts.length >= 4) {
      const lab = parts[1] ?? "";
      const modelId = parts[2] ?? "";
      if (parts.length === 4 && parts[3] === "model.jsonc") {
        addToGroupedBuckets(modelsByLab, lab, action, modelId);
        return;
      }
      if (parts.length === 5 && parts[3] === "snapshots" && (parts[4] ?? "").endsWith(".jsonc")) {
        bumpGroupedCounts(snapshotsByLab, lab, action);
        return;
      }
    }

    // Providers, Services, Tariffs (prices), Bindings
    if (top === "providers" && parts.length >= 4) {
      const providerLabel = compactScopedId(parts[1] ?? "", parts[2] ?? "");
      if (parts.length === 4 && parts[3] === "provider.jsonc") {
        addToBuckets(providers, action, providerLabel);
        return;
      }
      if (parts[3] === "services" && parts.length >= 6) {
        const svc = parts[4] ?? "";
        if (parts.length === 6 && parts[5] === "service.jsonc") {
          addToBuckets(services, action, `${providerLabel}/${svc}`);
          return;
        }
        if (parts.length === 7 && parts[5] === "prices" && (parts[6] ?? "").endsWith(".jsonc")) {
          bumpGroupedCounts(tariffsByProvider, providerLabel, action);
          return;
        }
        if (parts.length === 7 && parts[5] === "bindings" && (parts[6] ?? "").endsWith(".jsonc")) {
          bumpGroupedCounts(bindingsByProvider, providerLabel, action);
          return;
        }
      }
    }

    // Benchmarks: benchmarks/<ns>/<id>/benchmark.jsonc
    if (top === "benchmarks" && parts.length === 4 && parts[3] === "benchmark.jsonc") {
      addToBuckets(benchmarks, action, compactScopedId(parts[1] ?? "", parts[2] ?? ""));
      return;
    }

    // Benchmark Results: results/<ns>/<benchmark>/<key>.jsonc
    if (
      top === "results" &&
      parts.length >= 4 &&
      (parts[parts.length - 1] ?? "").endsWith(".jsonc")
    ) {
      const lab = parts[1] ?? "unknown";
      const bench = parts[2] ?? "unknown";
      bumpCounts(resultCounts, action);
      bumpGroupedCounts(resultsByLab, lab, action);
      benchmarksTouched.add(bench);
      return;
    }

    // Standalone Resources: resources/<ns>/<id>/resource.jsonc or resources/<ns>/<key>.jsonc
    if (top === "resources" && (parts[parts.length - 1] ?? "").endsWith(".jsonc")) {
      if (parts.length === 4 && parts[3] === "resource.jsonc") {
        addToBuckets(resources, action, `${parts[1]}/${parts[2]}`);
        return;
      }
      if (parts.length === 3) {
        addToBuckets(resources, action, `${parts[1]}/${stripExt(parts[2] ?? "")}`);
        return;
      }
    }

    // Supporting catalog directories
    if (top === "sources" && filePath.endsWith(".jsonc")) {
      bumpCounts(supporting.sources, action);
      return;
    }
    if (top === "coverage" && filePath.endsWith(".jsonc")) {
      bumpCounts(supporting.coverages, action);
      return;
    }
    if (top === "calendars" && filePath.endsWith(".jsonc")) {
      bumpCounts(supporting.calendars, action);
      return;
    }
    if (top === "vocab" && filePath.endsWith(".jsonc")) {
      bumpCounts(supporting.vocabs, action);
      return;
    }
    if (top === "history" && filePath.endsWith(".jsonc")) {
      bumpCounts(supporting.histories, action);
      return;
    }

    // Non-catalog files (tools, workflows, schemas, rules, docs, tests, etc.)
    addToBuckets(otherFiles, action, filePath);
  };

  for (const entry of entries) {
    const code = entry.statusCode.toUpperCase();
    switch (code) {
      case "A":
      case "C":
        classifySingle(entry.path, "added");
        break;
      case "D":
        classifySingle(entry.path, "removed");
        break;
      case "R":
        if (entry.oldPath) {
          classifySingle(entry.oldPath, "removed");
        }
        classifySingle(entry.path, "added");
        break;
      default:
        classifySingle(entry.path, "updated");
        break;
    }
  }

  return {
    totalFiles: entries.length,
    orgs: finalizeBuckets(orgs),
    modelsByLab: finalizeGroupedBuckets(modelsByLab),
    snapshotsByLab,
    providers: finalizeBuckets(providers),
    services: finalizeBuckets(services),
    tariffsByProvider,
    bindingsByProvider,
    benchmarks: finalizeBuckets(benchmarks),
    results: {
      counts: resultCounts,
      byLab: resultsByLab,
      benchmarksTouched,
    },
    resources: finalizeBuckets(resources),
    events: finalizeBuckets(events),
    supporting,
    otherFiles: finalizeBuckets(otherFiles),
  };
}

function totalBucketCount(b: ActionBuckets): number {
  return b.added.length + b.updated.length + b.removed.length;
}

function totalActionCounts(c: ActionCounts): number {
  return c.added + c.updated + c.removed;
}

function formatActionDeltaTag(c: ActionCounts): string {
  const parts: string[] = [];
  if (c.added > 0) parts.push(`+${formatCount(c.added)}`);
  if (c.updated > 0) parts.push(`~${formatCount(c.updated)}`);
  if (c.removed > 0) parts.push(`-${formatCount(c.removed)}`);
  return parts.join(", ");
}

function formatBucketCounts(b: ActionBuckets): ActionCounts {
  return {
    added: b.added.length,
    updated: b.updated.length,
    removed: b.removed.length,
  };
}

function formatInlineList(
  items: readonly string[],
  limit: number,
  overflowStyle: "parens" | "comma" = "parens",
): string {
  const shown = items.slice(0, limit).map((item) => `\`${item}\``);
  const remaining = items.length - shown.length;
  if (remaining > 0) {
    return overflowStyle === "comma"
      ? `${shown.join(", ")}, +${formatCount(remaining)} more`
      : `${shown.join(", ")} (+${formatCount(remaining)} more)`;
  }
  return shown.join(", ");
}

function formatNamedBucketBullet(
  label: string,
  bucket: ActionBuckets,
  maxInlineItems: number,
): string | undefined {
  const counts = formatBucketCounts(bucket);
  if (totalActionCounts(counts) === 0) return undefined;

  const segments: string[] = [];
  const onlyAdded = counts.added > 0 && counts.updated === 0 && counts.removed === 0;
  const onlyUpdated = counts.updated > 0 && counts.added === 0 && counts.removed === 0;
  const onlyRemoved = counts.removed > 0 && counts.added === 0 && counts.updated === 0;

  if (onlyAdded) {
    return `- **${label}** (+${formatCount(counts.added)}): ${formatInlineList(bucket.added, maxInlineItems)}`;
  }
  if (onlyUpdated) {
    return `- **${label}** (~${formatCount(counts.updated)} updated): ${formatInlineList(bucket.updated, maxInlineItems)}`;
  }
  if (onlyRemoved) {
    return `- **${label}** (-${formatCount(counts.removed)} removed): ${formatInlineList(bucket.removed, maxInlineItems)}`;
  }

  const perActionCap = Math.max(3, Math.floor(maxInlineItems / 2));
  if (counts.added > 0) {
    segments.push(`added ${formatInlineList(bucket.added, perActionCap)}`);
  }
  if (counts.updated > 0) {
    segments.push(`updated ${formatInlineList(bucket.updated, perActionCap)}`);
  }
  if (counts.removed > 0) {
    segments.push(`removed ${formatInlineList(bucket.removed, perActionCap)}`);
  }
  return `- **${label}** (${formatActionDeltaTag(counts)}): ${segments.join("; ")}`;
}

function formatGroupedCountBullet(
  label: string,
  groupWord: string,
  map: Map<string, ActionCounts>,
  maxGroups: number,
): string | undefined {
  if (map.size === 0) return undefined;
  const total: ActionCounts = { added: 0, updated: 0, removed: 0 };
  const sorted = [...map.entries()].sort(([aName, aCounts], [bName, bCounts]) => {
    const diff = totalActionCounts(bCounts) - totalActionCounts(aCounts);
    return diff !== 0 ? diff : codePointCompare(aName, bName);
  });

  for (const [, counts] of sorted) {
    total.added += counts.added;
    total.updated += counts.updated;
    total.removed += counts.removed;
  }

  const shown = sorted.slice(0, maxGroups).map(([name, counts]) => {
    return `\`${name}\` (${formatActionDeltaTag(counts)})`;
  });
  const remaining = sorted.length - shown.length;
  const groupUnit = sorted.length === 1 ? groupWord : `${groupWord}s`;
  const overflow =
    remaining > 0
      ? ` (+${formatCount(remaining)} more ${remaining === 1 ? groupWord : `${groupWord}s`})`
      : "";

  return `- **${label}** (${formatActionDeltaTag(total)} across ${formatCount(sorted.length)} ${groupUnit}): ${shown.join(", ")}${overflow}`;
}

function formatModelsByLabLines(
  modelsByLab: Map<string, ActionBuckets>,
  maxLinesPerSection: number,
  maxItemsPerGroup: number,
): string[] {
  if (modelsByLab.size === 0) return [];

  const total: ActionCounts = { added: 0, updated: 0, removed: 0 };
  const sortedLabs = [...modelsByLab.entries()].sort(([aLab, aBucket], [bLab, bBucket]) => {
    const diff = totalBucketCount(bBucket) - totalBucketCount(aBucket);
    return diff !== 0 ? diff : codePointCompare(aLab, bLab);
  });

  for (const [, bucket] of sortedLabs) {
    total.added += bucket.added.length;
    total.updated += bucket.updated.length;
    total.removed += bucket.removed.length;
  }

  const labUnit = sortedLabs.length === 1 ? "lab" : "labs";
  const lines: string[] = [
    `- **Models** (${formatActionDeltaTag(total)} across ${formatCount(sortedLabs.length)} ${labUnit}):`,
  ];

  const cap = Math.max(1, maxLinesPerSection);
  const visibleLabs = sortedLabs.slice(0, cap);

  for (const [lab, bucket] of visibleLabs) {
    const parts: string[] = [];
    if (bucket.added.length > 0) {
      parts.push(
        `+${formatCount(bucket.added.length)} (${formatInlineList(bucket.added, maxItemsPerGroup, "comma")})`,
      );
    }
    if (bucket.updated.length > 0) {
      parts.push(
        `~${formatCount(bucket.updated.length)} updated (${formatInlineList(bucket.updated, maxItemsPerGroup, "comma")})`,
      );
    }
    if (bucket.removed.length > 0) {
      parts.push(
        `-${formatCount(bucket.removed.length)} removed (${formatInlineList(bucket.removed, maxItemsPerGroup, "comma")})`,
      );
    }
    lines.push(`  - \`${lab}\`: ${parts.join(", ")}`);
  }

  const hiddenLabs = sortedLabs.slice(cap);
  if (hiddenLabs.length > 0) {
    const hiddenCounts: ActionCounts = { added: 0, updated: 0, removed: 0 };
    for (const [, bucket] of hiddenLabs) {
      hiddenCounts.added += bucket.added.length;
      hiddenCounts.updated += bucket.updated.length;
      hiddenCounts.removed += bucket.removed.length;
    }
    const moreLabel = hiddenLabs.length === 1 ? "lab" : "labs";
    lines.push(
      `  - *+${formatCount(hiddenLabs.length)} more ${moreLabel} (${formatActionDeltaTag(hiddenCounts)})*`,
    );
  }

  return lines;
}

function formatResultsLines(
  results: CatalogChangeSummary["results"],
  maxResultLabs: number,
): string[] {
  const { counts, byLab, benchmarksTouched } = results;
  if (totalActionCounts(counts) === 0) return [];

  const net = counts.added - counts.removed;
  const netStr = net >= 0 ? `+${formatCount(net)}` : `-${formatCount(Math.abs(net))}`;
  const labCount = byLab.size;
  const benchCount = benchmarksTouched.size;
  const labUnit = labCount === 1 ? "lab" : "labs";
  const benchUnit = benchCount === 1 ? "benchmark" : "benchmarks";

  const detailParts: string[] = [];
  if (counts.added > 0) detailParts.push(`+${formatCount(counts.added)} added`);
  if (counts.updated > 0) detailParts.push(`~${formatCount(counts.updated)} updated`);
  if (counts.removed > 0) detailParts.push(`-${formatCount(counts.removed)} removed`);

  const headline =
    counts.updated === 0 && counts.removed === 0
      ? `- **Benchmark Results**: +${formatCount(counts.added)} added across ${formatCount(labCount)} ${labUnit} & ${formatCount(benchCount)} ${benchUnit}`
      : `- **Benchmark Results**: ${netStr} net (${detailParts.join(", ")}) across ${formatCount(labCount)} ${labUnit} & ${formatCount(benchCount)} ${benchUnit}`;

  const sortedLabs = [...byLab.entries()].sort(([aLab, aCounts], [bLab, bCounts]) => {
    const diff = totalActionCounts(bCounts) - totalActionCounts(aCounts);
    return diff !== 0 ? diff : codePointCompare(aLab, bLab);
  });

  if (sortedLabs.length === 0) {
    return [headline];
  }

  const shown = sortedLabs
    .slice(0, maxResultLabs)
    .map(([lab, c]) => `\`${lab}\` (${formatActionDeltaTag(c)})`);
  const remaining = sortedLabs.length - shown.length;
  const overflow =
    remaining > 0 ? ` (+${formatCount(remaining)} more ${remaining === 1 ? "lab" : "labs"})` : "";

  return [headline, `  - By lab: ${shown.join(", ")}${overflow}`];
}

function formatSupportingLine(supporting: CatalogChangeSummary["supporting"]): string | undefined {
  const pairs: Array<[string, ActionCounts]> = [
    ["families", supporting.families],
    ["coverages", supporting.coverages],
    ["sources", supporting.sources],
    ["icons", supporting.icons],
    ["calendars", supporting.calendars],
    ["vocabs", supporting.vocabs],
    ["history", supporting.histories],
  ];

  const items: string[] = [];
  for (const [label, counts] of pairs) {
    if (totalActionCounts(counts) > 0) {
      items.push(`${label} (${formatActionDeltaTag(counts)})`);
    }
  }

  if (items.length === 0) return undefined;
  return `- **Other Catalog Metadata**: ${items.join(" · ")}`;
}

function shortRef(commit: string): string {
  return commit.trim().slice(0, 8);
}

function hasCatalogChanges(summary: CatalogChangeSummary): boolean {
  return (
    totalBucketCount(summary.orgs) > 0 ||
    summary.modelsByLab.size > 0 ||
    summary.snapshotsByLab.size > 0 ||
    totalBucketCount(summary.providers) > 0 ||
    totalBucketCount(summary.services) > 0 ||
    summary.tariffsByProvider.size > 0 ||
    summary.bindingsByProvider.size > 0 ||
    totalBucketCount(summary.benchmarks) > 0 ||
    totalActionCounts(summary.results.counts) > 0 ||
    totalBucketCount(summary.resources) > 0 ||
    totalBucketCount(summary.events) > 0 ||
    totalActionCounts(summary.supporting.families) > 0 ||
    totalActionCounts(summary.supporting.sources) > 0 ||
    totalActionCounts(summary.supporting.icons) > 0 ||
    totalActionCounts(summary.supporting.coverages) > 0 ||
    totalActionCounts(summary.supporting.calendars) > 0 ||
    totalActionCounts(summary.supporting.vocabs) > 0 ||
    totalActionCounts(summary.supporting.histories) > 0
  );
}

/**
 * Pure release-notes generator for `CCH-HQ/model-registry` rolling `latest-json` releases.
 * Produces clean Markdown with UTC timestamp, catalog KPI counts, compact diff summary,
 * and compatible `cch-plus.com` feed links, without any file checksum or hash boilerplate.
 */
export function buildReleaseNotes(input: BuildReleaseNotesInput): string {
  const { manifest, registry } = input;
  const limits = {
    maxLinesPerSection: input.limits?.maxLinesPerSection ?? DEFAULT_MAX_LINES_PER_SECTION,
    maxItemsPerGroup: input.limits?.maxItemsPerGroup ?? DEFAULT_MAX_ITEMS_PER_GROUP,
    maxInlineItems: input.limits?.maxInlineItems ?? DEFAULT_MAX_INLINE_ITEMS,
    maxResultLabs: input.limits?.maxResultLabs ?? DEFAULT_MAX_RESULT_LABS,
    maxCommits: input.limits?.maxCommits ?? DEFAULT_MAX_COMMITS,
  };

  const updatedUtc = normalizeUtcTimestamp(manifest.asOf);
  const counts = manifest.counts;
  const modelVendorCount = input.modelVendorCount ?? computeModelVendorCount(registry);
  const orgCount = counts.orgs ?? registry?.entities?.orgs?.length ?? 0;
  const providerCount = counts.providers ?? 0;
  const modelCount = counts.models ?? registry?.entities?.models?.length ?? 0;
  const familyCount = counts.families ?? registry?.entities?.families?.length ?? 0;
  const snapshotCount = counts.snapshots ?? 0;
  const benchmarkCount = counts.benchmarks ?? 0;
  const resultCount = counts.results ?? 0;
  const tariffCount = counts.tariffs ?? 0;
  const bindingCount = counts.bindings ?? 0;
  const serviceCount = counts.services ?? 0;
  const resourceCount = counts.resources ?? 0;
  const coverageCount = counts.coverages ?? 0;
  const eventCount = counts.events ?? 0;
  const iconCount = counts.icons ?? 0;
  const sourceCount = counts.sources ?? 0;
  const totalCount = counts.total ?? 0;

  const lines: string[] = [
    "## Model Registry JSON Snapshot",
    "",
    `- **Updated (UTC)**: \`${updatedUtc}\``,
  ];

  if (manifest.formatVersion) {
    lines.push(`- **Format Version**: \`${manifest.formatVersion}\``);
  }

  lines.push(
    "",
    "### Snapshot Overview",
    "",
    "| Metric | Count | Details |",
    "|---|---:|---|",
    `| **Model Vendors / Labs** | ${formatCount(modelVendorCount)} | ${formatCount(orgCount)} orgs · ${formatCount(providerCount)} providers |`,
    `| **Models** | ${formatCount(modelCount)} | ${formatCount(familyCount)} families · ${formatCount(snapshotCount)} snapshots |`,
    `| **Benchmarks** | ${formatCount(benchmarkCount)} | ${formatCount(resultCount)} results |`,
    `| **Pricing Tariffs** | ${formatCount(tariffCount)} | ${formatCount(bindingCount)} bindings · ${formatCount(serviceCount)} services · ${formatCount(resourceCount)} resources |`,
    `| **Total Catalog Records** | ${formatCount(totalCount)} | ${formatCount(coverageCount)} coverages · ${formatCount(eventCount)} events · ${formatCount(iconCount)} icons · ${formatCount(sourceCount)} sources |`,
  );

  const officialCounts = input.officialRegistry?.counts ?? manifest.officialCounts;
  if (officialCounts) {
    const offModels = officialCounts.models ?? 0;
    const offProviders = officialCounts.providers ?? 0;
    const offServices = officialCounts.services ?? 0;
    const offTariffs = officialCounts.tariffs ?? 0;
    const offTotal = officialCounts.total ?? 0;
    const aliasModelCount = Object.keys(
      input.officialRegistry?.computed?.externalRoutingAliases ?? {},
    ).length;
    const aliasPart =
      aliasModelCount > 0 ? ` · ${formatCount(aliasModelCount)} models w/ routing aliases` : "";
    lines.push(
      `| **Official-Only Snapshot (\`registry.official.json\`)** | ${formatCount(offModels)} | ${formatCount(offProviders)} providers · ${formatCount(offServices)} services · ${formatCount(offTariffs)} tariffs · ${formatCount(offTotal)} records${aliasPart} (excludes resellers & undeployed open-weights) |`,
    );
  }

  lines.push("", "### Latest Update Summary", "");

  const commit = input.commit?.trim() || manifest.commit?.trim() || undefined;
  const prevCommit = input.prevCommit?.trim() || undefined;
  const effectiveMode: DiffMode =
    input.diffMode ??
    (!prevCommit ? "no_previous" : prevCommit === commit ? "same_commit" : "range");

  const diffEntries = input.diffEntries ?? [];
  const commitSubjects = (input.commitSubjects ?? [])
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  if (effectiveMode === "same_commit") {
    lines.push(
      "Re-published snapshot from the same commit (no incremental catalog diff since the previous release).",
    );
    if (commitSubjects.length > 0) {
      lines.push("", `- **Latest commit**: ${commitSubjects[0]}`);
    }
  } else if (effectiveMode === "no_previous") {
    lines.push(
      "Initial snapshot release (no prior release commit available for incremental diff).",
    );
    if (commitSubjects.length > 0) {
      lines.push("", `- **Latest commit**: ${commitSubjects[0]}`);
    }
  } else {
    const summary = summarizeCatalogChanges(diffEntries);
    const repoSlug = input.repo?.trim();
    const comparePart =
      prevCommit && commit
        ? repoSlug
          ? `([\`${shortRef(prevCommit)}..${shortRef(commit)}\`](https://github.com/${repoSlug}/compare/${shortRef(prevCommit)}...${shortRef(commit)}))`
          : `(\`${shortRef(prevCommit)}..${shortRef(commit)}\`)`
        : "";

    const commitCountLabel =
      commitSubjects.length > 0
        ? `**${formatCount(commitSubjects.length)}** ${commitSubjects.length === 1 ? "commit" : "commits"}, `
        : "";
    const fileCountLabel = `**${formatCount(summary.totalFiles)}** ${summary.totalFiles === 1 ? "file" : "files"} changed`;

    lines.push(
      `Changes since previous snapshot${comparePart ? ` ${comparePart}` : ""} — ${commitCountLabel}${fileCountLabel}:`,
      "",
    );

    const changeBullets: string[] = [];

    const orgLine = formatNamedBucketBullet(
      "Organizations / Labs",
      summary.orgs,
      limits.maxInlineItems,
    );
    if (orgLine) changeBullets.push(orgLine);

    const modelLines = formatModelsByLabLines(
      summary.modelsByLab,
      limits.maxLinesPerSection,
      limits.maxItemsPerGroup,
    );
    changeBullets.push(...modelLines);

    const snapshotLine = formatGroupedCountBullet(
      "Snapshots",
      "lab",
      summary.snapshotsByLab,
      limits.maxInlineItems,
    );
    if (snapshotLine) changeBullets.push(snapshotLine);

    const providerLine = formatNamedBucketBullet(
      "API Providers",
      summary.providers,
      limits.maxInlineItems,
    );
    if (providerLine) changeBullets.push(providerLine);

    const serviceLine = formatNamedBucketBullet(
      "Services",
      summary.services,
      limits.maxInlineItems,
    );
    if (serviceLine) changeBullets.push(serviceLine);

    const tariffLine = formatGroupedCountBullet(
      "Tariffs",
      "provider",
      summary.tariffsByProvider,
      limits.maxInlineItems,
    );
    if (tariffLine) changeBullets.push(tariffLine);

    const bindingLine = formatGroupedCountBullet(
      "Bindings",
      "provider",
      summary.bindingsByProvider,
      limits.maxInlineItems,
    );
    if (bindingLine) changeBullets.push(bindingLine);

    const resourceLine = formatNamedBucketBullet(
      "Resources",
      summary.resources,
      limits.maxInlineItems,
    );
    if (resourceLine) changeBullets.push(resourceLine);

    const benchmarkLine = formatNamedBucketBullet(
      "Benchmarks",
      summary.benchmarks,
      limits.maxInlineItems,
    );
    if (benchmarkLine) changeBullets.push(benchmarkLine);

    const resultLines = formatResultsLines(summary.results, limits.maxResultLabs);
    changeBullets.push(...resultLines);

    const eventLine = formatNamedBucketBullet(
      "Lifecycle Events",
      summary.events,
      limits.maxInlineItems,
    );
    if (eventLine) changeBullets.push(eventLine);

    const supportingLine = formatSupportingLine(summary.supporting);
    if (supportingLine) changeBullets.push(supportingLine);

    const catalogTouched = hasCatalogChanges(summary);
    const otherTotal = totalBucketCount(summary.otherFiles);

    if (otherTotal > 0) {
      if (catalogTouched) {
        changeBullets.push(
          `- **Tooling, Workflows & Docs**: ${formatCount(otherTotal)} ${otherTotal === 1 ? "file" : "files"} (${formatActionDeltaTag(formatBucketCounts(summary.otherFiles))})`,
        );
      } else {
        changeBullets.push("- **Catalog Data**: No catalog entity changes in this release.");
        const otherLine = formatNamedBucketBullet(
          "Tooling, Workflows & Docs",
          summary.otherFiles,
          Math.min(limits.maxInlineItems, 10),
        );
        if (otherLine) changeBullets.push(otherLine);
      }
    } else if (!catalogTouched) {
      changeBullets.push("- No catalog file changes in this commit range.");
    }

    lines.push(...changeBullets);

    if (commitSubjects.length > 0) {
      lines.push("", "**Included Commits**", "");
      const visibleCommits = commitSubjects.slice(0, limits.maxCommits);
      for (const subject of visibleCommits) {
        lines.push(`- ${subject}`);
      }
      const hiddenCommits = commitSubjects.length - visibleCommits.length;
      if (hiddenCommits > 0) {
        lines.push(
          `- *+${formatCount(hiddenCommits)} more ${hiddenCommits === 1 ? "commit" : "commits"}*`,
        );
      }
    }
  }

  lines.push(
    "",
    "### Compatible Pricing Feeds & Catalog",
    "",
    "Ready-to-use compatible model pricing tables and the interactive catalog on [cch-plus.com](https://cch-plus.com/models-catalog):",
    "",
    `- **CCHP Pricing Table**: ${CCH_PLUS_LINKS.cchpPricing}`,
    `- **New API Pricing Table**: ${CCH_PLUS_LINKS.newApiPricing}`,
    `- **New API Tiered Pricing Table**: ${CCH_PLUS_LINKS.newApiTieredPricing}`,
    `- **Interactive Model & Pricing Catalog**: ${CCH_PLUS_LINKS.modelsCatalog}`,
    "",
  );

  return lines.join("\n");
}

function gitCommitExists(rootDir: string, refSpec: string): boolean {
  try {
    execFileSync("git", ["cat-file", "-e", `${refSpec}^{commit}`], {
      cwd: rootDir,
      stdio: "ignore",
    });
    return true;
  } catch {
    return false;
  }
}

function gitResolveCommit(rootDir: string, refSpec: string): string | undefined {
  try {
    const out = execFileSync("git", ["rev-parse", "--verify", "--quiet", `${refSpec}^{commit}`], {
      cwd: rootDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
    return out.length > 0 ? out : undefined;
  } catch {
    return undefined;
  }
}

function gitSingleCommitSubject(rootDir: string, refSpec: string): string | undefined {
  try {
    const out = execFileSync("git", ["show", "-s", "--format=%s", refSpec], {
      cwd: rootDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
    return out.length > 0 ? out : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Inspect Git history between `prevCommit` and `commit` using `git diff --name-status`
 * and `git log --format=%s`, with graceful fallback when commits are missing or equal.
 */
export function collectGitChangelog(
  rootDir: string,
  options: { prevCommit?: string; commit?: string },
): GitChangelogData {
  const resolvedCommit = options.commit?.trim()
    ? (gitResolveCommit(rootDir, options.commit.trim()) ?? options.commit.trim())
    : gitResolveCommit(rootDir, "HEAD");

  const rawPrev = options.prevCommit?.trim();
  const resolvedPrev = rawPrev ? gitResolveCommit(rootDir, rawPrev) : undefined;

  if (!rawPrev || !resolvedPrev) {
    const subject = resolvedCommit ? gitSingleCommitSubject(rootDir, resolvedCommit) : undefined;
    return {
      mode: "no_previous",
      commit: resolvedCommit,
      diffEntries: [],
      commitSubjects: subject ? [subject] : [],
    };
  }

  if (resolvedCommit && resolvedPrev === resolvedCommit) {
    const subject = gitSingleCommitSubject(rootDir, resolvedCommit);
    return {
      mode: "same_commit",
      prevCommit: resolvedPrev,
      commit: resolvedCommit,
      diffEntries: [],
      commitSubjects: subject ? [subject] : [],
    };
  }

  if (!resolvedCommit || !gitCommitExists(rootDir, resolvedCommit)) {
    return {
      mode: "no_previous",
      prevCommit: resolvedPrev,
      commit: resolvedCommit,
      diffEntries: [],
      commitSubjects: [],
    };
  }

  const diffOutput = execFileSync(
    "git",
    [
      "-c",
      "core.quotepath=false",
      "diff",
      "--name-status",
      "-z",
      "-M",
      resolvedPrev,
      resolvedCommit,
    ],
    {
      cwd: rootDir,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  const diffEntries = parseGitNameStatus(diffOutput);

  let commitSubjects: string[] = [];
  try {
    const logOutput = execFileSync(
      "git",
      ["log", "--format=%s", `${resolvedPrev}..${resolvedCommit}`],
      {
        cwd: rootDir,
        encoding: "utf8",
        maxBuffer: 16 * 1024 * 1024,
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    commitSubjects = logOutput
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
  } catch {
    commitSubjects = [];
  }

  return {
    mode: "range",
    prevCommit: resolvedPrev,
    commit: resolvedCommit,
    diffEntries,
    commitSubjects,
  };
}

interface ParsedCliFlags {
  manifest: string;
  registry: string;
  officialRegistry?: string;
  root: string;
  prevCommit?: string;
  commit?: string;
  repo?: string;
  out?: string;
  maxLines?: number;
  help: boolean;
}

const USAGE_TEXT = [
  "Usage: bun tools/release-notes.ts [options]",
  "",
  "Generate compact Markdown release notes for the rolling latest-json snapshot.",
  "",
  "Options:",
  "  --manifest <path>           Path to manifest.json (default: dist/manifest.json)",
  "  --registry <path>           Path to registry.json (default: dist/registry.json)",
  "  --official-registry <path>  Path to registry.official.json (optional)",
  "  --root <dir>                Git repository root directory (default: cwd)",
  "  --prev-commit <sha>         Previous release commit SHA for incremental changelog",
  "  --commit <sha>              Current release commit SHA (default: manifest.commit or HEAD)",
  "  --repo <owner/name>         GitHub repository slug for compare links (optional)",
  "  --out <path>                Write Markdown release notes to file (default: stdout)",
  "  --max-lines <n>             Maximum lines per changelog section (default: 15)",
  "  --help                      Show this help message",
].join("\n");

function parseCliArgs(argv: readonly string[], cwd: string): ParsedCliFlags {
  const parsed: ParsedCliFlags = {
    manifest: path.resolve(cwd, "dist/manifest.json"),
    registry: path.resolve(cwd, "dist/registry.json"),
    root: cwd,
    help: false,
  };

  const valueFlags = new Set([
    "manifest",
    "registry",
    "official-registry",
    "root",
    "prev-commit",
    "commit",
    "repo",
    "out",
    "max-lines",
  ]);

  const applyFlag = (key: string, val: string): void => {
    switch (key) {
      case "manifest":
        parsed.manifest = path.resolve(cwd, val);
        break;
      case "registry":
        parsed.registry = path.resolve(cwd, val);
        break;
      case "official-registry":
        parsed.officialRegistry = path.resolve(cwd, val);
        break;
      case "root":
        parsed.root = path.resolve(cwd, val);
        break;
      case "prev-commit":
        parsed.prevCommit = val.trim() || undefined;
        break;
      case "commit":
        parsed.commit = val.trim() || undefined;
        break;
      case "repo":
        parsed.repo = val.trim() || undefined;
        break;
      case "out":
        parsed.out = path.resolve(cwd, val);
        break;
      case "max-lines": {
        const n = Number(val);
        if (!Number.isInteger(n) || n < 1) {
          throw new Error(`Invalid --max-lines value '${val}': expected a positive integer.`);
        }
        parsed.maxLines = n;
        break;
      }
      default:
        throw new Error(`Unknown flag '--${key}'. Run with --help for usage.`);
    }
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === "--help" || arg === "-h") {
      parsed.help = true;
      continue;
    }
    if (!arg.startsWith("--")) {
      throw new Error(`Unexpected positional argument '${arg}'. Run with --help for usage.`);
    }
    const eqIdx = arg.indexOf("=");
    if (eqIdx > 2) {
      const key = arg.slice(2, eqIdx);
      const val = arg.slice(eqIdx + 1);
      if (!valueFlags.has(key)) {
        throw new Error(`Unknown flag '--${key}'. Run with --help for usage.`);
      }
      applyFlag(key, val);
    } else {
      const key = arg.slice(2);
      if (!valueFlags.has(key)) {
        throw new Error(`Unknown flag '--${key}'. Run with --help for usage.`);
      }
      const next = argv[i + 1];
      if (next === undefined || next.startsWith("--")) {
        throw new Error(`Missing value for flag '--${key}'.`);
      }
      applyFlag(key, next);
      i += 1;
    }
  }

  return parsed;
}

export function runReleaseNotesCli(
  argv: readonly string[],
  cwd: string = process.cwd(),
): CliResult {
  try {
    const flags = parseCliArgs(argv, cwd);
    if (flags.help) {
      return { exitCode: 0, stdout: `${USAGE_TEXT}\n`, stderr: "" };
    }

    const manifest = JSON.parse(readFileSync(flags.manifest, "utf8")) as ReleaseNotesManifestInput;
    const registry = JSON.parse(readFileSync(flags.registry, "utf8")) as ReleaseNotesRegistryInput;
    const officialRegistry = flags.officialRegistry
      ? (JSON.parse(
          readFileSync(flags.officialRegistry, "utf8"),
        ) as ReleaseNotesOfficialRegistryInput)
      : undefined;

    const effectiveCommit = flags.commit ?? manifest.commit;
    const gitData = collectGitChangelog(flags.root, {
      prevCommit: flags.prevCommit,
      commit: effectiveCommit,
    });

    const notes = buildReleaseNotes({
      manifest,
      registry,
      officialRegistry,
      commit: gitData.commit ?? effectiveCommit,
      prevCommit: gitData.prevCommit ?? flags.prevCommit,
      repo: flags.repo,
      diffMode: gitData.mode,
      diffEntries: gitData.diffEntries,
      commitSubjects: gitData.commitSubjects,
      limits: flags.maxLines ? { maxLinesPerSection: flags.maxLines } : undefined,
    });

    if (flags.out) {
      mkdirSync(path.dirname(flags.out), { recursive: true });
      writeFileSync(flags.out, notes, "utf8");
      return { exitCode: 0, stdout: "", stderr: "" };
    }

    return { exitCode: 0, stdout: notes, stderr: "" };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      exitCode: 1,
      stdout: "",
      stderr: `[release-notes] ERROR: ${msg}\n`,
    };
  }
}

if (import.meta.main) {
  const res = runReleaseNotesCli(process.argv.slice(2));
  if (res.stdout) process.stdout.write(res.stdout);
  if (res.stderr) process.stderr.write(res.stderr);
  process.exit(res.exitCode);
}
