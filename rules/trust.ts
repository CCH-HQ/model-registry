import type { TrustPolicy } from "../schemas/index.ts";
import {
  makeDiagnostic,
  matchGlobPath,
  parseFlexibleTimestamp,
  type RegistryCatalog,
  type RuleDiagnostic,
} from "./types.ts";

export type TrustOperation = "create" | "update" | "retract" | "delete" | "governance";
export type WriteMode = "direct" | "pull_request";

export interface TrustCheckRequest {
  /** Principal ID (e.g. `agent:cch-hq-registry-bot`) or identity string (e.g. `bot@cch-hq.org`). */
  principal: string;
  writeMode: WriteMode;
  changedFiles: string[];
  operation: TrustOperation;
  /** Evaluation instant ISO-8601 datetime with offset (defaults to now). */
  asOf?: string;
}

export interface TrustViolation {
  file?: string;
  ruleId: string;
  reason: string;
}

export interface TrustDecision {
  allowed: boolean;
  matchedPrincipalId?: string;
  role?: "maintainer" | "trusted_agent" | "community";
  violations: TrustViolation[];
}

function normalizeRepoPath(p: string): string {
  return p.replace(/\\/g, "/").replace(/^\.\//, "").replace(/^\/+/, "");
}

/**
 * Evaluate `governance/trust-policy.jsonc` against a proposed write operation (Spec §9.3, T27).
 * - Trusted agents may direct-write ONLY within `allowedPaths` and NEVER within `protectedPaths` or `deniedPaths`.
 * - Revoked/suspended/expired principals are denied.
 * - Unknown principals fall back to `community` (pull_request only) if configured, never direct write.
 */
export function evaluateTrustPolicy(
  policy: TrustPolicy,
  request: TrustCheckRequest,
): TrustDecision {
  const violations: TrustViolation[] = [];
  const asOfMs = request.asOf ? Date.parse(request.asOf) : Date.now();

  // Match principal by exact ID or any explicit identity first
  let matched = policy.principals.find(
    (p) => p.id === request.principal || p.identities.includes(request.principal),
  );

  // Fall back to wildcard community principal if no direct identity match
  if (!matched) {
    matched = policy.principals.find((p) => p.identities.includes("*"));
  }

  if (!matched) {
    return {
      allowed: false,
      violations: [
        {
          ruleId: "TRUST_UNKNOWN_PRINCIPAL",
          reason: `Principal '${request.principal}' is not authorized in governance/trust-policy.jsonc.`,
        },
      ],
    };
  }

  if (matched.status !== "active") {
    violations.push({
      ruleId: "TRUST_PRINCIPAL_INACTIVE",
      reason: `Principal '${matched.id}' has status '${matched.status}' and cannot perform writes.`,
    });
  }

  if (matched.expiresAt) {
    const parsed = parseFlexibleTimestamp(matched.expiresAt);
    const expiryMs = parsed?.latestPossibleMs;
    if (expiryMs !== undefined && !Number.isNaN(asOfMs) && asOfMs > expiryMs) {
      violations.push({
        ruleId: "TRUST_PRINCIPAL_EXPIRED",
        reason: `Principal '${matched.id}' authorization expired at '${matched.expiresAt}'.`,
      });
    }
  }

  if (request.writeMode === "direct" && matched.writeMode !== "direct") {
    violations.push({
      ruleId: "TRUST_DIRECT_WRITE_DENIED",
      reason: `Principal '${matched.id}' (role '${matched.role}') is restricted to '${matched.writeMode}' and cannot direct-write.`,
    });
  }

  if (!matched.allowedOperations.includes(request.operation)) {
    violations.push({
      ruleId: "TRUST_OPERATION_DENIED",
      reason: `Principal '${matched.id}' is not permitted to perform operation '${request.operation}'.`,
    });
  }

  for (const rawFile of request.changedFiles) {
    const file = normalizeRepoPath(rawFile);

    // Check explicit deniedPaths first
    const deniedBy = matched.deniedPaths.find((pat) => matchGlobPath(file, pat));
    if (deniedBy) {
      violations.push({
        file,
        ruleId: "TRUST_DENIED_PATH",
        reason: `Path '${file}' is explicitly denied for principal '${matched.id}' (matched '${deniedBy}').`,
      });
      continue;
    }

    // For non-maintainers, protectedPaths are strictly forbidden for direct writes (and governance ops)
    const protectedBy = policy.protectedPaths.find((pat) => matchGlobPath(file, pat));
    if (protectedBy && matched.role !== "maintainer") {
      if (request.writeMode === "direct" || matched.role === "trusted_agent") {
        violations.push({
          file,
          ruleId: "TRUST_PROTECTED_PATH_FORBIDDEN",
          reason: `Protected path '${file}' (matched '${protectedBy}') cannot be modified by non-maintainer principal '${matched.id}'.`,
        });
        continue;
      }
    }

    // Check allowedPaths allowlist
    const allowedBy = matched.allowedPaths.find((pat) => matchGlobPath(file, pat));
    if (!allowedBy) {
      violations.push({
        file,
        ruleId: "TRUST_PATH_NOT_ALLOWED",
        reason: `Path '${file}' is outside allowedPaths for principal '${matched.id}'.`,
      });
    }
  }

  return {
    allowed: violations.length === 0,
    matchedPrincipalId: matched.id,
    role: matched.role,
    violations,
  };
}

/** Validate `governance/trust-policy.jsonc` structural invariants across the catalog. */
export function validateTrustPolicy(catalog: RegistryCatalog): RuleDiagnostic[] {
  const diagnostics: RuleDiagnostic[] = [];
  if (!catalog.trustPolicy) {
    diagnostics.push({
      ruleId: "TRUST_POLICY_MISSING",
      severity: "warning",
      file: "governance/trust-policy.jsonc",
      message:
        "governance/trust-policy.jsonc is missing; direct-write authorization checks are disabled.",
    });
    return diagnostics;
  }

  const { data: policy, file, raw } = catalog.trustPolicy;
  const seenIds = new Set<string>();

  for (let i = 0; i < policy.principals.length; i++) {
    const principal = policy.principals[i]!;
    if (seenIds.has(principal.id)) {
      diagnostics.push(
        makeDiagnostic({
          ruleId: "TRUST_DUPLICATE_PRINCIPAL",
          severity: "error",
          file,
          raw,
          pointer: `/principals/${i}/id`,
          message: `Duplicate principal id '${principal.id}' in trust policy.`,
        }),
      );
    }
    seenIds.add(principal.id);

    // Ensure trusted_agent principals cannot list protected paths in allowedPaths without matching deniedPaths
    if (principal.role === "trusted_agent") {
      if (principal.allowedOperations.includes("governance")) {
        diagnostics.push(
          makeDiagnostic({
            ruleId: "TRUST_AGENT_GOVERNANCE_FORBIDDEN",
            severity: "error",
            file,
            raw,
            pointer: `/principals/${i}/allowedOperations`,
            message: `Trusted agent '${principal.id}' must not be granted 'governance' operation.`,
          }),
        );
      }
      for (const allowedPat of principal.allowedPaths) {
        if (allowedPat === "**" || allowedPat === "*") {
          diagnostics.push(
            makeDiagnostic({
              ruleId: "TRUST_AGENT_WILDCARD_FORBIDDEN",
              severity: "error",
              file,
              raw,
              pointer: `/principals/${i}/allowedPaths`,
              message: `Trusted agent '${principal.id}' must use scoped data paths, not wildcard '${allowedPat}'.`,
            }),
          );
        }
      }
    }
  }

  return diagnostics;
}
