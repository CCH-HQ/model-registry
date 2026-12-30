import { z } from "zod";
import {
  currencyCode,
  decimalString,
  evidencePointerMap,
  featureEntrySchema,
  featureValue,
  flexibleTimestamp,
  hhmmTime,
  httpsUrl,
  isoDate,
  nonEmptyString,
  nonNegativeDecimalString,
  nonNegativeInt,
  positiveInt,
  refSchema,
  safeInt,
  setPatch,
  sourceRefOrUrl,
} from "../primitives.ts";

/**
 * Capacity / token limit quantity: either an exact positive safe integer or a structured object
 * preserving the vendor's raw published notation (e.g. "1M") alongside an optional verified exact integer.
 */
export const limitQuantitySchema = z.union([
  positiveInt,
  z.strictObject({
    raw: nonEmptyString,
    exact: positiveInt.optional(),
    unit: nonEmptyString.optional(),
    approximate: z.boolean().optional(),
  }),
]);

/**
 * Task-appropriate model specification limits (Spec §5.2 & §8.3).
 * Never forces text token windows on non-text models (embedding, image, video, audio, rerank, etc.).
 */
export const modelLimitsSchema = z.strictObject({
  contextWindow: limitQuantitySchema.optional(),
  maxInputTokens: limitQuantitySchema.optional(),
  maxOutputTokens: limitQuantitySchema.optional(),
  thinkingIncludedInOutput: featureValue.optional(),
  thinkingBudget: z
    .strictObject({
      min: nonNegativeInt.optional(),
      max: positiveInt.optional(),
      raw: nonEmptyString.optional(),
    })
    .optional(),
  embeddingDimensions: z.array(positiveInt).min(1).optional(),
  defaultEmbeddingDimension: positiveInt.optional(),
  supportsTruncation: featureValue.optional(),
  resolutions: z.array(nonEmptyString).min(1).optional(),
  aspectRatios: z.array(nonEmptyString).min(1).optional(),
  maxDurationSeconds: nonNegativeDecimalString.optional(),
  frameRates: z.array(nonNegativeDecimalString).min(1).optional(),
  sampleRatesHz: z.array(positiveInt).min(1).optional(),
  maxFileSizeBytes: positiveInt.optional(),
  maxDocumentsPerRequest: positiveInt.optional(),
});

/** Input/output modalities, formats, and explicit ingestion path classification (Spec §5.2). */
export const modalitiesSchema = z.strictObject({
  input: z.union([z.array(nonEmptyString), setPatch]).optional(),
  output: z.union([z.array(nonEmptyString), setPatch]).optional(),
  inputFormats: z.union([z.array(nonEmptyString), setPatch]).optional(),
  outputFormats: z.union([z.array(nonEmptyString), setPatch]).optional(),
  ingestionPaths: z
    .record(
      nonEmptyString,
      z.enum(["native", "server_ocr", "file_extraction", "client_conversion", "unknown"]),
    )
    .optional(),
});

/** Reasoning/thinking capability configuration separating requested values from effective mappings. */
export const reasoningSchema = z.strictObject({
  supported: featureValue.optional(),
  toggleable: featureValue.optional(),
  defaultEffort: nonEmptyString.optional(),
  effortLevels: z.union([z.array(nonEmptyString), setPatch]).optional(),
  effortAliases: z.record(nonEmptyString, nonEmptyString).optional(),
  thinkingIncludedInOutput: featureValue.optional(),
  budgetRange: z
    .strictObject({
      min: nonNegativeInt.optional(),
      max: positiveInt.optional(),
      raw: nonEmptyString.optional(),
    })
    .optional(),
});

/** Per-parameter runtime behavior separating accepted, ignored, rejected, and remapped parameters. */
export const parameterBehaviorSchema = z.strictObject({
  behavior: z.enum(["effective", "ignored", "rejected", "remapped", "unknown"]),
  mappedTo: nonEmptyString.optional(),
  defaultValue: z.union([nonEmptyString, z.boolean(), safeInt]).optional(),
  when: nonEmptyString.optional(),
  note: nonEmptyString.optional(),
});

export const parametersMapSchema = z.record(nonEmptyString, parameterBehaviorSchema);

/** Description fact-dependency tracking & 7-item editorial audit metadata (Spec §7.2). */
export const descriptionBasisEntrySchema = z.strictObject({
  factPaths: z.array(z.string().regex(/^\/.*/)).min(1),
  revision: nonEmptyString.optional(),
  factFingerprint: nonEmptyString,
  reviewedAt: isoDate.optional(),
  omittedChecklistItems: z
    .array(
      z.strictObject({
        item: z.enum([
          "public_name",
          "lab",
          "positioning",
          "predecessor",
          "specs_and_capabilities",
          "strengths",
          "generation_highlights",
        ]),
        reason: nonEmptyString,
      }),
    )
    .optional(),
  warningOverrides: z
    .array(
      z.strictObject({
        term: nonEmptyString,
        context: nonEmptyString,
      }),
    )
    .optional(),
});

export const descriptionBasisMapSchema = z.record(nonEmptyString, descriptionBasisEntrySchema);

/** 5-axis independent service channel taxonomy (Spec §3.3). */
export const channelSchema = z.strictObject({
  origin: z.enum(["own", "partner", "external", "unknown"]),
  sale: z.enum(["direct", "resale", "marketplace", "unknown"]),
  operation: z.enum(["selfHosted", "managedPartner", "upstream", "mixed", "unknown"]),
  routing: z.enum(["native", "relay", "aggregate", "unknown"]),
  authorization: z.enum(["confirmed", "unverified", "notApplicable"]),
});

/** Effective / observation time window for tariffs and rules (Spec §4.3 & §6.2). */
export const tariffTermSchema = z.strictObject({
  kind: z.enum(["effective", "observed_snapshot"]).optional(),
  effectiveFrom: flexibleTimestamp.optional(),
  effectiveUntil: flexibleTimestamp.optional(),
  observedOn: isoDate.optional(),
  checkedAt: flexibleTimestamp.optional(),
});

/** Restricted boolean trigger predicate tree (all / any / not + typed predicates; no arbitrary code). */
export interface TriggerExpr {
  all?: TriggerExpr[];
  any?: TriggerExpr[];
  not?: TriggerExpr;
  kind?: string;
  field?: string;
  header?: string;
  op?: "eq" | "in" | "gt" | "gte" | "lt" | "lte" | "exists" | "matches" | "window";
  value?: string | number | boolean;
  values?: Array<string | number>;
  pattern?: string;
  calendar?: string;
  timezone?: string;
  start?: string;
  end?: string;
  days?: number[];
  unsupported?: boolean;
  sampleNote?: string;
}

export const triggerExprSchema: z.ZodType<TriggerExpr> = z.lazy(() =>
  z.strictObject({
    all: z.array(triggerExprSchema).min(1).optional(),
    any: z.array(triggerExprSchema).min(1).optional(),
    not: triggerExprSchema.optional(),
    kind: nonEmptyString.optional(),
    field: nonEmptyString.optional(),
    header: nonEmptyString.optional(),
    op: z.enum(["eq", "in", "gt", "gte", "lt", "lte", "exists", "matches", "window"]).optional(),
    value: z.union([nonEmptyString, safeInt, z.boolean()]).optional(),
    values: z
      .array(z.union([nonEmptyString, safeInt]))
      .min(1)
      .optional(),
    pattern: nonEmptyString.optional(),
    calendar: refSchema("calendar").optional(),
    timezone: nonEmptyString.optional(),
    start: hhmmTime.optional(),
    end: hhmmTime.optional(),
    days: z.array(z.int().min(1).max(7)).min(1).optional(),
    unsupported: z.boolean().optional(),
    sampleNote: nonEmptyString.optional(),
  }),
);

/**
 * Strictly positive canonical base-10 decimal string (> 0; rejects "0", "0.0", "-1", leading zeros, exponents).
 * Represented purely as a regex so JSON Schema Draft 2020-12 exports an exact `pattern`.
 */
export const positiveDecimalString = z
  .string()
  .regex(
    /^(?:[1-9]\d*(?:\.\d+)?|0\.\d*[1-9]\d*)$/,
    "Must be a strictly positive canonical base-10 decimal string (> 0, e.g. '1', '1000', '0.5')",
  );

/** Charge item: concise decimal string or full metered specification (Spec §6.2). */
export const chargeSpecSchema = z.union([
  nonNegativeDecimalString,
  z.strictObject({
    price: nonNegativeDecimalString.optional(),
    status: z.enum(["priced", "included", "free", "not_applicable", "unknown"]).optional(),
    unit: nonEmptyString.optional(),
    denominator: positiveDecimalString.optional(),
    meter: nonEmptyString.optional(),
    includesMeters: z.array(nonEmptyString).optional(),
    requestScope: z.enum(["successful_only", "all_requests", "unknown"]).optional(),
    minimumQuantity: nonNegativeInt.optional(),
    roundingIncrement: positiveInt.optional(),
    freeAllowance: z
      .strictObject({
        quantity: nonNegativeInt,
        unit: nonEmptyString,
        resetPeriod: nonEmptyString,
        scope: nonEmptyString.optional(),
      })
      .optional(),
    source: sourceRefOrUrl.optional(),
    note: nonEmptyString.optional(),
  }),
]);

/** Volume band supporting both open `charges` maps and Spec §6.3 compact token shorthand. */
export const volumeBandSchema = z.union([
  z.strictObject({
    gt: nonNegativeInt.optional(),
    gte: nonNegativeInt.optional(),
    lt: nonNegativeInt.optional(),
    lte: nonNegativeInt.optional(),
    charges: z.record(nonEmptyString, nonNegativeDecimalString),
    unit: nonEmptyString.optional(),
    note: nonEmptyString.optional(),
  }),
  z.strictObject({
    gt: nonNegativeInt.optional(),
    gte: nonNegativeInt.optional(),
    lt: nonNegativeInt.optional(),
    lte: nonNegativeInt.optional(),
    input: nonNegativeDecimalString.optional(),
    freshInput: nonNegativeDecimalString.optional(),
    output: nonNegativeDecimalString.optional(),
    cacheRead: nonNegativeDecimalString.optional(),
    cacheWrite: nonNegativeDecimalString.optional(),
    reasoning: nonNegativeDecimalString.optional(),
    unit: nonEmptyString.optional(),
    note: nonEmptyString.optional(),
  }),
]);

/** Discriminated pricing rule union: volume (whole_request / graduated), schedule, tier/promo/surcharge. */
export const pricingRuleSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("volume"),
    mode: z.enum(["whole_request", "graduated"]),
    basis: nonEmptyString,
    includesCacheRead: z.boolean().optional(),
    includesCacheWrite: z.boolean().optional(),
    period: z.enum(["per_request", "daily", "monthly", "billing_cycle"]).optional(),
    resetTimezone: nonEmptyString.optional(),
    accountScope: nonEmptyString.optional(),
    affects: z.array(nonEmptyString).min(1),
    unit: nonEmptyString.optional(),
    bands: z.record(nonEmptyString, volumeBandSchema),
    when: triggerExprSchema.optional(),
    source: sourceRefOrUrl.optional(),
    note: nonEmptyString.optional(),
  }),
  z.strictObject({
    kind: z.literal("schedule"),
    timezone: nonEmptyString,
    calendar: refSchema("calendar").optional(),
    weekdays: z.array(z.int().min(1).max(7)).min(1).optional(),
    exclude: z.array(z.enum(["statutoryHoliday", "weekend", "makeupWorkday"])).optional(),
    makeupWorkdaysAsWorkdays: z.boolean().optional(),
    windows: z
      .array(
        z.strictObject({
          start: hhmmTime,
          end: hhmmTime,
          rate: nonEmptyString,
          weekdays: z.array(z.int().min(1).max(7)).min(1).optional(),
          label: nonEmptyString.optional(),
        }),
      )
      .min(1),
    defaultRate: nonEmptyString,
    timeBasis: z.enum([
      "request_start",
      "request_end",
      "usage_occurred",
      "billing_recorded",
      "unknown",
    ]),
    source: sourceRefOrUrl.optional(),
    note: nonEmptyString.optional(),
  }),
  z.strictObject({
    kind: z.literal("service_tier"),
    tier: nonEmptyString,
    effect: z.enum([
      "select_table",
      "absolute_replace",
      "multiplier",
      "surcharge",
      "included",
      "free",
      "not_applicable",
      "unknown",
    ]),
    affects: z.array(nonEmptyString).min(1),
    multiplier: nonNegativeDecimalString.optional(),
    charges: z.record(nonEmptyString, nonNegativeDecimalString).optional(),
    rateTable: nonEmptyString.optional(),
    unit: nonEmptyString.optional(),
    when: triggerExprSchema.optional(),
    term: tariffTermSchema.optional(),
    source: sourceRefOrUrl.optional(),
    note: nonEmptyString.optional(),
  }),
  z.strictObject({
    kind: z.literal("promotion"),
    name: nonEmptyString,
    effect: z.enum([
      "select_table",
      "absolute_replace",
      "multiplier",
      "surcharge",
      "included",
      "free",
      "not_applicable",
      "unknown",
    ]),
    affects: z.array(nonEmptyString).min(1),
    multiplier: nonNegativeDecimalString.optional(),
    charges: z.record(nonEmptyString, nonNegativeDecimalString).optional(),
    rateTable: nonEmptyString.optional(),
    unit: nonEmptyString.optional(),
    when: triggerExprSchema.optional(),
    term: tariffTermSchema.optional(),
    source: sourceRefOrUrl.optional(),
    note: nonEmptyString.optional(),
  }),
  z.strictObject({
    kind: z.literal("region_adjustment"),
    region: nonEmptyString,
    effect: z.enum([
      "select_table",
      "absolute_replace",
      "multiplier",
      "surcharge",
      "included",
      "free",
      "not_applicable",
      "unknown",
    ]),
    affects: z.array(nonEmptyString).min(1),
    multiplier: nonNegativeDecimalString.optional(),
    charges: z.record(nonEmptyString, nonNegativeDecimalString).optional(),
    rateTable: nonEmptyString.optional(),
    unit: nonEmptyString.optional(),
    when: triggerExprSchema.optional(),
    source: sourceRefOrUrl.optional(),
    note: nonEmptyString.optional(),
  }),
  z.strictObject({
    kind: z.literal("surcharge"),
    name: nonEmptyString,
    effect: z.enum(["surcharge", "multiplier", "absolute_replace"]),
    affects: z.array(nonEmptyString).min(1),
    multiplier: nonNegativeDecimalString.optional(),
    charges: z.record(nonEmptyString, nonNegativeDecimalString).optional(),
    unit: nonEmptyString.optional(),
    when: triggerExprSchema.optional(),
    source: sourceRefOrUrl.optional(),
    note: nonEmptyString.optional(),
  }),
]);

/** Explicit rule combination policies: stack, exclusive, replace, or unconfirmed (Spec §6.2). */
export const combinationPolicySchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("stack"),
    order: z.array(nonEmptyString).min(2),
    basis: z.enum(["base_price", "previous_result"]),
    charges: z.array(nonEmptyString).min(1),
    source: sourceRefOrUrl.optional(),
    note: nonEmptyString.optional(),
  }),
  z.strictObject({
    kind: z.literal("exclusive"),
    members: z.array(nonEmptyString).min(2),
    charges: z.array(nonEmptyString).optional(),
    source: sourceRefOrUrl.optional(),
    note: nonEmptyString.optional(),
  }),
  z.strictObject({
    kind: z.literal("replace"),
    target: nonEmptyString,
    replacedBy: nonEmptyString,
    charges: z.array(nonEmptyString).optional(),
    source: sourceRefOrUrl.optional(),
    note: nonEmptyString.optional(),
  }),
  z.strictObject({
    kind: z.literal("unconfirmed"),
    members: z.array(nonEmptyString).min(2),
    reason: nonEmptyString,
    charges: z.array(nonEmptyString).optional(),
    source: sourceRefOrUrl.optional(),
  }),
]);

/** Independent native-currency quote (Spec §6.1–§6.5; zero FX conversion). */
export const quoteSchema = z.strictObject({
  source: sourceRefOrUrl,
  sources: z.array(sourceRefOrUrl).optional(),
  term: tariffTermSchema.optional(),
  coverage: z.enum(["complete", "partial"]).optional(),
  coverageDomain: nonEmptyString.optional(),
  unit: nonEmptyString.optional(),
  pricingStatus: z.enum(["public", "inquiry_only", "free", "not_applicable", "unknown"]).optional(),
  charges: z.record(nonEmptyString, chargeSpecSchema).optional(),
  peak: z.record(nonEmptyString, nonNegativeDecimalString).optional(),
  offPeak: z.record(nonEmptyString, nonNegativeDecimalString).optional(),
  rateTables: z
    .record(nonEmptyString, z.record(nonEmptyString, nonNegativeDecimalString))
    .optional(),
  rules: z.record(nonEmptyString, pricingRuleSchema).optional(),
  combinations: z.array(combinationPolicySchema).optional(),
  evidence: evidencePointerMap.optional(),
  notes: nonEmptyString.optional(),
});

/** Map of ISO 4217 currency codes to independent native quotes (at least 1 currency required). */
export const quotesMapSchema = z
  .record(currencyCode, quoteSchema)
  .refine((q) => Object.keys(q).length > 0, "quotes must contain at least one ISO 4217 currency");

/** Classification of a monitored URL that changes on model launches, updates, repricings, or deprecations. */
export const watchSourceKindSchema = z.enum([
  "models_api",
  "pricing_page",
  "models_docs",
  "changelog",
  "news_blog",
  "rss_atom",
  "llms_txt",
  "sdk_config",
  "model_hub",
  "cloud_catalog",
  "deprecations",
  "other",
]);

/** Expected payload format returned by a watch source URL. */
export const watchSourceFormatSchema = z.enum([
  "json",
  "markdown",
  "html",
  "rss",
  "atom",
  "xml",
  "yaml",
  "text",
  "unknown",
]);

/** Update signal categories surfaced by a watch source URL. */
export const watchSourceScopeSchema = z.enum([
  "new_models",
  "model_specs",
  "pricing",
  "deprecations",
  "benchmarks",
  "changelog",
  "weights",
]);

/**
 * Structured monitoring directory entry (`watchSources[]`) recorded on model vendor orgs
 * (`org/<ns>/<id>/org.jsonc`) and API providers (`providers/<ns>/<id>/provider.jsonc`)
 * for external update-detection tooling.
 */
export const watchSourceSchema = z.strictObject({
  url: httpsUrl.meta({
    description:
      "HTTPS URL polled by external watchers when models are released, updated, repriced, or deprecated.",
  }),
  kind: watchSourceKindSchema.meta({
    description:
      "Category of the monitored resource (models_api, pricing_page, models_docs, changelog, news_blog, rss_atom, llms_txt, sdk_config, model_hub, cloud_catalog, deprecations, other).",
  }),
  format: watchSourceFormatSchema.optional().meta({
    description:
      "Expected response/document format (json, markdown, html, rss, atom, xml, yaml, text, unknown).",
  }),
  scope: z.array(watchSourceScopeSchema).min(1).optional().meta({
    description:
      "Update signals covered by this URL (new_models, model_specs, pricing, deprecations, benchmarks, changelog, weights).",
  }),
  authRequired: z.boolean().optional().meta({
    description:
      "Whether reading this URL requires authentication (false = public zero-auth endpoint/page; true = API key or login required).",
  }),
  official: z.boolean().optional().meta({
    description:
      "Whether this URL is published first-party by the lab/vendor/SDK (true) or a third-party cloud/router/reseller catalog watching the vendor (false).",
  }),
  provider: refSchema("provider").optional().meta({
    description:
      "Optional provider reference (`provider:<ns>/<id>`) when this watch source belongs to a specific API provider, cloud, or reseller.",
  }),
  label: nonEmptyString.optional().meta({
    description: "Short human-readable label identifying the watch source.",
  }),
  notes: nonEmptyString.optional().meta({
    description: "Hints for external watchers (e.g. URL pattern, index structure, or caveats).",
  }),
});

export type WatchSourceKind = z.infer<typeof watchSourceKindSchema>;
export type WatchSourceFormat = z.infer<typeof watchSourceFormatSchema>;
export type WatchSourceScope = z.infer<typeof watchSourceScopeSchema>;
export type WatchSource = z.infer<typeof watchSourceSchema>;

export { decimalString, featureEntrySchema, httpsUrl };
