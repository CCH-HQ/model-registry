import { z } from "zod";
import {
  bilingualText,
  countryCode,
  docField,
  evidencePointerMap,
  httpsUrl,
  nonEmptyString,
  refSchema,
  sourceRefOrUrl,
} from "../primitives.ts";
import { watchSourceSchema } from "./shared.ts";

const orgAccountsSchema = z.strictObject({
  github: z.array(nonEmptyString).optional(),
  huggingface: z.array(nonEmptyString).optional(),
  x: z.array(nonEmptyString).optional(),
  weibo: z.array(nonEmptyString).optional(),
  wechat: z.array(nonEmptyString).optional(),
  youtube: z.array(nonEmptyString).optional(),
  discord: z.array(nonEmptyString).optional(),
  modelscope: z.array(nonEmptyString).optional(),
});

/**
 * Organization schema (`org/<ns>/<id>/org.jsonc`).
 * Covers labs, companies, research teams, benchmark orgs, resellers, and community authors (Spec §2.3 & §4.2).
 */
export const orgSchema = z
  .strictObject({
    name: docField("org", "name", nonEmptyString),
    localizedNames: docField(
      "org",
      "localizedNames",
      z.record(nonEmptyString, nonEmptyString),
    ).optional(),
    roles: docField(
      "org",
      "roles",
      z
        .array(
          z.enum([
            "lab",
            "provider",
            "company",
            "research_team",
            "benchmark_org",
            "community_author",
            "reseller",
            "aggregator",
            "standards_body",
          ]),
        )
        .min(1),
    ),
    description: docField("org", "description", bilingualText),
    homepage: docField("org", "homepage", httpsUrl),
    blog: docField("org", "blog", httpsUrl).optional(),
    docs: docField("org", "docs", httpsUrl).optional(),
    pricingPage: docField("org", "pricingPage", httpsUrl).optional(),
    brandGuide: docField("org", "brandGuide", httpsUrl).optional(),
    country: docField("org", "country", countryCode).optional(),
    parentOrg: docField("org", "parentOrg", refSchema("org")).optional(),
    verifiedDomains: docField("org", "verifiedDomains", z.array(nonEmptyString)).optional(),
    accounts: docField("org", "accounts", orgAccountsSchema).optional(),
    aliases: docField("org", "aliases", z.array(nonEmptyString)).optional(),
    watchSources: docField("org", "watchSources", z.array(watchSourceSchema).min(1)).optional(),
    sources: docField("org", "sources", z.array(sourceRefOrUrl)).optional(),
    evidence: docField("org", "evidence", evidencePointerMap).optional(),
    notes: docField("org", "notes", nonEmptyString).optional(),
  })
  .meta({
    id: "https://cch-hq.github.io/model-registry/schemas/org.schema.json",
    title: "Model Registry Organization",
    description:
      "Official metadata, roles, verified domains, and social accounts for a lab, company, benchmark organization, or community author.",
  });

export type OrgInput = z.input<typeof orgSchema>;
export type Org = z.infer<typeof orgSchema>;
