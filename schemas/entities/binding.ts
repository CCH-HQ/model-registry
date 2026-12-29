import { z } from "zod";
import {
  docField,
  evidencePointerMap,
  flexibleTimestamp,
  nonEmptyString,
  refSchema,
  sourceRefOrUrl,
} from "../primitives.ts";

const bindingEffectiveSchema = z.strictObject({
  from: flexibleTimestamp.optional(),
  until: flexibleTimestamp.optional(),
  transitionNote: nonEmptyString.optional(),
});

const bindingShape = {
  callId: nonEmptyString,
  service: refSchema("service").optional(),
  aliasKind: z
    .enum(["canonical", "rolling", "pinned", "legacy", "service_tier", "opaque"])
    .optional(),
  target: refSchema("model").optional(),
  targetState: z.enum(["verified", "model_only", "undisclosed", "unverified", "disputed"]),
  protocol: nonEmptyString.optional(),
  endpoint: nonEmptyString.optional(),
  accessRegion: nonEmptyString.optional(),
  processingScope: nonEmptyString.optional(),
  serviceTier: nonEmptyString.optional(),
  requestConditions: z.record(nonEmptyString, nonEmptyString).optional(),
  effective: bindingEffectiveSchema.optional(),
  observedAt: flexibleTimestamp.optional(),
  checkedAt: flexibleTimestamp.optional(),
  status: z.enum(["active", "deprecated", "retired", "unknown"]).optional(),
  pricingStatus: z.enum(["published", "unpriced", "inquiry_only", "free_preview"]).optional(),
  offers: z.array(nonEmptyString).optional(),
  sources: z.array(sourceRefOrUrl).optional(),
  evidence: evidencePointerMap.optional(),
  notes: nonEmptyString.optional(),
};

/** Inline binding entry embedded under `service.jsonc#bindings/<key>`. */
export const bindingInlineSchema = z
  .strictObject(bindingShape)
  .refine(
    (v) =>
      !((v.targetState === "verified" || v.targetState === "model_only") && v.target === undefined),
    {
      message: "target must be set when targetState is 'verified' or 'model_only'",
      path: ["target"],
    },
  );

/**
 * Standalone API call-ID binding schema (`providers/<ns>/<id>/services/<key>/bindings/<key>.jsonc`).
 * Preserves verbatim call IDs and separates opaque/unverified targets from verified model/snapshot targets (Spec §3.1 & §3.4).
 */
export const bindingSchema = z
  .strictObject({
    callId: docField("binding", "callId", bindingShape.callId),
    service: docField("binding", "service", refSchema("service")).optional(),
    aliasKind: docField("binding", "aliasKind", bindingShape.aliasKind.unwrap()).optional(),
    target: docField("binding", "target", refSchema("model")).optional(),
    targetState: docField("binding", "targetState", bindingShape.targetState),
    protocol: docField("binding", "protocol", nonEmptyString).optional(),
    endpoint: docField("binding", "endpoint", nonEmptyString).optional(),
    accessRegion: docField("binding", "accessRegion", nonEmptyString).optional(),
    processingScope: docField("binding", "processingScope", nonEmptyString).optional(),
    serviceTier: docField("binding", "serviceTier", nonEmptyString).optional(),
    requestConditions: docField(
      "binding",
      "requestConditions",
      z.record(nonEmptyString, nonEmptyString),
    ).optional(),
    effective: docField("binding", "effective", bindingEffectiveSchema).optional(),
    observedAt: docField("binding", "observedAt", flexibleTimestamp).optional(),
    checkedAt: docField("binding", "checkedAt", flexibleTimestamp).optional(),
    status: docField(
      "binding",
      "status",
      z.enum(["active", "deprecated", "retired", "unknown"]),
    ).optional(),
    pricingStatus: docField(
      "binding",
      "pricingStatus",
      z.enum(["published", "unpriced", "inquiry_only", "free_preview"]),
    ).optional(),
    offers: docField("binding", "offers", z.array(nonEmptyString)).optional(),
    sources: docField("binding", "sources", z.array(sourceRefOrUrl)).optional(),
    evidence: docField("binding", "evidence", evidencePointerMap).optional(),
    notes: docField("binding", "notes", nonEmptyString).optional(),
  })
  .refine(
    (v) =>
      !((v.targetState === "verified" || v.targetState === "model_only") && v.target === undefined),
    {
      message: "target must be set when targetState is 'verified' or 'model_only'",
      path: ["target"],
    },
  )
  .meta({
    id: "https://cch-hq.github.io/model-registry/schemas/binding.schema.json",
    title: "Model Registry Call-ID Binding",
    description:
      "Scoped mapping from a verbatim provider call ID to a public model, fixed snapshot, or undisclosed/unverified backend.",
  });

export type BindingInput = z.input<typeof bindingSchema>;
export type Binding = z.infer<typeof bindingSchema>;
