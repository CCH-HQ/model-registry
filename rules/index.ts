import { validateAuthority } from "./authority.ts";
import { validateDescriptions } from "./descriptions.ts";
import { validateFamilies } from "./families.ts";
import { validateHistory } from "./history.ts";
import { type ResolveInheritanceOptions, validateInheritance } from "./inheritance.ts";
import { validateLifecycle } from "./lifecycle.ts";
import { getTransitiveDependents, loadRegistry } from "./loader.ts";
import { validatePricing } from "./pricing.ts";
import { validateTrustPolicy } from "./trust.ts";
import type { LoadRegistryOptions, RegistryCatalog, RuleDiagnostic } from "./types.ts";

export * from "./authority.ts";
export * from "./coverage.ts";
export * from "./descriptions.ts";
export * from "./families.ts";
export * from "./history.ts";
export * from "./inheritance.ts";
export * from "./lifecycle.ts";
export * from "./loader.ts";
export * from "./pricing.ts";
export * from "./trust.ts";
export * from "./types.ts";

export interface ValidateRegistryOptions {
  /** Evaluation timestamp for history / temporal checks. */
  asOf?: string;
  /** Optional incremental changed repo-relative file paths; restricts output to affected files + reverse dependents. */
  changedFiles?: string[];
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
 * When `options.changedFiles` is provided, computes the exact reverse-dependency closure and filters
 * diagnostics to the changed files and their transitive dependents.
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
    ...validateLifecycle(catalog),
    ...validatePricing(catalog),
    ...validateDescriptions(catalog),
    ...validateHistory(catalog, options.asOf),
    ...validateTrustPolicy(catalog),
  ];

  let diagnostics = allDiagnostics;
  let scopedFiles: string[] | undefined;

  if (options.changedFiles && options.changedFiles.length > 0) {
    const normalizedChanged = new Set(
      options.changedFiles.map((f) => f.replace(/\\/g, "/").replace(/^\.\//, "")),
    );
    const seedIds = new Set<string>();
    for (const f of normalizedChanged) {
      for (const id of catalog.fileToIds.get(f) ?? []) {
        seedIds.add(id);
      }
    }
    const impactedIds = getTransitiveDependents(catalog, seedIds);
    const allowedFiles = new Set<string>(normalizedChanged);
    for (const id of impactedIds) {
      const f = catalog.idToFile.get(id);
      if (f) {
        allowedFiles.add(f);
      }
    }
    scopedFiles = [...allowedFiles].sort();
    diagnostics = allDiagnostics.filter((d) => allowedFiles.has(d.file));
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
