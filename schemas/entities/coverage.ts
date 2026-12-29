import { z } from "zod";
import {
  docField,
  evidencePointerMap,
  flexibleTimestamp,
  httpsUrl,
  isoDate,
  nonEmptyString,
  refSchema,
  sourceRefOrUrl,
} from "../primitives.ts";

const officialCatalogSchema = z.strictObject({
  url: httpsUrl,
  kind: z.enum(["models_docs", "pricing_page", "api_models_list", "release_notes", "model_hub"]),
  label: nonEmptyString.optional(),
  checkedAt: flexibleTimestamp,
});

const coverageModelEntrySchema = z
  .strictObject({
    officialName: nonEmptyString,
    callId: nonEmptyString.optional(),
    modelRef: refSchema("model").optional(),
    status: z.enum(["covered", "excluded", "pending", "alias_of_covered", "retired_historical"]),
    reason: nonEmptyString.optional(),
    ownerNote: nonEmptyString.optional(),
  })
  .refine((v) => !(v.status === "covered" && v.modelRef === undefined), {
    message: "modelRef is required when coverage model status is 'covered'",
    path: ["modelRef"],
  })
  .refine((v) => !(v.status === "excluded" && v.reason === undefined), {
    message: "reason is required when coverage model status is 'excluded'",
    path: ["reason"],
  });

const coveragePricingEntrySchema = z
  .strictObject({
    unit: nonEmptyString,
    serviceRef: refSchema("service").optional(),
    tariffOffer: nonEmptyString.optional(),
    status: z.enum(["covered", "excluded", "pending", "inquiry_only", "unpriced"]),
    reason: nonEmptyString.optional(),
  })
  .refine((v) => !(v.status === "excluded" && v.reason === undefined), {
    message: "reason is required when coverage pricing unit status is 'excluded'",
    path: ["reason"],
  });

const coveragePendingItemSchema = z.strictObject({
  kind: z.enum(["model", "pricing", "benchmark", "icon", "retirement", "other"]),
  subject: nonEmptyString,
  reason: nonEmptyString,
  source: sourceRefOrUrl.optional(),
});

/**
 * Per-lab official catalog coverage manifest (`coverage/<ns>/<lab>.jsonc`).
 * Tracks every model and pricing unit from official catalogs as covered, excluded (with reason), or pending (Spec §10).
 */
export const coverageSchema = z
  .strictObject({
    lab: docField("coverage", "lab", refSchema("org")),
    group: docField(
      "coverage",
      "group",
      z.enum(["intl_frontier", "cn_frontier", "open_weights", "vertical", "community"]),
    ),
    baselineDate: docField("coverage", "baselineDate", isoDate),
    catalogRevision: docField("coverage", "catalogRevision", nonEmptyString).optional(),
    scope: docField(
      "coverage",
      "scope",
      z.strictObject({
        includeRetired: z.boolean().optional(),
        includeOpenWeightsOnly: z.boolean().optional(),
        includePreview: z.boolean().optional(),
        regions: z.array(nonEmptyString).optional(),
        notes: nonEmptyString.optional(),
      }),
    ),
    officialCatalogs: docField(
      "coverage",
      "officialCatalogs",
      z.array(officialCatalogSchema).min(1),
    ),
    models: docField("coverage", "models", z.array(coverageModelEntrySchema)),
    pricingUnits: docField("coverage", "pricingUnits", z.array(coveragePricingEntrySchema)),
    pendingItems: docField(
      "coverage",
      "pendingItems",
      z.array(coveragePendingItemSchema),
    ).optional(),
    evidence: docField("coverage", "evidence", evidencePointerMap).optional(),
    notes: docField("coverage", "notes", nonEmptyString).optional(),
  })
  .meta({
    id: "https://cch-hq.github.io/model-registry/schemas/coverage.schema.json",
    title: "Model Registry Lab Coverage Manifest",
    description:
      "Per-lab completeness audit reconciling every official catalog model and pricing unit into covered, excluded (with rationale), or pending.",
  });

export type CoverageInput = z.input<typeof coverageSchema>;
export type Coverage = z.infer<typeof coverageSchema>;
