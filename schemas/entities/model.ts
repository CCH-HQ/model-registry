import { z } from "zod";
import {
  bilingualText,
  docField,
  evidencePointerMap,
  featureEntrySchema,
  featureValue,
  flexibleTimestamp,
  httpsUrl,
  nonEmptyString,
  positiveInt,
  refSchema,
  setPatch,
  sourceKindEnum,
  sourceRefOrUrl,
} from "../primitives.ts";
import {
  descriptionBasisMapSchema,
  modalitiesSchema,
  modelLimitsSchema,
  parametersMapSchema,
  reasoningSchema,
} from "./shared.ts";
import { snapshotInlineSchema } from "./snapshot.ts";

const pinnedPredecessorSchema = z.strictObject({
  from: refSchema("model"),
  revision: nonEmptyString,
  fields: z.array(nonEmptyString).min(1).optional(),
  priority: positiveInt.optional(),
});

const releaseInfoSchema = z
  .strictObject({
    date: flexibleTimestamp.optional(),
    dateStatus: z.enum(["confirmed", "pending"]).optional(),
    source: sourceRefOrUrl,
    sourceKind: sourceKindEnum.optional(),
    timezoneNote: nonEmptyString.optional(),
    earlierSignals: z
      .array(
        z.strictObject({
          date: flexibleTimestamp,
          source: sourceRefOrUrl,
          sourceKind: sourceKindEnum.optional(),
          note: nonEmptyString.optional(),
        }),
      )
      .optional(),
  })
  .refine(
    (v) => v.date !== undefined || v.dateStatus === "pending",
    "release must provide either 'date' or set dateStatus to 'pending'",
  );

const derivedFromEntrySchema = z.strictObject({
  baseModel: refSchema("model"),
  method: nonEmptyString,
  author: refSchema("org").optional(),
  modelCard: httpsUrl,
  weightsUrl: httpsUrl.optional(),
  license: nonEmptyString,
  quantization: nonEmptyString.optional(),
  note: nonEmptyString.optional(),
});

const parameterCountSchema = z.strictObject({
  raw: nonEmptyString,
  exact: positiveInt.optional(),
  approximate: z.boolean().optional(),
  unit: nonEmptyString.optional(),
});

const architectureSchema = z.strictObject({
  kind: nonEmptyString.optional(),
  openWeights: featureValue.optional(),
  license: nonEmptyString.optional(),
  weightsUrl: httpsUrl.optional(),
  modelCardUrl: httpsUrl.optional(),
  parameters: z
    .strictObject({
      total: parameterCountSchema.optional(),
      activePerToken: parameterCountSchema.optional(),
    })
    .optional(),
  knowledgeCutoff: flexibleTimestamp.optional(),
});

const safetyEvaluationSchema = z.strictObject({
  framework: nonEmptyString,
  version: nonEmptyString,
  domain: nonEmptyString,
  rating: nonEmptyString,
  evaluator: z.union([refSchema("org"), nonEmptyString]),
  modelConfig: nonEmptyString.optional(),
  source: sourceRefOrUrl,
});

/**
 * Public AI model schema (`models/<ns>/<id>/model.jsonc`).
 * Supports all AI model types (LLM, multimodal, embedding, image/video/audio, rerank, OCR, etc.)
 * without forcing text token limits on non-text models (Spec §2–§8).
 */
export const modelSchema = z
  .strictObject({
    name: docField("model", "name", nonEmptyString),
    family: docField("model", "family", refSchema("family")),
    publisher: docField("model", "publisher", refSchema("org")).optional(),
    revision: docField("model", "revision", nonEmptyString).optional(),
    tasks: docField("model", "tasks", z.array(nonEmptyString).min(1)).optional(),
    positioning: docField("model", "positioning", z.array(nonEmptyString)).optional(),
    stage: docField(
      "model",
      "stage",
      z.enum(["ga", "preview", "experimental", "research", "open_weights_only"]),
    ).optional(),
    release: docField("model", "release", releaseInfoSchema),
    inherits: docField(
      "model",
      "inherits",
      z.union([
        pinnedPredecessorSchema,
        z.array(pinnedPredecessorSchema).min(1),
        z.strictObject({
          predecessors: z.array(pinnedPredecessorSchema).min(1),
          fieldPriority: z.record(nonEmptyString, refSchema("model")).optional(),
        }),
      ]),
    ).optional(),
    derivedFrom: docField(
      "model",
      "derivedFrom",
      z.array(derivedFromEntrySchema).min(1),
    ).optional(),
    architecture: docField("model", "architecture", architectureSchema).optional(),
    limits: docField("model", "limits", modelLimitsSchema).optional(),
    modalities: docField("model", "modalities", modalitiesSchema).optional(),
    reasoning: docField("model", "reasoning", reasoningSchema).optional(),
    features: docField(
      "model",
      "features",
      z.record(nonEmptyString, featureEntrySchema),
    ).optional(),
    parameters: docField("model", "parameters", parametersMapSchema).optional(),
    safetyEvaluations: docField(
      "model",
      "safetyEvaluations",
      z.array(safetyEvaluationSchema),
    ).optional(),
    setPatches: docField("model", "setPatches", z.record(nonEmptyString, setPatch)).optional(),
    snapshots: docField(
      "model",
      "snapshots",
      z.record(nonEmptyString, snapshotInlineSchema),
    ).optional(),
    description: docField("model", "description", bilingualText),
    descriptionBasis: docField("model", "descriptionBasis", descriptionBasisMapSchema).optional(),
    docsUrl: docField("model", "docsUrl", httpsUrl).optional(),
    tags: docField("model", "tags", z.array(nonEmptyString)).optional(),
    sources: docField("model", "sources", z.array(sourceRefOrUrl)).optional(),
    evidence: docField("model", "evidence", evidencePointerMap).optional(),
    notes: docField("model", "notes", nonEmptyString).optional(),
  })
  .meta({
    id: "https://cch-hq.github.io/model-registry/schemas/model.schema.json",
    title: "Model Registry Public Model",
    description:
      "Canonical public AI model record supporting all tasks, pinned predecessor inheritance, community derivation, and mandatory bilingual descriptions.",
  });

export type ModelInput = z.input<typeof modelSchema>;
export type Model = z.infer<typeof modelSchema>;
