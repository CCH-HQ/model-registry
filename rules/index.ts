import { validateAuthority, validateBenchmarkResults } from "./authority.ts";
import { validateDataLint } from "./data-lint.ts";
import { validateDescriptions } from "./descriptions.ts";
import { validateFamilies } from "./families.ts";
import { validateHistory } from "./history.ts";
import { type ResolveInheritanceOptions, validateInheritance } from "./inheritance.ts";
import { validateLifecycle } from "./lifecycle.ts";
import {
  classifyRegistryFile,
  findServiceRecord,
  getTransitiveDependents,
  loadRegistry,
} from "./loader.ts";
import { validatePricing } from "./pricing.ts";
import { validateTrustPolicy } from "./trust.ts";
import type { LoadRegistryOptions, RegistryCatalog, RuleDiagnostic } from "./types.ts";

export * from "./authority.ts";
export * from "./coverage.ts";
export * from "./data-lint.ts";
export * from "./descriptions.ts";
export * from "./families.ts";
export * from "./history.ts";
export * from "./inheritance.ts";
export * from "./lifecycle.ts";
export * from "./loader.ts";
export * from "./pricing.ts";
export * from "./trust.ts";
export * from "./types.ts";

const IMPACT_REF_RE =
  /^(org|family|model|provider|service|resource|calendar|benchmark|result|source|vocab):([a-z0-9._/-]+)(#[a-z0-9._/-]+)?$/;

const IMPACT_SKIP_REF_KEYS = new Set([
  "description",
  "notes",
  "rawStatusText",
  "title",
  "definition",
  "summary",
  "reason",
  "url",
  "homepage",
  "source",
  "endpoint",
]);

function normalizeRepoPath(p: string): string {
  return p.replace(/\\/g, "/").replace(/^\.\//, "");
}

function addReverseEdge(
  map: Map<string, Set<string>>,
  targetId: string,
  dependentId: string,
): void {
  if (targetId === dependentId) return;
  let set = map.get(targetId);
  if (!set) {
    set = new Set<string>();
    map.set(targetId, set);
  }
  set.add(dependentId);
}

/**
 * Extract typed entity references from an entity payload (including fragment refs and
 * 2-segment service shorthands) so deleted/renamed targets still connect to current dependents.
 */
function collectRawTypedRefs(value: unknown, out: Set<string>, parentKey?: string): void {
  if (typeof value === "string") {
    const trimmed = value.trim();
    const m = IMPACT_REF_RE.exec(trimmed);
    if (m) {
      const kind = m[1]!;
      const body = m[2]!;
      const fragment = m[3] ?? "";
      const baseId = `${kind}:${body}`;
      out.add(trimmed);
      out.add(baseId);
      if (kind === "service") {
        const segs = body.split("/");
        if (segs.length === 2) {
          const expandedBase = `service:${segs[0]}/${segs[0]}/${segs[1]}`;
          out.add(expandedBase);
          if (fragment) {
            out.add(`${expandedBase}${fragment}`);
          }
        }
      }
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      collectRawTypedRefs(item, out, parentKey);
    }
    return;
  }
  if (value && typeof value === "object") {
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (key === "source" && typeof val === "string" && !val.startsWith("source:")) {
        continue;
      }
      if (IMPACT_SKIP_REF_KEYS.has(key) && key !== "source") {
        continue;
      }
      collectRawTypedRefs(val, out, key);
    }
  }
}

export interface ComputeImpactClosureOptions {
  /** Repo-relative changed file paths (added, modified, deleted, or renamed destination paths). */
  changedFiles: readonly string[];
  /** Repo-relative deleted or renamed-from file paths no longer present at that path. */
  removedFiles?: readonly string[];
  /** Additional canonical IDs removed from the base commit (e.g. inline snapshots/bindings). */
  removedIds?: readonly string[];
  /** Additional reverse-dependency edges from a base commit graph (`targetId -> dependentIds`). */
  baseReverseDeps?: ReadonlyMap<string, ReadonlySet<string>>;
}

export interface ImpactClosure {
  normalizedChangedFiles: string[];
  normalizedRemovedFiles: string[];
  seedIds: Set<string>;
  removedIds: Set<string>;
  transitiveDependents: Set<string>;
  impactedIds: Set<string>;
  allowedFiles: Set<string>;
}

/**
 * Compute the union dependency closure for incremental validation and impact analysis,
 * properly recovering canonical IDs and reverse dependents for deleted and renamed files.
 */
export function computeImpactClosure(
  catalog: RegistryCatalog,
  options: ComputeImpactClosureOptions,
): ImpactClosure {
  const normalizedChangedSet = new Set<string>();
  for (const f of options.changedFiles) {
    const norm = normalizeRepoPath(f);
    if (norm) normalizedChangedSet.add(norm);
  }
  const normalizedRemovedSet = new Set<string>();
  for (const f of options.removedFiles ?? []) {
    const norm = normalizeRepoPath(f);
    if (norm) normalizedRemovedSet.add(norm);
  }

  const seedIds = new Set<string>();
  const removedIds = new Set<string>(options.removedIds ?? []);

  for (const f of normalizedChangedSet) {
    const currentIds = catalog.fileToIds.get(f);
    if (currentIds && currentIds.length > 0) {
      for (const id of currentIds) {
        seedIds.add(id);
      }
    } else {
      const classified = classifyRegistryFile(f);
      if (classified) {
        seedIds.add(classified.id);
        removedIds.add(classified.id);
      }
    }
  }

  for (const f of normalizedRemovedSet) {
    const classified = classifyRegistryFile(f);
    if (classified) {
      seedIds.add(classified.id);
      removedIds.add(classified.id);
    }
  }

  for (const id of removedIds) {
    seedIds.add(id);
  }

  // Augment catalog.reverseDeps with base-commit edges, history subject edges (including tariff
  // fragment subjects), and dangling references from current records targeting removed canonical IDs.
  const extraReverseDeps = new Map<string, Set<string>>();
  if (options.baseReverseDeps) {
    for (const [targetId, dependents] of options.baseReverseDeps.entries()) {
      for (const depId of dependents) {
        addReverseEdge(extraReverseDeps, targetId, depId);
      }
    }
  }

  // Ensure history records always create reverse edges from their exact subject (including #prices/<key>)
  for (const histRec of catalog.histories.values()) {
    const subj = histRec.data.subject;
    addReverseEdge(extraReverseDeps, subj, histRec.id);
    const hashIdx = subj.indexOf("#");
    if (hashIdx >= 0) {
      const basePart = subj.slice(0, hashIdx);
      const fragPart = subj.slice(hashIdx);
      if (basePart.startsWith("service:")) {
        const resolvedSvc = findServiceRecord(catalog, basePart)?.id;
        if (resolvedSvc && resolvedSvc !== basePart) {
          addReverseEdge(extraReverseDeps, `${resolvedSvc}${fragPart}`, histRec.id);
        }
      }
    }
  }

  // When any seed/removed entity is absent from the current catalog (deleted or renamed), scan
  // current records for unresolved/dangling references and missing parentIds pointing to removed IDs.
  const missingTargets = new Set<string>();
  for (const id of removedIds) {
    if (!catalog.allRecords.has(id)) {
      missingTargets.add(id);
    }
  }
  for (const id of seedIds) {
    if (!catalog.allRecords.has(id)) {
      missingTargets.add(id);
    }
  }

  if (missingTargets.size > 0) {
    for (const rec of catalog.allRecords.values()) {
      if (rec.parentId && missingTargets.has(rec.parentId)) {
        addReverseEdge(extraReverseDeps, rec.parentId, rec.id);
      }
      const refs = new Set<string>();
      collectRawTypedRefs(rec.data, refs);
      for (const ref of refs) {
        if (missingTargets.has(ref)) {
          addReverseEdge(extraReverseDeps, ref, rec.id);
        }
      }
      // Also catch binding.offers referencing a removed tariff on the same service
      if (rec.kind === "binding") {
        const bData = rec.data as { service?: string; offers?: string[] };
        const bSvc = bData.service
          ? (findServiceRecord(catalog, bData.service)?.id ?? bData.service)
          : rec.parentId;
        if (bSvc && Array.isArray(bData.offers)) {
          for (const offer of bData.offers) {
            const priceId = `${bSvc}#prices/${offer}`;
            const offerId = `${bSvc}#offers/${offer}`;
            if (missingTargets.has(priceId)) {
              addReverseEdge(extraReverseDeps, priceId, rec.id);
            }
            if (missingTargets.has(offerId)) {
              addReverseEdge(extraReverseDeps, offerId, rec.id);
            }
          }
        }
      }
    }
  }

  // BFS over union of catalog.reverseDeps and extraReverseDeps
  const impactedIds = new Set<string>(getTransitiveDependents(catalog, seedIds));
  const queue: string[] = [...seedIds, ...impactedIds];
  for (const id of seedIds) {
    impactedIds.add(id);
  }
  while (queue.length > 0) {
    const cur = queue.shift()!;
    const directDeps = catalog.reverseDeps.get(cur);
    if (directDeps) {
      for (const dep of directDeps) {
        if (!impactedIds.has(dep)) {
          impactedIds.add(dep);
          queue.push(dep);
        }
      }
    }
    const extraDeps = extraReverseDeps.get(cur);
    if (extraDeps) {
      for (const dep of extraDeps) {
        if (!impactedIds.has(dep)) {
          impactedIds.add(dep);
          queue.push(dep);
        }
      }
    }
  }

  const transitiveDependents = new Set<string>();
  for (const id of impactedIds) {
    if (!seedIds.has(id) && catalog.allRecords.has(id)) {
      transitiveDependents.add(id);
    }
  }

  const allowedFiles = new Set<string>([...normalizedChangedSet, ...normalizedRemovedSet]);
  for (const id of impactedIds) {
    const f = catalog.idToFile.get(id);
    if (f) {
      allowedFiles.add(f);
    }
  }

  // Also include coverage manifests that reference any impacted or removed entity ID
  for (const covRec of catalog.coverages.values()) {
    const covRefs = new Set<string>();
    collectRawTypedRefs(covRec.data, covRefs);
    for (const ref of covRefs) {
      if (impactedIds.has(ref)) {
        allowedFiles.add(covRec.file);
        break;
      }
    }
  }

  return {
    normalizedChangedFiles: [...normalizedChangedSet].sort(),
    normalizedRemovedFiles: [...normalizedRemovedSet].sort(),
    seedIds,
    removedIds,
    transitiveDependents,
    impactedIds,
    allowedFiles,
  };
}

export interface ValidateRegistryOptions {
  /** Evaluation timestamp for history / temporal checks. */
  asOf?: string;
  /** Knowledge timestamp for bitemporal history replay checks. */
  knownAt?: string;
  /** Optional incremental changed repo-relative file paths; restricts output to affected files + reverse dependents. */
  changedFiles?: string[];
  /** Optional deleted or renamed-from repo-relative file paths for union base+current graph closure. */
  removedFiles?: string[];
  /** Optional canonical IDs removed in the diff (e.g. inline child records extracted from base ref). */
  removedIds?: string[];
  /** Optional reverse-dependency edges from the base commit graph. */
  baseReverseDeps?: ReadonlyMap<string, ReadonlySet<string>>;
  /** Optional inheritance pinned revision snapshots. */
  inheritanceOptions?: ResolveInheritanceOptions;
}

export interface ValidationReport {
  catalog: RegistryCatalog;
  diagnostics: RuleDiagnostic[];
  errorCount: number;
  warningCount: number;
  passed: boolean;
  scopedFiles?: string[];
}

/**
 * Run the full L1 + L2 + L3 cross-file validation pipeline over an already-loaded `RegistryCatalog`.
 * When `options.changedFiles` or `options.removedFiles` is provided, computes the exact union
 * reverse-dependency closure (recovering deleted/renamed targets) and filters diagnostics to the
 * affected files and their transitive dependents.
 */
export function validateCatalog(
  catalog: RegistryCatalog,
  options: ValidateRegistryOptions = {},
): ValidationReport {
  const allDiagnostics: RuleDiagnostic[] = [
    ...catalog.diagnostics,
    ...validateFamilies(catalog),
    ...validateInheritance(catalog, options.inheritanceOptions),
    ...validateAuthority(catalog),
    ...validateBenchmarkResults(catalog),
    ...validateLifecycle(catalog),
    ...validatePricing(catalog, { asOf: options.asOf }),
    ...validateDescriptions(catalog),
    ...validateHistory(catalog, options.asOf, options.knownAt),
    ...validateTrustPolicy(catalog),
    ...validateDataLint(catalog, {
      asOf: options.asOf,
      inheritanceOptions: options.inheritanceOptions,
    }),
  ];

  let diagnostics = allDiagnostics;
  let scopedFiles: string[] | undefined;

  const hasIncrementalScope =
    (options.changedFiles && options.changedFiles.length > 0) ||
    (options.removedFiles && options.removedFiles.length > 0) ||
    (options.removedIds && options.removedIds.length > 0);

  if (hasIncrementalScope) {
    const closure = computeImpactClosure(catalog, {
      changedFiles: options.changedFiles ?? [],
      removedFiles: options.removedFiles,
      removedIds: options.removedIds,
      baseReverseDeps: options.baseReverseDeps,
    });
    scopedFiles = [...closure.allowedFiles].sort();
    diagnostics = allDiagnostics.filter((d) => closure.allowedFiles.has(d.file));
  }

  // Stable deterministic ordering: file, line, column, ruleId
  diagnostics.sort((a, b) => {
    const fCmp = a.file.localeCompare(b.file);
    if (fCmp !== 0) return fCmp;
    const lCmp = (a.line ?? 0) - (b.line ?? 0);
    if (lCmp !== 0) return lCmp;
    const cCmp = (a.column ?? 0) - (b.column ?? 0);
    if (cCmp !== 0) return cCmp;
    return a.ruleId.localeCompare(b.ruleId);
  });

  const errorCount = diagnostics.filter((d) => d.severity === "error").length;
  const warningCount = diagnostics.filter((d) => d.severity === "warning").length;

  return {
    catalog,
    diagnostics,
    errorCount,
    warningCount,
    passed: errorCount === 0,
    scopedFiles,
  };
}

/** Convenience entry point: load `rootDir` and run the complete validation pipeline. */
export function validateRegistry(
  rootDir: string,
  options: ValidateRegistryOptions & LoadRegistryOptions = {},
): ValidationReport {
  const catalog = loadRegistry(rootDir, { includeCoverage: options.includeCoverage });
  return validateCatalog(catalog, options);
}
