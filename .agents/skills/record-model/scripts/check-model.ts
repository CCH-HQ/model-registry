#!/usr/bin/env bun
import { readFileSync } from "node:fs";
import path from "node:path";
import { validateEntityDescription } from "../../../../rules/descriptions.ts";
import {
  collectJsoncDiagnostics,
  type Model,
  parseEntityJsonc,
} from "../../../../schemas/index.ts";

function parseRefNamespace(ref: string): string | undefined {
  const match = /^[a-z]+:([a-z0-9-]+)\//.exec(ref);
  return match?.[1];
}

function extractPredecessors(
  inherits: Model["inherits"],
): Array<{ from: string; revision: string; fields?: string[] }> {
  if (!inherits) return [];
  if (Array.isArray(inherits)) return inherits;
  if ("predecessors" in inherits) return inherits.predecessors;
  return [inherits];
}

function main(): number {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes("--help") || args.includes("-h")) {
    console.log("Usage: bun run .agents/skills/record-model/scripts/check-model.ts <model.jsonc>");
    return args.length === 0 ? 1 : 0;
  }

  const filePath = args.find((a) => !a.startsWith("-"));
  if (!filePath) {
    console.error("Missing <model.jsonc> path.");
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
  const checklist: string[] = [];

  if (/file:\/\/\//i.test(raw)) {
    errors.push(
      "[LINT_NO_HARDCODED_LOCAL_LINKS] Hardcoded file:/// URI found; use repo-relative or https:// URLs.",
    );
  }

  const { diagnostics: jsoncDiags } = collectJsoncDiagnostics(raw, { file: displayPath });
  for (const diag of jsoncDiags) {
    errors.push(`[${diag.code}] line ${diag.line}:${diag.column}: ${diag.message}`);
  }

  let model: Model | undefined;
  if (jsoncDiags.length === 0) {
    try {
      model = parseEntityJsonc("model", raw, { file: displayPath });
      checklist.push("Schema & strict JSONC: PASS");
    } catch (err) {
      errors.push(`[SCHEMA_MODEL] ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  if (model) {
    // 1. Release date evidence check
    const rel = model.release;
    if (rel.date && /T00:00:00(?:\.000)?Z$/.test(rel.date) && !rel.timezoneNote) {
      errors.push(
        `[RELEASE_FABRICATED_MIDNIGHT] release.date '${rel.date}' uses synthetic UTC midnight without timezoneNote. Record date-only 'YYYY-MM-DD' when no exact clock time was published.`,
      );
    } else if (rel.dateStatus === "pending") {
      if (!rel.earlierSignals?.length && !model.notes) {
        warnings.push(
          "[RELEASE_PENDING_DETAIL] release.dateStatus is 'pending'; consider documenting earlierSignals or notes explaining why the date is pending.",
        );
      }
      checklist.push("Release date: pending (no fabricated date)");
    } else {
      checklist.push(`Release date: ${rel.date} (sourceKind=${rel.sourceKind ?? "unspecified"})`);
    }

    // 2. Inheritance checks
    const predecessors = extractPredecessors(model.inherits);
    if (predecessors.length > 0) {
      for (const pred of predecessors) {
        if (!pred.revision.trim()) {
          errors.push(
            `[INH_MISSING_REVISION] inherits entry '${pred.from}' must pin an exact predecessor revision.`,
          );
        }
      }
      const emptyArrays: string[] = [];
      if (model.tasks && model.tasks.length === 0) emptyArrays.push("/tasks");
      if (model.positioning && model.positioning.length === 0) emptyArrays.push("/positioning");
      if (model.tags && model.tags.length === 0) emptyArrays.push("/tags");
      if (Array.isArray(model.modalities?.input) && model.modalities.input.length === 0) {
        emptyArrays.push("/modalities/input");
      }
      if (Array.isArray(model.modalities?.output) && model.modalities.output.length === 0) {
        emptyArrays.push("/modalities/output");
      }
      for (const ptr of emptyArrays) {
        errors.push(
          `[INH_EMPTY_ARRAY_OVERRIDE] Inheriting model sets ${ptr} to []; use setPatches.remove or omit instead of silently wiping inherited values.`,
        );
      }
      checklist.push(
        `Inheritance: ${predecessors.map((p) => `${p.from}@${p.revision}`).join(", ")}`,
      );
    } else {
      checklist.push("Inheritance: standalone (no inherits)");
    }

    // 3. Community derivative checks (derivedFrom)
    if (model.derivedFrom && model.derivedFrom.length > 0) {
      const pubNs = model.publisher ? parseRefNamespace(model.publisher) : undefined;
      for (let i = 0; i < model.derivedFrom.length; i++) {
        const drv = model.derivedFrom[i]!;
        const baseNs = parseRefNamespace(drv.baseModel);
        if (!drv.author) {
          errors.push(
            `[AUTH_DERIVATIVE_MISSING_AUTHOR] derivedFrom[${i}] must declare 'author' (org:<ns>/<id>).`,
          );
        } else {
          const authorNs = parseRefNamespace(drv.author);
          if (baseNs && authorNs && authorNs !== baseNs && pubNs === baseNs) {
            errors.push(
              `[AUTH_DERIVATIVE_LAB_IMPERSONATION] Community derivative authored by '${drv.author}' cannot set publisher='${model.publisher}' matching upstream lab namespace '${baseNs}'.`,
            );
          }
        }
        if (!drv.modelCard.startsWith("https://")) {
          errors.push(
            `[AUTH_DERIVATIVE_INVALID_MODEL_CARD] derivedFrom[${i}].modelCard must be an https:// URL.`,
          );
        }
      }
      checklist.push(`Community derivative: ${model.derivedFrom.length} base lineage link(s)`);
    }

    // 4. Unverified bare `false` feature check
    if (model.features) {
      const evidenceKeys = new Set(Object.keys(model.evidence ?? {}));
      for (const [featKey, featVal] of Object.entries(model.features)) {
        if (featVal === false && !evidenceKeys.has(`/features/${featKey}`)) {
          errors.push(
            `[FEATURE_UNVERIFIED_FALSE] features.${featKey} is bare 'false' without evidence['/features/${featKey}']. Omit unknown features, or use { "state": "unsupported", "source": "source:..." } when officially disproven.`,
          );
        }
      }
    }

    // 5. Unpriced / preview / research model check
    if (model.stage === "preview" || model.stage === "experimental" || model.stage === "research") {
      checklist.push(
        `Preview/unpriced stage (${model.stage}): verify unconfirmed limits are omitted and NO fake "0" tariff is created.`,
      );
      if (model.safetyEvaluations?.length) {
        checklist.push(`Safety evaluations recorded: ${model.safetyEvaluations.length} entry(ies)`);
      }
    }

    // 6. Bilingual description & descriptionBasis check
    const descDiags = validateEntityDescription({
      entityId: model.name,
      file: displayPath,
      raw,
      entityData: model,
      description: model.description,
      descriptionBasis: model.descriptionBasis,
      isFormalModel: true,
    });
    let descErrors = 0;
    for (const d of descDiags) {
      if (d.severity === "error") {
        descErrors += 1;
        errors.push(`[${d.ruleId}] ${d.pointer ?? ""}: ${d.message}`);
      } else {
        warnings.push(`[${d.ruleId}] ${d.pointer ?? ""}: ${d.message}`);
      }
    }
    if (!model.descriptionBasis) {
      warnings.push(
        "[DESC_BASIS_MISSING] Model omits descriptionBasis; run write-descriptions/scripts/check-description.ts --compute-basis to pin SHA-256 fact fingerprints.",
      );
    }
    checklist.push(`Bilingual description & basis: ${descErrors === 0 ? "PASS" : "FAIL"}`);
  }

  console.log(`Model Self-Audit: ${displayPath}`);
  for (const item of checklist) {
    console.log(`  [x] ${item}`);
  }
  for (const w of warnings) {
    console.log(`  WARN  ${w}`);
  }
  for (const e of errors) {
    console.error(`  ERROR ${e}`);
  }
  if (errors.length === 0) {
    console.log(`  PASS  0 errors, ${warnings.length} warnings.`);
    return 0;
  }
  console.error(`  FAIL  ${errors.length} errors, ${warnings.length} warnings.`);
  return 1;
}

process.exit(main());
