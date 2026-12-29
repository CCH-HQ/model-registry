import { createHash } from "node:crypto";
import type {
  Benchmark,
  Binding,
  Calendar,
  Coverage,
  Event,
  Family,
  History,
  Icon,
  Model,
  Org,
  Provider,
  Resource,
  Result,
  SchemaName,
  Service,
  Snapshot,
  Source,
  Tariff,
  TrustPolicy,
  Vocab,
} from "../schemas/index.ts";
import { findPointerLocation } from "../schemas/jsonc.ts";
import {
  daysInMonth,
  parseValidatedTimestampParts,
  type TimestampPrecision,
} from "../schemas/primitives.ts";

export type { TimestampPrecision };

export type RuleSeverity = "error" | "warning";

export interface RuleDiagnostic {
  ruleId: string;
  severity: RuleSeverity;
  file: string;
  line?: number;
  column?: number;
  pointer?: string;
  message: string;
  fix?: string;
}

export interface LoadedRecord<T = unknown> {
  id: string;
  kind: SchemaName;
  /** Repo-relative POSIX path (e.g. `models/deepseek/deepseek-v4/model.jsonc`). */
  file: string;
  /** Absolute filesystem path. */
  absPath: string;
  /** Original raw JSONC file contents for line/column lookup. */
  raw: string;
  data: T;
  /** Parent entity ID for scoped sidecars/inlines (e.g. snapshot's model ID). */
  parentId?: string;
  /** Local key inside parent scope (e.g. snapshot key, binding key, offer key, event key). */
  localKey?: string;
  /** True when synthesized from an inline map (e.g. `model.snapshots[k]`, `service.bindings[k]`). */
  inline?: boolean;
}

export interface RegistryCatalog {
  rootDir: string;
  orgs: Map<string, LoadedRecord<Org>>;
  families: Map<string, LoadedRecord<Family>>;
  models: Map<string, LoadedRecord<Model>>;
  snapshots: Map<string, LoadedRecord<Snapshot>>;
  providers: Map<string, LoadedRecord<Provider>>;
  services: Map<string, LoadedRecord<Service>>;
  bindings: Map<string, LoadedRecord<Binding>>;
  tariffs: Map<string, LoadedRecord<Tariff>>;
  resources: Map<string, LoadedRecord<Resource>>;
  calendars: Map<string, LoadedRecord<Calendar>>;
  benchmarks: Map<string, LoadedRecord<Benchmark>>;
  results: Map<string, LoadedRecord<Result>>;
  sources: Map<string, LoadedRecord<Source>>;
  events: Map<string, LoadedRecord<Event>>;
  icons: Map<string, LoadedRecord<Icon>>;
  vocabs: Map<string, LoadedRecord<Vocab>>;
  histories: Map<string, LoadedRecord<History>>;
  /** Strictly isolated from entity discovery maps per Spec §2.3. */
  coverages: Map<string, LoadedRecord<Coverage>>;
  trustPolicy?: LoadedRecord<TrustPolicy>;
  /** All entity records (excludes `coverage` and `trust-policy`). */
  allRecords: Map<string, LoadedRecord<unknown>>;
  /** Repo-relative file path -> canonical record IDs defined in that file. */
  fileToIds: Map<string, string[]>;
  /** Canonical record ID -> repo-relative file path. */
  idToFile: Map<string, string>;
  /** Record ID -> set of canonical target IDs it references. */
  forwardDeps: Map<string, Set<string>>;
  /** Canonical target ID -> set of record IDs that reference it. */
  reverseDeps: Map<string, Set<string>>;
  /** Load-time diagnostics (JSONC, Zod schema, duplicate IDs, inline/sidecar conflicts, refs). */
  diagnostics: RuleDiagnostic[];
}

export interface LoadRegistryOptions {
  /** Skip loading coverage manifests (still kept isolated when loaded). */
  includeCoverage?: boolean;
}

/**
 * Decode an RFC 6901 JSON Pointer into unescaped path segments.
 * Per RFC 6901 §5:
 * - `""` refers to the whole document (`[]`).
 * - `"/"` refers to the member whose key is the empty string `""` (`[""]`).
 */
export function splitJsonPointer(pointer: string): string[] {
  if (pointer === "") {
    return [];
  }
  const normalized = pointer.startsWith("/") ? pointer.slice(1) : pointer;
  return normalized.split("/").map((seg) => seg.replace(/~1/g, "/").replace(/~0/g, "~"));
}

/**
 * Encode path segments into an RFC 6901 JSON Pointer.
 * `[]` encodes to `""` (document root); `[""]` encodes to `"/"` (empty-string member key).
 */
export function encodeJsonPointer(segments: readonly (string | number)[]): string {
  if (segments.length === 0) {
    return "";
  }
  return `/${segments
    .map((seg) => String(seg).replace(/~/g, "~0").replace(/\//g, "~1"))
    .join("/")}`;
}

export interface PointerLookupResult {
  found: boolean;
  value: unknown;
}

/** Resolve an RFC 6901 JSON Pointer against an arbitrary JSON value. */
export function getByJsonPointer(root: unknown, pointer: string): PointerLookupResult {
  if (pointer === "") {
    return { found: true, value: root };
  }
  const segments = splitJsonPointer(pointer);
  let cur: unknown = root;
  for (const seg of segments) {
    if (cur === null || typeof cur !== "object") {
      return { found: false, value: undefined };
    }
    if (Array.isArray(cur)) {
      if (!/^(0|[1-9]\d*)$/.test(seg)) {
        return { found: false, value: undefined };
      }
      const idx = Number(seg);
      if (idx < 0 || idx >= cur.length) {
        return { found: false, value: undefined };
      }
      cur = cur[idx];
    } else {
      const rec = cur as Record<string, unknown>;
      if (!Object.hasOwn(rec, seg)) {
        return { found: false, value: undefined };
      }
      cur = rec[seg];
    }
  }
  return { found: true, value: cur };
}

/** Deep-clone a JSON-compatible value cleanly without mutating inputs. */
export function deepCloneJson<T>(value: T): T {
  return structuredClone(value);
}

/** Set a value at an RFC 6901 JSON Pointer on a cloned copy of `root`. */
export function setByJsonPointer(
  root: unknown,
  pointer: string,
  newValue: unknown,
  op: "add" | "replace",
): unknown {
  if (pointer === "") {
    return deepCloneJson(newValue);
  }
  const cloned = root === undefined ? {} : deepCloneJson(root);
  const segments = splitJsonPointer(pointer);
  let cur: unknown = cloned;

  for (let i = 0; i < segments.length - 1; i++) {
    const seg = segments[i]!;
    const nextSeg = segments[i + 1]!;
    if (Array.isArray(cur)) {
      const idx = Number(seg);
      if (!Number.isInteger(idx) || idx < 0 || idx >= cur.length) {
        throw new Error(`Invalid array index '${seg}' at pointer '${pointer}'`);
      }
      cur = cur[idx];
    } else if (cur !== null && typeof cur === "object") {
      const rec = cur as Record<string, unknown>;
      if (rec[seg] === undefined || rec[seg] === null) {
        if (op === "replace") {
          throw new Error(`Missing intermediate path '${seg}' for replace at '${pointer}'`);
        }
        rec[seg] = nextSeg === "-" || /^(0|[1-9]\d*)$/.test(nextSeg) ? [] : {};
      }
      cur = rec[seg];
    } else {
      throw new Error(`Cannot traverse non-container at '${seg}' for pointer '${pointer}'`);
    }
  }

  const last = segments[segments.length - 1]!;
  if (Array.isArray(cur)) {
    if (last === "-") {
      if (op === "replace") {
        throw new Error(`Cannot replace '-' append target at pointer '${pointer}'`);
      }
      cur.push(deepCloneJson(newValue));
    } else if (/^(0|[1-9]\d*)$/.test(last)) {
      const idx = Number(last);
      if (op === "add") {
        if (idx < 0 || idx > cur.length) {
          throw new Error(`Array add index out of bounds at '${pointer}'`);
        }
        cur.splice(idx, 0, deepCloneJson(newValue));
      } else {
        if (idx < 0 || idx >= cur.length) {
          throw new Error(`Array replace index out of bounds at '${pointer}'`);
        }
        cur[idx] = deepCloneJson(newValue);
      }
    } else {
      throw new Error(`Invalid array token '${last}' at '${pointer}'`);
    }
  } else if (cur !== null && typeof cur === "object") {
    const rec = cur as Record<string, unknown>;
    if (op === "replace" && !Object.hasOwn(rec, last)) {
      throw new Error(`Cannot replace non-existent key '${last}' at '${pointer}'`);
    }
    rec[last] = deepCloneJson(newValue);
  } else {
    throw new Error(`Parent is not a container at '${pointer}'`);
  }

  return cloned;
}

/** Delete the target of an RFC 6901 JSON Pointer on a cloned copy of `root`. */
export function deleteByJsonPointer(root: unknown, pointer: string): unknown {
  if (pointer === "") {
    return undefined;
  }
  const cloned = deepCloneJson(root);
  const segments = splitJsonPointer(pointer);
  let cur: unknown = cloned;

  for (let i = 0; i < segments.length - 1; i++) {
    const seg = segments[i]!;
    if (Array.isArray(cur)) {
      const idx = Number(seg);
      if (!Number.isInteger(idx) || idx < 0 || idx >= cur.length) {
        throw new Error(`Invalid array index '${seg}' when removing '${pointer}'`);
      }
      cur = cur[idx];
    } else if (cur !== null && typeof cur === "object") {
      const rec = cur as Record<string, unknown>;
      if (!Object.hasOwn(rec, seg)) {
        throw new Error(`Missing path segment '${seg}' when removing '${pointer}'`);
      }
      cur = rec[seg];
    } else {
      throw new Error(`Cannot traverse non-container at '${seg}' when removing '${pointer}'`);
    }
  }

  const last = segments[segments.length - 1]!;
  if (Array.isArray(cur)) {
    const idx = Number(last);
    if (!Number.isInteger(idx) || idx < 0 || idx >= cur.length) {
      throw new Error(`Array remove index out of bounds at '${pointer}'`);
    }
    cur.splice(idx, 1);
  } else if (cur !== null && typeof cur === "object") {
    const rec = cur as Record<string, unknown>;
    if (!Object.hasOwn(rec, last)) {
      throw new Error(`Cannot remove missing key '${last}' at '${pointer}'`);
    }
    delete rec[last];
  } else {
    throw new Error(`Parent is not a container when removing '${pointer}'`);
  }
  return cloned;
}

/** Produce deterministic canonical JSON (recursively sorted object keys) for hashing & equality. */
export function canonicalizeJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalizeJson(item)).join(",")}]`;
  }
  const rec = value as Record<string, unknown>;
  const keys = Object.keys(rec)
    .filter((k) => rec[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalizeJson(rec[k])}`).join(",")}}`;
}

/** Compute lowercase SHA-256 hex digest of a UTF-8 string. */
export function sha256Hex(input: string): string {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

/** Deep structural equality on JSON values. */
export function deepJsonEqual(a: unknown, b: unknown): boolean {
  return canonicalizeJson(a) === canonicalizeJson(b);
}

export interface ParsedTimestamp {
  raw: string;
  precision: TimestampPrecision;
  /** Exact UTC epoch milliseconds when `precision === "datetime"`. */
  instantMs?: number;
  /** Calendar date parts when precision >= date (or year/month). */
  year: number;
  month?: number;
  day?: number;
  /** Earliest possible UTC instant for this date/period across all Earth timezones (UTC+14). */
  earliestPossibleMs: number;
  /** Latest possible UTC instant for this date/period across all Earth timezones (UTC-12). */
  latestPossibleMs: number;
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
 * Parse a `flexibleTimestamp` preserving its original precision without fabricating clock time.
 * Uses the shared calendar-valid parser from `schemas/primitives.ts` so schema & runtime parsing agree.
 */
export function parseFlexibleTimestamp(raw: string): ParsedTimestamp | undefined {
  const parts = parseValidatedTimestampParts(raw);
  if (!parts) {
    return undefined;
  }

  if (parts.precision === "datetime" && parts.instantMs !== undefined) {
    return {
      raw,
      precision: "datetime",
      instantMs: parts.instantMs,
      year: parts.year,
      month: parts.month,
      day: parts.day,
      earliestPossibleMs: parts.instantMs,
      latestPossibleMs: parts.instantMs,
    };
  }

  if (parts.precision === "date") {
    const month = parts.month!;
    const day = parts.day!;
    const utcStart = utcEpochMs(parts.year, month, day, 0, 0, 0, 0);
    const utcEnd = utcEpochMs(parts.year, month, day, 23, 59, 59, 999);
    // Across Earth timezones: UTC+14 starts 14h before UTC midnight; UTC-12 ends 12h after UTC end-of-day.
    return {
      raw,
      precision: "date",
      year: parts.year,
      month,
      day,
      earliestPossibleMs: utcStart - 14 * 3_600_000,
      latestPossibleMs: utcEnd + 12 * 3_600_000,
    };
  }

  if (parts.precision === "year_month") {
    const month = parts.month!;
    const lastDay = daysInMonth(parts.year, month);
    const utcStart = utcEpochMs(parts.year, month, 1, 0, 0, 0, 0);
    const utcEnd = utcEpochMs(parts.year, month, lastDay, 23, 59, 59, 999);
    return {
      raw,
      precision: "year_month",
      year: parts.year,
      month,
      earliestPossibleMs: utcStart - 14 * 3_600_000,
      latestPossibleMs: utcEnd + 12 * 3_600_000,
    };
  }

  const utcStart = utcEpochMs(parts.year, 1, 1, 0, 0, 0, 0);
  const utcEnd = utcEpochMs(parts.year, 12, 31, 23, 59, 59, 999);
  return {
    raw,
    precision: "year",
    year: parts.year,
    earliestPossibleMs: utcStart - 14 * 3_600_000,
    latestPossibleMs: utcEnd + 12 * 3_600_000,
  };
}

/**
 * Resolve a `flexibleTimestamp` to a deterministic UTC boundary timestamp (ms) using one shared
 * convention across lifecycle, history, and family queries:
 * - `datetime` -> exact UTC instant.
 * - `date` -> `00:00:00.000Z` (`"start"`) or `23:59:59.999Z` (`"end"`).
 * - `year_month` -> first day `00:00:00.000Z` (`"start"`) or last day `23:59:59.999Z` (`"end"`).
 * - `year` -> Jan 1 `00:00:00.000Z` (`"start"`) or Dec 31 `23:59:59.999Z` (`"end"`).
 */
export function resolveTimestampBoundaryMs(
  raw: string | undefined,
  bound: "start" | "end",
): number | undefined {
  if (!raw) {
    return undefined;
  }
  const parsed = parseFlexibleTimestamp(raw);
  if (!parsed) {
    return undefined;
  }
  if (parsed.precision === "datetime" && parsed.instantMs !== undefined) {
    return parsed.instantMs;
  }
  if (parsed.precision === "date") {
    const m = parsed.month ?? 1;
    const d = parsed.day ?? 1;
    return bound === "start"
      ? utcEpochMs(parsed.year, m, d, 0, 0, 0, 0)
      : utcEpochMs(parsed.year, m, d, 23, 59, 59, 999);
  }
  if (parsed.precision === "year_month") {
    const m = parsed.month ?? 1;
    const lastDay = daysInMonth(parsed.year, m);
    return bound === "start"
      ? utcEpochMs(parsed.year, m, 1, 0, 0, 0, 0)
      : utcEpochMs(parsed.year, m, lastDay, 23, 59, 59, 999);
  }
  return bound === "start"
    ? utcEpochMs(parsed.year, 1, 1, 0, 0, 0, 0)
    : utcEpochMs(parsed.year, 12, 31, 23, 59, 59, 999);
}

/** Check whether a string is a valid IANA timezone recognized by the runtime `Intl` database. */
export function isValidIanaTimeZone(timeZone: string): boolean {
  if (!timeZone || timeZone.trim().length === 0) {
    return false;
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone }).format(0);
    return true;
  } catch {
    return false;
  }
}

/**
 * Extract an IANA timezone identifier from a `timezoneNote` string (either exact like `"Asia/Shanghai"`
 * or embedded inside a note like `"End of day America/Los_Angeles (PT)"`).
 */
export function extractIanaTimeZone(note: string | undefined): string | undefined {
  if (!note) {
    return undefined;
  }
  const trimmed = note.trim();
  if (isValidIanaTimeZone(trimmed)) {
    return trimmed;
  }
  // Search for Area/Location or Area/Location/SubLocation tokens, or UTC / Etc/UTC
  const matches = trimmed.match(
    /\b(?:[A-Z][a-zA-Z0-9_+-]+\/[A-Za-z0-9_+-]+(?:\/[A-Za-z0-9_+-]+)?|UTC|GMT)\b/g,
  );
  if (!matches) {
    return undefined;
  }
  for (const candidate of matches) {
    if (isValidIanaTimeZone(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

export interface ZonedDateTimeParts {
  year: number;
  month: number;
  day: number;
  /** ISO weekday: 1 = Monday .. 7 = Sunday. */
  isoWeekday: number;
  hour: number;
  minute: number;
  second: number;
  /** `YYYY-MM-DD` in the target timezone. */
  localDate: string;
}

const WEEKDAY_MAP: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

/** Extract local calendar & clock parts for a UTC epoch timestamp in a given IANA timezone. */
export function getZonedDateTimeParts(epochMs: number, timeZone: string): ZonedDateTimeParts {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const parts = formatter.formatToParts(new Date(epochMs));
  const lookup: Record<string, string> = {};
  for (const p of parts) {
    lookup[p.type] = p.value;
  }
  const year = Number(lookup.year);
  const month = Number(lookup.month);
  const day = Number(lookup.day);
  const hour = Number(lookup.hour) % 24;
  const minute = Number(lookup.minute);
  const second = Number(lookup.second);
  const isoWeekday = WEEKDAY_MAP[lookup.weekday ?? ""] ?? 1;
  const localDate = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return { year, month, day, isoWeekday, hour, minute, second, localDate };
}

/**
 * Convert a local wall-clock datetime (`year, month, day, hour, minute, second[, millisecond]`)
 * in an IANA timezone into its UTC epoch milliseconds using iterative `Intl.DateTimeFormat` refinement.
 */
export function zonedLocalDateTimeToEpochMs(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone: string,
  millisecond = 0,
): number {
  const desiredUtcWall = utcEpochMs(year, month, day, hour, minute, second, 0);
  let guess = desiredUtcWall;
  for (let i = 0; i < 6; i++) {
    const actual = getZonedDateTimeParts(guess, timeZone);
    const actualUtcWall = utcEpochMs(
      actual.year,
      actual.month,
      actual.day,
      actual.hour,
      actual.minute,
      actual.second,
      0,
    );
    const diff = desiredUtcWall - actualUtcWall;
    if (diff === 0) {
      break;
    }
    guess += diff;
  }
  return guess + millisecond;
}

/** Helper to construct a `RuleDiagnostic` with accurate line/column derived from raw JSONC and pointer. */
export function makeDiagnostic(params: {
  ruleId: string;
  severity: RuleSeverity;
  file: string;
  raw?: string;
  pointer?: string;
  line?: number;
  column?: number;
  message: string;
  fix?: string;
}): RuleDiagnostic {
  let line = params.line;
  let column = params.column;
  if ((line === undefined || column === undefined) && params.raw && params.pointer !== undefined) {
    const segments = splitJsonPointer(params.pointer);
    const loc = findPointerLocation(params.raw, segments);
    if (loc) {
      line = loc.line;
      column = loc.column;
    }
  }
  const diag: RuleDiagnostic = {
    ruleId: params.ruleId,
    severity: params.severity,
    file: params.file,
    message: params.message,
  };
  if (line !== undefined) {
    diag.line = line;
  }
  if (column !== undefined) {
    diag.column = column;
  }
  if (params.pointer !== undefined) {
    diag.pointer = params.pointer;
  }
  if (params.fix !== undefined) {
    diag.fix = params.fix;
  }
  return diag;
}

/** Match a POSIX repo-relative file path against a glob pattern (`**`, `*`, `?`). */
export function matchGlobPath(filePath: string, pattern: string): boolean {
  const normFile = filePath.replace(/\\/g, "/").replace(/^\.\//, "");
  const normPattern = pattern.replace(/\\/g, "/").replace(/^\.\//, "");

  if (normPattern === "**" || normPattern === "*") {
    return true;
  }

  let regexStr = "^";
  let i = 0;
  while (i < normPattern.length) {
    const ch = normPattern[i]!;
    if (ch === "*") {
      if (normPattern[i + 1] === "*") {
        if (normPattern[i + 2] === "/") {
          regexStr += "(?:.*/)?";
          i += 3;
        } else {
          regexStr += ".*";
          i += 2;
        }
      } else {
        regexStr += "[^/]*";
        i += 1;
      }
    } else if (ch === "?") {
      regexStr += "[^/]";
      i += 1;
    } else if (/[.+^${}()|[\]\\]/.test(ch)) {
      regexStr += `\\${ch}`;
      i += 1;
    } else {
      regexStr += ch;
      i += 1;
    }
  }
  regexStr += "$";
  return new RegExp(regexStr).test(normFile);
}
