import { z } from "zod";
import {
  bilingualText,
  docField,
  evidencePointerMap,
  nonEmptyString,
  refSchema,
  sourceRefOrUrl,
} from "../primitives.ts";
import { quotesMapSchema } from "./shared.ts";

/**
 * Independently metered platform resource or built-in tool (`resources/<ns>/<id>.jsonc`).
 * Captures server-side tools (web search, code interpreter, file search, container, storage, fine-tuning) (Spec §6.4).
 */
export const resourceSchema = z
  .strictObject({
    name: docField("resource", "name", nonEmptyString),
    owner: docField("resource", "owner", z.union([refSchema("org"), refSchema("provider")])),
    category: docField(
      "resource",
      "category",
      z.enum([
        "builtin_tool",
        "container_runtime",
        "storage_cache",
        "media_pipeline",
        "search_grounding",
        "fine_tuning",
        "deployment_compute",
        "other",
      ]),
    ),
    description: docField("resource", "description", bilingualText),
    meter: docField("resource", "meter", nonEmptyString),
    invocationModes: docField(
      "resource",
      "invocationModes",
      z.array(nonEmptyString).min(1),
    ).optional(),
    applicableModels: docField(
      "resource",
      "applicableModels",
      z.array(refSchema("model")),
    ).optional(),
    applicableServices: docField(
      "resource",
      "applicableServices",
      z.array(refSchema("service")),
    ).optional(),
    quotes: docField("resource", "quotes", quotesMapSchema).optional(),
    sources: docField("resource", "sources", z.array(sourceRefOrUrl).min(1)),
    evidence: docField("resource", "evidence", evidencePointerMap).optional(),
    notes: docField("resource", "notes", nonEmptyString).optional(),
  })
  .meta({
    id: "https://cch-hq.github.io/model-registry/schemas/resource.schema.json",
    title: "Model Registry Metered Resource",
    description:
      "Independently metered built-in tool, container runtime, storage cache, or platform capability priced alongside model calls.",
  });

export type ResourceInput = z.input<typeof resourceSchema>;
export type Resource = z.infer<typeof resourceSchema>;
