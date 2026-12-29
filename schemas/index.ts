import type { z } from "zod";
import { benchmarkSchema } from "./entities/benchmark.ts";
import { bindingSchema } from "./entities/binding.ts";
import { calendarSchema } from "./entities/calendar.ts";
import { coverageSchema } from "./entities/coverage.ts";
import { eventSchema } from "./entities/event.ts";
import { familySchema } from "./entities/family.ts";
import { historySchema } from "./entities/history.ts";
import { iconSchema } from "./entities/icon.ts";
import { modelSchema } from "./entities/model.ts";
import { orgSchema } from "./entities/org.ts";
import { providerSchema } from "./entities/provider.ts";
import { resourceSchema } from "./entities/resource.ts";
import { resultSchema } from "./entities/result.ts";
import { serviceSchema } from "./entities/service.ts";
import { snapshotSchema } from "./entities/snapshot.ts";
import { sourceSchema } from "./entities/source.ts";
import { tariffSchema } from "./entities/tariff.ts";
import { trustPolicySchema } from "./entities/trust-policy.ts";
import { vocabSchema } from "./entities/vocab.ts";
import { type ParseJsoncOptions, parseJsonc } from "./jsonc.ts";
import {
  type FieldDocMeta,
  SCHEMA_FIELD_DOCS,
  SCHEMA_NAMES,
  type SchemaDocBundle,
  type SchemaName,
} from "./primitives.ts";

export * from "./entities/benchmark.ts";
export * from "./entities/binding.ts";
export * from "./entities/calendar.ts";
export * from "./entities/coverage.ts";
export * from "./entities/event.ts";
export * from "./entities/family.ts";
export * from "./entities/history.ts";
export * from "./entities/icon.ts";
export * from "./entities/model.ts";
export * from "./entities/org.ts";
export * from "./entities/provider.ts";
export * from "./entities/resource.ts";
export * from "./entities/result.ts";
export * from "./entities/service.ts";
export * from "./entities/shared.ts";
export * from "./entities/snapshot.ts";
export * from "./entities/source.ts";
export * from "./entities/tariff.ts";
export * from "./entities/trust-policy.ts";
export * from "./entities/vocab.ts";
export * from "./field-docs.ts";
export * from "./jsonc.ts";
export * from "./primitives.ts";

/** Map of all 19 canonical registry entity schemas. */
export const ENTITY_SCHEMAS = {
  org: orgSchema,
  family: familySchema,
  model: modelSchema,
  snapshot: snapshotSchema,
  provider: providerSchema,
  service: serviceSchema,
  binding: bindingSchema,
  tariff: tariffSchema,
  resource: resourceSchema,
  calendar: calendarSchema,
  benchmark: benchmarkSchema,
  result: resultSchema,
  source: sourceSchema,
  event: eventSchema,
  icon: iconSchema,
  vocab: vocabSchema,
  history: historySchema,
  coverage: coverageSchema,
  "trust-policy": trustPolicySchema,
} as const satisfies Record<SchemaName, z.ZodTypeAny>;

export type EntitySchemaMap = typeof ENTITY_SCHEMAS;

export type EntityType<K extends SchemaName> = z.infer<EntitySchemaMap[K]>;
export type EntityInputType<K extends SchemaName> = z.input<EntitySchemaMap[K]>;

/**
 * Parse a JSONC document strictly and validate it against the requested entity schema.
 * Note: for `icon` files, finite floats inside recipe geometry are permitted by default
 * unless explicitly disabled via `options.allowFiniteFloats: false`.
 */
export function parseEntityJsonc<K extends SchemaName>(
  kind: K,
  raw: string,
  options: ParseJsoncOptions = {},
): EntityType<K> {
  const effectiveOptions: ParseJsoncOptions =
    kind === "icon" && options.allowFiniteFloats === undefined
      ? { ...options, allowFiniteFloats: true }
      : options;
  const parsed = parseJsonc(raw, effectiveOptions);
  return ENTITY_SCHEMAS[kind].parse(parsed) as EntityType<K>;
}

/**
 * Safely extract top-level object keys of a strict Zod object schema (even when wrapped in `.refine()`).
 */
export function getSchemaTopLevelKeys(schema: z.ZodTypeAny): string[] {
  const candidate = schema as unknown as {
    shape?: Record<string, unknown>;
    def?: { shape?: Record<string, unknown>; innerType?: z.ZodTypeAny };
  };
  if (candidate.shape && typeof candidate.shape === "object") {
    return Object.keys(candidate.shape);
  }
  if (candidate.def?.shape && typeof candidate.def.shape === "object") {
    return Object.keys(candidate.def.shape);
  }
  if (candidate.def?.innerType) {
    return getSchemaTopLevelKeys(candidate.def.innerType);
  }
  return [];
}

export {
  SCHEMA_FIELD_DOCS,
  SCHEMA_NAMES,
  type FieldDocMeta,
  type SchemaDocBundle,
  type SchemaName,
};
