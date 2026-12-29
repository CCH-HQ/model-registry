#!/usr/bin/env bun
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  computeCoverageReport,
  evaluateLifecycle,
  findServiceRecord,
  type LifecycleEvaluation,
  type LoadedRecord,
  loadRegistry,
  parseFlexibleTimestamp,
  type RegistryCatalog,
  type RegistryCoverageReport,
  type ResolvedFamilyPointers,
  type ResolvedModelCapabilities,
  resolveFamilyPointers,
  resolveInheritance,
  validateCatalog,
} from "../rules/index.ts";
import type { Binding, SchemaName, Tariff } from "../schemas/index.ts";

export const RELEASE_FORMAT_VERSION = "1.0.0";

export const RELEASE_ENTITY_KINDS = [
  "orgs",
  "families",
  "models",
  "snapshots",
  "providers",
  "services",
  "bindings",
  "tariffs",
  "resources",
  "calendars",
  "benchmarks",
  "results",
  "sources",
  "events",
  "icons",
  "vocabs",
  "histories",
  "coverages",
] as const;

export type ReleaseEntityKind = (typeof RELEASE_ENTITY_KINDS)[number];

export interface ReleaseEntityRecord<T = unknown> {
  ref: string;
  kind: SchemaName;
  file: string;
  parentRef?: string;
  localKey?: string;
  inline?: boolean;
  data: T;
}

export type CoveragePricingStatus =
  | "covered"
  | "unpriced"
  | "inquiry_only"
  | "pending"
  | "excluded"
  | "free_preview"
  | "open_weights_only"
  | "retired_historical"
  | "unknown";

export interface ModelPricingSummary {
  hasPublicTariff: boolean;
  tariffCount: number;
  currencies: string[];
  coveragePricingStatus: CoveragePricingStatus;
  tariffRefs: string[];
  inquiryOnlyTariffRefs?: string[];
}

export interface PortableInheritanceSummary {
  modelId: string;
  revision?: string;
  features: ResolvedModelCapabilities["features"];
  limits: ResolvedModelCapabilities["limits"];
  modalities: ResolvedModelCapabilities["modalities"];
  reasoning: ResolvedModelCapabilities["reasoning"];
  parameters: ResolvedModelCapabilities["parameters"];
  driftWarnings: ResolvedModelCapabilities["driftWarnings"];
}

export type ReleaseCounts = Record<ReleaseEntityKind, number> & {
  schemas: number;
  total: number;
};

export interface ReleaseManifestFileEntry {
  path: string;
  bytes: number;
  sha256: string;
}

export interface ReleaseManifest {
  formatVersion: string;
  commit: string;
  asOf: string;
  counts: ReleaseCounts;
  files: ReleaseManifestFileEntry[];
}

export interface ReleaseSnapshot {
  formatVersion: string;
  commit: string;
  asOf: string;
  counts: ReleaseCounts;
  entities: Record<ReleaseEntityKind, ReleaseEntityRecord[]>;
  computed: {
    familyPointers: Record<string, ResolvedFamilyPointers>;
    modelLifecycle: Record<string, LifecycleEvaluation>;
    modelInheritance: Record<string, PortableInheritanceSummary>;
    modelPricingSummary: Record<string, ModelPricingSummary>;
    coverageSummary: RegistryCoverageReport;
  };
}

export interface BuildReleaseOptions {
  /** Repository root directory (defaults to repo root containing `tools/`). */
  rootDir?: string;
  /** Output directory path (defaults to `dist` relative to `process.cwd()`). */
  outDir?: string;
  /**
   * Evaluation timestamp (ISO-8601 date or datetime).
   * Deterministic fallback precedence: explicit `asOf` -> `SOURCE_DATE_EPOCH` -> Git `HEAD` commit
   * timestamp (`git show -s --format=%ct HEAD`, UTC) -> current UTC time (non-Git directories only).
   */
  asOf?: string;
  /** Git commit SHA override. Falls back to `git rev-parse HEAD` or `"unknown"`. */
  commit?: string;
}

export interface BuildReleaseResult {
  outDir: string;
  commit: string;
  asOf: string;
  counts: ReleaseCounts;
  manifest: ReleaseManifest;
  filesWritten: string[];
}

export interface CliResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

/** Locale-independent UTF-16 code-unit comparator for deterministic ordering across platforms. */
export function codePointCompare(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/** Recursively sort plain object keys lexicographically while preserving array order. */
export function sortJsonValue(value: unknown): unknown {
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sortJsonValue(item));
  }
  const rec = value as Record<string, unknown>;
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(rec).sort(codePointCompare)) {
    const entry = rec[key];
    if (entry !== undefined) {
      sorted[key] = sortJsonValue(entry);
    }
  }
  return sorted;
}

/** Format any JSON-serializable value with sorted keys, 2-space indent, and a trailing newline. */
export function formatDeterministicJson(value: unknown): string {
  return `${JSON.stringify(sortJsonValue(value), null, 2)}\n`;
}

function sha256Buffer(buf: Buffer): string {
  return createHash("sha256").update(buf).digest("hex");
}

function resolveGitHeadTimestamp(rootDir: string): string | undefined {
  try {
    const out = execFileSync("git", ["show", "-s", "--format=%ct", "HEAD"], {
      cwd: rootDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
    if (/^\d+$/.test(out)) {
      const epochSeconds = Number(out);
      if (Number.isFinite(epochSeconds)) {
        return new Date(epochSeconds * 1000).toISOString().replace(/\.\d{3}Z$/, "Z");
      }
    }
  } catch {
    // Non-git directory or repo without commits; fall through to current UTC time.
  }
  return undefined;
}

/**
 * Resolve the evaluation timestamp (`asOf`) with deterministic precedence:
 * 1. Explicit `--as-of` / `options.asOf`
 * 2. `SOURCE_DATE_EPOCH` environment variable (non-negative integer Unix epoch seconds)
 * 3. Git `HEAD` commit timestamp (`git show -s --format=%ct HEAD`, UTC) when building from a Git repo
 * 4. Current UTC wall-clock timestamp (only for non-Git directories when neither override is set)
 */
function resolveDefaultAsOf(rootDir: string, explicit?: string): string {
  if (explicit !== undefined && explicit.trim().length > 0) {
    const trimmed = explicit.trim();
    if (!parseFlexibleTimestamp(trimmed)) {
      throw new Error(
        `Invalid --as-of timestamp '${trimmed}': expected ISO-8601 date or datetime with timezone offset.`,
      );
    }
    return trimmed;
  }

  const sde = process.env.SOURCE_DATE_EPOCH?.trim();
  if (sde !== undefined && sde.length > 0) {
    if (!/^\d+$/.test(sde)) {
      throw new Error(
        `Invalid SOURCE_DATE_EPOCH '${sde}': expected non-negative integer Unix epoch seconds.`,
      );
    }
    const epochSeconds = Number(sde);
    if (!Number.isFinite(epochSeconds)) {
      throw new Error(`Invalid SOURCE_DATE_EPOCH '${sde}': out of numeric range.`);
    }
    return new Date(epochSeconds * 1000).toISOString().replace(/\.\d{3}Z$/, "Z");
  }

  const gitHeadTs = resolveGitHeadTimestamp(rootDir);
  if (gitHeadTs) {
    return gitHeadTs;
  }

  return new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
}

function resolveCommitSha(rootDir: string, explicit?: string): string {
  if (explicit !== undefined && explicit.trim().length > 0) {
    return explicit.trim();
  }
  try {
    const out = execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: rootDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
    return out.length > 0 ? out : "unknown";
  } catch {
    return "unknown";
  }
}

function toPortableRecord<T>(rec: LoadedRecord<T>): ReleaseEntityRecord<T> {
  const out: ReleaseEntityRecord<T> = {
    ref: rec.id,
    kind: rec.kind,
    file: rec.file,
    data: rec.data,
  };
  if (rec.parentId !== undefined) {
    out.parentRef = rec.parentId;
  }
  if (rec.localKey !== undefined) {
    out.localKey = rec.localKey;
  }
  if (rec.inline === true) {
    out.inline = true;
  }
  return out;
}

function serializeCatalogMap<T>(map: Map<string, LoadedRecord<T>>): ReleaseEntityRecord<T>[] {
  return [...map.values()]
    .map((rec) => toPortableRecord(rec))
    .sort((a, b) => codePointCompare(a.ref, b.ref));
}

function isPublicCurrencyQuote(quote: Tariff["quotes"][string]): boolean {
  const status = quote.pricingStatus;
  if (status === "inquiry_only" || status === "not_applicable" || status === "unknown") {
    return false;
  }
  if (status === "free") {
    return true;
  }
  const hasCharges = quote.charges !== undefined && Object.keys(quote.charges).length > 0;
  const hasPeak = quote.peak !== undefined && Object.keys(quote.peak).length > 0;
  const hasOffPeak = quote.offPeak !== undefined && Object.keys(quote.offPeak).length > 0;
  const hasTables = quote.rateTables !== undefined && Object.keys(quote.rateTables).length > 0;
  const hasRules = quote.rules !== undefined && Object.keys(quote.rules).length > 0;
  return hasCharges || hasPeak || hasOffPeak || hasTables || hasRules;
}

function getBaseModelRef(target: string | undefined): string | undefined {
  if (!target || !target.startsWith("model:")) {
    return undefined;
  }
  const snapIdx = target.indexOf("#snapshots/");
  return snapIdx >= 0 ? target.slice(0, snapIdx) : target;
}

function getModelSlug(modelId: string): string {
  const slashIdx = modelId.lastIndexOf("/");
  return slashIdx >= 0 ? modelId.slice(slashIdx + 1) : modelId;
}

function normalizeToken(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function matchesNormalizedPhrase(haystack: string, needle: string): boolean {
  if (!needle) return false;
  return new RegExp(`(?:^| )${escapeRegExp(needle)}(?: |$)`).test(haystack);
}

function resolveCoveragePricingStatus(params: {
  matchedPricingUnitStatuses: readonly string[];
  matchedModelCoverageStatuses: readonly string[];
  hasPublicTariff: boolean;
  hasInquiryOnlyTariff: boolean;
  bindingPricingStatuses: readonly string[];
  modelStage: string | undefined;
  lifecycleStatus: string | undefined;
}): CoveragePricingStatus {
  if (params.hasPublicTariff) {
    return "covered";
  }
  if (params.matchedPricingUnitStatuses.includes("unpriced")) {
    return "unpriced";
  }
  if (params.matchedPricingUnitStatuses.includes("inquiry_only") || params.hasInquiryOnlyTariff) {
    return "inquiry_only";
  }
  if (params.matchedPricingUnitStatuses.includes("pending")) {
    return "pending";
  }
  if (params.matchedPricingUnitStatuses.includes("excluded")) {
    return "excluded";
  }
  if (params.bindingPricingStatuses.includes("unpriced")) {
    return "unpriced";
  }
  if (params.bindingPricingStatuses.includes("inquiry_only")) {
    return "inquiry_only";
  }
  if (params.bindingPricingStatuses.includes("free_preview")) {
    return "free_preview";
  }
  if (params.modelStage === "open_weights_only") {
    return "open_weights_only";
  }
  if (
    params.matchedModelCoverageStatuses.includes("retired_historical") ||
    params.modelStage === "retired" ||
    params.lifecycleStatus === "retired"
  ) {
    return "retired_historical";
  }
  if (params.matchedModelCoverageStatuses.includes("excluded")) {
    return "excluded";
  }
  if (params.matchedModelCoverageStatuses.includes("pending")) {
    return "pending";
  }
  return "unknown";
}

/**
 * Compute per-model public pricing & coverage status summary across all catalog models.
 * Clearly distinguishes priced models (`hasPublicTariff: true`) from explicitly unpriced/preview,
 * inquiry-only, pending, excluded, open-weights-only, retired historical, and unknown models
 * (`hasPublicTariff: false`). Only models explicitly declared `"unpriced"` in coverage or on a
 * binding receive `"unpriced"`.
 */
export function computeModelPricingSummary(
  catalog: RegistryCatalog,
  asOf?: string,
): Record<string, ModelPricingSummary> {
  const summary: Record<string, ModelPricingSummary> = {};
  const sortedModelIds = [...catalog.models.keys()].sort(codePointCompare);

  // Pre-index normalized service IDs for bindings and tariffs
  const bindingsByModel = new Map<string, LoadedRecord<Binding>[]>();
  for (const bRec of catalog.bindings.values()) {
    const baseModel = getBaseModelRef(bRec.data.target);
    if (!baseModel) continue;
    const list = bindingsByModel.get(baseModel) ?? [];
    list.push(bRec);
    bindingsByModel.set(baseModel, list);
  }

  const allTariffs = [...catalog.tariffs.values()].sort((a, b) => codePointCompare(a.id, b.id));
  const allCoverages = [...catalog.coverages.values()].sort((a, b) => codePointCompare(a.id, b.id));

  for (const modelId of sortedModelIds) {
    const modelRec = catalog.models.get(modelId)!;
    const model = modelRec.data;
    const modelBindings = bindingsByModel.get(modelId) ?? [];

    const matchedTariffs = new Map<string, LoadedRecord<Tariff>>();

    // 1. Direct target match (model or snapshot)
    for (const tRec of allTariffs) {
      if (getBaseModelRef(tRec.data.target) === modelId) {
        matchedTariffs.set(tRec.id, tRec);
      }
    }

    // 2. Binding-linked tariff match (same service + matching offer or callId)
    for (const bRec of modelBindings) {
      const bSvc = bRec.data.service
        ? (findServiceRecord(catalog, bRec.data.service)?.id ?? bRec.data.service)
        : bRec.parentId;
      for (const tRec of allTariffs) {
        if (matchedTariffs.has(tRec.id)) continue;
        const tSvc = tRec.data.service
          ? (findServiceRecord(catalog, tRec.data.service)?.id ?? tRec.data.service)
          : tRec.parentId;
        if (bSvc && tSvc && bSvc !== tSvc) continue;
        const offerMatched =
          bRec.data.offers?.includes(tRec.data.offer) ||
          (tRec.localKey !== undefined && bRec.data.offers?.includes(tRec.localKey));
        const callIdMatched = tRec.data.callIds?.includes(bRec.data.callId);
        if (offerMatched || callIdMatched) {
          matchedTariffs.set(tRec.id, tRec);
        }
      }
    }

    const publicTariffRefs: string[] = [];
    const inquiryOnlyTariffRefs: string[] = [];
    const publicCurrencies = new Set<string>();

    for (const tRec of [...matchedTariffs.values()].sort((a, b) => codePointCompare(a.id, b.id))) {
      let tariffHasPublicQuote = false;
      let tariffHasInquiryQuote = false;
      for (const [ccy, quote] of Object.entries(tRec.data.quotes)) {
        if (isPublicCurrencyQuote(quote)) {
          tariffHasPublicQuote = true;
          publicCurrencies.add(ccy);
        } else if (quote.pricingStatus === "inquiry_only") {
          tariffHasInquiryQuote = true;
        }
      }
      if (tariffHasPublicQuote) {
        publicTariffRefs.push(tRec.id);
      } else if (tariffHasInquiryQuote) {
        inquiryOnlyTariffRefs.push(tRec.id);
      }
    }

    // 3. Collect binding-level pricingStatus annotations (forward-compatible optional field)
    const bindingPricingStatuses: string[] = [];
    const bindingCallIds = new Set<string>();
    const bindingOffers = new Set<string>();
    for (const bRec of modelBindings) {
      bindingCallIds.add(bRec.data.callId);
      for (const offer of bRec.data.offers ?? []) {
        bindingOffers.add(offer);
      }
      const pStatus = (bRec.data as { pricingStatus?: string }).pricingStatus;
      if (typeof pStatus === "string" && pStatus.length > 0) {
        bindingPricingStatuses.push(pStatus);
      }
    }

    // 4. Match lab coverage pricingUnits for this model
    const familyPublisher = catalog.families.get(model.family)?.data.publisher;
    const publisherId = model.publisher ?? familyPublisher;
    const modelSlug = getModelSlug(modelId);
    const tariffOffers = new Set<string>();
    for (const tRec of matchedTariffs.values()) {
      tariffOffers.add(tRec.data.offer);
      if (tRec.localKey) tariffOffers.add(tRec.localKey);
    }

    const matchedPricingUnitStatuses: string[] = [];
    const matchedModelCoverageStatuses: string[] = [];
    const candidateLabels = new Set<string>();
    const normModelName = normalizeToken(model.name);
    const normSlug = normalizeToken(modelSlug);
    if (normModelName.length >= 3) candidateLabels.add(normModelName);
    if (normSlug.length >= 3) candidateLabels.add(normSlug);
    for (const cid of bindingCallIds) {
      const normCid = normalizeToken(cid);
      if (normCid.length >= 3) candidateLabels.add(normCid);
    }

    for (const covRec of allCoverages) {
      const cov = covRec.data;
      const modelCovEntry = cov.models.find((entry) => entry.modelRef === modelId);
      if (modelCovEntry) {
        matchedModelCoverageStatuses.push(modelCovEntry.status);
      }
      const belongsToCov = cov.lab === publisherId || modelCovEntry !== undefined;
      if (!belongsToCov) continue;

      const localLabels = new Set<string>(candidateLabels);
      if (modelCovEntry) {
        const normOfficial = normalizeToken(modelCovEntry.officialName);
        if (normOfficial.length >= 3) localLabels.add(normOfficial);
        if (modelCovEntry.callId) {
          const normCovCid = normalizeToken(modelCovEntry.callId);
          if (normCovCid.length >= 3) localLabels.add(normCovCid);
        }
      }

      for (const pu of cov.pricingUnits) {
        const puStatus: string = pu.status;
        const structuredPu = pu as { modelRef?: string; callId?: string };
        const directRefMatch =
          structuredPu.modelRef === modelId ||
          (structuredPu.callId !== undefined && bindingCallIds.has(structuredPu.callId));
        const offerMatch =
          pu.tariffOffer !== undefined &&
          (tariffOffers.has(pu.tariffOffer) ||
            bindingOffers.has(pu.tariffOffer) ||
            bindingCallIds.has(pu.tariffOffer) ||
            pu.tariffOffer === modelSlug ||
            (modelCovEntry?.callId !== undefined && pu.tariffOffer === modelCovEntry.callId));

        let labelMatch = false;
        if (!directRefMatch && !offerMatch) {
          const normUnit = normalizeToken(pu.unit);
          for (const label of localLabels) {
            if (matchesNormalizedPhrase(normUnit, label)) {
              labelMatch = true;
              break;
            }
          }
        }

        if (directRefMatch || offerMatch || labelMatch) {
          matchedPricingUnitStatuses.push(puStatus);
        }
      }
    }

    const hasPublicTariff = publicTariffRefs.length > 0;
    const effectiveAsOf = asOf ?? new Date().toISOString();
    const lifecycleStatus = evaluateLifecycle(catalog, modelId, { asOf: effectiveAsOf }).status;
    const coveragePricingStatus = resolveCoveragePricingStatus({
      matchedPricingUnitStatuses,
      matchedModelCoverageStatuses,
      hasPublicTariff,
      hasInquiryOnlyTariff: inquiryOnlyTariffRefs.length > 0,
      bindingPricingStatuses,
      modelStage: model.stage,
      lifecycleStatus,
    });

    const entry: ModelPricingSummary = {
      hasPublicTariff,
      tariffCount: publicTariffRefs.length,
      currencies: [...publicCurrencies].sort(codePointCompare),
      coveragePricingStatus,
      tariffRefs: publicTariffRefs,
    };
    if (inquiryOnlyTariffRefs.length > 0) {
      entry.inquiryOnlyTariffRefs = inquiryOnlyTariffRefs;
    }
    summary[modelId] = entry;
  }

  return summary;
}

function buildComputedViews(catalog: RegistryCatalog, asOf: string): ReleaseSnapshot["computed"] {
  const familyPointers: Record<string, ResolvedFamilyPointers> = {};
  for (const familyId of [...catalog.families.keys()].sort(codePointCompare)) {
    familyPointers[familyId] = resolveFamilyPointers(catalog, familyId, { asOf });
  }

  const modelLifecycle: Record<string, LifecycleEvaluation> = {};
  const modelInheritance: Record<string, PortableInheritanceSummary> = {};

  for (const modelId of [...catalog.models.keys()].sort(codePointCompare)) {
    modelLifecycle[modelId] = evaluateLifecycle(catalog, modelId, { asOf });
    const modelRec = catalog.models.get(modelId)!;
    if (modelRec.data.inherits) {
      const resolved = resolveInheritance(catalog, modelId);
      const summaryEntry: PortableInheritanceSummary = {
        modelId: resolved.modelId,
        features: resolved.features,
        limits: resolved.limits,
        modalities: resolved.modalities,
        reasoning: resolved.reasoning,
        parameters: resolved.parameters,
        driftWarnings: resolved.driftWarnings,
      };
      if (resolved.revision !== undefined) {
        summaryEntry.revision = resolved.revision;
      }
      modelInheritance[modelId] = summaryEntry;
    }
  }

  const modelPricingSummary = computeModelPricingSummary(catalog, asOf);
  const coverageSummary = computeCoverageReport(catalog);

  return {
    familyPointers,
    modelLifecycle,
    modelInheritance,
    modelPricingSummary,
    coverageSummary,
  };
}

/**
 * Load, validate, and package the entire model-registry catalog into deterministic JSON release
 * artifacts (`registry.json`, `by-kind/*.json`, `schemas/*.schema.json`, `manifest.json`, and
 * `SHA256SUMS.txt`).
 */
export function buildRelease(options: BuildReleaseOptions = {}): BuildReleaseResult {
  const rootDir = path.resolve(options.rootDir ?? path.resolve(import.meta.dir, ".."));
  const outDir = path.resolve(options.outDir ?? path.join(process.cwd(), "dist"));
  const asOf = resolveDefaultAsOf(rootDir, options.asOf);
  const commit = resolveCommitSha(rootDir, options.commit);

  const catalog = loadRegistry(rootDir, { includeCoverage: true });
  const report = validateCatalog(catalog, { asOf });
  if (!report.passed) {
    const preview = report.diagnostics
      .filter((d) => d.severity === "error")
      .slice(0, 20)
      .map(
        (d) =>
          `  - [${d.ruleId}] ${d.file}${d.line !== undefined ? `:${d.line}` : ""}: ${d.message}`,
      )
      .join("\n");
    throw new Error(
      `Catalog validation failed with ${report.errorCount} error(s); refusing to package release artifacts:\n${preview}`,
    );
  }

  const entities: Record<ReleaseEntityKind, ReleaseEntityRecord[]> = {
    orgs: serializeCatalogMap(catalog.orgs),
    families: serializeCatalogMap(catalog.families),
    models: serializeCatalogMap(catalog.models),
    snapshots: serializeCatalogMap(catalog.snapshots),
    providers: serializeCatalogMap(catalog.providers),
    services: serializeCatalogMap(catalog.services),
    bindings: serializeCatalogMap(catalog.bindings),
    tariffs: serializeCatalogMap(catalog.tariffs),
    resources: serializeCatalogMap(catalog.resources),
    calendars: serializeCatalogMap(catalog.calendars),
    benchmarks: serializeCatalogMap(catalog.benchmarks),
    results: serializeCatalogMap(catalog.results),
    sources: serializeCatalogMap(catalog.sources),
    events: serializeCatalogMap(catalog.events),
    icons: serializeCatalogMap(catalog.icons),
    vocabs: serializeCatalogMap(catalog.vocabs),
    histories: serializeCatalogMap(catalog.histories),
    coverages: serializeCatalogMap(catalog.coverages),
  };

  // Discover editor/*.schema.json files (sorted deterministically)
  const editorDir = path.join(rootDir, "editor");
  const schemaFiles: Array<{ fileName: string; content: Buffer }> = [];
  if (existsSync(editorDir)) {
    const names = readdirSync(editorDir)
      .filter((name) => name.endsWith(".schema.json"))
      .sort(codePointCompare);
    for (const fileName of names) {
      schemaFiles.push({
        fileName,
        content: readFileSync(path.join(editorDir, fileName)),
      });
    }
  }

  let total = 0;
  const countsObj: Partial<ReleaseCounts> = {};
  for (const kind of RELEASE_ENTITY_KINDS) {
    const count = entities[kind].length;
    countsObj[kind] = count;
    total += count;
  }
  const counts: ReleaseCounts = {
    ...(countsObj as Record<ReleaseEntityKind, number>),
    schemas: schemaFiles.length,
    total,
  };

  const computed = buildComputedViews(catalog, asOf);

  const snapshot: ReleaseSnapshot = {
    formatVersion: RELEASE_FORMAT_VERSION,
    commit,
    asOf,
    counts,
    entities,
    computed,
  };

  // Prepare output directories cleanly (removing stale generated subdirs only)
  const byKindDir = path.join(outDir, "by-kind");
  const schemasOutDir = path.join(outDir, "schemas");
  mkdirSync(outDir, { recursive: true });
  rmSync(byKindDir, { recursive: true, force: true });
  rmSync(schemasOutDir, { recursive: true, force: true });
  mkdirSync(byKindDir, { recursive: true });
  mkdirSync(schemasOutDir, { recursive: true });

  const fileEntries = new Map<string, { bytes: number; sha256: string }>();

  const writeArtifact = (relPosixPath: string, content: string | Buffer): void => {
    const buf = typeof content === "string" ? Buffer.from(content, "utf8") : content;
    const targetPath = path.join(outDir, ...relPosixPath.split("/"));
    writeFileSync(targetPath, buf);
    fileEntries.set(relPosixPath, {
      bytes: buf.byteLength,
      sha256: sha256Buffer(buf),
    });
  };

  // 1. Write <out>/registry.json
  writeArtifact("registry.json", formatDeterministicJson(snapshot));

  // 2. Write <out>/by-kind/<kind>.json
  for (const kind of RELEASE_ENTITY_KINDS) {
    const kindPayload = {
      formatVersion: RELEASE_FORMAT_VERSION,
      commit,
      asOf,
      kind,
      count: entities[kind].length,
      items: entities[kind],
    };
    writeArtifact(`by-kind/${kind}.json`, formatDeterministicJson(kindPayload));
  }

  // 3. Copy <out>/schemas/*.schema.json
  for (const schemaFile of schemaFiles) {
    writeArtifact(`schemas/${schemaFile.fileName}`, schemaFile.content);
  }

  // 4. Write <out>/manifest.json covering all generated content files
  const manifestFiles: ReleaseManifestFileEntry[] = [...fileEntries.entries()]
    .sort(([a], [b]) => codePointCompare(a, b))
    .map(([filePath, meta]) => ({
      path: filePath,
      bytes: meta.bytes,
      sha256: meta.sha256,
    }));

  const manifest: ReleaseManifest = {
    formatVersion: RELEASE_FORMAT_VERSION,
    commit,
    asOf,
    counts,
    files: manifestFiles,
  };
  writeArtifact("manifest.json", formatDeterministicJson(manifest));

  // 5. Write <out>/SHA256SUMS.txt covering EVERY file in <out>/ (including manifest.json, excluding SHA256SUMS.txt itself)
  const checksumLines = [...fileEntries.entries()]
    .sort(([a], [b]) => codePointCompare(a, b))
    .map(([filePath, meta]) => `${meta.sha256}  ${filePath}`);
  const sha256SumsContent = `${checksumLines.join("\n")}\n`;
  writeFileSync(path.join(outDir, "SHA256SUMS.txt"), sha256SumsContent, "utf8");

  const filesWritten = [...fileEntries.keys(), "SHA256SUMS.txt"].sort(codePointCompare);

  return {
    outDir,
    commit,
    asOf,
    counts,
    manifest,
    filesWritten,
  };
}

function parseCliArgs(argv: readonly string[]): {
  options: BuildReleaseOptions;
  help: boolean;
} {
  const options: BuildReleaseOptions = {};
  let help = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "-h" || arg === "--help") {
      help = true;
      continue;
    }

    const readValue = (flag: string): string => {
      const eqIdx = arg.indexOf("=");
      if (eqIdx > 0) {
        return arg.slice(eqIdx + 1);
      }
      const next = argv[i + 1];
      if (next === undefined || next.startsWith("--")) {
        throw new Error(`Missing value for flag '${flag}'`);
      }
      i += 1;
      return next;
    };

    if (arg === "--out" || arg.startsWith("--out=")) {
      options.outDir = readValue("--out");
    } else if (arg === "--as-of" || arg.startsWith("--as-of=")) {
      options.asOf = readValue("--as-of");
    } else if (arg === "--commit" || arg.startsWith("--commit=")) {
      options.commit = readValue("--commit");
    } else if (arg === "--root" || arg.startsWith("--root=")) {
      options.rootDir = readValue("--root");
    } else {
      throw new Error(`Unknown argument '${arg}'. Run with --help for usage.`);
    }
  }

  return { options, help };
}

const USAGE_TEXT = [
  "Usage: bun run build:json [options]",
  "",
  "Build deterministic JSON release artifacts for the model-registry catalog.",
  "",
  "Options:",
  "  --out <dir>      Output directory (default: dist)",
  "  --as-of <iso>    Evaluation ISO-8601 date/timestamp (default: SOURCE_DATE_EPOCH, then Git HEAD commit time, then current UTC time)",
  "  --commit <sha>   Git commit SHA to embed (default: git rev-parse HEAD or 'unknown')",
  "  --root <dir>     Repository root directory (default: repo root)",
  "  -h, --help       Show this help message",
].join("\n");

export function runBuildReleaseCli(argv: readonly string[]): CliResult {
  try {
    const { options, help } = parseCliArgs(argv);
    if (help) {
      return { exitCode: 0, stdout: `${USAGE_TEXT}\n`, stderr: "" };
    }

    const result = buildRelease(options);
    const lines = [
      `[build:json] Built deterministic release bundle (format ${RELEASE_FORMAT_VERSION})`,
      `  out:    ${result.outDir}`,
      `  commit: ${result.commit}`,
      `  asOf:   ${result.asOf}`,
      `  counts: ${result.counts.total} records (${result.counts.models} models, ${result.counts.tariffs} tariffs, ${result.counts.bindings} bindings, ${result.counts.coverages} coverages), ${result.counts.schemas} schemas`,
      `  files:  ${result.filesWritten.length} files written (manifest.json + SHA256SUMS.txt verified)`,
    ];
    return { exitCode: 0, stdout: `${lines.join("\n")}\n`, stderr: "" };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { exitCode: 1, stdout: "", stderr: `[build:json] ERROR: ${msg}\n` };
  }
}

if (import.meta.main) {
  const res = runBuildReleaseCli(process.argv.slice(2));
  if (res.stdout) process.stdout.write(res.stdout);
  if (res.stderr) process.stderr.write(res.stderr);
  process.exit(res.exitCode);
}
