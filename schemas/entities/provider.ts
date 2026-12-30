import { z } from "zod";
import {
  bilingualText,
  currencyCode,
  docField,
  evidencePointerMap,
  httpsUrl,
  nonEmptyString,
  refSchema,
  sourceRefOrUrl,
} from "../primitives.ts";
import { watchSourceSchema } from "./shared.ts";

/**
 * API provider / platform brand schema (`providers/<ns>/<id>/provider.jsonc`).
 * Separates operating org from brand-authorized icon fallback org (Spec §2.3 & §8.1).
 */
export const providerSchema = z
  .strictObject({
    name: docField("provider", "name", nonEmptyString),
    operator: docField("provider", "operator", refSchema("org")),
    brandOwner: docField("provider", "brandOwner", refSchema("org")).optional(),
    iconFallbackOrg: docField("provider", "iconFallbackOrg", refSchema("org")).optional(),
    description: docField("provider", "description", bilingualText),
    homepage: docField("provider", "homepage", httpsUrl),
    docs: docField("provider", "docs", httpsUrl).optional(),
    pricingPage: docField("provider", "pricingPage", httpsUrl).optional(),
    catalogUrl: docField("provider", "catalogUrl", httpsUrl).optional(),
    billingEntities: docField("provider", "billingEntities", z.array(refSchema("org"))).optional(),
    supportedCurrencies: docField(
      "provider",
      "supportedCurrencies",
      z.array(currencyCode),
    ).optional(),
    verifiedDomains: docField("provider", "verifiedDomains", z.array(nonEmptyString)).optional(),
    watchSources: docField(
      "provider",
      "watchSources",
      z.array(watchSourceSchema).min(1),
    ).optional(),
    sources: docField("provider", "sources", z.array(sourceRefOrUrl)).optional(),
    evidence: docField("provider", "evidence", evidencePointerMap).optional(),
    notes: docField("provider", "notes", nonEmptyString).optional(),
  })
  .meta({
    id: "https://cch-hq.github.io/model-registry/schemas/provider.schema.json",
    title: "Model Registry API Provider",
    description:
      "API product brand, operating organization, official documentation, and authorized brand fallback settings.",
  });

export type ProviderInput = z.input<typeof providerSchema>;
export type Provider = z.infer<typeof providerSchema>;
