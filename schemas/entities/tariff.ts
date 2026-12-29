import { z } from "zod";
import { docField, evidencePointerMap, isoDate, nonEmptyString, refSchema } from "../primitives.ts";
import { combinationPolicySchema, quotesMapSchema, tariffTermSchema } from "./shared.ts";

/**
 * Provider pricing tariff schema (`providers/<ns>/<id>/tariffs/<offer>.jsonc`).
 * Enforces native-currency independent quotes (zero FX conversion), exact decimal strings,
 * whole_request vs graduated volume bands, holiday schedules, and explicit combination policies (Spec §6).
 */
export const tariffSchema = z
  .strictObject({
    offer: docField("tariff", "offer", nonEmptyString),
    service: docField("tariff", "service", refSchema("service")).optional(),
    target: docField("tariff", "target", refSchema("model")).optional(),
    seller: docField("tariff", "seller", refSchema("org")).optional(),
    billingEntity: docField("tariff", "billingEntity", refSchema("org")).optional(),
    callIds: docField("tariff", "callIds", z.array(nonEmptyString).min(1)).optional(),
    accessRegion: docField("tariff", "accessRegion", nonEmptyString).optional(),
    processingScope: docField("tariff", "processingScope", nonEmptyString).optional(),
    market: docField("tariff", "market", nonEmptyString).optional(),
    accountTier: docField("tariff", "accountTier", nonEmptyString).optional(),
    serviceMode: docField("tariff", "serviceMode", nonEmptyString).optional(),
    taxBehavior: docField(
      "tariff",
      "taxBehavior",
      z.enum(["tax_exclusive", "tax_inclusive", "unknown"]),
    ).optional(),
    observedOn: docField("tariff", "observedOn", isoDate).optional(),
    term: docField("tariff", "term", tariffTermSchema).optional(),
    unit: docField("tariff", "unit", nonEmptyString).optional(),
    coverage: docField("tariff", "coverage", z.enum(["complete", "partial"])).optional(),
    quotes: docField("tariff", "quotes", quotesMapSchema),
    combinations: docField("tariff", "combinations", z.array(combinationPolicySchema)).optional(),
    resourceRefs: docField("tariff", "resourceRefs", z.array(refSchema("resource"))).optional(),
    evidence: docField("tariff", "evidence", evidencePointerMap).optional(),
    notes: docField("tariff", "notes", nonEmptyString).optional(),
  })
  .meta({
    id: "https://cch-hq.github.io/model-registry/schemas/tariff.schema.json",
    title: "Model Registry Pricing Tariff",
    description:
      "Provider offer pricing with independent native-currency quotes, decimal-string rates, volume/schedule/tier rules, and explicit rule combinations.",
  });

export type TariffInput = z.input<typeof tariffSchema>;
export type Tariff = z.infer<typeof tariffSchema>;
