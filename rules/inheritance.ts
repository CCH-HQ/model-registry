import type { z } from "zod";
import type { featureEntrySchema, Model, setPatch } from "../schemas/index.ts";
import { replayHistoryAtRevision } from "./history.ts";
import {
  deepCloneJson,
  encodeJsonPointer,
  makeDiagnostic,
  type RegistryCatalog,
  type RuleDiagnostic,
} from "./types.ts";

export type FeatureEntry = z.infer<typeof featureEntrySchema>;
export type SetPatch = z.infer<typeof setPatch>;

export interface PinnedPredecessorSpec {
  from: string;
  revision: string;
  fields?: string[];
  priority?: number;
}

export interface NormalizedInherits {
  predecessors: PinnedPredecessorSpec[];
  fieldPriority: Record<string, string>;
}

export type FieldBasis = "direct" | "inherited" | "unknown";

export interface ResolvedField<T = unknown> {
  value: T;
  basis: FieldBasis;
  source?: string;
  inheritedFrom?: string;
  inheritedRevision?: string;
  reviewRequired?: boolean;
  conflict?: string[];
}

export interface InheritanceDriftWarning {
  modelId: string;
  predecessorId: string;
  pinnedRevision: string;
  currentRevision: string;
  usedPinnedData: boolean;
  reviewRequired: true;
}

export interface ResolvedModelCapabilities {
  modelId: string;
  revision?: string;
  features: Record<string, ResolvedField<FeatureEntry>>;
  limits: Record<string, ResolvedField<unknown>>;
  modalities: {
    input?: ResolvedField<string[]>;
    output?: ResolvedField<string[]>;
    inputFormats?: ResolvedField<string[]>;
    outputFormats?: ResolvedField<string[]>;
    ingestionPaths?: Record<string, ResolvedField<string>>;
  };
  reasoning: Record<string, ResolvedField<unknown>>;
  parameters: Record<string, ResolvedField<unknown>>;
  driftWarnings: InheritanceDriftWarning[];
  diagnostics: RuleDiagnostic[];
}

export interface ResolveInheritanceOptions {
  /**
   * Optional explicit frozen predecessor snapshots keyed by `predecessorId -> revision -> Model`,
   * used when history logs are absent or in isolated unit tests (T09).
   */
  pinnedRevisions?: Record<string, Record<string, Model>>;
}

/** Normalize any of the 3 `model.inherits` schema shapes into `{ predecessors, fieldPriority }`. */
export function normalizeInherits(inherits: Model["inherits"]): NormalizedInherits | undefined {
  if (!inherits) {
    return undefined;
  }
  if (Array.isArray(inherits)) {
    const sorted = [...inherits].sort((a, b) => (a.priority ?? 9999) - (b.priority ?? 9999));
    return { predecessors: sorted, fieldPriority: {} };
  }
  if ("predecessors" in inherits) {
    const sorted = [...inherits.predecessors].sort(
      (a, b) => (a.priority ?? 9999) - (b.priority ?? 9999),
    );
    return {
      predecessors: sorted,
      fieldPriority: inherits.fieldPriority ?? {},
    };
  }
  return { predecessors: [inherits], fieldPriority: {} };
}

function isSetPatch(val: unknown): val is SetPatch {
  if (val === null || typeof val !== "object" || Array.isArray(val)) {
    return false;
  }
  const rec = val as Record<string, unknown>;
  return "add" in rec || "remove" in rec || "replace" in rec;
}

/** Apply `{ add, remove, replace }` set operations to a base string array (Spec §5.1.3, T08). */
export function applySetPatch(base: readonly string[], patch: SetPatch): string[] {
  if (patch.replace !== undefined) {
    return [...new Set(patch.replace)];
  }
  const result = new Set<string>(base);
  if (patch.remove) {
    for (const item of patch.remove) {
      result.delete(item);
    }
  }
  if (patch.add) {
    for (const item of patch.add) {
      result.add(item);
    }
  }
  return [...result];
}

function predecessorCoversField(pred: PinnedPredecessorSpec, fieldPath: string): boolean {
  if (!pred.fields || pred.fields.length === 0) {
    return true;
  }
  return pred.fields.some(
    (f) => f === fieldPath || fieldPath.startsWith(`${f}.`) || fieldPath.startsWith(`${f}/`),
  );
}

type PinnedPredecessorLoadResult =
  | { status: "exact"; model: Model }
  | { status: "pinned_archived"; model: Model; drift: InheritanceDriftWarning }
  | { status: "pinned_unavailable"; drift: InheritanceDriftWarning }
  | { status: "missing" };

function loadPinnedPredecessorModel(
  catalog: RegistryCatalog,
  pred: PinnedPredecessorSpec,
  childModelId: string,
  options: ResolveInheritanceOptions,
): PinnedPredecessorLoadResult {
  const currentRec = catalog.models.get(pred.from);
  if (!currentRec) {
    return { status: "missing" };
  }
  const currentRev = currentRec.data.revision;

  // Case 1: Current model revision matches pinned revision exactly
  if (currentRev === undefined || currentRev === pred.revision) {
    return { status: "exact", model: currentRec.data };
  }

  // Case 2: Predecessor drifted from pinned revision -> keep pinned data AND flag review_required (T09)!
  const explicitPinned = options.pinnedRevisions?.[pred.from]?.[pred.revision];
  if (explicitPinned) {
    return {
      status: "pinned_archived",
      model: explicitPinned,
      drift: {
        modelId: childModelId,
        predecessorId: pred.from,
        pinnedRevision: pred.revision,
        currentRevision: currentRev,
        usedPinnedData: true,
        reviewRequired: true,
      },
    };
  }

  // Attempt to reconstruct exact pinned revision from bitemporal history
  const histEntries = [...catalog.histories.values()]
    .filter((h) => h.data.subject === pred.from)
    .map((h) => h.data);
  if (histEntries.length > 0) {
    const replayed = replayHistoryAtRevision(histEntries, pred.revision);
    if (replayed.found && replayed.state && typeof replayed.state === "object") {
      return {
        status: "pinned_archived",
        model: replayed.state as Model,
        drift: {
          modelId: childModelId,
          predecessorId: pred.from,
          pinnedRevision: pred.revision,
          currentRevision: currentRev,
          usedPinnedData: true,
          reviewRequired: true,
        },
      };
    }
  }

  // Case 3: Exact pinned revision is unavailable — NEVER attribute newer live predecessor data to the old pin!
  return {
    status: "pinned_unavailable",
    drift: {
      modelId: childModelId,
      predecessorId: pred.from,
      pinnedRevision: pred.revision,
      currentRevision: currentRev,
      usedPinnedData: false,
      reviewRequired: true,
    },
  };
}

function resolveFeatureEntryDirect(
  entry: FeatureEntry,
  defaultSource?: string,
): ResolvedField<FeatureEntry> {
  // Explicit `"unknown"` masks/suspends inheritance (T08)
  if (entry === "unknown") {
    return { value: "unknown", basis: "unknown", source: defaultSource };
  }
  if (typeof entry === "object" && entry !== null && entry.state === "unknown") {
    return { value: deepCloneJson(entry), basis: "unknown", source: defaultSource };
  }
  // Explicit `false` (or `{ state: false }`) removes inherited capability directly (T08)
  return { value: deepCloneJson(entry), basis: "direct", source: defaultSource };
}

function pickInheritedCandidate<T>(
  fieldKey: string,
  candidates: Array<{
    predId: string;
    predRev: string;
    priority?: number;
    resolved: ResolvedField<T>;
  }>,
  fieldPriority: Record<string, string>,
): ResolvedField<T | "unknown"> | undefined {
  if (candidates.length === 0) {
    return undefined;
  }
  if (candidates.length === 1) {
    const c = candidates[0]!;
    return {
      value: deepCloneJson(c.resolved.value),
      basis: c.resolved.basis === "unknown" ? "unknown" : "inherited",
      source: c.resolved.source,
      inheritedFrom: c.predId,
      inheritedRevision: c.predRev,
      reviewRequired: true,
    };
  }

  // Check explicit `fieldPriority`
  const preferredPred = fieldPriority[fieldKey];
  if (preferredPred) {
    const chosen = candidates.find((c) => c.predId === preferredPred);
    if (chosen) {
      return {
        value: deepCloneJson(chosen.resolved.value),
        basis: chosen.resolved.basis === "unknown" ? "unknown" : "inherited",
        source: chosen.resolved.source,
        inheritedFrom: chosen.predId,
        inheritedRevision: chosen.predRev,
        reviewRequired: true,
      };
    }
  }

  // Check strict priority ordering (smallest priority number wins if unique)
  const withPriority = candidates.filter((c) => c.priority !== undefined);
  if (withPriority.length === candidates.length) {
    const sorted = [...withPriority].sort((a, b) => a.priority! - b.priority!);
    if (sorted[0]!.priority! < sorted[1]!.priority!) {
      const top = sorted[0]!;
      return {
        value: deepCloneJson(top.resolved.value),
        basis: top.resolved.basis === "unknown" ? "unknown" : "inherited",
        source: top.resolved.source,
        inheritedFrom: top.predId,
        inheritedRevision: top.predRev,
        reviewRequired: true,
      };
    }
  }

  // If all candidates agree on the exact same value, no conflict
  const firstSerialized = JSON.stringify(candidates[0]!.resolved.value);
  const allEqual = candidates.every((c) => JSON.stringify(c.resolved.value) === firstSerialized);
  if (allEqual) {
    const first = candidates[0]!;
    return {
      value: deepCloneJson(first.resolved.value),
      basis: first.resolved.basis === "unknown" ? "unknown" : "inherited",
      source: first.resolved.source,
      inheritedFrom: first.predId,
      inheritedRevision: first.predRev,
      reviewRequired: true,
    };
  }

  // Conflict across multi-predecessors on this field -> undecided (`unknown`) for this field only (Spec §5.1.4)
  return {
    value: "unknown",
    basis: "unknown",
    reviewRequired: true,
    conflict: candidates.map((c) => c.predId),
  };
}

/**
 * Resolve effective model capabilities, features, limits, modalities, reasoning, and parameters
 * from pinned predecessor inheritance (Spec §5.1, T08, T09).
 */
export function resolveInheritance(
  catalog: RegistryCatalog,
  modelId: string,
  options: ResolveInheritanceOptions = {},
  visitingStack: string[] = [],
  overrideModelData?: Model,
): ResolvedModelCapabilities {
  const modelRec = catalog.models.get(modelId);
  const model = overrideModelData ?? modelRec?.data;
  const file = modelRec?.file ?? `${modelId}`;
  const raw = modelRec?.raw;

  const empty: ResolvedModelCapabilities = {
    modelId,
    revision: model?.revision,
    features: {},
    limits: {},
    modalities: {},
    reasoning: {},
    parameters: {},
    driftWarnings: [],
    diagnostics: [],
  };

  if (!model) {
    empty.diagnostics.push({
      ruleId: "INH_MODEL_NOT_FOUND",
      severity: "error",
      file,
      message: `Cannot resolve inheritance: model '${modelId}' does not exist.`,
    });
    return empty;
  }

  if (visitingStack.includes(modelId)) {
    const cycleStart = visitingStack.indexOf(modelId);
    const cyclePath = [...visitingStack.slice(cycleStart), modelId].join(" -> ");
    empty.diagnostics.push(
      makeDiagnostic({
        ruleId: "INH_CYCLE",
        severity: "error",
        file,
        raw,
        pointer: "/inherits",
        message: `Inheritance cycle detected: ${cyclePath}.`,
      }),
    );
    return empty;
  }

  const nextStack = [...visitingStack, modelId];
  const defaultSource = model.sources?.[0] ?? model.release.source;
  const norm = normalizeInherits(model.inherits);

  // Recursively resolve pinned predecessors
  const resolvedPreds: Array<{
    spec: PinnedPredecessorSpec;
    caps: ResolvedModelCapabilities;
  }> = [];

  if (norm) {
    for (const pred of norm.predecessors) {
      if (nextStack.includes(pred.from)) {
        const cycleStart = nextStack.indexOf(pred.from);
        const cyclePath = [...nextStack.slice(cycleStart), pred.from].join(" -> ");
        empty.diagnostics.push(
          makeDiagnostic({
            ruleId: "INH_CYCLE",
            severity: "error",
            file,
            raw,
            pointer: "/inherits",
            message: `Inheritance cycle detected: ${cyclePath}.`,
          }),
        );
        continue;
      }

      const loaded = loadPinnedPredecessorModel(catalog, pred, modelId, options);
      if (loaded.status === "missing") {
        empty.diagnostics.push(
          makeDiagnostic({
            ruleId: "INH_MISSING_PREDECESSOR",
            severity: "error",
            file,
            raw,
            pointer: "/inherits",
            message: `Predecessor model '${pred.from}' referenced by '${modelId}' does not exist.`,
          }),
        );
        continue;
      }

      if (loaded.status === "pinned_unavailable") {
        empty.driftWarnings.push(loaded.drift);
        empty.diagnostics.push(
          makeDiagnostic({
            ruleId: "INHERIT_PINNED_REVISION_UNAVAILABLE",
            severity: "error",
            file,
            raw,
            pointer: "/inherits",
            message: `Pinned predecessor revision unavailable: '${modelId}' pins '${pred.from}' at revision '${pred.revision}', but live predecessor is at '${loaded.drift.currentRevision}' and revision '${pred.revision}' cannot be reconstructed from history. Refusing to attribute newer live predecessor data to '${pred.revision}'.`,
            fix: `Archive revision '${pred.revision}' of '${pred.from}' in history/ before modifying the predecessor, or review changes and update inherits.revision to '${loaded.drift.currentRevision}'.`,
          }),
        );
        continue;
      }

      if (loaded.status === "pinned_archived") {
        empty.driftWarnings.push(loaded.drift);
        empty.diagnostics.push(
          makeDiagnostic({
            ruleId: "INH_PREDECESSOR_DRIFT",
            severity: "warning",
            file,
            raw,
            pointer: "/inherits",
            message: `review_required: '${modelId}' pins '${pred.from}' at revision '${pred.revision}', but predecessor is now at '${loaded.drift.currentRevision}'. Keeping pinned revision until reviewed.`,
            fix: `Review changes on '${pred.from}' between '${pred.revision}' and '${loaded.drift.currentRevision}' and update inherits.revision if verified.`,
          }),
        );
      }

      const predCaps = resolveInheritance(catalog, pred.from, options, nextStack, loaded.model);
      empty.diagnostics.push(...predCaps.diagnostics);
      empty.driftWarnings.push(...predCaps.driftWarnings);
      resolvedPreds.push({ spec: pred, caps: predCaps });
    }
  }

  const fieldPriority = norm?.fieldPriority ?? {};

  // 1. Resolve `features`
  const allFeatureKeys = new Set<string>(Object.keys(model.features ?? {}));
  for (const rp of resolvedPreds) {
    for (const k of Object.keys(rp.caps.features)) {
      if (
        predecessorCoversField(rp.spec, `features.${k}`) ||
        predecessorCoversField(rp.spec, "features")
      ) {
        allFeatureKeys.add(k);
      }
    }
  }
  for (const key of allFeatureKeys) {
    if (model.features && Object.hasOwn(model.features, key)) {
      empty.features[key] = resolveFeatureEntryDirect(model.features[key]!, defaultSource);
    } else {
      const cands = resolvedPreds
        .filter(
          (rp) =>
            (predecessorCoversField(rp.spec, `features.${key}`) ||
              predecessorCoversField(rp.spec, "features")) &&
            Object.hasOwn(rp.caps.features, key),
        )
        .map((rp) => ({
          predId: rp.spec.from,
          predRev: rp.spec.revision,
          priority: rp.spec.priority,
          resolved: rp.caps.features[key]!,
        }));
      const picked = pickInheritedCandidate<FeatureEntry>(`features.${key}`, cands, fieldPriority);
      if (picked) {
        empty.features[key] = picked;
      }
    }
  }

  // 2. Resolve `limits` (strictly independent fields: never derive contextWindow / maxInputTokens / maxOutputTokens from one another!)
  const allLimitKeys = new Set<string>(Object.keys(model.limits ?? {}));
  for (const rp of resolvedPreds) {
    for (const k of Object.keys(rp.caps.limits)) {
      if (
        predecessorCoversField(rp.spec, `limits.${k}`) ||
        predecessorCoversField(rp.spec, "limits")
      ) {
        allLimitKeys.add(k);
      }
    }
  }
  const ownLimits = (model.limits ?? {}) as Record<string, unknown>;
  for (const key of allLimitKeys) {
    if (Object.hasOwn(ownLimits, key) && ownLimits[key] !== undefined) {
      const val = ownLimits[key];
      empty.limits[key] = {
        value: deepCloneJson(val),
        basis: val === "unknown" ? "unknown" : "direct",
        source: defaultSource,
      };
    } else {
      const cands = resolvedPreds
        .filter(
          (rp) =>
            (predecessorCoversField(rp.spec, `limits.${key}`) ||
              predecessorCoversField(rp.spec, "limits")) &&
            Object.hasOwn(rp.caps.limits, key),
        )
        .map((rp) => ({
          predId: rp.spec.from,
          predRev: rp.spec.revision,
          priority: rp.spec.priority,
          resolved: rp.caps.limits[key]!,
        }));
      const picked = pickInheritedCandidate(`limits.${key}`, cands, fieldPriority);
      if (picked) {
        empty.limits[key] = picked;
      }
    }
  }

  // 3. Resolve `modalities` set fields (`input`, `output`, `inputFormats`, `outputFormats`) with `{ add, remove, replace }`
  const setModalityFields = ["input", "output", "inputFormats", "outputFormats"] as const;
  for (const field of setModalityFields) {
    const fieldPath = `modalities.${field}`;
    const cands = resolvedPreds
      .filter(
        (rp) =>
          (predecessorCoversField(rp.spec, fieldPath) ||
            predecessorCoversField(rp.spec, "modalities")) &&
          rp.caps.modalities[field] !== undefined,
      )
      .map((rp) => ({
        predId: rp.spec.from,
        predRev: rp.spec.revision,
        priority: rp.spec.priority,
        resolved: rp.caps.modalities[field]!,
      }));

    const inherited = pickInheritedCandidate<string[]>(fieldPath, cands, fieldPriority);
    const inheritedArr =
      inherited && Array.isArray(inherited.value) ? (inherited.value as string[]) : [];
    const ownVal = model.modalities?.[field];
    const explicitPatch = model.setPatches?.[fieldPath];

    if (ownVal !== undefined) {
      if (Array.isArray(ownVal)) {
        if (ownVal.length === 0 && inheritedArr.length > 0) {
          empty.diagnostics.push(
            makeDiagnostic({
              ruleId: "INH_EMPTY_ARRAY_OVERRIDE",
              severity: "warning",
              file,
              raw,
              pointer: encodeJsonPointer(["modalities", field]),
              message: `Model '${modelId}' uses empty array '[]' on '${fieldPath}' while inheriting values; use '{ "replace": [] }' or '{ "remove": [...] }' to make removal explicit.`,
            }),
          );
        }
        empty.modalities[field] = {
          value: [...ownVal],
          basis: "direct",
          source: defaultSource,
        };
      } else if (isSetPatch(ownVal)) {
        const merged = applySetPatch(inheritedArr, ownVal);
        empty.modalities[field] = {
          value: merged,
          basis: "direct",
          source: defaultSource,
          inheritedFrom: inherited?.inheritedFrom,
          inheritedRevision: inherited?.inheritedRevision,
        };
      }
    } else if (explicitPatch) {
      empty.modalities[field] = {
        value: applySetPatch(inheritedArr, explicitPatch),
        basis: "direct",
        source: defaultSource,
        inheritedFrom: inherited?.inheritedFrom,
        inheritedRevision: inherited?.inheritedRevision,
      };
    } else if (inherited && Array.isArray(inherited.value)) {
      empty.modalities[field] = inherited as ResolvedField<string[]>;
    }
  }

  // `modalities.ingestionPaths`
  const ownIngest = model.modalities?.ingestionPaths ?? {};
  const allIngestKeys = new Set<string>(Object.keys(ownIngest));
  for (const rp of resolvedPreds) {
    for (const k of Object.keys(rp.caps.modalities.ingestionPaths ?? {})) {
      allIngestKeys.add(k);
    }
  }
  if (allIngestKeys.size > 0) {
    empty.modalities.ingestionPaths = {};
    for (const key of allIngestKeys) {
      if (Object.hasOwn(ownIngest, key)) {
        const val = ownIngest[key]!;
        empty.modalities.ingestionPaths[key] = {
          value: val,
          basis: val === "unknown" ? "unknown" : "direct",
          source: defaultSource,
        };
      } else {
        const cands = resolvedPreds
          .filter(
            (rp) =>
              rp.caps.modalities.ingestionPaths &&
              Object.hasOwn(rp.caps.modalities.ingestionPaths, key),
          )
          .map((rp) => ({
            predId: rp.spec.from,
            predRev: rp.spec.revision,
            priority: rp.spec.priority,
            resolved: rp.caps.modalities.ingestionPaths![key]!,
          }));
        const picked = pickInheritedCandidate<string>(
          `modalities.ingestionPaths.${key}`,
          cands,
          fieldPriority,
        );
        if (picked) {
          empty.modalities.ingestionPaths[key] = picked as ResolvedField<string>;
        }
      }
    }
  }

  // 4. Resolve `reasoning` (handling `effortLevels` setPatch cleanly)
  const ownReasoning = (model.reasoning ?? {}) as Record<string, unknown>;
  const allReasoningKeys = new Set<string>(Object.keys(ownReasoning));
  for (const rp of resolvedPreds) {
    for (const k of Object.keys(rp.caps.reasoning)) {
      if (
        predecessorCoversField(rp.spec, `reasoning.${k}`) ||
        predecessorCoversField(rp.spec, "reasoning")
      ) {
        allReasoningKeys.add(k);
      }
    }
  }
  for (const key of allReasoningKeys) {
    const cands = resolvedPreds
      .filter(
        (rp) =>
          (predecessorCoversField(rp.spec, `reasoning.${key}`) ||
            predecessorCoversField(rp.spec, "reasoning")) &&
          Object.hasOwn(rp.caps.reasoning, key),
      )
      .map((rp) => ({
        predId: rp.spec.from,
        predRev: rp.spec.revision,
        priority: rp.spec.priority,
        resolved: rp.caps.reasoning[key]!,
      }));
    const inherited = pickInheritedCandidate(`reasoning.${key}`, cands, fieldPriority);

    if (Object.hasOwn(ownReasoning, key) && ownReasoning[key] !== undefined) {
      const val = ownReasoning[key];
      if (key === "effortLevels" && isSetPatch(val)) {
        const baseArr =
          inherited && Array.isArray(inherited.value) ? (inherited.value as string[]) : [];
        empty.reasoning[key] = {
          value: applySetPatch(baseArr, val),
          basis: "direct",
          source: defaultSource,
          inheritedFrom: inherited?.inheritedFrom,
          inheritedRevision: inherited?.inheritedRevision,
        };
      } else {
        empty.reasoning[key] = {
          value: deepCloneJson(val),
          basis: val === "unknown" ? "unknown" : "direct",
          source: defaultSource,
        };
      }
    } else if (inherited) {
      empty.reasoning[key] = inherited;
    }
  }

  // 5. Resolve `parameters`
  const ownParams = model.parameters ?? {};
  const allParamKeys = new Set<string>(Object.keys(ownParams));
  for (const rp of resolvedPreds) {
    for (const k of Object.keys(rp.caps.parameters)) {
      if (
        predecessorCoversField(rp.spec, `parameters.${k}`) ||
        predecessorCoversField(rp.spec, "parameters")
      ) {
        allParamKeys.add(k);
      }
    }
  }
  for (const key of allParamKeys) {
    if (Object.hasOwn(ownParams, key)) {
      const val = ownParams[key]!;
      empty.parameters[key] = {
        value: deepCloneJson(val),
        basis: val.behavior === "unknown" ? "unknown" : "direct",
        source: defaultSource,
      };
    } else {
      const cands = resolvedPreds
        .filter(
          (rp) =>
            (predecessorCoversField(rp.spec, `parameters.${key}`) ||
              predecessorCoversField(rp.spec, "parameters")) &&
            Object.hasOwn(rp.caps.parameters, key),
        )
        .map((rp) => ({
          predId: rp.spec.from,
          predRev: rp.spec.revision,
          priority: rp.spec.priority,
          resolved: rp.caps.parameters[key]!,
        }));
      const picked = pickInheritedCandidate(`parameters.${key}`, cands, fieldPriority);
      if (picked) {
        empty.parameters[key] = picked;
      }
    }
  }

  return empty;
}

/** Validate inheritance cycles, missing predecessors, and revision drift across all models in the catalog. */
export function validateInheritance(
  catalog: RegistryCatalog,
  options: ResolveInheritanceOptions = {},
): RuleDiagnostic[] {
  const diagnostics: RuleDiagnostic[] = [];
  const seenDiagKeys = new Set<string>();

  for (const modelId of catalog.models.keys()) {
    const resolved = resolveInheritance(catalog, modelId, options);
    for (const d of resolved.diagnostics) {
      const dedupKey = `${d.ruleId}|${d.file}|${d.pointer ?? ""}|${d.message}`;
      if (!seenDiagKeys.has(dedupKey)) {
        seenDiagKeys.add(dedupKey);
        diagnostics.push(d);
      }
    }
  }

  return diagnostics;
}
