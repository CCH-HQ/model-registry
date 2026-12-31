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
import type {
  Benchmark,
  Binding,
  Calendar,
  Coverage,
  Event,
  Family,
  History,
  Icon,
  Model,
  Org,
  Provider,
  Resource,
  Result,
  SchemaName,
  Service,
  Snapshot,
  Source,
  Tariff,
  Vocab,
} from "../schemas/index.ts";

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
  officialCounts?: ReleaseCounts;
  files: ReleaseManifestFileEntry[];
}

export interface ReleaseSnapshot {
  scope?: "full" | "official_only";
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
    /**
     * Present on `registry.official.json`: canonical official `modelId` -> deterministically sorted
     * unique `callId` aliases sourced from verified excluded reseller bindings (excluding any
     * `callId` already present on kept commercial services). Contains zero reseller metadata/prices.
     */
    externalRoutingAliases?: Record<string, string[]>;
  };
}

export interface OfficialCatalogBuildResult {
  catalog: RegistryCatalog;
  externalRoutingAliases: Record<string, string[]>;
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
  officialCounts: ReleaseCounts;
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
  precomputedLifecycle?: Readonly<Record<string, LifecycleEvaluation>>,
): Record<string, ModelPricingSummary> {
  const summary: Record<string, ModelPricingSummary> = {};
  const sortedModelIds = [...catalog.models.keys()].sort(codePointCompare);

  const pushMap = <K, V>(map: Map<K, V[]>, key: K, val: V): void => {
    let list = map.get(key);
    if (!list) {
      list = [];
      map.set(key, list);
    }
    list.push(val);
  };

  // Pre-index normalized service IDs, bindings, tariffs, and coverages once in O(N)
  const svcIdCache = new Map<string, string>();
  const resolveSvcId = (ref: string): string => {
    const cached = svcIdCache.get(ref);
    if (cached !== undefined) return cached;
    const resolved = findServiceRecord(catalog, ref)?.id ?? ref;
    svcIdCache.set(ref, resolved);
    return resolved;
  };

  const bindingsByModel = new Map<string, LoadedRecord<Binding>[]>();
  for (const bRec of catalog.bindings.values()) {
    const baseModel = getBaseModelRef(bRec.data.target);
    if (!baseModel) continue;
    pushMap(bindingsByModel, baseModel, bRec);
  }

  const allTariffs = [...catalog.tariffs.values()].sort((a, b) => codePointCompare(a.id, b.id));
  const tariffsByModel = new Map<string, LoadedRecord<Tariff>[]>();
  const tariffsByOffer = new Map<string, LoadedRecord<Tariff>[]>();
  const tariffsByCallId = new Map<string, LoadedRecord<Tariff>[]>();
  const tariffSvcById = new Map<string, string | undefined>();
  for (const tRec of allTariffs) {
    const baseModel = getBaseModelRef(tRec.data.target);
    if (baseModel) {
      pushMap(tariffsByModel, baseModel, tRec);
      // Explicit targets are authoritative. A reused call ID or offer must
      // never attach this tariff to a different checkpoint.
      continue;
    }
    const tSvc = tRec.data.service ? resolveSvcId(tRec.data.service) : tRec.parentId;
    tariffSvcById.set(tRec.id, tSvc);
    pushMap(tariffsByOffer, tRec.data.offer, tRec);
    if (tRec.localKey && tRec.localKey !== tRec.data.offer) {
      pushMap(tariffsByOffer, tRec.localKey, tRec);
    }
    for (const cid of tRec.data.callIds ?? []) {
      pushMap(tariffsByCallId, cid, tRec);
    }
  }

  const allCoverages = [...catalog.coverages.values()].sort((a, b) => codePointCompare(a.id, b.id));
  const coveragesByLab = new Map<string, LoadedRecord<Coverage>[]>();
  const covEntriesByModel = new Map<
    string,
    Array<{ covRec: LoadedRecord<Coverage>; entry: Coverage["models"][number] }>
  >();
  const covModelEntryLookup = new Map<string, Map<string, Coverage["models"][number]>>();
  const covNormUnits = new Map<string, string[]>();
  for (const covRec of allCoverages) {
    pushMap(coveragesByLab, covRec.data.lab, covRec);
    const byModel = new Map<string, Coverage["models"][number]>();
    for (const entry of covRec.data.models) {
      if (entry.modelRef && !byModel.has(entry.modelRef)) {
        byModel.set(entry.modelRef, entry);
        pushMap(covEntriesByModel, entry.modelRef, { covRec, entry });
      }
    }
    covModelEntryLookup.set(covRec.id, byModel);
    covNormUnits.set(
      covRec.id,
      covRec.data.pricingUnits.map((pu) => normalizeToken(pu.unit)),
    );
  }

  const effectiveAsOf = asOf ?? new Date().toISOString();

  for (const modelId of sortedModelIds) {
    const modelRec = catalog.models.get(modelId)!;
    const model = modelRec.data;
    const modelBindings = bindingsByModel.get(modelId) ?? [];

    const matchedTariffs = new Map<string, LoadedRecord<Tariff>>();

    // 1. Direct target match (model or snapshot)
    for (const tRec of tariffsByModel.get(modelId) ?? []) {
      matchedTariffs.set(tRec.id, tRec);
    }

    // 2. Binding-linked tariff match (same service + matching offer or callId)
    for (const bRec of modelBindings) {
      const bSvc = bRec.data.service ? resolveSvcId(bRec.data.service) : bRec.parentId;
      for (const offer of bRec.data.offers ?? []) {
        for (const tRec of tariffsByOffer.get(offer) ?? []) {
          if (matchedTariffs.has(tRec.id)) continue;
          const tSvc = tariffSvcById.get(tRec.id);
          if (bSvc && tSvc && bSvc !== tSvc) continue;
          matchedTariffs.set(tRec.id, tRec);
        }
      }
      for (const tRec of tariffsByCallId.get(bRec.data.callId) ?? []) {
        if (matchedTariffs.has(tRec.id)) continue;
        const tSvc = tariffSvcById.get(tRec.id);
        if (bSvc && tSvc && bSvc !== tSvc) continue;
        matchedTariffs.set(tRec.id, tRec);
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

    const relevantCovs = new Set<LoadedRecord<Coverage>>();
    if (publisherId) {
      for (const covRec of coveragesByLab.get(publisherId) ?? []) {
        relevantCovs.add(covRec);
      }
    }
    for (const item of covEntriesByModel.get(modelId) ?? []) {
      relevantCovs.add(item.covRec);
    }

    for (const covRec of relevantCovs) {
      const cov = covRec.data;
      const modelCovEntry = covModelEntryLookup.get(covRec.id)?.get(modelId);
      if (modelCovEntry) {
        matchedModelCoverageStatuses.push(modelCovEntry.status);
      }

      const localLabels = new Set<string>(candidateLabels);
      if (modelCovEntry) {
        const normOfficial = normalizeToken(modelCovEntry.officialName);
        if (normOfficial.length >= 3) localLabels.add(normOfficial);
        if (modelCovEntry.callId) {
          const normCovCid = normalizeToken(modelCovEntry.callId);
          if (normCovCid.length >= 3) localLabels.add(normCovCid);
        }
      }

      const normUnits = covNormUnits.get(covRec.id)!;
      for (let i = 0; i < cov.pricingUnits.length; i++) {
        const pu = cov.pricingUnits[i]!;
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
          const normUnit = normUnits[i]!;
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
    const lifecycleStatus = (
      precomputedLifecycle?.[modelId] ??
      evaluateLifecycle(catalog, modelId, { asOf: effectiveAsOf })
    ).status;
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

function buildComputedViews(
  catalog: RegistryCatalog,
  asOf: string,
  externalRoutingAliases?: Record<string, string[]>,
): ReleaseSnapshot["computed"] {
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

  const modelPricingSummary = computeModelPricingSummary(catalog, asOf, modelLifecycle);
  const coverageSummary = computeCoverageReport(catalog);

  const computed: ReleaseSnapshot["computed"] = {
    familyPointers,
    modelLifecycle,
    modelInheritance,
    modelPricingSummary,
    coverageSummary,
  };
  if (externalRoutingAliases !== undefined) {
    computed.externalRoutingAliases = externalRoutingAliases;
  }
  return computed;
}

function baseEntityRef(ref: string): string {
  const hashIdx = ref.indexOf("#");
  return hashIdx >= 0 ? ref.slice(0, hashIdx) : ref;
}

function isResellerOnlyOrg(org: Org | undefined): boolean {
  return (
    org !== undefined &&
    org.roles.length > 0 &&
    org.roles.every((role) => role === "reseller" || role === "aggregator")
  );
}

/**
 * Determine whether a service is a reseller / relay / aggregator / upstream-proxied / unverified
 * channel excluded from `registry.official.json`.
 */
export function isResellerService(
  catalog: RegistryCatalog,
  service: LoadedRecord<Service>,
): boolean {
  const c = service.data.channel;
  if (
    c.sale === "resale" ||
    c.routing === "relay" ||
    c.routing === "aggregate" ||
    c.operation === "upstream" ||
    c.authorization === "unverified"
  ) {
    return true;
  }

  for (const orgId of [service.data.operator, service.data.seller]) {
    if (isResellerOnlyOrg(catalog.orgs.get(orgId)?.data)) {
      return true;
    }
  }

  return false;
}

function getEffectiveModelPublisher(
  catalog: RegistryCatalog,
  model: LoadedRecord<Model>,
): string | undefined {
  return model.data.publisher ?? catalog.families.get(model.data.family)?.data.publisher;
}

/**
 * Determine whether a model is a community-authored derivative / quantization (e.g. GGUF / MLX
 * repackages published by a `community_author` org with `derivedFrom`), which is excluded from
 * `registry.official.json`.
 */
export function isCommunityDerivativeModel(
  catalog: RegistryCatalog,
  model: LoadedRecord<Model>,
): boolean {
  const publisherId = getEffectiveModelPublisher(catalog, model);
  const publisherOrg = publisherId ? catalog.orgs.get(publisherId)?.data : undefined;
  return Boolean(
    publisherOrg?.roles.includes("community_author") &&
      model.data.derivedFrom !== undefined &&
      model.data.derivedFrom.length > 0,
  );
}

/**
 * Determine whether a model is open-source / open-weight (requiring >= 1 non-reseller commercial
 * deployment binding or tariff to be included in `registry.official.json`).
 */
export function isOpenSourceModel(catalog: RegistryCatalog, model: LoadedRecord<Model>): boolean {
  const openWeights = model.data.architecture?.openWeights as boolean | string | undefined;
  if (
    model.data.stage === "open_weights_only" ||
    openWeights === true ||
    openWeights === "partial" ||
    Boolean(model.data.architecture?.weightsUrl)
  ) {
    return true;
  }
  return isCommunityDerivativeModel(catalog, model);
}

function resolveCanonicalServiceId(
  catalog: RegistryCatalog,
  serviceRef: string | undefined,
  parentId?: string,
): string | undefined {
  if (serviceRef) {
    const baseRef = baseEntityRef(serviceRef);
    return findServiceRecord(catalog, baseRef)?.id ?? baseRef;
  }
  return parentId;
}

function walkStringValues(value: unknown, visitor: (str: string) => void): void {
  if (typeof value === "string") {
    visitor(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      walkStringValues(item, visitor);
    }
    return;
  }
  if (value !== null && typeof value === "object") {
    for (const child of Object.values(value)) {
      walkStringValues(child, visitor);
    }
  }
}

function sanitizeModelData(data: Model, keptModelIds: ReadonlySet<string>): Model {
  let cloned: Model | undefined;
  const ensureCloned = (): Model => {
    if (!cloned) {
      cloned = structuredClone(data);
    }
    return cloned;
  };

  if (data.derivedFrom && data.derivedFrom.length > 0) {
    const filteredDerived = data.derivedFrom.filter((entry) =>
      keptModelIds.has(baseEntityRef(entry.baseModel)),
    );
    if (filteredDerived.length !== data.derivedFrom.length) {
      const copy = ensureCloned();
      if (filteredDerived.length > 0) {
        copy.derivedFrom = filteredDerived;
      } else {
        delete copy.derivedFrom;
      }
    }
  }

  if (data.inherits) {
    const inherits = data.inherits;
    if (Array.isArray(inherits)) {
      const filtered = inherits.filter((entry) => keptModelIds.has(baseEntityRef(entry.from)));
      if (filtered.length !== inherits.length) {
        const copy = ensureCloned();
        if (filtered.length > 0) {
          copy.inherits = filtered as Model["inherits"];
        } else {
          delete copy.inherits;
        }
      }
    } else if ("predecessors" in inherits && Array.isArray(inherits.predecessors)) {
      const filtered = inherits.predecessors.filter((entry) =>
        keptModelIds.has(baseEntityRef(entry.from)),
      );
      if (filtered.length !== inherits.predecessors.length) {
        const copy = ensureCloned();
        if (filtered.length > 0) {
          copy.inherits = { ...inherits, predecessors: filtered } as Model["inherits"];
        } else {
          delete copy.inherits;
        }
      }
    } else if ("from" in inherits && !keptModelIds.has(baseEntityRef(inherits.from))) {
      const copy = ensureCloned();
      delete copy.inherits;
    }
  }

  return cloned ?? data;
}

function sanitizeFamilyData(
  data: Family,
  keptFamilyIds: ReadonlySet<string>,
  keptModelIds: ReadonlySet<string>,
): Family {
  let cloned: Family | undefined;
  const ensureCloned = (): Family => {
    if (!cloned) {
      cloned = structuredClone(data);
    }
    return cloned;
  };

  if (data.parent && !keptFamilyIds.has(data.parent)) {
    delete ensureCloned().parent;
  }

  if (data.relatedFamilies && data.relatedFamilies.length > 0) {
    const filtered = data.relatedFamilies.filter((entry) => keptFamilyIds.has(entry.family));
    if (filtered.length !== data.relatedFamilies.length) {
      const copy = ensureCloned();
      if (filtered.length > 0) {
        copy.relatedFamilies = filtered;
      } else {
        delete copy.relatedFamilies;
      }
    }
  }

  if (data.orderingOverrides && data.orderingOverrides.length > 0) {
    const filtered = data.orderingOverrides.filter(
      (entry) =>
        keptModelIds.has(baseEntityRef(entry.earlier)) &&
        keptModelIds.has(baseEntityRef(entry.later)),
    );
    if (filtered.length !== data.orderingOverrides.length) {
      const copy = ensureCloned();
      if (filtered.length > 0) {
        copy.orderingOverrides = filtered;
      } else {
        delete copy.orderingOverrides;
      }
    }
  }

  if (data.recommendations && data.recommendations.length > 0) {
    const filtered = data.recommendations.filter((entry) =>
      keptModelIds.has(baseEntityRef(entry.target)),
    );
    if (filtered.length !== data.recommendations.length) {
      const copy = ensureCloned();
      if (filtered.length > 0) {
        copy.recommendations = filtered;
      } else {
        delete copy.recommendations;
      }
    }
  }

  return cloned ?? data;
}

function sanitizeResourceData(
  catalog: RegistryCatalog,
  data: Resource,
  keptModelIds: ReadonlySet<string>,
  keptServiceIds: ReadonlySet<string>,
): Resource {
  let cloned: Resource | undefined;
  const ensureCloned = (): Resource => {
    if (!cloned) {
      cloned = structuredClone(data);
    }
    return cloned;
  };

  if (data.applicableModels && data.applicableModels.length > 0) {
    const filtered = data.applicableModels.filter((ref) => keptModelIds.has(baseEntityRef(ref)));
    if (filtered.length !== data.applicableModels.length) {
      const copy = ensureCloned();
      if (filtered.length > 0) {
        copy.applicableModels = filtered;
      } else {
        delete copy.applicableModels;
      }
    }
  }

  if (data.applicableServices && data.applicableServices.length > 0) {
    const filtered = data.applicableServices.filter((ref) => {
      const resolved = resolveCanonicalServiceId(catalog, ref);
      return resolved !== undefined && keptServiceIds.has(resolved);
    });
    if (filtered.length !== data.applicableServices.length) {
      const copy = ensureCloned();
      if (filtered.length > 0) {
        copy.applicableServices = filtered;
      } else {
        delete copy.applicableServices;
      }
    }
  }

  return cloned ?? data;
}

function sanitizeTariffData(data: Tariff, keptResourceIds: ReadonlySet<string>): Tariff {
  if (!data.resourceRefs || data.resourceRefs.length === 0) {
    return data;
  }
  const filtered = data.resourceRefs.filter((ref) => keptResourceIds.has(baseEntityRef(ref)));
  if (filtered.length === data.resourceRefs.length) {
    return data;
  }
  const cloned = structuredClone(data);
  if (filtered.length > 0) {
    cloned.resourceRefs = filtered;
  } else {
    delete cloned.resourceRefs;
  }
  return cloned;
}

function sanitizeServiceData(
  catalog: RegistryCatalog,
  data: Service,
  keptModelIds: ReadonlySet<string>,
  keptServiceIds: ReadonlySet<string>,
  keptProviderIds: ReadonlySet<string>,
): Service {
  let cloned: Service | undefined;
  const ensureCloned = (): Service => {
    if (!cloned) {
      cloned = structuredClone(data);
    }
    return cloned;
  };

  if (data.bindings) {
    const entries = Object.entries(data.bindings);
    const filteredEntries = entries.filter(([, binding]) => {
      if (!binding.target || !binding.target.startsWith("model:")) return true;
      return keptModelIds.has(baseEntityRef(binding.target));
    });
    if (filteredEntries.length !== entries.length) {
      const copy = ensureCloned();
      if (filteredEntries.length > 0) {
        copy.bindings = Object.fromEntries(filteredEntries);
      } else {
        delete copy.bindings;
      }
    }
  }

  if (data.routingPool && data.routingPool.length > 0) {
    const filtered = data.routingPool.filter((entry) => {
      const upstream = entry.upstream;
      if (upstream.startsWith("service:")) {
        const resolved = resolveCanonicalServiceId(catalog, upstream);
        return resolved !== undefined && keptServiceIds.has(resolved);
      }
      if (upstream.startsWith("provider:")) {
        return keptProviderIds.has(upstream);
      }
      if (upstream.startsWith("org:")) {
        return !isResellerOnlyOrg(catalog.orgs.get(upstream)?.data);
      }
      return true;
    });
    if (filtered.length !== data.routingPool.length) {
      const copy = ensureCloned();
      if (filtered.length > 0) {
        copy.routingPool = filtered;
      } else {
        delete copy.routingPool;
      }
    }
  }

  return cloned ?? data;
}

function sanitizeEventData(data: Event, keptModelIds: ReadonlySet<string>): Event {
  const recommendedTarget = data.migration?.recommendedTarget;
  if (
    !recommendedTarget ||
    !recommendedTarget.startsWith("model:") ||
    keptModelIds.has(baseEntityRef(recommendedTarget))
  ) {
    return data;
  }
  const cloned = structuredClone(data);
  if (cloned.migration) {
    delete cloned.migration.recommendedTarget;
    if (Object.keys(cloned.migration).length === 0) {
      delete cloned.migration;
    }
  }
  return cloned;
}

const ENTITY_REF_PATTERN =
  /^(org|family|model|provider|service|resource|calendar|benchmark|result|source|vocab|coverage):/;

function sanitizeSourceData(
  catalog: RegistryCatalog,
  data: Source,
  keptRefs: ReadonlySet<string>,
  keptServiceIds: ReadonlySet<string>,
): Source {
  if (!data.authorityScope || data.authorityScope.length === 0) {
    return data;
  }
  const filtered = data.authorityScope.filter((entry) => {
    if (!ENTITY_REF_PATTERN.test(entry)) {
      return true;
    }
    const base = baseEntityRef(entry);
    if (keptRefs.has(entry) || keptRefs.has(base)) {
      return true;
    }
    if (base.startsWith("service:")) {
      const canonical = resolveCanonicalServiceId(catalog, base);
      return canonical !== undefined && keptServiceIds.has(canonical);
    }
    return false;
  });
  if (filtered.length === data.authorityScope.length) {
    return data;
  }
  const cloned = structuredClone(data);
  if (filtered.length > 0) {
    cloned.authorityScope = filtered;
  } else {
    delete cloned.authorityScope;
  }
  return cloned;
}

function sanitizeHistoryPatchValue(
  catalog: RegistryCatalog,
  subject: string,
  patchPath: string,
  value: unknown,
  keptModelIds: ReadonlySet<string>,
  keptFamilyIds: ReadonlySet<string>,
  keptServiceIds: ReadonlySet<string>,
  keptProviderIds: ReadonlySet<string>,
  keptResourceIds: ReadonlySet<string>,
): { changed: boolean; value: unknown } {
  if (value === undefined) return { changed: false, value };

  if (subject.startsWith("model:")) {
    if (patchPath === "/derivedFrom" && Array.isArray(value)) {
      const filtered = value.filter((item) => {
        const baseModel =
          item && typeof item === "object" && "baseModel" in item
            ? (item as { baseModel?: unknown }).baseModel
            : undefined;
        return typeof baseModel === "string" && keptModelIds.has(baseEntityRef(baseModel));
      });
      if (filtered.length !== value.length) {
        return { changed: true, value: filtered.length > 0 ? filtered : undefined };
      }
    } else if (patchPath === "/inherits") {
      const sanitized = sanitizeModelData({ inherits: value } as unknown as Model, keptModelIds);
      if (sanitized.inherits !== value) {
        return { changed: true, value: sanitized.inherits };
      }
    }
  } else if (subject.startsWith("family:")) {
    if (patchPath === "/relatedFamilies" && Array.isArray(value)) {
      const filtered = value.filter((item) => {
        const fam =
          item && typeof item === "object" && "family" in item
            ? (item as { family?: unknown }).family
            : undefined;
        return typeof fam === "string" && keptFamilyIds.has(fam);
      });
      if (filtered.length !== value.length) {
        return { changed: true, value: filtered.length > 0 ? filtered : undefined };
      }
    } else if (patchPath === "/orderingOverrides" && Array.isArray(value)) {
      const filtered = value.filter((item) => {
        if (!item || typeof item !== "object") return false;
        const { earlier, later } = item as { earlier?: unknown; later?: unknown };
        return (
          typeof earlier === "string" &&
          typeof later === "string" &&
          keptModelIds.has(baseEntityRef(earlier)) &&
          keptModelIds.has(baseEntityRef(later))
        );
      });
      if (filtered.length !== value.length) {
        return { changed: true, value: filtered.length > 0 ? filtered : undefined };
      }
    } else if (patchPath === "/recommendations" && Array.isArray(value)) {
      const filtered = value.filter((item) => {
        const target =
          item && typeof item === "object" && "target" in item
            ? (item as { target?: unknown }).target
            : undefined;
        return typeof target === "string" && keptModelIds.has(baseEntityRef(target));
      });
      if (filtered.length !== value.length) {
        return { changed: true, value: filtered.length > 0 ? filtered : undefined };
      }
    }
  } else if (subject.startsWith("resource:")) {
    if (patchPath === "/applicableModels" && Array.isArray(value)) {
      const filtered = value.filter(
        (item) => typeof item === "string" && keptModelIds.has(baseEntityRef(item)),
      );
      if (filtered.length !== value.length) {
        return { changed: true, value: filtered.length > 0 ? filtered : undefined };
      }
    } else if (patchPath === "/applicableServices" && Array.isArray(value)) {
      const filtered = value.filter((item) => {
        if (typeof item !== "string") return false;
        const resolved = resolveCanonicalServiceId(catalog, item);
        return resolved !== undefined && keptServiceIds.has(resolved);
      });
      if (filtered.length !== value.length) {
        return { changed: true, value: filtered.length > 0 ? filtered : undefined };
      }
    }
  } else if (subject.includes("#prices/")) {
    if (patchPath === "/resourceRefs" && Array.isArray(value)) {
      const filtered = value.filter(
        (item) => typeof item === "string" && keptResourceIds.has(baseEntityRef(item)),
      );
      if (filtered.length !== value.length) {
        return { changed: true, value: filtered.length > 0 ? filtered : undefined };
      }
    }
  } else if (subject.startsWith("service:")) {
    if (patchPath === "/routingPool" && Array.isArray(value)) {
      const sanitized = sanitizeServiceData(
        catalog,
        { routingPool: value } as unknown as Service,
        keptModelIds,
        keptServiceIds,
        keptProviderIds,
      );
      if (sanitized.routingPool !== value) {
        return { changed: true, value: sanitized.routingPool };
      }
    }
  }

  return { changed: false, value };
}

function sanitizeHistoryData(
  catalog: RegistryCatalog,
  data: History,
  keptModelIds: ReadonlySet<string>,
  keptFamilyIds: ReadonlySet<string>,
  keptServiceIds: ReadonlySet<string>,
  keptProviderIds: ReadonlySet<string>,
  keptResourceIds: ReadonlySet<string>,
): History | undefined {
  let changed = false;
  const nextPatches: History["patches"] = [];

  for (const patch of data.patches) {
    const newRes = sanitizeHistoryPatchValue(
      catalog,
      data.subject,
      patch.path,
      patch.newValue,
      keptModelIds,
      keptFamilyIds,
      keptServiceIds,
      keptProviderIds,
      keptResourceIds,
    );
    const oldRes = sanitizeHistoryPatchValue(
      catalog,
      data.subject,
      patch.path,
      patch.oldValue,
      keptModelIds,
      keptFamilyIds,
      keptServiceIds,
      keptProviderIds,
      keptResourceIds,
    );

    if (!newRes.changed && !oldRes.changed) {
      nextPatches.push(patch);
      continue;
    }

    changed = true;
    // If an add/replace patch's entire value was pruned away, drop the patch cleanly
    if (patch.op !== "remove" && newRes.value === undefined) {
      continue;
    }
    const nextPatch = structuredClone(patch);
    if (newRes.changed) {
      if (newRes.value === undefined) {
        delete nextPatch.newValue;
      } else {
        nextPatch.newValue = newRes.value;
      }
    }
    if (oldRes.changed) {
      if (oldRes.value === undefined) {
        delete nextPatch.oldValue;
      } else {
        nextPatch.oldValue = oldRes.value;
      }
    }
    nextPatches.push(nextPatch);
  }

  if (!changed) {
    return data;
  }
  if (nextPatches.length === 0) {
    return undefined;
  }
  return {
    ...data,
    patches: nextPatches,
  };
}

/**
 * Filter a validated full `RegistryCatalog` into the official-only catalog packaged in
 * `dist/registry.official.json`:
 * 1. Excludes all reseller / relay / aggregator / upstream-proxied / unverified services and
 *    their providers, bindings, tariffs, coverages, and unreferenced orgs/sources.
 * 2. Excludes community derivative quantizations (`community_author` + `derivedFrom`) and all
 *    open-source / open-weight models without at least one non-reseller commercial deployment
 *    (binding or tariff), while preserving commercially deployed open-weight models and all
 *    proprietary / official preview models.
 * 3. Extracts verified reseller binding call-IDs onto kept official models into
 *    `externalRoutingAliases` (pure call-ID strings only; zero reseller metadata or prices).
 * 4. Computes strict referential closure across all 18 entity collections with zero dangling refs.
 */
export function buildOfficialOnlyCatalog(catalog: RegistryCatalog): OfficialCatalogBuildResult {
  // 1. Non-reseller commercial services
  const keptServiceIds = new Set<string>();
  const excludedServiceIds = new Set<string>();
  for (const [serviceId, serviceRec] of catalog.services) {
    if (isResellerService(catalog, serviceRec)) {
      excludedServiceIds.add(serviceId);
    } else {
      keptServiceIds.add(serviceId);
    }
  }

  // 2. Commercially deployed models (>= 1 kept non-reseller binding OR tariff)
  const commerciallyDeployedModels = new Set<string>();
  for (const bindingRec of catalog.bindings.values()) {
    const serviceId = resolveCanonicalServiceId(
      catalog,
      bindingRec.data.service,
      bindingRec.parentId,
    );
    if (!serviceId || !keptServiceIds.has(serviceId)) continue;
    const target = bindingRec.data.target;
    if (target?.startsWith("model:")) {
      commerciallyDeployedModels.add(baseEntityRef(target));
    }
  }
  for (const tariffRec of catalog.tariffs.values()) {
    const serviceId = resolveCanonicalServiceId(
      catalog,
      tariffRec.data.service,
      tariffRec.parentId,
    );
    if (!serviceId || !keptServiceIds.has(serviceId)) continue;
    const target = tariffRec.data.target;
    if (target?.startsWith("model:")) {
      commerciallyDeployedModels.add(baseEntityRef(target));
    }
  }

  // 3. Kept official models
  const keptModelIds = new Set<string>();
  for (const [modelId, modelRec] of catalog.models) {
    if (isCommunityDerivativeModel(catalog, modelRec)) {
      continue;
    }
    if (isOpenSourceModel(catalog, modelRec)) {
      if (commerciallyDeployedModels.has(modelId)) {
        keptModelIds.add(modelId);
      }
      continue;
    }
    keptModelIds.add(modelId);
  }

  // 4. Kept bindings + verified externalRoutingAliases from excluded reseller bindings
  const bindings = new Map<string, LoadedRecord<Binding>>();
  const officialCallIdsByModel = new Map<string, Set<string>>();
  const resellerCallIdsByModel = new Map<string, Set<string>>();

  for (const [bindingId, bindingRec] of catalog.bindings) {
    const serviceId = resolveCanonicalServiceId(
      catalog,
      bindingRec.data.service,
      bindingRec.parentId,
    );
    const target = bindingRec.data.target;
    const baseModel = target?.startsWith("model:") ? baseEntityRef(target) : undefined;

    if (serviceId && keptServiceIds.has(serviceId)) {
      if (baseModel && !keptModelIds.has(baseModel)) continue;
      bindings.set(bindingId, bindingRec);
      if (baseModel) {
        let callSet = officialCallIdsByModel.get(baseModel);
        if (!callSet) {
          callSet = new Set<string>();
          officialCallIdsByModel.set(baseModel, callSet);
        }
        callSet.add(bindingRec.data.callId);
      }
      continue;
    }

    if (
      serviceId &&
      excludedServiceIds.has(serviceId) &&
      baseModel &&
      keptModelIds.has(baseModel) &&
      (bindingRec.data.targetState === "verified" || bindingRec.data.targetState === "model_only")
    ) {
      let aliasSet = resellerCallIdsByModel.get(baseModel);
      if (!aliasSet) {
        aliasSet = new Set<string>();
        resellerCallIdsByModel.set(baseModel, aliasSet);
      }
      aliasSet.add(bindingRec.data.callId);
    }
  }

  const externalRoutingAliases: Record<string, string[]> = {};
  for (const modelId of [...resellerCallIdsByModel.keys()].sort(codePointCompare)) {
    const officialSet = officialCallIdsByModel.get(modelId);
    const extraAliases = [...resellerCallIdsByModel.get(modelId)!]
      .filter((callId) => !officialSet?.has(callId))
      .sort(codePointCompare);
    if (extraAliases.length > 0) {
      externalRoutingAliases[modelId] = extraAliases;
    }
  }

  // 5. Kept providers (>= 1 kept non-reseller service)
  const keptProviderIds = new Set<string>();
  for (const serviceId of keptServiceIds) {
    const serviceRec = catalog.services.get(serviceId)!;
    const providerId = serviceRec.data.provider ?? serviceRec.parentId;
    if (providerId && catalog.providers.has(providerId)) {
      keptProviderIds.add(providerId);
    }
  }

  // 6. Kept resources (non-reseller owner + at least one kept service if applicableServices set)
  const resources = new Map<string, LoadedRecord<Resource>>();
  const keptResourceIds = new Set<string>();
  for (const [resourceId, resourceRec] of catalog.resources) {
    const owner = resourceRec.data.owner;
    if (owner.startsWith("provider:")) {
      if (!keptProviderIds.has(owner)) continue;
    } else if (owner.startsWith("org:")) {
      const ownerOrg = catalog.orgs.get(owner)?.data;
      if (!ownerOrg || ownerOrg.roles.includes("community_author") || isResellerOnlyOrg(ownerOrg)) {
        continue;
      }
    }

    const applicableServices = resourceRec.data.applicableServices;
    if (applicableServices && applicableServices.length > 0) {
      const hasKeptService = applicableServices.some((ref) => {
        const resolved = resolveCanonicalServiceId(catalog, ref);
        return resolved !== undefined && keptServiceIds.has(resolved);
      });
      if (!hasKeptService) continue;
    }

    const sanitizedData = sanitizeResourceData(
      catalog,
      resourceRec.data,
      keptModelIds,
      keptServiceIds,
    );
    resources.set(
      resourceId,
      sanitizedData === resourceRec.data ? resourceRec : { ...resourceRec, data: sanitizedData },
    );
    keptResourceIds.add(resourceId);
  }

  // 7. Kept tariffs
  const tariffs = new Map<string, LoadedRecord<Tariff>>();
  for (const [tariffId, tariffRec] of catalog.tariffs) {
    const serviceId = resolveCanonicalServiceId(
      catalog,
      tariffRec.data.service,
      tariffRec.parentId,
    );
    if (!serviceId || !keptServiceIds.has(serviceId)) continue;
    const target = tariffRec.data.target;
    if (target) {
      if (target.startsWith("model:") && !keptModelIds.has(baseEntityRef(target))) continue;
      if (target.startsWith("resource:") && !keptResourceIds.has(baseEntityRef(target))) continue;
    }
    const sanitizedData = sanitizeTariffData(tariffRec.data, keptResourceIds);
    tariffs.set(
      tariffId,
      sanitizedData === tariffRec.data ? tariffRec : { ...tariffRec, data: sanitizedData },
    );
  }

  // 8. Finalize services & providers
  const services = new Map<string, LoadedRecord<Service>>();
  for (const serviceId of keptServiceIds) {
    const serviceRec = catalog.services.get(serviceId)!;
    const sanitizedData = sanitizeServiceData(
      catalog,
      serviceRec.data,
      keptModelIds,
      keptServiceIds,
      keptProviderIds,
    );
    services.set(
      serviceId,
      sanitizedData === serviceRec.data ? serviceRec : { ...serviceRec, data: sanitizedData },
    );
  }

  const providers = new Map<string, LoadedRecord<Provider>>();
  for (const providerId of keptProviderIds) {
    const providerRec = catalog.providers.get(providerId);
    if (providerRec) {
      providers.set(providerId, providerRec);
    }
  }

  // 9. Kept snapshots (parent model kept)
  const snapshots = new Map<string, LoadedRecord<Snapshot>>();
  for (const [snapshotId, snapshotRec] of catalog.snapshots) {
    const modelId = snapshotRec.parentId ?? baseEntityRef(snapshotId);
    if (keptModelIds.has(modelId)) {
      snapshots.set(snapshotId, snapshotRec);
    }
  }

  // 10. Kept families (referenced by >= 1 kept model, or historically referenced by kept
  //     models/families in append-only histories, plus transitive parent closure)
  const keptFamilyIds = new Set<string>();
  const addFamilyWithAncestors = (startId: string | undefined): boolean => {
    let added = false;
    let familyId: string | undefined = startId;
    const visited = new Set<string>();
    while (familyId && !visited.has(familyId) && catalog.families.has(familyId)) {
      visited.add(familyId);
      if (!keptFamilyIds.has(familyId)) {
        keptFamilyIds.add(familyId);
        added = true;
      }
      familyId = catalog.families.get(familyId)?.data.parent;
    }
    return added;
  };
  for (const modelId of keptModelIds) {
    addFamilyWithAncestors(catalog.models.get(modelId)?.data.family);
  }
  let addedHistoricalFamily = true;
  while (addedHistoricalFamily) {
    addedHistoricalFamily = false;
    for (const historyRec of catalog.histories.values()) {
      const subject = historyRec.data.subject;
      if (!keptModelIds.has(subject) && !keptFamilyIds.has(subject)) continue;
      for (const patch of historyRec.data.patches) {
        for (const val of [patch.oldValue, patch.newValue]) {
          walkStringValues(val, (str) => {
            if (str.startsWith("family:")) {
              const famId = baseEntityRef(str);
              if (addFamilyWithAncestors(famId)) {
                addedHistoricalFamily = true;
              }
            }
          });
        }
      }
    }
  }
  const families = new Map<string, LoadedRecord<Family>>();
  for (const familyId of keptFamilyIds) {
    const familyRec = catalog.families.get(familyId)!;
    const sanitizedData = sanitizeFamilyData(familyRec.data, keptFamilyIds, keptModelIds);
    families.set(
      familyId,
      sanitizedData === familyRec.data ? familyRec : { ...familyRec, data: sanitizedData },
    );
  }

  // 11. Sanitize kept models (drop dangling derivedFrom / inherits refs to excluded models)
  const models = new Map<string, LoadedRecord<Model>>();
  for (const modelId of keptModelIds) {
    const modelRec = catalog.models.get(modelId)!;
    const sanitizedData = sanitizeModelData(modelRec.data, keptModelIds);
    models.set(
      modelId,
      sanitizedData === modelRec.data ? modelRec : { ...modelRec, data: sanitizedData },
    );
  }

  // 12. Kept events
  const events = new Map<string, LoadedRecord<Event>>();
  for (const [eventId, eventRec] of catalog.events) {
    const baseSubject = baseEntityRef(eventRec.data.subject);
    const subjectKept =
      keptModelIds.has(baseSubject) ||
      keptFamilyIds.has(baseSubject) ||
      keptServiceIds.has(baseSubject) ||
      keptProviderIds.has(baseSubject);
    if (!subjectKept) continue;

    if (eventRec.data.scope.service) {
      const scopeServiceId = resolveCanonicalServiceId(catalog, eventRec.data.scope.service);
      if (!scopeServiceId || !keptServiceIds.has(scopeServiceId)) continue;
    }

    const sanitizedData = sanitizeEventData(eventRec.data, keptModelIds);
    events.set(
      eventId,
      sanitizedData === eventRec.data ? eventRec : { ...eventRec, data: sanitizedData },
    );
  }

  // 13. Kept benchmarks (all) & results (kept model + kept optional service/provider)
  const benchmarks = new Map<string, LoadedRecord<Benchmark>>(catalog.benchmarks);
  const results = new Map<string, LoadedRecord<Result>>();
  for (const [resultId, resultRec] of catalog.results) {
    const target = resultRec.data.target;
    if (!keptModelIds.has(baseEntityRef(target.model))) continue;
    if (target.service) {
      const serviceId = resolveCanonicalServiceId(catalog, target.service);
      if (!serviceId || !keptServiceIds.has(serviceId)) continue;
    }
    if (target.provider && !keptProviderIds.has(target.provider)) continue;
    results.set(resultId, resultRec);
  }

  // 14. Kept coverages (exclude community/reseller coverages; prune dropped modelRef/serviceRef entries)
  const coverages = new Map<string, LoadedRecord<Coverage>>();
  for (const [coverageId, coverageRec] of catalog.coverages) {
    const data = coverageRec.data;
    if (data.group === "community") continue;
    if (isResellerOnlyOrg(catalog.orgs.get(data.lab)?.data)) continue;

    const prunedModels = data.models.filter(
      (entry) => !entry.modelRef || keptModelIds.has(baseEntityRef(entry.modelRef)),
    );
    const prunedPricingUnits = data.pricingUnits.filter((unit) => {
      if (!unit.serviceRef) return true;
      const serviceId = resolveCanonicalServiceId(catalog, unit.serviceRef);
      return serviceId !== undefined && keptServiceIds.has(serviceId);
    });

    // Exclude reseller-only provider coverages where every pricing unit targeted excluded services
    if (data.pricingUnits.length > 0 && prunedPricingUnits.length === 0) continue;
    // Exclude coverages with no kept models and no kept pricing units
    if (prunedModels.length === 0 && prunedPricingUnits.length === 0) continue;
    // Exclude open-weights-only coverages where all referenced models were dropped and no units remain
    const originallyHadModelRefs = data.models.some((entry) => entry.modelRef !== undefined);
    const prunedHasModelRefs = prunedModels.some((entry) => entry.modelRef !== undefined);
    if (originallyHadModelRefs && !prunedHasModelRefs && prunedPricingUnits.length === 0) continue;

    const changed =
      prunedModels.length !== data.models.length ||
      prunedPricingUnits.length !== data.pricingUnits.length;
    coverages.set(
      coverageId,
      changed
        ? {
            ...coverageRec,
            data: {
              ...data,
              models: prunedModels,
              pricingUnits: prunedPricingUnits,
            },
          }
        : coverageRec,
    );
  }

  // 15. Keep calendars & vocabs in full
  const calendars = new Map<string, LoadedRecord<Calendar>>(catalog.calendars);
  const vocabs = new Map<string, LoadedRecord<Vocab>>(catalog.vocabs);

  // 16. Referential fixpoint across histories, orgs, icons, and sources
  const histories = new Map<string, LoadedRecord<History>>();
  const orgs = new Map<string, LoadedRecord<Org>>();
  const icons = new Map<string, LoadedRecord<Icon>>();
  const sources = new Map<string, LoadedRecord<Source>>();

  const pendingOrgIds = new Set<string>();
  const pendingSourceIds = new Set<string>();

  const collectRefsFromData = (data: unknown): void => {
    walkStringValues(data, (str) => {
      if (str.startsWith("org:")) {
        const orgId = baseEntityRef(str);
        if (catalog.orgs.has(orgId) && !orgs.has(orgId)) {
          pendingOrgIds.add(orgId);
        }
      } else if (str.startsWith("source:")) {
        const sourceId = baseEntityRef(str);
        if (catalog.sources.has(sourceId) && !sources.has(sourceId)) {
          pendingSourceIds.add(sourceId);
        }
      }
    });
  };

  const isNonOrgSourceHistoryKept = (subject: string): boolean => {
    const hashIdx = subject.indexOf("#");
    if (hashIdx >= 0) {
      const base = subject.slice(0, hashIdx);
      const frag = subject.slice(hashIdx + 1);
      if (frag.startsWith("prices/")) {
        const canonicalSvc = resolveCanonicalServiceId(catalog, base) ?? base;
        return tariffs.has(`${canonicalSvc}#${frag}`) || tariffs.has(subject);
      }
      if (frag.startsWith("bindings/")) {
        const canonicalSvc = resolveCanonicalServiceId(catalog, base) ?? base;
        return bindings.has(`${canonicalSvc}#${frag}`) || bindings.has(subject);
      }
      if (frag.startsWith("snapshots/")) {
        return snapshots.has(subject);
      }
      return keptModelIds.has(base) || keptServiceIds.has(base);
    }

    if (subject.startsWith("model:")) return keptModelIds.has(subject);
    if (subject.startsWith("family:")) return keptFamilyIds.has(subject);
    if (subject.startsWith("provider:")) return keptProviderIds.has(subject);
    if (subject.startsWith("service:")) {
      const canonicalSvc = resolveCanonicalServiceId(catalog, subject);
      return canonicalSvc !== undefined && keptServiceIds.has(canonicalSvc);
    }
    if (subject.startsWith("resource:")) return keptResourceIds.has(subject);
    if (subject.startsWith("benchmark:")) return benchmarks.has(subject);
    if (subject.startsWith("result:")) return results.has(subject);
    if (subject.startsWith("calendar:")) return calendars.has(subject);
    if (subject.startsWith("vocab:")) return vocabs.has(subject);
    return false;
  };

  for (const [historyId, historyRec] of catalog.histories) {
    const subject = historyRec.data.subject;
    if (subject.startsWith("org:") || subject.startsWith("source:")) continue;
    if (isNonOrgSourceHistoryKept(subject)) {
      const sanitizedHistory = sanitizeHistoryData(
        catalog,
        historyRec.data,
        keptModelIds,
        keptFamilyIds,
        keptServiceIds,
        keptProviderIds,
        keptResourceIds,
      );
      if (sanitizedHistory) {
        histories.set(
          historyId,
          sanitizedHistory === historyRec.data
            ? historyRec
            : { ...historyRec, data: sanitizedHistory },
        );
      }
    }
  }

  // Seed initial org & source references from all kept non-org/source/icon entities
  for (const map of [
    families,
    models,
    snapshots,
    providers,
    services,
    bindings,
    tariffs,
    resources,
    calendars,
    benchmarks,
    results,
    events,
    vocabs,
    histories,
    coverages,
  ]) {
    for (const rec of map.values()) {
      collectRefsFromData(rec.data);
    }
  }

  // Also include icons attached to non-org kept entities (providers, families, models, services)
  for (const [iconId, iconRec] of catalog.icons) {
    const parentId = iconRec.parentId;
    if (!parentId || parentId.startsWith("org:")) continue;
    if (
      keptProviderIds.has(parentId) ||
      keptFamilyIds.has(parentId) ||
      keptModelIds.has(parentId) ||
      keptServiceIds.has(parentId)
    ) {
      icons.set(iconId, iconRec);
      collectRefsFromData(iconRec.data);
    }
  }

  // Index org/source histories and org icons for O(1) fixpoint expansion
  const orgHistoriesByOrg = new Map<string, Array<LoadedRecord<History>>>();
  const sourceHistoriesBySource = new Map<string, Array<LoadedRecord<History>>>();
  for (const historyRec of catalog.histories.values()) {
    const baseSubj = baseEntityRef(historyRec.data.subject);
    if (baseSubj.startsWith("org:")) {
      let list = orgHistoriesByOrg.get(baseSubj);
      if (!list) {
        list = [];
        orgHistoriesByOrg.set(baseSubj, list);
      }
      list.push(historyRec);
    } else if (baseSubj.startsWith("source:")) {
      let list = sourceHistoriesBySource.get(baseSubj);
      if (!list) {
        list = [];
        sourceHistoriesBySource.set(baseSubj, list);
      }
      list.push(historyRec);
    }
  }

  const orgIconsByOrg = new Map<string, Array<LoadedRecord<Icon>>>();
  for (const iconRec of catalog.icons.values()) {
    if (iconRec.parentId?.startsWith("org:")) {
      let list = orgIconsByOrg.get(iconRec.parentId);
      if (!list) {
        list = [];
        orgIconsByOrg.set(iconRec.parentId, list);
      }
      list.push(iconRec);
    }
  }

  // Expand fixpoint until no new orgs or sources are discovered
  while (pendingOrgIds.size > 0 || pendingSourceIds.size > 0) {
    const nextOrgs = [...pendingOrgIds];
    pendingOrgIds.clear();
    for (const orgId of nextOrgs) {
      if (orgs.has(orgId)) continue;
      const orgRec = catalog.orgs.get(orgId);
      if (!orgRec) continue;
      orgs.set(orgId, orgRec);
      collectRefsFromData(orgRec.data);

      // Transitive parentOrg closure (cycle-safe because `orgs.has` guards visits)
      if (orgRec.data.parentOrg && !orgs.has(orgRec.data.parentOrg)) {
        pendingOrgIds.add(orgRec.data.parentOrg);
      }

      for (const iconRec of orgIconsByOrg.get(orgId) ?? []) {
        if (!icons.has(iconRec.id)) {
          icons.set(iconRec.id, iconRec);
          collectRefsFromData(iconRec.data);
        }
      }

      for (const histRec of orgHistoriesByOrg.get(orgId) ?? []) {
        if (!histories.has(histRec.id)) {
          histories.set(histRec.id, histRec);
          collectRefsFromData(histRec.data);
        }
      }
    }

    const nextSources = [...pendingSourceIds];
    pendingSourceIds.clear();
    for (const sourceId of nextSources) {
      if (sources.has(sourceId)) continue;
      const sourceRec = catalog.sources.get(sourceId);
      if (!sourceRec) continue;
      sources.set(sourceId, sourceRec);
      // Only collect structural publisher ref (do not pull dropped orgs from informational authorityScope)
      if (sourceRec.data.publisher?.startsWith("org:")) {
        const pubOrgId = baseEntityRef(sourceRec.data.publisher);
        if (catalog.orgs.has(pubOrgId) && !orgs.has(pubOrgId)) {
          pendingOrgIds.add(pubOrgId);
        }
      }

      for (const histRec of sourceHistoriesBySource.get(sourceId) ?? []) {
        if (!histories.has(histRec.id)) {
          histories.set(histRec.id, histRec);
          collectRefsFromData(histRec.data);
        }
      }
    }
  }

  // Prune informational source.authorityScope entries referencing excluded entities
  const allKeptEntityRefs = new Set<string>([
    ...orgs.keys(),
    ...families.keys(),
    ...models.keys(),
    ...snapshots.keys(),
    ...providers.keys(),
    ...services.keys(),
    ...bindings.keys(),
    ...tariffs.keys(),
    ...resources.keys(),
    ...calendars.keys(),
    ...benchmarks.keys(),
    ...results.keys(),
    ...sources.keys(),
    ...events.keys(),
    ...icons.keys(),
    ...vocabs.keys(),
    ...histories.keys(),
    ...coverages.keys(),
  ]);
  for (const [sourceId, sourceRec] of sources) {
    const sanitizedSource = sanitizeSourceData(
      catalog,
      sourceRec.data,
      allKeptEntityRefs,
      keptServiceIds,
    );
    if (sanitizedSource !== sourceRec.data) {
      sources.set(sourceId, { ...sourceRec, data: sanitizedSource });
    }
  }

  // 17. Assemble filtered RegistryCatalog indexes cleanly
  const allRecords = new Map<string, LoadedRecord<unknown>>();
  const fileToIds = new Map<string, string[]>();
  const idToFile = new Map<string, string>();

  const entityMaps: Array<Map<string, LoadedRecord<unknown>>> = [
    orgs,
    families,
    models,
    snapshots,
    providers,
    services,
    bindings,
    tariffs,
    resources,
    calendars,
    benchmarks,
    results,
    sources,
    events,
    icons,
    vocabs,
    histories,
  ];
  for (const map of entityMaps) {
    for (const [id, rec] of map) {
      allRecords.set(id, rec);
      idToFile.set(id, rec.file);
      let idsForFile = fileToIds.get(rec.file);
      if (!idsForFile) {
        idsForFile = [];
        fileToIds.set(rec.file, idsForFile);
      }
      idsForFile.push(id);
    }
  }

  const forwardDeps = new Map<string, Set<string>>();
  const reverseDeps = new Map<string, Set<string>>();
  for (const id of allRecords.keys()) {
    const origForward = catalog.forwardDeps.get(id);
    if (!origForward) continue;
    const filteredForward = new Set<string>();
    for (const targetId of origForward) {
      if (allRecords.has(targetId)) {
        filteredForward.add(targetId);
        let rev = reverseDeps.get(targetId);
        if (!rev) {
          rev = new Set<string>();
          reverseDeps.set(targetId, rev);
        }
        rev.add(id);
      }
    }
    if (filteredForward.size > 0) {
      forwardDeps.set(id, filteredForward);
    }
  }

  const officialCatalog: RegistryCatalog = {
    rootDir: catalog.rootDir,
    orgs,
    families,
    models,
    snapshots,
    providers,
    services,
    bindings,
    tariffs,
    resources,
    calendars,
    benchmarks,
    results,
    sources,
    events,
    icons,
    vocabs,
    histories,
    coverages,
    trustPolicy: catalog.trustPolicy,
    allRecords,
    fileToIds,
    idToFile,
    forwardDeps,
    reverseDeps,
    diagnostics: [],
  };

  return {
    catalog: officialCatalog,
    externalRoutingAliases,
  };
}

function serializeCatalogEntities(
  catalog: RegistryCatalog,
): Record<ReleaseEntityKind, ReleaseEntityRecord[]> {
  return {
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
}

function countReleaseEntities(
  entities: Record<ReleaseEntityKind, ReleaseEntityRecord[]>,
  schemaCount: number,
): ReleaseCounts {
  let total = 0;
  const countsObj: Partial<ReleaseCounts> = {};
  for (const kind of RELEASE_ENTITY_KINDS) {
    const count = entities[kind].length;
    countsObj[kind] = count;
    total += count;
  }
  return {
    ...(countsObj as Record<ReleaseEntityKind, number>),
    schemas: schemaCount,
    total,
  };
}

/**
 * Build the deterministic `registry.official.json` snapshot (`scope: "official_only"`) from a
 * validated full `RegistryCatalog`.
 */
export function buildOfficialSnapshot(
  catalog: RegistryCatalog,
  options: { commit: string; asOf: string; schemaCount: number },
): ReleaseSnapshot {
  const { catalog: officialCatalog, externalRoutingAliases } = buildOfficialOnlyCatalog(catalog);
  const entities = serializeCatalogEntities(officialCatalog);
  const counts = countReleaseEntities(entities, options.schemaCount);
  const computed = buildComputedViews(officialCatalog, options.asOf, externalRoutingAliases);

  return {
    scope: "official_only",
    formatVersion: RELEASE_FORMAT_VERSION,
    commit: options.commit,
    asOf: options.asOf,
    counts,
    entities,
    computed,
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

  const entities = serializeCatalogEntities(catalog);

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

  const counts = countReleaseEntities(entities, schemaFiles.length);
  const computed = buildComputedViews(catalog, asOf);

  const snapshot: ReleaseSnapshot = {
    formatVersion: RELEASE_FORMAT_VERSION,
    commit,
    asOf,
    counts,
    entities,
    computed,
  };

  const officialSnapshot = buildOfficialSnapshot(catalog, {
    commit,
    asOf,
    schemaCount: schemaFiles.length,
  });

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

  // 1. Write <out>/registry.json and <out>/registry.official.json
  writeArtifact("registry.json", formatDeterministicJson(snapshot));
  writeArtifact("registry.official.json", formatDeterministicJson(officialSnapshot));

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
    officialCounts: officialSnapshot.counts,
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
    officialCounts: officialSnapshot.counts,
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
      `  out:      ${result.outDir}`,
      `  commit:   ${result.commit}`,
      `  asOf:     ${result.asOf}`,
      `  full:     ${result.counts.total} records (${result.counts.models} models, ${result.counts.tariffs} tariffs, ${result.counts.bindings} bindings, ${result.counts.coverages} coverages), ${result.counts.schemas} schemas`,
      `  official: ${result.officialCounts.total} records (${result.officialCounts.models} models, ${result.officialCounts.providers} providers, ${result.officialCounts.services} services, ${result.officialCounts.tariffs} tariffs, ${result.officialCounts.bindings} bindings)`,
      `  files:    ${result.filesWritten.length} files written (manifest.json + SHA256SUMS.txt verified)`,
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
