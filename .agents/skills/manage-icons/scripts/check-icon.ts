#!/usr/bin/env bun
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { CORE_ICON_VARIANTS } from "../../../../rules/data-lint.ts";
import { collectJsoncDiagnostics, type Icon, parseEntityJsonc } from "../../../../schemas/index.ts";
import {
  evaluateDeclaredVariantRights,
  evaluateSynthesisRights,
} from "../../../../tools/icons/rights.ts";
import {
  evaluateVisibility,
  hasIconAttributionComment,
  inspectAndSanitizeSvg,
} from "../../../../tools/icons/sanitize.ts";
import type { DiscoveredVariant, IconMetadata } from "../../../../tools/icons/types.ts";

function toIconMetadata(icon: Icon): IconMetadata {
  return {
    ...icon,
    recipe: icon.recipe
      ? {
          sourceVariant: icon.recipe.sourceVariant,
          inputDigest: icon.recipe.inputDigest,
          recipeVersion: icon.recipe.recipeVersion,
          canvas: icon.recipe.canvas,
          background: icon.recipe.background,
          scale: Number(icon.recipe.scale),
          offsetX: icon.recipe.offsetX !== undefined ? Number(icon.recipe.offsetX) : undefined,
          offsetY: icon.recipe.offsetY !== undefined ? Number(icon.recipe.offsetY) : undefined,
          cornerRadius:
            icon.recipe.cornerRadius !== undefined ? Number(icon.recipe.cornerRadius) : undefined,
          monoColor: icon.recipe.monoColor,
          paddingRatio:
            icon.recipe.paddingRatio !== undefined ? Number(icon.recipe.paddingRatio) : undefined,
        }
      : undefined,
  };
}

function checkCanonicalVariantCompleteness(
  iconsDir: string,
  targetIcon: Icon,
  errors: string[],
): void {
  const byVariant = new Map<string, Icon>();
  for (const variant of CORE_ICON_VARIANTS) {
    const candidatePath = path.join(iconsDir, `${variant}.jsonc`);
    if (!existsSync(candidatePath)) continue;
    try {
      const parsed = parseEntityJsonc("icon", readFileSync(candidatePath, "utf8"), {
        file: candidatePath,
        allowFiniteFloats: true,
      });
      byVariant.set(parsed.variant, parsed);
    } catch {
      // Malformed sibling manifests are checked individually.
    }
  }
  byVariant.set(targetIcon.variant, targetIcon);

  const allIcons = [...byVariant.values()];
  const allowedIcons = allIcons.filter(
    (item) => item.redistribution === "allowed" || item.redistribution === "attributed",
  );
  if (allowedIcons.length === 0) return;

  const hasCoveringAsset = (variant: string): boolean => {
    const item = byVariant.get(variant);
    if (!item) return false;
    if (item.file !== undefined || item.recipe !== undefined || item.fallback) {
      return true;
    }
    return existsSync(path.join(iconsDir, `${variant}.svg`));
  };

  const nonMonoAllowed = allowedIcons.filter((item) => item.variant !== "mono");
  const nonSquareAllowed = allowedIcons.filter((item) => item.variant !== "square-bg");
  const monoDisallowed =
    (nonMonoAllowed.length > 0 &&
      nonMonoAllowed.every(
        (item) =>
          item.modification === "layoutOnly" ||
          item.modification === "prohibited" ||
          item.modification === "pending",
      )) ||
    byVariant.get("mono")?.modification === "prohibited" ||
    byVariant.get("mono")?.modification === "pending";
  const squareDisallowed =
    (nonSquareAllowed.length > 0 &&
      nonSquareAllowed.every(
        (item) =>
          item.modification === "colorOnly" ||
          item.modification === "prohibited" ||
          item.modification === "pending",
      )) ||
    byVariant.get("square-bg")?.modification === "prohibited" ||
    byVariant.get("square-bg")?.modification === "pending";

  const missing: string[] = [];
  for (const variant of CORE_ICON_VARIANTS) {
    if (variant === "mono" && monoDisallowed) continue;
    if (variant === "square-bg" && squareDisallowed) continue;
    if (!hasCoveringAsset(variant)) missing.push(variant);
  }
  if (missing.length > 0) {
    errors.push(
      `[ICON_SVG_INCOMPLETE_VARIANTS] Redistributable SVG set ('redistribution: "allowed"') is missing core variant(s): ${missing.join(", ")}. Cover all 3 core variants ('color', 'mono', 'square-bg') via committed sanitized .svg files or deterministic recipe JSONC manifests.`,
    );
  }
}

function main(): number {
  const args = process.argv.slice(2);
  let jsoncPathArg: string | undefined;
  let explicitSvgPath: string | undefined;
  let checkVariants = false;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg === "--svg") {
      explicitSvgPath = args[++i];
      if (!explicitSvgPath) {
        console.error("Missing path after --svg.");
        return 1;
      }
    } else if (arg === "--check-variants") {
      checkVariants = true;
    } else if (arg === "--help" || arg === "-h") {
      console.log(
        "Usage: bun run .agents/skills/manage-icons/scripts/check-icon.ts <icon.jsonc> [--svg <file.svg>] [--check-variants]",
      );
      return 0;
    } else if (!arg.startsWith("-") && !jsoncPathArg) {
      jsoncPathArg = arg;
    } else {
      console.error(`Unknown argument: ${arg}`);
      return 1;
    }
  }

  if (!jsoncPathArg) {
    console.error("Missing <icon.jsonc> path.");
    return 1;
  }

  const absJsoncPath = path.resolve(jsoncPathArg);
  const displayPath = path.relative(process.cwd(), absJsoncPath) || jsoncPathArg;
  const repoRoot = path.resolve(import.meta.dir, "../../../..");

  let raw: string;
  try {
    raw = readFileSync(absJsoncPath, "utf8");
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

  const { diagnostics: jsoncDiags } = collectJsoncDiagnostics(raw, {
    file: displayPath,
    allowFiniteFloats: true,
  });
  for (const diag of jsoncDiags) {
    errors.push(`[${diag.code}] line ${diag.line}:${diag.column}: ${diag.message}`);
  }
  if (jsoncDiags.length > 0) {
    for (const e of errors) console.error(`  ERROR ${e}`);
    return 1;
  }

  let icon: Icon;
  try {
    icon = parseEntityJsonc("icon", raw, { file: displayPath, allowFiniteFloats: true });
  } catch (err) {
    errors.push(`[SCHEMA_ICON] ${err instanceof Error ? err.message : String(err)}`);
    for (const e of errors) console.error(`  ERROR ${e}`);
    return 1;
  }

  const dir = path.dirname(absJsoncPath);
  const declaredFilePath = icon.file ? path.resolve(dir, icon.file) : undefined;
  const defaultSiblingSvg = path.resolve(dir, `${icon.variant}.svg`);
  const resolvedSvgPath = explicitSvgPath
    ? path.resolve(explicitSvgPath)
    : declaredFilePath && existsSync(declaredFilePath)
      ? declaredFilePath
      : existsSync(defaultSiblingSvg)
        ? defaultSiblingSvg
        : undefined;

  const iconMeta = toIconMetadata(icon);
  const discovered: DiscoveredVariant = {
    entityId: displayPath,
    variant: icon.variant,
    jsoncPath: absJsoncPath,
    svgPath: resolvedSvgPath,
    declaredFilePath,
    rawJsonc: raw,
    metadata: iconMeta,
    parseViolations: [],
  };

  const rightsDecision = evaluateDeclaredVariantRights(discovered, repoRoot);
  for (const v of rightsDecision.violations) {
    errors.push(`[${v.code}] ${v.message}${v.fix ? ` Fix: ${v.fix}` : ""}`);
  }

  // Explicitly fail if a synthesis recipe is declared when modification/redistribution forbids it
  if (icon.recipe !== undefined) {
    if (rightsDecision.status === "restricted_modification") {
      errors.push(
        `[RIGHTS_RECIPE_FORBIDDEN] ${rightsDecision.reason ?? "Recipe derivation refused by rights policy."}`,
      );
    } else {
      const synthDecision = evaluateSynthesisRights(iconMeta, icon.variant, iconMeta);
      if (!synthDecision.allowed) {
        errors.push(
          `[RIGHTS_RECIPE_FORBIDDEN] ${synthDecision.reason ?? "Synthesis refused by rights policy."}`,
        );
      }
    }
  }

  const isCanonicalVendorIconsDir =
    /(?:^|\/)(?:org|providers)\/[^/]+\/[^/]+\/icons\/[^/]+\.jsonc$/.test(
      absJsoncPath.split(path.sep).join("/"),
    );
  if (checkVariants || isCanonicalVendorIconsDir) {
    checkCanonicalVariantCompleteness(dir, icon, errors);
  }

  console.log(`Icon Audit: ${displayPath}`);
  console.log(
    `  variant=${icon.variant} origin=${icon.origin} redistribution=${icon.redistribution} modification=${icon.modification} action=${rightsDecision.action}`,
  );

  // Run dry-run SVG sanitizer if an SVG is present (sibling or explicitly passed via --svg)
  if (resolvedSvgPath) {
    if (!existsSync(resolvedSvgPath)) {
      errors.push(`[MISSING_REFERENCED_SVG] SVG file '${resolvedSvgPath}' does not exist.`);
    } else {
      const svgText = readFileSync(resolvedSvgPath, "utf8");
      const relSvg = path.relative(process.cwd(), resolvedSvgPath) || resolvedSvgPath;
      if (icon.redistribution === "attributed" && !hasIconAttributionComment(svgText)) {
        errors.push(
          `[MISSING_ATTRIBUTION_COMMENT] Attributed SVG "${relSvg}" is missing a top-level XML attribution comment (<!-- Source: <url> | Attribution: ... copyright/trademark ... -->).`,
        );
      }
      const sanitized = inspectAndSanitizeSvg(svgText, {
        entityId: displayPath,
        variant: icon.variant,
        file: relSvg,
      });

      for (const v of sanitized.violations) {
        if (v.severity === "error") {
          errors.push(`[${v.code}] ${v.message}${v.fix ? ` Fix: ${v.fix}` : ""}`);
        } else {
          warnings.push(`[${v.code}] ${v.message}`);
        }
      }
      if (sanitized.analysis) {
        const vis = evaluateVisibility(sanitized.analysis, icon.themes, {
          entityId: displayPath,
          variant: icon.variant,
          file: relSvg,
        });
        for (const v of vis.violations) {
          if (v.severity === "error") {
            errors.push(`[${v.code}] ${v.message}${v.fix ? ` Fix: ${v.fix}` : ""}`);
          } else {
            warnings.push(`[${v.code}] ${v.message}`);
          }
        }
      }
      if (sanitized.sanitizedSvg && sanitized.digest && sanitized.viewBox) {
        const vb = `${sanitized.viewBox.minX} ${sanitized.viewBox.minY} ${sanitized.viewBox.width} ${sanitized.viewBox.height}`;
        console.log(`  SVG dry-run: OK viewBox="${vb}" digest="${sanitized.digest}"`);
      }
    }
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
