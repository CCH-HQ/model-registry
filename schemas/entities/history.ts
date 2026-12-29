import { z } from "zod";
import {
  docField,
  evidencePointerMap,
  flexibleTimestamp,
  isoDate,
  isoDateTimeOffset,
  nonEmptyString,
  refSchema,
  sourceRefOrUrl,
} from "../primitives.ts";

const historyEffectiveSchema = z.strictObject({
  kind: z.enum(["effective", "observed_snapshot"]),
  from: flexibleTimestamp.optional(),
  until: flexibleTimestamp.optional(),
  observedOn: isoDate.optional(),
});

const historyActorSchema = z.strictObject({
  id: nonEmptyString,
  role: z.enum(["maintainer", "trusted_agent", "community", "system"]),
  identity: nonEmptyString.optional(),
});

const historyPatchSchema = z.strictObject({
  op: z.enum(["add", "replace", "remove"]),
  path: z.string().regex(/^\/.*/, "Patch path must be a JSON Pointer starting with '/'"),
  oldValue: z.unknown().optional(),
  newValue: z.unknown().optional(),
  source: sourceRefOrUrl.optional(),
  note: nonEmptyString.optional(),
});

/**
 * Bitemporal append-only history log entry (`<entity>/history/<change-id>.jsonc`).
 * Separates valid/effective time from recorded/observed time and supports explicit supersession/retraction (Spec §4.3).
 */
export const historySchema = z
  .strictObject({
    changeId: docField("history", "changeId", nonEmptyString),
    subject: docField(
      "history",
      "subject",
      z.union([
        refSchema("org"),
        refSchema("family"),
        refSchema("model"),
        refSchema("provider"),
        refSchema("service"),
        refSchema("resource"),
        refSchema("calendar"),
        refSchema("benchmark"),
        refSchema("result"),
        refSchema("source"),
        refSchema("vocab"),
      ]),
    ),
    subjectPath: docField("history", "subjectPath", nonEmptyString),
    revision: docField("history", "revision", nonEmptyString),
    previousRevision: docField("history", "previousRevision", nonEmptyString).optional(),
    changeKind: docField(
      "history",
      "changeKind",
      z.enum([
        "initial_record",
        "fact_update",
        "effective_change",
        "correction",
        "retraction",
        "snapshot_added",
        "pricing_change",
        "lifecycle_event",
      ]),
    ),
    effective: docField("history", "effective", historyEffectiveSchema),
    recordedAt: docField("history", "recordedAt", isoDateTimeOffset),
    observedAt: docField("history", "observedAt", flexibleTimestamp).optional(),
    actor: docField("history", "actor", historyActorSchema),
    reason: docField("history", "reason", nonEmptyString),
    supersedes: docField("history", "supersedes", nonEmptyString).optional(),
    retracts: docField("history", "retracts", nonEmptyString).optional(),
    patches: docField("history", "patches", z.array(historyPatchSchema).min(1)),
    sources: docField("history", "sources", z.array(sourceRefOrUrl).min(1)),
    evidence: docField("history", "evidence", evidencePointerMap).optional(),
    notes: docField("history", "notes", nonEmptyString).optional(),
  })
  .meta({
    id: "https://cch-hq.github.io/model-registry/schemas/history.schema.json",
    title: "Model Registry Bitemporal History Record",
    description:
      "Append-only bitemporal change record separating effective time from observation/recording time with pointer patches and supersession/retraction links.",
  });

export type HistoryInput = z.input<typeof historySchema>;
export type History = z.infer<typeof historySchema>;
