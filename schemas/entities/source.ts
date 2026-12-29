import { z } from "zod";
import {
  docField,
  flexibleTimestamp,
  httpsUrl,
  nonEmptyString,
  refSchema,
  sourceKindEnum,
} from "../primitives.ts";

/**
 * Reusable primary source record (`sources/<ns>/<key>.jsonc`).
 * Preserves the exact locked Wave-1A shared interface verbatim.
 */
export const sourceSchema = z
  .strictObject({
    id: docField("source", "id", refSchema("source")),
    url: docField("source", "url", httpsUrl),
    kind: docField("source", "kind", sourceKindEnum),
    publisher: docField(
      "source",
      "publisher",
      z.union([refSchema("org"), refSchema("provider")]),
    ).optional(),
    title: docField("source", "title", nonEmptyString),
    publishedAt: docField("source", "publishedAt", flexibleTimestamp).optional(),
    retrievedAt: docField("source", "retrievedAt", flexibleTimestamp),
    contentHash: docField("source", "contentHash", nonEmptyString).optional(),
    authorityScope: docField("source", "authorityScope", z.array(nonEmptyString)).optional(),
    excerpt: docField("source", "excerpt", nonEmptyString).optional(),
    revision: docField("source", "revision", nonEmptyString).optional(),
    language: docField("source", "language", nonEmptyString).optional(),
    accountHandle: docField("source", "accountHandle", nonEmptyString).optional(),
    archiveUrl: docField("source", "archiveUrl", httpsUrl).optional(),
    license: docField("source", "license", nonEmptyString).optional(),
    notes: docField("source", "notes", nonEmptyString).optional(),
  })
  .meta({
    id: "https://cch-hq.github.io/model-registry/schemas/source.schema.json",
    title: "Model Registry Primary Source",
    description:
      "Reusable primary source citation with authority scope, publication precision, and retrieval audit metadata.",
  });

export type SourceInput = z.input<typeof sourceSchema>;
export type Source = z.infer<typeof sourceSchema>;
