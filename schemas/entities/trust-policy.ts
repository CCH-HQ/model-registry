import { z } from "zod";
import { docField, flexibleTimestamp, nonEmptyString } from "../primitives.ts";

const principalSchema = z.strictObject({
  id: nonEmptyString,
  role: z.enum(["maintainer", "trusted_agent", "community"]),
  identities: z.array(nonEmptyString).min(1),
  writeMode: z.enum(["direct", "pull_request"]),
  allowedPaths: z.array(nonEmptyString),
  deniedPaths: z.array(nonEmptyString),
  allowedOperations: z
    .array(z.enum(["create", "update", "retract", "delete", "governance"]))
    .min(1),
  status: z.enum(["active", "suspended", "revoked"]),
  expiresAt: flexibleTimestamp.optional(),
  grantedBy: nonEmptyString.optional(),
  notes: nonEmptyString.optional(),
});

/**
 * Governance authorization manifest (`governance/trust-policy.jsonc`).
 * Validates maintainer and scoped trusted-Agent direct-write boundaries (Spec §9.3, Decision 24C).
 */
export const trustPolicySchema = z
  .strictObject({
    schemaVersion: docField("trust-policy", "schemaVersion", nonEmptyString),
    protectedPaths: docField("trust-policy", "protectedPaths", z.array(nonEmptyString).min(1)),
    principals: docField("trust-policy", "principals", z.array(principalSchema).min(1)),
    updatedAt: docField("trust-policy", "updatedAt", flexibleTimestamp).optional(),
    notes: docField("trust-policy", "notes", nonEmptyString).optional(),
  })
  .meta({
    id: "https://cch-hq.github.io/model-registry/schemas/trust-policy.schema.json",
    title: "Model Registry Trust Policy",
    description:
      "Authorization manifest separating protected repository paths from scoped maintainer, trusted-agent, and community write boundaries.",
  });

export type TrustPolicyInput = z.input<typeof trustPolicySchema>;
export type TrustPolicy = z.infer<typeof trustPolicySchema>;
