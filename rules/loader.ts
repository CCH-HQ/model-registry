import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import type { z } from "zod";
import {
  type Benchmark,
  type Binding,
  type Calendar,
  type Coverage,
  ENTITY_SCHEMAS,
  type Event,
  type Family,
  type History,
  type Icon,
  type Model,
  type Org,
  type Provider,
  REF_KINDS,
  type Resource,
  type Result,
  type SchemaName,
  type Service,
  type Snapshot,
  type Source,
  type Tariff,
  type TrustPolicy,
  type Vocab,
} from "../schemas/index.ts";
import { collectJsoncDiagnostics, parseJsoncTree } from "../schemas/jsonc.ts";
import {
  encodeJsonPointer,
  type LoadedRecord,
  type LoadRegistryOptions,
  makeDiagnostic,
  type RegistryCatalog,
  type RuleDiagnostic,
} from "./types.ts";

const IGNORED_TOP_DIRS = new Set([
  ".git",
  ".github",
  ".agents",
  ".vscode",
  "node_modules",
  "schemas",
  "rules",
  "tools",
  "compat",
  "tests",
  "docs",
  "editor",
  "fixtures",
  "generated",
]);

interface DiscoveredFile {
  kind: SchemaName;
  id: string;
  file: string;
  absPath: string;
  parentId?: string;
  localKey?: string;
}

const REF_PREFIX_RE = new RegExp(`^(${REF_KINDS.join("|")}):([a-z0-9][a-z0-9_./-]*)(#[^\\s]+)?$`);

function toPosixRelative(rootDir: string, absPath: string): string {
  return path.relative(rootDir, absPath).split(path.sep).join("/");
}

/**
 * Classify a repo-relative `.jsonc` file into its canonical entity kind and canonical ID per Spec §2.3.
 * Returns `undefined` for non-registry `.jsonc` files (e.g. `biome.jsonc`).
 */
export function classifyRegistryFile(relPath: string): Omit<DiscoveredFile, "absPath"> | undefined {
  const parts = relPath.split("/");
  if (parts.length < 2 || !relPath.endsWith(".jsonc")) {
    return undefined;
  }

  const top = parts[0]!;

  // governance/trust-policy.jsonc
  if (relPath === "governance/trust-policy.jsonc") {
    return { kind: "trust-policy", id: "trust-policy:governance", file: relPath };
  }

  // coverage/<ns>/<key>.jsonc (isolated from entity maps)
  if (top === "coverage" && parts.length === 3) {
    const ns = parts[1]!;
    const key = parts[2]!.slice(0, -".jsonc".length);
    return { kind: "coverage", id: `coverage:${ns}/${key}`, file: relPath };
  }

  // org/<ns>/<id>/...
  if (top === "org" && parts.length >= 4) {
    const ns = parts[1]!;
    const id = parts[2]!;
    const parentId = `org:${ns}/${id}`;
    if (parts.length === 4 && parts[3] === "org.jsonc") {
      return { kind: "org", id: parentId, file: relPath };
    }
    return classifyEntitySubfile(parentId, parts.slice(3), relPath);
  }

  // families/<ns>/<id>/...
  if (top === "families" && parts.length >= 4) {
    const ns = parts[1]!;
    const id = parts[2]!;
    const parentId = `family:${ns}/${id}`;
    if (parts.length === 4 && parts[3] === "family.jsonc") {
      return { kind: "family", id: parentId, file: relPath };
    }
    return classifyEntitySubfile(parentId, parts.slice(3), relPath);
  }

  // models/<ns>/<id>/...
  if (top === "models" && parts.length >= 4) {
    const ns = parts[1]!;
    const id = parts[2]!;
    const parentId = `model:${ns}/${id}`;
    if (parts.length === 4 && parts[3] === "model.jsonc") {
      return { kind: "model", id: parentId, file: relPath };
    }
    if (parts.length === 5 && parts[3] === "snapshots") {
      const snapKey = parts[4]!.slice(0, -".jsonc".length);
      return {
        kind: "snapshot",
        id: `${parentId}#snapshots/${snapKey}`,
        file: relPath,
        parentId,
        localKey: snapKey,
      };
    }
    return classifyEntitySubfile(parentId, parts.slice(3), relPath);
  }

  // providers/<ns>/<id>/...
  if (top === "providers" && parts.length >= 4) {
    const ns = parts[1]!;
    const id = parts[2]!;
    const providerId = `provider:${ns}/${id}`;
    if (parts.length === 4 && parts[3] === "provider.jsonc") {
      return { kind: "provider", id: providerId, file: relPath };
    }
    // providers/<ns>/<id>/tariffs/<offer>.jsonc (alternate layout documented in tariff.ts)
    if (parts.length === 5 && parts[3] === "tariffs") {
      const offerKey = parts[4]!.slice(0, -".jsonc".length);
      return {
        kind: "tariff",
        id: `${providerId}#tariffs/${offerKey}`,
        file: relPath,
        parentId: providerId,
        localKey: offerKey,
      };
    }
    // providers/<ns>/<id>/services/<serviceKey>/...
    if (parts[3] === "services" && parts.length >= 6) {
      const serviceKey = parts[4]!;
      const serviceId = `service:${ns}/${id}/${serviceKey}`;
      const rest = parts.slice(5);
      if (rest.length === 1 && rest[0] === "service.jsonc") {
        return {
          kind: "service",
          id: serviceId,
          file: relPath,
          parentId: providerId,
          localKey: serviceKey,
        };
      }
      if (rest.length === 2 && rest[0] === "bindings") {
        const bKey = rest[1]!.slice(0, -".jsonc".length);
        return {
          kind: "binding",
          id: `${serviceId}#bindings/${bKey}`,
          file: relPath,
          parentId: serviceId,
          localKey: bKey,
        };
      }
      if (rest.length === 2 && (rest[0] === "prices" || rest[0] === "tariffs")) {
        const pKey = rest[1]!.slice(0, -".jsonc".length);
        return {
          kind: "tariff",
          id: `${serviceId}#prices/${pKey}`,
          file: relPath,
          parentId: serviceId,
          localKey: pKey,
        };
      }
      if (rest.length === 2 && rest[0] === "offers") {
        const oKey = rest[1]!.slice(0, -".jsonc".length);
        return {
          kind: "tariff",
          id: `${serviceId}#offers/${oKey}`,
          file: relPath,
          parentId: serviceId,
          localKey: oKey,
        };
      }
      return classifyEntitySubfile(serviceId, rest, relPath);
    }
    return classifyEntitySubfile(providerId, parts.slice(3), relPath);
  }

  // resources/<ns>/<id>/resource.jsonc or resources/<ns>/<id>.jsonc
  if (top === "resources") {
    if (parts.length === 3) {
      const ns = parts[1]!;
      const id = parts[2]!.slice(0, -".jsonc".length);
      return { kind: "resource", id: `resource:${ns}/${id}`, file: relPath };
    }
    if (parts.length >= 4) {
      const ns = parts[1]!;
      const id = parts[2]!;
      const resourceId = `resource:${ns}/${id}`;
      if (parts.length === 4 && parts[3] === "resource.jsonc") {
        return { kind: "resource", id: resourceId, file: relPath };
      }
      return classifyEntitySubfile(resourceId, parts.slice(3), relPath);
    }
  }

  // calendars/<ns>/<id>.jsonc
  if (top === "calendars" && parts.length === 3) {
    const ns = parts[1]!;
    const id = parts[2]!.slice(0, -".jsonc".length);
    return { kind: "calendar", id: `calendar:${ns}/${id}`, file: relPath };
  }

  // benchmarks/<ns>/<id>/...
  if (top === "benchmarks" && parts.length >= 4) {
    const ns = parts[1]!;
    const id = parts[2]!;
    const benchmarkId = `benchmark:${ns}/${id}`;
    if (parts.length === 4 && parts[3] === "benchmark.jsonc") {
      return { kind: "benchmark", id: benchmarkId, file: relPath };
    }
    if (parts.length === 5 && parts[3] === "results") {
      const rKey = parts[4]!.slice(0, -".jsonc".length);
      return {
        kind: "result",
        id: `result:${ns}/${id}/${rKey}`,
        file: relPath,
        parentId: benchmarkId,
        localKey: rKey,
      };
    }
    return classifyEntitySubfile(benchmarkId, parts.slice(3), relPath);
  }

  // results/<ns>/<benchmark>/<key>.jsonc
  if (top === "results" && parts.length === 4) {
    const ns = parts[1]!;
    const bench = parts[2]!;
    const key = parts[3]!.slice(0, -".jsonc".length);
    return {
      kind: "result",
      id: `result:${ns}/${bench}/${key}`,
      file: relPath,
      localKey: key,
    };
  }

  // sources/<ns>/<key>.jsonc
  if (top === "sources" && parts.length === 3) {
    const ns = parts[1]!;
    const key = parts[2]!.slice(0, -".jsonc".length);
    return { kind: "source", id: `source:${ns}/${key}`, file: relPath };
  }

  // vocab/<domain>/<ns>/<key>.jsonc
  if (top === "vocab" && parts.length === 4) {
    const domain = parts[1]!;
    const ns = parts[2]!;
    const key = parts[3]!.slice(0, -".jsonc".length);
    return { kind: "vocab", id: `vocab:${domain}/${ns}/${key}`, file: relPath };
  }

  // history/<kind>/<ns>/<id>/<change>.jsonc (or nested for multi-segment entities like services)
  if (top === "history" && parts.length >= 5) {
    const changeKey = parts[parts.length - 1]!.slice(0, -".jsonc".length);
    const stem = parts.slice(1, -1).join("/");
    return {
      kind: "history",
      id: `history:${stem}/${changeKey}`,
      file: relPath,
      localKey: changeKey,
    };
  }

  return undefined;
}

function classifyEntitySubfile(
  parentId: string,
  rest: string[],
  relPath: string,
): Omit<DiscoveredFile, "absPath"> | undefined {
  if (rest.length === 2 && rest[0] === "events") {
    const key = rest[1]!.slice(0, -".jsonc".length);
    return {
      kind: "event",
      id: `${parentId}#events/${key}`,
      file: relPath,
      parentId,
      localKey: key,
    };
  }
  if (rest.length === 2 && rest[0] === "icons") {
    const variant = rest[1]!.slice(0, -".jsonc".length);
    return {
      kind: "icon",
      id: `${parentId}#icons/${variant}`,
      file: relPath,
      parentId,
      localKey: variant,
    };
  }
  if (rest.length === 2 && rest[0] === "history") {
    const change = rest[1]!.slice(0, -".jsonc".length);
    return {
      kind: "history",
      id: `${parentId}#history/${change}`,
      file: relPath,
      parentId,
      localKey: change,
    };
  }
  return undefined;
}

function walkJsoncFiles(rootDir: string, dir: string, out: string[]): void {
  if (!existsSync(dir)) {
    return;
  }
  const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  for (const entry of entries) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (dir === rootDir && IGNORED_TOP_DIRS.has(entry.name)) {
        continue;
      }
      if (entry.name === ".git" || entry.name === "node_modules") {
        continue;
      }
      walkJsoncFiles(rootDir, abs, out);
    } else if (entry.isFile() && entry.name.endsWith(".jsonc")) {
      out.push(abs);
    }
  }
}

/** Detect any self-declared `trusted: true` property anywhere inside a data file (Spec §9.3 / T27). */
function checkSelfDeclaredTrust(
  value: unknown,
  file: string,
  raw: string,
  diagnostics: RuleDiagnostic[],
  segments: string[] = [],
): void {
  if (value === null || typeof value !== "object") {
    return;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      checkSelfDeclaredTrust(value[i], file, raw, diagnostics, [...segments, String(i)]);
    }
    return;
  }
  const rec = value as Record<string, unknown>;
  for (const [k, v] of Object.entries(rec)) {
    const nextPath = [...segments, k];
    if (k === "trusted" && v === true) {
      diagnostics.push(
        makeDiagnostic({
          ruleId: "TRUST_SELF_DECLARED_FORBIDDEN",
          severity: "error",
          file,
          raw,
          pointer: encodeJsonPointer(nextPath),
          message:
            "Self-declared 'trusted: true' inside data files is strictly forbidden; trust is evaluated solely from governance/trust-policy.jsonc.",
          fix: "Remove the 'trusted' field from this data file.",
        }),
      );
    }
    checkSelfDeclaredTrust(v, file, raw, diagnostics, nextPath);
  }
}

function formatZodIssues(
  issues: z.core.$ZodIssue[],
  file: string,
  raw: string,
  kind: SchemaName,
): RuleDiagnostic[] {
  return issues.map((issue) => {
    const pathSegments = issue.path.map((seg) => String(seg));
    const pointer = encodeJsonPointer(pathSegments);
    return makeDiagnostic({
      ruleId: `SCHEMA_${kind.toUpperCase().replace(/-/g, "_")}`,
      severity: "error",
      file,
      raw,
      pointer,
      message: `${issue.message} (at ${pointer})`,
    });
  });
}

function addDep(
  forwardDeps: Map<string, Set<string>>,
  reverseDeps: Map<string, Set<string>>,
  fromId: string,
  toId: string,
): void {
  if (fromId === toId) {
    return;
  }
  let fwd = forwardDeps.get(fromId);
  if (!fwd) {
    fwd = new Set();
    forwardDeps.set(fromId, fwd);
  }
  fwd.add(toId);

  let rev = reverseDeps.get(toId);
  if (!rev) {
    rev = new Set();
    reverseDeps.set(toId, rev);
  }
  rev.add(fromId);
}

/** Recursively extract all typed entity reference strings and their JSON Pointers from a parsed record. */
function collectTypedRefs(
  value: unknown,
  segments: (string | number)[],
  out: Array<{ ref: string; kind: string; baseId: string; fragment?: string; pointer: string }>,
  skipKeys: Set<string>,
): void {
  if (typeof value === "string") {
    const match = REF_PREFIX_RE.exec(value);
    if (match) {
      const kind = match[1]!;
      const body = match[2]!;
      const fragment = match[3];
      out.push({
        ref: value,
        kind,
        baseId: `${kind}:${body}`,
        fragment,
        pointer: encodeJsonPointer(segments),
      });
    }
    return;
  }
  if (value === null || typeof value !== "object") {
    return;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      collectTypedRefs(value[i], [...segments, i], out, skipKeys);
    }
    return;
  }
  const rec = value as Record<string, unknown>;
  for (const [k, v] of Object.entries(rec)) {
    if (segments.length === 0 && skipKeys.has(k)) {
      continue;
    }
    // Skip checking prose strings in `description` or `notes` or `rawStatusText` or `reason` as refs
    if (
      k === "description" ||
      k === "notes" ||
      k === "note" ||
      k === "rawStatusText" ||
      k === "rawDateText" ||
      k === "reason" ||
      k === "excerpt" ||
      k === "definition" ||
      k === "title" ||
      k === "callId" ||
      k === "callIds" ||
      k === "factFingerprint"
    ) {
      continue;
    }
    collectTypedRefs(v, [...segments, k], out, skipKeys);
  }
}

/** Resolve a canonical ref (with optional fragment) against the loaded catalog. */
export function resolveEntityRef(
  catalog: RegistryCatalog,
  refKind: string,
  baseId: string,
  fragment?: string,
): { resolved: boolean; canonicalTargetId: string; missingDetail?: string } {
  switch (refKind) {
    case "org":
      return { resolved: catalog.orgs.has(baseId), canonicalTargetId: baseId };
    case "family":
      return { resolved: catalog.families.has(baseId), canonicalTargetId: baseId };
    case "model": {
      if (fragment?.startsWith("#snapshots/")) {
        const snapId = `${baseId}${fragment}`;
        if (!catalog.models.has(baseId)) {
          return {
            resolved: false,
            canonicalTargetId: snapId,
            missingDetail: `base model '${baseId}'`,
          };
        }
        return {
          resolved: catalog.snapshots.has(snapId),
          canonicalTargetId: snapId,
          missingDetail: `snapshot '${snapId}'`,
        };
      }
      return { resolved: catalog.models.has(baseId), canonicalTargetId: baseId };
    }
    case "provider": {
      if (fragment?.startsWith("#tariffs/")) {
        const tariffId = `${baseId}${fragment}`;
        if (!catalog.providers.has(baseId)) {
          return {
            resolved: false,
            canonicalTargetId: tariffId,
            missingDetail: `provider '${baseId}'`,
          };
        }
        const hasTariff = catalog.tariffs.has(tariffId);
        return {
          resolved: hasTariff,
          canonicalTargetId: tariffId,
          missingDetail: hasTariff ? undefined : `tariff '${tariffId}'`,
        };
      }
      return { resolved: catalog.providers.has(baseId), canonicalTargetId: baseId };
    }
    case "service": {
      const svc = findServiceRecord(catalog, baseId);
      if (!svc) {
        const canonicalTargetId = fragment ? `${baseId}${fragment}` : baseId;
        return {
          resolved: false,
          canonicalTargetId,
          missingDetail: fragment ? `service '${baseId}'` : undefined,
        };
      }
      if (fragment?.startsWith("#bindings/")) {
        const bId = `${svc.id}${fragment}`;
        const hasBinding = catalog.bindings.has(bId);
        return {
          resolved: hasBinding,
          canonicalTargetId: bId,
          missingDetail: hasBinding ? undefined : `binding '${bId}'`,
        };
      }
      if (fragment?.startsWith("#prices/")) {
        const tariffId = `${svc.id}${fragment}`;
        const hasTariff = catalog.tariffs.has(tariffId);
        return {
          resolved: hasTariff,
          canonicalTargetId: tariffId,
          missingDetail: hasTariff ? undefined : `tariff '${tariffId}'`,
        };
      }
      if (fragment?.startsWith("#tariffs/")) {
        const tariffKey = fragment.slice("#tariffs/".length);
        const exactTariffId = `${svc.id}${fragment}`;
        const priceTariffId = `${svc.id}#prices/${tariffKey}`;
        if (catalog.tariffs.has(exactTariffId)) {
          return { resolved: true, canonicalTargetId: exactTariffId };
        }
        if (catalog.tariffs.has(priceTariffId)) {
          return { resolved: true, canonicalTargetId: priceTariffId };
        }
        return {
          resolved: false,
          canonicalTargetId: exactTariffId,
          missingDetail: `tariff '${exactTariffId}'`,
        };
      }
      if (fragment?.startsWith("#offers/")) {
        const offerKey = fragment.slice("#offers/".length);
        const hasInline = Boolean(svc.data.offers && Object.hasOwn(svc.data.offers, offerKey));
        const exactOfferId = `${svc.id}${fragment}`;
        const matchingTariff =
          catalog.tariffs.get(exactOfferId) ??
          Array.from(catalog.tariffs.values()).find(
            (t) =>
              (t.parentId === svc.id || t.data.service === svc.id) &&
              (t.localKey === offerKey || t.data.offer === offerKey),
          );
        return {
          resolved: hasInline || Boolean(matchingTariff),
          canonicalTargetId: matchingTariff?.id ?? exactOfferId,
          missingDetail: hasInline || matchingTariff ? undefined : `offer '${exactOfferId}'`,
        };
      }
      return { resolved: true, canonicalTargetId: svc.id };
    }
    case "resource":
      return { resolved: catalog.resources.has(baseId), canonicalTargetId: baseId };
    case "calendar":
      return { resolved: catalog.calendars.has(baseId), canonicalTargetId: baseId };
    case "benchmark":
      return { resolved: catalog.benchmarks.has(baseId), canonicalTargetId: baseId };
    case "result":
      return { resolved: catalog.results.has(baseId), canonicalTargetId: baseId };
    case "source":
      // `source:<ns>/<key>#locator` resolves to `source:<ns>/<key>`
      return { resolved: catalog.sources.has(baseId), canonicalTargetId: baseId };
    case "vocab":
      return { resolved: catalog.vocabs.has(baseId), canonicalTargetId: baseId };
    default:
      return { resolved: false, canonicalTargetId: baseId };
  }
}

/**
 * Look up a service by exact 3-segment canonical ID (`service:<ns>/<providerId>/<serviceKey>`)
 * or 2-segment shorthand (`service:<ns>/<serviceKey>` when `<ns> === <providerId>`).
 */
export function findServiceRecord(
  catalog: RegistryCatalog,
  serviceRef: string,
): LoadedRecord<Service> | undefined {
  const exact = catalog.services.get(serviceRef);
  if (exact) {
    return exact;
  }
  const match = /^service:([a-z0-9][a-z0-9_-]*)\/([a-z0-9][a-z0-9_-]*)$/.exec(serviceRef);
  if (match) {
    const ns = match[1]!;
    const key = match[2]!;
    return catalog.services.get(`service:${ns}/${ns}/${key}`);
  }
  return undefined;
}

/** Load and structurally validate an entire Model Registry repository directory. */
export function loadRegistry(rootDir: string, options: LoadRegistryOptions = {}): RegistryCatalog {
  const absRoot = path.resolve(rootDir);
  const catalog: RegistryCatalog = {
    rootDir: absRoot,
    orgs: new Map(),
    families: new Map(),
    models: new Map(),
    snapshots: new Map(),
    providers: new Map(),
    services: new Map(),
    bindings: new Map(),
    tariffs: new Map(),
    resources: new Map(),
    calendars: new Map(),
    benchmarks: new Map(),
    results: new Map(),
    sources: new Map(),
    events: new Map(),
    icons: new Map(),
    vocabs: new Map(),
    histories: new Map(),
    coverages: new Map(),
    allRecords: new Map(),
    fileToIds: new Map(),
    idToFile: new Map(),
    forwardDeps: new Map(),
    reverseDeps: new Map(),
    diagnostics: [],
  };

  if (!existsSync(absRoot) || !statSync(absRoot).isDirectory()) {
    catalog.diagnostics.push({
      ruleId: "LOAD_ROOT_NOT_FOUND",
      severity: "error",
      file: ".",
      message: `Registry root directory does not exist: ${absRoot}`,
    });
    return catalog;
  }

  const allJsoncPaths: string[] = [];
  walkJsoncFiles(absRoot, absRoot, allJsoncPaths);

  const discovered: DiscoveredFile[] = [];
  for (const absPath of allJsoncPaths) {
    const relPath = toPosixRelative(absRoot, absPath);
    const classified = classifyRegistryFile(relPath);
    if (!classified) {
      continue;
    }
    if (classified.kind === "coverage" && options.includeCoverage === false) {
      continue;
    }
    discovered.push({ ...classified, absPath });
  }

  // Track raw parsed objects for inline-vs-sidecar conflict checks (even for undocumented inline keys like `events`)
  const rawObjectByFile = new Map<string, Record<string, unknown>>();
  const sidecarKeysByParent = {
    snapshots: new Map<string, Map<string, string>>(), // modelId -> (snapKey -> file)
    bindings: new Map<string, Map<string, string>>(), // serviceId -> (bindingKey -> file)
    offers: new Map<string, Map<string, string>>(), // serviceId -> (offerKey -> file)
    events: new Map<string, Map<string, string>>(), // parentId -> (eventKey -> file)
  };

  const registerRecord = <T>(
    map: Map<string, LoadedRecord<T>>,
    rec: LoadedRecord<T>,
    addToEntityMaps = true,
  ): boolean => {
    if (map.has(rec.id)) {
      const existing = map.get(rec.id)!;
      catalog.diagnostics.push(
        makeDiagnostic({
          ruleId: "LOAD_DUPLICATE_ID",
          severity: "error",
          file: rec.file,
          raw: rec.raw,
          message: `Duplicate canonical ID '${rec.id}' (already defined in ${existing.file}).`,
          fix: "Ensure every entity and sidecar has a unique canonical ID.",
        }),
      );
      return false;
    }
    map.set(rec.id, rec);
    if (addToEntityMaps) {
      catalog.allRecords.set(rec.id, rec);
      catalog.idToFile.set(rec.id, rec.file);
      const ids = catalog.fileToIds.get(rec.file) ?? [];
      ids.push(rec.id);
      catalog.fileToIds.set(rec.file, ids);
    }
    return true;
  };

  const trackSidecar = (
    bucket: Map<string, Map<string, string>>,
    parentId: string | undefined,
    localKey: string | undefined,
    file: string,
  ): void => {
    if (!parentId || !localKey) {
      return;
    }
    let m = bucket.get(parentId);
    if (!m) {
      m = new Map();
      bucket.set(parentId, m);
    }
    m.set(localKey, file);
  };

  // Phase 1: Parse JSONC & validate against Zod schemas
  for (const item of discovered) {
    let raw: string;
    try {
      raw = readFileSync(item.absPath, "utf8");
    } catch (err) {
      catalog.diagnostics.push({
        ruleId: "LOAD_READ_ERROR",
        severity: "error",
        file: item.file,
        message: `Failed to read file: ${err instanceof Error ? err.message : String(err)}`,
      });
      continue;
    }

    const allowFiniteFloats = item.kind === "icon";
    const { diagnostics: jsoncDiags } = collectJsoncDiagnostics(raw, { allowFiniteFloats });
    if (jsoncDiags.length > 0) {
      for (const jd of jsoncDiags) {
        catalog.diagnostics.push({
          ruleId: `JSONC_${jd.code.toUpperCase()}`,
          severity: "error",
          file: item.file,
          line: jd.line,
          column: jd.column,
          pointer: jd.pointer,
          message: jd.message,
        });
      }
      continue;
    }

    let parsedValue: unknown;
    try {
      parsedValue = parseJsoncTree(raw, { allowFiniteFloats }).value;
    } catch (err) {
      catalog.diagnostics.push({
        ruleId: "JSONC_PARSE_ERROR",
        severity: "error",
        file: item.file,
        message: err instanceof Error ? err.message : String(err),
      });
      continue;
    }

    if (parsedValue !== null && typeof parsedValue === "object" && !Array.isArray(parsedValue)) {
      rawObjectByFile.set(item.file, parsedValue as Record<string, unknown>);
    }

    // Reject self-declared `trusted: true` on all non-governance files
    if (item.kind !== "trust-policy") {
      checkSelfDeclaredTrust(parsedValue, item.file, raw, catalog.diagnostics);
    }

    const schema = ENTITY_SCHEMAS[item.kind];
    const result = schema.safeParse(parsedValue);
    if (!result.success) {
      catalog.diagnostics.push(...formatZodIssues(result.error.issues, item.file, raw, item.kind));
      continue;
    }

    const data = result.data;
    const baseRecord = {
      id: item.id,
      kind: item.kind,
      file: item.file,
      absPath: item.absPath,
      raw,
      parentId: item.parentId,
      localKey: item.localKey,
    };

    switch (item.kind) {
      case "org":
        registerRecord(catalog.orgs, { ...baseRecord, data: data as Org });
        break;
      case "family":
        registerRecord(catalog.families, { ...baseRecord, data: data as Family });
        break;
      case "model": {
        const model = data as Model;
        registerRecord(catalog.models, { ...baseRecord, data: model });
        break;
      }
      case "snapshot": {
        const snap = data as Snapshot;
        trackSidecar(sidecarKeysByParent.snapshots, item.parentId, item.localKey, item.file);
        if (item.localKey && snap.key !== item.localKey) {
          catalog.diagnostics.push(
            makeDiagnostic({
              ruleId: "LOAD_ID_PATH_MISMATCH",
              severity: "error",
              file: item.file,
              raw,
              pointer: "/key",
              message: `Snapshot key '${snap.key}' does not match filename '${item.localKey}.jsonc'.`,
            }),
          );
        }
        registerRecord(catalog.snapshots, { ...baseRecord, data: snap });
        break;
      }
      case "provider":
        registerRecord(catalog.providers, { ...baseRecord, data: data as Provider });
        break;
      case "service": {
        const svc = data as Service;
        registerRecord(catalog.services, { ...baseRecord, data: svc });
        break;
      }
      case "binding": {
        const binding = data as Binding;
        trackSidecar(sidecarKeysByParent.bindings, item.parentId, item.localKey, item.file);
        registerRecord(catalog.bindings, { ...baseRecord, data: binding });
        break;
      }
      case "tariff": {
        const tariff = data as Tariff;
        if (item.id.includes("#offers/")) {
          trackSidecar(sidecarKeysByParent.offers, item.parentId, item.localKey, item.file);
        }
        registerRecord(catalog.tariffs, { ...baseRecord, data: tariff });
        break;
      }
      case "resource":
        registerRecord(catalog.resources, { ...baseRecord, data: data as Resource });
        break;
      case "calendar": {
        const cal = data as Calendar;
        if (cal.id !== item.id) {
          catalog.diagnostics.push(
            makeDiagnostic({
              ruleId: "LOAD_ID_PATH_MISMATCH",
              severity: "error",
              file: item.file,
              raw,
              pointer: "/id",
              message: `Calendar id '${cal.id}' does not match canonical path ID '${item.id}'.`,
            }),
          );
        }
        registerRecord(catalog.calendars, { ...baseRecord, data: cal });
        break;
      }
      case "benchmark": {
        const bench = data as Benchmark;
        if (bench.id !== item.id) {
          catalog.diagnostics.push(
            makeDiagnostic({
              ruleId: "LOAD_ID_PATH_MISMATCH",
              severity: "error",
              file: item.file,
              raw,
              pointer: "/id",
              message: `Benchmark id '${bench.id}' does not match canonical path ID '${item.id}'.`,
            }),
          );
        }
        registerRecord(catalog.benchmarks, { ...baseRecord, data: bench });
        break;
      }
      case "result":
        registerRecord(catalog.results, { ...baseRecord, data: data as Result });
        break;
      case "source": {
        const src = data as Source;
        if (src.id !== item.id) {
          catalog.diagnostics.push(
            makeDiagnostic({
              ruleId: "LOAD_ID_PATH_MISMATCH",
              severity: "error",
              file: item.file,
              raw,
              pointer: "/id",
              message: `Source id '${src.id}' does not match canonical path ID '${item.id}'.`,
            }),
          );
        }
        registerRecord(catalog.sources, { ...baseRecord, data: src });
        break;
      }
      case "event":
        trackSidecar(sidecarKeysByParent.events, item.parentId, item.localKey, item.file);
        registerRecord(catalog.events, { ...baseRecord, data: data as Event });
        break;
      case "icon":
        registerRecord(catalog.icons, { ...baseRecord, data: data as Icon });
        break;
      case "vocab": {
        const vocab = data as Vocab;
        registerRecord(catalog.vocabs, { ...baseRecord, data: vocab });
        break;
      }
      case "history":
        registerRecord(catalog.histories, { ...baseRecord, data: data as History });
        break;
      case "coverage":
        // Coverage manifests are STRICTLY isolated outside entity discovery maps per Spec §2.3
        registerRecord(catalog.coverages, { ...baseRecord, data: data as Coverage }, false);
        break;
      case "trust-policy":
        catalog.trustPolicy = { ...baseRecord, data: data as TrustPolicy };
        break;
    }
  }

  // Phase 2: Register inline snapshots & bindings and detect inline-vs-sidecar conflicts!
  for (const modelRec of catalog.models.values()) {
    const sidecarSnaps = sidecarKeysByParent.snapshots.get(modelRec.id);
    if (modelRec.data.snapshots) {
      for (const [snapKey, snapInline] of Object.entries(modelRec.data.snapshots)) {
        const snapId = `${modelRec.id}#snapshots/${snapKey}`;
        if (sidecarSnaps?.has(snapKey)) {
          catalog.diagnostics.push(
            makeDiagnostic({
              ruleId: "LOAD_INLINE_SIDECAR_CONFLICT",
              severity: "error",
              file: modelRec.file,
              raw: modelRec.raw,
              pointer: encodeJsonPointer(["snapshots", snapKey]),
              message: `Snapshot '${snapKey}' is defined both inline in '${modelRec.file}' and as sidecar '${sidecarSnaps.get(snapKey)}'.`,
              fix: "Keep only one definition (either inline under model.snapshots or in snapshots/<key>.jsonc).",
            }),
          );
          continue;
        }
        const snapData: Snapshot = {
          ...snapInline,
          key: snapKey,
          model: modelRec.id,
        };
        registerRecord(catalog.snapshots, {
          id: snapId,
          kind: "snapshot",
          file: modelRec.file,
          absPath: modelRec.absPath,
          raw: modelRec.raw,
          data: snapData,
          parentId: modelRec.id,
          localKey: snapKey,
          inline: true,
        });
      }
    }
  }

  for (const svcRec of catalog.services.values()) {
    const sidecarBindings = sidecarKeysByParent.bindings.get(svcRec.id);
    if (svcRec.data.bindings) {
      for (const [bKey, bInline] of Object.entries(svcRec.data.bindings)) {
        const bId = `${svcRec.id}#bindings/${bKey}`;
        if (sidecarBindings?.has(bKey)) {
          catalog.diagnostics.push(
            makeDiagnostic({
              ruleId: "LOAD_INLINE_SIDECAR_CONFLICT",
              severity: "error",
              file: svcRec.file,
              raw: svcRec.raw,
              pointer: encodeJsonPointer(["bindings", bKey]),
              message: `Binding '${bKey}' is defined both inline in '${svcRec.file}' and as sidecar '${sidecarBindings.get(bKey)}'.`,
              fix: "Keep only one definition (either inline under service.bindings or in bindings/<key>.jsonc).",
            }),
          );
          continue;
        }
        const bindingData: Binding = {
          ...bInline,
          service: bInline.service ?? svcRec.id,
        };
        registerRecord(catalog.bindings, {
          id: bId,
          kind: "binding",
          file: svcRec.file,
          absPath: svcRec.absPath,
          raw: svcRec.raw,
          data: bindingData,
          parentId: svcRec.id,
          localKey: bKey,
          inline: true,
        });
      }
    }

    const sidecarOffers = sidecarKeysByParent.offers.get(svcRec.id);
    if (svcRec.data.offers && sidecarOffers) {
      for (const offerKey of Object.keys(svcRec.data.offers)) {
        if (sidecarOffers.has(offerKey)) {
          catalog.diagnostics.push(
            makeDiagnostic({
              ruleId: "LOAD_INLINE_SIDECAR_CONFLICT",
              severity: "error",
              file: svcRec.file,
              raw: svcRec.raw,
              pointer: encodeJsonPointer(["offers", offerKey]),
              message: `Offer '${offerKey}' is defined both inline in '${svcRec.file}' and as sidecar '${sidecarOffers.get(offerKey)}'.`,
              fix: "Keep only one definition for the offer key.",
            }),
          );
        }
      }
    }
  }

  // Also detect inline `events` object colliding with sidecar `events/<key>.jsonc` on raw objects
  for (const [parentId, eventFiles] of sidecarKeysByParent.events.entries()) {
    const parentFile = catalog.idToFile.get(parentId);
    if (!parentFile) {
      continue;
    }
    const rawObj = rawObjectByFile.get(parentFile);
    if (
      rawObj &&
      typeof rawObj.events === "object" &&
      rawObj.events !== null &&
      !Array.isArray(rawObj.events)
    ) {
      const inlineEvents = rawObj.events as Record<string, unknown>;
      for (const [eKey, eFile] of eventFiles.entries()) {
        if (Object.hasOwn(inlineEvents, eKey)) {
          const parentRec = catalog.allRecords.get(parentId);
          catalog.diagnostics.push(
            makeDiagnostic({
              ruleId: "LOAD_INLINE_SIDECAR_CONFLICT",
              severity: "error",
              file: parentFile,
              raw: parentRec?.raw,
              pointer: encodeJsonPointer(["events", eKey]),
              message: `Event '${eKey}' is defined both inline in '${parentFile}' and as sidecar '${eFile}'.`,
              fix: "Remove the duplicate inline event or sidecar file.",
            }),
          );
        }
      }
    }
  }

  // Phase 3: Cross-reference validation & dependency graph construction
  const selfIdSkipKeys = new Set(["id"]);
  for (const rec of catalog.allRecords.values()) {
    // Link parent-child dependency edges
    if (rec.parentId) {
      if (!catalog.allRecords.has(rec.parentId)) {
        catalog.diagnostics.push(
          makeDiagnostic({
            ruleId: "REF_MISSING_PARENT",
            severity: "error",
            file: rec.file,
            raw: rec.raw,
            message: `Parent entity '${rec.parentId}' for '${rec.id}' does not exist.`,
          }),
        );
      } else {
        addDep(catalog.forwardDeps, catalog.reverseDeps, rec.id, rec.parentId);
      }
    }

    const refs: Array<{
      ref: string;
      kind: string;
      baseId: string;
      fragment?: string;
      pointer: string;
    }> = [];
    collectTypedRefs(rec.data, [], refs, selfIdSkipKeys);

    for (const found of refs) {
      const res = resolveEntityRef(catalog, found.kind, found.baseId, found.fragment);
      if (!res.resolved) {
        // Note: in `history` records, `oldValue` / `newValue` inside `patches` may legitimately
        // reference historical/retracted IDs or snapshots; only check top-level `subject` and `sources` as hard refs.
        if (rec.kind === "history" && found.pointer.startsWith("/patches/")) {
          continue;
        }
        catalog.diagnostics.push(
          makeDiagnostic({
            ruleId: "REF_UNRESOLVED",
            severity: "error",
            file: rec.file,
            raw: rec.raw,
            pointer: found.pointer,
            message: `Unresolved ${found.kind} reference '${found.ref}'${res.missingDetail ? ` (missing ${res.missingDetail})` : ""}.`,
            fix: `Ensure target record '${res.canonicalTargetId}' exists or correct the reference.`,
          }),
        );
      } else {
        addDep(catalog.forwardDeps, catalog.reverseDeps, rec.id, res.canonicalTargetId);
      }
    }
  }

  // Validate vocab parent acyclicity
  validateVocabHierarchy(catalog);

  return catalog;
}

function validateVocabHierarchy(catalog: RegistryCatalog): void {
  const state = new Map<string, "visiting" | "done">();
  for (const vocabRec of catalog.vocabs.values()) {
    if (state.get(vocabRec.id) === "done") {
      continue;
    }
    const chain: string[] = [];
    let cur: LoadedRecord<Vocab> | undefined = vocabRec;
    while (cur) {
      const curState = state.get(cur.id);
      if (curState === "visiting") {
        const idx = chain.indexOf(cur.id);
        const cycle = [...chain.slice(idx), cur.id].join(" -> ");
        catalog.diagnostics.push(
          makeDiagnostic({
            ruleId: "VOCAB_CYCLE",
            severity: "error",
            file: cur.file,
            raw: cur.raw,
            pointer: "/parent",
            message: `Cycle detected in vocab parent hierarchy: ${cycle}.`,
          }),
        );
        break;
      }
      if (curState === "done") {
        break;
      }
      state.set(cur.id, "visiting");
      chain.push(cur.id);
      const parentRef: string | undefined = cur.data.parent;
      cur = parentRef ? catalog.vocabs.get(parentRef) : undefined;
    }
    for (const id of chain) {
      state.set(id, "done");
    }
  }
}

/**
 * Compute all canonical record IDs transitively impacted by a set of changed record IDs
 * using `catalog.reverseDeps`.
 */
export function getTransitiveDependents(
  catalog: RegistryCatalog,
  seedIds: Iterable<string>,
): Set<string> {
  const visited = new Set<string>();
  const queue: string[] = [];
  for (const id of seedIds) {
    if (!visited.has(id)) {
      visited.add(id);
      queue.push(id);
    }
  }
  while (queue.length > 0) {
    const cur = queue.shift()!;
    const deps = catalog.reverseDeps.get(cur);
    if (!deps) {
      continue;
    }
    for (const depId of deps) {
      if (!visited.has(depId)) {
        visited.add(depId);
        queue.push(depId);
      }
    }
  }
  return visited;
}
