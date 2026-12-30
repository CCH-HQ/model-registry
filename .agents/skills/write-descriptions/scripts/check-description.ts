#!/usr/bin/env bun
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  computeFactFingerprint,
  countEnWords,
  countZhChars,
  validateEntityDescription,
} from "../../../../rules/descriptions.ts";
import {
  collectJsoncDiagnostics,
  ENTITY_SCHEMAS,
  parseEntityJsonc,
  type SchemaName,
} from "../../../../schemas/index.ts";

type DescriptiveKind = "model" | "org" | "family" | "provider" | "resource" | "benchmark";
const VALID_KINDS = new Set<DescriptiveKind>([
  "model",
  "org",
  "family",
  "provider",
  "resource",
  "benchmark",
]);

function inferKind(data: unknown): DescriptiveKind {
  if (data && typeof data === "object" && !Array.isArray(data)) {
    const obj = data as Record<string, unknown>;
    if ("family" in obj && "release" in obj) return "model";
    if ("owner" in obj && "category" in obj && "meter" in obj) return "resource";
    if ("maintainer" in obj && "direction" in obj) return "benchmark";
    if ("operator" in obj && "homepage" in obj) return "provider";
    if ("roles" in obj && "homepage" in obj) return "org";
    if ("publisher" in obj) return "family";
  }
  return "model";
}

function defaultFactPathsForModel(modelData: Record<string, unknown>): string[] {
  const candidates = [
    "/name",
    "/publisher",
    "/positioning",
    "/stage",
    "/architecture",
    "/limits",
    "/modalities",
    "/reasoning",
    "/features",
    "/safetyEvaluations",
  ];
  return candidates.filter((ptr) => {
    const key = ptr.slice(1);
    return modelData[key] !== undefined;
  });
}

function main(): number {
  const args = process.argv.slice(2);
  let filePath: string | undefined;
  let explicitKind: DescriptiveKind | undefined;
  let computeBasis = false;
  let strict = false;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg === "--compute-basis") {
      computeBasis = true;
    } else if (arg === "--strict") {
      strict = true;
    } else if (arg === "--kind") {
      const next = args[++i] as DescriptiveKind | undefined;
      if (!next || !VALID_KINDS.has(next)) {
        console.error(`Invalid --kind: ${next ?? "(missing)"}`);
        return 1;
      }
      explicitKind = next;
    } else if (arg === "--help" || arg === "-h") {
      console.log(
        "Usage: bun run .agents/skills/write-descriptions/scripts/check-description.ts <entity.jsonc> [--kind model|org|family|provider|resource|benchmark] [--compute-basis] [--strict]",
      );
      return 0;
    } else if (!arg.startsWith("-") && !filePath) {
      filePath = arg;
    } else {
      console.error(`Unknown argument: ${arg}`);
      return 1;
    }
  }

  if (!filePath) {
    console.error("Missing <entity.jsonc> path.");
    return 1;
  }

  const absPath = path.resolve(filePath);
  const displayPath = path.relative(process.cwd(), absPath) || filePath;
  let raw: string;
  try {
    raw = readFileSync(absPath, "utf8");
  } catch (err) {
    console.error(`Failed to read ${displayPath}: ${err instanceof Error ? err.message : err}`);
    return 1;
  }

  const errors: string[] = [];
  const warnings: string[] = [];

  if (/file:\/\/\//i.test(raw)) {
    errors.push(
      "[LINT_NO_HARDCODED_LOCAL_LINKS] Hardcoded file:/// URI found; use repo-relative or https:// URLs.",
    );
  }

  const { diagnostics: jsoncDiags, value: parsedRaw } = collectJsoncDiagnostics(raw, {
    file: displayPath,
  });
  for (const diag of jsoncDiags) {
    errors.push(`[${diag.code}] line ${diag.line}:${diag.column}: ${diag.message}`);
  }
  if (jsoncDiags.length > 0) {
    for (const e of errors) console.error(`  ERROR ${e}`);
    return 1;
  }

  const itemsToAudit: Array<{ label: string; value: unknown; isArrayItem: boolean }> =
    Array.isArray(parsedRaw)
      ? parsedRaw.map((item, idx) => ({
          label: `${displayPath}[${idx}]`,
          value: item,
          isArrayItem: true,
        }))
      : [{ label: displayPath, value: parsedRaw, isArrayItem: false }];

  if (itemsToAudit.length === 0) {
    console.error(`  ERROR [EMPTY_ARRAY] ${displayPath}: example array is empty.`);
    return 1;
  }

  for (const item of itemsToAudit) {
    const kind: DescriptiveKind = explicitKind ?? inferKind(item.value);
    let entity: Record<string, unknown>;
    try {
      entity = item.isArrayItem
        ? (ENTITY_SCHEMAS[kind as SchemaName].parse(item.value) as Record<string, unknown>)
        : (parseEntityJsonc(kind as SchemaName, raw, { file: displayPath }) as Record<
            string,
            unknown
          >);
    } catch (err) {
      errors.push(
        `[SCHEMA_${kind.toUpperCase()}] (${item.label}) ${err instanceof Error ? err.message : String(err)}`,
      );
      continue;
    }

    const description = entity.description as Record<string, string> | undefined;
    const descriptionBasis = entity.descriptionBasis as
      | Record<
          string,
          {
            factPaths: string[];
            revision?: string;
            factFingerprint: string;
            reviewedAt?: string;
            warningOverrides?: Array<{ term: string; context: string }>;
          }
        >
      | undefined;

    const zhText = description?.["zh-CN"] ?? "";
    const enText = description?.en ?? "";
    const zhCount = countZhChars(zhText);
    const enCount = countEnWords(enText);
    const entityLabel = String(entity.name ?? item.label);

    const diags = validateEntityDescription({
      entityId: entityLabel,
      file: item.label,
      raw: item.isArrayItem ? JSON.stringify(item.value, null, 2) : raw,
      entityData: entity,
      description,
      descriptionBasis,
      isFormalModel: kind === "model",
    });

    for (const d of diags) {
      if (d.severity === "error") {
        errors.push(`[${d.ruleId}] (${entityLabel}) ${d.pointer ?? ""}: ${d.message}`);
      } else {
        warnings.push(`[${d.ruleId}] (${entityLabel}) ${d.pointer ?? ""}: ${d.message}`);
      }
    }

    console.log(`Description Audit: ${item.label} — ${entityLabel} (kind=${kind})`);
    console.log(`  zh-CN length: ${zhCount} chars${kind === "model" ? " (target 120–240)" : ""}`);
    console.log(`  en length:    ${enCount} words${kind === "model" ? " (target 70–140)" : ""}`);

    if (kind === "model") {
      const today = new Date().toISOString().slice(0, 10);
      const zhPaths = descriptionBasis?.["zh-CN"]?.factPaths ?? defaultFactPathsForModel(entity);
      const enPaths = descriptionBasis?.en?.factPaths ?? zhPaths;
      const zhHash = computeFactFingerprint(entity, zhPaths);
      const enHash = computeFactFingerprint(entity, enPaths);
      const hasDrift = diags.some((d) => d.ruleId === "DESC_BASIS_DRIFT");

      if (computeBasis || !descriptionBasis || hasDrift) {
        const snippet = {
          descriptionBasis: {
            "zh-CN": {
              factPaths: zhPaths,
              revision: descriptionBasis?.["zh-CN"]?.revision ?? "r1",
              factFingerprint: zhHash,
              reviewedAt: today,
            },
            en: {
              factPaths: enPaths,
              revision: descriptionBasis?.en?.revision ?? "r1",
              factFingerprint: enHash,
              reviewedAt: today,
            },
          },
        };
        console.log("  Suggested descriptionBasis (paste into model.jsonc after reviewing copy):");
        console.log(
          JSON.stringify(snippet, null, 2)
            .split("\n")
            .map((l) => `    ${l}`)
            .join("\n"),
        );
      } else {
        console.log(`  descriptionBasis fingerprint: ${zhHash} (in sync)`);
      }
    }
  }

  for (const w of warnings) {
    console.log(`  WARN  ${w}`);
  }
  for (const e of errors) {
    console.error(`  ERROR ${e}`);
  }

  const failed = errors.length > 0 || (strict && warnings.length > 0);
  if (!failed) {
    console.log(`  PASS  0 errors, ${warnings.length} warnings.`);
    return 0;
  }
  console.error(`  FAIL  ${errors.length} errors, ${warnings.length} warnings.`);
  return 1;
}

process.exit(main());
