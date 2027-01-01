import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { XMLBuilder, XMLParser } from "fast-xml-parser";
import { optimize } from "svgo";
import { discoverEntities } from "./discover.ts";
import { evaluateDeclaredVariantRights, evaluateSynthesisRights } from "./rights.ts";
import {
  buildIconAttributionComment,
  computeAssetIdPrefix,
  computeSvgDigest,
  evaluateVisibility,
  getElementAttrs,
  getElementChildren,
  getElementTagName,
  hasIconAttributionComment,
  injectIconAttributionComment,
  inspectAndSanitizeSvg,
  normalizeLineEndings,
  type OrderedXmlNode,
  parseCssColor,
  verifyAssetIdPrefixes,
} from "./sanitize.ts";
import {
  type BuildIconsOptions,
  type BuildIconsResult,
  type CheckIconsOptions,
  type CheckIconsResult,
  type DiscoveredEntity,
  type IconManifest,
  type IconMetadata,
  type IconRecipe,
  type IconTheme,
  type IconViolation,
  type ManifestEntityEntry,
  type ManifestVariantEntry,
  STANDARD_VARIANTS,
  type SvgVisualAnalysis,
  type ViewBox,
  type VisibilityReport,
} from "./types.ts";

export const GENERATOR_VERSION = "1.0.0";

const rawXmlParser = new XMLParser({
  preserveOrder: true,
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  allowBooleanAttributes: false,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: false,
  commentPropName: "#comment",
  cdataPropName: "#cdata",
  processEntities: false,
});

const rawXmlBuilder = new XMLBuilder({
  preserveOrder: true,
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  suppressEmptyNode: true,
  processEntities: false,
  commentPropName: "#comment",
  cdataPropName: "#cdata",
});

function formatNum(n: number): string {
  const rounded = Math.round(n * 10000) / 10000;
  if (Object.is(rounded, -0) || rounded === 0) return "0";
  return String(rounded);
}

/**
 * Deterministic SVGO normalization preserving `viewBox`, asset-prefixed IDs,
 * accessibility metadata, and consistent attribute/float formatting.
 */
export function normalizeSvgWithSvgo(svgText: string): string {
  const result = optimize(svgText, {
    multipass: true,
    floatPrecision: 3,
    plugins: [
      {
        name: "preset-default",
        params: {
          overrides: {
            removeViewBox: false,
            cleanupIds: false,
            removeTitle: false,
            removeDesc: false,
            convertShapeToPath: false,
            mergePaths: false,
            removeUnknownsAndDefaults: {
              keepAriaAttrs: true,
              keepRoleAttr: true,
            },
          },
        },
      },
      {
        name: "sortAttrs",
        params: {
          xmlnsOrder: "front",
        },
      },
    ],
    js2svg: {
      eol: "lf",
      finalNewline: true,
    },
  });
  return normalizeLineEndings(result.data);
}

export interface RecipeGeometry {
  scale: number;
  tx: number;
  ty: number;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Computes aspect-preserving transform and checks edge clipping, clear-space padding,
 * and rounded-corner containment. Never forces a single universal scale across brands.
 */
export function evaluateRecipeGeometry(
  viewBox: ViewBox,
  recipe: IconRecipe,
  context: { entityId: string; variant: string; file?: string },
): { geometry: RecipeGeometry; violations: IconViolation[] } {
  const violations: IconViolation[] = [];
  const canvas = recipe.canvas;
  const offsetX = recipe.offsetX ?? 0;
  const offsetY = recipe.offsetY ?? 0;
  const paddingRatio = recipe.paddingRatio ?? 0;
  const cornerRadius = recipe.cornerRadius ?? 0;

  if (cornerRadius < 0 || cornerRadius > canvas / 2) {
    violations.push({
      code: "INVALID_CORNER_RADIUS",
      severity: "error",
      entityId: context.entityId,
      variant: context.variant,
      file: context.file,
      message: `Recipe cornerRadius (${cornerRadius}) must be between 0 and canvas/2 (${canvas / 2}).`,
    });
  }

  const maxDim = Math.max(viewBox.width, viewBox.height);
  const s = (canvas / maxDim) * recipe.scale;
  const renderedW = viewBox.width * s;
  const renderedH = viewBox.height * s;
  const left = (canvas - renderedW) / 2 + offsetX;
  const top = (canvas - renderedH) / 2 + offsetY;
  const right = left + renderedW;
  const bottom = top + renderedH;
  const tx = left - viewBox.minX * s;
  const ty = top - viewBox.minY * s;

  const eps = 1e-4;
  if (left < -eps || top < -eps || right > canvas + eps || bottom > canvas + eps) {
    violations.push({
      code: "ICON_CLIPPED",
      severity: "error",
      entityId: context.entityId,
      variant: context.variant,
      file: context.file,
      message: `Icon bounding box [${formatNum(left)}, ${formatNum(top)}, ${formatNum(right)}, ${formatNum(bottom)}] exceeds ${canvas}x${canvas} canvas (scale=${recipe.scale}, offsetX=${offsetX}, offsetY=${offsetY}).`,
      fix: "Reduce recipe scale or adjust offsetX/offsetY so the mark stays inside the canvas.",
    });
  } else if (paddingRatio > 0) {
    const minPad = canvas * paddingRatio;
    if (
      left < minPad - eps ||
      top < minPad - eps ||
      right > canvas - minPad + eps ||
      bottom > canvas - minPad + eps
    ) {
      violations.push({
        code: "CLEAR_SPACE_VIOLATION",
        severity: "error",
        entityId: context.entityId,
        variant: context.variant,
        file: context.file,
        message: `Icon violates declared paddingRatio=${paddingRatio} (min margin ${formatNum(minPad)}px on ${canvas}px canvas; got box [${formatNum(left)}, ${formatNum(top)}, ${formatNum(right)}, ${formatNum(bottom)}]).`,
        fix: "Reduce recipe scale, adjust offsetX/offsetY, or update paddingRatio to match brand clear-space guidelines.",
      });
    }
  }

  // Check rounded-corner clipping when cornerRadius > 0
  if (violations.length === 0 && cornerRadius > 0) {
    const corners: Array<[number, number, number, number]> = [
      [left, top, cornerRadius, cornerRadius],
      [right, top, canvas - cornerRadius, cornerRadius],
      [left, bottom, cornerRadius, canvas - cornerRadius],
      [right, bottom, canvas - cornerRadius, canvas - cornerRadius],
    ];
    for (const [px, py, cx, cy] of corners) {
      const inCornerZone =
        (px < cornerRadius || px > canvas - cornerRadius) &&
        (py < cornerRadius || py > canvas - cornerRadius);
      if (inCornerZone) {
        const dist = Math.hypot(px - cx, py - cy);
        if (dist > cornerRadius + eps) {
          violations.push({
            code: "ICON_CORNER_CLIPPED",
            severity: "error",
            entityId: context.entityId,
            variant: context.variant,
            file: context.file,
            message: `Icon extends outside rounded corner (cornerRadius=${cornerRadius}) on ${canvas}x${canvas} canvas.`,
            fix: "Reduce recipe scale or cornerRadius to avoid clipping at the rounded corners.",
          });
          break;
        }
      }
    }
  }

  return {
    geometry: { scale: s, tx, ty, left, top, right, bottom },
    violations,
  };
}

function stripNsLower(name: string): string {
  const idx = name.indexOf(":");
  return (idx >= 0 ? name.slice(idx + 1) : name).toLowerCase();
}

function extractInnerSvgParts(svgText: string): {
  rootAttrs: Record<string, string>;
  defsNodes: OrderedXmlNode[];
  bodyNodes: OrderedXmlNode[];
} {
  const ast = rawXmlParser.parse(svgText) as OrderedXmlNode[];
  const rootSvg = ast.find((n) => {
    const t = getElementTagName(n);
    return t !== null && stripNsLower(t) === "svg";
  });
  if (!rootSvg) {
    throw new Error("Expected root <svg> element.");
  }
  const rootTag = getElementTagName(rootSvg)!;
  const rootAttrs = getElementAttrs(rootSvg);
  const children = getElementChildren(rootSvg, rootTag);

  const defsNodes: OrderedXmlNode[] = [];
  const bodyNodes: OrderedXmlNode[] = [];
  for (const child of children) {
    const t = getElementTagName(child);
    if (!t) continue;
    const local = stripNsLower(t);
    if (local === "defs" || local === "style") {
      defsNodes.push(child);
    } else if (local !== "title" && local !== "desc" && local !== "metadata") {
      bodyNodes.push(child);
    }
  }
  return { rootAttrs, defsNodes, bodyNodes };
}

function recolorNodesToMono(nodes: OrderedXmlNode[], monoColor: string): void {
  for (const node of nodes) {
    const tag = getElementTagName(node);
    if (!tag || tag.startsWith("?")) continue;
    const attrs = getElementAttrs(node);

    for (const key of ["@_fill", "@_stroke", "@_stop-color"]) {
      const val = attrs[key];
      if (typeof val === "string") {
        const lower = val.trim().toLowerCase();
        if (lower !== "none" && lower !== "transparent" && lower !== "inherit") {
          attrs[key] = monoColor;
        }
      }
    }

    if (typeof attrs["@_style"] === "string") {
      attrs["@_style"] = attrs["@_style"].replace(
        /(fill|stroke|stop-color)\s*:\s*([^;]+)/gi,
        (match, prop: string, val: string) => {
          const lower = val.trim().toLowerCase();
          if (lower === "none" || lower === "transparent" || lower === "inherit") {
            return match;
          }
          return `${prop}:${monoColor}`;
        },
      );
    }

    recolorNodesToMono(getElementChildren(node, tag), monoColor);
  }
}

function collectInheritedGroupAttrs(
  rootAttrs: Record<string, string>,
  overrideFill?: string,
): Record<string, string> {
  const out: Record<string, string> = {};
  const inheritKeys = [
    "@_fill",
    "@_stroke",
    "@_stroke-width",
    "@_stroke-linecap",
    "@_stroke-linejoin",
    "@_fill-rule",
    "@_clip-rule",
  ];
  for (const k of inheritKeys) {
    if (rootAttrs[k] !== undefined) {
      out[k] = rootAttrs[k]!;
    }
  }
  if (overrideFill) {
    if (
      out["@_fill"] === undefined ||
      (out["@_fill"].toLowerCase() !== "none" && out["@_fill"].toLowerCase() !== "transparent")
    ) {
      out["@_fill"] = overrideFill;
    }
    if (
      out["@_stroke"] !== undefined &&
      out["@_stroke"].toLowerCase() !== "none" &&
      out["@_stroke"].toLowerCase() !== "transparent"
    ) {
      out["@_stroke"] = overrideFill;
    }
  }
  return out;
}

function buildComposedSvg(options: {
  canvas: number;
  background?: string;
  backgroundShape?: "rect" | "circle";
  cornerRadius?: number;
  geometry: RecipeGeometry;
  sourceSvg: string;
  monoColor?: string;
  entityId: string;
  variant: string;
  file?: string;
}): {
  svg?: string;
  digest?: string;
  analysis?: SvgVisualAnalysis;
  viewBox?: ViewBox;
  violations: IconViolation[];
} {
  const { rootAttrs, defsNodes, bodyNodes } = extractInnerSvgParts(options.sourceSvg);

  if (options.monoColor) {
    recolorNodesToMono(defsNodes, options.monoColor);
    recolorNodesToMono(bodyNodes, options.monoColor);
  }

  const groupAttrs: Record<string, string> = {
    ...collectInheritedGroupAttrs(rootAttrs, options.monoColor),
    "@_transform": `translate(${formatNum(options.geometry.tx)} ${formatNum(options.geometry.ty)}) scale(${formatNum(options.geometry.scale)})`,
  };

  const svgChildren: OrderedXmlNode[] = [];

  for (const d of defsNodes) {
    svgChildren.push(d);
  }

  if (
    options.background &&
    options.background.toLowerCase() !== "transparent" &&
    options.background.toLowerCase() !== "none"
  ) {
    if (options.backgroundShape === "circle") {
      const r = options.canvas / 2;
      svgChildren.push({
        circle: [],
        ":@": {
          "@_cx": formatNum(r),
          "@_cy": formatNum(r),
          "@_r": formatNum(r),
          "@_fill": options.background,
        },
      });
    } else {
      const rectAttrs: Record<string, string> = {
        "@_width": formatNum(options.canvas),
        "@_height": formatNum(options.canvas),
        "@_fill": options.background,
      };
      if (options.cornerRadius && options.cornerRadius > 0) {
        rectAttrs["@_rx"] = formatNum(options.cornerRadius);
      }
      svgChildren.push({
        rect: [],
        ":@": rectAttrs,
      });
    }
  }

  svgChildren.push({
    g: bodyNodes,
    ":@": groupAttrs,
  });

  const rootSvgAttrs: Record<string, string> = {
    "@_xmlns": "http://www.w3.org/2000/svg",
    "@_viewBox": `0 0 ${formatNum(options.canvas)} ${formatNum(options.canvas)}`,
    "@_width": formatNum(options.canvas),
    "@_height": formatNum(options.canvas),
  };

  // Preserve xlink namespace if used in source
  if (rootAttrs["@_xmlns:xlink"] || options.sourceSvg.includes("xlink:href")) {
    rootSvgAttrs["@_xmlns:xlink"] = "http://www.w3.org/1999/xlink";
  }

  const assembled = rawXmlBuilder.build([
    {
      svg: svgChildren,
      ":@": rootSvgAttrs,
    },
  ]);

  const optimized = normalizeSvgWithSvgo(assembled);
  const sanitized = inspectAndSanitizeSvg(optimized, {
    entityId: options.entityId,
    variant: options.variant,
    file: options.file,
    rewriteIds: true,
  });

  if (sanitized.violations.length > 0 || !sanitized.sanitizedSvg) {
    return { violations: sanitized.violations };
  }

  const finalSvg = normalizeSvgWithSvgo(sanitized.sanitizedSvg);
  const finalCheck = inspectAndSanitizeSvg(finalSvg, {
    entityId: options.entityId,
    variant: options.variant,
    file: options.file,
    rewriteIds: false,
  });

  return {
    svg: finalSvg,
    digest: computeSvgDigest(finalSvg),
    analysis: finalCheck.analysis ?? sanitized.analysis,
    viewBox: finalCheck.viewBox ?? sanitized.viewBox,
    violations: finalCheck.violations,
  };
}

export function synthesizeMonoSvg(
  sourceSvg: string,
  sourceViewBox: ViewBox,
  sourceAnalysis: SvgVisualAnalysis,
  options: {
    entityId: string;
    variant?: string;
    recipe?: IconRecipe;
    file?: string;
  },
): {
  svg?: string;
  digest?: string;
  viewBox?: ViewBox;
  analysis?: SvgVisualAnalysis;
  refusedComplexColor?: boolean;
  reason?: string;
  violations: IconViolation[];
} {
  const variant = options.variant ?? "mono";
  if (!sourceAnalysis.isSingleTone || sourceAnalysis.isComplexColor) {
    return {
      refusedComplexColor: true,
      reason: `Refused unconditional mono flattening: source has ${sourceAnalysis.hasGradients ? "gradients" : sourceAnalysis.hasPatterns ? "patterns" : `${sourceAnalysis.distinctColors.length} distinct colors`}. Provide an explicit authorized mono.svg instead.`,
      violations: [],
    };
  }

  const recipe: IconRecipe = options.recipe ?? {
    sourceVariant: "color",
    recipeVersion: GENERATOR_VERSION,
    canvas: 24,
    scale: 0.88,
    offsetX: 0,
    offsetY: 0,
    monoColor: "currentColor",
    paddingRatio: 0,
  };

  const monoColor = recipe.monoColor ?? "currentColor";
  if (monoColor.toLowerCase() !== "currentcolor" && !parseCssColor(monoColor)) {
    return {
      violations: [
        {
          code: "INVALID_MONO_COLOR",
          severity: "error",
          entityId: options.entityId,
          variant,
          file: options.file,
          message: `Invalid monoColor "${monoColor}".`,
        },
      ],
    };
  }

  const geom = evaluateRecipeGeometry(sourceViewBox, recipe, {
    entityId: options.entityId,
    variant,
    file: options.file,
  });
  if (geom.violations.length > 0) {
    return { violations: geom.violations };
  }

  return buildComposedSvg({
    canvas: recipe.canvas,
    geometry: geom.geometry,
    sourceSvg,
    monoColor,
    entityId: options.entityId,
    variant,
    file: options.file,
  });
}

export function synthesizeSquareBgSvg(
  sourceSvg: string,
  sourceViewBox: ViewBox,
  options: {
    entityId: string;
    variant?: string;
    recipe: IconRecipe;
    file?: string;
  },
): {
  svg?: string;
  digest?: string;
  viewBox?: ViewBox;
  analysis?: SvgVisualAnalysis;
  violations: IconViolation[];
} {
  const variant = options.variant ?? "square-bg";
  const bg = options.recipe.background;
  if (!bg || !parseCssColor(bg)) {
    return {
      violations: [
        {
          code: "INVALID_RECIPE_BACKGROUND",
          severity: "error",
          entityId: options.entityId,
          variant,
          file: options.file,
          message: `square-bg recipe must define a valid CSS color in "background" (got ${JSON.stringify(bg)}).`,
        },
      ],
    };
  }

  const geom = evaluateRecipeGeometry(sourceViewBox, options.recipe, {
    entityId: options.entityId,
    variant,
    file: options.file,
  });
  if (geom.violations.length > 0) {
    return { violations: geom.violations };
  }

  return buildComposedSvg({
    canvas: options.recipe.canvas,
    background: bg,
    backgroundShape: "rect",
    cornerRadius: options.recipe.cornerRadius ?? 0,
    geometry: geom.geometry,
    sourceSvg,
    monoColor: options.recipe.monoColor,
    entityId: options.entityId,
    variant,
    file: options.file,
  });
}

export function synthesizeCircleBgSvg(
  sourceSvg: string,
  sourceViewBox: ViewBox,
  options: {
    entityId: string;
    variant?: string;
    recipe: IconRecipe;
    file?: string;
  },
): {
  svg?: string;
  digest?: string;
  analysis?: SvgVisualAnalysis;
  viewBox?: ViewBox;
  violations: IconViolation[];
} {
  const variant = options.variant ?? "circle-bg";
  const bg = options.recipe.background;
  if (!bg || !parseCssColor(bg)) {
    return {
      violations: [
        {
          code: "INVALID_RECIPE_BACKGROUND",
          severity: "error",
          entityId: options.entityId,
          variant,
          file: options.file,
          message: `circle-bg recipe must define a valid CSS color in "background" (got ${JSON.stringify(bg)}).`,
        },
      ],
    };
  }

  const circleRecipe: IconRecipe = {
    ...options.recipe,
    cornerRadius: 0,
  };
  const geom = evaluateRecipeGeometry(sourceViewBox, circleRecipe, {
    entityId: options.entityId,
    variant,
    file: options.file,
  });
  if (geom.violations.length > 0) {
    return { violations: geom.violations };
  }

  return buildComposedSvg({
    canvas: circleRecipe.canvas,
    background: bg,
    backgroundShape: "circle",
    cornerRadius: 0,
    geometry: geom.geometry,
    sourceSvg,
    monoColor: circleRecipe.monoColor,
    entityId: options.entityId,
    variant,
    file: options.file,
  });
}

interface BuiltLocalVariant {
  variant: string;
  entityId: string;
  status: ManifestVariantEntry["status"];
  outputFile?: string;
  svgContent?: string;
  rawSourceDigest?: string;
  digest?: string;
  viewBox?: ViewBox;
  idPrefix?: string;
  analysis?: SvgVisualAnalysis;
  manualOverride?: boolean;
  themes?: IconTheme[];
  visibility?: VisibilityReport;
  reason?: string;
  explicitFallback?: string;
  resolution: "direct" | "derived" | "restricted" | "missing" | "pending_fallback";
  metadata?: IconMetadata;
}

function parseFallbackRef(
  ref: string,
  defaultVariant: string,
): { targetEntity: string; targetVariant: string } {
  const hashIdx = ref.indexOf("#icons/");
  if (hashIdx >= 0) {
    return {
      targetEntity: ref.slice(0, hashIdx),
      targetVariant: ref.slice(hashIdx + "#icons/".length),
    };
  }
  return {
    targetEntity: ref,
    targetVariant: defaultVariant,
  };
}

function sortViolations(violations: IconViolation[]): IconViolation[] {
  return [...violations].sort((a, b) => {
    const ka = `${a.entityId ?? ""}\0${a.variant ?? ""}\0${a.code}\0${a.file ?? ""}\0${a.line ?? 0}\0${a.message}`;
    const kb = `${b.entityId ?? ""}\0${b.variant ?? ""}\0${b.code}\0${b.file ?? ""}\0${b.line ?? 0}\0${b.message}`;
    return ka.localeCompare(kb);
  });
}

export async function buildIcons(options: BuildIconsOptions): Promise<BuildIconsResult> {
  const resolvedRoot = path.resolve(options.rootDir);
  const resolvedOut = path.resolve(options.outDir);
  const violations: IconViolation[] = [];

  const discovered = await discoverEntities(resolvedRoot);
  violations.push(...discovered.violations);

  const entityMap = new Map<string, DiscoveredEntity>();
  for (const entity of discovered.entities) {
    entityMap.set(entity.entityId, entity);
  }

  // Phase 1: Process direct sources and local recipes for each entity
  const localBuilt = new Map<string, Map<string, BuiltLocalVariant>>();

  for (const entity of discovered.entities) {
    const builtForEntity = new Map<string, BuiltLocalVariant>();
    localBuilt.set(entity.entityId, builtForEntity);

    // 1a. First pass: process all committed source SVGs (direct / manual overrides)
    const sortedVariants = [...entity.variants.keys()].sort();
    for (const variantName of sortedVariants) {
      const dv = entity.variants.get(variantName)!;
      if (dv.parseViolations.length > 0 || !dv.metadata) {
        builtForEntity.set(variantName, {
          variant: variantName,
          entityId: entity.entityId,
          status: "error",
          reason: "Invalid variant metadata",
          resolution: "missing",
        });
        continue;
      }

      const rights = evaluateDeclaredVariantRights(dv, resolvedRoot);
      violations.push(...rights.violations);

      if (rights.action === "skip_link_only" || rights.action === "skip_pending") {
        builtForEntity.set(variantName, {
          variant: variantName,
          entityId: entity.entityId,
          status: rights.status,
          themes: dv.metadata.themes,
          reason: rights.reason,
          resolution: "restricted",
          metadata: dv.metadata,
        });
        continue;
      }

      if (rights.action === "allow_source" && dv.svgPath) {
        const relSvgPath = path.relative(resolvedRoot, dv.svgPath).split(path.sep).join("/");
        const rawSvg = await readFile(dv.svgPath, "utf8");
        const rawSourceDigest = computeSvgDigest(rawSvg);

        if (
          dv.metadata.redistribution === "attributed" &&
          !hasIconAttributionComment(rawSvg, dv.metadata.source)
        ) {
          violations.push({
            code: "MISSING_ATTRIBUTION_COMMENT",
            severity: "error",
            entityId: entity.entityId,
            variant: variantName,
            file: relSvgPath,
            message: `Variant "${variantName}" has redistribution="attributed" but "${relSvgPath}" lacks a top-level XML attribution comment containing source URL "${dv.metadata.source}" and copyright/trademark ownership notice.`,
            fix: `Prepend ${buildIconAttributionComment({ source: dv.metadata.source })} to "${relSvgPath}".`,
          });
        }

        if (dv.metadata.digest && dv.metadata.digest !== rawSourceDigest) {
          violations.push({
            code: "DIGEST_MISMATCH",
            severity: "error",
            entityId: entity.entityId,
            variant: variantName,
            file: relSvgPath,
            message: `Committed SVG digest ${rawSourceDigest} does not match declared metadata digest ${dv.metadata.digest}.`,
            fix: `Update "digest" in "${variantName}.jsonc" to "${rawSourceDigest}".`,
          });
        }

        const inspected = inspectAndSanitizeSvg(rawSvg, {
          entityId: entity.entityId,
          variant: variantName,
          file: relSvgPath,
          rewriteIds: true,
        });
        if (
          inspected.violations.length > 0 ||
          !inspected.sanitizedSvg ||
          !inspected.viewBox ||
          !inspected.analysis
        ) {
          violations.push(...inspected.violations);
          builtForEntity.set(variantName, {
            variant: variantName,
            entityId: entity.entityId,
            status: "error",
            reason: "SVG failed security or viewBox validation",
            resolution: "missing",
            metadata: dv.metadata,
          });
          continue;
        }

        const baseNormalizedSvg = normalizeSvgWithSvgo(inspected.sanitizedSvg);
        const normalizedSvg =
          dv.metadata.redistribution === "attributed"
            ? injectIconAttributionComment(
                baseNormalizedSvg,
                buildIconAttributionComment({
                  source: dv.metadata.source,
                  owner: entity.entityId.split("/").pop(),
                }),
              )
            : baseNormalizedSvg;
        const finalInspect = inspectAndSanitizeSvg(normalizedSvg, {
          entityId: entity.entityId,
          variant: variantName,
          file: relSvgPath,
          rewriteIds: false,
        });
        violations.push(...finalInspect.violations);

        const finalAnalysis = finalInspect.analysis ?? inspected.analysis;
        const finalViewBox = finalInspect.viewBox ?? inspected.viewBox;
        const vis = evaluateVisibility(finalAnalysis, dv.metadata.themes, {
          entityId: entity.entityId,
          variant: variantName,
          file: relSvgPath,
        });
        violations.push(...vis.violations);

        const isManualOverride =
          dv.metadata.recipe !== undefined ||
          (variantName === "square-bg" && dv.metadata.origin !== "derived") ||
          (variantName === "mono" && dv.metadata.origin !== "derived");

        builtForEntity.set(variantName, {
          variant: variantName,
          entityId: entity.entityId,
          status: "ok",
          outputFile: `${entity.relativePath}/${variantName}.svg`,
          svgContent: normalizedSvg,
          rawSourceDigest,
          digest: computeSvgDigest(normalizedSvg),
          viewBox: finalViewBox,
          idPrefix: inspected.idPrefix,
          analysis: finalAnalysis,
          manualOverride: isManualOverride,
          themes: dv.metadata.themes,
          visibility: vis.report,
          resolution: "direct",
          metadata: dv.metadata,
        });
      } else if (rights.action === "allow_fallback") {
        builtForEntity.set(variantName, {
          variant: variantName,
          entityId: entity.entityId,
          status: "fallback",
          themes: dv.metadata.themes,
          explicitFallback: dv.metadata.fallback,
          resolution: "pending_fallback",
          metadata: dv.metadata,
        });
      } else if (rights.action === "skip_restricted") {
        builtForEntity.set(variantName, {
          variant: variantName,
          entityId: entity.entityId,
          status: rights.status,
          themes: dv.metadata.themes,
          reason: rights.reason,
          resolution: rights.status === "missing" ? "missing" : "restricted",
          metadata: dv.metadata,
        });
      }
    }

    // 1b. Second pass: process declared recipe variants (NEVER overwriting manual SVGs!)
    for (const variantName of sortedVariants) {
      if (builtForEntity.has(variantName)) continue; // Already handled (direct source, manual override, restricted, or fallback)
      const dv = entity.variants.get(variantName)!;
      if (!dv.metadata || !dv.metadata.recipe) continue;

      const relJsonc = path.relative(resolvedRoot, dv.jsoncPath).split(path.sep).join("/");
      const recipe = dv.metadata.recipe;
      const sourceBuilt = builtForEntity.get(recipe.sourceVariant);
      const sourceMeta =
        sourceBuilt?.metadata ?? entity.variants.get(recipe.sourceVariant)?.metadata;

      if (!sourceMeta) {
        violations.push({
          code: "RECIPE_SOURCE_NOT_FOUND",
          severity: "error",
          entityId: entity.entityId,
          variant: variantName,
          file: relJsonc,
          message: `Recipe references sourceVariant "${recipe.sourceVariant}" which does not exist on ${entity.entityId}.`,
        });
        builtForEntity.set(variantName, {
          variant: variantName,
          entityId: entity.entityId,
          status: "error",
          reason: `Missing recipe sourceVariant "${recipe.sourceVariant}"`,
          resolution: "missing",
          metadata: dv.metadata,
        });
        continue;
      }

      const synthRights = evaluateSynthesisRights(sourceMeta, variantName, dv.metadata);
      if (!synthRights.allowed) {
        builtForEntity.set(variantName, {
          variant: variantName,
          entityId: entity.entityId,
          status: synthRights.status ?? "restricted_modification",
          themes: dv.metadata.themes,
          reason: synthRights.reason,
          resolution: "restricted",
          metadata: dv.metadata,
        });
        continue;
      }

      if (!sourceBuilt?.svgContent || !sourceBuilt.viewBox || !sourceBuilt.analysis) {
        builtForEntity.set(variantName, {
          variant: variantName,
          entityId: entity.entityId,
          status: sourceBuilt?.status ?? "missing",
          themes: dv.metadata.themes,
          reason:
            sourceBuilt?.reason ?? `Source variant "${recipe.sourceVariant}" has no usable SVG`,
          resolution: sourceBuilt?.resolution === "restricted" ? "restricted" : "missing",
          metadata: dv.metadata,
        });
        continue;
      }

      if (
        recipe.inputDigest &&
        sourceBuilt.rawSourceDigest &&
        recipe.inputDigest !== sourceBuilt.rawSourceDigest
      ) {
        violations.push({
          code: "RECIPE_INPUT_DIGEST_MISMATCH",
          severity: "error",
          entityId: entity.entityId,
          variant: variantName,
          file: relJsonc,
          message: `Recipe inputDigest ${recipe.inputDigest} does not match source "${recipe.sourceVariant}" digest ${sourceBuilt.rawSourceDigest}.`,
          fix: `Update recipe.inputDigest to "${sourceBuilt.rawSourceDigest}".`,
        });
      }

      const isMonoRecipe =
        variantName === "mono" || Boolean(recipe.monoColor && !recipe.background);
      const isSquareBgRecipe = variantName === "square-bg" || Boolean(recipe.background);

      let synthResult: {
        svg?: string;
        digest?: string;
        viewBox?: ViewBox;
        analysis?: SvgVisualAnalysis;
        refusedComplexColor?: boolean;
        reason?: string;
        violations: IconViolation[];
      };

      if (isSquareBgRecipe) {
        if (recipe.monoColor && !sourceBuilt.analysis.isSingleTone) {
          synthResult = {
            refusedComplexColor: true,
            reason:
              "Refused recoloring multi-color/gradient source inside custom background recipe.",
            violations: [],
          };
        } else {
          synthResult = synthesizeSquareBgSvg(sourceBuilt.svgContent, sourceBuilt.viewBox, {
            entityId: entity.entityId,
            variant: variantName,
            recipe,
            file: relJsonc,
          });
        }
      } else if (isMonoRecipe) {
        synthResult = synthesizeMonoSvg(
          sourceBuilt.svgContent,
          sourceBuilt.viewBox,
          sourceBuilt.analysis,
          {
            entityId: entity.entityId,
            variant: variantName,
            recipe,
            file: relJsonc,
          },
        );
      } else {
        // Custom transparent composition recipe
        const geom = evaluateRecipeGeometry(sourceBuilt.viewBox, recipe, {
          entityId: entity.entityId,
          variant: variantName,
          file: relJsonc,
        });
        if (geom.violations.length > 0) {
          synthResult = { violations: geom.violations };
        } else {
          synthResult = buildComposedSvg({
            canvas: recipe.canvas,
            geometry: geom.geometry,
            sourceSvg: sourceBuilt.svgContent,
            monoColor: recipe.monoColor,
            entityId: entity.entityId,
            variant: variantName,
            file: relJsonc,
          });
        }
      }

      if (synthResult.refusedComplexColor) {
        builtForEntity.set(variantName, {
          variant: variantName,
          entityId: entity.entityId,
          status: "restricted_complex_color",
          themes: dv.metadata.themes,
          reason: synthResult.reason,
          resolution: "restricted",
          metadata: dv.metadata,
        });
        continue;
      }

      if (
        synthResult.violations.length > 0 ||
        !synthResult.svg ||
        !synthResult.viewBox ||
        !synthResult.analysis
      ) {
        violations.push(...synthResult.violations);
        builtForEntity.set(variantName, {
          variant: variantName,
          entityId: entity.entityId,
          status: "error",
          themes: dv.metadata.themes,
          reason: "Recipe synthesis failed validation",
          resolution: "missing",
          metadata: dv.metadata,
        });
        continue;
      }

      const vis = evaluateVisibility(synthResult.analysis, dv.metadata.themes, {
        entityId: entity.entityId,
        variant: variantName,
        file: relJsonc,
        explicitSurfaceBg: recipe.background,
      });
      violations.push(...vis.violations);

      builtForEntity.set(variantName, {
        variant: variantName,
        entityId: entity.entityId,
        status: "ok",
        outputFile: `${entity.relativePath}/${variantName}.svg`,
        svgContent: synthResult.svg,
        digest: synthResult.digest,
        viewBox: synthResult.viewBox,
        idPrefix: computeAssetIdPrefix(entity.entityId, variantName),
        analysis: synthResult.analysis,
        manualOverride: false,
        themes: dv.metadata.themes,
        visibility: vis.report,
        resolution: "derived",
        metadata: dv.metadata,
      });
    }

    // 1c. Third pass: evaluate standard common variants (`mono`, `square-bg`) when not explicitly declared
    //     on entities that DO own a local `color` variant!
    const colorBuilt = builtForEntity.get("color");
    if (colorBuilt?.metadata) {
      // Standard `mono`: auto-synthesize 24x24 currentColor if allowed & single-tone; otherwise record exact restriction!
      if (!builtForEntity.has("mono")) {
        const monoRights = evaluateSynthesisRights(colorBuilt.metadata, "mono");
        if (!monoRights.allowed) {
          builtForEntity.set("mono", {
            variant: "mono",
            entityId: entity.entityId,
            status: monoRights.status ?? "restricted_modification",
            themes: ["light", "dark"],
            reason: monoRights.reason,
            resolution: "restricted",
          });
        } else if (colorBuilt.svgContent && colorBuilt.viewBox && colorBuilt.analysis) {
          const monoSynth = synthesizeMonoSvg(
            colorBuilt.svgContent,
            colorBuilt.viewBox,
            colorBuilt.analysis,
            {
              entityId: entity.entityId,
              variant: "mono",
            },
          );
          if (monoSynth.refusedComplexColor) {
            builtForEntity.set("mono", {
              variant: "mono",
              entityId: entity.entityId,
              status: "restricted_complex_color",
              themes: ["light", "dark"],
              reason: monoSynth.reason,
              resolution: "restricted",
            });
          } else if (
            monoSynth.violations.length === 0 &&
            monoSynth.svg &&
            monoSynth.viewBox &&
            monoSynth.analysis
          ) {
            const vis = evaluateVisibility(monoSynth.analysis, ["light", "dark"], {
              entityId: entity.entityId,
              variant: "mono",
            });
            violations.push(...vis.violations);
            builtForEntity.set("mono", {
              variant: "mono",
              entityId: entity.entityId,
              status: "ok",
              outputFile: `${entity.relativePath}/mono.svg`,
              svgContent: monoSynth.svg,
              digest: monoSynth.digest,
              viewBox: monoSynth.viewBox,
              idPrefix: computeAssetIdPrefix(entity.entityId, "mono"),
              analysis: monoSynth.analysis,
              manualOverride: false,
              themes: ["light", "dark"],
              visibility: vis.report,
              resolution: "derived",
            });
          } else {
            violations.push(...monoSynth.violations);
          }
        }
      }

      // Standard `square-bg`: never guess brand background/scale without a recipe,
      // but explicitly record restriction when modification/redistribution forbids it!
      if (!builtForEntity.has("square-bg")) {
        const sqRights = evaluateSynthesisRights(colorBuilt.metadata, "square-bg");
        if (!sqRights.allowed) {
          builtForEntity.set("square-bg", {
            variant: "square-bg",
            entityId: entity.entityId,
            status: sqRights.status ?? "restricted_modification",
            themes: ["light", "dark"],
            reason: sqRights.reason,
            resolution: "restricted",
          });
        }
      }
    }
  }

  // Phase 2: Resolve per-variant fallback chains with strict policy & cycle checks
  const resolvedEntries = new Map<string, Map<string, ManifestVariantEntry>>();

  const resolveVariant = (
    entityId: string,
    variant: string,
    visited: Set<string>,
    chain: string[],
  ): ManifestVariantEntry => {
    const key = `${entityId}#icons/${variant}`;
    if (visited.has(key)) {
      violations.push({
        code: "CIRCULAR_FALLBACK",
        severity: "error",
        entityId,
        variant,
        message: `Circular icon fallback chain detected: ${[...chain, key].join(" -> ")}.`,
        fix: "Break the cycle in icon fallback references or family parent links.",
      });
      return {
        variant,
        status: "error",
        reason: `Circular fallback detected: ${[...chain, key].join(" -> ")}`,
        provenance: {
          sourceEntity: null,
          sourceVariant: null,
          resolution: "missing",
          chain: [...chain, key],
        },
      };
    }

    const nextVisited = new Set(visited);
    nextVisited.add(key);
    const nextChain = [...chain, key];

    const entity = entityMap.get(entityId);
    const local = localBuilt.get(entityId)?.get(variant);

    // 1. Direct or derived local asset
    if (local && (local.resolution === "direct" || local.resolution === "derived")) {
      return {
        variant,
        status: local.status,
        outputFile: local.outputFile,
        digest: local.digest,
        sourceDigest: local.rawSourceDigest,
        viewBox: local.viewBox?.raw,
        idPrefix: local.idPrefix,
        manualOverride: local.manualOverride,
        themes: local.themes,
        visibility: local.visibility,
        provenance: {
          sourceEntity: entityId,
          sourceVariant: variant,
          resolution: local.resolution,
        },
      };
    }

    // 2. Local restriction (e.g., prohibited modification / linkOnly / pending)
    if (local && local.resolution === "restricted") {
      return {
        variant,
        status: local.status,
        themes: local.themes,
        reason: local.reason,
        provenance: {
          sourceEntity: entityId,
          sourceVariant: variant,
          resolution: "restricted",
        },
      };
    }

    // 3. Explicit variant-level `fallback` in `<variant>.jsonc`
    if (local?.explicitFallback) {
      const target = parseFallbackRef(local.explicitFallback, variant);
      const targetEntity = entityMap.get(target.targetEntity);
      const dv = entity?.variants.get(variant);
      const relJsonc = dv
        ? path.relative(resolvedRoot, dv.jsoncPath).split(path.sep).join("/")
        : undefined;

      // Provider guardrail: providers may ONLY fall back to an explicitly authorized brand org
      if (entity?.kind === "provider") {
        const allowed = new Set(entity.relations.authorizedBrandOrgs);
        if (!target.targetEntity.startsWith("org:") || !allowed.has(target.targetEntity)) {
          violations.push({
            code: "FORBIDDEN_PROVIDER_FALLBACK",
            severity: "error",
            entityId,
            variant,
            file: relJsonc,
            message: `Provider "${entityId}" cannot fall back to "${target.targetEntity}" (only explicitly authorized brand orgs are allowed; borrowing a hosted model lab's icon is forbidden).`,
            fix: "Remove the unauthorized fallback or provide the provider's own brand icon / explicit authorizedBrandOrg.",
          });
          return {
            variant,
            status: "error",
            reason: `Forbidden provider fallback to "${target.targetEntity}"`,
            provenance: {
              sourceEntity: null,
              sourceVariant: null,
              resolution: "restricted",
              chain: nextChain,
            },
          };
        }
      }

      if (!targetEntity) {
        violations.push({
          code: "FALLBACK_TARGET_NOT_FOUND",
          severity: "error",
          entityId,
          variant,
          file: relJsonc,
          message: `Fallback target entity "${target.targetEntity}" does not exist.`,
          fix: `Point "fallback" to an existing entity or remove it.`,
        });
        return {
          variant,
          status: "error",
          reason: `Fallback target "${target.targetEntity}" not found`,
          provenance: {
            sourceEntity: null,
            sourceVariant: null,
            resolution: "missing",
            chain: nextChain,
          },
        };
      }

      const upstream = resolveVariant(
        target.targetEntity,
        target.targetVariant,
        nextVisited,
        nextChain,
      );

      if (upstream.status === "ok" || upstream.status === "fallback") {
        return {
          variant,
          status: "fallback",
          outputFile: upstream.outputFile,
          digest: upstream.digest,
          viewBox: upstream.viewBox,
          idPrefix: upstream.idPrefix,
          themes: upstream.themes,
          visibility: upstream.visibility,
          provenance: {
            sourceEntity: upstream.provenance.sourceEntity,
            sourceVariant: upstream.provenance.sourceVariant,
            resolution: "fallback",
            chain: upstream.provenance.chain ?? [
              ...nextChain,
              `${target.targetEntity}#icons/${target.targetVariant}`,
            ],
          },
        };
      }

      return {
        variant,
        status: upstream.status,
        reason: upstream.reason,
        provenance: {
          sourceEntity: upstream.provenance.sourceEntity,
          sourceVariant: upstream.provenance.sourceVariant,
          resolution: upstream.provenance.resolution === "restricted" ? "restricted" : "missing",
          chain: upstream.provenance.chain ?? nextChain,
        },
      };
    }

    // 4. Implicit entity hierarchy fallback (§8.1)
    if (entity) {
      const candidates: string[] = [];
      if (entity.kind === "model") {
        if (entity.relations.family) candidates.push(entity.relations.family);
        if (entity.relations.org) candidates.push(entity.relations.org);
      } else if (entity.kind === "family") {
        if (entity.relations.parent) candidates.push(entity.relations.parent);
        if (entity.relations.org) candidates.push(entity.relations.org);
      } else if (entity.kind === "provider") {
        // ONLY explicitly authorized brand orgs — NEVER hosted model labs!
        for (const authOrg of entity.relations.authorizedBrandOrgs) {
          candidates.push(authOrg);
        }
      }
      // benchmark, resource, org: NO implicit fallback unless explicit!

      let firstRestricted: ManifestVariantEntry | null = null;
      for (const candidateId of candidates) {
        if (!entityMap.has(candidateId)) continue;
        const upstream = resolveVariant(candidateId, variant, nextVisited, nextChain);
        if (upstream.status === "ok" || upstream.status === "fallback") {
          const baseChain = upstream.provenance.chain ?? [`${candidateId}#icons/${variant}`];
          return {
            variant,
            status: "fallback",
            outputFile: upstream.outputFile,
            digest: upstream.digest,
            viewBox: upstream.viewBox,
            idPrefix: upstream.idPrefix,
            themes: upstream.themes,
            visibility: upstream.visibility,
            provenance: {
              sourceEntity: upstream.provenance.sourceEntity,
              sourceVariant: upstream.provenance.sourceVariant,
              resolution: "fallback",
              chain: [key, ...baseChain.filter((c) => c !== key)],
            },
          };
        }
        if (upstream.provenance.resolution === "restricted" && !firstRestricted) {
          firstRestricted = upstream;
        }
      }

      if (firstRestricted) {
        return {
          variant,
          status: firstRestricted.status,
          reason: firstRestricted.reason,
          provenance: {
            sourceEntity: firstRestricted.provenance.sourceEntity,
            sourceVariant: firstRestricted.provenance.sourceVariant,
            resolution: "restricted",
          },
        };
      }
    }

    return {
      variant,
      status: local?.status === "error" ? "error" : "missing",
      reason: local?.reason ?? `No "${variant}" icon available`,
      provenance: {
        sourceEntity: null,
        sourceVariant: null,
        resolution: "missing",
      },
    };
  };

  for (const entity of discovered.entities) {
    const entityEntries = new Map<string, ManifestVariantEntry>();
    resolvedEntries.set(entity.entityId, entityEntries);

    // Union of standard variants + any discovered custom variants on this entity
    const variantSet = new Set<string>(STANDARD_VARIANTS);
    for (const v of entity.variants.keys()) {
      variantSet.add(v);
    }

    for (const variantName of [...variantSet].sort()) {
      const entry = resolveVariant(entity.entityId, variantName, new Set(), []);
      entityEntries.set(variantName, entry);
    }
  }

  // Phase 3: Write deterministic SVG files + manifest.json into outDir
  await rm(resolvedOut, { recursive: true, force: true });
  await mkdir(resolvedOut, { recursive: true });

  const writtenFiles: string[] = [];
  const manifestEntities: Record<string, ManifestEntityEntry> = {};

  for (const entity of discovered.entities) {
    const localForEntity = localBuilt.get(entity.entityId)!;
    const resolvedForEntity = resolvedEntries.get(entity.entityId)!;

    // Write every locally produced (direct or derived) SVG
    for (const variantName of [...localForEntity.keys()].sort()) {
      const built = localForEntity.get(variantName)!;
      if (built.svgContent && built.outputFile) {
        const destPath = path.join(resolvedOut, built.outputFile);
        await mkdir(path.dirname(destPath), { recursive: true });
        await writeFile(destPath, built.svgContent, "utf8");
        writtenFiles.push(built.outputFile);
      }
    }

    const variantsRecord: Record<string, ManifestVariantEntry> = {};
    for (const variantName of [...resolvedForEntity.keys()].sort()) {
      variantsRecord[variantName] = resolvedForEntity.get(variantName)!;
    }

    manifestEntities[entity.entityId] = {
      kind: entity.kind,
      path: entity.relativePath,
      variants: variantsRecord,
    };
  }

  writtenFiles.sort();

  const manifest: IconManifest = {
    schemaVersion: "1.0.0",
    generatorVersion: GENERATOR_VERSION,
    entityCount: discovered.entities.length,
    generatedFileCount: writtenFiles.length,
    entities: manifestEntities,
  };

  const manifestJson = `${JSON.stringify(manifest, null, 2)}\n`;
  await writeFile(path.join(resolvedOut, "manifest.json"), manifestJson, "utf8");

  return {
    manifest,
    writtenFiles,
    violations: sortViolations(violations),
  };
}

async function listAllFilesRecursive(baseDir: string, relPrefix = ""): Promise<string[]> {
  const entries = await readdir(path.join(baseDir, relPrefix), {
    withFileTypes: true,
  });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  const files: string[] = [];
  for (const entry of entries) {
    const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      files.push(...(await listAllFilesRecursive(baseDir, rel)));
    } else if (entry.isFile()) {
      files.push(rel);
    }
  }
  return files;
}

/**
 * Runs TWO fresh isolated temp-dir builds, asserts byte-for-byte determinism,
 * independently verifies every emitted SVG (security, viewBox, asset ID prefix, digest),
 * and asserts zero violations.
 */
export async function checkIcons(options: CheckIconsOptions): Promise<CheckIconsResult> {
  const tempA = await mkdtemp(path.join(os.tmpdir(), "mr-icons-check-a-"));
  const tempB = await mkdtemp(path.join(os.tmpdir(), "mr-icons-check-b-"));

  try {
    const buildA = await buildIcons({ rootDir: options.rootDir, outDir: tempA });
    const buildB = await buildIcons({ rootDir: options.rootDir, outDir: tempB });

    const violations: IconViolation[] = [...buildA.violations];
    let deterministic = true;

    if (JSON.stringify(buildA.violations) !== JSON.stringify(buildB.violations)) {
      deterministic = false;
      violations.push({
        code: "NON_DETERMINISTIC_VIOLATIONS",
        severity: "error",
        message: "Two isolated icon builds produced different violation lists.",
      });
    }

    // 1. Byte-for-byte determinism check across both isolated temp directories
    const filesA = await listAllFilesRecursive(tempA);
    const filesB = await listAllFilesRecursive(tempB);

    if (filesA.length !== filesB.length || filesA.some((f, idx) => f !== filesB[idx])) {
      deterministic = false;
      violations.push({
        code: "NON_DETERMINISTIC_FILE_SET",
        severity: "error",
        message: `Two isolated icon builds produced different file lists (${filesA.length} vs ${filesB.length} files).`,
      });
    } else {
      for (const relFile of filesA) {
        const bufA = await readFile(path.join(tempA, relFile));
        const bufB = await readFile(path.join(tempB, relFile));
        if (Buffer.compare(bufA, bufB) !== 0) {
          deterministic = false;
          violations.push({
            code: "NON_DETERMINISTIC_OUTPUT",
            severity: "error",
            file: relFile,
            message: `Generated file "${relFile}" is not byte-for-byte identical across isolated rebuilds.`,
          });
        }
      }
    }

    // 2. Independent verification of every emitted SVG in tempA
    for (const [entityId, entityEntry] of Object.entries(buildA.manifest.entities)) {
      for (const [variantName, varEntry] of Object.entries(entityEntry.variants)) {
        if (
          varEntry.status !== "ok" ||
          !varEntry.outputFile ||
          (varEntry.provenance.resolution !== "direct" &&
            varEntry.provenance.resolution !== "derived")
        ) {
          continue;
        }

        const svgPath = path.join(tempA, varEntry.outputFile);
        const svgContent = await readFile(svgPath, "utf8");

        // Verify strict XML security + viewBox
        const recheck = inspectAndSanitizeSvg(svgContent, {
          entityId,
          variant: variantName,
          file: varEntry.outputFile,
          rewriteIds: false,
        });
        violations.push(...recheck.violations);

        // Verify asset-scoped ID prefixes on EVERY ID and internal reference
        const expectedPrefix = computeAssetIdPrefix(entityId, variantName);
        violations.push(
          ...verifyAssetIdPrefixes(svgContent, expectedPrefix, {
            entityId,
            variant: variantName,
            file: varEntry.outputFile,
          }),
        );

        // Verify digest matches manifest
        const actualDigest = computeSvgDigest(svgContent);
        if (varEntry.digest && actualDigest !== varEntry.digest) {
          violations.push({
            code: "OUTPUT_DIGEST_MISMATCH",
            severity: "error",
            entityId,
            variant: variantName,
            file: varEntry.outputFile,
            message: `Emitted SVG digest ${actualDigest} does not match manifest digest ${varEntry.digest}.`,
          });
        }
      }
    }

    const sortedViolations = sortViolations(violations);
    return {
      ok: sortedViolations.length === 0 && deterministic,
      deterministic,
      entityCount: buildA.manifest.entityCount,
      generatedFileCount: buildA.manifest.generatedFileCount,
      manifest: buildA.manifest,
      violations: sortedViolations,
    };
  } finally {
    await rm(tempA, { recursive: true, force: true });
    await rm(tempB, { recursive: true, force: true });
  }
}
