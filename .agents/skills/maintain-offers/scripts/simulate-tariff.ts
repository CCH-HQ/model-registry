#!/usr/bin/env bun
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import Decimal from "decimal.js";
import {
  evaluateTariff,
  validateCombinations,
  validateVolumeBands,
} from "../../../../rules/pricing.ts";
import { isValidIanaTimeZone } from "../../../../rules/types.ts";
import {
  type Binding,
  type Calendar,
  collectJsoncDiagnostics,
  parseEntityJsonc,
  type Tariff,
} from "../../../../schemas/index.ts";

interface CliOptions {
  filePath: string;
  kind?: "tariff" | "binding";
  currency?: string;
  tokens: number;
  tokensExplicit: boolean;
  at?: string;
}

function parseArgs(argv: string[]): CliOptions {
  let filePath: string | undefined;
  let kind: "tariff" | "binding" | undefined;
  let currency: string | undefined;
  let tokens = 100_000;
  let tokensExplicit = false;
  let at: string | undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--kind") {
      const next = argv[++i];
      if (next !== "tariff" && next !== "binding") {
        throw new Error(`Invalid --kind: ${next ?? "(missing)"}. Expected tariff or binding.`);
      }
      kind = next;
    } else if (arg === "--currency") {
      currency = argv[++i];
    } else if (arg === "--tokens") {
      const next = Number(argv[++i]);
      if (!Number.isFinite(next) || next <= 0) {
        throw new Error("Invalid --tokens value; must be a positive number.");
      }
      tokens = next;
      tokensExplicit = true;
    } else if (arg === "--at") {
      at = argv[++i];
    } else if (arg === "--help" || arg === "-h") {
      console.log(
        "Usage: bun run .agents/skills/maintain-offers/scripts/simulate-tariff.ts <tariff-or-binding.jsonc> [--kind tariff|binding] [--currency USD] [--tokens 100000] [--at ISO-timestamp]",
      );
      process.exit(0);
    } else if (!arg.startsWith("-") && !filePath) {
      filePath = arg;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (!filePath) {
    throw new Error("Missing <tariff-or-binding.jsonc> path.");
  }
  return { filePath, kind, currency, tokens, tokensExplicit, at };
}

function loadRepoCalendar(calendarRef: string, repoRoot: string): Calendar | undefined {
  const match = /^calendar:([a-z0-9-]+)\/([a-z0-9._-]+)$/.exec(calendarRef);
  if (!match) return undefined;
  const calPath = path.join(repoRoot, "calendars", match[1]!, `${match[2]!}.jsonc`);
  if (!existsSync(calPath)) return undefined;
  try {
    return parseEntityJsonc("calendar", readFileSync(calPath, "utf8"), { file: calPath });
  } catch {
    return undefined;
  }
}

type ChargeEntry = string | { price?: string; status?: string };
type ChargeRecord = Record<string, ChargeEntry>;
type TariffQuote = Tariff["quotes"][string];
type ScheduleRule = Extract<NonNullable<TariffQuote["rules"]>[string], { kind: "schedule" }>;

function isCacheReadCharge(key: string): boolean {
  const lower = key.toLowerCase();
  return lower === "cache_read" || lower.startsWith("cache_read_") || lower === "cacheread";
}

function isCacheWriteCharge(key: string): boolean {
  const lower = key.toLowerCase();
  return lower === "cache_write" || lower.startsWith("cache_write_") || lower === "cachewrite";
}

function parseDatePrefix(iso: string | undefined): string | undefined {
  if (!iso) return undefined;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(iso);
  return match?.[1];
}

function addDaysToIsoDate(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + days));
  return dt.toISOString().slice(0, 10);
}

function isoWeekday(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dow = new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay();
  return dow === 0 ? 7 : dow;
}

function parseHmToMinutes(hm: string): number | undefined {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hm.trim());
  if (!match) return undefined;
  return Number(match[1]) * 60 + Number(match[2]);
}

function formatMinutesAsHms(totalMins: number): string {
  const norm = ((totalMins % 1440) + 1440) % 1440;
  const h = String(Math.floor(norm / 60)).padStart(2, "0");
  const m = String(norm % 60).padStart(2, "0");
  return `${h}:${m}:00`;
}

function minuteInWindow(min: number, startMin: number, endMin: number): boolean {
  if (startMin < endMin) {
    return min >= startMin && min < endMin;
  }
  return min >= startMin || min < endMin;
}

function parseOffsetMinutes(offset: string): number {
  if (offset === "Z") return 0;
  const match = /^([+-])(\d{2}):(\d{2})$/.exec(offset);
  if (!match) return 0;
  const sign = match[1] === "-" ? -1 : 1;
  return sign * (Number(match[2]) * 60 + Number(match[3]));
}

function queryZoneOffset(instant: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    timeZoneName: "longOffset",
  }).formatToParts(instant);
  const tzPart = parts.find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  if (tzPart === "GMT" || tzPart === "UTC") return "Z";
  const match = /^GMT([+-]\d{2}:\d{2})$/.exec(tzPart);
  return match ? match[1]! : "Z";
}

function buildZonedTimestamp(dateStr: string, timeStr: string, timeZone: string): string {
  const approxUtcMs = Date.parse(`${dateStr}T${timeStr}Z`);
  if (!Number.isFinite(approxUtcMs)) {
    return `${dateStr}T${timeStr}Z`;
  }
  const firstOffset = queryZoneOffset(new Date(approxUtcMs), timeZone);
  const adjustedUtcMs = approxUtcMs - parseOffsetMinutes(firstOffset) * 60_000;
  const exactOffset = queryZoneOffset(new Date(adjustedUtcMs), timeZone);
  return `${dateStr}T${timeStr}${exactOffset}`;
}

function isWithinTerm(ts: string, term: Tariff["term"] | undefined): boolean {
  if (!term) return true;
  const tsMs = Date.parse(ts);
  const tsDate = ts.slice(0, 10);
  if (term.effectiveFrom) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(term.effectiveFrom)) {
      if (tsDate < term.effectiveFrom) return false;
    } else {
      const fromMs = Date.parse(term.effectiveFrom);
      if (Number.isFinite(fromMs) && Number.isFinite(tsMs) && tsMs < fromMs) return false;
    }
  }
  if (term.effectiveUntil) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(term.effectiveUntil)) {
      if (tsDate >= term.effectiveUntil) return false;
    } else {
      const untilMs = Date.parse(term.effectiveUntil);
      if (Number.isFinite(untilMs) && Number.isFinite(tsMs) && tsMs >= untilMs) return false;
    }
  }
  return true;
}

function deriveScheduleSampleTimes(
  tariff: Tariff,
  quote: TariffQuote,
  calendars: Map<string, Calendar>,
): Array<string | undefined> {
  const schedRule = Object.values(quote.rules ?? {}).find(
    (r): r is ScheduleRule => r.kind === "schedule",
  );
  if (!schedRule) return [undefined];

  const term = quote.term ?? tariff.term;
  const termStart = parseDatePrefix(term?.effectiveFrom);
  let termEnd = parseDatePrefix(term?.effectiveUntil);
  if (
    termEnd &&
    term?.effectiveUntil &&
    (/^\d{4}-\d{2}-\d{2}$/.test(term.effectiveUntil) ||
      /T00:00(?::00(?:\.000)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(term.effectiveUntil))
  ) {
    termEnd = addDaysToIsoDate(termEnd, -1);
  }

  const cal = schedRule.calendar ? calendars.get(schedRule.calendar) : undefined;
  const calStart = cal?.coveredFrom;
  const calEnd = cal?.coveredThrough;

  const candStart =
    termStart && calStart ? (termStart > calStart ? termStart : calStart) : (termStart ?? calStart);
  const candEnd = termEnd && calEnd ? (termEnd < calEnd ? termEnd : calEnd) : (termEnd ?? calEnd);

  let winStart: string;
  let winEnd: string;
  if (candStart && candEnd && candStart > candEnd) {
    // Tariff term and calendar do not overlap; sample inside tariff term so calendar_expired surfaces clearly.
    winStart = termStart ?? calStart ?? "2026-01-01";
    winEnd = termEnd ?? calEnd ?? addDaysToIsoDate(winStart, 364);
  } else {
    winStart = candStart ?? (candEnd ? addDaysToIsoDate(candEnd, -364) : "2026-01-01");
    winEnd = candEnd ?? addDaysToIsoDate(winStart, 364);
  }

  const nonDefaultWindows = schedRule.windows.filter(
    (w) => !schedRule.defaultRate || w.rate !== schedRule.defaultRate,
  );
  const peakWindows = nonDefaultWindows.length > 0 ? nonDefaultWindows : schedRule.windows;
  const parsedPeakWindows = peakWindows
    .map((w) => {
      const startMin = parseHmToMinutes(w.start);
      const endMin = parseHmToMinutes(w.end);
      return startMin !== undefined && endMin !== undefined ? { startMin, endMin } : undefined;
    })
    .filter((w): w is { startMin: number; endMin: number } => w !== undefined);

  let peakTime = "14:00:00";
  if (parsedPeakWindows.length > 0) {
    if (!parsedPeakWindows.some((w) => minuteInWindow(14 * 60, w.startMin, w.endMin))) {
      const first = parsedPeakWindows[0]!;
      const mid =
        first.startMin < first.endMin
          ? Math.floor((first.startMin + first.endMin) / 2)
          : Math.floor((first.startMin + first.endMin + 1440) / 2) % 1440;
      peakTime = formatMinutesAsHms(mid);
    }
  }

  let offPeakTime = "02:00:00";
  if (parsedPeakWindows.some((w) => minuteInWindow(2 * 60, w.startMin, w.endMin))) {
    for (let h = 0; h < 24; h++) {
      const candidateMin = h * 60 + 30;
      if (!parsedPeakWindows.some((w) => minuteInWindow(candidateMin, w.startMin, w.endMin))) {
        offPeakTime = formatMinutesAsHms(candidateMin);
        break;
      }
    }
  }

  const windowWeekdays = peakWindows.flatMap((w) => w.weekdays ?? []);
  const peakWeekdays = new Set<number>(
    windowWeekdays.length > 0 ? windowWeekdays : (schedRule.weekdays ?? [1, 2, 3, 4, 5]),
  );
  const holidaySet = new Set<string>(cal?.statutoryHolidays.map((h) => h.date) ?? []);

  let workdayDate: string | undefined;
  let fallbackWorkday: string | undefined;
  let cursor = winStart;
  for (let i = 0; i < 400 && cursor <= winEnd; i++) {
    if (peakWeekdays.has(isoWeekday(cursor)) && !holidaySet.has(cursor)) {
      if (!fallbackWorkday) fallbackWorkday = cursor;
      const peakTs = buildZonedTimestamp(cursor, peakTime, schedRule.timezone);
      const offPeakTs = buildZonedTimestamp(cursor, offPeakTime, schedRule.timezone);
      if (isWithinTerm(peakTs, term) && isWithinTerm(offPeakTs, term)) {
        workdayDate = cursor;
        break;
      }
    }
    cursor = addDaysToIsoDate(cursor, 1);
  }
  const chosenWorkday = workdayDate ?? fallbackWorkday ?? winStart;

  const samples: string[] = [
    buildZonedTimestamp(chosenWorkday, peakTime, schedRule.timezone),
    buildZonedTimestamp(chosenWorkday, offPeakTime, schedRule.timezone),
  ];

  if (cal && cal.statutoryHolidays.length > 0) {
    const inWindowHolidays = cal.statutoryHolidays.filter(
      (h) =>
        h.date >= winStart &&
        h.date <= winEnd &&
        isWithinTerm(buildZonedTimestamp(h.date, peakTime, schedRule.timezone), term),
    );
    const holidayOnPeakWeekday = inWindowHolidays.find((h) => peakWeekdays.has(isoWeekday(h.date)));
    const chosenHoliday = holidayOnPeakWeekday ?? inWindowHolidays[0];
    if (chosenHoliday) {
      samples.push(buildZonedTimestamp(chosenHoliday.date, peakTime, schedRule.timezone));
    }
  }

  return [...new Set(samples)];
}

function extractPriceString(entry: ChargeEntry | undefined): string | undefined {
  if (typeof entry === "string") return entry;
  if (entry && typeof entry === "object" && typeof entry.price === "string") {
    return entry.price;
  }
  return undefined;
}

const TOKEN_LIKE_UNITS = new Set([
  "per_M_tokens",
  "per_K_tokens",
  "per_1k_tokens",
  "per_M_chars",
  "per_K_chars",
  "per_1k_chars",
  "per_10k_chars",
  "per_M_pixels",
]);

function collectDeclaredChargeKeys(quote: TariffQuote): string[] {
  const keys = new Set<string>();
  const addFrom = (rec: ChargeRecord | undefined) => {
    if (!rec) return;
    for (const [k, v] of Object.entries(rec)) {
      if (extractPriceString(v) !== undefined) keys.add(k);
    }
  };
  addFrom(quote.charges);
  addFrom(quote.peak);
  addFrom(quote.offPeak);
  for (const rt of Object.values(quote.rateTables ?? {})) {
    addFrom(rt);
  }
  for (const rule of Object.values(quote.rules ?? {})) {
    if (rule.kind === "volume") {
      for (const band of Object.values(rule.bands)) {
        if ("charges" in band && band.charges) {
          addFrom(band.charges);
        } else {
          for (const [k, v] of Object.entries(band)) {
            if (typeof v === "string" && isDecimalString(v)) keys.add(k);
          }
        }
      }
    }
  }
  return [...keys];
}

function buildSampleUsage(
  tariff: Tariff,
  quote: TariffQuote,
  vol: number,
  tokensExplicit: boolean,
): { usage: { input?: number; output?: number; meters?: Record<string, number> }; label: string } {
  const keys = collectDeclaredChargeKeys(quote);
  const hasInput = keys.includes("input") || keys.includes("fresh_input");
  const hasOutput = keys.includes("output");
  if (hasInput && hasOutput) {
    const out = Math.round(vol / 4);
    return { usage: { input: vol, output: out }, label: `in=${vol}/out=${out}` };
  }
  if (hasInput) {
    return { usage: { input: vol }, label: `in=${vol}` };
  }
  const primaryKey = keys[0];
  if (primaryKey) {
    const unit = quote.unit ?? tariff.unit ?? "per_M_tokens";
    const qty = tokensExplicit || TOKEN_LIKE_UNITS.has(unit) ? vol : 1;
    if (primaryKey === "output") {
      return { usage: { output: qty }, label: `out=${qty}` };
    }
    return { usage: { meters: { [primaryKey]: qty } }, label: `${primaryKey}=${qty}` };
  }
  const out = Math.round(vol / 4);
  return { usage: { input: vol, output: out }, label: `in=${vol}/out=${out}` };
}

function checkRateMap(
  charges: ChargeRecord | undefined,
  location: string,
  pricingStatus: string | undefined,
  notes: string | undefined,
  errors: string[],
): void {
  if (!charges) return;
  const inputRaw =
    extractPriceString(charges.input) ??
    extractPriceString(charges.fresh_input) ??
    extractPriceString(charges.freshInput);
  const outputRaw = extractPriceString(charges.output);

  if (inputRaw !== undefined && outputRaw !== undefined) {
    const inputVal = new Decimal(inputRaw);
    const outputVal = new Decimal(outputRaw);
    if (inputVal.isZero() && outputVal.isZero() && pricingStatus !== "free") {
      errors.push(
        `[LINT_FAKE_ZERO_PRICE_FOR_UNPRICED] ${location}: input="0" and output="0" without pricingStatus="free". Never fake "0" rates for unpriced/preview models.`,
      );
    }
    if (
      inputVal.gt(0) &&
      outputVal.gt(0) &&
      outputVal.lt(inputVal) &&
      !(notes && /(?:inverted|output_cheaper_confirmed|output lower than input)/i.test(notes))
    ) {
      errors.push(
        `[LINT_INVERTED_OUTPUT_BELOW_INPUT] ${location}: output (${outputRaw}) < input (${inputRaw}). Verify official pricing table (common column-swap bug, e.g. BytePlus seed-2-0-mini).`,
      );
    }
  } else if (pricingStatus !== "free") {
    for (const [k, rawEntry] of Object.entries(charges)) {
      const v = extractPriceString(rawEntry);
      if ((k === "input" || k === "output") && v !== undefined && new Decimal(v).isZero()) {
        errors.push(
          `[LINT_FAKE_ZERO_PRICE_FOR_UNPRICED] ${location}/${k} is "0" without pricingStatus="free".`,
        );
      }
    }
  }
}

function runBindingAudit(binding: Binding, displayPath: string, errors: string[]): number {
  const rawRecord = binding as Record<string, unknown>;
  const pricingStatus =
    typeof rawRecord.pricingStatus === "string" ? rawRecord.pricingStatus : undefined;
  const offerCount = binding.offers?.length ?? 0;

  if ((pricingStatus === "unpriced" || pricingStatus === "inquiry_only") && offerCount > 0) {
    errors.push(
      `[LINT_UNPRICED_BINDING_WITH_OFFERS] Binding '${binding.callId}' has pricingStatus="${pricingStatus}" but attaches ${offerCount} offer(s); omit offers until pricing is published.`,
    );
  }
  if (binding.notes && /\bunpriced\b/i.test(binding.notes) && offerCount > 0) {
    errors.push(
      `[LINT_UNPRICED_BINDING_WITH_OFFERS] Binding '${binding.callId}' notes mark it unpriced but offers[] is non-empty.`,
    );
  }

  console.log(`Binding Audit: ${displayPath}`);
  console.log(
    `  callId=${binding.callId} targetState=${binding.targetState} target=${binding.target ?? "(omitted)"} pricingStatus=${pricingStatus ?? "(unset)"} offers=${offerCount}`,
  );
  for (const e of errors) {
    console.error(`  ERROR ${e}`);
  }
  if (errors.length === 0) {
    console.log("  PASS  0 errors.");
    return 0;
  }
  console.error(`  FAIL  ${errors.length} errors.`);
  return 1;
}

function main(): number {
  let opts: CliOptions;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    return 1;
  }

  const absPath = path.resolve(opts.filePath);
  const displayPath = path.relative(process.cwd(), absPath) || opts.filePath;
  const repoRoot = path.resolve(import.meta.dir, "../../../..");

  let raw: string;
  try {
    raw = readFileSync(absPath, "utf8");
  } catch (err) {
    console.error(`Failed to read ${displayPath}: ${err instanceof Error ? err.message : err}`);
    return 1;
  }

  const errors: string[] = [];
  const warnings: string[] = [];

  if (/file:\/\/\//i.test(raw)) {
    errors.push(
      "[LINT_NO_HARDCODED_LOCAL_LINKS] Hardcoded file:/// URI found; use repo-relative or https:// URLs.",
    );
  }

  const { diagnostics: jsoncDiags, value: parsedRaw } = collectJsoncDiagnostics(raw, {
    file: displayPath,
  });
  for (const diag of jsoncDiags) {
    errors.push(`[${diag.code}] line ${diag.line}:${diag.column}: ${diag.message}`);
  }
  if (jsoncDiags.length > 0) {
    for (const e of errors) console.error(`  ERROR ${e}`);
    return 1;
  }

  const detectedKind: "tariff" | "binding" =
    opts.kind ??
    (parsedRaw && typeof parsedRaw === "object" && "callId" in parsedRaw ? "binding" : "tariff");

  if (detectedKind === "binding") {
    try {
      const binding = parseEntityJsonc("binding", raw, { file: displayPath });
      return runBindingAudit(binding, displayPath, errors);
    } catch (err) {
      errors.push(`[SCHEMA_BINDING] ${err instanceof Error ? err.message : String(err)}`);
      for (const e of errors) console.error(`  ERROR ${e}`);
      return 1;
    }
  }

  let tariff: Tariff;
  try {
    tariff = parseEntityJsonc("tariff", raw, { file: displayPath });
  } catch (err) {
    errors.push(`[SCHEMA_TARIFF] ${err instanceof Error ? err.message : String(err)}`);
    for (const e of errors) console.error(`  ERROR ${e}`);
    return 1;
  }

  const calendars = new Map<string, Calendar>();

  for (const [currency, quote] of Object.entries(tariff.quotes)) {
    const effectiveCoverage = quote.coverage ?? tariff.coverage;
    if (!effectiveCoverage) {
      errors.push(
        `[LINT_TARIFF_MISSING_COVERAGE] Quote '${currency}' lacks 'coverage' ('complete' | 'partial') at both tariff root and quote level.`,
      );
    }

    const combinedNotes = [tariff.notes, quote.notes].filter(Boolean).join(" ");
    checkRateMap(
      quote.charges,
      `/quotes/${currency}/charges`,
      quote.pricingStatus,
      combinedNotes,
      errors,
    );
    checkRateMap(
      quote.peak,
      `/quotes/${currency}/peak`,
      quote.pricingStatus,
      combinedNotes,
      errors,
    );
    checkRateMap(
      quote.offPeak,
      `/quotes/${currency}/offPeak`,
      quote.pricingStatus,
      combinedNotes,
      errors,
    );

    for (const [rtKey, rt] of Object.entries(quote.rateTables ?? {})) {
      checkRateMap(
        rt,
        `/quotes/${currency}/rateTables/${rtKey}`,
        quote.pricingStatus,
        combinedNotes,
        errors,
      );
    }

    const firstRateTable = Object.values(quote.rateTables ?? {})[0];
    const baseInputStr =
      extractPriceString(quote.charges?.input) ??
      extractPriceString(quote.charges?.fresh_input) ??
      extractPriceString(firstRateTable?.input) ??
      extractPriceString(quote.peak?.input);
    const baseInput = baseInputStr ? new Decimal(baseInputStr) : undefined;

    let discountRuleCount = 0;

    for (const [ruleKey, rule] of Object.entries(quote.rules ?? {})) {
      if (rule.kind === "volume") {
        const bandDiags = validateVolumeBands(
          ruleKey,
          rule,
          effectiveCoverage,
          displayPath,
          raw,
          `/quotes/${currency}/rules/${ruleKey}`,
        );
        for (const d of bandDiags) {
          errors.push(`[${d.ruleId}] ${d.pointer ?? ""}: ${d.message}`);
        }
        for (const [bKey, band] of Object.entries(rule.bands)) {
          const bandCharges: ChargeRecord =
            "charges" in band && band.charges
              ? band.charges
              : (Object.fromEntries(
                  Object.entries(band).filter(
                    (pair): pair is [string, string] => typeof pair[1] === "string",
                  ),
                ) as ChargeRecord);
          checkRateMap(
            bandCharges,
            `/quotes/${currency}/rules/${ruleKey}/bands/${bKey}`,
            quote.pricingStatus,
            combinedNotes,
            errors,
          );
        }
      } else if (rule.kind === "schedule") {
        discountRuleCount += 1;
        if (!isValidIanaTimeZone(rule.timezone)) {
          errors.push(
            `[PRICE_INVALID_TIMEZONE] /quotes/${currency}/rules/${ruleKey}/timezone: '${rule.timezone}' is not a valid IANA timezone.`,
          );
        }
        if (rule.calendar && !calendars.has(rule.calendar)) {
          const loaded = loadRepoCalendar(rule.calendar, repoRoot);
          if (loaded) {
            calendars.set(rule.calendar, loaded);
          } else {
            warnings.push(
              `[CALENDAR_NOT_LOCAL] Calendar '${rule.calendar}' not found under repo calendars/; holiday exclusion cannot be locally simulated.`,
            );
          }
        }
      } else if (rule.kind === "service_tier" || rule.kind === "promotion") {
        discountRuleCount += 1;
        // Catch real Alibaba Bailian cache_write discount bug by checking structured `rule.affects`
        // (e.g. cache_read, cache_write, cache_write_5m, cache_write_1h), NEVER free-text `note`!
        const ruleNote = "note" in rule && typeof rule.note === "string" ? rule.note : "";
        const allowCacheWriteDiscount =
          ruleNote.includes("[allow-cache-write-discount]") ||
          combinedNotes.includes("[allow-cache-write-discount]");
        const affects = Array.isArray(rule.affects) ? rule.affects : [];
        const affectsCacheWrite = affects.some(isCacheWriteCharge);
        const affectsCacheRead = affects.some(isCacheReadCharge);
        const affectsInput = affects.includes("input") || affects.includes("fresh_input");
        const explicitCacheWriteEntries = Object.entries(rule.charges ?? {})
          .filter(([k]) => isCacheWriteCharge(k))
          .map(([k, v]) => ({ key: k, price: extractPriceString(v) }))
          .filter((entry): entry is { key: string; price: string } => entry.price !== undefined);
        const hasExplicitCacheWrite = explicitCacheWriteEntries.length > 0;
        const ruleInputStr =
          extractPriceString(rule.charges?.input) ?? extractPriceString(rule.charges?.fresh_input);
        const effectiveRuleInput = ruleInputStr ? new Decimal(ruleInputStr) : baseInput;

        // A uniform service-tier/batch multiplier that scales BOTH `input` and `cache_write_*`
        // keeps `cache_write >= input`; flag only when `cache_write` is discounted without `input`.
        if (
          !allowCacheWriteDiscount &&
          rule.multiplier !== undefined &&
          affectsCacheWrite &&
          !affectsInput
        ) {
          const mult = new Decimal(rule.multiplier);
          if (mult.lt(1) && !hasExplicitCacheWrite) {
            errors.push(
              `[LINT_CACHE_WRITE_MISPRICED_AS_READ] /quotes/${currency}/rules/${ruleKey}: rule affects [${affects.join(", ")}]${affectsCacheRead ? " (including both cache_read and cache_write)" : ""} with multiplier "${rule.multiplier}" (< 1) and no explicit cache_write override (would falsely discount cache_write instead of charging 1.0x–1.25x). Use multiplier "1" with explicit cache_read and cache_write charges, or omit cache_write from affects.`,
            );
          }
        }
        if (!allowCacheWriteDiscount && effectiveRuleInput) {
          for (const { key: cwKey, price: cwPrice } of explicitCacheWriteEntries) {
            if (new Decimal(cwPrice).lt(effectiveRuleInput)) {
              errors.push(
                `[LINT_CACHE_WRITE_MISPRICED_AS_READ] /quotes/${currency}/rules/${ruleKey}: explicit ${cwKey} (${cwPrice}) < effective input (${effectiveRuleInput.toString()}). Verify cache write surcharge vs read discount.`,
              );
            }
          }
        }
      }
    }

    const comboDiags = validateCombinations(
      quote.rules,
      quote.combinations ?? tariff.combinations,
      displayPath,
      raw,
      `/quotes/${currency}/combinations`,
    );
    for (const d of comboDiags) {
      errors.push(`[${d.ruleId}] ${d.pointer ?? ""}: ${d.message}`);
    }

    const totalCombos = (quote.combinations?.length ?? 0) + (tariff.combinations?.length ?? 0);
    if (discountRuleCount >= 2 && totalCombos === 0) {
      warnings.push(
        `[COMBINATIONS_UNDECLARED] Quote '${currency}' has ${discountRuleCount} pricing modifier rules without 'combinations' declarations; specify stack/exclusive/replace/unconfirmed explicitly.`,
      );
    }
  }

  console.log(`Tariff Audit & Simulation: ${displayPath} (offer=${tariff.offer})`);
  const targetCurrencies = opts.currency ? [opts.currency] : Object.keys(tariff.quotes);

  if (errors.length === 0) {
    let totalSims = 0;
    let pricedSims = 0;
    let nonPricedNonInquirySims = 0;
    const unresolvedReasons = new Set<string>();

    for (const cur of targetCurrencies) {
      const quote = tariff.quotes[cur];
      if (!quote) {
        errors.push(`[CURRENCY_NOT_FOUND] Currency '${cur}' not declared in tariff.quotes.`);
        continue;
      }
      const hasVolume = Object.values(quote.rules ?? {}).some((r) => r.kind === "volume");
      const sampleVolumes = opts.tokensExplicit
        ? [opts.tokens]
        : hasVolume
          ? [10_000, 250_000]
          : [opts.tokens];
      const sampleTimes = opts.at ? [opts.at] : deriveScheduleSampleTimes(tariff, quote, calendars);
      const isNonPublicQuote =
        quote.pricingStatus === "inquiry_only" || quote.pricingStatus === "not_applicable";

      for (const vol of sampleVolumes) {
        const sample = buildSampleUsage(tariff, quote, vol, opts.tokensExplicit);
        for (const ts of sampleTimes) {
          const res = evaluateTariff(tariff, {
            currency: cur,
            usage: sample.usage,
            timestamp: ts,
            processingScope: tariff.processingScope,
            calendars,
          });
          totalSims += 1;
          const label = [cur, sample.label, ts ? `at=${ts}` : undefined].filter(Boolean).join(" ");
          console.log(
            `  SIM   ${label} => status=${res.status} total=${res.total ?? "(none)"} band=${res.matchedBand ?? "-"} rules=${res.appliedRules?.join(",") || "-"}${res.reason ? ` reason=${res.reason}` : ""}`,
          );
          if (res.status === "priced") {
            pricedSims += 1;
          } else {
            const reasonText = res.reason ?? res.status;
            unresolvedReasons.add(reasonText);
            if (res.status === "error") {
              errors.push(`[SIM_ERROR] ${label}: simulation returned error (${reasonText}).`);
            }
            if (!isNonPublicQuote) {
              nonPricedNonInquirySims += 1;
            }
          }
        }
      }
    }

    if (totalSims > 0 && pricedSims === 0 && nonPricedNonInquirySims > 0) {
      errors.push(
        `[SIM_ALL_UNRESOLVED] All ${totalSims}/${totalSims} requested simulation(s) were unresolved (${[...unresolvedReasons].join(", ")}); tariff could not be priced for the simulated scenarios.`,
      );
    } else if (nonPricedNonInquirySims > 0) {
      warnings.push(
        `[SIM_PARTIAL_UNRESOLVED] ${nonPricedNonInquirySims}/${totalSims} simulation(s) did not resolve to status=priced (${[...unresolvedReasons].join(", ")}).`,
      );
    }
  }

  for (const w of warnings) {
    console.log(`  WARN  ${w}`);
  }
  for (const e of errors) {
    console.error(`  ERROR ${e}`);
  }
  if (errors.length === 0) {
    console.log(`  PASS  0 errors, ${warnings.length} warnings.`);
    return 0;
  }
  console.error(`  FAIL  ${errors.length} errors, ${warnings.length} warnings.`);
  return 1;
}

process.exit(main());
