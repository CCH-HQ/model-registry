import Decimal from "decimal.js";
import type { Calendar, Service, Tariff } from "../schemas/index.ts";
import { findServiceRecord } from "./loader.ts";
import {
  canonicalizeJson,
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
          // Treat a Saturday/Sunday makeup workday as a workday ONLY if `allowedDays` covers
          // all 5 standard weekdays [1,2,3,4,5] (generic "workdays" schedule) or explicitly includes `isoWeekday`.
          const coversAllStandardWorkdays = [1, 2, 3, 4, 5].every((d) => allowedDays.includes(d));
          if (coversAllStandardWorkdays || allowedDays.includes(isoWeekday)) {
            return { ok: true };
          }
          return { ok: false };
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

/**
 * Explicit billing unit denominator table covering EVERY registered code in `vocab/price-units/core/*`
 * plus standard aliases used in resources and pricing specs. Unknown units MUST NEVER silently fall back
 * to `1_000_000` (P0-01).
 */
export const UNIT_DENOMINATORS: Readonly<Record<string, string>> = {
  // All 20 registered vocab/price-units/core/* codes (lowercased)
  per_credit: "1",
  per_embedding: "1",
  per_gb_day: "1",
  per_gb_hour: "1",
  per_hour: "1",
  per_image: "1",
  per_k_calls: "1000",
  per_k_search_units: "1000",
  per_k_tokens: "1000",
  per_m_characters: "1000000",
  per_m_pixels: "1000000",
  per_m_tokens: "1000000",
  per_m_tokens_per_hour: "1000000",
  per_megapixel: "1000000",
  per_minute: "1",
  per_month: "1",
  per_request: "1",
  per_second: "1",
  per_session: "1",
  per_song: "1",
  // Common canonical aliases & resource billing units
  per_token: "1",
  "1_token": "1",
  token: "1",
  "1k_tokens": "1000",
  per_1k_tokens: "1000",
  "1k": "1000",
  thousand_tokens: "1000",
  per_thousand_tokens: "1000",
  "1m_tokens": "1000000",
  per_1m_tokens: "1000000",
  "1m": "1000000",
  million_tokens: "1000000",
  per_million_tokens: "1000000",
  per_1m_tokens_per_hour: "1000000",
  per_char: "1",
  per_character: "1",
  per_k_chars: "1000",
  per_1k_chars: "1000",
  per_k_characters: "1000",
  per_1k_characters: "1000",
  per_m_chars: "1000000",
  per_1m_chars: "1000000",
  per_1m_characters: "1000000",
  per_1m_pixels: "1000000",
  per_call: "1",
  "1_call": "1",
  call: "1",
  per_1k_calls: "1000",
  "1k_calls": "1000",
  "1_request": "1",
  request: "1",
  per_k_requests: "1000",
  per_1k_requests: "1000",
  "1k_requests": "1000",
  per_search: "1",
  per_search_unit: "1",
  per_1k_search_units: "1000",
  per_k_searches: "1000",
  per_1k_searches: "1000",
  per_page: "1",
  "1_page": "1",
  per_k_pages: "1000",
  per_1k_pages: "1000",
  "1k_pages": "1000",
  "1_image": "1",
  "1_second": "1",
  "1_minute": "1",
  "1_hour": "1",
  "1_month": "1",
  "1_song": "1",
  "1_credit": "1",
  "1_embedding": "1",
  "1_gb_day": "1",
  "1_gb_hour": "1",
  "1_session": "1",
  per_container_session: "1",
  per_container: "1",
};

function parsePositiveDecimal(raw: string): InstanceType<typeof Dec> | undefined {
  try {
    const d = new Dec(raw);
    if (!d.isFinite() || !d.gt(0)) {
      return undefined;
    }
    return d;
  } catch {
    return undefined;
  }
}

function parseNonNegativeDecimal(raw: string): InstanceType<typeof Dec> | undefined {
  try {
    const d = new Dec(raw);
    if (!d.isFinite() || d.lt(0)) {
      return undefined;
    }
    return d;
  } catch {
    return undefined;
  }
}

/**
 * Resolve a pricing unit string to its exact positive Decimal denominator.
 * Returns `undefined` when the unit is absent or unknown/unsupported (never falls back to `1_000_000`).
 */
export function getUnitDenominator(unit: string | undefined): InstanceType<typeof Dec> | undefined {
  if (!unit) {
    return undefined;
  }
  const u = unit.trim().toLowerCase();
  if (!u) {
    return undefined;
  }
  const mapped = UNIT_DENOMINATORS[u];
  if (mapped !== undefined) {
    return new Dec(mapped);
  }
  const numericMatch = /^(?:per_)?([1-9]\d*)_[a-z][a-z0-9_]*$/.exec(u);
  if (numericMatch) {
    return parsePositiveDecimal(numericMatch[1]!);
  }
  return undefined;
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

  // When coverage === "complete", require contiguous coverage starting from 0 (gte: 0 covers 0+;
  // gt: 0 covers positive integer counts 1+ as in vendor tables like Bailian 0 < x <= 32K,
  // with qty === 0 explicitly returning `undecided` in evaluateTariff) with NO gaps (T18)!
  if (coverage === "complete") {
    const first = intervals[0]!;
    const startsAtZero = first.band.lower === 0;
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
  /** ISO-8601 timestamp with offset for schedule rules and candidate effective-window selection. */
  timestamp?: string;
  /** Optional explicit evaluation date/timestamp for effective-window filtering (overrides `timestamp` for window checks). */
  asOf?: string;
  /** Optional request end timestamp for `timeBasis` boundary verification. */
  requestEnd?: string;
  /** Required when multiple deployment/processing scopes exist for an offer (e.g. `global` vs `eu`, T16). */
  processingScope?: string;
  /** Alias for `processingScope`. */
  processingRegion?: string;
  accessRegion?: string;
  market?: string;
  billingEntity?: string;
  accountTier?: string;
  serviceMode?: string;
  /** Optional 5-axis channel filter (requires `services` map to resolve candidate `tariff.service`). */
  channel?: ChannelFilter;
  serviceTier?: string;
  /** Explicitly activated rule IDs (e.g. promotions, tiers, surcharges) for combination testing (T18). */
  activeRules?: string[];
  /** Optional calendars map (defaults to `catalog.calendars` when evaluating via catalog). */
  calendars?: Map<string, Calendar>;
  /** Optional services map used when filtering candidate tariffs by `channel`. */
  services?: Map<string, Service>;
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
      return usage.input ?? usage.freshInput ?? usage.meters?.input ?? 0;
    case "freshInput":
      return (
        usage.freshInput ??
        usage.input ??
        usage.meters?.freshInput ??
        usage.meters?.fresh_input ??
        0
      );
    case "fresh_input":
      return usage.meters?.fresh_input ?? usage.freshInput ?? usage.input ?? 0;
    case "output":
      return usage.output ?? usage.meters?.output ?? 0;
    case "cacheRead":
      return usage.cacheRead ?? usage.meters?.cacheRead ?? usage.meters?.cache_read ?? 0;
    case "cache_read":
      return usage.meters?.cache_read ?? usage.cacheRead ?? usage.meters?.cacheRead ?? 0;
    case "cacheWrite":
      return usage.cacheWrite ?? usage.meters?.cacheWrite ?? usage.meters?.cache_write ?? 0;
    case "cache_write":
      return usage.meters?.cache_write ?? usage.cacheWrite ?? usage.meters?.cacheWrite ?? 0;
    case "reasoning":
      return usage.reasoning ?? usage.meters?.reasoning ?? 0;
    default:
      return usage.meters?.[chargeKey] ?? 0;
  }
}

function getTotalCacheReadUsage(usage: UsageInput): number {
  // Avoid double-counting when both `usage.cacheRead` and `usage.meters.cache_read` / `cacheRead` are supplied
  let total = usage.cacheRead ?? usage.meters?.cache_read ?? usage.meters?.cacheRead ?? 0;
  if (usage.meters) {
    for (const [k, v] of Object.entries(usage.meters)) {
      if (k.startsWith("cache_read_") && typeof v === "number") {
        total += v;
      }
    }
  }
  return total;
}

function getTotalCacheWriteUsage(usage: UsageInput): number {
  // Avoid double-counting `usage.cacheWrite` and `usage.meters.cache_write` / `cacheWrite`,
  // while summing distinct TTL meters (`cache_write_5m`, `cache_write_1h`, etc.).
  let total = usage.cacheWrite ?? usage.meters?.cache_write ?? usage.meters?.cacheWrite ?? 0;
  if (usage.meters) {
    for (const [k, v] of Object.entries(usage.meters)) {
      if (k.startsWith("cache_write_") && typeof v === "number") {
        total += v;
      }
    }
  }
  return total;
}

function computeVolumeBasisQuantity(rule: VolumeRule, usage: UsageInput): number {
  const b = rule.basis.trim().toLowerCase();
  let base = 0;
  let addedCacheRead = false;
  let addedCacheWrite = false;
  if (b.includes("input_plus_cache")) {
    base =
      (usage.freshInput ?? usage.input ?? usage.meters?.fresh_input ?? usage.meters?.input ?? 0) +
      getTotalCacheReadUsage(usage) +
      getTotalCacheWriteUsage(usage);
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
    base = usage.freshInput ?? usage.input ?? usage.meters?.fresh_input ?? usage.meters?.input ?? 0;
  } else if (b === "output" || b === "output_tokens" || b === "request.output_tokens") {
    base = usage.output ?? usage.meters?.output ?? 0;
  } else if (b === "total_tokens" || b === "request.total_tokens") {
    base =
      (usage.input ?? usage.freshInput ?? usage.meters?.input ?? 0) +
      (usage.output ?? usage.meters?.output ?? 0);
  } else {
    base = usage.meters?.[rule.basis] ?? usage.input ?? usage.freshInput ?? 0;
  }

  // Cache-inclusive threshold (Spec §6.5, e.g. Anthropic Haiku 5.5 100k threshold)
  if (rule.includesCacheRead && !addedCacheRead) {
    base += getTotalCacheReadUsage(usage);
  }
  if (rule.includesCacheWrite && !addedCacheWrite) {
    base += getTotalCacheWriteUsage(usage);
  }
  return base;
}

function isCacheMeterKey(key: string): boolean {
  const k = key.trim().toLowerCase();
  return (
    k === "cache_read" ||
    k === "cacheread" ||
    k === "cache_write" ||
    k === "cachewrite" ||
    k === "cache_storage" ||
    k === "cachestorage" ||
    k.startsWith("cache_read_") ||
    k.startsWith("cacheread_") ||
    k.startsWith("cache_write_") ||
    k.startsWith("cachewrite_")
  );
}

function hasPositiveCacheUsage(usage: UsageInput): boolean {
  if ((usage.cacheRead ?? 0) > 0 || (usage.cacheWrite ?? 0) > 0) {
    return true;
  }
  if (usage.meters) {
    for (const [k, v] of Object.entries(usage.meters)) {
      if (isCacheMeterKey(k) && typeof v === "number" && v > 0) {
        return true;
      }
    }
  }
  return false;
}

function isCacheDiscountRule(ruleId: string, rule: PricingRule): boolean {
  if (rule.kind !== "service_tier" && rule.kind !== "promotion") {
    return false;
  }
  const idLower = ruleId.toLowerCase();
  if (idLower === "context_cache" || idLower.includes("cache")) {
    return true;
  }
  if (rule.kind === "service_tier" && rule.tier.toLowerCase().includes("cache")) {
    return true;
  }
  if (
    "affects" in rule &&
    rule.affects.length > 0 &&
    rule.affects.every((ck) => isCacheMeterKey(ck))
  ) {
    return true;
  }
  return false;
}

function parseEffectiveBoundaryMs(raw: string): number | undefined {
  const p = parseFlexibleTimestamp(raw);
  if (!p) {
    return undefined;
  }
  return p.instantMs ?? Date.UTC(p.year, (p.month ?? 1) - 1, p.day ?? 1, 0, 0, 0, 0);
}

function getEvalTimestampRangeMs(raw: string): { startMs: number; endMs: number } | undefined {
  const p = parseFlexibleTimestamp(raw);
  if (!p) {
    return undefined;
  }
  if (p.precision === "datetime" && p.instantMs !== undefined) {
    return { startMs: p.instantMs, endMs: p.instantMs };
  }
  if (p.precision === "date" && p.month !== undefined && p.day !== undefined) {
    return {
      startMs: Date.UTC(p.year, p.month - 1, p.day, 0, 0, 0, 0),
      endMs: Date.UTC(p.year, p.month - 1, p.day, 23, 59, 59, 999),
    };
  }
  if (p.precision === "year_month" && p.month !== undefined) {
    const startMs = Date.UTC(p.year, p.month - 1, 1, 0, 0, 0, 0);
    const nextMonthStart = Date.UTC(p.year, p.month, 1, 0, 0, 0, 0);
    return { startMs, endMs: nextMonthStart - 1 };
  }
  const startMs = Date.UTC(p.year, 0, 1, 0, 0, 0, 0);
  const nextYearStart = Date.UTC(p.year + 1, 0, 1, 0, 0, 0, 0);
  return { startMs, endMs: nextYearStart - 1 };
}

function checkTariffEffectiveWindow(
  tariff: Tariff,
  currency: string,
  evalRange: { startMs: number; endMs: number },
): "applicable" | "outside" | "indeterminate" {
  const term = tariff.quotes[currency]?.term ?? tariff.term;
  if (!term || (term.effectiveFrom === undefined && term.effectiveUntil === undefined)) {
    return "applicable";
  }

  let fromMs = Number.NEGATIVE_INFINITY;
  if (term.effectiveFrom !== undefined) {
    const parsed = parseEffectiveBoundaryMs(term.effectiveFrom);
    if (parsed === undefined) {
      return "indeterminate";
    }
    fromMs = parsed;
  }

  let untilMs = Number.POSITIVE_INFINITY;
  if (term.effectiveUntil !== undefined) {
    const parsed = parseEffectiveBoundaryMs(term.effectiveUntil);
    if (parsed === undefined) {
      return "indeterminate";
    }
    untilMs = parsed;
  }

  // Half-open [fromMs, untilMs)
  if (evalRange.endMs < fromMs || evalRange.startMs >= untilMs) {
    return "outside";
  }
  if (evalRange.startMs >= fromMs && evalRange.endMs < untilMs) {
    return "applicable";
  }
  return "indeterminate";
}

function resolveDenominatorFromChain(
  chargeKey: string,
  explicitDenom: string | undefined,
  unitChain: ReadonlyArray<string | undefined>,
): { denominator?: InstanceType<typeof Dec>; error?: string } {
  if (explicitDenom !== undefined) {
    const d = parsePositiveDecimal(explicitDenom);
    if (!d) {
      return { error: `invalid_denominator:${chargeKey}:${explicitDenom}` };
    }
    return { denominator: d };
  }
  const unit = unitChain.find((u) => u !== undefined && u.trim().length > 0);
  if (!unit) {
    return { error: `missing_unit_for_charge:${chargeKey}` };
  }
  const d = getUnitDenominator(unit);
  if (!d) {
    return { error: `unsupported_unit:${unit}` };
  }
  return { denominator: d };
}

interface ExtractedBaseCharge {
  price?: InstanceType<typeof Dec>;
  denominator?: InstanceType<typeof Dec>;
  status?: string;
  error?: string;
  explicitInvalidDenominator?: boolean;
}

function extractBaseChargePrice(
  tariff: Tariff,
  quote: Quote,
  chargeKey: string,
  rateTableName?: string,
): ExtractedBaseCharge {
  const spec = quote.charges?.[chargeKey];
  const specObj = typeof spec === "object" && spec !== null ? spec : undefined;

  // Exact precedence: charge.denominator → charge.unit → quote.unit → tariff.unit (P0-01)
  const denomRes = resolveDenominatorFromChain(chargeKey, specObj?.denominator, [
    specObj?.unit,
    quote.unit,
    tariff.unit,
  ]);
  const explicitInvalidDenominator =
    specObj?.denominator !== undefined && denomRes.denominator === undefined;

  if (rateTableName) {
    const tbl =
      rateTableName === "peak"
        ? quote.peak
        : rateTableName === "offPeak"
          ? quote.offPeak
          : quote.rateTables?.[rateTableName];
    if (tbl && Object.hasOwn(tbl, chargeKey)) {
      const priceDec = parseNonNegativeDecimal(tbl[chargeKey]!);
      if (!priceDec) {
        return { error: `invalid_price:${chargeKey}`, explicitInvalidDenominator };
      }
      return {
        price: priceDec,
        denominator: denomRes.denominator,
        error: denomRes.error,
        explicitInvalidDenominator,
      };
    }
  }

  if (spec === undefined) {
    return { denominator: denomRes.denominator, error: denomRes.error };
  }
  if (typeof spec === "string") {
    const priceDec = parseNonNegativeDecimal(spec);
    if (!priceDec) {
      return { error: `invalid_price:${chargeKey}` };
    }
    return {
      price: priceDec,
      denominator: denomRes.denominator,
      error: denomRes.error,
    };
  }

  if (spec.status === "free" || spec.status === "included") {
    return {
      price: new Dec(0),
      denominator: denomRes.denominator ?? new Dec(1),
      status: spec.status,
      error: explicitInvalidDenominator ? denomRes.error : undefined,
      explicitInvalidDenominator,
    };
  }
  if (spec.price !== undefined) {
    const priceDec = parseNonNegativeDecimal(spec.price);
    if (!priceDec) {
      return {
        error: `invalid_price:${chargeKey}`,
        status: spec.status,
        explicitInvalidDenominator,
      };
    }
    return {
      price: priceDec,
      denominator: denomRes.denominator,
      status: spec.status,
      error: denomRes.error,
      explicitInvalidDenominator,
    };
  }
  return {
    denominator: denomRes.denominator,
    status: spec.status,
    error: explicitInvalidDenominator ? denomRes.error : undefined,
    explicitInvalidDenominator,
  };
}

function resolveBandDenominator(
  tariff: Tariff,
  quote: Quote,
  rule: VolumeRule,
  band: NormalizedBand,
  chargeKey: string,
): { denominator?: InstanceType<typeof Dec>; error?: string } {
  // Band/rule unit override -> charge.denominator -> charge.unit -> quote.unit -> tariff.unit
  if (band.unit) {
    const d = getUnitDenominator(band.unit);
    return d ? { denominator: d } : { error: `unsupported_unit:${band.unit}` };
  }
  if (rule.unit) {
    const d = getUnitDenominator(rule.unit);
    return d ? { denominator: d } : { error: `unsupported_unit:${rule.unit}` };
  }
  const spec = quote.charges?.[chargeKey];
  const specObj = typeof spec === "object" && spec !== null ? spec : undefined;
  return resolveDenominatorFromChain(chargeKey, specObj?.denominator, [
    specObj?.unit,
    quote.unit,
    tariff.unit,
  ]);
}

interface GraduatedSlice {
  count: number;
  rate: InstanceType<typeof Dec>;
  denominator: InstanceType<typeof Dec>;
}

function applyModifierPipeline(
  basePrice: InstanceType<typeof Dec> | undefined,
  baseDenom: InstanceType<typeof Dec> | undefined,
  orderedIds: ReadonlyArray<string>,
  stackBasis: "previous_result" | "base_price",
  chargeKey: string,
  tariff: Tariff,
  quote: Quote,
  rules: Record<string, PricingRule>,
): {
  price?: InstanceType<typeof Dec>;
  denominator?: InstanceType<typeof Dec>;
  appliedIds: string[];
  error?: string;
} {
  const originalPrice = basePrice;
  let currentPrice = basePrice;
  let currentDenom = baseDenom;
  const appliedIds: string[] = [];

  for (const rId of orderedIds) {
    const rule = rules[rId]!;
    if (rule.kind === "volume" || rule.kind === "schedule") {
      continue;
    }
    if (rule.effect === "unknown") {
      return { appliedIds, error: `rule_unknown:${rId}` };
    }
    if (rule.effect === "free" || rule.effect === "included") {
      currentPrice = new Dec(0);
      currentDenom = currentDenom ?? new Dec(1);
    } else if (rule.effect === "select_table" && rule.rateTable) {
      const tbl = quote.rateTables?.[rule.rateTable];
      if (tbl && Object.hasOwn(tbl, chargeKey)) {
        const nextPrice = parseNonNegativeDecimal(tbl[chargeKey]!);
        if (!nextPrice) {
          return { appliedIds, error: `invalid_price:${chargeKey}` };
        }
        currentPrice = nextPrice;
      }
    } else if (rule.effect === "absolute_replace" && rule.charges?.[chargeKey] !== undefined) {
      const nextPrice = parseNonNegativeDecimal(rule.charges[chargeKey]!);
      if (!nextPrice) {
        return { appliedIds, error: `invalid_price:${chargeKey}` };
      }
      currentPrice = nextPrice;
      if (rule.unit) {
        const ruleDenom = getUnitDenominator(rule.unit);
        if (!ruleDenom) {
          return { appliedIds, error: `unsupported_unit:${rule.unit}` };
        }
        currentDenom = ruleDenom;
      } else if (!currentDenom) {
        const fallback = resolveDenominatorFromChain(chargeKey, undefined, [
          quote.unit,
          tariff.unit,
        ]);
        if (fallback.error) {
          return { appliedIds, error: fallback.error };
        }
        currentDenom = fallback.denominator;
      }
    } else if (rule.effect === "multiplier" && rule.multiplier !== undefined) {
      const mult = parseNonNegativeDecimal(rule.multiplier);
      if (!mult) {
        return { appliedIds, error: `invalid_multiplier:${rId}` };
      }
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
    } else if (rule.effect === "surcharge" && rule.charges?.[chargeKey] !== undefined) {
      const addend = parseNonNegativeDecimal(rule.charges[chargeKey]!);
      if (!addend) {
        return { appliedIds, error: `invalid_surcharge:${rId}` };
      }
      if (rule.unit) {
        const ruleDenom = getUnitDenominator(rule.unit);
        if (!ruleDenom) {
          return { appliedIds, error: `unsupported_unit:${rule.unit}` };
        }
        if (currentDenom && !currentDenom.eq(ruleDenom)) {
          currentPrice = (currentPrice ?? new Dec(0)).plus(
            addend.times(currentDenom).div(ruleDenom),
          );
        } else {
          currentDenom = currentDenom ?? ruleDenom;
          currentPrice = (currentPrice ?? new Dec(0)).plus(addend);
        }
      } else {
        currentPrice = (currentPrice ?? new Dec(0)).plus(addend);
      }
    }
    appliedIds.push(rId);
  }

  return { price: currentPrice, denominator: currentDenom, appliedIds };
}

function filterByOptionalScope(
  candidates: Tariff[],
  requestedValue: string | undefined,
  getter: (t: Tariff) => string | undefined,
  caseInsensitive = false,
): Tariff[] | null {
  if (requestedValue === undefined) {
    return candidates;
  }
  const needle = caseInsensitive ? requestedValue.toLowerCase() : requestedValue;
  const exact = candidates.filter((t) => {
    const val = getter(t);
    if (val === undefined) {
      return false;
    }
    return (caseInsensitive ? val.toLowerCase() : val) === needle;
  });
  if (exact.length > 0) {
    return exact;
  }
  const unscoped = candidates.filter((t) => getter(t) === undefined);
  if (unscoped.length > 0) {
    return unscoped;
  }
  return null;
}

/**
 * Evaluate a single `Tariff` (or select from candidate `Tariff[]` across commercial scopes & effective windows)
 * using exact `Decimal.js` arithmetic with ZERO FX conversion (Spec §6.1–§6.5, T15–T18).
 */
export function evaluateTariff(
  tariffOrList: Tariff | readonly Tariff[],
  request: PriceEvaluationRequest,
): PriceEvaluationResult {
  const isCandidateList = Array.isArray(tariffOrList);
  const candidates = isCandidateList ? [...tariffOrList] : [tariffOrList];
  if (candidates.length === 0) {
    return { status: "unknown", currency: request.currency, reason: "no_matching_tariff" };
  }

  if (
    request.processingScope !== undefined &&
    request.processingRegion !== undefined &&
    request.processingScope !== request.processingRegion
  ) {
    return {
      status: "error",
      currency: request.currency,
      reason: `conflicting_processing_scope:${request.processingScope}!=${request.processingRegion}`,
    };
  }
  const requestedProcessingScope = request.processingScope ?? request.processingRegion;

  // Step 0a: Strict native-currency isolation FIRST: ZERO FX conversion (T15)!
  let filtered = candidates.filter((t) => Object.hasOwn(t.quotes, request.currency));
  if (filtered.length === 0) {
    return {
      status: "unknown",
      currency: request.currency,
      reason: `currency_not_quoted:${request.currency}`,
    };
  }

  // Step 0b: Strict commercial scope filtering — NEVER fall back to unfiltered candidates when empty (P1-08)!
  const marketFiltered = filterByOptionalScope(filtered, request.market, (t) => t.market, true);
  if (marketFiltered === null) {
    return {
      status: "unknown",
      currency: request.currency,
      reason: `market_mismatch:${request.market}`,
    };
  }
  filtered = marketFiltered;

  const regionFiltered = filterByOptionalScope(
    filtered,
    request.accessRegion,
    (t) => t.accessRegion,
  );
  if (regionFiltered === null) {
    return {
      status: "unknown",
      currency: request.currency,
      reason: `access_region_mismatch:${request.accessRegion}`,
    };
  }
  filtered = regionFiltered;

  const billingFiltered = filterByOptionalScope(
    filtered,
    request.billingEntity,
    (t) => t.billingEntity,
  );
  if (billingFiltered === null) {
    return {
      status: "unknown",
      currency: request.currency,
      reason: `billing_entity_mismatch:${request.billingEntity}`,
    };
  }
  filtered = billingFiltered;

  const accountTierFiltered = filterByOptionalScope(
    filtered,
    request.accountTier,
    (t) => t.accountTier,
  );
  if (accountTierFiltered === null) {
    return {
      status: "unknown",
      currency: request.currency,
      reason: `account_tier_mismatch:${request.accountTier}`,
    };
  }
  filtered = accountTierFiltered;

  const serviceModeFiltered = filterByOptionalScope(
    filtered,
    request.serviceMode,
    (t) => t.serviceMode,
  );
  if (serviceModeFiltered === null) {
    return {
      status: "unknown",
      currency: request.currency,
      reason: `service_mode_mismatch:${request.serviceMode}`,
    };
  }
  filtered = serviceModeFiltered;

  if (request.channel !== undefined) {
    const channelMatched: Tariff[] = [];
    let indeterminateChannelCount = 0;
    for (const t of filtered) {
      const svc = t.service ? request.services?.get(t.service) : undefined;
      if (!svc) {
        indeterminateChannelCount++;
        continue;
      }
      if (matchesChannel(svc.channel, request.channel)) {
        channelMatched.push(t);
      }
    }
    if (channelMatched.length > 0) {
      filtered = channelMatched;
    } else if (indeterminateChannelCount > 0) {
      return {
        status: "undecided",
        currency: request.currency,
        reason: "missing_service_for_channel_filter",
      };
    } else {
      return {
        status: "unknown",
        currency: request.currency,
        reason: "channel_mismatch",
      };
    }
  }

  // ProcessingScope isolation (T16): if multiple scopes exist or tariff requires one and request omits it -> undecided!
  const distinctScopes = new Set(
    filtered.map((t) => t.processingScope).filter((s): s is string => Boolean(s)),
  );
  if (distinctScopes.size > 0) {
    if (!requestedProcessingScope) {
      return {
        status: "undecided",
        currency: request.currency,
        reason: `missing_processing_scope: available scopes [${[...distinctScopes].join(", ")}]`,
      };
    }
    filtered = filtered.filter((t) => t.processingScope === requestedProcessingScope);
    if (filtered.length === 0) {
      return {
        status: "unknown",
        currency: request.currency,
        reason: `processing_scope_not_found:${requestedProcessingScope}`,
      };
    }
  }

  // Step 0c: Effective term window `[effectiveFrom, effectiveUntil)` filtering (P1-08)
  // Applied whenever selecting among a candidate array OR when an explicit `asOf` date/timestamp is provided.
  if (isCandidateList || request.asOf !== undefined) {
    const hasWindowedCandidate = filtered.some((t) => {
      const term = t.quotes[request.currency]?.term ?? t.term;
      return term?.effectiveFrom !== undefined || term?.effectiveUntil !== undefined;
    });
    if (hasWindowedCandidate) {
      const evalTs = request.asOf ?? request.timestamp;
      if (!evalTs) {
        return {
          status: "undecided",
          currency: request.currency,
          reason: "missing_timestamp_for_effective_window",
        };
      }
      const evalRange = getEvalTimestampRangeMs(evalTs);
      if (!evalRange) {
        return {
          status: "undecided",
          currency: request.currency,
          reason: `invalid_timestamp:${evalTs}`,
        };
      }
      const applicable: Tariff[] = [];
      const indeterminate: Tariff[] = [];
      for (const t of filtered) {
        const res = checkTariffEffectiveWindow(t, request.currency, evalRange);
        if (res === "applicable") {
          applicable.push(t);
        } else if (res === "indeterminate") {
          indeterminate.push(t);
        }
      }
      if (indeterminate.length > 0) {
        return {
          status: "undecided",
          currency: request.currency,
          reason: `indeterminate_effective_window:${evalTs}`,
        };
      }
      if (applicable.length === 0) {
        return {
          status: "unknown",
          currency: request.currency,
          reason: `outside_effective_window:${evalTs}`,
        };
      }
      filtered = applicable;
    }
  }

  // Narrow by serviceTier support if multiple candidates remain and serviceTier differentiates them
  if (filtered.length > 1 && request.serviceTier) {
    const tierMatched = filtered.filter((t) =>
      (Object.values(t.quotes[request.currency]?.rules ?? {}) as PricingRule[]).some(
        (r) => r.kind === "service_tier" && r.tier === request.serviceTier,
      ),
    );
    if (tierMatched.length > 0 && tierMatched.length < filtered.length) {
      filtered = tierMatched;
    }
  }

  if (filtered.length === 0) {
    return { status: "unknown", currency: request.currency, reason: "no_matching_tariff" };
  }
  if (filtered.length > 1) {
    const missingScopeChecks: Array<{
      name: string;
      requested: string | undefined;
      values: Set<string>;
    }> = [
      {
        name: "market",
        requested: request.market,
        values: new Set(filtered.map((t) => t.market).filter((v): v is string => Boolean(v))),
      },
      {
        name: "access_region",
        requested: request.accessRegion,
        values: new Set(filtered.map((t) => t.accessRegion).filter((v): v is string => Boolean(v))),
      },
      {
        name: "billing_entity",
        requested: request.billingEntity,
        values: new Set(
          filtered.map((t) => t.billingEntity).filter((v): v is string => Boolean(v)),
        ),
      },
      {
        name: "account_tier",
        requested: request.accountTier,
        values: new Set(filtered.map((t) => t.accountTier).filter((v): v is string => Boolean(v))),
      },
      {
        name: "service_mode",
        requested: request.serviceMode,
        values: new Set(filtered.map((t) => t.serviceMode).filter((v): v is string => Boolean(v))),
      },
    ];
    for (const check of missingScopeChecks) {
      if (check.requested === undefined && check.values.size > 1) {
        return {
          status: "undecided",
          currency: request.currency,
          reason: `missing_${check.name}: available values [${[...check.values].join(", ")}]`,
        };
      }
    }
    return {
      status: "undecided",
      currency: request.currency,
      reason: "ambiguous_multiple_tariffs",
    };
  }

  const tariff = filtered[0]!;
  const quote = tariff.quotes[request.currency]!;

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
  const requestUsesCache = hasPositiveCacheUsage(request.usage);

  // Step 1: Identify active rules
  const activeRuleIds = new Set<string>();
  const explicitlyRequested = new Set(request.activeRules ?? []);
  for (const rId of explicitlyRequested) {
    if (Object.hasOwn(rules, rId)) {
      activeRuleIds.add(rId);
    }
  }
  // Automatically activate volume, schedule, matching service_tier / region_adjustment,
  // and cache-discount rules when request usage carries positive cache meters (P1-11).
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
      (requestedProcessingScope === rule.region || request.accessRegion === rule.region)
    ) {
      activeRuleIds.add(rId);
    } else if (requestUsesCache && isCacheDiscountRule(rId, rule)) {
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

  // Step 4: Determine base charge rates & evaluate volume rules (`whole_request` vs `graduated`)
  const graduatedSlices = new Map<string, GraduatedSlice[]>();
  const chargeUnitPrices = new Map<
    string,
    { price: InstanceType<typeof Dec>; denominator: InstanceType<typeof Dec> }
  >();
  const chargeErrors = new Map<string, string>();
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
    const base = extractBaseChargePrice(tariff, quote, ck, selectedRateTable);
    if (base.explicitInvalidDenominator && base.error) {
      return { status: "undecided", currency: request.currency, reason: base.error };
    }
    if (base.price !== undefined) {
      if (base.denominator !== undefined) {
        chargeUnitPrices.set(ck, { price: base.price, denominator: base.denominator });
      } else if (base.error) {
        chargeErrors.set(ck, base.error);
      }
    } else if (base.error && !base.status) {
      chargeErrors.set(ck, base.error);
    }
  }

  // Evaluate volume rules
  for (const rId of activeRuleIds) {
    const rule = rules[rId]!;
    if (rule.kind !== "volume") {
      continue;
    }
    const basisQty = computeVolumeBasisQuantity(rule, request.usage);
    if (!Number.isFinite(basisQty) || basisQty < 0) {
      return {
        status: "undecided",
        currency: request.currency,
        reason: `invalid_basis:${basisQty}`,
      };
    }
    const normBands = (Object.entries(rule.bands) as Array<[string, VolumeBand]>)
      .map(([k, b]) => normalizeBand(k, b))
      .sort((a, b) => {
        const aMin = a.lowerInclusive ? a.lower : a.lower + 1;
        const bMin = b.lowerInclusive ? b.lower : b.lower + 1;
        if (aMin !== bMin) {
          return aMin - bMin;
        }
        const aMax = Number.isFinite(a.upper)
          ? a.upperInclusive
            ? a.upper
            : a.upper - 1
          : Number.POSITIVE_INFINITY;
        const bMax = Number.isFinite(b.upper)
          ? b.upperInclusive
            ? b.upper
            : b.upper - 1
          : Number.POSITIVE_INFINITY;
        return aMax - bMax;
      });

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
      for (const ck of rule.affects) {
        const rateStr = matched.rates[ck];
        if (rateStr !== undefined) {
          const priceDec = parseNonNegativeDecimal(rateStr);
          if (!priceDec) {
            return {
              status: "undecided",
              currency: request.currency,
              reason: `invalid_band_rate:${ck}:${matched.key}`,
            };
          }
          const bandDenomRes = resolveBandDenominator(tariff, quote, rule, matched, ck);
          if (bandDenomRes.error || !bandDenomRes.denominator) {
            return {
              status: "undecided",
              currency: request.currency,
              reason: bandDenomRes.error ?? `missing_unit_for_charge:${ck}`,
            };
          }
          chargeUnitPrices.set(ck, { price: priceDec, denominator: bandDenomRes.denominator });
          chargeErrors.delete(ck);
        }
      }
      appliedRules.push(rId);
    } else {
      // Graduated (marginal) tier slicing across bands with strict completeness verification (P1-09)!
      if (normBands.length === 0 || !normBands.some((b) => matchesBand(basisQty, b))) {
        return {
          status: "undecided",
          currency: request.currency,
          reason: `outside_coverage:basis=${basisQty}`,
        };
      }
      for (const ck of rule.affects) {
        const qty = getUsageQuantityForCharge(request.usage, ck);
        if (!Number.isFinite(qty) || qty < 0) {
          return {
            status: "undecided",
            currency: request.currency,
            reason: `invalid_usage:${ck}:${qty}`,
          };
        }
        if (qty <= 0) {
          graduatedSlices.set(ck, []);
          continue;
        }
        let nextUnit = 1;
        const slices: GraduatedSlice[] = [];
        for (const band of normBands) {
          const minInt = band.lowerInclusive ? band.lower : band.lower + 1;
          const maxInt = Number.isFinite(band.upper)
            ? band.upperInclusive
              ? band.upper
              : band.upper - 1
            : Number.POSITIVE_INFINITY;
          if (maxInt < minInt || maxInt < 1) {
            continue;
          }
          if (minInt > qty) {
            break;
          }
          const sliceStart = Math.max(minInt, 1);
          const sliceEnd = Math.min(qty, maxInt);
          if (sliceStart > nextUnit) {
            return {
              status: "undecided",
              currency: request.currency,
              reason: `graduated_band_gap:${ck}:${nextUnit}..${sliceStart - 1}`,
            };
          }
          if (sliceStart < nextUnit) {
            return {
              status: "undecided",
              currency: request.currency,
              reason: `graduated_band_overlap:${ck}:${sliceStart}..${Math.min(sliceEnd, nextUnit - 1)}`,
            };
          }
          const sliceCount = sliceEnd - sliceStart + 1;
          if (sliceCount > 0) {
            const rateStr = band.rates[ck];
            if (rateStr === undefined) {
              return {
                status: "undecided",
                currency: request.currency,
                reason: `missing_graduated_rate:${ck}:${band.key}`,
              };
            }
            const rateDec = parseNonNegativeDecimal(rateStr);
            if (!rateDec) {
              return {
                status: "undecided",
                currency: request.currency,
                reason: `invalid_graduated_rate:${ck}:${band.key}`,
              };
            }
            const bandDenomRes = resolveBandDenominator(tariff, quote, rule, band, ck);
            if (bandDenomRes.error || !bandDenomRes.denominator) {
              return {
                status: "undecided",
                currency: request.currency,
                reason: bandDenomRes.error ?? `missing_unit_for_charge:${ck}`,
              };
            }
            slices.push({
              count: sliceCount,
              rate: rateDec,
              denominator: bandDenomRes.denominator,
            });
            matchedBandName = band.key;
            nextUnit = sliceEnd + 1;
          }
        }
        if (nextUnit <= qty) {
          return {
            status: "undecided",
            currency: request.currency,
            reason: `graduated_band_gap:${ck}:${nextUnit}..${qty}`,
          };
        }
        graduatedSlices.set(ck, slices);
        chargeErrors.delete(ck);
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

  // Apply single or stacked modifiers to BOTH graduated marginal slices AND flat/whole-request unit prices (P1-09)
  for (const [ck, rIds] of modifierRulesByCharge.entries()) {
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

    const slices = graduatedSlices.get(ck);
    if (slices !== undefined) {
      const modifiedSlices: GraduatedSlice[] = [];
      for (const slice of slices) {
        const mod = applyModifierPipeline(
          slice.rate,
          slice.denominator,
          orderedIds,
          stackBasis,
          ck,
          tariff,
          quote,
          rules,
        );
        if (mod.error) {
          return { status: "undecided", currency: request.currency, reason: mod.error };
        }
        if (mod.price === undefined || mod.denominator === undefined) {
          return {
            status: "undecided",
            currency: request.currency,
            reason: `missing_rate_for_charge:${ck}`,
          };
        }
        modifiedSlices.push({
          count: slice.count,
          rate: mod.price,
          denominator: mod.denominator,
        });
        appliedRules.push(...mod.appliedIds);
      }
      graduatedSlices.set(ck, modifiedSlices);
      continue;
    }

    const baseEntry = chargeUnitPrices.get(ck);
    const mod = applyModifierPipeline(
      baseEntry?.price,
      baseEntry?.denominator,
      orderedIds,
      stackBasis,
      ck,
      tariff,
      quote,
      rules,
    );
    if (mod.error) {
      return { status: "undecided", currency: request.currency, reason: mod.error };
    }
    appliedRules.push(...mod.appliedIds);
    if (mod.price !== undefined) {
      if (mod.denominator !== undefined) {
        chargeUnitPrices.set(ck, { price: mod.price, denominator: mod.denominator });
        chargeErrors.delete(ck);
      } else {
        const fallback = resolveDenominatorFromChain(ck, undefined, [quote.unit, tariff.unit]);
        if (fallback.denominator) {
          chargeUnitPrices.set(ck, { price: mod.price, denominator: fallback.denominator });
          chargeErrors.delete(ck);
        } else if (fallback.error) {
          chargeErrors.set(ck, fallback.error);
        }
      }
    }
  }

  // Step 6: Compute final per-charge and total costs in exact Decimal with strict finite guards (P1-10)!
  // Avoid double-charging alias keys (`input`/`freshInput`, `cacheRead`/`cache_read`, `cacheWrite`/`cache_write`)
  // when only one spelling is priced on the tariff.
  const hasExplicitFreshInputPrice =
    chargeUnitPrices.has("freshInput") || graduatedSlices.has("freshInput");
  const hasExplicitInputPrice = chargeUnitPrices.has("input") || graduatedSlices.has("input");
  const hasExplicitCacheReadPrice =
    chargeUnitPrices.has("cacheRead") || graduatedSlices.has("cacheRead");
  const hasExplicitCacheReadSnakePrice =
    chargeUnitPrices.has("cache_read") || graduatedSlices.has("cache_read");
  const hasExplicitCacheWritePrice =
    chargeUnitPrices.has("cacheWrite") || graduatedSlices.has("cacheWrite");
  const hasExplicitCacheWriteSnakePrice =
    chargeUnitPrices.has("cache_write") || graduatedSlices.has("cache_write");

  const effectiveChargeKeys = new Set<string>([
    ...candidateChargeKeys,
    ...chargeUnitPrices.keys(),
    ...graduatedSlices.keys(),
  ]);
  if (hasExplicitInputPrice && !hasExplicitFreshInputPrice) {
    effectiveChargeKeys.delete("freshInput");
  } else if (hasExplicitFreshInputPrice && !hasExplicitInputPrice) {
    effectiveChargeKeys.delete("input");
  }
  if (hasExplicitCacheReadPrice && !hasExplicitCacheReadSnakePrice) {
    effectiveChargeKeys.delete("cache_read");
  } else if (hasExplicitCacheReadSnakePrice && !hasExplicitCacheReadPrice) {
    effectiveChargeKeys.delete("cacheRead");
  }
  if (hasExplicitCacheWritePrice && !hasExplicitCacheWriteSnakePrice) {
    effectiveChargeKeys.delete("cache_write");
  } else if (hasExplicitCacheWriteSnakePrice && !hasExplicitCacheWritePrice) {
    effectiveChargeKeys.delete("cacheWrite");
  }

  let totalDec = new Dec(0);
  const breakdown: Record<string, string> = {};

  for (const ck of effectiveChargeKeys) {
    const qty = getUsageQuantityForCharge(request.usage, ck);
    if (!Number.isFinite(qty) || qty < 0) {
      return {
        status: "undecided",
        currency: request.currency,
        reason: `invalid_usage:${ck}:${qty}`,
      };
    }

    const slices = graduatedSlices.get(ck);
    if (slices !== undefined) {
      let c = new Dec(0);
      for (const slice of slices) {
        if (!slice.denominator.isFinite() || !slice.denominator.gt(0)) {
          return {
            status: "undecided",
            currency: request.currency,
            reason: `invalid_denominator:${ck}:${slice.denominator.toString()}`,
          };
        }
        const sliceCost = new Dec(slice.count).times(slice.rate).div(slice.denominator);
        if (!sliceCost.isFinite()) {
          return {
            status: "undecided",
            currency: request.currency,
            reason: `non_finite_charge_cost:${ck}`,
          };
        }
        c = c.plus(sliceCost);
      }
      if (!c.isFinite()) {
        return {
          status: "undecided",
          currency: request.currency,
          reason: `non_finite_charge_cost:${ck}`,
        };
      }
      if (!c.isZero() || qty > 0) {
        breakdown[ck] = c.toFixed();
        totalDec = totalDec.plus(c);
      }
      continue;
    }

    if (qty <= 0) {
      continue;
    }
    const err = chargeErrors.get(ck);
    if (err) {
      return {
        status: "undecided",
        currency: request.currency,
        reason: err,
      };
    }
    const unitInfo = chargeUnitPrices.get(ck);
    if (!unitInfo) {
      return {
        status: "undecided",
        currency: request.currency,
        reason: `missing_rate_for_charge:${ck}`,
      };
    }
    if (!unitInfo.denominator.isFinite() || !unitInfo.denominator.gt(0)) {
      return {
        status: "undecided",
        currency: request.currency,
        reason: `invalid_denominator:${ck}:${unitInfo.denominator.toString()}`,
      };
    }
    const cost = new Dec(qty).times(unitInfo.price).div(unitInfo.denominator);
    if (!cost.isFinite()) {
      return {
        status: "undecided",
        currency: request.currency,
        reason: `non_finite_charge_cost:${ck}`,
      };
    }
    breakdown[ck] = cost.toFixed();
    totalDec = totalDec.plus(cost);
  }

  if (!totalDec.isFinite()) {
    return {
      status: "undecided",
      currency: request.currency,
      reason: "non_finite_total",
    };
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

function canonicalQuoteFingerprint(tariff: Tariff, quote: Quote): string {
  const effectiveUnit = quote.unit ?? tariff.unit;
  const effectiveUnitDenom = getUnitDenominator(effectiveUnit)?.toFixed();

  const normalizedCharges: Record<string, unknown> = {};
  if (quote.charges) {
    for (const [ck, spec] of Object.entries(quote.charges)) {
      if (typeof spec === "string") {
        normalizedCharges[ck] = {
          price: spec,
          unit: effectiveUnit,
          denominator: effectiveUnitDenom,
        };
      } else {
        const { source: _s, note: _n, ...commercial } = spec;
        const resolvedUnit = spec.unit ?? effectiveUnit;
        const resolvedDenom = spec.denominator ?? getUnitDenominator(resolvedUnit)?.toFixed();
        normalizedCharges[ck] = {
          ...commercial,
          unit: resolvedUnit,
          denominator: resolvedDenom,
        };
      }
    }
  }

  const normalizedRules: Record<string, unknown> = {};
  if (quote.rules) {
    for (const [rk, rule] of Object.entries(quote.rules)) {
      const { source: _s, note: _n, ...rest } = rule as Record<string, unknown>;
      const ruleUnit = typeof rest.unit === "string" ? rest.unit : effectiveUnit;
      const ruleUnitDenom = getUnitDenominator(ruleUnit)?.toFixed();
      if (rule.kind === "volume") {
        const normalizedBands: Record<string, unknown> = {};
        for (const [bk, band] of Object.entries(rule.bands)) {
          const { note: _bn, ...bandRest } = band as Record<string, unknown>;
          const bandUnit = typeof bandRest.unit === "string" ? bandRest.unit : ruleUnit;
          normalizedBands[bk] = {
            ...bandRest,
            unit: bandUnit,
            denominator: getUnitDenominator(bandUnit)?.toFixed(),
          };
        }
        normalizedRules[rk] = {
          ...rest,
          unit: ruleUnit,
          denominator: ruleUnitDenom,
          bands: normalizedBands,
        };
      } else {
        normalizedRules[rk] = {
          ...rest,
          ...(rest.unit !== undefined ? { unit: ruleUnit, denominator: ruleUnitDenom } : {}),
        };
      }
    }
  }

  const combinedCombinations = [...(tariff.combinations ?? []), ...(quote.combinations ?? [])].map(
    (c) => {
      const { source: _s, note: _n, ...rest } = c as Record<string, unknown>;
      return rest;
    },
  );

  return canonicalizeJson({
    unit: effectiveUnit,
    unitDenominator: effectiveUnitDenom,
    coverage: quote.coverage ?? tariff.coverage,
    pricingStatus: quote.pricingStatus ?? "public",
    charges: normalizedCharges,
    peak: quote.peak,
    offPeak: quote.offPeak,
    rateTables: quote.rateTables,
    rules: normalizedRules,
    combinations: combinedCombinations,
  });
}

function quotesHaveDifferentPrices(
  tariffA: Tariff,
  quoteA: Quote,
  tariffB: Tariff,
  quoteB: Quote,
): boolean {
  return canonicalQuoteFingerprint(tariffA, quoteA) !== canonicalQuoteFingerprint(tariffB, quoteB);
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
      if (!quotesHaveDifferentPrices(a.data, qa, b.data, qb)) {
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

const CALENDAR_EXPIRING_SOON_DAYS = 30;
const MS_PER_DAY = 86_400_000;

function parseIsoDateUtcMs(dateStr: string): number | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!m) {
    return undefined;
  }
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0, 0);
}

function formatUtcIsoDate(utcMs: number): string {
  const d = new Date(utcMs);
  const y = String(d.getUTCFullYear()).padStart(4, "0");
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function diffIsoDays(fromDate: string, toDate: string): number | undefined {
  const a = parseIsoDateUtcMs(fromDate);
  const b = parseIsoDateUtcMs(toDate);
  if (a === undefined || b === undefined) {
    return undefined;
  }
  return Math.round((b - a) / MS_PER_DAY);
}

function addIsoDays(dateStr: string, days: number): string | undefined {
  const base = parseIsoDateUtcMs(dateStr);
  if (base === undefined) {
    return undefined;
  }
  return formatUtcIsoDate(base + days * MS_PER_DAY);
}

function resolveAsOfLocalDate(asOfRaw: string, timeZone: string): string | undefined {
  const parsed = parseFlexibleTimestamp(asOfRaw);
  if (!parsed) {
    return undefined;
  }
  if (parsed.precision === "datetime" && parsed.instantMs !== undefined) {
    return getZonedDateTimeParts(parsed.instantMs, timeZone).localDate;
  }
  const y = String(parsed.year).padStart(4, "0");
  const m = String(parsed.month ?? 1).padStart(2, "0");
  const d = String(parsed.day ?? 1).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getEffectiveTermBoundsMs(
  tariff: Tariff,
  currency: string,
): { fromMs: number; untilMs: number; effectiveFromRaw?: string; effectiveUntilRaw?: string } {
  const term = tariff.quotes[currency]?.term ?? tariff.term;
  const fromMs =
    term?.effectiveFrom !== undefined
      ? (parseEffectiveBoundaryMs(term.effectiveFrom) ?? Number.NEGATIVE_INFINITY)
      : Number.NEGATIVE_INFINITY;
  const untilMs =
    term?.effectiveUntil !== undefined
      ? (parseEffectiveBoundaryMs(term.effectiveUntil) ?? Number.POSITIVE_INFINITY)
      : Number.POSITIVE_INFINITY;
  return {
    fromMs,
    untilMs,
    effectiveFromRaw: term?.effectiveFrom,
    effectiveUntilRaw: term?.effectiveUntil,
  };
}

export function targetsMatchForReconciliation(binding?: string, tariff?: string): boolean {
  if (!binding || !tariff) return false;
  if (binding === tariff) return true;
  if (binding.includes("#snapshots/") && tariff.includes("#snapshots/")) return false;
  return binding.split("#")[0] === tariff.split("#")[0];
}

function hasActiveOfferBinding(
  catalog: RegistryCatalog,
  tariff: Tariff,
  asOf: { startMs: number; endMs: number },
): boolean {
  const svcId = tariff.service
    ? (findServiceRecord(catalog, tariff.service)?.id ?? tariff.service)
    : undefined;
  const callIdSet = new Set(tariff.callIds ?? []);
  for (const bRec of catalog.bindings.values()) {
    const b = bRec.data;
    if (b.status !== "active") {
      continue;
    }
    if (tariff.target && b.target && !targetsMatchForReconciliation(b.target, tariff.target)) {
      continue;
    }
    const from = b.effective?.from && parseEffectiveBoundaryMs(b.effective.from);
    const until = b.effective?.until && parseEffectiveBoundaryMs(b.effective.until);
    if (
      (typeof from === "number" && from > asOf.endMs) ||
      (typeof until === "number" && until <= asOf.startMs)
    )
      continue;
    const bSvcId = b.service
      ? (findServiceRecord(catalog, b.service)?.id ?? b.service)
      : bRec.parentId;
    if (svcId && bSvcId && bSvcId !== svcId) {
      continue;
    }
    if (callIdSet.has(b.callId)) {
      return true;
    }
    if (b.offers?.some((o) => o === tariff.offer)) {
      return true;
    }
  }
  return false;
}

interface ScheduledStreamEntry {
  tariffId: string;
  file: string;
  raw: string;
  tariff: Tariff;
  currency: string;
  quote: Quote;
  bounds: {
    fromMs: number;
    untilMs: number;
    effectiveFromRaw?: string;
    effectiveUntilRaw?: string;
  };
  scheduleRules: Array<{ ruleKey: string; rule: ScheduleRule }>;
}

function streamCoversCalendarThrough(
  streamEntries: ReadonlyArray<ScheduledStreamEntry>,
  current: ScheduledStreamEntry,
  ruleKey: string,
  targetDate: string,
  catalog: RegistryCatalog,
): boolean {
  // Walk contiguous successor tariffs in the same commercial stream starting at/before current.bounds.untilMs
  let cursor = current;
  const visited = new Set<string>([current.tariffId]);
  while (Number.isFinite(cursor.bounds.untilMs)) {
    const next = streamEntries.find(
      (candidate) =>
        !visited.has(candidate.tariffId) &&
        candidate.bounds.fromMs <= cursor.bounds.untilMs &&
        candidate.bounds.untilMs > cursor.bounds.untilMs,
    );
    if (!next) {
      return false;
    }
    visited.add(next.tariffId);
    const matchingSchedule =
      next.scheduleRules.find((s) => s.ruleKey === ruleKey) ?? next.scheduleRules[0];
    if (!matchingSchedule?.rule.calendar) {
      return true;
    }
    const nextCal = catalog.calendars.get(matchingSchedule.rule.calendar)?.data;
    if (!nextCal) {
      return false;
    }
    if (nextCal.coveredThrough >= targetDate) {
      return true;
    }
    // Check if the next tariff itself terminates inside its calendar and chains further
    if (!Number.isFinite(next.bounds.untilMs)) {
      return false;
    }
    const nextLastLocalDate = getZonedDateTimeParts(
      next.bounds.untilMs - 1,
      nextCal.timezone,
    ).localDate;
    if (nextLastLocalDate > nextCal.coveredThrough) {
      return false;
    }
    cursor = next;
  }
  return false;
}

/** Static validation across all tariffs and schedules in the catalog (with optional `asOf` calendar-expiry checks, P1-05). */
export function validatePricing(
  catalog: RegistryCatalog,
  options?: { asOf?: string },
): RuleDiagnostic[] {
  const diagnostics: RuleDiagnostic[] = [];
  const scheduledStreams = new Map<string, ScheduledStreamEntry[]>();

  for (const tariffRec of catalog.tariffs.values()) {
    const tariff = tariffRec.data;
    const svcKey =
      (tariff.service ? findServiceRecord(catalog, tariff.service)?.id : undefined) ??
      tariffRec.parentId ??
      "__global__";

    for (const [ccy, quote] of Object.entries(tariff.quotes)) {
      const effectiveCoverage = quote.coverage ?? tariff.coverage;

      // Runtime defense-in-depth for strictly positive denominators (P1-10)
      if (quote.charges) {
        for (const [ck, spec] of Object.entries(quote.charges)) {
          if (typeof spec === "object" && spec.denominator !== undefined) {
            if (!parsePositiveDecimal(spec.denominator)) {
              diagnostics.push(
                makeDiagnostic({
                  ruleId: "PRICE_INVALID_DENOMINATOR",
                  severity: "error",
                  file: tariffRec.file,
                  raw: tariffRec.raw,
                  pointer: encodeJsonPointer(["quotes", ccy, "charges", ck, "denominator"]),
                  message: `Charge '${ck}' specifies non-positive or invalid denominator '${spec.denominator}'; denominator must be strictly > 0.`,
                }),
              );
            }
          }
        }
      }

      const scheduleRules: Array<{ ruleKey: string; rule: ScheduleRule }> = [];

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
            scheduleRules.push({ ruleKey, rule });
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

      if (scheduleRules.some((s) => Boolean(s.rule.calendar))) {
        const streamKey = [
          svcKey,
          tariff.offer,
          tariff.target ?? "",
          tariff.accessRegion ?? "",
          tariff.processingScope ?? "",
          tariff.market ?? "",
          tariff.accountTier ?? "",
          tariff.serviceMode ?? "",
          ccy,
        ].join("|");
        const list = scheduledStreams.get(streamKey) ?? [];
        list.push({
          tariffId: tariffRec.id,
          file: tariffRec.file,
          raw: tariffRec.raw,
          tariff,
          currency: ccy,
          quote,
          bounds: getEffectiveTermBoundsMs(tariff, ccy),
          scheduleRules,
        });
        scheduledStreams.set(streamKey, list);
      }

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
      }
      if (tariff.combinations) {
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
      if (quote.combinations && tariff.combinations) {
        // Also catch cross-level exclusive vs stack contradictions between tariff and quote combinations
        const combined = [...tariff.combinations, ...quote.combinations];
        const singleLevelContradictions = new Set(
          diagnostics
            .filter((d) => d.ruleId === "PRICE_COMBINATION_CONTRADICTION")
            .map((d) => d.message),
        );
        const crossDiagnostics = validateCombinations(
          quote.rules,
          combined,
          tariffRec.file,
          tariffRec.raw,
          encodeJsonPointer(["quotes", ccy, "combinations"]),
        ).filter(
          (d) =>
            d.ruleId === "PRICE_COMBINATION_CONTRADICTION" &&
            !singleLevelContradictions.has(d.message),
        );
        diagnostics.push(...crossDiagnostics);
      }
    }
  }

  // P1-05: Calendar expiry & impending expiry audit when `options?.asOf` is provided
  if (options?.asOf) {
    const asOfRange = getEvalTimestampRangeMs(options.asOf);
    if (asOfRange) {
      for (const streamEntries of scheduledStreams.values()) {
        const sorted = [...streamEntries].sort((a, b) => a.bounds.fromMs - b.bounds.fromMs);
        const activeEntries = sorted.filter(
          (e) => e.bounds.fromMs <= asOfRange.endMs && asOfRange.startMs < e.bounds.untilMs,
        );

        if (activeEntries.length > 0) {
          for (const entry of activeEntries) {
            for (const { ruleKey, rule } of entry.scheduleRules) {
              if (!rule.calendar) {
                continue;
              }
              const cal = catalog.calendars.get(rule.calendar)?.data;
              if (!cal) {
                continue; // Already reported as PRICE_MISSING_CALENDAR
              }
              const asOfLocalDate = resolveAsOfLocalDate(options.asOf, cal.timezone);
              if (!asOfLocalDate) {
                continue;
              }
              const rulePtr = encodeJsonPointer([
                "quotes",
                entry.currency,
                "rules",
                ruleKey,
                "calendar",
              ]);

              if (asOfLocalDate < cal.coveredFrom || asOfLocalDate > cal.coveredThrough) {
                diagnostics.push(
                  makeDiagnostic({
                    ruleId: "PRICING_CALENDAR_EXPIRED",
                    severity: "error",
                    file: entry.file,
                    raw: entry.raw,
                    pointer: rulePtr,
                    message: `Schedule rule '${ruleKey}' references calendar '${rule.calendar}' (${cal.coveredFrom}..${cal.coveredThrough}), which does not cover ${asOfLocalDate}.`,
                  }),
                );
                continue;
              }

              const daysRemaining = diffIsoDays(asOfLocalDate, cal.coveredThrough);
              if (daysRemaining !== undefined && daysRemaining <= CALENDAR_EXPIRING_SOON_DAYS) {
                const lookaheadDate = addIsoDays(asOfLocalDate, CALENDAR_EXPIRING_SOON_DAYS);
                const tariffEndsWithinCalendar =
                  Number.isFinite(entry.bounds.untilMs) &&
                  getZonedDateTimeParts(entry.bounds.untilMs - 1, cal.timezone).localDate <=
                    cal.coveredThrough;
                const coveredBySuccessor =
                  tariffEndsWithinCalendar &&
                  lookaheadDate !== undefined &&
                  streamCoversCalendarThrough(sorted, entry, ruleKey, lookaheadDate, catalog);

                if (!coveredBySuccessor) {
                  diagnostics.push(
                    makeDiagnostic({
                      ruleId: "PRICING_CALENDAR_EXPIRING_SOON",
                      severity: "warning",
                      file: entry.file,
                      raw: entry.raw,
                      pointer: rulePtr,
                      message: `Schedule rule '${ruleKey}' references calendar '${rule.calendar}' expiring on ${cal.coveredThrough} (${daysRemaining} day(s) remaining from ${asOfLocalDate}) with no successor calendar covering through ${lookaheadDate ?? cal.coveredThrough}.`,
                    }),
                  );
                }
              }
            }
          }
          continue;
        }

        // No active scheduled tariff covers `asOf` in this commercial stream:
        // Check whether a lapsed scheduled tariff leaves an active offer (or inter-window gap) without calendar coverage.
        const endedBeforeAsOf = sorted.filter((e) => e.bounds.untilMs <= asOfRange.startMs);
        if (endedBeforeAsOf.length === 0) {
          continue; // All scheduled tariffs are future-dated
        }
        const latestEnded = endedBeforeAsOf[endedBeforeAsOf.length - 1]!;
        const hasFutureSuccessor = sorted.some((e) => e.bounds.fromMs > asOfRange.endMs);
        const offerStillActive =
          hasFutureSuccessor || hasActiveOfferBinding(catalog, latestEnded.tariff, asOfRange);
        if (!offerStillActive) {
          continue; // Historical / retired tariff with no active offer — ignore!
        }

        for (const { ruleKey, rule } of latestEnded.scheduleRules) {
          if (!rule.calendar) {
            continue;
          }
          const cal = catalog.calendars.get(rule.calendar)?.data;
          if (!cal) {
            continue;
          }
          const asOfLocalDate = resolveAsOfLocalDate(options.asOf, cal.timezone);
          if (!asOfLocalDate) {
            continue;
          }
          if (asOfLocalDate > cal.coveredThrough || hasFutureSuccessor) {
            const rulePtr = encodeJsonPointer([
              "quotes",
              latestEnded.currency,
              "rules",
              ruleKey,
              "calendar",
            ]);
            diagnostics.push(
              makeDiagnostic({
                ruleId: "PRICING_CALENDAR_EXPIRED",
                severity: "error",
                file: latestEnded.file,
                raw: latestEnded.raw,
                pointer: rulePtr,
                message: `Active offer '${latestEnded.tariff.offer}' has no scheduled tariff or calendar covering ${asOfLocalDate}: latest window ended at ${latestEnded.bounds.effectiveUntilRaw ?? cal.coveredThrough} with calendar '${rule.calendar}' (${cal.coveredFrom}..${cal.coveredThrough}).`,
              }),
            );
          }
        }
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
