#!/usr/bin/env bun
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  computeCoverageReport,
  computeFactFingerprint,
  evaluateLifecycle,
  findServiceRecord,
  getTransitiveDependents,
  loadRegistry,
  normalizeInherits,
  type RegistryCatalog,
  type RuleDiagnostic,
  replayHistory,
  resolveFamilyPointers,
  resolveInheritance,
  validateCatalog,
} from "../rules/index.ts";

export interface CliResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

interface ParsedArgs {
  positionals: string[];
  flags: Record<string, string | boolean>;
}

function parseArgs(argv: readonly string[]): ParsedArgs {
  const positionals: string[] = [];
  const flags: Record<string, string | boolean> = {};
  const valueFlags = new Set([
    "root",
    "base",
    "as-of",
    "known-at",
    "principal",
    "operation",
    "write-mode",
  ]);

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg.startsWith("--")) {
      const eqIdx = arg.indexOf("=");
      if (eqIdx > 2) {
        const key = arg.slice(2, eqIdx);
        const val = arg.slice(eqIdx + 1);
        flags[key] = val;
      } else {
        const key = arg.slice(2);
        const next = argv[i + 1];
        if (valueFlags.has(key) && next !== undefined && !next.startsWith("--")) {
          flags[key] = next;
          i += 1;
        } else {
          flags[key] = true;
        }
      }
    } else {
      positionals.push(arg);
    }
  }
  return { positionals, flags };
}

function getStringFlag(flags: Record<string, string | boolean>, name: string): string | undefined {
  const val = flags[name];
  return typeof val === "string" ? val : undefined;
}

function getBoolFlag(flags: Record<string, string | boolean>, name: string): boolean {
  return flags[name] === true || flags[name] === "true";
}

function getChangedFilesFromGit(rootDir: string, baseRef?: string): string[] {
  const changed = new Set<string>();
  const runGit = (args: string[]): string | undefined => {
    try {
      return execFileSync("git", args, {
        cwd: rootDir,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch {
      return undefined;
    }
  };

  if (baseRef) {
    const diffOut =
      runGit(["diff", "--name-only", `${baseRef}...HEAD`]) ??
      runGit(["diff", "--name-only", baseRef]);
    if (diffOut) {
      for (const line of diffOut.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (trimmed) changed.add(trimmed);
      }
    }
  }

  // Always include unstaged + staged + untracked working tree files
  const wtDiff = runGit(["diff", "--name-only", "HEAD"]) ?? runGit(["diff", "--name-only"]);
  if (wtDiff) {
    for (const line of wtDiff.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (trimmed) changed.add(trimmed);
    }
  }
  const untracked = runGit(["ls-files", "--others", "--exclude-standard"]);
  if (untracked) {
    for (const line of untracked.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (trimmed) changed.add(trimmed);
    }
  }

  return [...changed].sort();
}

export interface FindMatch {
  id: string;
  kind: string;
  name: string;
  file: string;
  score: number;
  matchedOn: string[];
}

/** Fuzzy & exact deduplicated search across names, IDs, aliases, callIds, providers, and families. */
export function findInCatalog(catalog: RegistryCatalog, query: string): FindMatch[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    return [];
  }
  const tokens = q.split(/\s+/).filter(Boolean);
  const results = new Map<string, FindMatch>();

  const scoreCandidate = (_label: string, value: string): number => {
    const v = value.toLowerCase();
    if (v === q) return 100;
    if (v.startsWith(q)) return 80;
    if (v.includes(q)) return 60;
    if (tokens.length > 1 && tokens.every((t) => v.includes(t))) return 45;
    // Subsequence fuzzy score for short identifiers (e.g. `dsv4` -> `deepseek-v4`)
    let ti = 0;
    for (let i = 0; i < v.length && ti < q.length; i++) {
      if (v[i] === q[ti]) ti += 1;
    }
    if (ti === q.length && q.length >= 3) return 25;
    return 0;
  };

  const consider = (
    id: string,
    kind: string,
    name: string,
    file: string,
    fields: Array<{ label: string; value: string }>,
  ): void => {
    let bestScore = 0;
    const matchedOn: string[] = [];
    for (const f of fields) {
      const s = scoreCandidate(f.label, f.value);
      if (s > 0) {
        if (s > bestScore) bestScore = s;
        matchedOn.push(`${f.label}=${f.value}`);
      }
    }
    if (bestScore === 0) return;

    const existing = results.get(id);
    if (!existing) {
      results.set(id, { id, kind, name, file, score: bestScore, matchedOn });
    } else {
      existing.score = Math.max(existing.score, bestScore);
      for (const m of matchedOn) {
        if (!existing.matchedOn.includes(m)) {
          existing.matchedOn.push(m);
        }
      }
    }
  };

  for (const rec of catalog.orgs.values()) {
    const fields: Array<{ label: string; value: string }> = [
      { label: "id", value: rec.id },
      { label: "name", value: rec.data.name },
    ];
    for (const [loc, val] of Object.entries(rec.data.localizedNames ?? {})) {
      fields.push({ label: `localizedNames.${loc}`, value: val });
    }
    for (const alias of rec.data.aliases ?? []) {
      fields.push({ label: "alias", value: alias });
    }
    consider(rec.id, "org", rec.data.name, rec.file, fields);
  }

  for (const rec of catalog.families.values()) {
    consider(rec.id, "family", rec.data.name, rec.file, [
      { label: "id", value: rec.id },
      { label: "name", value: rec.data.name },
      { label: "publisher", value: rec.data.publisher },
      ...(rec.data.tags ?? []).map((t) => ({ label: "tag", value: t })),
    ]);
  }

  for (const rec of catalog.models.values()) {
    consider(rec.id, "model", rec.data.name, rec.file, [
      { label: "id", value: rec.id },
      { label: "name", value: rec.data.name },
      { label: "family", value: rec.data.family },
      ...(rec.data.publisher ? [{ label: "publisher", value: rec.data.publisher }] : []),
      ...(rec.data.tags ?? []).map((t) => ({ label: "tag", value: t })),
    ]);
  }

  for (const rec of catalog.snapshots.values()) {
    consider(rec.id, "snapshot", rec.data.officialName ?? rec.data.key, rec.file, [
      { label: "id", value: rec.id },
      { label: "key", value: rec.data.key },
      ...(rec.data.officialName ? [{ label: "officialName", value: rec.data.officialName }] : []),
    ]);
  }

  for (const rec of catalog.providers.values()) {
    consider(rec.id, "provider", rec.data.name, rec.file, [
      { label: "id", value: rec.id },
      { label: "name", value: rec.data.name },
      { label: "operator", value: rec.data.operator },
    ]);
  }

  for (const rec of catalog.services.values()) {
    consider(rec.id, "service", rec.data.name, rec.file, [
      { label: "id", value: rec.id },
      { label: "name", value: rec.data.name },
      ...(rec.data.provider ? [{ label: "provider", value: rec.data.provider }] : []),
      { label: "operator", value: rec.data.operator },
    ]);
  }

  for (const rec of catalog.bindings.values()) {
    consider(rec.id, "binding", rec.data.callId, rec.file, [
      { label: "id", value: rec.id },
      { label: "callId", value: rec.data.callId },
      ...(rec.data.target ? [{ label: "target", value: rec.data.target }] : []),
    ]);
  }

  for (const rec of catalog.tariffs.values()) {
    consider(rec.id, "tariff", rec.data.offer, rec.file, [
      { label: "id", value: rec.id },
      { label: "offer", value: rec.data.offer },
      ...(rec.data.callIds ?? []).map((c) => ({ label: "callId", value: c })),
      ...(rec.data.target ? [{ label: "target", value: rec.data.target }] : []),
    ]);
  }

  for (const rec of catalog.benchmarks.values()) {
    consider(rec.id, "benchmark", rec.data.name, rec.file, [
      { label: "id", value: rec.id },
      { label: "name", value: rec.data.name },
      { label: "task", value: rec.data.task },
    ]);
  }

  for (const rec of catalog.resources.values()) {
    consider(rec.id, "resource", rec.data.name, rec.file, [
      { label: "id", value: rec.id },
      { label: "name", value: rec.data.name },
      { label: "category", value: rec.data.category },
    ]);
  }

  return [...results.values()].sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}

function resolveScaffoldTarget(
  kind: string,
  pathOrId: string,
): { relPath: string; canonicalId: string; localKey: string } {
  // If user passed an explicit `.jsonc` relative path
  if (pathOrId.endsWith(".jsonc")) {
    const clean = pathOrId.replace(/\\/g, "/").replace(/^\.\//, "");
    const base = path.basename(clean, ".jsonc");
    return { relPath: clean, canonicalId: `${kind}:${base}`, localKey: base };
  }

  const stripped = pathOrId.includes(":") ? pathOrId.slice(pathOrId.indexOf(":") + 1) : pathOrId;
  const parts = stripped.split("/").filter(Boolean);
  const last = parts[parts.length - 1] ?? "item";

  switch (kind) {
    case "org": {
      const [ns, id] = parts.length >= 2 ? [parts[0]!, parts[1]!] : [parts[0]!, parts[0]!];
      return { relPath: `org/${ns}/${id}/org.jsonc`, canonicalId: `org:${ns}/${id}`, localKey: id };
    }
    case "family": {
      const [ns, id] = parts.length >= 2 ? [parts[0]!, parts[1]!] : ["example", parts[0]!];
      return {
        relPath: `families/${ns}/${id}/family.jsonc`,
        canonicalId: `family:${ns}/${id}`,
        localKey: id,
      };
    }
    case "model": {
      const [ns, id] = parts.length >= 2 ? [parts[0]!, parts[1]!] : ["example", parts[0]!];
      return {
        relPath: `models/${ns}/${id}/model.jsonc`,
        canonicalId: `model:${ns}/${id}`,
        localKey: id,
      };
    }
    case "snapshot": {
      const [ns, id, key] =
        parts.length >= 3 ? [parts[0]!, parts[1]!, parts[2]!] : ["example", "model", last];
      return {
        relPath: `models/${ns}/${id}/snapshots/${key}.jsonc`,
        canonicalId: `model:${ns}/${id}#snapshots/${key}`,
        localKey: key,
      };
    }
    case "provider": {
      const [ns, id] = parts.length >= 2 ? [parts[0]!, parts[1]!] : [parts[0]!, parts[0]!];
      return {
        relPath: `providers/${ns}/${id}/provider.jsonc`,
        canonicalId: `provider:${ns}/${id}`,
        localKey: id,
      };
    }
    case "service": {
      const [ns, id, key] =
        parts.length >= 3
          ? [parts[0]!, parts[1]!, parts[2]!]
          : [parts[0]!, parts[0]!, parts[1] ?? "api"];
      return {
        relPath: `providers/${ns}/${id}/services/${key}/service.jsonc`,
        canonicalId: `service:${ns}/${id}/${key}`,
        localKey: key,
      };
    }
    case "binding": {
      const [ns, id, svc, key] =
        parts.length >= 4
          ? [parts[0]!, parts[1]!, parts[2]!, parts[3]!]
          : ["example", "example", "api", last];
      return {
        relPath: `providers/${ns}/${id}/services/${svc}/bindings/${key}.jsonc`,
        canonicalId: `service:${ns}/${id}/${svc}#bindings/${key}`,
        localKey: key,
      };
    }
    case "tariff": {
      const [ns, id, svc, key] =
        parts.length >= 4
          ? [parts[0]!, parts[1]!, parts[2]!, parts[3]!]
          : ["example", "example", "api", last];
      return {
        relPath: `providers/${ns}/${id}/services/${svc}/prices/${key}.jsonc`,
        canonicalId: `service:${ns}/${id}/${svc}#prices/${key}`,
        localKey: key,
      };
    }
    case "resource": {
      const [ns, id] = parts.length >= 2 ? [parts[0]!, parts[1]!] : ["example", parts[0]!];
      return {
        relPath: `resources/${ns}/${id}/resource.jsonc`,
        canonicalId: `resource:${ns}/${id}`,
        localKey: id,
      };
    }
    case "calendar": {
      const [ns, id] = parts.length >= 2 ? [parts[0]!, parts[1]!] : ["global", parts[0]!];
      return {
        relPath: `calendars/${ns}/${id}.jsonc`,
        canonicalId: `calendar:${ns}/${id}`,
        localKey: id,
      };
    }
    case "benchmark": {
      const [ns, id] = parts.length >= 2 ? [parts[0]!, parts[1]!] : ["core", parts[0]!];
      return {
        relPath: `benchmarks/${ns}/${id}/benchmark.jsonc`,
        canonicalId: `benchmark:${ns}/${id}`,
        localKey: id,
      };
    }
    case "result": {
      const [ns, bench, key] =
        parts.length >= 3 ? [parts[0]!, parts[1]!, parts[2]!] : ["core", "bench", last];
      return {
        relPath: `benchmarks/${ns}/${bench}/results/${key}.jsonc`,
        canonicalId: `result:${ns}/${bench}/${key}`,
        localKey: key,
      };
    }
    case "source": {
      const [ns, key] = parts.length >= 2 ? [parts[0]!, parts[1]!] : ["core", parts[0]!];
      return {
        relPath: `sources/${ns}/${key}.jsonc`,
        canonicalId: `source:${ns}/${key}`,
        localKey: key,
      };
    }
    case "event": {
      const [ns, id, key] =
        parts.length >= 3 ? [parts[0]!, parts[1]!, parts[2]!] : ["example", "model", last];
      return {
        relPath: `models/${ns}/${id}/events/${key}.jsonc`,
        canonicalId: `model:${ns}/${id}#events/${key}`,
        localKey: key,
      };
    }
    case "vocab": {
      const [domain, ns, key] =
        parts.length >= 3 ? [parts[0]!, parts[1]!, parts[2]!] : ["tasks", "core", last];
      return {
        relPath: `vocab/${domain}/${ns}/${key}.jsonc`,
        canonicalId: `vocab:${domain}/${ns}/${key}`,
        localKey: key,
      };
    }
    case "coverage": {
      const [ns, key] = parts.length >= 2 ? [parts[0]!, parts[1]!] : [parts[0]!, parts[0]!];
      return {
        relPath: `coverage/${ns}/${key}.jsonc`,
        canonicalId: `coverage:${ns}/${key}`,
        localKey: key,
      };
    }
    default:
      throw new Error(
        `Unsupported entity kind '${kind}'. Supported kinds: org, family, model, snapshot, provider, service, binding, tariff, resource, calendar, benchmark, result, source, event, vocab, coverage.`,
      );
  }
}

function buildScaffoldTemplate(kind: string, canonicalId: string, localKey: string): string {
  const today = new Date().toISOString().slice(0, 10);
  const nowIso = `${today}T00:00:00Z`;

  switch (kind) {
    case "org":
      return `{
  // Organization canonical record (${canonicalId})
  "name": "${localKey}",
  "roles": ["lab"],
  "description": {
    "zh-CN": "请填写该机构的原创简体中文介绍。",
    "en": "Write an original English description of this organization."
  },
  "homepage": "https://${localKey}.example.org",
  "verifiedDomains": ["${localKey}.example.org"]
}
`;
    case "family":
      return `{
  // Model family record (${canonicalId})
  "name": "${localKey}",
  "publisher": "org:example/example",
  "description": {
    "zh-CN": "请填写该模型系列的原创简体中文概述。",
    "en": "Write an original English overview of this model family."
  }
}
`;
    case "model":
      return `{
  // Public AI model record (${canonicalId})
  // See docs/fields/model.md and .agents/skills/write-descriptions/SKILL.md
  "name": "${localKey}",
  "family": "family:example/example",
  "publisher": "org:example/example",
  "revision": "r1",
  "stage": "ga",
  "release": {
    "date": "${today}",
    "source": "https://example.org/blog/${localKey}",
    "sourceKind": "official_blog"
  },
  "modalities": {
    "input": ["text"],
    "output": ["text"]
  },
  "description": {
    "zh-CN": "请结合已核实结构化参数撰写 120-240 字的原创简体中文模型介绍，不包含价格、跑分或营销最高级。",
    "en": "Write an original 70-140 word English model description grounded strictly in verified structured specs without live prices, benchmark scores, or time-decaying superlatives."
  }
}
`;
    case "snapshot":
      return `{
  // Model snapshot record (${canonicalId})
  "key": "${localKey}",
  "releasedAt": "${today}",
  "source": "https://example.org/changelog/${localKey}"
}
`;
    case "provider":
      return `{
  // Provider record (${canonicalId})
  "name": "${localKey}",
  "operator": "org:example/example",
  "description": {
    "zh-CN": "请填写该服务商的原创简体中文介绍。",
    "en": "Write an original English description of this provider."
  },
  "homepage": "https://${localKey}.example.org",
  "supportedCurrencies": ["USD"]
}
`;
    case "service":
      return `{
  // Provider service deployment (${canonicalId}) — 5-axis channel taxonomy
  "name": "${localKey}",
  "seller": "org:example/example",
  "operator": "org:example/example",
  "billingEntity": "org:example/example",
  "channel": {
    "origin": "own",
    "sale": "direct",
    "operation": "selfHosted",
    "routing": "native",
    "authorization": "confirmed"
  },
  "protocols": ["openai-chat-completions"]
}
`;
    case "binding":
      return `{
  // Verbatim callId binding (${canonicalId})
  "callId": "${localKey}",
  "aliasKind": "canonical",
  "target": "model:example/model",
  "targetState": "verified",
  "status": "active",
  "observedAt": "${today}"
}
`;
    case "tariff":
      return `{
  // Pricing tariff (${canonicalId}) — exact decimal strings, independent native currencies
  "offer": "${localKey}",
  "unit": "per_M_tokens",
  "coverage": "complete",
  "quotes": {
    "USD": {
      "source": "https://example.org/pricing",
      "charges": {
        "input": "1.00",
        "output": "2.00"
      }
    }
  }
}
`;
    case "resource":
      return `{
  // Metered companion resource (${canonicalId})
  "name": "${localKey}",
  "owner": "org:example/example",
  "category": "tool",
  "description": {
    "zh-CN": "请填写该计费资源的原创简体中文说明。",
    "en": "Write an original English description of this metered resource."
  },
  "meter": "per_call",
  "sources": ["https://example.org/pricing"]
}
`;
    case "calendar":
      return `{
  // Statutory holiday calendar (${canonicalId})
  "id": "${canonicalId}",
  "name": "${localKey}",
  "timezone": "UTC",
  "coveredFrom": "${today.slice(0, 4)}-01-01",
  "coveredThrough": "${today.slice(0, 4)}-12-31",
  "statutoryHolidays": [],
  "makeupWorkdays": [],
  "sources": ["https://example.org/holidays"]
}
`;
    case "benchmark":
      return `{
  // Benchmark definition (${canonicalId})
  "id": "${canonicalId}",
  "name": "${localKey}",
  "maintainer": "org:example/example",
  "version": "1.0",
  "task": "coding",
  "metric": "pass@1",
  "unit": "percent",
  "direction": "higher_is_better",
  "description": {
    "zh-CN": "请填写该评测基准的原创简体中文说明。",
    "en": "Write an original English description of this benchmark."
  },
  "sources": ["https://example.org/benchmark"]
}
`;
    case "result":
      return `{
  // Scoped benchmark result (${canonicalId})
  "benchmark": "benchmark:core/example",
  "resultKind": "benchmark_score",
  "reporterRelation": "self_reported",
  "executor": "org:example/example",
  "reporter": "org:example/example",
  "method": "official_harness",
  "target": {
    "model": "model:example/model"
  },
  "observedAt": "${today}",
  "config": {
    "temperature": "0"
  },
  "score": {
    "value": "75.0"
  },
  "source": "https://example.org/eval"
}
`;
    case "source":
      return `{
  // Primary source record (${canonicalId})
  "id": "${canonicalId}",
  "url": "https://example.org/announcement",
  "kind": "official_blog",
  "title": "${localKey}",
  "retrievedAt": "${nowIso}"
}
`;
    case "event":
      return `{
  // Scoped lifecycle event (${canonicalId})
  "kind": "deprecation",
  "subject": "model:example/model",
  "scope": {
    "level": "model_global"
  },
  "authority": "vendor_official",
  "announcedAt": "${today}",
  "checkedAt": "${today}",
  "source": "https://example.org/deprecations",
  "locator": "section-1",
  "rawStatusText": "Verbatim vendor status quote here."
}
`;
    case "vocab": {
      const domain = canonicalId.slice("vocab:".length).split("/")[0] ?? "tasks";
      return `{
  // Controlled vocabulary entry (${canonicalId})
  "domain": "${domain}",
  "key": "${localKey}",
  "code": "${localKey}",
  "name": {
    "zh-CN": "${localKey}",
    "en": "${localKey}"
  },
  "definition": {
    "zh-CN": "请填写术语定义。",
    "en": "Write a concise controlled vocabulary definition."
  },
  "examples": ["example-usage"]
}
`;
    }
    case "coverage":
      return `{
  // Per-lab official catalog coverage manifest (${canonicalId})
  "lab": "org:example/example",
  "group": "intl_frontier",
  "baselineDate": "${today}",
  "scope": {
    "includeRetired": false,
    "includeOpenWeightsOnly": true,
    "includePreview": true
  },
  "officialCatalogs": [
    {
      "url": "https://example.org/docs/models",
      "kind": "models_docs",
      "checkedAt": "${today}"
    }
  ],
  "models": [],
  "pricingUnits": []
}
`;
    default:
      throw new Error(`Unsupported scaffold kind '${kind}'`);
  }
}

export interface ImpactReport {
  baseRef?: string;
  changedFiles: string[];
  changedIds: string[];
  transitiveDependents: string[];
  inheritedModels: Array<{
    modelId: string;
    predecessorId: string;
    pinnedRevision: string;
    drifted: boolean;
  }>;
  descriptionBasisDrift: Array<{
    modelId: string;
    locale: string;
    recorded: string;
    computed: string;
  }>;
  affectedOffersAndBindings: string[];
  familyPointerImpacts: Array<{
    familyId: string;
    latestAnnounced: string | string[] | null;
    latestStable: string | string[] | null;
  }>;
  retirementImpacts: Array<{ subject: string; status: string; scheduledDate?: string }>;
}

/** Compute cross-file impact analysis for a set of changed files (Spec §9.4). */
export function analyzeImpact(
  catalog: RegistryCatalog,
  changedFiles: string[],
  options: { baseRef?: string; asOf?: string } = {},
): ImpactReport {
  const normFiles = changedFiles.map((f) => f.replace(/\\/g, "/").replace(/^\.\//, ""));
  const changedIds = new Set<string>();
  for (const f of normFiles) {
    for (const id of catalog.fileToIds.get(f) ?? []) {
      changedIds.add(id);
    }
  }

  const transitiveSet = getTransitiveDependents(catalog, changedIds);
  for (const id of changedIds) {
    transitiveSet.delete(id);
  }
  const transitiveDependents = [...transitiveSet].sort();
  const impactedUnion = new Set<string>([...changedIds, ...transitiveDependents]);

  // 1. Inherited models whose predecessor changed or drifted
  const inheritedModels: ImpactReport["inheritedModels"] = [];
  for (const [mId, mRec] of catalog.models.entries()) {
    const norm = normalizeInherits(mRec.data.inherits);
    if (!norm) continue;
    const resolved = resolveInheritance(catalog, mId);
    for (const pred of norm.predecessors) {
      if (changedIds.has(pred.from) || impactedUnion.has(mId)) {
        const drifted = resolved.driftWarnings.some((d) => d.predecessorId === pred.from);
        if (changedIds.has(pred.from) || drifted) {
          inheritedModels.push({
            modelId: mId,
            predecessorId: pred.from,
            pinnedRevision: pred.revision,
            drifted,
          });
        }
      }
    }
  }

  // 2. descriptionBasis drift on impacted models
  const descriptionBasisDrift: ImpactReport["descriptionBasisDrift"] = [];
  for (const mId of impactedUnion) {
    const mRec = catalog.models.get(mId);
    if (!mRec?.data.descriptionBasis) continue;
    for (const [locale, basis] of Object.entries(mRec.data.descriptionBasis)) {
      const computed = computeFactFingerprint(mRec.data, basis.factPaths);
      if (basis.factFingerprint !== computed) {
        descriptionBasisDrift.push({
          modelId: mId,
          locale,
          recorded: basis.factFingerprint,
          computed,
        });
      }
    }
  }

  // 3. Affected offers / tariffs and call bindings
  const affectedOffersAndBindings = [...impactedUnion]
    .filter((id) => catalog.bindings.has(id) || catalog.tariffs.has(id))
    .sort();

  // 4. Family pointer impacts
  const affectedFamilies = new Set<string>();
  for (const id of impactedUnion) {
    if (catalog.families.has(id)) {
      affectedFamilies.add(id);
    } else if (catalog.models.has(id)) {
      const famId = catalog.models.get(id)!.data.family;
      if (catalog.families.has(famId)) {
        affectedFamilies.add(famId);
      }
    }
  }
  const asOf = options.asOf ?? new Date().toISOString();
  const familyPointerImpacts: ImpactReport["familyPointerImpacts"] = [];
  for (const famId of [...affectedFamilies].sort()) {
    const ptrs = resolveFamilyPointers(catalog, famId, { asOf });
    familyPointerImpacts.push({
      familyId: famId,
      latestAnnounced:
        ptrs.latestAnnounced.status === "resolved"
          ? (ptrs.latestAnnounced.target ?? null)
          : ptrs.latestAnnounced.status === "tied"
            ? ptrs.latestAnnounced.candidates
            : null,
      latestStable:
        ptrs.latestStable.status === "resolved"
          ? (ptrs.latestStable.target ?? null)
          : ptrs.latestStable.status === "tied"
            ? ptrs.latestStable.candidates
            : null,
    });
  }

  // 5. Retirement impacts on impacted models/services/events
  const retirementImpacts: ImpactReport["retirementImpacts"] = [];
  const retirementSubjects = new Set<string>();
  for (const id of impactedUnion) {
    if (catalog.models.has(id) || catalog.services.has(id)) {
      retirementSubjects.add(id);
    } else if (catalog.events.has(id)) {
      retirementSubjects.add(catalog.events.get(id)!.data.subject);
    }
  }
  for (const subj of [...retirementSubjects].sort()) {
    const ev = evaluateLifecycle(catalog, subj, { asOf });
    if (ev.status === "deprecated" || ev.status === "retired" || ev.scheduledRetirement) {
      retirementImpacts.push({
        subject: subj,
        status: ev.status,
        scheduledDate: ev.scheduledRetirement?.date,
      });
    }
  }

  return {
    baseRef: options.baseRef,
    changedFiles: normFiles,
    changedIds: [...changedIds].sort(),
    transitiveDependents,
    inheritedModels,
    descriptionBasisDrift,
    affectedOffersAndBindings,
    familyPointerImpacts,
    retirementImpacts,
  };
}

function formatDiagnostic(d: RuleDiagnostic): string {
  const loc =
    d.line !== undefined
      ? d.column !== undefined
        ? `${d.file}:${d.line}:${d.column}`
        : `${d.file}:${d.line}`
      : d.file;
  const tag = d.severity.toUpperCase();
  const base = `[${tag}] ${loc} [${d.ruleId}] ${d.message}`;
  return d.fix ? `${base}\n  fix: ${d.fix}` : base;
}

const HELP_TEXT = `Usage: bun run registry <command> [options]

Commands:
  find <query> [--root <dir>] [--json]
      Fuzzy/exact dedup search across names, IDs, aliases, callIds, providers, families.

  new <kind> <path-or-id> [--root <dir>] [--force]
      Scaffold a minimal valid JSONC template with field hints & comments.

  impact [--base <ref>] [--as-of <iso>] [--root <dir>] [--json]
      Compute reverse-dependency, inheritance, descriptionBasis, offer/binding,
      family pointer, and retirement impacts for changed files.

  check [--changed] [--base <ref>] [--as-of <iso>] [--known-at <iso>] [--root <dir>] [--json]
      Run full or incremental (--changed) L1+L2+L3 validation.

  history replay <entityRef> [--as-of <iso>] [--known-at <iso>] [--root <dir>] [--json]
      Reconstruct bitemporal state at (asOf, knownAt) from structured history logs.

  coverage [--root <dir>] [--json]
      Generate per-lab model, pricing, binding, benchmark, and SVG icon coverage report.
`;

/** Programmatic CLI entrypoint for `tools/registry.ts` (cleanly testable without spawning shells). */
export function runCli(argv: readonly string[]): CliResult {
  const { positionals, flags } = parseArgs(argv);
  const cmd = positionals[0];
  const rootDir = path.resolve(getStringFlag(flags, "root") ?? process.cwd());
  const asJson = getBoolFlag(flags, "json");

  if (!cmd || cmd === "help" || getBoolFlag(flags, "help")) {
    return { exitCode: 0, stdout: HELP_TEXT, stderr: "" };
  }

  try {
    switch (cmd) {
      case "find": {
        const query = positionals.slice(1).join(" ").trim();
        if (!query) {
          return {
            exitCode: 1,
            stdout: "",
            stderr: "Error: 'find' requires a <query> argument.\n",
          };
        }
        const catalog = loadRegistry(rootDir);
        const matches = findInCatalog(catalog, query);
        if (asJson) {
          return { exitCode: 0, stdout: `${JSON.stringify(matches, null, 2)}\n`, stderr: "" };
        }
        if (matches.length === 0) {
          return { exitCode: 0, stdout: `No matches found for "${query}".\n`, stderr: "" };
        }
        const lines = matches.map(
          (m) =>
            `${m.id} (${m.kind}) — ${m.name} [${m.file}] (score=${m.score}; ${m.matchedOn.slice(0, 3).join(", ")})`,
        );
        return { exitCode: 0, stdout: `${lines.join("\n")}\n`, stderr: "" };
      }

      case "new": {
        const kind = positionals[1];
        const target = positionals[2];
        if (!kind || !target) {
          return {
            exitCode: 1,
            stdout: "",
            stderr: "Error: 'new' requires <kind> and <path-or-id>.\n",
          };
        }
        const { relPath, canonicalId, localKey } = resolveScaffoldTarget(kind, target);
        const absPath = path.join(rootDir, relPath);
        if (existsSync(absPath) && !getBoolFlag(flags, "force")) {
          return {
            exitCode: 1,
            stdout: "",
            stderr: `Error: File already exists: ${relPath} (pass --force to overwrite).\n`,
          };
        }
        const content = buildScaffoldTemplate(kind, canonicalId, localKey);
        mkdirSync(path.dirname(absPath), { recursive: true });
        writeFileSync(absPath, content, "utf8");
        const msg = asJson
          ? `${JSON.stringify({ created: relPath, canonicalId, kind }, null, 2)}\n`
          : `Created ${relPath} (${canonicalId})\n`;
        return { exitCode: 0, stdout: msg, stderr: "" };
      }

      case "impact": {
        const baseRef = getStringFlag(flags, "base");
        const asOf = getStringFlag(flags, "as-of");
        const catalog = loadRegistry(rootDir);
        const changedFiles = getChangedFilesFromGit(rootDir, baseRef);
        const report = analyzeImpact(catalog, changedFiles, { baseRef, asOf });
        if (asJson) {
          return { exitCode: 0, stdout: `${JSON.stringify(report, null, 2)}\n`, stderr: "" };
        }
        const lines: string[] = [
          `Impact Report (${baseRef ? `base=${baseRef}` : "working tree"}):`,
          `  Changed files (${report.changedFiles.length}): ${report.changedFiles.join(", ") || "none"}`,
          `  Changed entities (${report.changedIds.length}): ${report.changedIds.join(", ") || "none"}`,
          `  Transitive dependents (${report.transitiveDependents.length}): ${report.transitiveDependents.join(", ") || "none"}`,
          `  Inherited models affected (${report.inheritedModels.length}): ${
            report.inheritedModels
              .map(
                (m) =>
                  `${m.modelId}<-${m.predecessorId}@${m.pinnedRevision}${m.drifted ? " [DRIFT]" : ""}`,
              )
              .join(", ") || "none"
          }`,
          `  descriptionBasis drift (${report.descriptionBasisDrift.length}): ${
            report.descriptionBasisDrift.map((d) => `${d.modelId}[${d.locale}]`).join(", ") ||
            "none"
          }`,
          `  Affected offers/bindings (${report.affectedOffersAndBindings.length}): ${
            report.affectedOffersAndBindings.join(", ") || "none"
          }`,
          `  Family pointer impacts (${report.familyPointerImpacts.length}): ${
            report.familyPointerImpacts
              .map(
                (f) =>
                  `${f.familyId}(announced=${Array.isArray(f.latestAnnounced) ? f.latestAnnounced.join("|") : (f.latestAnnounced ?? "none")}, stable=${Array.isArray(f.latestStable) ? f.latestStable.join("|") : (f.latestStable ?? "none")})`,
              )
              .join("; ") || "none"
          }`,
          `  Retirement impacts (${report.retirementImpacts.length}): ${
            report.retirementImpacts
              .map(
                (r) => `${r.subject}:${r.status}${r.scheduledDate ? `(${r.scheduledDate})` : ""}`,
              )
              .join(", ") || "none"
          }`,
        ];
        return { exitCode: 0, stdout: `${lines.join("\n")}\n`, stderr: "" };
      }

      case "check": {
        const changedOnly = getBoolFlag(flags, "changed");
        const baseRef = getStringFlag(flags, "base");
        const asOf = getStringFlag(flags, "as-of");
        const catalog = loadRegistry(rootDir);

        let changedFiles: string[] | undefined;
        if (changedOnly) {
          changedFiles = getChangedFilesFromGit(rootDir, baseRef);
          if (changedFiles.length === 0) {
            const payload = {
              passed: true,
              errorCount: 0,
              warningCount: 0,
              scopedFiles: [],
              diagnostics: [],
            };
            return {
              exitCode: 0,
              stdout: asJson
                ? `${JSON.stringify(payload, null, 2)}\n`
                : "OK: 0 changed files detected; 0 errors, 0 warnings.\n",
              stderr: "",
            };
          }
        }

        const report = validateCatalog(catalog, { asOf, changedFiles });
        if (asJson) {
          const payload = {
            passed: report.passed,
            errorCount: report.errorCount,
            warningCount: report.warningCount,
            scopedFiles: report.scopedFiles,
            diagnostics: report.diagnostics,
          };
          return {
            exitCode: report.passed ? 0 : 1,
            stdout: `${JSON.stringify(payload, null, 2)}\n`,
            stderr: "",
          };
        }

        const lines = report.diagnostics.map(formatDiagnostic);
        const summary = `${report.passed ? "PASS" : "FAIL"}: ${catalog.allRecords.size} record(s) loaded, ${report.errorCount} error(s), ${report.warningCount} warning(s).`;
        lines.push(summary);
        return {
          exitCode: report.passed ? 0 : 1,
          stdout: `${lines.join("\n")}\n`,
          stderr: "",
        };
      }

      case "history": {
        const sub = positionals[1];
        if (sub !== "replay") {
          return {
            exitCode: 1,
            stdout: "",
            stderr:
              "Error: Expected 'history replay <entityRef> [--as-of <iso>] [--known-at <iso>]'.\n",
          };
        }
        const entityRef = positionals[2];
        if (!entityRef) {
          return {
            exitCode: 1,
            stdout: "",
            stderr: "Error: 'history replay' requires an <entityRef> argument.\n",
          };
        }
        const catalog = loadRegistry(rootDir);
        const normRef = entityRef.startsWith("service:")
          ? (findServiceRecord(catalog, entityRef)?.id ?? entityRef)
          : entityRef;
        const entries = [...catalog.histories.values()]
          .filter((h) => h.data.subject === normRef || h.data.subject === entityRef)
          .map((h) => h.data);

        if (entries.length === 0) {
          return {
            exitCode: 1,
            stdout: "",
            stderr: `Error: No history entries found for '${entityRef}'.\n`,
          };
        }

        const asOf = getStringFlag(flags, "as-of") ?? new Date().toISOString();
        const knownAt = getStringFlag(flags, "known-at");
        const replayed = replayHistory(entries, { asOf, knownAt });
        const output = {
          subject: normRef,
          asOf,
          knownAt: knownAt ?? null,
          ...replayed,
        };
        return {
          exitCode: 0,
          stdout: `${JSON.stringify(output, null, 2)}\n`,
          stderr: "",
        };
      }

      case "coverage": {
        const catalog = loadRegistry(rootDir, { includeCoverage: true });
        const report = computeCoverageReport(catalog);
        if (asJson) {
          return { exitCode: 0, stdout: `${JSON.stringify(report, null, 2)}\n`, stderr: "" };
        }
        if (report.labs.length === 0) {
          return {
            exitCode: 0,
            stdout: `Coverage Report: 0 lab manifest(s) found.\nSummary: models=${report.summary.models.percentage} (${report.summary.models.numerator}/${report.summary.models.denominator}), pricing=${report.summary.pricing.percentage} (${report.summary.pricing.numerator}/${report.summary.pricing.denominator}), icons=${report.summary.icons.percentage}\n`,
            stderr: "",
          };
        }
        const lines: string[] = ["Lab Coverage Report", "-------------------"];
        for (const lab of report.labs) {
          lines.push(
            `${lab.lab} [${lab.group}] (baseline ${lab.baselineDate}):`,
            `  Models : ${lab.models.numerator}/${lab.models.denominator} (${lab.models.percentage}) | pending=${lab.models.pending} | excluded=${lab.models.excluded} | bilingualVerified=${lab.models.bilingualVerified}`,
            `  Pricing: ${lab.pricing.numerator}/${lab.pricing.denominator} (${lab.pricing.percentage}) | pending=${lab.pricing.pending} | inquiry_only=${lab.pricing.inquiryOnly}`,
            `  Release: >=date ${lab.releasePrecision.atLeastDate.numerator}/${lab.releasePrecision.atLeastDate.denominator} (${lab.releasePrecision.atLeastDate.percentage}) | Bindings verified: ${lab.callBindings.verifiedCoverage.percentage} | Icons: ${lab.icons.coverage.percentage} (official=${lab.icons.official}, derived=${lab.icons.derived}, fallback=${lab.icons.fallback}, restricted=${lab.icons.restricted}, missing=${lab.icons.missing})`,
            `  Catalogs: ${lab.officialCatalogUrls.join(", ")}`,
          );
        }
        lines.push(
          "-------------------",
          `Total (${report.summary.labCount} labs): Models ${report.summary.models.numerator}/${report.summary.models.denominator} (${report.summary.models.percentage}) | Pricing ${report.summary.pricing.numerator}/${report.summary.pricing.denominator} (${report.summary.pricing.percentage}, inquiry_only=${report.summary.pricingInquiryOnly}) | Icons ${report.summary.icons.numerator}/${report.summary.icons.denominator} (${report.summary.icons.percentage})`,
        );
        return { exitCode: 0, stdout: `${lines.join("\n")}\n`, stderr: "" };
      }

      default:
        return {
          exitCode: 1,
          stdout: "",
          stderr: `Error: Unknown command '${cmd}'. Run 'bun run registry --help' for usage.\n`,
        };
    }
  } catch (err) {
    return {
      exitCode: 1,
      stdout: "",
      stderr: `Error: ${err instanceof Error ? err.message : String(err)}\n`,
    };
  }
}

if (import.meta.main) {
  const res = runCli(process.argv.slice(2));
  if (res.stdout) process.stdout.write(res.stdout);
  if (res.stderr) process.stderr.write(res.stderr);
  process.exit(res.exitCode);
}
