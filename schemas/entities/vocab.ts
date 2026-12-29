import { z } from "zod";
import {
  bilingualText,
  docField,
  evidencePointerMap,
  nonEmptyString,
  refSchema,
} from "../primitives.ts";

/**
 * Open vocabulary term schema (`vocab/<domain>/<ns>/<key>.jsonc`).
 * Preserves the exact locked Wave-1A shared interface verbatim.
 */
export const vocabSchema = z
  .strictObject({
    domain: docField("vocab", "domain", nonEmptyString),
    key: docField(
      "vocab",
      "key",
      z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "Must be a lowercase kebab-case key"),
    ),
    code: docField("vocab", "code", nonEmptyString),
    name: docField("vocab", "name", bilingualText),
    definition: docField("vocab", "definition", bilingualText),
    examples: docField("vocab", "examples", z.array(nonEmptyString)),
    parent: docField("vocab", "parent", refSchema("vocab")).optional(),
    applicableDomains: docField("vocab", "applicableDomains", z.array(nonEmptyString)).optional(),
    dimension: docField("vocab", "dimension", nonEmptyString).optional(),
    denominator: docField("vocab", "denominator", nonEmptyString).optional(),
    deprecated: docField("vocab", "deprecated", z.boolean()).optional(),
    sources: docField("vocab", "sources", z.array(nonEmptyString)).optional(),
    aliases: docField("vocab", "aliases", z.array(nonEmptyString)).optional(),
    evidence: docField("vocab", "evidence", evidencePointerMap).optional(),
    notes: docField("vocab", "notes", nonEmptyString).optional(),
  })
  .meta({
    id: "https://cch-hq.github.io/model-registry/schemas/vocab.schema.json",
    title: "Model Registry Vocabulary Term",
    description:
      "Open vocabulary term definition for units, tasks, modalities, features, protocols, triggers, charge keys, channels, and metrics.",
  });

export type VocabInput = z.input<typeof vocabSchema>;
export type Vocab = z.infer<typeof vocabSchema>;
