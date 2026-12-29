import { type History, historySchema } from "../schemas/index.ts";
import {
  deepCloneJson,
  deepJsonEqual,
  deleteByJsonPointer,
  encodeJsonPointer,
  makeDiagnostic,
  type RegistryCatalog,
  type RuleDiagnostic,
  resolveTimestampBoundaryMs,
  setByJsonPointer,
} from "./types.ts";

export interface ReplayOptions {
  /** Valid/effective time instant (ISO-8601 datetime with offset or YYYY-MM-DD). */
  asOf: string;
  /** Knowledge/recording time instant (ISO-8601 datetime with offset). Defaults to unbounded (all known). */
  knownAt?: string;
  /** Optional starting document state before applying patches. */
  initialState?: unknown;
}

export interface ReplayResult {
  state: unknown;
  revision?: string;
  appliedChangeIds: string[];
  retractedChangeIds: string[];
  supersededChangeIds: string[];
  skippedByTimeChangeIds: string[];
}

function toBoundaryMs(raw: string | undefined, kind: "start" | "end"): number | undefined {
  return resolveTimestampBoundaryMs(raw, kind);
}

function getEffectiveStartMs(entry: History): number {
  const eff = entry.effective;
  const candidate =
    eff.kind === "effective"
      ? (eff.from ?? entry.observedAt ?? entry.recordedAt)
      : (eff.observedOn ?? eff.from ?? entry.observedAt ?? entry.recordedAt);
  return toBoundaryMs(candidate, "start") ?? 0;
}

function getRecordedMs(entry: History): number {
  const ms = Date.parse(entry.recordedAt);
  return Number.isNaN(ms) ? 0 : ms;
}

/**
 * Determine which history entries are currently active (not retracted and not superseded)
 * among the set of entries already known at `knownAt`.
 *
 * Retraction chains are evaluated from newest `recordedAt` to oldest so retracting a retraction
 * cleanly restores the original entry!
 */
function resolveActiveHistoryEntries(knownEntries: History[]): {
  active: History[];
  retractedIds: Set<string>;
  supersededIds: Set<string>;
} {
  const byId = new Map<string, History>();
  for (const e of knownEntries) {
    byId.set(e.changeId, e);
  }

  // Evaluate retractions newest-first so if C retracts B and B retracts A, B is inactive and A remains restored.
  const newestFirst = [...knownEntries].sort((a, b) => {
    const diff = getRecordedMs(b) - getRecordedMs(a);
    return diff !== 0 ? diff : b.changeId.localeCompare(a.changeId);
  });

  const retractedIds = new Set<string>();
  for (const entry of newestFirst) {
    if (retractedIds.has(entry.changeId)) {
      continue;
    }
    if (entry.retracts && byId.has(entry.retracts)) {
      retractedIds.add(entry.retracts);
    }
  }

  // Evaluate supersession among non-retracted entries
  const supersededIds = new Set<string>();
  for (const entry of knownEntries) {
    if (retractedIds.has(entry.changeId)) {
      continue;
    }
    if (entry.supersedes && byId.has(entry.supersedes)) {
      supersededIds.add(entry.supersedes);
    }
  }

  const active = knownEntries.filter(
    (e) => !retractedIds.has(e.changeId) && !supersededIds.has(e.changeId),
  );
  return { active, retractedIds, supersededIds };
}

function sortForReplay(entries: History[]): History[] {
  return [...entries].sort((a, b) => {
    // initial_record always goes first
    if (a.changeKind === "initial_record" && b.changeKind !== "initial_record") {
      return -1;
    }
    if (b.changeKind === "initial_record" && a.changeKind !== "initial_record") {
      return 1;
    }
    const effDiff = getEffectiveStartMs(a) - getEffectiveStartMs(b);
    if (effDiff !== 0) {
      return effDiff;
    }
    const recDiff = getRecordedMs(a) - getRecordedMs(b);
    if (recDiff !== 0) {
      return recDiff;
    }
    return a.changeId.localeCompare(b.changeId);
  });
}

function applyEntryPatches(state: unknown, entry: History): unknown {
  let current = state;
  for (const patch of entry.patches) {
    if (patch.op === "add") {
      current = setByJsonPointer(current, patch.path, patch.newValue, "add");
    } else if (patch.op === "replace") {
      current = setByJsonPointer(current, patch.path, patch.newValue, "replace");
    } else if (patch.op === "remove") {
      current = deleteByJsonPointer(current, patch.path);
    }
  }
  return current;
}

/**
 * Bitemporal replay engine (Spec §4.3, T28):
 * Given append-only history entries for a single entity, reconstructs the exact state
 * valid at `asOf` as known at `knownAt`, applying initial records, updates, errata,
 * supersessions, retractions, and restorations.
 */
export function replayHistory(entries: readonly History[], options: ReplayOptions): ReplayResult {
  const asOfMs = toBoundaryMs(options.asOf, "end");
  if (asOfMs === undefined) {
    throw new Error(`Invalid asOf timestamp: '${options.asOf}'`);
  }
  const knownAtMs = options.knownAt ? toBoundaryMs(options.knownAt, "end") : undefined;
  if (options.knownAt && knownAtMs === undefined) {
    throw new Error(`Invalid knownAt timestamp: '${options.knownAt}'`);
  }

  // Axis 1: Knowledge time (`recordedAt <= knownAt`)
  const knownEntries = entries.filter((e) => {
    if (knownAtMs === undefined) {
      return true;
    }
    return getRecordedMs(e) <= knownAtMs;
  });

  // Resolve retractions & supersessions strictly within what is known at `knownAt`
  const { active, retractedIds, supersededIds } = resolveActiveHistoryEntries(knownEntries);

  // Axis 2: Valid / effective time (`asOf`)
  const applicable: History[] = [];
  const skippedByTimeChangeIds: string[] = [];

  for (const entry of active) {
    // Pure retraction entries exist to cancel another changeId; only apply their patches if non-retraction
    // or if they explicitly carry restoration/reversion patches alongside non-empty state changes.
    const startMs = getEffectiveStartMs(entry);
    const untilMs = entry.effective.until
      ? toBoundaryMs(entry.effective.until, "start")
      : undefined;

    if (startMs > asOfMs) {
      skippedByTimeChangeIds.push(entry.changeId);
      continue;
    }
    if (untilMs !== undefined && asOfMs >= untilMs) {
      skippedByTimeChangeIds.push(entry.changeId);
      continue;
    }
    // If an entry is a pure retraction of another already-removed entry, don't double-apply remove patches
    // when the retracted entry itself was skipped!
    if (entry.changeKind === "retraction" && entry.retracts && retractedIds.has(entry.retracts)) {
      continue;
    }
    applicable.push(entry);
  }

  const ordered = sortForReplay(applicable);
  let state: unknown =
    options.initialState === undefined ? undefined : deepCloneJson(options.initialState);
  let revision: string | undefined;
  const appliedChangeIds: string[] = [];

  for (const entry of ordered) {
    state = applyEntryPatches(state, entry);
    revision = entry.revision;
    appliedChangeIds.push(entry.changeId);
  }

  return {
    state,
    revision,
    appliedChangeIds,
    retractedChangeIds: [...retractedIds].sort(),
    supersededChangeIds: [...supersededIds].sort(),
    skippedByTimeChangeIds: skippedByTimeChangeIds.sort(),
  };
}

/**
 * Replay an entity's history up through a specific pinned `revision` (used by pinned inheritance T09).
 */
export function replayHistoryAtRevision(
  entries: readonly History[],
  targetRevision: string,
): { found: boolean; state: unknown; appliedChangeIds: string[] } {
  const { active } = resolveActiveHistoryEntries([...entries]);
  const ordered = sortForReplay(active);
  let state: unknown;
  const appliedChangeIds: string[] = [];

  for (const entry of ordered) {
    if (entry.changeKind === "retraction" && entry.retracts) {
      continue;
    }
    state = applyEntryPatches(state, entry);
    appliedChangeIds.push(entry.changeId);
    if (entry.revision === targetRevision) {
      return { found: true, state, appliedChangeIds };
    }
  }
  return { found: false, state: undefined, appliedChangeIds: [] };
}

/** Compute minimal RFC 6901 JSON Pointer patches turning `before` into `after`. */
export function diffJsonPatches(
  before: unknown,
  after: unknown,
  basePath: (string | number)[] = [],
): Array<{
  op: "add" | "replace" | "remove";
  path: string;
  oldValue?: unknown;
  newValue?: unknown;
}> {
  const isPlainObj = (v: unknown): v is Record<string, unknown> =>
    v !== null && typeof v === "object" && !Array.isArray(v);

  if (before === undefined) {
    if (basePath.length === 0 && isPlainObj(after)) {
      const sortedKeys = Object.keys(after)
        .filter((k) => after[k] !== undefined)
        .sort();
      if (sortedKeys.length > 0) {
        return sortedKeys.map((key) => ({
          op: "add" as const,
          path: encodeJsonPointer([key]),
          newValue: deepCloneJson(after[key]),
        }));
      }
    }
    return [{ op: "add", path: encodeJsonPointer(basePath), newValue: deepCloneJson(after) }];
  }
  if (deepJsonEqual(before, after)) {
    return [];
  }

  if (isPlainObj(before) && isPlainObj(after)) {
    const patches: Array<{
      op: "add" | "replace" | "remove";
      path: string;
      oldValue?: unknown;
      newValue?: unknown;
    }> = [];
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    const sortedKeys = [...keys].sort();
    for (const key of sortedKeys) {
      const hasBefore = Object.hasOwn(before, key) && before[key] !== undefined;
      const hasAfter = Object.hasOwn(after, key) && after[key] !== undefined;
      const nextPath = [...basePath, key];
      if (!hasBefore && hasAfter) {
        patches.push({
          op: "add",
          path: encodeJsonPointer(nextPath),
          newValue: deepCloneJson(after[key]),
        });
      } else if (hasBefore && !hasAfter) {
        patches.push({
          op: "remove",
          path: encodeJsonPointer(nextPath),
          oldValue: deepCloneJson(before[key]),
        });
      } else if (hasBefore && hasAfter) {
        patches.push(...diffJsonPatches(before[key], after[key], nextPath));
      }
    }
    return patches;
  }

  // Arrays and primitives: emit clean replace patch
  return [
    {
      op: "replace",
      path: encodeJsonPointer(basePath),
      oldValue: deepCloneJson(before),
      newValue: deepCloneJson(after),
    },
  ];
}

export interface GenerateHistoryEntryParams {
  changeId: string;
  subject: History["subject"];
  subjectPath: string;
  revision: string;
  previousRevision?: string;
  changeKind: History["changeKind"];
  effective: History["effective"];
  recordedAt: string;
  observedAt?: string;
  actor: History["actor"];
  reason: string;
  sources: [string, ...string[]];
  before: unknown;
  after: unknown;
  supersedes?: string;
  retracts?: string;
  notes?: string;
}

/**
 * Generate a schema-valid structured `History` record by diffing `before` and `after` JSON states.
 */
export function generateHistoryEntry(params: GenerateHistoryEntryParams): History {
  const patches = diffJsonPatches(params.before, params.after);
  if (patches.length === 0) {
    throw new Error(`No changes detected between before and after for '${params.subject}'`);
  }
  const rawEntry: Record<string, unknown> = {
    changeId: params.changeId,
    subject: params.subject,
    subjectPath: params.subjectPath,
    revision: params.revision,
    changeKind: params.changeKind,
    effective: params.effective,
    recordedAt: params.recordedAt,
    actor: params.actor,
    reason: params.reason,
    patches,
    sources: params.sources,
  };
  if (params.previousRevision !== undefined) {
    rawEntry.previousRevision = params.previousRevision;
  }
  if (params.observedAt !== undefined) {
    rawEntry.observedAt = params.observedAt;
  }
  if (params.supersedes !== undefined) {
    rawEntry.supersedes = params.supersedes;
  }
  if (params.retracts !== undefined) {
    rawEntry.retracts = params.retracts;
  }
  if (params.notes !== undefined) {
    rawEntry.notes = params.notes;
  }
  return historySchema.parse(rawEntry);
}

/**
 * Validate all history records in the catalog:
 * - Unique `changeId` per subject
 * - Valid & acyclic `supersedes` / `retracts` references
 * - `replay(history) === currentSource` consistency verification (T28)
 */
export function validateHistory(
  catalog: RegistryCatalog,
  asOf?: string,
  knownAt?: string,
): RuleDiagnostic[] {
  const diagnostics: RuleDiagnostic[] = [];
  const bySubject = new Map<string, Array<{ file: string; raw: string; data: History }>>();

  for (const rec of catalog.histories.values()) {
    const list = bySubject.get(rec.data.subject) ?? [];
    list.push({ file: rec.file, raw: rec.raw, data: rec.data });
    bySubject.set(rec.data.subject, list);
  }

  for (const [subject, records] of bySubject.entries()) {
    const byChangeId = new Map<string, { file: string; raw: string; data: History }>();
    for (const r of records) {
      if (byChangeId.has(r.data.changeId)) {
        diagnostics.push(
          makeDiagnostic({
            ruleId: "HIST_DUPLICATE_CHANGE_ID",
            severity: "error",
            file: r.file,
            raw: r.raw,
            pointer: "/changeId",
            message: `Duplicate history changeId '${r.data.changeId}' for subject '${subject}'.`,
          }),
        );
      } else {
        byChangeId.set(r.data.changeId, r);
      }
    }

    // Verify supersedes / retracts targets exist and contain no cycles
    for (const r of records) {
      for (const field of ["supersedes", "retracts"] as const) {
        const target = r.data[field];
        if (!target) {
          continue;
        }
        if (!byChangeId.has(target)) {
          diagnostics.push(
            makeDiagnostic({
              ruleId: "HIST_UNRESOLVED_LINK",
              severity: "error",
              file: r.file,
              raw: r.raw,
              pointer: `/${field}`,
              message: `History '${r.data.changeId}' ${field} unknown changeId '${target}' on subject '${subject}'.`,
            }),
          );
          continue;
        }
        // Check for cycle
        const visited = new Set<string>([r.data.changeId]);
        let curId: string | undefined = target;
        while (curId) {
          if (visited.has(curId)) {
            diagnostics.push(
              makeDiagnostic({
                ruleId: "HIST_LINK_CYCLE",
                severity: "error",
                file: r.file,
                raw: r.raw,
                pointer: `/${field}`,
                message: `Cycle detected in history ${field} chain starting at '${r.data.changeId}'.`,
              }),
            );
            break;
          }
          visited.add(curId);
          const nextRec = byChangeId.get(curId);
          curId = nextRec?.data.supersedes ?? nextRec?.data.retracts;
        }
      }
    }

    const entries = records.map((r) => r.data);
    const hasInitial = entries.some((e) => e.changeKind === "initial_record");
    const currentRecord = catalog.allRecords.get(subject);

    // 1. Latest-source parity check (ALWAYS compares unbounded latest replay against current source)
    if (hasInitial && currentRecord) {
      try {
        const replayedLatest = replayHistory(entries, {
          asOf: "9999-12-31T23:59:59.999Z",
        });
        if (!deepJsonEqual(replayedLatest.state, currentRecord.data)) {
          const diffs = diffJsonPatches(replayedLatest.state, currentRecord.data);
          const samplePaths = diffs
            .slice(0, 5)
            .map((d) => `${d.op} ${d.path}`)
            .join(", ");
          diagnostics.push(
            makeDiagnostic({
              ruleId: "HIST_REPLAY_MISMATCH",
              severity: "error",
              file: currentRecord.file,
              raw: currentRecord.raw,
              message: `Replaying latest history for '${subject}' does not match current source (${diffs.length} difference(s): ${samplePaths}).`,
              fix: "Append a history entry recording the latest changes or fix divergent patches.",
            }),
          );
        }
      } catch (err) {
        const lastRec = records[records.length - 1]!;
        diagnostics.push(
          makeDiagnostic({
            ruleId: "HIST_REPLAY_ERROR",
            severity: "error",
            file: lastRec.file,
            raw: lastRec.raw,
            message: `Failed to replay history for '${subject}': ${err instanceof Error ? err.message : String(err)}`,
          }),
        );
      }
    }

    // 2. Historical replay validation (when asOf / knownAt is supplied, validate replay mechanics
    //    without comparing historical state or historical absence against current source!)
    if (asOf !== undefined || knownAt !== undefined) {
      const historicalAsOf = asOf ?? "9999-12-31T23:59:59.999Z";
      try {
        replayHistory(entries, { asOf: historicalAsOf, knownAt });
      } catch (err) {
        const lastRec = records[records.length - 1]!;
        diagnostics.push(
          makeDiagnostic({
            ruleId: "HIST_REPLAY_ERROR",
            severity: "error",
            file: lastRec.file,
            raw: lastRec.raw,
            message: `Failed to replay historical state for '${subject}' (asOf=${historicalAsOf}${knownAt ? `, knownAt=${knownAt}` : ""}): ${err instanceof Error ? err.message : String(err)}`,
          }),
        );
      }
    }
  }

  return diagnostics;
}
