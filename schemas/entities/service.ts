import { z } from "zod";
import {
  docField,
  evidencePointerMap,
  featureEntrySchema,
  httpsUrl,
  nonEmptyString,
  positiveInt,
  refSchema,
  sourceRefOrUrl,
} from "../primitives.ts";
import { bindingInlineSchema } from "./binding.ts";
import { channelSchema, parametersMapSchema } from "./shared.ts";

const routingPoolMemberSchema = z.strictObject({
  upstream: z.union([refSchema("org"), refSchema("provider"), refSchema("service")]),
  region: nonEmptyString.optional(),
  confirmed: z.boolean().optional(),
  weightNote: nonEmptyString.optional(),
});

const serviceEndpointSchema = z.strictObject({
  url: httpsUrl.optional(),
  accessRegion: nonEmptyString.optional(),
  processingScope: nonEmptyString.optional(),
  protocol: nonEmptyString.optional(),
  notes: nonEmptyString.optional(),
});

const serviceLimitSchema = z.strictObject({
  accountTier: nonEmptyString,
  region: nonEmptyString.optional(),
  rpm: positiveInt.optional(),
  tpm: positiveInt.optional(),
  rpd: positiveInt.optional(),
  tpd: positiveInt.optional(),
  concurrency: positiveInt.optional(),
  cacheTtlSeconds: positiveInt.optional(),
  window: nonEmptyString.optional(),
  source: sourceRefOrUrl.optional(),
});

const inlineOfferSchema = z.strictObject({
  name: nonEmptyString.optional(),
  seller: refSchema("org").optional(),
  billingEntity: refSchema("org").optional(),
  markets: z.array(nonEmptyString).optional(),
  accessRegion: nonEmptyString.optional(),
  processingScope: nonEmptyString.optional(),
  accountTier: nonEmptyString.optional(),
  serviceMode: nonEmptyString.optional(),
  callIds: z.array(nonEmptyString).optional(),
  taxBehavior: z.enum(["tax_exclusive", "tax_inclusive", "unknown"]).optional(),
  notes: nonEmptyString.optional(),
});

/**
 * Provider service deployment schema (`providers/<ns>/<id>/services/<key>/service.jsonc`).
 * Captures the 5-axis independent channel taxonomy, protocols, limits, and optional inline bindings/offers (Spec §3.3 & §3.4).
 */
export const serviceSchema = z
  .strictObject({
    name: docField("service", "name", nonEmptyString),
    provider: docField("service", "provider", refSchema("provider")).optional(),
    seller: docField("service", "seller", refSchema("org")),
    operator: docField("service", "operator", refSchema("org")),
    billingEntity: docField("service", "billingEntity", refSchema("org")),
    channel: docField("service", "channel", channelSchema),
    routingPool: docField("service", "routingPool", z.array(routingPoolMemberSchema)).optional(),
    protocols: docField("service", "protocols", z.array(nonEmptyString).min(1)),
    endpoints: docField("service", "endpoints", z.array(serviceEndpointSchema)).optional(),
    accessRegion: docField("service", "accessRegion", nonEmptyString).optional(),
    processingScope: docField("service", "processingScope", nonEmptyString).optional(),
    markets: docField("service", "markets", z.array(nonEmptyString)).optional(),
    featureOverrides: docField(
      "service",
      "featureOverrides",
      z.record(nonEmptyString, featureEntrySchema),
    ).optional(),
    parameterOverrides: docField("service", "parameterOverrides", parametersMapSchema).optional(),
    serviceLimits: docField("service", "serviceLimits", z.array(serviceLimitSchema)).optional(),
    bindings: docField(
      "service",
      "bindings",
      z.record(nonEmptyString, bindingInlineSchema),
    ).optional(),
    offers: docField("service", "offers", z.record(nonEmptyString, inlineOfferSchema)).optional(),
    sources: docField("service", "sources", z.array(sourceRefOrUrl)).optional(),
    evidence: docField("service", "evidence", evidencePointerMap).optional(),
    notes: docField("service", "notes", nonEmptyString).optional(),
  })
  .meta({
    id: "https://cch-hq.github.io/model-registry/schemas/service.schema.json",
    title: "Model Registry Provider Service",
    description:
      "Provider deployment scope with 5-axis channel classification (origin/sale/operation/routing/authorization), protocols, rate limits, and optional inline bindings/offers.",
  });

export type ServiceInput = z.input<typeof serviceSchema>;
export type Service = z.infer<typeof serviceSchema>;
