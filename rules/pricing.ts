import Decimal from "decimal.js";
import type { Calendar, Service, Tariff } from "../schemas/index.ts";
import { findServiceRecord } from "./loader.ts";
import {
  encodeJsonPointer,
  getZonedDateTimeParts,
  isValidIanaTimeZone,
  makeDiagnostic,
  parseFlexibleTimestamp,
  type RegistryCatalog,
  type RuleDiagnostic,
} from "./types.ts";

const Dec = Decimal.clone({ precision: 34, rounding: Decimal.ROUND_HALF_EVEN });

type Quote = NonNullable<Tariff["quotes"][string]>;
type PricingRule = NonNullable<NonNullable<Quote["rules"]>[string]>;
type VolumeRule = Extract<PricingRule, { kind: "volume" }>;
type VolumeBand = NonNullable<VolumeRule["bands"][string]>;
type ScheduleRule = Extract<PricingRule, { kind: "schedule" }>;
type CombinationPolicy = NonNullable<Quote["combinations"]>[number];
type Channel = Service["channel"];

export interface ChannelFilter {
  origin?: Channel["origin"][];
  excludeOrigin?: Channel["origin"][];
  sale?: Channel["sale"][];
  excludeSale?: Channel["sale"][];
  operation?: Channel["operation"][];
  excludeOperation?: Channel["operation"][];
  routing?: Channel["routing"][];
  excludeRouting?: Channel["routing"][];
  authorization?: Channel["authorization"][];
  excludeAuthorization?: Channel["authorization"][];
  /**
   * When true (default), excluding a value (e.g. `excludeSale: ["resale"]`) still requires
   * the axis NOT to be `"unknown"` unless `allowUnknown` is explicitly set (Spec §3.3 / T10).
   */
  allowUnknownWhenExcluding?: boolean;
}

/**
 * 5-axis independent channel matcher across `origin`, `sale`, `operation`, `routing`, `authorization` (Spec §3.3, T10).
 */
export function matchesChannel(channel: Channel, filter: ChannelFilter): boolean {
  const allowUnknown = filter.allowUnknownWhenExcluding ?? false;

  const checkAxis = <T extends string>(value: T, include?: T[], exclude?: T[]): boolean => {
    if (include && include.length > 0 && !include.includes(value)) {
      return false;
    }
    if (exclude && exclude.length > 0) {
      if (exclude.includes(value)) {
        return false;
      }
      if (!allowUnknown && value === "unknown") {
        return false;
      }
    }
    return true;
  };

  return (
    checkAxis(channel.origin, filter.origin, filter.excludeOrigin) &&
    checkAxis(channel.sale, filter.sale, filter.excludeSale) &&
    checkAxis(channel.operation, filter.operation, filter.excludeOperation) &&
    checkAxis(channel.routing, filter.routing, filter.excludeRouting) &&
    checkAxis(channel.authorization, filter.authorization, filter.excludeAuthorization)
  );
}

export interface ScheduleEvaluation {
  status: "matched" | "undecided";
  rate?: string;
  reason?: string;
  localDate?: string;
  localTime?: string;
  coveredFrom?: string;
  coveredThrough?: string;
}

function parseHhMmToMinutes(hhmm: string): number {
  const parts = hhmm.split(":");
  return Number(parts[0]) * 60 + Number(parts[1]);
}

function previousCalendarDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! - 1));
  return dt.toISOString().slice(0, 10);
}

function prevIsoWeekday(isoWeekday: number): number {
  return isoWeekday === 1 ? 7 : isoWeekday - 1;
}

function evaluateSingleInstantSchedule(
  rule: ScheduleRule,
  calendar: Calendar | undefined,
  epochMs: number,
): ScheduleEvaluation {
  if (!isValidIanaTimeZone(rule.timezone)) {
    return { status: "undecided", reason: `invalid_timezone:${rule.timezone}` };
  }

  const zoned = getZonedDateTimeParts(epochMs, rule.timezone);
  const localMinutes = zoned.hour * 60 + zoned.minute;
  const localTime = `${String(zoned.hour).padStart(2, "0")}:${String(zoned.minute).padStart(2, "0")}`;

  const evaluateDayEligibility = (
    dateStr: string,
    isoWeekday: number,
    windowWeekdays?: number[],
  ): { ok: boolean; undecidedReason?: string } => {
    const allowedDays = windowWeekdays ?? rule.weekdays ?? [1, 2, 3, 4, 5, 6, 7];
    const isWeekend = isoWeekday === 6 || isoWeekday === 7;
    const excludes = new Set(rule.exclude ?? []);

    if (rule.calendar) {
      if (!calendar) {
        return { ok: false, undecidedReason: "calendar_missing" };
      }
      const inCoverage = dateStr >= calendar.coveredFrom && dateStr <= calendar.coveredThrough;
      const needsCalendarForHoliday =
        excludes.has("statutoryHoliday") && allowedDays.includes(isoWeekday);
      const needsCalendarForMakeup =
        (rule.makeupWorkdaysAsWorkdays === true || excludes.has("makeupWorkday")) && isWeekend;

      if (
        !inCoverage &&
        (needsCalendarForHoliday ||
          needsCalendarForMakeup ||
          (calendar.exceptions?.length ?? 0) > 0)
      ) {
        return { ok: false, undecidedReason: "calendar_expired" };
      }
      // If calendar is expired and rule explicitly depends on calendar, return calendar_expired conservatively
      if (!inCoverage) {
        return { ok: false, undecidedReason: "calendar_expired" };
      }

      const isHoliday = calendar.statutoryHolidays.some((h) => h.date === dateStr);
      const isMakeup = calendar.makeupWorkdays.some((m) => m.date === dateStr);

      if (isHoliday && excludes.has("statutoryHoliday")) {
        return { ok: false };
      }
      if (isMakeup) {
        if (excludes.has("makeupWorkday")) {
          return { ok: false };
        }
        if (rule.makeupWorkdaysAsWorkdays === true) {
          // Treated as a workday even though it falls on Sat/Sun
          return { ok: true };
        }
        // `makeupWorkdaysAsWorkdays: false` (or omitted): keeps weekend status!
      }
    }

    if (isWeekend && excludes.has("weekend")) {
      return { ok: false };
    }
    if (!allowedDays.includes(isoWeekday)) {
      return { ok: false };
    }
    return { ok: true };
  };

  for (const win of rule.windows) {
    const startMin = parseHhMmToMinutes(win.start);
    const endMin = parseHhMmToMinutes(win.end);

    if (startMin < endMin) {
      // Standard same-day half-open interval [start, end)
      const dayCheck = evaluateDayEligibility(zoned.localDate, zoned.isoWeekday, win.weekdays);
      if (dayCheck.undecidedReason) {
        return {
          status: "undecided",
          reason: dayCheck.undecidedReason,
          localDate: zoned.localDate,
          localTime,
          coveredFrom: calendar?.coveredFrom,
          coveredThrough: calendar?.coveredThrough,
        };
      }
      if (dayCheck.ok && localMinutes >= startMin && localMinutes < endMin) {
        return {
          status: "matched",
          rate: win.rate,
          localDate: zoned.localDate,
          localTime,
        };
      }
    } else if (startMin > endMin) {
      // Cross-midnight half-open window: [start, 24:00) on current day OR [00:00, end) continuing from previous day
      if (localMinutes >= startMin) {
        const dayCheck = evaluateDayEligibility(zoned.localDate, zoned.isoWeekday, win.weekdays);
        if (dayCheck.undecidedReason) {
          return {
            status: "undecided",
            reason: dayCheck.undecidedReason,
            localDate: zoned.localDate,
            localTime,
            coveredFrom: calendar?.coveredFrom,
            coveredThrough: calendar?.coveredThrough,
          };
        }
        if (dayCheck.ok) {
          return {
            status: "matched",
            rate: win.rate,
            localDate: zoned.localDate,
            localTime,
          };
        }
      } else if (localMinutes < endMin) {
        const prevDate = previousCalendarDate(zoned.localDate);
        const prevWd = prevIsoWeekday(zoned.isoWeekday);
        const prevCheck = evaluateDayEligibility(prevDate, prevWd, win.weekdays);
        if (prevCheck.undecidedReason) {
          return {
            status: "undecided",
            reason: prevCheck.undecidedReason,
            localDate: zoned.localDate,
            localTime,
            coveredFrom: calendar?.coveredFrom,
            coveredThrough: calendar?.coveredThrough,
          };
        }
        if (prevCheck.ok) {
          return {
            status: "matched",
            rate: win.rate,
            localDate: zoned.localDate,
            localTime,
          };
        }
      }
    }
  }

  // Still verify calendar expiration when falling through to defaultRate on a weekday/eligible day
  const fallbackCheck = evaluateDayEligibility(zoned.localDate, zoned.isoWeekday);
  if (fallbackCheck.undecidedReason) {
    return {
      status: "undecided",
      reason: fallbackCheck.undecidedReason,
      localDate: zoned.localDate,
      localTime,
      coveredFrom: calendar?.coveredFrom,
      coveredThrough: calendar?.coveredThrough,
    };
  }

  return {
    status: "matched",
    rate: rule.defaultRate,
    localDate: zoned.localDate,
    localTime,
  };
}

/**
 * Evaluate a peak/off-peak schedule rule at `timestampIso` (and optional `requestEndIso`)
 * using `Intl.DateTimeFormat`, statutory holiday calendar, `makeupWorkdaysAsWorkdays`,
 * half-open `[start, end)` intervals, and cross-midnight support (Spec §6.4, T17).
 */
export function evaluateSchedule(
  rule: ScheduleRule,
  calendar: Calendar | undefined,
  timestampIso: string,
  requestEndIso?: string,
): ScheduleEvaluation {
  const startMs = Date.parse(timestampIso);
  if (Number.isNaN(startMs)) {
    return { status: "undecided", reason: `invalid_timestamp:${timestampIso}` };
  }

  if (requestEndIso) {
    const endMs = Date.parse(requestEndIso);
    if (Number.isNaN(endMs)) {
      return { status: "undecided", reason: `invalid_timestamp:${requestEndIso}` };
    }
    if (rule.timeBasis === "request_end") {
      return evaluateSingleInstantSchedule(rule, calendar, endMs);
    }
    if (rule.timeBasis === "unknown") {
      const startRes = evaluateSingleInstantSchedule(rule, calendar, startMs);
      const endRes = evaluateSingleInstantSchedule(rule, calendar, endMs);
      if (startRes.status === "undecided") {
        return startRes;
      }
      if (endRes.status === "undecided") {
        return endRes;
      }
      if (startRes.rate !== endRes.rate) {
        return {
          status: "undecided",
          reason: "unknown_time_basis_crossing_boundary",
          localDate: startRes.localDate,
          localTime: startRes.localTime,
        };
      }
      return startRes;
    }
  }

  return evaluateSingleInstantSchedule(rule, calendar, startMs);
}

/** Parse standard pricing unit strings (`per_M_tokens`, `1M_tokens`, `1K_tokens`, etc.) to exact Decimal denominator. */
export function getUnitDenominator(unit: string | undefined): InstanceType<typeof Dec> {
  if (!unit) {
    return new Dec(1_000_000);
  }
  const u = unit.trim().toLowerCase();
  if (
    u === "per_m_tokens" ||
    u === "1m_tokens" ||
    u === "per_1m_tokens" ||
    u === "1m" ||
    u === "million_tokens" ||
    u === "per_million_tokens"
  ) {
    return new Dec(1_000_000);
  }
  if (
    u === "per_k_tokens" ||
    u === "1k_tokens" ||
    u === "per_1k_tokens" ||
    u === "1k" ||
    u === "thousand_tokens" ||
    u === "per_thousand_tokens"
  ) {
    return new Dec(1_000);
  }
  if (
    u === "1_token" ||
    u === "per_token" ||
    u === "token" ||
    u === "1_call" ||
    u === "per_call" ||
    u === "call" ||
    u === "1_image" ||
    u === "per_image" ||
    u === "1_second" ||
    u === "per_second" ||
    u === "1_minute" ||
    u === "per_minute" ||
    u === "1_request" ||
    u === "per_request"
  ) {
    return new Dec(1);
  }
  const numericMatch = /^(?:per_)?(\d+)_/.exec(u);
  if (numericMatch) {
    return new Dec(numericMatch[1]!);
  }
  return new Dec(1_000_000);
}

interface NormalizedBand {
  key: string;
  lower: number;
  lowerInclusive: boolean;
  upper: number;
  upperInclusive: boolean;
  rates: Record<string, string>;
  unit?: string;
}

function normalizeBand(key: string, band: VolumeBand): NormalizedBand {
  const lower = band.gte ?? band.gt ?? 0;
  const lowerInclusive = band.gte !== undefined || band.gt === undefined;
  const upper = band.lte ?? band.lt ?? Number.POSITIVE_INFINITY;
  const upperInclusive = band.lte !== undefined;

  const rates: Record<string, string> = {};
  if ("charges" in band && band.charges) {
    for (const [k, v] of Object.entries(band.charges)) {
      rates[k] = v;
    }
  } else {
    const shorthand = band as {
      input?: string;
      freshInput?: string;
      output?: string;
      cacheRead?: string;
      cacheWrite?: string;
      reasoning?: string;
    };
    if (shorthand.input !== undefined) rates.input = shorthand.input;
    if (shorthand.freshInput !== undefined) rates.freshInput = shorthand.freshInput;
    if (shorthand.output !== undefined) rates.output = shorthand.output;
    if (shorthand.cacheRead !== undefined) rates.cacheRead = shorthand.cacheRead;
    if (shorthand.cacheWrite !== undefined) rates.cacheWrite = shorthand.cacheWrite;
    if (shorthand.reasoning !== undefined) rates.reasoning = shorthand.reasoning;
  }

  return { key, lower, lowerInclusive, upper, upperInclusive, rates, unit: band.unit };
}

function matchesBand(qty: number, band: NormalizedBand): boolean {
  const lowOk = band.lowerInclusive ? qty >= band.lower : qty > band.lower;
  const highOk = band.upperInclusive ? qty <= band.upper : qty < band.upper;
  return lowOk && highOk;
}

/** Validate integer-domain volume bands for emptiness, overlaps, and completeness from 0 (Spec §6.3, T18). */
export function validateVolumeBands(
  ruleKey: string,
  rule: VolumeRule,
  coverage: "complete" | "partial" | undefined,
  file: string,
  raw: string | undefined,
  pointerPrefix: string,
): RuleDiagnostic[] {
  const diagnostics: RuleDiagnostic[] = [];
  const entries = Object.entries(rule.bands).map(([k, b]) => normalizeBand(k, b));

  if (entries.length === 0) {
    diagnostics.push(
      makeDiagnostic({
        ruleId: "PRICE_EMPTY_BANDS",
        severity: "error",
        file,
        raw,
        pointer: `${pointerPrefix}/bands`,
        message: `Volume rule '${ruleKey}' defines zero bands.`,
      }),
    );
    return diagnostics;
  }

  // Convert each band to inclusive integer bounds [minInt, maxInt] for exact overlap/contiguity checks
  const intervals = entries.map((b) => {
    const minInt = b.lowerInclusive ? b.lower : b.lower + 1;
    const maxInt = Number.isFinite(b.upper)
      ? b.upperInclusive
        ? b.upper
        : b.upper - 1
      : Number.POSITIVE_INFINITY;
    return { band: b, minInt, maxInt };
  });

  for (const iv of intervals) {
    if (iv.minInt > iv.maxInt) {
      diagnostics.push(
        makeDiagnostic({
          ruleId: "PRICE_INVALID_BAND",
          severity: "error",
          file,
          raw,
          pointer: `${pointerPrefix}/bands/${iv.band.key}`,
          message: `Volume band '${iv.band.key}' in rule '${ruleKey}' is empty or inverted ([${iv.minInt}, ${iv.maxInt}]).`,
        }),
      );
    }
  }

  intervals.sort((a, b) => a.minInt - b.minInt || a.maxInt - b.maxInt);

  // Check overlaps
  for (let i = 0; i < intervals.length - 1; i++) {
    const cur = intervals[i]!;
    const next = intervals[i + 1]!;
    if (cur.maxInt >= next.minInt) {
      diagnostics.push(
        makeDiagnostic({
          ruleId: "PRICE_OVERLAPPING_BANDS",
          severity: "error",
          file,
          raw,
          pointer: `${pointerPrefix}/bands/${next.band.key}`,
          message: `Volume bands '${cur.band.key}' (<= ${cur.maxInt}) and '${next.band.key}' (>= ${next.minInt}) overlap in rule '${ruleKey}'.`,
        }),
      );
    }
  }

  // When coverage === "complete", require contiguous coverage starting from 0 (gt: 0 or gte: 0) with NO gaps (T18)!
  if (coverage === "complete") {
    const first = intervals[0]!;
    const startsAtZero =
      (first.band.lower === 0 && first.band.lowerInclusive) ||
      (first.band.lower === 0 && !first.band.lowerInclusive);
    if (!startsAtZero) {
      diagnostics.push(
        makeDiagnostic({
          ruleId: "PRICE_MISSING_FIRST_TIER",
          severity: "error",
          file,
          raw,
          pointer: `${pointerPrefix}/bands/${first.band.key}`,
          message: `Volume rule '${ruleKey}' declares coverage='complete' but first band '${first.band.key}' starts at ${first.band.lower} instead of 0.`,
          fix: "Add the missing first tier starting from 0 or set coverage to 'partial'.",
        }),
      );
    }

    for (let i = 0; i < intervals.length - 1; i++) {
      const cur = intervals[i]!;
      const next = intervals[i + 1]!;
      if (Number.isFinite(cur.maxInt) && cur.maxInt + 1 < next.minInt) {
        diagnostics.push(
          makeDiagnostic({
            ruleId: "PRICE_BAND_GAP",
            severity: "error",
            file,
            raw,
            pointer: `${pointerPrefix}/bands/${next.band.key}`,
            message: `Volume rule '${ruleKey}' declares coverage='complete' but has a gap between '${cur.band.key}' (ends at ${cur.maxInt}) and '${next.band.key}' (starts at ${next.minInt}).`,
            fix: "Close the gap between bands or set coverage to 'partial'.",
          }),
        );
      }
    }
  }

  return diagnostics;
}

/** Validate rule combination declarations for unknown rules, contradictions, and stack cycles (T18). */
export function validateCombinations(
  rules: Record<string, PricingRule> | undefined,
  combinations: CombinationPolicy[] | undefined,
  file: string,
  raw: string | undefined,
  pointerPrefix: string,
): RuleDiagnostic[] {
  const diagnostics: RuleDiagnostic[] = [];
  if (!combinations || combinations.length === 0) {
    return diagnostics;
  }
  const ruleKeys = new Set(Object.keys(rules ?? {}));

  const exclusivePairs = new Set<string>();
  const stackPairs = new Set<string>();
  const pairKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

  for (let i = 0; i < combinations.length; i++) {
    const combo = combinations[i]!;
    const ptr = `${pointerPrefix}/${i}`;
    const referenced =
      combo.kind === "stack"
        ? combo.order
        : combo.kind === "replace"
          ? [combo.target, combo.replacedBy]
          : combo.members;

    for (const rId of referenced) {
      if (!ruleKeys.has(rId)) {
        diagnostics.push(
          makeDiagnostic({
            ruleId: "PRICE_COMBINATION_UNKNOWN_RULE",
            severity: "error",
            file,
            raw,
            pointer: ptr,
            message: `Combination policy references unknown rule '${rId}'.`,
          }),
        );
      }
    }

    if (combo.kind === "stack") {
      if (new Set(combo.order).size !== combo.order.length) {
        diagnostics.push(
          makeDiagnostic({
            ruleId: "PRICE_COMBINATION_CYCLE",
            severity: "error",
            file,
            raw,
            pointer: `${ptr}/order`,
            message: `Stack combination contains duplicate rule in order: [${combo.order.join(", ")}].`,
          }),
        );
      }
      for (let a = 0; a < combo.order.length; a++) {
        for (let b = a + 1; b < combo.order.length; b++) {
          stackPairs.add(pairKey(combo.order[a]!, combo.order[b]!));
        }
      }
    } else if (combo.kind === "exclusive") {
      for (let a = 0; a < combo.members.length; a++) {
        for (let b = a + 1; b < combo.members.length; b++) {
          exclusivePairs.add(pairKey(combo.members[a]!, combo.members[b]!));
        }
      }
    } else if (combo.kind === "replace" && combo.target === combo.replacedBy) {
      diagnostics.push(
        makeDiagnostic({
          ruleId: "PRICE_COMBINATION_SELF_REPLACE",
          severity: "error",
          file,
          raw,
          pointer: ptr,
          message: `Replace combination cannot replace rule '${combo.target}' with itself.`,
        }),
      );
    }
  }

  for (const pk of exclusivePairs) {
    if (stackPairs.has(pk)) {
      diagnostics.push(
        makeDiagnostic({
          ruleId: "PRICE_COMBINATION_CONTRADICTION",
          severity: "error",
          file,
          raw,
          pointer: pointerPrefix,
          message: `Contradictory combination policy: rules (${pk.replace("|", ", ")}) are declared both 'exclusive' and 'stack'.`,
        }),
      );
    }
  }

  return diagnostics;
}

export interface UsageInput {
  input?: number;
  freshInput?: number;
  output?: number;
  cacheRead?: number;
  cacheWrite?: number;
  reasoning?: number;
  /** Additional arbitrary meter quantities (e.g. `web_search_calls`, `images`, `audio_seconds`). */
  meters?: Record<string, number>;
}

export interface PriceEvaluationRequest {
  /** Required ISO 4217 currency code. Zero FX conversion is ever performed (T15). */
  currency: string;
  usage: UsageInput;
  /** ISO-8601 timestamp with offset for schedule rules (optional if no schedule rule applies). */
  timestamp?: string;
  /** Optional request end timestamp for `timeBasis` boundary verification. */
  requestEnd?: string;
  /** Required when multiple deployment/processing scopes exist for an offer (e.g. `global` vs `eu`, T16). */
  processingScope?: string;
  accessRegion?: string;
  market?: string;
  serviceTier?: string;
  /** Explicitly activated rule IDs (e.g. promotions, tiers, surcharges) for combination testing (T18). */
  activeRules?: string[];
  /** Optional calendars map (defaults to `catalog.calendars` when evaluating via catalog). */
  calendars?: Map<string, Calendar>;
}

export interface PriceEvaluationResult {
  status: "priced" | "undecided" | "unknown" | "error";
  currency: string;
  /** Exact decimal string total (zero floating-point drift). */
  total?: string;
  /** Per-charge breakdown as exact decimal strings. */
  breakdown?: Record<string, string>;
  /** Matched volume band or schedule rate label(s). */
  matchedBand?: string;
  matchedRateTable?: string;
  appliedRules?: string[];
  reason?: string;
}

function getUsageQuantityForCharge(usage: UsageInput, chargeKey: string): number {
  switch (chargeKey) {
    case "input":
      return usage.input ?? usage.freshInput ?? 0;
    case "freshInput":
      return usage.freshInput ?? usage.input ?? 0;
    case "output":
      return usage.output ?? 0;
    case "cacheRead":
      return usage.cacheRead ?? 0;
    case "cacheWrite":
      return usage.cacheWrite ?? 0;
    case "reasoning":
      return usage.reasoning ?? 0;
    default:
      return usage.meters?.[chargeKey] ?? 0;
  }
}

function computeVolumeBasisQuantity(rule: VolumeRule, usage: UsageInput): number {
  const b = rule.basis.trim().toLowerCase();
  let base = 0;
  let addedCacheRead = false;
  let addedCacheWrite = false;
  if (b.includes("input_plus_cache")) {
    base =
      (usage.freshInput ?? usage.input ?? 0) + (usage.cacheRead ?? 0) + (usage.cacheWrite ?? 0);
    addedCacheRead = true;
    addedCacheWrite = true;
  } else if (
    b === "request.input_tokens" ||
    b === "input_tokens" ||
    b === "input" ||
    b === "prompt_tokens" ||
    b === "freshinput" ||
    b === "fresh_input"
  ) {
    base = usage.freshInput ?? usage.input ?? 0;
  } else if (b === "output" || b === "output_tokens" || b === "request.output_tokens") {
    base = usage.output ?? 0;
  } else if (b === "total_tokens" || b === "request.total_tokens") {
    base = (usage.input ?? usage.freshInput ?? 0) + (usage.output ?? 0);
  } else {
    base = usage.meters?.[rule.basis] ?? usage.input ?? usage.freshInput ?? 0;
  }

  // Cache-inclusive threshold (Spec §6.5, e.g. Anthropic Haiku 5.5 100k threshold)
  if (rule.includesCacheRead && !addedCacheRead) {
    base += usage.cacheRead ?? 0;
  }
  if (rule.includesCacheWrite && !addedCacheWrite) {
    base += usage.cacheWrite ?? 0;
  }
  return base;
}

function extractBaseChargePrice(
  quote: Quote,
  chargeKey: string,
  rateTableName?: string,
): { price?: InstanceType<typeof Dec>; denominator: InstanceType<typeof Dec>; status?: string } {
  const defaultDenom = getUnitDenominator(quote.unit);

  if (rateTableName) {
    const tbl =
      rateTableName === "peak"
        ? quote.peak
        : rateTableName === "offPeak"
          ? quote.offPeak
          : quote.rateTables?.[rateTableName];
    if (tbl && Object.hasOwn(tbl, chargeKey)) {
      return { price: new Dec(tbl[chargeKey]!), denominator: defaultDenom };
    }
  }

  const spec = quote.charges?.[chargeKey];
  if (spec === undefined) {
    return { denominator: defaultDenom };
  }
  if (typeof spec === "string") {
    return { price: new Dec(spec), denominator: defaultDenom };
  }
  const denom = spec.denominator
    ? new Dec(spec.denominator)
    : spec.unit
      ? getUnitDenominator(spec.unit)
      : defaultDenom;
  if (spec.status === "free" || spec.status === "included") {
    return { price: new Dec(0), denominator: denom, status: spec.status };
  }
  if (spec.price !== undefined) {
    return { price: new Dec(spec.price), denominator: denom, status: spec.status };
  }
  return { denominator: denom, status: spec.status };
}

/**
 * Evaluate a single `Tariff` (or select from candidate `Tariff[]` across processing scopes)
 * using exact `Decimal.js` arithmetic with ZERO FX conversion (Spec §6.1–§6.5, T15–T18).
 */
export function evaluateTariff(
  tariffOrList: Tariff | readonly Tariff[],
  request: PriceEvaluationRequest,
): PriceEvaluationResult {
  const candidates = Array.isArray(tariffOrList) ? [...tariffOrList] : [tariffOrList];

  // Filter by accessRegion / market if provided
  let filtered = candidates;
  if (request.accessRegion) {
    const regionMatched = filtered.filter(
      (t) => !t.accessRegion || t.accessRegion === request.accessRegion,
    );
    if (regionMatched.length > 0) {
      filtered = regionMatched;
    }
  }
  if (request.market) {
    const marketMatched = filtered.filter((t) => !t.market || t.market === request.market);
    if (marketMatched.length > 0) {
      filtered = marketMatched;
    }
  }

  // ProcessingScope isolation (T16): if multiple scopes exist or tariff requires one and request omits it -> undecided!
  const distinctScopes = new Set(
    filtered.map((t) => t.processingScope).filter((s): s is string => Boolean(s)),
  );
  if (distinctScopes.size > 0) {
    if (!request.processingScope) {
      return {
        status: "undecided",
        currency: request.currency,
        reason: `missing_processing_scope: available scopes [${[...distinctScopes].join(", ")}]`,
      };
    }
    filtered = filtered.filter((t) => t.processingScope === request.processingScope);
    if (filtered.length === 0) {
      return {
        status: "unknown",
        currency: request.currency,
        reason: `processing_scope_not_found:${request.processingScope}`,
      };
    }
  }

  if (filtered.length === 0) {
    return { status: "unknown", currency: request.currency, reason: "no_matching_tariff" };
  }
  if (filtered.length > 1) {
    return {
      status: "undecided",
      currency: request.currency,
      reason: "ambiguous_multiple_tariffs",
    };
  }

  const tariff = filtered[0]!;
  // Strict native-currency isolation: ZERO FX conversion (T15)!
  const quote = tariff.quotes[request.currency];
  if (!quote) {
    return {
      status: "unknown",
      currency: request.currency,
      reason: `currency_not_quoted:${request.currency}`,
    };
  }

  if (quote.pricingStatus === "inquiry_only") {
    return { status: "undecided", currency: request.currency, reason: "inquiry_only" };
  }
  if (quote.pricingStatus === "unknown" || quote.pricingStatus === "not_applicable") {
    return { status: "unknown", currency: request.currency, reason: quote.pricingStatus };
  }

  const rules: Record<string, PricingRule> = (quote.rules ?? {}) as Record<string, PricingRule>;
  const combinations: CombinationPolicy[] = [
    ...(tariff.combinations ?? []),
    ...(quote.combinations ?? []),
  ];
  const calendars = request.calendars ?? new Map<string, Calendar>();

  // Step 1: Identify active rules
  const activeRuleIds = new Set<string>();
  const explicitlyRequested = new Set(request.activeRules ?? []);
  for (const rId of explicitlyRequested) {
    if (Object.hasOwn(rules, rId)) {
      activeRuleIds.add(rId);
    }
  }
  // Automatically activate volume and schedule rules (and matching service_tier / region_adjustment rules)
  for (const [rId, rule] of Object.entries(rules)) {
    if (rule.kind === "volume" || rule.kind === "schedule") {
      activeRuleIds.add(rId);
    } else if (
      rule.kind === "service_tier" &&
      request.serviceTier &&
      rule.tier === request.serviceTier
    ) {
      activeRuleIds.add(rId);
    } else if (
      rule.kind === "region_adjustment" &&
      (request.processingScope === rule.region || request.accessRegion === rule.region)
    ) {
      activeRuleIds.add(rId);
    }
  }

  // Step 2: Check combination policies (`exclusive`, `unconfirmed`, `replace`, `stack`) (T18)
  for (const combo of combinations) {
    if (combo.kind === "exclusive") {
      const present = combo.members.filter((m) => activeRuleIds.has(m));
      if (present.length >= 2) {
        return {
          status: "error",
          currency: request.currency,
          reason: `exclusive_rules_conflict:${present.join(",")}`,
        };
      }
    }
    if (combo.kind === "unconfirmed") {
      const present = combo.members.filter((m) => activeRuleIds.has(m));
      if (present.length >= 2) {
        return {
          status: "undecided",
          currency: request.currency,
          reason: `unconfirmed_combination:${present.join(",")}:${combo.reason}`,
        };
      }
    }
  }

  // Apply `replace` policies
  for (const combo of combinations) {
    if (combo.kind === "replace") {
      if (activeRuleIds.has(combo.target) && activeRuleIds.has(combo.replacedBy)) {
        activeRuleIds.delete(combo.target);
      }
    }
  }

  // Step 3: Evaluate schedule rules first to determine active rate table (`peak` / `offPeak` / named table)
  let selectedRateTable: string | undefined;
  const appliedRules: string[] = [];

  for (const rId of activeRuleIds) {
    const rule = rules[rId]!;
    if (rule.kind !== "schedule") {
      continue;
    }
    if (!request.timestamp) {
      return {
        status: "undecided",
        currency: request.currency,
        reason: `missing_timestamp_for_schedule:${rId}`,
      };
    }
    const cal = rule.calendar ? calendars.get(rule.calendar) : undefined;
    const sched = evaluateSchedule(rule, cal, request.timestamp, request.requestEnd);
    if (sched.status === "undecided") {
      return {
        status: "undecided",
        currency: request.currency,
        reason: sched.reason ?? "schedule_undecided",
      };
    }
    selectedRateTable = sched.rate;
    appliedRules.push(rId);
  }

  // Step 4: Determine base charge costs & evaluate volume rules (`whole_request` vs `graduated`)
  const breakdownDec = new Map<string, InstanceType<typeof Dec>>();
  const chargeUnitPrices = new Map<
    string,
    { price: InstanceType<typeof Dec>; denominator: InstanceType<typeof Dec> }
  >();
  let matchedBandName: string | undefined;

  // Populate base rates for all standard charges present in usage or rate table
  const candidateChargeKeys = new Set<string>([
    ...Object.keys(quote.charges ?? {}),
    ...Object.keys(quote.peak ?? {}),
    ...Object.keys(quote.offPeak ?? {}),
    ...Object.keys(selectedRateTable ? (quote.rateTables?.[selectedRateTable] ?? {}) : {}),
    ...(request.usage.input !== undefined ? ["input"] : []),
    ...(request.usage.freshInput !== undefined ? ["freshInput"] : []),
    ...(request.usage.output !== undefined ? ["output"] : []),
    ...(request.usage.cacheRead !== undefined ? ["cacheRead"] : []),
    ...(request.usage.cacheWrite !== undefined ? ["cacheWrite"] : []),
    ...(request.usage.reasoning !== undefined ? ["reasoning"] : []),
    ...Object.keys(request.usage.meters ?? {}),
  ]);

  for (const ck of candidateChargeKeys) {
    const base = extractBaseChargePrice(quote, ck, selectedRateTable);
    if (base.price !== undefined) {
      chargeUnitPrices.set(ck, { price: base.price, denominator: base.denominator });
    }
  }

  // Evaluate volume rules
  for (const rId of activeRuleIds) {
    const rule = rules[rId]!;
    if (rule.kind !== "volume") {
      continue;
    }
    const basisQty = computeVolumeBasisQuantity(rule, request.usage);
    const normBands = (Object.entries(rule.bands) as Array<[string, VolumeBand]>)
      .map(([k, b]) => normalizeBand(k, b))
      .sort((a, b) => a.lower - b.lower);
    const ruleDenom = getUnitDenominator(rule.unit ?? quote.unit ?? tariff.unit);

    if (rule.mode === "whole_request") {
      const matched = normBands.find((b) => matchesBand(basisQty, b));
      if (!matched) {
        return {
          status: "undecided",
          currency: request.currency,
          reason: `outside_coverage:basis=${basisQty}`,
        };
      }
      matchedBandName = matched.key;
      const bandDenom = matched.unit ? getUnitDenominator(matched.unit) : ruleDenom;
      for (const ck of rule.affects) {
        const rateStr = matched.rates[ck];
        if (rateStr !== undefined) {
          chargeUnitPrices.set(ck, { price: new Dec(rateStr), denominator: bandDenom });
        }
      }
      appliedRules.push(rId);
    } else {
      // Graduated (marginal) tier slicing across bands!
      // Verify basisQty falls within at least the max covered upper bound
      const maxUpper = normBands.reduce(
        (acc, b) => Math.max(acc, b.upper),
        Number.NEGATIVE_INFINITY,
      );
      const minBand = normBands[0];
      if (
        !minBand ||
        basisQty > maxUpper ||
        (!matchesBand(basisQty, minBand) && basisQty < minBand.lower)
      ) {
        return {
          status: "undecided",
          currency: request.currency,
          reason: `outside_coverage:basis=${basisQty}`,
        };
      }
      for (const ck of rule.affects) {
        const qty = getUsageQuantityForCharge(request.usage, ck);
        if (qty <= 0) {
          breakdownDec.set(ck, new Dec(0));
          continue;
        }
        let cost = new Dec(0);
        for (const band of normBands) {
          const minInt = band.lowerInclusive ? band.lower : band.lower + 1;
          const maxInt = Number.isFinite(band.upper)
            ? band.upperInclusive
              ? band.upper
              : band.upper - 1
            : Number.POSITIVE_INFINITY;
          if (qty < minInt) {
            break;
          }
          const sliceStart = Math.max(minInt, 1);
          const sliceEnd = Math.min(qty, maxInt);
          const sliceCount = Math.max(0, sliceEnd - sliceStart + 1);
          if (sliceCount > 0 && band.rates[ck] !== undefined) {
            const bandDenom = band.unit ? getUnitDenominator(band.unit) : ruleDenom;
            cost = cost.plus(new Dec(sliceCount).times(new Dec(band.rates[ck]!)).div(bandDenom));
            matchedBandName = band.key;
          }
        }
        breakdownDec.set(ck, cost);
      }
      appliedRules.push(rId);
    }
  }

  // Step 5: Compute modifier rules (service_tier / promotion / region_adjustment / surcharge) with explicit stacking order!
  const modifierRuleIds = [...activeRuleIds].filter((rId) => {
    const k = rules[rId]!.kind;
    return (
      k === "service_tier" || k === "promotion" || k === "region_adjustment" || k === "surcharge"
    );
  });

  // Validate multi-modifier interactions on shared charges
  const modifierRulesByCharge = new Map<string, string[]>();
  for (const rId of modifierRuleIds) {
    const rule = rules[rId]!;
    if ("affects" in rule) {
      for (const ck of rule.affects) {
        const list = modifierRulesByCharge.get(ck) ?? [];
        list.push(rId);
        modifierRulesByCharge.set(ck, list);
      }
    }
  }

  for (const [ck, rIds] of modifierRulesByCharge.entries()) {
    if (rIds.length < 2) {
      continue;
    }
    const stackPolicy = combinations.find(
      (c): c is Extract<CombinationPolicy, { kind: "stack" }> =>
        c.kind === "stack" && c.charges.includes(ck) && rIds.every((id) => c.order.includes(id)),
    );
    if (!stackPolicy) {
      return {
        status: "undecided",
        currency: request.currency,
        reason: `undeclared_combination:${ck}:${rIds.join(",")}`,
      };
    }
  }

  // Apply single or stacked modifiers to unit prices
  for (const [ck, rIds] of modifierRulesByCharge.entries()) {
    const baseEntry = chargeUnitPrices.get(ck);
    const stackPolicy =
      rIds.length >= 2
        ? combinations.find(
            (c): c is Extract<CombinationPolicy, { kind: "stack" }> =>
              c.kind === "stack" &&
              c.charges.includes(ck) &&
              rIds.every((id) => c.order.includes(id)),
          )
        : undefined;

    const orderedIds = stackPolicy ? stackPolicy.order.filter((id) => rIds.includes(id)) : rIds;
    const stackBasis = stackPolicy?.basis ?? "previous_result";
    const originalPrice = baseEntry?.price;
    let currentPrice = baseEntry?.price;
    let currentDenom = baseEntry?.denominator ?? getUnitDenominator(quote.unit ?? tariff.unit);

    for (const rId of orderedIds) {
      const rule = rules[rId]!;
      if (rule.kind === "volume" || rule.kind === "schedule") {
        continue;
      }
      if (rule.effect === "unknown") {
        return { status: "undecided", currency: request.currency, reason: `rule_unknown:${rId}` };
      }
      if (rule.effect === "free" || rule.effect === "included") {
        currentPrice = new Dec(0);
      } else if (rule.effect === "select_table" && rule.rateTable) {
        const tbl = quote.rateTables?.[rule.rateTable];
        if (tbl && Object.hasOwn(tbl, ck)) {
          currentPrice = new Dec(tbl[ck]!);
        }
      } else if (rule.effect === "absolute_replace" && rule.charges?.[ck] !== undefined) {
        currentPrice = new Dec(rule.charges[ck]!);
        if (rule.unit) {
          currentDenom = getUnitDenominator(rule.unit);
        }
      } else if (rule.effect === "multiplier" && rule.multiplier !== undefined) {
        const mult = new Dec(rule.multiplier);
        if (
          stackBasis === "base_price" &&
          originalPrice !== undefined &&
          currentPrice !== undefined
        ) {
          // Additive delta relative to base price: current + base * (mult - 1)
          currentPrice = currentPrice.plus(originalPrice.times(mult.minus(1)));
        } else if (currentPrice !== undefined) {
          currentPrice = currentPrice.times(mult);
        }
      } else if (rule.effect === "surcharge" && rule.charges?.[ck] !== undefined) {
        const addend = new Dec(rule.charges[ck]!);
        currentPrice = (currentPrice ?? new Dec(0)).plus(addend);
      }
      appliedRules.push(rId);
    }

    if (currentPrice !== undefined) {
      chargeUnitPrices.set(ck, { price: currentPrice, denominator: currentDenom });
    }
  }

  // Step 6: Compute final per-charge and total costs in exact Decimal!
  // Avoid double-charging alias keys `input` and `freshInput` when only one is priced.
  const hasExplicitFreshInputPrice =
    chargeUnitPrices.has("freshInput") || breakdownDec.has("freshInput");
  const hasExplicitInputPrice = chargeUnitPrices.has("input") || breakdownDec.has("input");
  const effectiveChargeKeys = new Set<string>([
    ...candidateChargeKeys,
    ...chargeUnitPrices.keys(),
    ...breakdownDec.keys(),
  ]);
  if (hasExplicitInputPrice && !hasExplicitFreshInputPrice) {
    effectiveChargeKeys.delete("freshInput");
  } else if (hasExplicitFreshInputPrice && !hasExplicitInputPrice) {
    effectiveChargeKeys.delete("input");
  }

  let totalDec = new Dec(0);
  const breakdown: Record<string, string> = {};

  for (const ck of effectiveChargeKeys) {
    if (breakdownDec.has(ck)) {
      const c = breakdownDec.get(ck)!;
      if (!c.isZero() || getUsageQuantityForCharge(request.usage, ck) > 0) {
        breakdown[ck] = c.toFixed();
        totalDec = totalDec.plus(c);
      }
      continue;
    }

    const qty = getUsageQuantityForCharge(request.usage, ck);
    if (qty <= 0) {
      continue;
    }
    const unitInfo = chargeUnitPrices.get(ck);
    if (!unitInfo) {
      return {
        status: "undecided",
        currency: request.currency,
        reason: `missing_rate_for_charge:${ck}`,
      };
    }
    const cost = new Dec(qty).times(unitInfo.price).div(unitInfo.denominator);
    breakdown[ck] = cost.toFixed();
    totalDec = totalDec.plus(cost);
  }

  return {
    status: "priced",
    currency: request.currency,
    total: totalDec.toFixed(),
    breakdown,
    matchedBand: matchedBandName,
    matchedRateTable: selectedRateTable,
    appliedRules: [...new Set(appliedRules)],
  };
}

export interface PriceConflictWindow {
  currency: string;
  tariffA: string;
  tariffB: string;
  conflictKind: "overlapping_effective" | "unbounded_observation_conflict";
  /** Bounded conflict interval; historical intervals strictly before `windowFrom` remain untouched (T19)! */
  windowFrom: string;
  windowUntil?: string;
  settledBefore: string;
  reason: string;
}

function getTariffStartMs(
  t: Tariff,
  currency: string,
): { ms: number; raw: string; kind: "effective" | "observed_snapshot" } | undefined {
  const quoteTerm = t.quotes[currency]?.term;
  const term = quoteTerm ?? t.term;
  const kind = term?.kind ?? (term?.effectiveFrom ? "effective" : "observed_snapshot");
  const raw = term?.effectiveFrom ?? term?.observedOn ?? t.observedOn;
  if (!raw) {
    return undefined;
  }
  const p = parseFlexibleTimestamp(raw);
  if (!p) {
    return undefined;
  }
  const ms = p.instantMs ?? Date.UTC(p.year, (p.month ?? 1) - 1, p.day ?? 1, 0, 0, 0, 0);
  return { ms, raw, kind };
}

function getTariffEndMs(t: Tariff, currency: string): { ms: number; raw: string } | undefined {
  const term = t.quotes[currency]?.term ?? t.term;
  const raw = term?.effectiveUntil;
  if (!raw) {
    return undefined;
  }
  const p = parseFlexibleTimestamp(raw);
  if (!p) {
    return undefined;
  }
  const ms = p.instantMs ?? Date.UTC(p.year, (p.month ?? 1) - 1, p.day ?? 1, 0, 0, 0, 0);
  return { ms, raw };
}

function quotesHaveDifferentPrices(a: Quote, b: Quote): boolean {
  const fingerprint = (q: Quote): string =>
    JSON.stringify({
      charges: q.charges,
      peak: q.peak,
      offPeak: q.offPeak,
      rateTables: q.rateTables,
      rules: q.rules,
      pricingStatus: q.pricingStatus,
    });
  return fingerprint(a) !== fingerprint(b);
}

/**
 * Detect pricing conflicts and missing-effective-date observation transitions (Spec §4.3 & T19):
 * - Bounds conflict windows strictly without rewriting previously settled historical intervals!
 */
export function detectPriceConflicts(
  tariffs: ReadonlyArray<{ id: string; data: Tariff }>,
  currency: string,
): PriceConflictWindow[] {
  const conflicts: PriceConflictWindow[] = [];
  const withCurrency = tariffs.filter((t) => Object.hasOwn(t.data.quotes, currency));

  for (let i = 0; i < withCurrency.length; i++) {
    for (let j = i + 1; j < withCurrency.length; j++) {
      const a = withCurrency[i]!;
      const b = withCurrency[j]!;

      // Only compare tariffs covering the exact same commercial scope
      if (
        a.data.offer !== b.data.offer ||
        a.data.service !== b.data.service ||
        a.data.accessRegion !== b.data.accessRegion ||
        a.data.processingScope !== b.data.processingScope ||
        a.data.market !== b.data.market ||
        a.data.accountTier !== b.data.accountTier ||
        a.data.serviceMode !== b.data.serviceMode
      ) {
        continue;
      }

      const qa = a.data.quotes[currency]!;
      const qb = b.data.quotes[currency]!;
      if (!quotesHaveDifferentPrices(qa, qb)) {
        continue;
      }

      const startA = getTariffStartMs(a.data, currency);
      const startB = getTariffStartMs(b.data, currency);
      if (!startA || !startB) {
        continue;
      }

      const [earlier, later, sEarlier, sLater] =
        startA.ms <= startB.ms ? [a, b, startA, startB] : [b, a, startB, startA];
      const eEarlier = getTariffEndMs(earlier.data, currency);
      const eLater = getTariffEndMs(later.data, currency);

      // Case 1: Earlier effective tariff has no end, later is an observed_snapshot without effectiveFrom (T19)
      if (sEarlier.kind === "effective" && !eEarlier && sLater.kind === "observed_snapshot") {
        const lastConfirmed =
          earlier.data.quotes[currency]?.term?.checkedAt ??
          earlier.data.term?.checkedAt ??
          sEarlier.raw;
        conflicts.push({
          currency,
          tariffA: earlier.id,
          tariffB: later.id,
          conflictKind: "unbounded_observation_conflict",
          windowFrom: lastConfirmed,
          windowUntil: sLater.raw,
          settledBefore: lastConfirmed,
          reason: `Observed price change on ${sLater.raw} lacks effectiveFrom; uncertainty bounded to (${lastConfirmed}, ${sLater.raw}] without rewriting settled history <= ${lastConfirmed}.`,
        });
        continue;
      }

      // Case 2: Both have effective intervals that overlap
      const earlierEndMs = eEarlier?.ms ?? Number.POSITIVE_INFINITY;
      const laterEndMs = eLater?.ms ?? Number.POSITIVE_INFINITY;
      if (sLater.ms < earlierEndMs) {
        const overlapEndMs = Math.min(earlierEndMs, laterEndMs);
        conflicts.push({
          currency,
          tariffA: earlier.id,
          tariffB: later.id,
          conflictKind: "overlapping_effective",
          windowFrom: sLater.raw,
          windowUntil: Number.isFinite(overlapEndMs)
            ? eEarlier && eEarlier.ms === overlapEndMs
              ? eEarlier.raw
              : eLater?.raw
            : undefined,
          settledBefore: sLater.raw,
          reason: `Overlapping effective pricing intervals between '${earlier.id}' and '${later.id}' for ${currency} starting at ${sLater.raw}.`,
        });
      }
    }
  }

  return conflicts;
}

/** Static validation across all tariffs and schedules in the catalog. */
export function validatePricing(catalog: RegistryCatalog): RuleDiagnostic[] {
  const diagnostics: RuleDiagnostic[] = [];

  for (const tariffRec of catalog.tariffs.values()) {
    const tariff = tariffRec.data;

    for (const [ccy, quote] of Object.entries(tariff.quotes)) {
      const effectiveCoverage = quote.coverage ?? tariff.coverage;

      if (quote.rules) {
        for (const [ruleKey, rule] of Object.entries(quote.rules)) {
          const rulePtr = encodeJsonPointer(["quotes", ccy, "rules", ruleKey]);

          if (rule.kind === "volume") {
            diagnostics.push(
              ...validateVolumeBands(
                ruleKey,
                rule,
                effectiveCoverage,
                tariffRec.file,
                tariffRec.raw,
                rulePtr,
              ),
            );
          } else if (rule.kind === "schedule") {
            if (!isValidIanaTimeZone(rule.timezone)) {
              diagnostics.push(
                makeDiagnostic({
                  ruleId: "PRICE_INVALID_TIMEZONE",
                  severity: "error",
                  file: tariffRec.file,
                  raw: tariffRec.raw,
                  pointer: `${rulePtr}/timezone`,
                  message: `Schedule rule '${ruleKey}' uses invalid IANA timezone '${rule.timezone}'.`,
                }),
              );
            }
            if (rule.calendar && !catalog.calendars.has(rule.calendar)) {
              diagnostics.push(
                makeDiagnostic({
                  ruleId: "PRICE_MISSING_CALENDAR",
                  severity: "error",
                  file: tariffRec.file,
                  raw: tariffRec.raw,
                  pointer: `${rulePtr}/calendar`,
                  message: `Schedule rule '${ruleKey}' references missing calendar '${rule.calendar}'.`,
                }),
              );
            }
          }
        }
      }

      const combinedPolicies = [...(tariff.combinations ?? []), ...(quote.combinations ?? [])];
      if (quote.combinations) {
        diagnostics.push(
          ...validateCombinations(
            quote.rules,
            quote.combinations,
            tariffRec.file,
            tariffRec.raw,
            encodeJsonPointer(["quotes", ccy, "combinations"]),
          ),
        );
      } else if (combinedPolicies.length > 0 && tariff.combinations) {
        diagnostics.push(
          ...validateCombinations(
            quote.rules,
            tariff.combinations,
            tariffRec.file,
            tariffRec.raw,
            "/combinations",
          ),
        );
      }
    }
  }

  // Detect overlapping effective pricing conflicts per service
  const tariffsByService = new Map<
    string,
    Array<{ id: string; file: string; raw: string; data: Tariff }>
  >();
  for (const tRec of catalog.tariffs.values()) {
    const svcKey =
      (tRec.data.service ? findServiceRecord(catalog, tRec.data.service)?.id : undefined) ??
      tRec.parentId ??
      "__global__";
    const list = tariffsByService.get(svcKey) ?? [];
    list.push({ id: tRec.id, file: tRec.file, raw: tRec.raw, data: tRec.data });
    tariffsByService.set(svcKey, list);
  }

  for (const list of tariffsByService.values()) {
    const currencies = new Set<string>();
    for (const t of list) {
      for (const ccy of Object.keys(t.data.quotes)) {
        currencies.add(ccy);
      }
    }
    for (const ccy of currencies) {
      const conflicts = detectPriceConflicts(list, ccy);
      for (const c of conflicts) {
        const offending = list.find((t) => t.id === c.tariffB) ?? list[0]!;
        diagnostics.push(
          makeDiagnostic({
            ruleId:
              c.conflictKind === "overlapping_effective"
                ? "PRICE_OVERLAPPING_EFFECTIVE_CONFLICT"
                : "PRICE_OBSERVATION_CONFLICT_WINDOW",
            severity: c.conflictKind === "overlapping_effective" ? "error" : "warning",
            file: offending.file,
            raw: offending.raw,
            pointer: encodeJsonPointer(["quotes", ccy]),
            message: c.reason,
          }),
        );
      }
    }
  }

  return diagnostics;
}
