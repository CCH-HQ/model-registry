import { z } from "zod";
import {
  bilingualText,
  docField,
  evidencePointerMap,
  isoDate,
  nonEmptyString,
  refSchema,
} from "../primitives.ts";

const calendarDayEntrySchema = z.strictObject({
  date: isoDate,
  name: nonEmptyString,
  source: nonEmptyString.optional(),
});

/**
 * Work/holiday calendar schema (`calendars/<ns>/<id>.jsonc`).
 * Preserves the exact locked Wave-1A shared interface verbatim.
 */
export const calendarSchema = z
  .strictObject({
    id: docField("calendar", "id", refSchema("calendar")),
    name: docField("calendar", "name", bilingualText),
    timezone: docField("calendar", "timezone", nonEmptyString),
    coveredFrom: docField("calendar", "coveredFrom", isoDate),
    coveredThrough: docField("calendar", "coveredThrough", isoDate),
    statutoryHolidays: docField("calendar", "statutoryHolidays", z.array(calendarDayEntrySchema)),
    makeupWorkdays: docField("calendar", "makeupWorkdays", z.array(calendarDayEntrySchema)),
    sources: docField("calendar", "sources", z.array(nonEmptyString).min(1)),
    exceptions: docField(
      "calendar",
      "exceptions",
      z.array(
        z.strictObject({
          date: isoDate,
          kind: z.enum(["holiday", "workday", "half_day", "special"]),
          name: nonEmptyString,
          source: nonEmptyString.optional(),
          note: nonEmptyString.optional(),
        }),
      ),
    ).optional(),
    evidence: docField("calendar", "evidence", evidencePointerMap).optional(),
    notes: docField("calendar", "notes", nonEmptyString).optional(),
  })
  .refine((v) => v.coveredFrom <= v.coveredThrough, {
    message: "coveredFrom must be less than or equal to coveredThrough",
    path: ["coveredThrough"],
  })
  .meta({
    id: "https://cch-hq.github.io/model-registry/schemas/calendar.schema.json",
    title: "Model Registry Calendar",
    description:
      "Official holiday, makeup-workday, and timezone calendar governing peak/off-peak pricing schedules.",
  });

export type CalendarInput = z.input<typeof calendarSchema>;
export type Calendar = z.infer<typeof calendarSchema>;
