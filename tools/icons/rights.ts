import path from "node:path";
import type { DiscoveredVariant, IconMetadata, IconViolation, VariantStatus } from "./types.ts";

export interface VariantRightsDecision {
  action:
    | "allow_source"
    | "allow_recipe"
    | "allow_fallback"
    | "skip_link_only"
    | "skip_pending"
    | "skip_restricted";
  status: VariantStatus;
  reason?: string;
  violations: IconViolation[];
}

export interface SynthesisRightsDecision {
  allowed: boolean;
  mode?: "full" | "layout_wrap" | "color_adapt";
  status?: VariantStatus;
  reason?: string;
}

/**
 * Enforces §8.1 brand-rights guardrails for a single declared `<variant>.jsonc`.
 */
export function evaluateDeclaredVariantRights(
  discovered: DiscoveredVariant,
  rootDir: string,
): VariantRightsDecision {
  const meta = discovered.metadata;
  if (!meta) {
    return {
      action: "skip_restricted",
      status: "error",
      reason: "Invalid icon metadata",
      violations: [],
    };
  }

  const relJsonc = path.relative(rootDir, discovered.jsoncPath).split(path.sep).join("/");
  const relSvg = discovered.svgPath
    ? path.relative(rootDir, discovered.svgPath).split(path.sep).join("/")
    : undefined;
  const hasSvgOnDisk = Boolean(discovered.svgPath);
  const violations: IconViolation[] = [];

  // 1. redistribution: "linkOnly" | "pending" MUST NOT have a sibling SVG on disk or declare `file`
  if (meta.redistribution === "linkOnly" || meta.redistribution === "pending") {
    if (hasSvgOnDisk) {
      violations.push({
        code: "RIGHTS_REDISTRIBUTION_FORBIDDEN_FILE",
        severity: "error",
        entityId: discovered.entityId,
        variant: discovered.variant,
        file: relSvg ?? relJsonc,
        message: `Variant "${discovered.variant}" has redistribution="${meta.redistribution}", so committing "${relSvg}" is forbidden.`,
        fix: `Remove "${relSvg}" from the repository and omit "file" until redistribution rights are confirmed.`,
      });
    }
    if (meta.file !== undefined) {
      violations.push({
        code: "RIGHTS_REDISTRIBUTION_FORBIDDEN_FILE_FIELD",
        severity: "error",
        entityId: discovered.entityId,
        variant: discovered.variant,
        file: relJsonc,
        message: `Variant "${discovered.variant}" has redistribution="${meta.redistribution}" and must not declare "file": "${meta.file}".`,
        fix: `Remove the "file" field from "${relJsonc}".`,
      });
    }
    return {
      action: meta.redistribution === "linkOnly" ? "skip_link_only" : "skip_pending",
      status: meta.redistribution === "linkOnly" ? "link_only" : "pending",
      reason: `redistribution="${meta.redistribution}" skips SVG redistribution and derivation`,
      violations,
    };
  }

  // 2. If a sibling SVG exists on disk (manual original or manual override):
  //    NEVER overwrite a manually committed `.svg`!
  if (hasSvgOnDisk) {
    if (
      meta.file &&
      discovered.declaredFilePath &&
      discovered.svgPath !== discovered.declaredFilePath
    ) {
      violations.push({
        code: "MISSING_REFERENCED_SVG",
        severity: "error",
        entityId: discovered.entityId,
        variant: discovered.variant,
        file: relJsonc,
        message: `Metadata declares "file": "${meta.file}", which does not exist in icons/.`,
        fix: `Commit "${meta.file}" or fix the "file" reference.`,
      });
    }
    return {
      action: "allow_source",
      status: "ok",
      violations,
    };
  }

  // 3. No SVG on disk, but metadata declared `file`
  if (meta.file !== undefined) {
    violations.push({
      code: "MISSING_REFERENCED_SVG",
      severity: "error",
      entityId: discovered.entityId,
      variant: discovered.variant,
      file: relJsonc,
      message: `Metadata declares "file": "${meta.file}", but that SVG file does not exist on disk.`,
      fix: `Commit "${meta.file}" or remove the "file" field if using a recipe/fallback.`,
    });
    return {
      action: "skip_restricted",
      status: "error",
      reason: `Referenced SVG "${meta.file}" is missing`,
      violations,
    };
  }

  // 4. Recipe-based derivation requested
  if (meta.recipe !== undefined) {
    if (meta.modification === "prohibited" || meta.modification === "pending") {
      return {
        action: "skip_restricted",
        status: "restricted_modification",
        reason: `modification="${meta.modification}" refuses derived "${meta.variant}" synthesis`,
        violations,
      };
    }
    if (meta.redistribution === "originalOnly") {
      return {
        action: "skip_restricted",
        status: "restricted_modification",
        reason: `redistribution="originalOnly" prohibits redistributing derived "${meta.variant}" SVG`,
        violations,
      };
    }
    return {
      action: "allow_recipe",
      status: "ok",
      violations,
    };
  }

  // 5. Explicit fallback without file or recipe
  if (meta.fallback !== undefined) {
    return {
      action: "allow_fallback",
      status: "fallback",
      violations,
    };
  }

  // 6. Metadata exists without file, recipe, or fallback (e.g., documenting a restriction)
  if (meta.modification === "prohibited" || meta.modification === "pending") {
    return {
      action: "skip_restricted",
      status: "restricted_modification",
      reason: `modification="${meta.modification}" prohibits synthesis and no official SVG is provided`,
      violations,
    };
  }

  return {
    action: "skip_restricted",
    status: "missing",
    reason: `No SVG file, recipe, or fallback provided for variant "${meta.variant}"`,
    violations,
  };
}

/**
 * Checks whether synthesizing `targetVariant` from `sourceMeta` is allowed by §8.1.
 */
export function evaluateSynthesisRights(
  sourceMeta: IconMetadata,
  targetVariant: string,
  targetMeta?: IconMetadata,
): SynthesisRightsDecision {
  // Check source redistribution
  if (sourceMeta.redistribution === "linkOnly") {
    return {
      allowed: false,
      status: "link_only",
      reason: `Source variant "${sourceMeta.variant}" has redistribution="linkOnly"; derivation skipped`,
    };
  }
  if (sourceMeta.redistribution === "pending") {
    return {
      allowed: false,
      status: "pending",
      reason: `Source variant "${sourceMeta.variant}" has redistribution="pending"; derivation skipped`,
    };
  }

  // Check modification restrictions on source and target
  const sourceMod = sourceMeta.modification;
  const targetMod = targetMeta?.modification;

  if (sourceMod === "prohibited" || sourceMod === "pending") {
    return {
      allowed: false,
      status: "restricted_modification",
      reason: `Source variant "${sourceMeta.variant}" has modification="${sourceMod}"; refused derived "${targetVariant}" synthesis`,
    };
  }
  if (targetMod === "prohibited" || targetMod === "pending") {
    return {
      allowed: false,
      status: "restricted_modification",
      reason: `Target variant "${targetVariant}" has modification="${targetMod}"; refused synthesis`,
    };
  }

  // redistribution: "originalOnly" forbids redistributing synthesized derivatives
  if (sourceMeta.redistribution === "originalOnly") {
    return {
      allowed: false,
      status: "restricted_modification",
      reason: `Source variant "${sourceMeta.variant}" has redistribution="originalOnly"; refused derived "${targetVariant}" synthesis`,
    };
  }

  const targetRecipe = targetMeta?.recipe;
  const wantsMonoOrRecolor = targetVariant === "mono" || Boolean(targetRecipe?.monoColor);
  const wantsLayoutWrap = targetVariant === "square-bg" || Boolean(targetRecipe?.background);

  if (sourceMod === "layoutOnly") {
    if (wantsMonoOrRecolor) {
      return {
        allowed: false,
        status: "restricted_modification",
        reason: `Source variant "${sourceMeta.variant}" has modification="layoutOnly"; recoloring / mono flattening is forbidden`,
      };
    }
    return {
      allowed: true,
      mode: "layout_wrap",
    };
  }

  if (sourceMod === "colorOnly") {
    if (wantsLayoutWrap || (!wantsMonoOrRecolor && targetVariant !== "mono")) {
      return {
        allowed: false,
        status: "restricted_modification",
        reason: `Source variant "${sourceMeta.variant}" has modification="colorOnly"; layout framing or structural redraw for "${targetVariant}" is forbidden`,
      };
    }
    return {
      allowed: true,
      mode: "color_adapt",
    };
  }

  // sourceMod === "allowed"
  return {
    allowed: true,
    mode: "full",
  };
}
