import type { Binding, Event } from "../schemas/index.ts";
import { findServiceRecord } from "./loader.ts";
import {
  extractIanaTimeZone,
  type LoadedRecord,
  makeDiagnostic,
  parseFlexibleTimestamp,
  type RegistryCatalog,
  type RuleDiagnostic,
  resolveTimestampBoundaryMs,
  zonedLocalDateTimeToEpochMs,
} from "./types.ts";

export interface LifecycleScope {
  level?: Event["scope"]["level"];
  service?: string;
  callId?: string;
  accessRegion?: string;
  processingScope?: string;
  accountTier?: string;
  market?: string;
}

export interface EvaluateLifecycleOptions {
  /** Evaluation timestamp (ISO-8601 datetime with offset or YYYY-MM-DD). */
  asOf: string;
  /** Optional knowledge cutoff timestamp (ignores announcements after knownAt). */
  knownAt?: string;
  /** Optional scope filter. Omitting evaluates global/model-level status strictly. */
  scope?: LifecycleScope;
  /**
   * Whether `model_global` events propagate into a scoped service/callId query for that model.
   * Default: `true`. Scoped events NEVER leak upward to `model_global` or laterally to other scopes!
   */
  inheritGlobalForScoped?: boolean;
}

export type EffectiveLifecycleStatus =
  | "active"
  | "ga"
  | "preview"
  | "experimental"
  | "research"
  | "open_weights_only"
  | "deprecated"
  | "retired"
  | "undecided_retirement"
  | "unknown";

export interface RetiredInterval {
  from: string;
  until?: string;
  eventId: string;
}

export interface LifecycleEvaluation {
  subject: string;
  asOf: string;
  status: EffectiveLifecycleStatus;
  autoRetired: boolean;
  reviewRequired: boolean;
  reason?: string;
  scheduledRetirement?: {
    eventId: string;
    date?: string;
    retirementKind: "hard" | "tentative" | "not_before" | "pending";
    timezone?: string;
    deadlineEpochMs?: number;
  };
  retiredIntervals: RetiredInterval[];
  appliedEventIds: string[];
  supersededEventIds: string[];
  retractedEventIds: string[];
  ignoredEventIds: string[];
}

function normalizeServiceId(
  catalog: RegistryCatalog,
  serviceRef: string | undefined,
): string | undefined {
  if (!serviceRef) {
    return undefined;
  }
  return findServiceRecord(catalog, serviceRef)?.id ?? serviceRef;
}

function parseAsOfMs(raw: string): number {
  const ms = resolveTimestampBoundaryMs(raw, "end");
  if (ms === undefined) {
    throw new Error(`Invalid timestamp '${raw}'`);
  }
  return ms;
}

function eventAnnouncedMs(ev: Event): number {
  return resolveTimestampBoundaryMs(ev.announcedAt, "start") ?? 0;
}

function eventEffectiveMs(ev: Event): number | undefined {
  return resolveTimestampBoundaryMs(ev.effectiveFrom, "start");
}

/**
 * Determine whether an event applies to `(subjectRef, queryScope)` with strict scope isolation (T12).
 * - Service / call_id / region / market / account_tier events ONLY match their exact scope.
 * - Snapshot events ONLY match their exact snapshot subject.
 * - Global model events match `model_global` queries and (when `inheritGlobal` is true) scoped queries for that model.
 */
function eventMatchesScope(
  catalog: RegistryCatalog,
  eventRec: LoadedRecord<Event>,
  subjectRef: string,
  queryScope: LifecycleScope | undefined,
  inheritGlobal: boolean,
): boolean {
  const ev = eventRec.data;
  const evServiceNorm = normalizeServiceId(catalog, ev.scope.service);
  const qServiceNorm = normalizeServiceId(catalog, queryScope?.service);

  const isSnapshotQuery = subjectRef.includes("#snapshots/");
  const baseModelRef = isSnapshotQuery
    ? subjectRef.slice(0, subjectRef.indexOf("#snapshots/"))
    : subjectRef;

  const subjectMatches =
    ev.subject === subjectRef ||
    (isSnapshotQuery && ev.subject === baseModelRef && ev.scope.level === "model_global") ||
    (qServiceNorm !== undefined &&
      ev.subject === qServiceNorm &&
      ev.scope.callId !== undefined &&
      ev.scope.callId === queryScope?.callId);

  if (!subjectMatches) {
    return false;
  }

  // Snapshot-level event strictly matches only that snapshot
  if (ev.scope.level === "snapshot") {
    return ev.subject === subjectRef;
  }

  // Global model event
  if (ev.scope.level === "model_global") {
    if (!queryScope || !queryScope.level || queryScope.level === "model_global") {
      return true;
    }
    return inheritGlobal;
  }

  // All non-global scopes REQUIRE a matching queryScope (never leak upward to global!)
  if (!queryScope) {
    return false;
  }

  if (ev.scope.level === "service") {
    return Boolean(evServiceNorm && qServiceNorm && evServiceNorm === qServiceNorm);
  }
  if (ev.scope.level === "call_id") {
    if (!ev.scope.callId || queryScope.callId !== ev.scope.callId) {
      return false;
    }
    if (evServiceNorm && qServiceNorm && evServiceNorm !== qServiceNorm) {
      return false;
    }
    return true;
  }
  if (ev.scope.level === "region") {
    if (!ev.scope.accessRegion || queryScope.accessRegion !== ev.scope.accessRegion) {
      return false;
    }
    if (ev.scope.processingScope && queryScope.processingScope !== ev.scope.processingScope) {
      return false;
    }
    if (evServiceNorm && qServiceNorm && evServiceNorm !== qServiceNorm) {
      return false;
    }
    return true;
  }
  if (ev.scope.level === "account_tier") {
    if (!ev.scope.accountTier || queryScope.accountTier !== ev.scope.accountTier) {
      return false;
    }
    if (evServiceNorm && qServiceNorm && evServiceNorm !== qServiceNorm) {
      return false;
    }
    return true;
  }
  if (ev.scope.level === "market") {
    if (!ev.scope.market || queryScope.market !== ev.scope.market) {
      return false;
    }
    if (evServiceNorm && qServiceNorm && evServiceNorm !== qServiceNorm) {
      return false;
    }
    return true;
  }

  return false;
}

/**
 * Compute exact UTC deadline epoch ms for a `hard` retirement event.
 * - Full ISO-8601 datetime with offset -> exact UTC instant.
 * - Date-only `YYYY-MM-DD` -> requires valid IANA timezone in `timezoneNote`; converts local `23:59:59.999`
 *   in that timezone to UTC epoch ms!
 * - Date-only without valid IANA timezone -> returns `{ ok: false, reason: "missing_timezone" }` (NEVER fabricates UTC midnight!).
 */
export function resolveHardRetirementDeadline(retirement: NonNullable<Event["retirement"]>): {
  ok: boolean;
  deadlineMs?: number;
  timezone?: string;
  reason?: string;
} {
  if (retirement.retirementKind !== "hard") {
    return { ok: false, reason: `retirementKind '${retirement.retirementKind}' is not hard` };
  }
  if (!retirement.date) {
    return { ok: false, reason: "missing retirement.date" };
  }
  const parsed = parseFlexibleTimestamp(retirement.date);
  if (!parsed) {
    return { ok: false, reason: `unparseable retirement.date '${retirement.date}'` };
  }
  if (parsed.precision === "datetime" && parsed.instantMs !== undefined) {
    return { ok: true, deadlineMs: parsed.instantMs, timezone: "offset" };
  }
  if (parsed.precision === "date") {
    const tz = extractIanaTimeZone(retirement.timezoneNote);
    if (!tz) {
      return {
        ok: false,
        reason:
          "Date-only hard retirement requires a valid IANA timezone in retirement.timezoneNote; cannot auto-retire without fabricating a cutoff.",
      };
    }
    const endOfDayMs = zonedLocalDateTimeToEpochMs(
      parsed.year,
      parsed.month ?? 1,
      parsed.day ?? 1,
      23,
      59,
      59,
      tz,
      999,
    );
    return { ok: true, deadlineMs: endOfDayMs, timezone: tz };
  }
  return {
    ok: false,
    reason: `Coarse precision '${parsed.precision}' hard retirement cannot auto-retire automatically.`,
  };
}

/** Match an event reference (`supersedes` / `retracts`) against either `localKey` or full canonical ID. */
function findEventByRef(
  candidates: LoadedRecord<Event>[],
  ref: string,
): LoadedRecord<Event> | undefined {
  return candidates.find((e) => e.id === ref || e.localKey === ref);
}

/**
 * Evaluate the effective lifecycle status of a model, snapshot, service, or scoped binding at `asOf` (Spec §5.3, T12–T13).
 *
 * Evaluation order:
 * 1. Filter out unauthorized `third_party_report` events and events after `knownAt`/`asOf`.
 * 2. Apply `retracts` and `supersedes` FIRST (postponements, withdrawals, corrections override prior notices).
 * 3. Evaluate remaining active events in chronological order, honoring restorations while preserving retired intervals.
 * 4. Only `hard` retirements with exact UTC instant or valid IANA timezone auto-retire; `tentative`,
 *    `not_before`, `pending`, `withdrawn`, and `legacy` NEVER auto-retire.
 */
export function evaluateLifecycle(
  catalog: RegistryCatalog,
  subjectRef: string,
  options: EvaluateLifecycleOptions,
): LifecycleEvaluation {
  const asOfMs = parseAsOfMs(options.asOf);
  const knownAtMs = options.knownAt ? parseAsOfMs(options.knownAt) : asOfMs;
  const inheritGlobal = options.inheritGlobalForScoped ?? true;

  // Baseline stage from model/binding metadata
  let baseStage: EffectiveLifecycleStatus = "active";
  if (subjectRef.startsWith("model:") && !subjectRef.includes("#snapshots/")) {
    const model = catalog.models.get(subjectRef)?.data;
    if (model?.stage) {
      baseStage = model.stage;
    }
  }

  const scopedEvents: LoadedRecord<Event>[] = [];
  const ignoredEventIds: string[] = [];

  for (const evRec of catalog.events.values()) {
    if (!eventMatchesScope(catalog, evRec, subjectRef, options.scope, inheritGlobal)) {
      continue;
    }
    if (evRec.data.authority === "third_party_report") {
      ignoredEventIds.push(evRec.id);
      continue;
    }
    const annMs = eventAnnouncedMs(evRec.data);
    if (annMs > knownAtMs || annMs > asOfMs) {
      ignoredEventIds.push(evRec.id);
      continue;
    }
    scopedEvents.push(evRec);
  }

  // Step 1: Resolve `retracts` newest-first, then `supersedes` among non-retracted events
  const newestFirst = [...scopedEvents].sort((a, b) => {
    const diff = eventAnnouncedMs(b.data) - eventAnnouncedMs(a.data);
    return diff !== 0 ? diff : b.id.localeCompare(a.id);
  });

  const retractedIds = new Set<string>();
  for (const evRec of newestFirst) {
    if (retractedIds.has(evRec.id)) {
      continue;
    }
    if (evRec.data.retracts) {
      const target = findEventByRef(scopedEvents, evRec.data.retracts);
      if (target) {
        retractedIds.add(target.id);
      }
    }
  }

  const supersededIds = new Set<string>();
  for (const evRec of scopedEvents) {
    if (retractedIds.has(evRec.id)) {
      continue;
    }
    if (evRec.data.supersedes) {
      const target = findEventByRef(scopedEvents, evRec.data.supersedes);
      if (target) {
        supersededIds.add(target.id);
      }
    }
  }

  const activeEvents = scopedEvents
    .filter((e) => !retractedIds.has(e.id) && !supersededIds.has(e.id))
    .sort((a, b) => {
      const aTime = eventEffectiveMs(a.data) ?? eventAnnouncedMs(a.data);
      const bTime = eventEffectiveMs(b.data) ?? eventAnnouncedMs(b.data);
      return aTime !== bTime ? aTime - bTime : a.id.localeCompare(b.id);
    });

  let status: EffectiveLifecycleStatus = baseStage;
  let autoRetired = false;
  let reviewRequired = false;
  let reason: string | undefined;
  let scheduledRetirement: LifecycleEvaluation["scheduledRetirement"];
  const retiredIntervals: RetiredInterval[] = [];
  let openRetiredInterval: RetiredInterval | undefined;
  const appliedEventIds: string[] = [];

  for (const evRec of activeEvents) {
    const ev = evRec.data;
    // Skip pure retraction records that already cancelled their target and carry no new stage/retirement
    if (ev.retracts && !ev.newStage && !ev.retirement) {
      appliedEventIds.push(evRec.id);
      continue;
    }

    const effMs = eventEffectiveMs(ev);
    const isEffectiveYet = effMs === undefined || effMs <= asOfMs;

    if (ev.kind === "stage_change" || ev.kind === "lifecycle_correction") {
      if (ev.newStage && isEffectiveYet) {
        if (
          openRetiredInterval &&
          (ev.newStage === "ga" || ev.newStage === "preview" || ev.newStage === "experimental")
        ) {
          // Restoration: close previous retired interval while preserving historical record!
          openRetiredInterval.until = ev.effectiveFrom ?? ev.announcedAt;
          retiredIntervals.push(openRetiredInterval);
          openRetiredInterval = undefined;
          autoRetired = false;
          reason = "restored";
        }
        status = ev.newStage;
        appliedEventIds.push(evRec.id);
      }
    }

    if (ev.kind === "deprecation") {
      if (status !== "retired") {
        status = "deprecated";
      }
      appliedEventIds.push(evRec.id);
    }

    if (ev.kind === "retirement_confirmed" && isEffectiveYet) {
      status = "retired";
      autoRetired = false;
      reason = "retirement_confirmed";
      if (!openRetiredInterval) {
        openRetiredInterval = { from: ev.effectiveFrom ?? ev.announcedAt, eventId: evRec.id };
      }
      appliedEventIds.push(evRec.id);
      continue;
    }

    if (ev.retirement) {
      const ret = ev.retirement;
      appliedEventIds.push(evRec.id);

      if (ret.retirementKind === "hard") {
        const resolved = resolveHardRetirementDeadline(ret);
        if (!resolved.ok || resolved.deadlineMs === undefined) {
          // Cannot auto-retire date-only hard deadline lacking valid IANA timezone!
          status = "undecided_retirement";
          autoRetired = false;
          reviewRequired = true;
          reason = resolved.reason;
          scheduledRetirement = {
            eventId: evRec.id,
            date: ret.date,
            retirementKind: ret.retirementKind,
          };
        } else {
          scheduledRetirement = {
            eventId: evRec.id,
            date: ret.date,
            retirementKind: ret.retirementKind,
            timezone: resolved.timezone,
            deadlineEpochMs: resolved.deadlineMs,
          };
          const hasPassed = asOfMs >= resolved.deadlineMs;
          if (hasPassed) {
            status = "retired";
            autoRetired = true;
            reason = "deadlineElapsed";
            if (!openRetiredInterval) {
              openRetiredInterval = {
                from: new Date(resolved.deadlineMs).toISOString(),
                eventId: evRec.id,
              };
            }
          } else if (status !== "retired") {
            status = "deprecated";
            reason = "scheduled_hard_retirement";
          }
        }
      } else {
        // `tentative`, `not_before`, `pending` NEVER auto-retire (T13)!
        scheduledRetirement = {
          eventId: evRec.id,
          date: ret.date,
          retirementKind: ret.retirementKind,
        };
        if (ret.date) {
          const parsed = parseFlexibleTimestamp(ret.date);
          if (parsed && asOfMs >= parsed.earliestPossibleMs) {
            reviewRequired = true;
          }
        }
        if (status !== "retired" && ev.kind !== "lifecycle_correction") {
          status = "deprecated";
        }
        autoRetired = false;
        reason = `non_hard_${ret.retirementKind}_never_auto_retires`;
      }
    }
  }

  if (openRetiredInterval) {
    retiredIntervals.push(openRetiredInterval);
  }

  return {
    subject: subjectRef,
    asOf: options.asOf,
    status,
    autoRetired,
    reviewRequired,
    reason,
    scheduledRetirement,
    retiredIntervals,
    appliedEventIds: [...new Set(appliedEventIds)],
    supersededEventIds: [...supersededIds].sort(),
    retractedEventIds: [...retractedIds].sort(),
    ignoredEventIds: [...new Set(ignoredEventIds)].sort(),
  };
}

export interface BindingSwitchEvaluation {
  status: "resolved" | "undecided" | "retired" | "not_found";
  callId: string;
  service: string;
  asOf: string;
  binding?: LoadedRecord<Binding>;
  target?: string;
  reason?: string;
  window?: { from: string; until: string };
  candidates?: LoadedRecord<Binding>[];
}

function bindingAnchorStartMs(b: Binding): number | undefined {
  const raw = b.effective?.from ?? b.observedAt;
  return resolveTimestampBoundaryMs(raw, "start");
}

function bindingAnchorEndMs(b: Binding): number | undefined {
  if (b.effective?.until) {
    return resolveTimestampBoundaryMs(b.effective.until, "start");
  }
  return resolveTimestampBoundaryMs(b.observedAt, "end");
}

function getBindingExplicitWindow(b: Binding): {
  hasExplicit: boolean;
  fromMs: number;
  untilMs: number;
} {
  const fromRaw = b.effective?.from;
  const untilRaw = b.effective?.until;
  const hasExplicit = Boolean(fromRaw || untilRaw);
  const fromMs = fromRaw ? (resolveTimestampBoundaryMs(fromRaw, "start") ?? -Infinity) : -Infinity;
  const untilMs = untilRaw ? (resolveTimestampBoundaryMs(untilRaw, "start") ?? Infinity) : Infinity;
  return { hasExplicit, fromMs, untilMs };
}

/**
 * Resolve a service's `callId` binding at `asOf`, supporting rolling alias switches (Spec §3.4 & T14):
 * - Uses one unified half-open `[from, until)` temporal-selection algorithm for both 1 and N bindings.
 * - Evaluates service/call_id AND target model/snapshot lifecycle at the binding's scope.
 * - A still-usable older `callId` is NOT invalidated when a newer snapshot/callId is released.
 * - When a rolling alias switches targets between `oldBinding.observedAt` and `newBinding.observedAt`
 *   without an explicit switch timestamp (`effective.until`/`effective.from`), queries strictly inside
 *   that gap return `{ status: "undecided", reason: "undisclosed_switch_window" }` instead of guessing!
 */
export function evaluateBindingAt(
  catalog: RegistryCatalog,
  serviceRef: string,
  callId: string,
  asOf: string,
  scope?: Partial<LifecycleScope>,
): BindingSwitchEvaluation {
  const normSvc = normalizeServiceId(catalog, serviceRef) ?? serviceRef;
  const asOfMs = parseAsOfMs(asOf);

  const matching: LoadedRecord<Binding>[] = [];
  for (const bRec of catalog.bindings.values()) {
    const bSvc = normalizeServiceId(catalog, bRec.data.service ?? bRec.parentId);
    if (bSvc === normSvc && bRec.data.callId === callId) {
      matching.push(bRec);
    }
  }

  if (matching.length === 0) {
    return { status: "not_found", callId, service: normSvc, asOf };
  }

  // Check service / call_id-scoped lifecycle retirement first
  const callIdLife = evaluateLifecycle(catalog, normSvc, {
    asOf,
    scope: {
      level: "call_id",
      service: normSvc,
      callId,
      accessRegion: scope?.accessRegion,
      processingScope: scope?.processingScope,
      accountTier: scope?.accountTier,
      market: scope?.market,
    },
    inheritGlobalForScoped: false,
  });
  if (callIdLife.status === "retired") {
    return {
      status: "retired",
      callId,
      service: normSvc,
      asOf,
      reason: callIdLife.reason ?? "call_id_retired",
    };
  }

  // Unified temporal selection across 1 or N bindings
  const ordered = [...matching].sort((a, b) => {
    const aMs = bindingAnchorStartMs(a.data) ?? Number.NEGATIVE_INFINITY;
    const bMs = bindingAnchorStartMs(b.data) ?? Number.NEGATIVE_INFINITY;
    return aMs !== bMs ? aMs - bMs : a.id.localeCompare(b.id);
  });

  let chosen: LoadedRecord<Binding> | undefined;

  // 1. Exact explicit half-open `[from, until)` effective window match
  const explicitEntries = ordered.map((rec) => ({
    rec,
    win: getBindingExplicitWindow(rec.data),
  }));
  const activeExplicit = explicitEntries.filter(
    ({ win }) => win.hasExplicit && asOfMs >= win.fromMs && asOfMs < win.untilMs,
  );

  if (activeExplicit.length > 0) {
    const distinctTargets = new Set(activeExplicit.map(({ rec }) => rec.data.target));
    if (distinctTargets.size > 1) {
      return {
        status: "undecided",
        callId,
        service: normSvc,
        asOf,
        reason: "overlapping_effective_windows",
        candidates: activeExplicit.map(({ rec }) => rec),
      };
    }
    chosen = activeExplicit[activeExplicit.length - 1]!.rec;
  } else if (explicitEntries.every(({ win }) => win.hasExplicit)) {
    // All candidate bindings declare explicit `[from, until)` windows, and none covers `asOfMs`
    for (let i = 0; i < explicitEntries.length - 1; i++) {
      const prev = explicitEntries[i]!;
      const next = explicitEntries[i + 1]!;
      if (asOfMs >= prev.win.untilMs && asOfMs < next.win.fromMs) {
        return {
          status: "undecided",
          callId,
          service: normSvc,
          asOf,
          reason: "undisclosed_switch_window",
          window: {
            from: prev.rec.data.effective?.until ?? new Date(prev.win.untilMs).toISOString(),
            until: next.rec.data.effective?.from ?? new Date(next.win.fromMs).toISOString(),
          },
          candidates: [prev.rec, next.rec],
        };
      }
    }

    const expired = explicitEntries.filter(({ win }) => asOfMs >= win.untilMs);
    if (expired.length > 0) {
      const lastExpired = expired[expired.length - 1]!.rec;
      return {
        status: "retired",
        callId,
        service: normSvc,
        asOf,
        binding: lastExpired,
        target: lastExpired.data.target,
        reason: "binding_effective_ended",
      };
    }

    return {
      status: "not_found",
      callId,
      service: normSvc,
      asOf,
      reason: "before_effective_from",
      candidates: ordered,
    };
  } else {
    // 2. Check undisclosed switch windows between consecutive bindings with different targets
    for (let i = 0; i < ordered.length - 1; i++) {
      const prev = ordered[i]!;
      const next = ordered[i + 1]!;
      if (prev.data.target === next.data.target) {
        continue;
      }
      const prevEndMs = bindingAnchorEndMs(prev.data);
      const nextStartMs = bindingAnchorStartMs(next.data);
      const hasExactSwitchBoundary =
        Boolean(prev.data.effective?.until) &&
        Boolean(next.data.effective?.from) &&
        prevEndMs !== undefined &&
        nextStartMs !== undefined &&
        prevEndMs === nextStartMs;

      if (
        !hasExactSwitchBoundary &&
        prevEndMs !== undefined &&
        nextStartMs !== undefined &&
        asOfMs > prevEndMs &&
        asOfMs < nextStartMs
      ) {
        return {
          status: "undecided",
          callId,
          service: normSvc,
          asOf,
          reason: "undisclosed_switch_window",
          window: {
            from:
              prev.data.effective?.until ??
              prev.data.observedAt ??
              new Date(prevEndMs).toISOString(),
            until:
              next.data.effective?.from ??
              next.data.observedAt ??
              new Date(nextStartMs).toISOString(),
          },
          candidates: [prev, next],
        };
      }
    }

    // 3. Select from bindings without explicit effective windows
    const openWindowBindings = explicitEntries
      .filter(({ win }) => !win.hasExplicit)
      .map(({ rec }) => rec);

    if (ordered.length === 1 && openWindowBindings.length === 1) {
      chosen = openWindowBindings[0]!;
    } else {
      for (const bRec of openWindowBindings) {
        const startMs = bindingAnchorStartMs(bRec.data);
        if (startMs === undefined || startMs <= asOfMs) {
          chosen = bRec;
        }
      }
      if (!chosen) {
        return {
          status: "undecided",
          callId,
          service: normSvc,
          asOf,
          reason: "before_first_observation",
          candidates: ordered,
        };
      }
    }
  }

  // Binding explicitly marked retired with no effective.until boundary
  if (chosen.data.status === "retired" && !chosen.data.effective?.until) {
    return {
      status: "retired",
      callId,
      service: normSvc,
      asOf,
      binding: chosen,
      target: chosen.data.target,
      reason: "binding_status_retired",
    };
  }

  // Evaluate resolved target (snapshot and/or base model) lifecycle at this binding's scope
  if (chosen.data.target) {
    const targetScope: LifecycleScope = {
      level: "call_id",
      service: normSvc,
      callId: chosen.data.callId,
      accessRegion: scope?.accessRegion ?? chosen.data.accessRegion,
      processingScope: scope?.processingScope ?? chosen.data.processingScope,
      accountTier: scope?.accountTier,
      market: scope?.market,
    };

    const targetLife = evaluateLifecycle(catalog, chosen.data.target, {
      asOf,
      scope: targetScope,
      inheritGlobalForScoped: true,
    });
    if (targetLife.status === "retired") {
      return {
        status: "retired",
        callId,
        service: normSvc,
        asOf,
        binding: chosen,
        target: chosen.data.target,
        reason: targetLife.reason ?? "target_retired",
      };
    }

    if (chosen.data.target.includes("#snapshots/")) {
      const baseModelRef = chosen.data.target.slice(0, chosen.data.target.indexOf("#snapshots/"));
      const modelLife = evaluateLifecycle(catalog, baseModelRef, {
        asOf,
        scope: targetScope,
        inheritGlobalForScoped: true,
      });
      if (modelLife.status === "retired") {
        return {
          status: "retired",
          callId,
          service: normSvc,
          asOf,
          binding: chosen,
          target: chosen.data.target,
          reason: modelLife.reason ?? "target_model_retired",
        };
      }
    }
  }

  return {
    status: "resolved",
    callId,
    service: normSvc,
    asOf,
    binding: chosen,
    target: chosen.data.target,
  };
}

/**
 * Verify that historical benchmark results pinned to a snapshot remain bound to that exact snapshot
 * even when a service's rolling alias `callId` later moves to a newer snapshot (T14).
 */
export function resolveBenchmarkResultTarget(
  catalog: RegistryCatalog,
  resultId: string,
): { model: string; snapshot?: string; pinned: boolean } | undefined {
  const rec = catalog.results.get(resultId);
  if (!rec) {
    return undefined;
  }
  const { model, snapshot } = rec.data.target;
  return {
    model,
    snapshot,
    pinned: Boolean(snapshot),
  };
}

/** Static validation across all lifecycle events and bindings in the catalog. */
export function validateLifecycle(catalog: RegistryCatalog): RuleDiagnostic[] {
  const diagnostics: RuleDiagnostic[] = [];
  const eventsBySubject = new Map<string, LoadedRecord<Event>[]>();

  for (const evRec of catalog.events.values()) {
    const list = eventsBySubject.get(evRec.data.subject) ?? [];
    list.push(evRec);
    eventsBySubject.set(evRec.data.subject, list);

    // Date-only hard retirement MUST provide valid IANA timezone (Spec §5.3 & T13)
    if (evRec.data.retirement?.retirementKind === "hard") {
      const check = resolveHardRetirementDeadline(evRec.data.retirement);
      if (!check.ok) {
        diagnostics.push(
          makeDiagnostic({
            ruleId: "LIFE_HARD_RETIREMENT_MISSING_TIMEZONE",
            severity: "error",
            file: evRec.file,
            raw: evRec.raw,
            pointer: "/retirement",
            message: `Event '${evRec.id}' declares a hard retirement without an evaluable UTC cutoff: ${check.reason}`,
            fix: "Provide an ISO-8601 timestamp with explicit offset or specify a valid IANA timezone in retirement.timezoneNote (e.g. 'America/Los_Angeles' or 'Asia/Shanghai').",
          }),
        );
      }
    }
  }

  // Check supersedes / retracts referential integrity & acyclicity per subject
  for (const [, list] of eventsBySubject.entries()) {
    for (const evRec of list) {
      for (const field of ["supersedes", "retracts"] as const) {
        const ref = evRec.data[field];
        if (!ref) {
          continue;
        }
        const target = findEventByRef(list, ref);
        if (!target) {
          diagnostics.push(
            makeDiagnostic({
              ruleId: "LIFE_UNRESOLVED_SUPERSEDES",
              severity: "error",
              file: evRec.file,
              raw: evRec.raw,
              pointer: `/${field}`,
              message: `Event '${evRec.id}' ${field} unknown event '${ref}' for subject '${evRec.data.subject}'.`,
            }),
          );
          continue;
        }
        const visited = new Set<string>([evRec.id]);
        let cur: LoadedRecord<Event> | undefined = target;
        while (cur) {
          if (visited.has(cur.id)) {
            diagnostics.push(
              makeDiagnostic({
                ruleId: "LIFE_SUPERSESSION_CYCLE",
                severity: "error",
                file: evRec.file,
                raw: evRec.raw,
                pointer: `/${field}`,
                message: `Cycle detected in event ${field} chain starting at '${evRec.id}'.`,
              }),
            );
            break;
          }
          visited.add(cur.id);
          const nextRef: string | undefined = cur.data.supersedes ?? cur.data.retracts;
          cur = nextRef ? findEventByRef(list, nextRef) : undefined;
        }
      }
    }
  }

  // Validate benchmark results referencing snapshots still point to valid snapshots (T14)
  for (const resRec of catalog.results.values()) {
    const { model, snapshot } = resRec.data.target;
    if (snapshot) {
      const snapId = snapshot.startsWith("model:") ? snapshot : `${model}#snapshots/${snapshot}`;
      if (!catalog.snapshots.has(snapId)) {
        diagnostics.push(
          makeDiagnostic({
            ruleId: "LIFE_RESULT_MISSING_SNAPSHOT",
            severity: "error",
            file: resRec.file,
            raw: resRec.raw,
            pointer: "/target/snapshot",
            message: `Benchmark result '${resRec.id}' pins snapshot '${snapId}' which does not exist.`,
          }),
        );
      }
    }
  }

  return diagnostics;
}
