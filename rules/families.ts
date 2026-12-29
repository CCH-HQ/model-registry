import type { Model, Source } from "../schemas/index.ts";

type SourceKind = Source["kind"];

import { evaluateBindingAt, evaluateLifecycle } from "./lifecycle.ts";
import { findServiceRecord } from "./loader.ts";
import { type ChannelFilter, matchesChannel } from "./pricing.ts";
import {
  encodeJsonPointer,
  makeDiagnostic,
  parseFlexibleTimestamp,
  type RegistryCatalog,
  type RuleDiagnostic,
  resolveTimestampBoundaryMs,
} from "./types.ts";

/**
 * Spec §4.1 & T07 release date evidence priority (1 = highest, 5 = lowest):
 * `press_release > official_blog > api_changelog > model_card > official_social`.
 */
export const RELEASE_EVIDENCE_PRIORITY: Readonly<Partial<Record<SourceKind, number>>> = {
  press_release: 1,
  official_blog: 2,
  api_changelog: 3,
  model_card: 4,
  official_social: 5,
};

/** Return priority rank `1..5` for release-date evidence source kinds, or `null` for non-ranked kinds. */
export function getReleaseEvidencePriority(kind: SourceKind | undefined): number | null {
  if (!kind) {
    return null;
  }
  return RELEASE_EVIDENCE_PRIORITY[kind] ?? null;
}

export interface ResolvedReleaseEvidence {
  authoritativeDate?: string;
  authoritativeSource: string;
  authoritativeKind?: SourceKind;
  priority: number | null;
  earliestSignal?: {
    date: string;
    source: string;
    sourceKind?: SourceKind;
  };
  /** True when an earlierSignal has strictly higher evidence priority than primary `release.sourceKind`. */
  priorityInversion: boolean;
}

function inferSourceKind(
  sourceRefOrUrl: string,
  explicitKind: SourceKind | undefined,
  sourcesMap?: Map<string, { data: Source }>,
): SourceKind | undefined {
  if (explicitKind) {
    return explicitKind;
  }
  if (sourceRefOrUrl.startsWith("source:") && sourcesMap) {
    const hashIdx = sourceRefOrUrl.indexOf("#");
    const baseId = hashIdx >= 0 ? sourceRefOrUrl.slice(0, hashIdx) : sourceRefOrUrl;
    return sourcesMap.get(baseId)?.data.kind;
  }
  return undefined;
}

/**
 * Evaluate official release date evidence priority (T07):
 * - Ranks `press_release(1) > official_blog(2) > api_changelog(3) > model_card(4) > official_social(5)`.
 * - Preserves `earliestSignal` separately without splicing clock time from a lower-priority post
 *   onto a higher-priority date-only release!
 */
export function resolveReleaseEvidence(
  release: Model["release"],
  sourcesMap?: Map<string, { data: Source }>,
): ResolvedReleaseEvidence {
  const primaryKind = inferSourceKind(release.source, release.sourceKind, sourcesMap);
  const primaryPrio = getReleaseEvidencePriority(primaryKind);

  let bestDate = release.date;
  let bestSource = release.source;
  let bestKind = primaryKind;
  let bestPrio = primaryPrio;
  let priorityInversion = false;

  let earliestSignal: ResolvedReleaseEvidence["earliestSignal"];
  let earliestMs = Number.POSITIVE_INFINITY;

  if (release.earlierSignals) {
    for (const sig of release.earlierSignals) {
      const sigKind = inferSourceKind(sig.source, sig.sourceKind, sourcesMap);
      const sigPrio = getReleaseEvidencePriority(sigKind);
      const parsed = parseFlexibleTimestamp(sig.date);
      const sigMs = parsed?.instantMs ?? parsed?.earliestPossibleMs ?? Number.POSITIVE_INFINITY;
      if (sigMs < earliestMs) {
        earliestMs = sigMs;
        earliestSignal = {
          date: sig.date,
          source: sig.source,
          sourceKind: sigKind,
        };
      }
      if (sigPrio !== null && (bestPrio === null || sigPrio < bestPrio)) {
        priorityInversion = true;
        bestDate = sig.date;
        bestSource = sig.source;
        bestKind = sigKind;
        bestPrio = sigPrio;
      }
    }
  }

  return {
    authoritativeDate: bestDate,
    authoritativeSource: bestSource,
    authoritativeKind: bestKind,
    priority: bestPrio,
    earliestSignal,
    priorityInversion,
  };
}

export interface TimestampComparison {
  order: "earlier" | "later" | "equal" | "tied";
  /** Exact signed difference `(aMs - bMs)` in milliseconds when both timestamps have exact UTC instants. */
  diffMs?: number;
  reason?: string;
}

/**
 * Compare two `flexibleTimestamp` release dates using UTC normalization while preserving original precision (T06):
 * - Both ISO-8601 datetimes with offset -> exact UTC instant comparison (`2026-01-02T00:30:00+09:00` is 6h30m earlier than `2026-01-01T22:00:00Z`).
 * - Same-day date-only (`YYYY-MM-DD`) vs same-day date-only -> `"tied"` (NEVER breaks ties arbitrarily!).
 * - Overlapping mixed-precision intervals -> `"tied"` (ambiguous cross-timezone day boundary unless overridden).
 */
export function compareReleaseTimestamps(aRaw: string, bRaw: string): TimestampComparison {
  const a = parseFlexibleTimestamp(aRaw);
  const b = parseFlexibleTimestamp(bRaw);
  if (!a || !b) {
    return { order: "tied", reason: "unparseable_timestamp" };
  }

  // Case 1: Both exact UTC instants
  if (
    a.precision === "datetime" &&
    b.precision === "datetime" &&
    a.instantMs !== undefined &&
    b.instantMs !== undefined
  ) {
    const diffMs = a.instantMs - b.instantMs;
    if (diffMs < 0) return { order: "earlier", diffMs };
    if (diffMs > 0) return { order: "later", diffMs };
    return { order: "equal", diffMs: 0 };
  }

  // Case 2: Both date-only (`YYYY-MM-DD`)
  if (a.precision === "date" && b.precision === "date") {
    if (a.raw === b.raw) {
      return { order: "tied", reason: "same_day_date_only" };
    }
    return { order: a.raw < b.raw ? "earlier" : "later" };
  }

  // Case 3: Both year-month or both year
  if (a.precision === b.precision) {
    if (a.raw === b.raw) {
      return { order: "tied", reason: `same_${a.precision}` };
    }
    return { order: a.raw < b.raw ? "earlier" : "later" };
  }

  // Case 4: Mixed precision (e.g. date-only vs datetime with offset) — compare conservative UTC bounds
  if (a.latestPossibleMs < b.earliestPossibleMs) {
    return { order: "earlier" };
  }
  if (a.earliestPossibleMs > b.latestPossibleMs) {
    return { order: "later" };
  }
  return { order: "tied", reason: "cross_precision_or_timezone_overlap" };
}

/** Collect all unique model IDs belonging to a family (respecting `pointerScope: "subtree" | "direct_only"`). */
export function collectFamilyModels(catalog: RegistryCatalog, familyId: string): string[] {
  const familyRec = catalog.families.get(familyId);
  if (!familyRec) {
    return [];
  }

  const includedFamilies = new Set<string>([familyId]);
  if (familyRec.data.pointerScope !== "direct_only") {
    // Build child adjacency and BFS safely (cycle-resistant)
    const childrenByParent = new Map<string, string[]>();
    for (const [fId, fRec] of catalog.families.entries()) {
      if (fRec.data.parent) {
        const list = childrenByParent.get(fRec.data.parent) ?? [];
        list.push(fId);
        childrenByParent.set(fRec.data.parent, list);
      }
    }
    const queue = [familyId];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const child of childrenByParent.get(cur) ?? []) {
        if (!includedFamilies.has(child)) {
          includedFamilies.add(child);
          queue.push(child);
        }
      }
    }
  }

  // Deduplicate models so every model is counted at most once (single primary parent invariant)
  const models = new Set<string>();
  for (const [mId, mRec] of catalog.models.entries()) {
    if (includedFamilies.has(mRec.data.family)) {
      models.add(mId);
    }
  }
  return [...models].sort();
}

export interface FamilyPointerResult {
  status: "resolved" | "tied" | "empty";
  target?: string;
  candidates: string[];
  reason?: string;
}

export interface FamilyAvailableScope {
  provider?: string;
  service?: string;
  market?: string;
  accessRegion?: string;
  processingScope?: string;
  accountTier?: string;
  channelFilter?: ChannelFilter;
}

export interface FamilyPointersOptions {
  asOf?: string;
  scope?: FamilyAvailableScope;
}

export interface FamilyRecommendationEntry {
  target: string;
  kind: "official" | "editorial";
  scope?: string;
  rationale?: { "zh-CN": string; en: string };
  source: string;
  reviewedAt: string;
}

export interface ResolvedFamilyPointers {
  familyId: string;
  asOf: string;
  latestAnnounced: FamilyPointerResult;
  latestStable: FamilyPointerResult;
  latestAvailable: FamilyPointerResult;
  recommended: FamilyRecommendationEntry[];
}

function isReleasedAsOf(releaseDate: string | undefined, asOfMs: number): boolean {
  const startMs = resolveTimestampBoundaryMs(releaseDate, "start");
  if (startMs === undefined) {
    return false;
  }
  return startMs <= asOfMs;
}

function collectOrderingOverrides(
  catalog: RegistryCatalog,
  familyId: string,
): Array<{ earlier: string; later: string }> {
  const overrides: Array<{ earlier: string; later: string }> = [];
  const visited = new Set<string>();
  const queue = [familyId];
  const fam = catalog.families.get(familyId)?.data;

  if (fam?.pointerScope === "direct_only") {
    for (const ov of fam.orderingOverrides ?? []) {
      overrides.push({ earlier: ov.earlier, later: ov.later });
    }
    return overrides;
  }

  const childrenByParent = new Map<string, string[]>();
  for (const [fId, fRec] of catalog.families.entries()) {
    if (fRec.data.parent) {
      const list = childrenByParent.get(fRec.data.parent) ?? [];
      list.push(fId);
      childrenByParent.set(fRec.data.parent, list);
    }
  }
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (visited.has(cur)) continue;
    visited.add(cur);
    const curFam = catalog.families.get(cur)?.data;
    for (const ov of curFam?.orderingOverrides ?? []) {
      overrides.push({ earlier: ov.earlier, later: ov.later });
    }
    for (const child of childrenByParent.get(cur) ?? []) {
      queue.push(child);
    }
  }
  return overrides;
}

function comparePairWithOverrides(
  aId: string,
  aDate: string,
  bId: string,
  bDate: string,
  overrides: ReadonlyArray<{ earlier: string; later: string }>,
): "earlier" | "later" | "tied" {
  // Explicit ordering override takes precedence when resolving ties/ambiguities
  for (const ov of overrides) {
    if (ov.earlier === aId && ov.later === bId) return "earlier";
    if (ov.earlier === bId && ov.later === aId) return "later";
  }
  const cmp = compareReleaseTimestamps(aDate, bDate);
  if (cmp.order === "earlier") return "earlier";
  if (cmp.order === "later") return "later";
  return "tied";
}

function pickLatestByReleaseDate(
  catalog: RegistryCatalog,
  modelIds: readonly string[],
  overrides: ReadonlyArray<{ earlier: string; later: string }>,
): FamilyPointerResult {
  const dated = modelIds
    .map((id) => ({ id, date: catalog.models.get(id)?.data.release.date }))
    .filter((x): x is { id: string; date: string } => Boolean(x.date));

  if (dated.length === 0) {
    return { status: "empty", candidates: [] };
  }

  // Find maximal elements (not strictly earlier than any other candidate)
  const maximals: string[] = [];
  for (const cand of dated) {
    let strictlyBeaten = false;
    for (const other of dated) {
      if (other.id === cand.id) continue;
      const cmp = comparePairWithOverrides(cand.id, cand.date, other.id, other.date, overrides);
      if (cmp === "earlier") {
        strictlyBeaten = true;
        break;
      }
    }
    if (!strictlyBeaten) {
      maximals.push(cand.id);
    }
  }

  maximals.sort();
  if (maximals.length === 1) {
    return { status: "resolved", target: maximals[0], candidates: maximals };
  }
  return {
    status: "tied",
    candidates: maximals,
    reason: "same_day_or_ambiguous_release_timestamp_tie",
  };
}

function modelHasActiveScopeBinding(
  catalog: RegistryCatalog,
  modelId: string,
  asOf: string,
  scope: FamilyAvailableScope | undefined,
): boolean {
  const normFilterSvc = scope?.service
    ? (findServiceRecord(catalog, scope.service)?.id ?? scope.service)
    : undefined;

  for (const bRec of catalog.bindings.values()) {
    const target = bRec.data.target;
    if (!target) continue;
    const baseTarget = target.includes("#snapshots/")
      ? target.slice(0, target.indexOf("#snapshots/"))
      : target;
    if (baseTarget !== modelId) continue;

    const svcId = bRec.data.service
      ? (findServiceRecord(catalog, bRec.data.service)?.id ?? bRec.data.service)
      : bRec.parentId;
    const svcRec = svcId ? catalog.services.get(svcId) : undefined;

    if (normFilterSvc && svcId !== normFilterSvc) continue;
    if (scope?.provider) {
      const provId = svcRec?.data.provider ?? svcRec?.parentId;
      if (provId !== scope.provider) continue;
    }
    if (scope?.accessRegion) {
      const region = bRec.data.accessRegion ?? svcRec?.data.accessRegion;
      if (region && region !== scope.accessRegion) continue;
    }
    if (scope?.processingScope) {
      const ps = bRec.data.processingScope ?? svcRec?.data.processingScope;
      if (ps && ps !== scope.processingScope) continue;
    }
    if (scope?.market) {
      const markets = svcRec?.data.markets;
      if (markets && !markets.includes(scope.market)) continue;
    }
    if (scope?.channelFilter && svcRec) {
      if (!matchesChannel(svcRec.data.channel, scope.channelFilter)) continue;
    }

    if (svcId) {
      const bindingEval = evaluateBindingAt(catalog, svcId, bRec.data.callId, asOf, {
        accessRegion: scope?.accessRegion ?? bRec.data.accessRegion,
        processingScope: scope?.processingScope ?? bRec.data.processingScope,
        accountTier: scope?.accountTier,
        market: scope?.market,
      });
      if (bindingEval.status !== "resolved" || !bindingEval.target) {
        continue;
      }
      const resolvedBase = bindingEval.target.includes("#snapshots/")
        ? bindingEval.target.slice(0, bindingEval.target.indexOf("#snapshots/"))
        : bindingEval.target;
      if (resolvedBase !== modelId) {
        continue;
      }
      return true;
    }

    if (bRec.data.status === "retired") continue;
    const life = evaluateLifecycle(catalog, modelId, {
      asOf,
      scope: {
        level: "model_global",
        callId: bRec.data.callId,
        accessRegion: scope?.accessRegion ?? bRec.data.accessRegion,
        processingScope: scope?.processingScope ?? bRec.data.processingScope,
        accountTier: scope?.accountTier,
        market: scope?.market,
      },
    });
    if (life.status === "retired") {
      continue;
    }
    return true;
  }

  return false;
}

/**
 * Resolve all 4 family pointers (`latestAnnounced`, `latestStable`, `latestAvailable`, `recommended`)
 * per Spec §3.2 and T04–T07!
 * - `latestAnnounced` includes public previews and NEVER uses historical snapshot release dates.
 * - `latestStable` includes GA models only, ranked by original `model.release.date`.
 * - `latestAvailable(scope)` filters to active, non-retired models matching scope & channel filter.
 * - `recommended` preserves official vs editorial recommendations without altering `latestAnnounced`.
 */
export function resolveFamilyPointers(
  catalog: RegistryCatalog,
  familyId: string,
  options: FamilyPointersOptions = {},
): ResolvedFamilyPointers {
  const asOf = options.asOf ?? new Date().toISOString();
  const asOfMs = resolveTimestampBoundaryMs(asOf, "end");
  if (asOfMs === undefined) {
    throw new Error(`Invalid asOf timestamp '${asOf}'`);
  }

  const familyRec = catalog.families.get(familyId);
  const allModels = collectFamilyModels(catalog, familyId);
  const overrides = collectOrderingOverrides(catalog, familyId);

  // Filter to models released on or before `asOf` (using ONLY `model.release.date`, NEVER snapshot dates!)
  const releasedModels = allModels.filter((mId) => {
    const m = catalog.models.get(mId)?.data;
    if (!m) return false;
    if (m.release.dateStatus === "pending" && !m.release.date) return false;
    return isReleasedAsOf(m.release.date, asOfMs);
  });

  // 1. latestAnnounced (default pointer, includes previews!)
  const latestAnnounced = pickLatestByReleaseDate(catalog, releasedModels, overrides);

  // 2. latestStable (GA only at `asOf`, not globally retired, ranked by ORIGINAL release date — T05!)
  const stableModels = releasedModels.filter((mId) => {
    const m = catalog.models.get(mId)?.data;
    if (!m) return false;
    const life = evaluateLifecycle(catalog, mId, { asOf });
    if (life.status === "retired") return false;
    return (
      life.status === "ga" ||
      (m.stage === "ga" && life.status !== "preview" && life.status !== "experimental")
    );
  });
  const latestStable = pickLatestByReleaseDate(catalog, stableModels, overrides);

  // 3. latestAvailable(scope)
  const availableModels = releasedModels.filter((mId) =>
    modelHasActiveScopeBinding(catalog, mId, asOf, options.scope),
  );
  const latestAvailable = pickLatestByReleaseDate(catalog, availableModels, overrides);

  // 4. recommended(scope)
  const recommended: FamilyRecommendationEntry[] = (familyRec?.data.recommendations ?? []).map(
    (r) => ({
      target: r.target,
      kind: r.kind,
      scope: r.scope,
      rationale: r.rationale,
      source: r.source,
      reviewedAt: r.reviewedAt,
    }),
  );

  return {
    familyId,
    asOf,
    latestAnnounced,
    latestStable,
    latestAvailable,
    recommended,
  };
}

/** Validate arbitrary-depth family DAG acyclicity, ordering overrides, and release evidence priority (T04, T07). */
export function validateFamilies(catalog: RegistryCatalog): RuleDiagnostic[] {
  const diagnostics: RuleDiagnostic[] = [];

  // 1. Check family.parent DAG for self-parenting and cycles of any depth (T04)
  const visitState = new Map<string, "visiting" | "done">();
  for (const famRec of catalog.families.values()) {
    const fam = famRec.data;

    if (fam.parent === famRec.id) {
      diagnostics.push(
        makeDiagnostic({
          ruleId: "FAM_SELF_PARENT",
          severity: "error",
          file: famRec.file,
          raw: famRec.raw,
          pointer: "/parent",
          message: `Family '${famRec.id}' cannot reference itself as parent.`,
        }),
      );
      visitState.set(famRec.id, "done");
      continue;
    }

    if (fam.relatedFamilies?.some((rf) => rf.family === famRec.id)) {
      diagnostics.push(
        makeDiagnostic({
          ruleId: "FAM_SELF_RELATED",
          severity: "error",
          file: famRec.file,
          raw: famRec.raw,
          pointer: "/relatedFamilies",
          message: `Family '${famRec.id}' cannot list itself in relatedFamilies.`,
        }),
      );
    }

    // Validate orderingOverrides acyclicity & non-self
    if (fam.orderingOverrides && fam.orderingOverrides.length > 0) {
      const adj = new Map<string, string[]>();
      for (let i = 0; i < fam.orderingOverrides.length; i++) {
        const ov = fam.orderingOverrides[i]!;
        if (ov.earlier === ov.later) {
          diagnostics.push(
            makeDiagnostic({
              ruleId: "FAM_ORDERING_SELF",
              severity: "error",
              file: famRec.file,
              raw: famRec.raw,
              pointer: encodeJsonPointer(["orderingOverrides", i]),
              message: `orderingOverrides[${i}] on '${famRec.id}' cannot order '${ov.earlier}' against itself.`,
            }),
          );
          continue;
        }
        const nexts = adj.get(ov.earlier) ?? [];
        nexts.push(ov.later);
        adj.set(ov.earlier, nexts);
      }

      // Cycle detection on orderingOverrides directed graph
      const ovVisited = new Set<string>();
      const ovStack = new Set<string>();
      const hasCycle = (node: string): boolean => {
        ovVisited.add(node);
        ovStack.add(node);
        for (const nxt of adj.get(node) ?? []) {
          if (ovStack.has(nxt)) return true;
          if (!ovVisited.has(nxt) && hasCycle(nxt)) return true;
        }
        ovStack.delete(node);
        return false;
      };
      for (const node of adj.keys()) {
        if (!ovVisited.has(node) && hasCycle(node)) {
          diagnostics.push(
            makeDiagnostic({
              ruleId: "FAM_ORDERING_CYCLE",
              severity: "error",
              file: famRec.file,
              raw: famRec.raw,
              pointer: "/orderingOverrides",
              message: `Contradictory cycle detected in orderingOverrides on family '${famRec.id}'.`,
            }),
          );
          break;
        }
      }
    }

    if (visitState.get(famRec.id) === "done") {
      continue;
    }

    const chain: string[] = [];
    let curId: string | undefined = famRec.id;
    while (curId) {
      const st = visitState.get(curId);
      if (st === "visiting") {
        const idx = chain.indexOf(curId);
        const cycleStr = [...chain.slice(idx), curId].join(" -> ");
        const offending = catalog.families.get(curId) ?? famRec;
        diagnostics.push(
          makeDiagnostic({
            ruleId: "FAM_CYCLE",
            severity: "error",
            file: offending.file,
            raw: offending.raw,
            pointer: "/parent",
            message: `Cycle detected in family.parent hierarchy: ${cycleStr}.`,
            fix: "Break the cycle so family.parent forms an acyclic tree/DAG.",
          }),
        );
        break;
      }
      if (st === "done") {
        break;
      }
      visitState.set(curId, "visiting");
      chain.push(curId);
      const curRec = catalog.families.get(curId);
      curId = curRec?.data.parent;
    }
    for (const id of chain) {
      visitState.set(id, "done");
    }
  }

  // 2. Release evidence priority inversion check on models (T07)
  for (const modelRec of catalog.models.values()) {
    const resolved = resolveReleaseEvidence(modelRec.data.release, catalog.sources);
    if (resolved.priorityInversion) {
      diagnostics.push(
        makeDiagnostic({
          ruleId: "FAM_RELEASE_PRIORITY_INVERSION",
          severity: "warning",
          file: modelRec.file,
          raw: modelRec.raw,
          pointer: "/release",
          message: `Model '${modelRec.id}' has a higher-priority release evidence source '${resolved.authoritativeSource}' (${resolved.authoritativeKind}, priority ${resolved.priority}) inside earlierSignals than primary release.source '${modelRec.data.release.source}'.`,
          fix: "Promote the higher-priority primary release source to release.source and keep lower-priority earlier posts in earlierSignals.",
        }),
      );
    }
  }

  return diagnostics;
}
