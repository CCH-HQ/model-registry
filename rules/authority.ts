import type { z } from "zod";
import type { evidenceItem, evidencePointerMap } from "../schemas/index.ts";
import { findServiceRecord } from "./loader.ts";
import {
  encodeJsonPointer,
  makeDiagnostic,
  type RegistryCatalog,
  type RuleDiagnostic,
  splitJsonPointer,
} from "./types.ts";

export type EvidenceItem = z.infer<typeof evidenceItem>;
export type EvidencePointerMap = z.infer<typeof evidencePointerMap>;

export interface MatchedPointerEvidence {
  matchedPointer: string;
  items: EvidenceItem[];
}

export interface AuthorityCheckResult {
  authorized: boolean;
  matchedPointer?: string;
  failedSource?: string;
  reason?: string;
}

/**
 * RFC 6901 JSON Pointer longest-segment-prefix match (Spec §4.2, T11).
 * Matches strictly by complete path segments (`/quotes/CNY` matches `/quotes/CNY/peak`,
 * NEVER `/quotes/CNY2`). Returns ONLY the single longest match with ZERO fallback.
 */
export function resolveLongestPointerEvidence(
  evidenceMap: EvidencePointerMap | undefined,
  targetPointer: string,
): MatchedPointerEvidence | undefined {
  if (!evidenceMap) {
    return undefined;
  }
  const targetSegs = splitJsonPointer(targetPointer);
  let bestPointer: string | undefined;
  let bestLen = -1;

  for (const key of Object.keys(evidenceMap)) {
    const keySegs = splitJsonPointer(key);
    if (keySegs.length > targetSegs.length) {
      continue;
    }
    let matches = true;
    for (let i = 0; i < keySegs.length; i++) {
      if (keySegs[i] !== targetSegs[i]) {
        matches = false;
        break;
      }
    }
    if (matches && keySegs.length > bestLen) {
      bestLen = keySegs.length;
      bestPointer = key;
    }
  }

  if (bestPointer === undefined) {
    return undefined;
  }
  const rawEntry = evidenceMap[bestPointer];
  if (!rawEntry) {
    return undefined;
  }
  const items: EvidenceItem[] = Array.isArray(rawEntry) ? rawEntry : [rawEntry];
  return { matchedPointer: bestPointer, items };
}

function stripFragment(ref: string): string {
  const hashIdx = ref.indexOf("#");
  return hashIdx >= 0 ? ref.slice(0, hashIdx) : ref;
}

function extractUrlHost(url: string): string | undefined {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return undefined;
  }
}

function hostMatchesDomain(host: string, domain: string): boolean {
  const cleanHost = host.toLowerCase().replace(/\.$/, "");
  const cleanDomain = domain.toLowerCase().replace(/^\*\./, "").replace(/\.$/, "");
  return cleanHost === cleanDomain || cleanHost.endsWith(`.${cleanDomain}`);
}

/** Collect all verified domains owned by a set of orgs and optional providers. */
function collectAuthorizedDomains(
  catalog: RegistryCatalog,
  authorizedOrgs: Set<string>,
  authorizedProviders: Set<string> = new Set(),
): Set<string> {
  const domains = new Set<string>();
  for (const orgId of authorizedOrgs) {
    const org = catalog.orgs.get(orgId)?.data;
    if (!org) {
      continue;
    }
    if (org.verifiedDomains) {
      for (const d of org.verifiedDomains) {
        domains.add(d.toLowerCase());
      }
    }
    const homeHost = extractUrlHost(org.homepage);
    if (homeHost) {
      domains.add(homeHost);
    }
  }
  for (const provId of authorizedProviders) {
    const prov = catalog.providers.get(provId)?.data;
    if (!prov) {
      continue;
    }
    if (prov.verifiedDomains) {
      for (const d of prov.verifiedDomains) {
        domains.add(d.toLowerCase());
      }
    }
    const homeHost = extractUrlHost(prov.homepage);
    if (homeHost) {
      domains.add(homeHost);
    }
  }
  return domains;
}

/** Expand an org set to include `parentOrg` ancestors (a parent company may authorize subsidiary announcements). */
function expandOrgLineage(catalog: RegistryCatalog, seedOrgs: Iterable<string>): Set<string> {
  const result = new Set<string>();
  const queue = [...seedOrgs];
  while (queue.length > 0) {
    const orgId = queue.shift()!;
    if (result.has(orgId)) {
      continue;
    }
    result.add(orgId);
    const org = catalog.orgs.get(orgId)?.data;
    if (org?.parentOrg && !result.has(org.parentOrg)) {
      queue.push(org.parentOrg);
    }
  }
  return result;
}

/** Find which known orgs/providers in the catalog claim ownership of a given hostname. */
function findDomainOwners(catalog: RegistryCatalog, host: string): Set<string> {
  const owners = new Set<string>();
  for (const [orgId, rec] of catalog.orgs.entries()) {
    if (rec.data.verifiedDomains?.some((d) => hostMatchesDomain(host, d))) {
      owners.add(orgId);
    }
  }
  for (const [, rec] of catalog.providers.entries()) {
    if (rec.data.verifiedDomains?.some((d) => hostMatchesDomain(host, d))) {
      owners.add(rec.data.operator);
      if (rec.data.brandOwner) {
        owners.add(rec.data.brandOwner);
      }
    }
  }
  return owners;
}

/**
 * Check whether a single `source:` ref or HTTPS URL is authorized to substantiate a fact
 * belonging to `authorizedOrgs` / `authorizedProviders` (Spec §4.1, T10 & T11).
 */
export function checkSourceAuthority(
  catalog: RegistryCatalog,
  sourceRefOrUrl: string,
  authorizedOrgs: Set<string>,
  authorizedProviders: Set<string> = new Set(),
  options: { allowThirdParty?: boolean } = {},
): AuthorityCheckResult {
  const expandedOrgs = expandOrgLineage(catalog, authorizedOrgs);
  const authorizedDomains = collectAuthorizedDomains(catalog, expandedOrgs, authorizedProviders);

  if (sourceRefOrUrl.startsWith("source:")) {
    const baseId = stripFragment(sourceRefOrUrl);
    const srcRec = catalog.sources.get(baseId);
    if (!srcRec) {
      return {
        authorized: false,
        failedSource: sourceRefOrUrl,
        reason: `Source record '${baseId}' does not exist.`,
      };
    }
    const src = srcRec.data;

    if (!options.allowThirdParty && src.kind === "third_party") {
      return {
        authorized: false,
        failedSource: sourceRefOrUrl,
        reason: `Source '${baseId}' has kind 'third_party' and cannot authorize official specs, pricing, or lifecycle facts.`,
      };
    }

    if (src.publisher) {
      const pubExpanded = expandOrgLineage(catalog, [src.publisher]);
      const overlaps = [...pubExpanded].some((id) => expandedOrgs.has(id));
      if (!overlaps && !options.allowThirdParty) {
        return {
          authorized: false,
          failedSource: sourceRefOrUrl,
          reason: `Source '${baseId}' is published by '${src.publisher}', which is not an authorized publisher (${[...expandedOrgs].join(", ")}).`,
        };
      }
    }

    const host = extractUrlHost(src.url);
    if (host && !options.allowThirdParty) {
      const matchesAllowed = [...authorizedDomains].some((d) => hostMatchesDomain(host, d));
      if (!matchesAllowed) {
        const foreignOwners = findDomainOwners(catalog, host);
        const ownedByOther =
          foreignOwners.size > 0 && ![...foreignOwners].some((o) => expandedOrgs.has(o));
        if (ownedByOther) {
          return {
            authorized: false,
            failedSource: sourceRefOrUrl,
            reason: `Source '${baseId}' URL host '${host}' belongs to unauthorized org(s) [${[...foreignOwners].join(", ")}].`,
          };
        }
        // If publisher wasn't specified and we have verifiedDomains on the authorized org(s), require match
        if (!src.publisher && authorizedDomains.size > 0) {
          return {
            authorized: false,
            failedSource: sourceRefOrUrl,
            reason: `Source '${baseId}' URL host '${host}' does not match any verified domain of authorized org(s) [${[...expandedOrgs].join(", ")}].`,
          };
        }
      }
    }

    return { authorized: true };
  }

  // Inline HTTPS URL
  const host = extractUrlHost(sourceRefOrUrl);
  if (!host) {
    return {
      authorized: false,
      failedSource: sourceRefOrUrl,
      reason: `Invalid source URL '${sourceRefOrUrl}'.`,
    };
  }
  if (options.allowThirdParty) {
    return { authorized: true };
  }

  const matchesAllowed = [...authorizedDomains].some((d) => hostMatchesDomain(host, d));
  if (matchesAllowed) {
    return { authorized: true };
  }

  const foreignOwners = findDomainOwners(catalog, host);
  if (foreignOwners.size > 0 && ![...foreignOwners].some((o) => expandedOrgs.has(o))) {
    return {
      authorized: false,
      failedSource: sourceRefOrUrl,
      reason: `Source URL '${sourceRefOrUrl}' (host '${host}') belongs to unauthorized org(s) [${[...foreignOwners].join(", ")}].`,
    };
  }

  // If the authorized org(s) declare explicit `verifiedDomains`, reject unrecognized third-party hosts!
  const hasExplicitVerifiedDomains =
    [...expandedOrgs].some((o) => (catalog.orgs.get(o)?.data.verifiedDomains?.length ?? 0) > 0) ||
    [...authorizedProviders].some(
      (p) => (catalog.providers.get(p)?.data.verifiedDomains?.length ?? 0) > 0,
    );
  if (hasExplicitVerifiedDomains) {
    return {
      authorized: false,
      failedSource: sourceRefOrUrl,
      reason: `Source URL '${sourceRefOrUrl}' (host '${host}') is not within verifiedDomains of authorized publisher(s) [${[...expandedOrgs].join(", ")}].`,
    };
  }

  return { authorized: true };
}

/**
 * Evaluate evidence authority for a specific JSON Pointer using longest-segment-prefix matching.
 * CRITICAL (Spec §4.2 / T11): When a more-specific child pointer matches and its source fails
 * authority validation, this returns `{ authorized: false }` immediately and NEVER falls back
 * to a parent pointer's valid source!
 */
export function validatePointerAuthority(
  catalog: RegistryCatalog,
  evidenceMap: EvidencePointerMap | undefined,
  targetPointer: string,
  authorizedOrgs: Set<string>,
  authorizedProviders: Set<string> = new Set(),
): AuthorityCheckResult {
  const matched = resolveLongestPointerEvidence(evidenceMap, targetPointer);
  if (!matched) {
    return {
      authorized: false,
      reason: `No evidence entry covers pointer '${targetPointer}'.`,
    };
  }

  for (const item of matched.items) {
    const src = typeof item === "string" ? item : item.source;
    const check = checkSourceAuthority(catalog, src, authorizedOrgs, authorizedProviders);
    if (!check.authorized) {
      return {
        authorized: false,
        matchedPointer: matched.matchedPointer,
        failedSource: src,
        reason: `Pointer '${targetPointer}' matched '${matched.matchedPointer}' whose source '${src}' failed authority check (no parent fallback allowed): ${check.reason}`,
      };
    }
  }

  return {
    authorized: true,
    matchedPointer: matched.matchedPointer,
  };
}

function getBaseModelPublisher(catalog: RegistryCatalog, baseModelRef: string): string | undefined {
  const baseModelId = stripFragment(baseModelRef);
  const baseModel = catalog.models.get(baseModelId)?.data;
  if (!baseModel) {
    return undefined;
  }
  return baseModel.publisher ?? catalog.families.get(baseModel.family)?.data.publisher;
}

function getImpersonatedBasePublishers(
  catalog: RegistryCatalog,
  model: { derivedFrom?: Array<{ baseModel: string; author?: string }> },
): Set<string> {
  const excluded = new Set<string>();
  if (!model.derivedFrom) {
    return excluded;
  }
  for (const d of model.derivedFrom) {
    const basePub = getBaseModelPublisher(catalog, d.baseModel);
    if (d.author && basePub && d.author !== basePub) {
      excluded.add(basePub);
    }
  }
  return excluded;
}

function getModelAuthorizedOrgs(catalog: RegistryCatalog, modelId: string): Set<string> {
  const orgs = new Set<string>();
  const model = catalog.models.get(modelId)?.data;
  if (!model) {
    return orgs;
  }
  const excludedBasePubs = getImpersonatedBasePublishers(catalog, model);
  if (model.publisher && !excludedBasePubs.has(model.publisher)) {
    orgs.add(model.publisher);
  }
  const fam = catalog.families.get(model.family)?.data;
  if (fam?.publisher && !excludedBasePubs.has(fam.publisher)) {
    orgs.add(fam.publisher);
  }
  if (model.derivedFrom) {
    for (const d of model.derivedFrom) {
      if (d.author) {
        orgs.add(d.author);
      }
    }
  }
  return orgs;
}

function getTariffAuthorizedEntities(
  catalog: RegistryCatalog,
  tariffRec: {
    data: { service?: string; seller?: string; billingEntity?: string };
    parentId?: string;
  },
): { orgs: Set<string>; providers: Set<string> } {
  const orgs = new Set<string>();
  const providers = new Set<string>();

  if (tariffRec.data.seller) {
    orgs.add(tariffRec.data.seller);
  }
  if (tariffRec.data.billingEntity) {
    orgs.add(tariffRec.data.billingEntity);
  }

  const svcRef =
    tariffRec.data.service ??
    (tariffRec.parentId?.startsWith("service:") ? tariffRec.parentId : undefined);
  if (svcRef) {
    const svc = findServiceRecord(catalog, svcRef);
    if (svc) {
      orgs.add(svc.data.seller);
      orgs.add(svc.data.operator);
      orgs.add(svc.data.billingEntity);
      const provRef = svc.data.provider ?? svc.parentId;
      if (provRef) {
        providers.add(provRef);
        const prov = catalog.providers.get(provRef)?.data;
        if (prov) {
          orgs.add(prov.operator);
          if (prov.brandOwner) {
            orgs.add(prov.brandOwner);
          }
        }
      }
    }
  } else if (tariffRec.parentId?.startsWith("provider:")) {
    providers.add(tariffRec.parentId);
    const prov = catalog.providers.get(tariffRec.parentId)?.data;
    if (prov) {
      orgs.add(prov.operator);
      if (prov.brandOwner) {
        orgs.add(prov.brandOwner);
      }
    }
  }

  return { orgs, providers };
}

function validateEvidenceMapEntries(
  catalog: RegistryCatalog,
  file: string,
  raw: string,
  evidenceMap: EvidencePointerMap | undefined,
  authorizedOrgs: Set<string>,
  authorizedProviders: Set<string>,
  diagnostics: RuleDiagnostic[],
): void {
  if (!evidenceMap || (authorizedOrgs.size === 0 && authorizedProviders.size === 0)) {
    return;
  }
  for (const pointerKey of Object.keys(evidenceMap)) {
    const check = validatePointerAuthority(
      catalog,
      evidenceMap,
      pointerKey,
      authorizedOrgs,
      authorizedProviders,
    );
    if (!check.authorized) {
      const segs = splitJsonPointer(pointerKey);
      const isChildPointer = segs.length > 1;
      diagnostics.push(
        makeDiagnostic({
          ruleId: isChildPointer ? "AUTH_CHILD_SOURCE_UNAUTHORIZED" : "AUTH_UNAUTHORIZED_SOURCE",
          severity: "error",
          file,
          raw,
          pointer: encodeJsonPointer(["evidence", pointerKey]),
          message: check.reason ?? `Unauthorized source at evidence pointer '${pointerKey}'.`,
          fix: "Replace with a primary source published by an authorized org/billing entity for this fact.",
        }),
      );
    }
  }
}

/**
 * Validate source authority boundaries (§4.1), JSON Pointer child-override authority (§4.2, T11),
 * and community derivative provenance requirements (T25) across the entire catalog.
 */
export function validateAuthority(catalog: RegistryCatalog): RuleDiagnostic[] {
  const diagnostics: RuleDiagnostic[] = [];

  // 1. Models: release source, evidence map, and community `derivedFrom` (T10, T11, T25)
  for (const modelRec of catalog.models.values()) {
    const model = modelRec.data;
    const authOrgs = getModelAuthorizedOrgs(catalog, modelRec.id);

    // Check release.source
    const relCheck = checkSourceAuthority(catalog, model.release.source, authOrgs);
    if (!relCheck.authorized) {
      diagnostics.push(
        makeDiagnostic({
          ruleId: "AUTH_UNAUTHORIZED_SOURCE",
          severity: "error",
          file: modelRec.file,
          raw: modelRec.raw,
          pointer: "/release/source",
          message: `Release source for '${modelRec.id}' failed authority check: ${relCheck.reason}`,
        }),
      );
    }

    // Check model.evidence entries
    validateEvidenceMapEntries(
      catalog,
      modelRec.file,
      modelRec.raw,
      model.evidence,
      authOrgs,
      new Set(),
      diagnostics,
    );

    // Community derivative checks (T25)
    if (model.derivedFrom && model.derivedFrom.length > 0) {
      for (let i = 0; i < model.derivedFrom.length; i++) {
        const entry = model.derivedFrom[i]!;
        if (!entry.author) {
          diagnostics.push(
            makeDiagnostic({
              ruleId: "AUTH_DERIVATIVE_MISSING_AUTHOR",
              severity: "error",
              file: modelRec.file,
              raw: modelRec.raw,
              pointer: `/derivedFrom/${i}`,
              message: `Community derivative '${modelRec.id}' must specify 'derivedFrom[${i}].author' to clearly attribute the derivative author separately from the base model lab.`,
              fix: "Add 'author': 'org:<ns>/<author-id>' to the derivedFrom entry.",
            }),
          );
        }

        const baseModelExists = entry.baseModel.includes("#snapshots/")
          ? catalog.snapshots.has(entry.baseModel)
          : catalog.models.has(entry.baseModel);
        if (!baseModelExists) {
          diagnostics.push(
            makeDiagnostic({
              ruleId: "AUTH_DERIVATIVE_UNTRACEABLE_BASE",
              severity: "error",
              file: modelRec.file,
              raw: modelRec.raw,
              pointer: `/derivedFrom/${i}/baseModel`,
              message: `Community derivative '${modelRec.id}' references untraceable baseModel '${entry.baseModel}'.`,
            }),
          );
        }

        // Community derivative isolation: third-party derivatives must not impersonate the base model's lab (T25)
        const basePub = getBaseModelPublisher(catalog, entry.baseModel);
        if (entry.author && basePub && entry.author !== basePub) {
          const fam = catalog.families.get(model.family)?.data;
          if (model.publisher === basePub) {
            diagnostics.push(
              makeDiagnostic({
                ruleId: "AUTH_DERIVATIVE_LAB_IMPERSONATION",
                severity: "error",
                file: modelRec.file,
                raw: modelRec.raw,
                pointer: "/publisher",
                message: `Community derivative '${modelRec.id}' (derivedFrom[${i}].author='${entry.author}') must not impersonate base model lab '${basePub}' as model.publisher.`,
                fix: `Set 'publisher' to '${entry.author}' and use a community-owned family.`,
              }),
            );
          } else if (model.publisher !== entry.author) {
            diagnostics.push(
              makeDiagnostic({
                ruleId: "AUTH_DERIVATIVE_LAB_IMPERSONATION",
                severity: "error",
                file: modelRec.file,
                raw: modelRec.raw,
                pointer: "/publisher",
                message: `Community derivative '${modelRec.id}' has model.publisher='${model.publisher ?? "(omitted)"}' which does not match derivedFrom[${i}].author='${entry.author}'.`,
                fix: `Set 'publisher' to '${entry.author}'.`,
              }),
            );
          }
          if (fam?.publisher === basePub) {
            diagnostics.push(
              makeDiagnostic({
                ruleId: "AUTH_DERIVATIVE_LAB_IMPERSONATION",
                severity: "error",
                file: modelRec.file,
                raw: modelRec.raw,
                pointer: "/family",
                message: `Community derivative '${modelRec.id}' (derivedFrom[${i}].author='${entry.author}') must not attach to base model lab family '${model.family}' owned by '${basePub}'.`,
                fix: `Create or reference a family owned by '${entry.author}' instead of '${basePub}'.`,
              }),
            );
          }
        }

        const cardUrl = entry.modelCard.trim();
        if (
          !cardUrl.startsWith("https://") ||
          /example\.com|localhost|127\.0\.0\.1|placeholder|todo|tbd/i.test(cardUrl)
        ) {
          diagnostics.push(
            makeDiagnostic({
              ruleId: "AUTH_DERIVATIVE_INVALID_MODEL_CARD",
              severity: "error",
              file: modelRec.file,
              raw: modelRec.raw,
              pointer: `/derivedFrom/${i}/modelCard`,
              message: `Community derivative '${modelRec.id}' requires a valid published HTTPS modelCard URL (got '${cardUrl}').`,
            }),
          );
        }
      }
    }
  }

  // 2. Tariffs: quote sources & evidence pointers (T10, T11)
  for (const tariffRec of catalog.tariffs.values()) {
    const tariff = tariffRec.data;
    const { orgs, providers } = getTariffAuthorizedEntities(catalog, tariffRec);

    for (const [ccy, quote] of Object.entries(tariff.quotes)) {
      const qCheck = checkSourceAuthority(catalog, quote.source, orgs, providers);
      if (!qCheck.authorized) {
        diagnostics.push(
          makeDiagnostic({
            ruleId: "AUTH_UNAUTHORIZED_SOURCE",
            severity: "error",
            file: tariffRec.file,
            raw: tariffRec.raw,
            pointer: encodeJsonPointer(["quotes", ccy, "source"]),
            message: `Tariff '${tariffRec.id}' quote '${ccy}' source failed authority check: ${qCheck.reason}`,
          }),
        );
      }

      validateEvidenceMapEntries(
        catalog,
        tariffRec.file,
        tariffRec.raw,
        quote.evidence,
        orgs,
        providers,
        diagnostics,
      );
    }

    validateEvidenceMapEntries(
      catalog,
      tariffRec.file,
      tariffRec.raw,
      tariff.evidence,
      orgs,
      providers,
      diagnostics,
    );
  }

  // 3. Events: third_party_report cannot authorize official deprecation/retirement (T10, T12)
  for (const eventRec of catalog.events.values()) {
    const ev = eventRec.data;
    if (
      ev.authority === "third_party_report" &&
      (ev.kind === "deprecation" ||
        ev.kind === "retirement_notice" ||
        ev.kind === "retirement_confirmed" ||
        ev.kind === "stage_change")
    ) {
      diagnostics.push(
        makeDiagnostic({
          ruleId: "AUTH_THIRD_PARTY_LIFECYCLE",
          severity: "error",
          file: eventRec.file,
          raw: eventRec.raw,
          pointer: "/authority",
          message: `Event '${eventRec.id}' with authority 'third_party_report' cannot trigger official '${ev.kind}' lifecycle state transitions.`,
          fix: "Wait for an official vendor/provider announcement before recording deprecation or retirement.",
        }),
      );
      continue;
    }

    // Check event.source against the authorized entity for the event's scope/subject
    const authOrgs = new Set<string>();
    const authProviders = new Set<string>();
    if (ev.scope.service) {
      const svc = findServiceRecord(catalog, ev.scope.service);
      if (svc) {
        authOrgs.add(svc.data.seller);
        authOrgs.add(svc.data.operator);
        authOrgs.add(svc.data.billingEntity);
        if (svc.data.provider ?? svc.parentId) {
          authProviders.add((svc.data.provider ?? svc.parentId)!);
        }
      }
    }
    if (ev.subject.startsWith("model:")) {
      const baseModelId = stripFragment(ev.subject);
      for (const o of getModelAuthorizedOrgs(catalog, baseModelId)) {
        authOrgs.add(o);
      }
    } else if (ev.subject.startsWith("service:")) {
      const svc = findServiceRecord(catalog, ev.subject);
      if (svc) {
        authOrgs.add(svc.data.seller);
        authOrgs.add(svc.data.operator);
        authOrgs.add(svc.data.billingEntity);
        if (svc.data.provider ?? svc.parentId) {
          authProviders.add((svc.data.provider ?? svc.parentId)!);
        }
      }
    } else if (ev.subject.startsWith("provider:")) {
      authProviders.add(ev.subject);
      const prov = catalog.providers.get(ev.subject)?.data;
      if (prov) {
        authOrgs.add(prov.operator);
        if (prov.brandOwner) {
          authOrgs.add(prov.brandOwner);
        }
      }
    } else if (ev.subject.startsWith("family:")) {
      const fam = catalog.families.get(ev.subject)?.data;
      if (fam) {
        authOrgs.add(fam.publisher);
      }
    }

    if (authOrgs.size > 0 || authProviders.size > 0) {
      const evCheck = checkSourceAuthority(catalog, ev.source, authOrgs, authProviders);
      if (!evCheck.authorized) {
        diagnostics.push(
          makeDiagnostic({
            ruleId: "AUTH_UNAUTHORIZED_SOURCE",
            severity: "error",
            file: eventRec.file,
            raw: eventRec.raw,
            pointer: "/source",
            message: `Lifecycle event '${eventRec.id}' source failed authority check: ${evCheck.reason}`,
          }),
        );
      }
    }
  }

  return diagnostics;
}

/**
 * Validate benchmark result independence, reporter relation, maintainer alignment,
 * and `resultKind` vs `benchmark.kind` compatibility (Spec §4.1 / §8, T20).
 */
export function validateBenchmarkResults(catalog: RegistryCatalog): RuleDiagnostic[] {
  const diagnostics: RuleDiagnostic[] = [];

  for (const resRec of catalog.results.values()) {
    const res = resRec.data;
    const baseModelId = stripFragment(res.target.model);
    const benchRec = catalog.benchmarks.get(res.benchmark);
    const modelOwnerOrgs = expandOrgLineage(catalog, getModelAuthorizedOrgs(catalog, baseModelId));

    const isModelOwnerOrg = (orgId: string): boolean => {
      if (modelOwnerOrgs.size === 0) {
        return false;
      }
      const expanded = expandOrgLineage(catalog, [orgId]);
      for (const o of expanded) {
        if (modelOwnerOrgs.has(o)) {
          return true;
        }
      }
      return false;
    };

    if (
      res.reporterRelation === "third_party_independent" ||
      res.reporterRelation === "benchmark_maintainer"
    ) {
      if (isModelOwnerOrg(res.reporter)) {
        diagnostics.push(
          makeDiagnostic({
            ruleId: "RESULT_INDEPENDENCE_VIOLATION",
            severity: "error",
            file: resRec.file,
            raw: resRec.raw,
            pointer: "/reporter",
            message: `Result '${resRec.id}' declares reporterRelation='${res.reporterRelation}', but reporter '${res.reporter}' is authorized for target model '${res.target.model}'.`,
            fix: "Use reporterRelation='self_reported' for vendor-reported results, or record an independent third-party reporter.",
          }),
        );
      }
      if (isModelOwnerOrg(res.executor)) {
        diagnostics.push(
          makeDiagnostic({
            ruleId: "RESULT_INDEPENDENCE_VIOLATION",
            severity: "error",
            file: resRec.file,
            raw: resRec.raw,
            pointer: "/executor",
            message: `Result '${resRec.id}' declares reporterRelation='${res.reporterRelation}', but executor '${res.executor}' is authorized for target model '${res.target.model}'.`,
            fix: "Use reporterRelation='self_reported' when the model publisher executes the evaluation.",
          }),
        );
      }
      if (
        res.reporterRelation === "benchmark_maintainer" &&
        benchRec?.data.maintainer &&
        res.reporter !== benchRec.data.maintainer
      ) {
        diagnostics.push(
          makeDiagnostic({
            ruleId: "RESULT_MAINTAINER_MISMATCH",
            severity: "error",
            file: resRec.file,
            raw: resRec.raw,
            pointer: "/reporter",
            message: `Result '${resRec.id}' declares reporterRelation='benchmark_maintainer', but reporter '${res.reporter}' does not match benchmark '${res.benchmark}' maintainer '${benchRec.data.maintainer}'.`,
            fix: `Set 'reporter' to '${benchRec.data.maintainer}' or use 'third_party_independent'.`,
          }),
        );
      }
    } else if (res.reporterRelation === "self_reported") {
      if (modelOwnerOrgs.size > 0 && !isModelOwnerOrg(res.reporter)) {
        diagnostics.push(
          makeDiagnostic({
            ruleId: "RESULT_SELF_REPORTED_UNAUTHORIZED",
            severity: "error",
            file: resRec.file,
            raw: resRec.raw,
            pointer: "/reporter",
            message: `Result '${resRec.id}' declares reporterRelation='self_reported', but reporter '${res.reporter}' is not an authorized publisher/author of target model '${res.target.model}'.`,
            fix: "Set 'reporter' to the model's publisher/author org or change 'reporterRelation' to 'third_party_independent' / 'benchmark_maintainer'.",
          }),
        );
      }
    }

    const benchKind = benchRec?.data.kind as string | undefined;
    if (benchKind) {
      if (
        res.resultKind === "benchmark_score" &&
        (benchKind === "arena" || benchKind === "human_preference")
      ) {
        diagnostics.push(
          makeDiagnostic({
            ruleId: "RESULT_KIND_BENCHMARK_MISMATCH",
            severity: "error",
            file: resRec.file,
            raw: resRec.raw,
            pointer: "/resultKind",
            message: `Result '${resRec.id}' uses resultKind='benchmark_score' on '${benchKind}' benchmark '${res.benchmark}'. Arena/human-preference benchmarks must not be recorded as static benchmark scores.`,
            fix: "Use resultKind='human_preference_rating' or 'leaderboard_rank' for arena benchmarks.",
          }),
        );
      } else if (
        res.resultKind === "human_preference_rating" &&
        (benchKind === "static_dataset" || benchKind === "live_benchmark")
      ) {
        diagnostics.push(
          makeDiagnostic({
            ruleId: "RESULT_KIND_BENCHMARK_MISMATCH",
            severity: "error",
            file: resRec.file,
            raw: resRec.raw,
            pointer: "/resultKind",
            message: `Result '${resRec.id}' uses resultKind='human_preference_rating' on '${benchKind}' benchmark '${res.benchmark}'.`,
            fix: "Use resultKind='benchmark_score' or 'leaderboard_rank' for dataset/live benchmarks.",
          }),
        );
      }
    }
  }

  return diagnostics;
}
