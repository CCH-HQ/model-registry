import { z } from "zod";
import {
  bilingualText,
  docField,
  evidencePointerMap,
  featureValue,
  flexibleTimestamp,
  nonEmptyString,
  refSchema,
  sourceRefOrUrl,
} from "../primitives.ts";

const eventScopeSchema = z.strictObject({
  level: z.enum([
    "model_global",
    "snapshot",
    "service",
    "call_id",
    "region",
    "account_tier",
    "market",
  ]),
  service: refSchema("service").optional(),
  callId: nonEmptyString.optional(),
  accessRegion: nonEmptyString.optional(),
  processingScope: nonEmptyString.optional(),
  accountTier: nonEmptyString.optional(),
  market: nonEmptyString.optional(),
  note: nonEmptyString.optional(),
});

const retirementDetailsSchema = z
  .strictObject({
    date: flexibleTimestamp.optional(),
    retirementKind: z.enum(["hard", "tentative", "not_before", "pending"]),
    rawDateText: nonEmptyString.optional(),
    timezoneNote: nonEmptyString.optional(),
  })
  .refine(
    (v) =>
      !((v.retirementKind === "hard" || v.retirementKind === "not_before") && v.date === undefined),
    {
      message: "retirement.date is required when retirementKind is 'hard' or 'not_before'",
      path: ["date"],
    },
  )
  .refine((v) => !(v.retirementKind === "pending" && v.date !== undefined), {
    message: "retirement.date must be omitted when retirementKind is 'pending'",
    path: ["date"],
  });

const migrationDetailsSchema = z.strictObject({
  recommendedTarget: refSchema("model").optional(),
  callIdReplacement: nonEmptyString.optional(),
  compatible: featureValue.optional(),
  notes: bilingualText.optional(),
});

/**
 * Lifecycle & status event schema (`models/.../events/*.jsonc` or `providers/.../events/*.jsonc`).
 * Separates hard vs tentative vs not_before vs pending retirement dates and preserves verbatim source text (Spec §5.3).
 */
export const eventSchema = z
  .strictObject({
    kind: docField(
      "event",
      "kind",
      z.enum([
        "stage_change",
        "deprecation",
        "retirement_notice",
        "retirement_confirmed",
        "migration_update",
        "lifecycle_correction",
        "pricing_announcement",
        "binding_change",
      ]),
    ),
    subject: docField(
      "event",
      "subject",
      z.union([
        refSchema("model"),
        refSchema("service"),
        refSchema("provider"),
        refSchema("family"),
      ]),
    ),
    scope: docField("event", "scope", eventScopeSchema),
    authority: docField(
      "event",
      "authority",
      z.enum([
        "vendor_official",
        "provider_official",
        "upstream_notice",
        "official_social",
        "third_party_report",
      ]),
    ),
    announcedAt: docField("event", "announcedAt", flexibleTimestamp),
    checkedAt: docField("event", "checkedAt", flexibleTimestamp),
    source: docField("event", "source", sourceRefOrUrl),
    locator: docField("event", "locator", nonEmptyString),
    rawStatusText: docField("event", "rawStatusText", nonEmptyString),
    newStage: docField(
      "event",
      "newStage",
      z.enum(["ga", "preview", "experimental", "deprecated", "retired", "open_weights_only"]),
    ).optional(),
    retirement: docField("event", "retirement", retirementDetailsSchema).optional(),
    migration: docField("event", "migration", migrationDetailsSchema).optional(),
    supersedes: docField("event", "supersedes", nonEmptyString).optional(),
    retracts: docField("event", "retracts", nonEmptyString).optional(),
    effectiveFrom: docField("event", "effectiveFrom", flexibleTimestamp).optional(),
    evidence: docField("event", "evidence", evidencePointerMap).optional(),
    notes: docField("event", "notes", nonEmptyString).optional(),
  })
  .meta({
    id: "https://cch-hq.github.io/model-registry/schemas/event.schema.json",
    title: "Model Registry Lifecycle Event",
    description:
      "Scoped deprecation, retirement, stage-change, or migration announcement separating hard vs tentative/not-before/pending dates.",
  });

export type EventInput = z.input<typeof eventSchema>;
export type Event = z.infer<typeof eventSchema>;
