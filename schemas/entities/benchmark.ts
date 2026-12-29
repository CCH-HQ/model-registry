import { z } from "zod";
import {
  bilingualText,
  decimalString,
  docField,
  evidencePointerMap,
  httpsUrl,
  nonEmptyString,
  positiveInt,
  refSchema,
} from "../primitives.ts";

/**
 * Canonical benchmark or leaderboard definition (`benchmarks/<ns>/<id>/benchmark.jsonc`).
 * Preserves the exact locked Wave-1A shared interface verbatim.
 */
export const benchmarkSchema = z
  .strictObject({
    id: docField("benchmark", "id", refSchema("benchmark")),
    name: docField("benchmark", "name", nonEmptyString),
    maintainer: docField("benchmark", "maintainer", refSchema("org")),
    version: docField("benchmark", "version", nonEmptyString),
    task: docField("benchmark", "task", nonEmptyString),
    subsets: docField(
      "benchmark",
      "subsets",
      z.array(
        z.strictObject({
          key: nonEmptyString,
          name: nonEmptyString,
          sampleCount: positiveInt.optional(),
        }),
      ),
    ).optional(),
    metric: docField("benchmark", "metric", nonEmptyString),
    unit: docField("benchmark", "unit", nonEmptyString),
    range: docField(
      "benchmark",
      "range",
      z.strictObject({
        min: decimalString.optional(),
        max: decimalString.optional(),
      }),
    ).optional(),
    direction: docField("benchmark", "direction", z.enum(["higher_is_better", "lower_is_better"])),
    description: docField("benchmark", "description", bilingualText),
    sources: docField("benchmark", "sources", z.array(nonEmptyString).min(1)),
    homepage: docField("benchmark", "homepage", httpsUrl).optional(),
    kind: docField(
      "benchmark",
      "kind",
      z.enum([
        "static_dataset",
        "dynamic_leaderboard",
        "human_preference",
        "composite_index",
        "arena",
      ]),
    ).optional(),
    tags: docField("benchmark", "tags", z.array(nonEmptyString)).optional(),
    evidence: docField("benchmark", "evidence", evidencePointerMap).optional(),
    notes: docField("benchmark", "notes", nonEmptyString).optional(),
  })
  .meta({
    id: "https://cch-hq.github.io/model-registry/schemas/benchmark.schema.json",
    title: "Model Registry Benchmark Definition",
    description:
      "Definition of an evaluation benchmark, dataset, or public preference leaderboard.",
  });

export type BenchmarkInput = z.input<typeof benchmarkSchema>;
export type Benchmark = z.infer<typeof benchmarkSchema>;
