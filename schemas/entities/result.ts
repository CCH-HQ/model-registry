import { z } from "zod";
import {
  decimalString,
  docField,
  evidencePointerMap,
  featureValue,
  flexibleTimestamp,
  isoDate,
  nonEmptyString,
  positiveInt,
  refSchema,
  safeInt,
  sourceRefOrUrl,
} from "../primitives.ts";

const resultTargetSchema = z.strictObject({
  model: refSchema("model"),
  snapshot: nonEmptyString.optional(),
  service: refSchema("service").optional(),
  callId: nonEmptyString.optional(),
  provider: refSchema("provider").optional(),
});

const resultConfigSchema = z.strictObject({
  thinking: featureValue.optional(),
  effort: nonEmptyString.optional(),
  maxTokens: positiveInt.optional(),
  promptStrategy: nonEmptyString.optional(),
  toolsEnabled: z.array(nonEmptyString).optional(),
  temperature: decimalString.optional(),
  language: nonEmptyString.optional(),
  hardware: nonEmptyString.optional(),
  harnessVersion: nonEmptyString.optional(),
  runs: positiveInt.optional(),
  sampling: nonEmptyString.optional(),
  extra: z.record(nonEmptyString, z.union([nonEmptyString, z.boolean(), safeInt])).optional(),
});

const resultScoreSchema = z.strictObject({
  value: decimalString,
  metric: nonEmptyString.optional(),
  unit: nonEmptyString.optional(),
  ciLow: decimalString.optional(),
  ciHigh: decimalString.optional(),
  stdDev: decimalString.optional(),
  rank: positiveInt.optional(),
  totalModels: positiveInt.optional(),
  voteCount: positiveInt.optional(),
  sampleSize: positiveInt.optional(),
  rawDisplay: nonEmptyString.optional(),
});

const leaderboardMetaSchema = z.strictObject({
  category: nonEmptyString.optional(),
  rankingMethod: nonEmptyString.optional(),
  cutDate: isoDate.optional(),
  provisional: z.boolean().optional(),
  arenaId: nonEmptyString.optional(),
});

/**
 * Benchmark or leaderboard result record (`benchmarks/<ns>/<id>/results/<key>.jsonc`).
 * Enforces comparability boundaries: executor vs reporter, evaluation config, exact decimal score,
 * and separation between self-reported, independent, and maintainer results (Spec §7.1).
 */
export const resultSchema = z
  .strictObject({
    benchmark: docField("result", "benchmark", refSchema("benchmark")),
    subset: docField("result", "subset", nonEmptyString).optional(),
    resultKind: docField(
      "result",
      "resultKind",
      z.enum(["benchmark_score", "leaderboard_rank", "human_preference_rating", "composite_index"]),
    ),
    reporterRelation: docField(
      "result",
      "reporterRelation",
      z.enum(["self_reported", "third_party_independent", "benchmark_maintainer"]),
    ),
    executor: docField("result", "executor", refSchema("org")),
    reporter: docField("result", "reporter", refSchema("org")),
    method: docField(
      "result",
      "method",
      z.enum([
        "official_harness",
        "independent_reproduction",
        "arena_voting",
        "vendor_eval",
        "custom_harness",
        "unknown",
      ]),
    ),
    batchId: docField("result", "batchId", nonEmptyString).optional(),
    target: docField("result", "target", resultTargetSchema),
    evaluatedAt: docField("result", "evaluatedAt", flexibleTimestamp).optional(),
    snapshotDate: docField("result", "snapshotDate", isoDate).optional(),
    observedAt: docField("result", "observedAt", flexibleTimestamp),
    config: docField("result", "config", resultConfigSchema),
    score: docField("result", "score", resultScoreSchema),
    leaderboardMeta: docField("result", "leaderboardMeta", leaderboardMetaSchema).optional(),
    comparabilityNote: docField("result", "comparabilityNote", nonEmptyString).optional(),
    redistribution: docField(
      "result",
      "redistribution",
      z.enum(["public_score_fact", "link_only", "restricted"]),
    ).optional(),
    source: docField("result", "source", sourceRefOrUrl),
    locator: docField("result", "locator", nonEmptyString).optional(),
    evidence: docField("result", "evidence", evidencePointerMap).optional(),
    notes: docField("result", "notes", nonEmptyString).optional(),
  })
  .meta({
    id: "https://cch-hq.github.io/model-registry/schemas/result.schema.json",
    title: "Model Registry Benchmark Result",
    description:
      "Evaluation score or leaderboard snapshot with explicit executor/reporter relation, test config, and comparability boundaries.",
  });

export type ResultInput = z.input<typeof resultSchema>;
export type Result = z.infer<typeof resultSchema>;
