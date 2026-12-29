import { z } from "zod";
import {
  bilingualText,
  docField,
  evidencePointerMap,
  featureEntrySchema,
  flexibleTimestamp,
  nonEmptyString,
  refSchema,
  sourceRefOrUrl,
} from "../primitives.ts";
import {
  descriptionBasisMapSchema,
  modalitiesSchema,
  modelLimitsSchema,
  parametersMapSchema,
  reasoningSchema,
} from "./shared.ts";

/** Inline snapshot payload embedded inside `model.jsonc#snapshots/<key>` (key comes from map key). */
export const snapshotInlineSchema = z.strictObject({
  officialName: nonEmptyString.optional(),
  revision: nonEmptyString.optional(),
  releasedAt: flexibleTimestamp,
  source: sourceRefOrUrl,
  predecessorSnapshot: z
    .strictObject({
      snapshot: nonEmptyString,
      revision: nonEmptyString.optional(),
    })
    .optional(),
  changes: bilingualText.optional(),
  description: bilingualText.optional(),
  descriptionBasis: descriptionBasisMapSchema.optional(),
  features: z.record(nonEmptyString, featureEntrySchema).optional(),
  limits: modelLimitsSchema.optional(),
  modalities: modalitiesSchema.optional(),
  reasoning: reasoningSchema.optional(),
  parameters: parametersMapSchema.optional(),
  knowledgeCutoff: flexibleTimestamp.optional(),
  evidence: evidencePointerMap.optional(),
  notes: nonEmptyString.optional(),
});

/**
 * Standalone model snapshot schema (`models/<ns>/<id>/snapshots/<key>.jsonc`).
 * Captures fixed dated revisions or weight drops belonging to a single public model (Spec §3.1 & §5.1).
 */
export const snapshotSchema = z
  .strictObject({
    key: docField("snapshot", "key", nonEmptyString),
    model: docField("snapshot", "model", refSchema("model")).optional(),
    officialName: docField("snapshot", "officialName", nonEmptyString).optional(),
    revision: docField("snapshot", "revision", nonEmptyString).optional(),
    releasedAt: docField("snapshot", "releasedAt", flexibleTimestamp),
    source: docField("snapshot", "source", sourceRefOrUrl),
    predecessorSnapshot: docField(
      "snapshot",
      "predecessorSnapshot",
      z.strictObject({
        snapshot: nonEmptyString,
        revision: nonEmptyString.optional(),
      }),
    ).optional(),
    changes: docField("snapshot", "changes", bilingualText).optional(),
    description: docField("snapshot", "description", bilingualText).optional(),
    descriptionBasis: docField(
      "snapshot",
      "descriptionBasis",
      descriptionBasisMapSchema,
    ).optional(),
    features: docField(
      "snapshot",
      "features",
      z.record(nonEmptyString, featureEntrySchema),
    ).optional(),
    limits: docField("snapshot", "limits", modelLimitsSchema).optional(),
    modalities: docField("snapshot", "modalities", modalitiesSchema).optional(),
    reasoning: docField("snapshot", "reasoning", reasoningSchema).optional(),
    parameters: docField("snapshot", "parameters", parametersMapSchema).optional(),
    knowledgeCutoff: docField("snapshot", "knowledgeCutoff", flexibleTimestamp).optional(),
    evidence: docField("snapshot", "evidence", evidencePointerMap).optional(),
    notes: docField("snapshot", "notes", nonEmptyString).optional(),
  })
  .meta({
    id: "https://cch-hq.github.io/model-registry/schemas/snapshot.schema.json",
    title: "Model Registry Internal Snapshot",
    description:
      "Fixed dated revision or weight update owned by a public model without inflating the public model count.",
  });

export type SnapshotInput = z.input<typeof snapshotSchema>;
export type Snapshot = z.infer<typeof snapshotSchema>;
