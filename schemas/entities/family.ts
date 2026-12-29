import { z } from "zod";
import {
  bilingualText,
  docField,
  evidencePointerMap,
  isoDate,
  nonEmptyString,
  refSchema,
  sourceRefOrUrl,
} from "../primitives.ts";

/**
 * Product family schema (`families/<ns>/<id>/family.jsonc`).
 * Forms an arbitrary-depth single-parent product-line tree with lateral relations and family pointers (Spec §3.2).
 */
export const familySchema = z
  .strictObject({
    name: docField("family", "name", nonEmptyString),
    publisher: docField("family", "publisher", refSchema("org")),
    parent: docField("family", "parent", refSchema("family")).optional(),
    description: docField("family", "description", bilingualText),
    positioning: docField("family", "positioning", z.array(nonEmptyString)).optional(),
    tags: docField("family", "tags", z.array(nonEmptyString)).optional(),
    relatedFamilies: docField(
      "family",
      "relatedFamilies",
      z.array(
        z.strictObject({
          family: refSchema("family"),
          relation: z.enum([
            "sibling",
            "lineage",
            "successor",
            "predecessor",
            "variant",
            "related",
          ]),
          note: nonEmptyString.optional(),
        }),
      ),
    ).optional(),
    pointerScope: docField("family", "pointerScope", z.enum(["subtree", "direct_only"])).optional(),
    orderingOverrides: docField(
      "family",
      "orderingOverrides",
      z.array(
        z.strictObject({
          earlier: refSchema("model"),
          later: refSchema("model"),
          source: sourceRefOrUrl,
          note: nonEmptyString.optional(),
        }),
      ),
    ).optional(),
    recommendations: docField(
      "family",
      "recommendations",
      z.array(
        z.strictObject({
          target: refSchema("model"),
          kind: z.enum(["official", "editorial"]),
          scope: nonEmptyString.optional(),
          rationale: bilingualText.optional(),
          source: sourceRefOrUrl,
          reviewedAt: isoDate,
        }),
      ),
    ).optional(),
    sources: docField("family", "sources", z.array(sourceRefOrUrl)).optional(),
    evidence: docField("family", "evidence", evidencePointerMap).optional(),
    notes: docField("family", "notes", nonEmptyString).optional(),
  })
  .meta({
    id: "https://cch-hq.github.io/model-registry/schemas/family.schema.json",
    title: "Model Registry Product Family",
    description:
      "Product family node in an arbitrary-depth single-parent tree with bilingual copy, lateral relations, and pointer rules.",
  });

export type FamilyInput = z.input<typeof familySchema>;
export type Family = z.infer<typeof familySchema>;
