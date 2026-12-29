import { z } from "zod";
import { SCHEMA_FIELD_DOCS } from "./field-docs.ts";

export {
  type FieldDocMeta,
  SCHEMA_FIELD_DOCS,
  SCHEMA_NAMES,
  type SchemaDocBundle,
  type SchemaName,
} from "./field-docs.ts";

/**
 * Non-empty string containing at least one non-whitespace character.
 * Never coerces or trims author input.
 */
export const nonEmptyString = z
  .string()
  .regex(/\S/, "Must contain at least one non-whitespace character");

/**
 * Canonical signed base-10 decimal string (no leading zeros like "01", no exponent like "1e3").
 */
export const decimalString = z
  .string()
  .regex(
    /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/,
    "Must be a canonical base-10 decimal string (e.g. '0', '1.25', '-0.5')",
  );

/**
 * Canonical non-negative base-10 decimal string for prices, multipliers, and positive quantities.
 */
export const nonNegativeDecimalString = z
  .string()
  .regex(
    /^(?:0|[1-9]\d*)(?:\.\d+)?$/,
    "Must be a non-negative canonical base-10 decimal string (e.g. '0', '0.006', '12.5')",
  );

/** Safe integer (strictly within JS safe integer bounds; no floats). */
export const safeInt = z.int();

/** Non-negative safe integer (>= 0). */
export const nonNegativeInt = z.int().min(0);

/** Positive safe integer (>= 1). */
export const positiveInt = z.int().min(1);

/** 3-letter uppercase ISO 4217 currency code (e.g. CNY, USD, EUR, JPY). */
export const currencyCode = z
  .string()
  .regex(/^[A-Z]{3}$/, "Must be a 3-letter uppercase ISO 4217 currency code");

/** 2-letter uppercase ISO 3166-1 alpha-2 country/region code. */
export const countryCode = z
  .string()
  .regex(/^[A-Z]{2}$/, "Must be a 2-letter uppercase ISO 3166-1 alpha-2 code");

/** Strict HTTPS URL (rejects http:, javascript:, file:, relative paths). */
export const httpsUrl = z.url({ protocol: /^https$/ });

export type TimestampPrecision = "year" | "year_month" | "date" | "datetime";

export interface ValidatedTimestampParts {
  raw: string;
  precision: TimestampPrecision;
  year: number;
  month?: number;
  day?: number;
  hour?: number;
  minute?: number;
  second?: number;
  millisecond?: number;
  /** Offset from UTC in minutes (`+08:00` -> `+480`, `-08:00` -> `-480`, `Z` -> `0`). */
  offsetMinutes?: number;
  /** Exact UTC epoch milliseconds when `precision === "datetime"`. */
  instantMs?: number;
}

export const ISO_YEAR_RE = /^(\d{4})$/;
export const ISO_YEAR_MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;
export const ISO_DATE_RE = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export const ISO_DATETIME_OFFSET_RE =
  /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(?:\.(\d+))?)?(Z|([+-])([01]\d|2[0-3]):([0-5]\d))$/;

/** Gregorian leap-year check. */
export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** Exact number of calendar days in `(year, month)` where `month` is `1..12`. */
export function daysInMonth(year: number, month: number): number {
  switch (month) {
    case 2:
      return isLeapYear(year) ? 29 : 28;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    default:
      return month >= 1 && month <= 12 ? 31 : 0;
  }
}

/** Validate real Gregorian calendar date `(year, month, day)`. */
export function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return false;
  }
  if (month < 1 || month > 12) {
    return false;
  }
  const maxDay = daysInMonth(year, month);
  return day >= 1 && day <= maxDay;
}

function utcEpochMs(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
  millisecond = 0,
): number {
  const d = new Date(0);
  d.setUTCFullYear(year, month - 1, day);
  d.setUTCHours(hour, minute, second, millisecond);
  return d.getTime();
}

/**
 * Shared calendar-valid parser for all `flexibleTimestamp` precisions:
 * `YYYY`, `YYYY-MM`, `YYYY-MM-DD`, and `YYYY-MM-DDTHH:MM(:SS(.fraction)?)?(Z|±HH:MM)`.
 * Rejects impossible calendar dates (e.g. `2026-02-31`, `2026-02-29`, `2026-13`).
 */
export function parseValidatedTimestampParts(raw: string): ValidatedTimestampParts | undefined {
  const dt = ISO_DATETIME_OFFSET_RE.exec(raw);
  if (dt) {
    const year = Number(dt[1]);
    const month = Number(dt[2]);
    const day = Number(dt[3]);
    if (!isValidCalendarDate(year, month, day)) {
      return undefined;
    }
    const hour = Number(dt[4]);
    const minute = Number(dt[5]);
    const second = dt[6] !== undefined ? Number(dt[6]) : 0;
    const frac = dt[7];
    const millisecond = frac !== undefined ? Number(frac.slice(0, 3).padEnd(3, "0")) : 0;
    let offsetMinutes = 0;
    if (dt[8] !== "Z") {
      const sign = dt[9] === "-" ? -1 : 1;
      const offH = Number(dt[10]);
      const offM = Number(dt[11]);
      offsetMinutes = sign * (offH * 60 + offM);
    }
    const instantMs =
      utcEpochMs(year, month, day, hour, minute, second, millisecond) - offsetMinutes * 60_000;
    return {
      raw,
      precision: "datetime",
      year,
      month,
      day,
      hour,
      minute,
      second,
      millisecond,
      offsetMinutes,
      instantMs,
    };
  }

  const d = ISO_DATE_RE.exec(raw);
  if (d) {
    const year = Number(d[1]);
    const month = Number(d[2]);
    const day = Number(d[3]);
    if (!isValidCalendarDate(year, month, day)) {
      return undefined;
    }
    return {
      raw,
      precision: "date",
      year,
      month,
      day,
    };
  }

  const ym = ISO_YEAR_MONTH_RE.exec(raw);
  if (ym) {
    const year = Number(ym[1]);
    const month = Number(ym[2]);
    return {
      raw,
      precision: "year_month",
      year,
      month,
    };
  }

  const y = ISO_YEAR_RE.exec(raw);
  if (y) {
    const year = Number(y[1]);
    return {
      raw,
      precision: "year",
      year,
    };
  }

  return undefined;
}

/** Validate a strict ISO-8601 calendar date (`YYYY-MM-DD`). */
export function isValidIsoDate(raw: string): boolean {
  return parseValidatedTimestampParts(raw)?.precision === "date";
}

/** Validate a strict ISO-8601 datetime with explicit offset (supports minute and second precision). */
export function isValidIsoDateTimeOffset(raw: string): boolean {
  return parseValidatedTimestampParts(raw)?.precision === "datetime";
}

/** Validate any `flexibleTimestamp` value (`YYYY`, `YYYY-MM`, `YYYY-MM-DD`, or ISO datetime with offset). */
export function isValidFlexibleTimestamp(raw: string): boolean {
  return parseValidatedTimestampParts(raw) !== undefined;
}

/** Strict ISO-8601 calendar date (`YYYY-MM-DD`, validates real calendar dates). */
export const isoDate = z.iso
  .date()
  .refine(isValidIsoDate, "Must be a valid ISO-8601 calendar date");

/** Strict ISO-8601 datetime requiring explicit timezone offset (`Z` or `±HH:MM`), supporting minute & second precision. */
export const isoDateTimeOffset = z.iso
  .datetime({ offset: true })
  .refine(
    isValidIsoDateTimeOffset,
    "Must be a valid ISO-8601 datetime with explicit timezone offset",
  );

/** Local wall-clock time in 24-hour `HH:MM` format (00:00–24:00 to allow end-of-day windows). */
export const hhmmTime = z
  .string()
  .regex(/^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/, "Must be 24-hour time HH:MM (00:00–24:00)");

/**
 * Flexible official timestamp preserving exact announced precision:
 * `YYYY`, `YYYY-MM`, `YYYY-MM-DD`, or full ISO-8601 datetime with explicit timezone offset.
 * Never strips timezone offsets or fabricates midnight timestamps.
 */
export const flexibleTimestamp = z.union([
  z.string().regex(/^\d{4}$/, "Year precision YYYY"),
  z.string().regex(/^\d{4}-(?:0[1-9]|1[0-2])$/, "Year-month precision YYYY-MM"),
  isoDate,
  isoDateTimeOffset,
]);

export const REF_KINDS = [
  "org",
  "family",
  "model",
  "provider",
  "service",
  "resource",
  "calendar",
  "benchmark",
  "result",
  "source",
  "vocab",
] as const;

export type RefKind = (typeof REF_KINDS)[number];

const MULTI_SEGMENT_REF_KINDS = new Set<RefKind>(["service", "result", "vocab"]);

/**
 * Builds a strict typed reference schema (`<kind>:<ns>/<id>` or `<kind>:<seg1>/<seg2>/<seg3>`)
 * with optional `#<fragment>` locator (e.g. `model:deepseek/v4.1-flash#snapshots/1214`,
 * `vocab:price-units/core/per-m-tokens`, `source:cn/state-council-holidays-2026#sec1`).
 */
export function refSchema<K extends RefKind>(kind: K) {
  const pattern = MULTI_SEGMENT_REF_KINDS.has(kind)
    ? new RegExp(
        `^${kind}:[a-z0-9][a-z0-9-]*/[a-z0-9][a-z0-9._-]*(?:/[a-z0-9][a-z0-9._-]*)?(?:#[A-Za-z0-9._:/-]+)?$`,
      )
    : new RegExp(`^${kind}:[a-z0-9][a-z0-9-]*/[a-z0-9][a-z0-9._-]*(?:#[A-Za-z0-9._:/-]+)?$`);
  return z.string().regex(pattern, `Must be a valid ${kind}: reference`);
}

/** Matches any valid typed entity reference across all 11 registry entity kinds. */
export const anyEntityRef = z
  .string()
  .regex(
    /^(?:(?:org|family|model|provider|resource|calendar|benchmark|source):[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9._-]*|(?:service|result|vocab):[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9._-]*(?:\/[a-z0-9][a-z0-9._-]*)?)(?:#[A-Za-z0-9._:/-]+)?$/,
    "Must be a valid typed entity reference (<kind>:<ns>/<id>[#<fragment>])",
  );

/** Either a reusable `source:<ns>/<key>[#<locator>]` ref or an inline HTTPS URL. */
export const sourceRefOrUrl = z.union([refSchema("source"), httpsUrl]);

/**
 * Mandatory bilingual text (`zh-CN` and `en` required simultaneously), allowing
 * additional BCP 47 language keys to be discovered automatically without schema edits.
 */
export const bilingualText = z
  .strictObject({
    "zh-CN": nonEmptyString,
    en: nonEmptyString,
  })
  .catchall(nonEmptyString);

/** Tri-state feature value: explicit true, explicit false (removes inherited), or "unknown" (suspends inheritance). */
export const featureValue = z.union([z.boolean(), z.literal("unknown")]);

/** Rich five-state feature classification from Spec §5.2. */
export const featureState = z.enum([
  "supported",
  "unsupported",
  "conditional",
  "unknown",
  "disputed",
]);

/** Structured feature entry supporting either concise `featureValue` or qualified state/conditions. */
export const featureEntrySchema = z.union([
  featureValue,
  z.strictObject({
    state: featureState,
    conditions: z.array(nonEmptyString).optional(),
    limits: nonEmptyString.optional(),
    scope: nonEmptyString.optional(),
    source: sourceRefOrUrl.optional(),
    note: nonEmptyString.optional(),
  }),
]);

/**
 * Set patch for inherited list capabilities (`add`, `remove`, or `replace`).
 * An empty array never silently deletes inherited values; use `remove` or `replace` explicitly.
 */
export const setPatch = z
  .strictObject({
    add: z.array(nonEmptyString).optional(),
    remove: z.array(nonEmptyString).optional(),
    replace: z.array(nonEmptyString).optional(),
  })
  .refine(
    (v) => v.add !== undefined || v.remove !== undefined || v.replace !== undefined,
    "setPatch must specify at least one of 'add', 'remove', or 'replace'",
  )
  .refine(
    (v) => !(v.replace !== undefined && (v.add !== undefined || v.remove !== undefined)),
    "setPatch cannot combine 'replace' with 'add' or 'remove'",
  );

/** RFC 6901 JSON Pointer starting with `/`. */
export const jsonPointer = z
  .string()
  .regex(/^\/.*/, "Must be an RFC 6901 JSON Pointer starting with '/'");

/** Primary-source evidence entry attached to a specific JSON Pointer. */
export const evidenceItem = z.union([
  refSchema("source"),
  httpsUrl,
  z.strictObject({
    source: sourceRefOrUrl,
    locator: nonEmptyString.optional(),
    publisher: z.union([refSchema("org"), refSchema("provider")]).optional(),
    publishedAt: flexibleTimestamp.optional(),
    observedAt: flexibleTimestamp.optional(),
    checkedAt: flexibleTimestamp.optional(),
    statusText: nonEmptyString.optional(),
    excerpt: nonEmptyString.optional(),
    contentHash: nonEmptyString.optional(),
    note: nonEmptyString.optional(),
  }),
]);

/**
 * Map from RFC 6901 JSON Pointer (starting with `/`) to one or more primary-source evidence entries.
 * Child pointers override parent pointers independently without falling back on authority failure.
 */
export const evidencePointerMap = z.record(
  z.string().regex(/^\/.*/),
  z.union([evidenceItem, z.array(evidenceItem).min(1)]),
);

/** Source material kind following Spec §4.1 evidence hierarchy and locked `source` interface. */
export const sourceKindEnum = z.enum([
  "press_release",
  "official_blog",
  "api_changelog",
  "api_docs",
  "pricing_page",
  "model_card",
  "official_social",
  "benchmark_paper",
  "brand_guide",
  "government_notice",
  "third_party",
]);

/** Arbitrary JSON value (used for immutable history patch oldValue/newValue). */
export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

export const jsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number().finite(),
    z.boolean(),
    z.null(),
    z.array(jsonValueSchema),
    z.record(z.string(), jsonValueSchema),
  ]),
);

/**
 * Helper attaching bilingual description metadata from SCHEMA_FIELD_DOCS directly onto
 * Zod schemas so generated JSON Schema Draft 2020-12 files carry editor hover docs.
 */
export function docField<T extends z.ZodType>(
  schemaName: keyof typeof SCHEMA_FIELD_DOCS,
  fieldKey: string,
  schema: T,
): T {
  const entry = SCHEMA_FIELD_DOCS[schemaName].fields[fieldKey];
  if (!entry) {
    return schema;
  }
  return schema.describe(`${entry.zh} | ${entry.en} [${entry.ruleId}]`);
}
