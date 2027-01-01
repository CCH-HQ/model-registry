#!/usr/bin/env bun
/**
 * Deterministic generator for the standalone `@cch-hq/model-icons` library.
 *
 * Reads `CCH-HQ/model-registry` (`org/`, `families/`, `models/`, `providers/`,
 * `bindings/`, plus `buildIcons()` output) together with the curated MIT extra
 * icon set (`tools/icons/extra-icons/`), synthesizes all four sanitized SVG
 * variants (`color`, `mono`, `square-bg`, `circle-bg`), computes WCAG 2.1
 * light/dark legibility metadata, builds the registry-backed model/vendor
 * matching index, and writes all generated assets & TypeScript modules into
 * `--out <dir>`.
 *
 * Usage:
 *   bun run icons:package --out /path/to/model-icons [--sync] [--version 0.1.0]
 *   bun run icons:export-pkg --out /path/to/model-icons [--sync] [--version 0.1.0]
 */

import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { parse as parseJsonc } from "jsonc-parser";
import { discoverEntities } from "./discover.ts";
import {
  COMPONENT_EXPORT_ALIASES,
  ENTITY_SLUG_OVERRIDES,
  type ExportIconCategory,
  ORG_TO_VENDOR_SLUG,
  toComponentName,
  VENDOR_DEFAULT_ICON,
} from "./export-rules.ts";
import {
  buildIconAttributionComment,
  computeContrastRatio,
  computeSvgDigest,
  evaluateVisibility,
  injectIconAttributionComment,
  inspectAndSanitizeSvg,
  parseCssColor,
  recolorNearWhiteToDark,
  relativeLuminance,
} from "./sanitize.ts";
import {
  buildIcons,
  normalizeSvgWithSvgo,
  synthesizeCircleBgSvg,
  synthesizeMonoSvg,
  synthesizeSquareBgSvg,
} from "./synthesize.ts";
import type { IconMetadata, ViewBox } from "./types.ts";

const LIGHT_SURFACE = "#FFFFFF";
const DARK_SURFACE = "#09090B";
const MIN_CONTRAST = 3.0;

interface ExtraIconEntry {
  slug: string;
  displayName: string;
  category: ExportIconCategory;
  aliases?: string[];
  colorFile: string;
  monoFile?: string;
  source: string;
  monoSource?: string;
  rightsUrl: string;
  license: string;
}

interface BuiltIconRecord {
  slug: string;
  componentName: string;
  displayName: string;
  category: ExportIconCategory;
  entityRefs: string[];
  aliases: string[];
  license: string;
  redistribution: string;
  origin: string;
  source: string;
  rightsUrl: string;
  lightContrast: number | null;
  darkContrast: number | null;
  usesCurrentColor: boolean;
  lowContrastLight: boolean;
  lowContrastDark: boolean;
  tileBackground: string;
  tileForegroundHint: "light" | "dark";
  svgs: {
    color: string;
    mono: string;
    "square-bg": string;
    "circle-bg": string;
  };
  digests: {
    color: string;
    mono: string;
    "square-bg": string;
    "circle-bg": string;
  };
}

interface VendorRecord {
  slug: string;
  displayName: string;
  orgRef?: string;
  iconSlug: string | null;
  aliases: string[];
}

interface ComplianceRecord {
  ref: string;
  slug: string;
  displayName: string;
  allowed: boolean;
  redistribution: string;
  license: string | null;
  rightsUrl: string | null;
  origin: string | null;
  source: string | null;
}

export interface ExportPackageOptions {
  outDir: string;
  registryRoot?: string;
  version?: string;
  sync?: boolean;
  silent?: boolean;
}

export interface ExportPackageResult {
  outDir: string;
  version: string;
  syncMode: boolean;
  iconCount: number;
  variantCount: number;
  countsByCategory: Record<ExportIconCategory, number>;
  packageJsonUpdated: boolean;
  staleFilesRemoved: number;
}

interface CliArgs {
  outDir: string;
  registryRoot: string;
  version?: string;
  sync: boolean;
}

const ICON_SUBPATH_RE = /^\.\/icons\/(?!\*$).+$/;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Safely synchronize `package.json` `"exports"` icon subpath entries in an
 * existing `@cch-hq/model-icons` repository without touching `version`,
 * `scripts`, `prepublishOnly`, `files`, `repository`, or any other field.
 *
 * Also reads and returns the existing `package.json` `version` so `--sync`
 * preserves `svg/manifest.json`'s `packageVersion` when `--version` is omitted.
 */
export function syncPackageJsonExports(
  outDir: string,
  iconSlugs: readonly string[],
): { updated: boolean; preservedVersion: string | null } {
  const pkgPath = path.join(outDir, "package.json");
  if (!existsSync(pkgPath)) {
    return { updated: false, preservedVersion: null };
  }

  const rawText = readFileSync(pkgPath, "utf8");
  const pkg = JSON.parse(rawText) as Record<string, unknown>;
  const preservedVersion =
    typeof pkg.version === "string" && pkg.version.trim().length > 0 ? pkg.version.trim() : null;

  if (!isPlainObject(pkg.exports)) {
    return { updated: false, preservedVersion };
  }

  const existingExports = pkg.exports;
  const existingKeys = Object.keys(existingExports);
  const hasWildcardIcons = "./icons/*" in existingExports;
  const hasExplicitPerIconEntries = existingKeys.some((k) => ICON_SUBPATH_RE.test(k));

  let nextExports: Record<string, unknown>;

  if (hasExplicitPerIconEntries) {
    nextExports = {};
    let insertedIcons = false;
    const insertPerIconEntries = () => {
      for (const slug of iconSlugs) {
        nextExports[`./icons/${slug}`] = {
          types: `./dist/icons/${slug}.d.ts`,
          import: `./dist/icons/${slug}.mjs`,
          require: `./dist/icons/${slug}.cjs`,
        };
      }
    };

    for (const [k, v] of Object.entries(existingExports)) {
      if (ICON_SUBPATH_RE.test(k)) {
        if (!insertedIcons) {
          insertPerIconEntries();
          insertedIcons = true;
        }
        continue;
      }
      nextExports[k] = v;
    }
    if (!insertedIcons) {
      insertPerIconEntries();
    }
  } else if (!hasWildcardIcons) {
    nextExports = { ...existingExports };
    nextExports["./icons/*"] = {
      types: "./dist/icons/*.d.ts",
      import: "./dist/icons/*.mjs",
      require: "./dist/icons/*.cjs",
    };
    if (!("./svg/*" in nextExports)) {
      nextExports["./svg/*"] = "./svg/*";
    }
    if (!("./manifest.json" in nextExports)) {
      nextExports["./manifest.json"] = "./svg/manifest.json";
    }
  } else {
    if ("./svg/*" in existingExports && "./manifest.json" in existingExports) {
      return { updated: false, preservedVersion };
    }
    nextExports = { ...existingExports };
    if (!("./svg/*" in nextExports)) {
      nextExports["./svg/*"] = "./svg/*";
    }
    if (!("./manifest.json" in nextExports)) {
      nextExports["./manifest.json"] = "./svg/manifest.json";
    }
  }

  if (JSON.stringify(existingExports) === JSON.stringify(nextExports)) {
    return { updated: false, preservedVersion };
  }

  const updatedPkg = { ...pkg, exports: nextExports };
  writeFileSync(pkgPath, `${JSON.stringify(updatedPkg, null, 2)}\n`, "utf8");
  return { updated: true, preservedVersion };
}

function removeStaleEntries(dir: string, expectedNames: ReadonlySet<string>): number {
  if (!existsSync(dir)) return 0;
  let removed = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!expectedNames.has(entry.name)) {
      rmSync(path.join(dir, entry.name), { recursive: true, force: true });
      removed++;
    }
  }
  return removed;
}

export function parseArgs(argv: string[]): CliArgs {
  let outDir = "";
  let registryRoot = process.cwd();
  let version: string | undefined;
  let sync = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--out" && argv[i + 1]) {
      outDir = path.resolve(argv[++i]!);
    } else if (arg === "--registry-root" && argv[i + 1]) {
      registryRoot = path.resolve(argv[++i]!);
    } else if (arg === "--version" && argv[i + 1]) {
      version = argv[++i]!;
    } else if (arg === "--sync" || arg === "--sync-only") {
      sync = true;
    } else if (arg === "--help" || arg === "-h") {
      console.log(
        "Usage: bun run icons:package --out <dir> [--sync] [--registry-root <dir>] [--version <semver>]",
      );
      process.exit(0);
    }
  }

  if (!outDir) {
    outDir = path.resolve(registryRoot, "../model-icons");
  }

  return { outDir, registryRoot, version, sync };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function normalizeStaticDimensions(svg: string, targetPx: number): string {
  return svg.replace(/<svg\b([^>]*)>/i, (_full, attrs: string) => {
    let next = attrs
      .replace(/\s+width="[^"]*"/gi, "")
      .replace(/\s+height="[^"]*"/gi, "")
      .replace(/\s+style="flex:none;line-height:1"/gi, "");
    next = ` width="${targetPx}" height="${targetPx}"${next}`;
    return `<svg${next}>`;
  });
}

function materializeCurrentColor(svg: string, replacementHex: string): string {
  return svg.replace(/\bcurrentColor\b/gi, replacementHex);
}

function computeLightDarkContrast(
  colorSvg: string,
  entityId: string,
): {
  lightContrast: number | null;
  darkContrast: number | null;
  usesCurrentColor: boolean;
  lowContrastLight: boolean;
  lowContrastDark: boolean;
  viewBox: ViewBox;
  isSingleTone: boolean;
  isComplexColor: boolean;
  hasBackgroundFill: boolean;
  backgroundFill?: string;
} {
  const check = inspectAndSanitizeSvg(colorSvg, {
    entityId,
    variant: "color",
    rewriteIds: false,
  });
  if (check.violations.length > 0 || !check.analysis || !check.viewBox) {
    throw new Error(`SVG analysis failed for ${entityId}: ${JSON.stringify(check.violations)}`);
  }

  const analysis = check.analysis;
  const lightRgb = parseCssColor(LIGHT_SURFACE)!;
  const darkRgb = parseCssColor(DARK_SURFACE)!;

  const concreteHexes = analysis.distinctColors.filter((c) => c.toLowerCase() !== "currentcolor");

  let lightContrast: number | null = null;
  let darkContrast: number | null = null;

  if (concreteHexes.length > 0) {
    let maxLight = 0;
    let maxDark = 0;
    for (const hex of concreteHexes) {
      const rgb = parseCssColor(hex);
      if (!rgb) continue;
      const cl = computeContrastRatio(rgb, lightRgb);
      const cd = computeContrastRatio(rgb, darkRgb);
      if (cl > maxLight) maxLight = cl;
      if (cd > maxDark) maxDark = cd;
    }
    if (analysis.backgroundFill) {
      const bgRgb = parseCssColor(analysis.backgroundFill);
      if (bgRgb) {
        const bgLight = computeContrastRatio(bgRgb, lightRgb);
        const bgDark = computeContrastRatio(bgRgb, darkRgb);
        if (bgLight > maxLight) maxLight = bgLight;
        if (bgDark > maxDark) maxDark = bgDark;
      }
    }
    lightContrast = maxLight > 0 ? round2(maxLight) : null;
    darkContrast = maxDark > 0 ? round2(maxDark) : null;
  }

  const LIGHT_MARK_MIN_CONTRAST = 1.65;
  const usesCurrentColor = analysis.usesCurrentColor;
  const lowContrastLight =
    !usesCurrentColor && lightContrast !== null && lightContrast < LIGHT_MARK_MIN_CONTRAST;
  const lowContrastDark = !usesCurrentColor && darkContrast !== null && darkContrast < MIN_CONTRAST;

  return {
    lightContrast,
    darkContrast,
    usesCurrentColor,
    lowContrastLight,
    lowContrastDark,
    viewBox: check.viewBox,
    isSingleTone: analysis.isSingleTone,
    isComplexColor: analysis.isComplexColor,
    hasBackgroundFill: Boolean(analysis.backgroundFill),
    backgroundFill: analysis.backgroundFill,
  };
}

function chooseTileStyle(
  slug: string,
  colorSvg: string,
  metrics: ReturnType<typeof computeLightDarkContrast>,
  declaredSquareBg?: string,
): {
  tileBackground: string;
  tileForegroundHint: "light" | "dark";
  monoColor?: string;
  remapNearWhite?: boolean;
} {
  const lightBg = "#FFFFFF";
  const LIGHT_TILE_MIN_CONTRAST = 1.65;

  // 1. Pure currentColor monochrome mark: clean white tile + crisp dark charcoal foreground
  if (metrics.usesCurrentColor && metrics.lightContrast === null) {
    return { tileBackground: lightBg, tileForegroundHint: "dark", monoColor: "#111827" };
  }

  // 2. Hybrid currentColor + color accent (e.g., aws, kimi, 01-ai, meituan):
  //    NEVER fill light-mode tiles with ugly black; materialize currentColor as crisp #111827 on #FFFFFF!
  if (metrics.usesCurrentColor) {
    return {
      tileBackground: lightBg,
      tileForegroundHint: "dark",
      remapNearWhite: true,
    };
  }

  // 3. Honor an explicitly declared LIGHT tile background (luminance > 0.45) when contrast passes.
  //    Ignore dark/black legacy square-bg overrides so light-mode tiles stay crisp and bright.
  if (declaredSquareBg) {
    const parsedBg = parseCssColor(declaredSquareBg);
    if (parsedBg && relativeLuminance(parsedBg) > 0.45) {
      const toHex2 = (n: number) => Math.round(n).toString(16).padStart(2, "0").toUpperCase();
      const normBg = `#${toHex2(parsedBg.r)}${toHex2(parsedBg.g)}${toHex2(parsedBg.b)}`;
      if (normBg !== lightBg) {
        const res = synthesizeSquareBgSvg(colorSvg, metrics.viewBox, {
          entityId: `probe:${slug}`,
          variant: "square-bg",
          recipe: {
            sourceVariant: "color",
            recipeVersion: "1.0.0",
            canvas: 64,
            background: normBg,
            scale: 0.68,
            offsetX: 0,
            offsetY: 0,
            cornerRadius: 12,
            paddingRatio: 0.16,
          },
        });
        if (res.violations.length === 0 && res.analysis) {
          const vis = evaluateVisibility(res.analysis, ["light", "dark"], {
            entityId: `probe:${slug}`,
            variant: "square-bg",
            explicitSurfaceBg: normBg,
          });
          if (vis.violations.length === 0) {
            return { tileBackground: normBg, tileForegroundHint: "dark" };
          }
        }
      }
    }
  }

  // 4. Standard colorful or dark brand marks on clean #FFFFFF tile (avoid black box fill!).
  //    Vibrant brand marks (NVIDIA green 2.46, Cloudflare orange 2.65, Perplexity teal 2.38,
  //    Alibaba orange 2.87, Naver green 2.25, etc.) look crisp and authentic on pure #FFFFFF.
  if ((metrics.lightContrast ?? 0) >= LIGHT_TILE_MIN_CONTRAST) {
    return {
      tileBackground: lightBg,
      tileForegroundHint: "dark",
      remapNearWhite: !metrics.hasBackgroundFill,
    };
  }

  // 5. Pure white or ultra-pale neon marks (lightContrast < 1.65, e.g. #FFFFFF / #C8FF00 / #F0FF41):
  //    Render crisp #111827 charcoal foreground on clean #FFFFFF tile instead of an ugly black box.
  return {
    tileBackground: lightBg,
    tileForegroundHint: "dark",
    monoColor: "#111827",
  };
}

function buildFourVariants(options: {
  slug: string;
  rawColorSvg: string;
  rawMonoSvg?: string;
  declaredSquareBg?: string;
  attributionComment?: string;
}): {
  svgs: BuiltIconRecord["svgs"];
  digests: BuiltIconRecord["digests"];
  metrics: ReturnType<typeof computeLightDarkContrast>;
  tileBackground: string;
  tileForegroundHint: "light" | "dark";
} {
  const { slug, rawColorSvg, rawMonoSvg, declaredSquareBg, attributionComment } = options;

  // 1. Color variant (24x24 static dims, sanitized & asset-prefixed IDs)
  const colorNorm0 = normalizeSvgWithSvgo(rawColorSvg);
  const colorSan = inspectAndSanitizeSvg(colorNorm0, {
    entityId: `pkg:${slug}`,
    variant: "color",
    rewriteIds: true,
  });
  if (colorSan.violations.length > 0 || !colorSan.sanitizedSvg || !colorSan.viewBox) {
    throw new Error(
      `Failed to sanitize color SVG for "${slug}": ${JSON.stringify(colorSan.violations)}`,
    );
  }
  const colorSvg = normalizeStaticDimensions(normalizeSvgWithSvgo(colorSan.sanitizedSvg), 24);
  const metrics = computeLightDarkContrast(colorSvg, `pkg:${slug}`);

  // 2. Mono variant (24x24 currentColor)
  let monoSvg: string;
  if (rawMonoSvg) {
    const monoNorm0 = normalizeSvgWithSvgo(rawMonoSvg);
    const monoSan0 = inspectAndSanitizeSvg(monoNorm0, {
      entityId: `pkg:${slug}`,
      variant: "mono",
      rewriteIds: true,
    });
    if (
      monoSan0.violations.length > 0 ||
      !monoSan0.sanitizedSvg ||
      !monoSan0.viewBox ||
      !monoSan0.analysis
    ) {
      throw new Error(
        `Failed to sanitize mono SVG for "${slug}": ${JSON.stringify(monoSan0.violations)}`,
      );
    }
    if (monoSan0.analysis.isSingleTone && !monoSan0.analysis.isComplexColor) {
      const synth = synthesizeMonoSvg(monoSan0.sanitizedSvg, monoSan0.viewBox, monoSan0.analysis, {
        entityId: `pkg:${slug}`,
        variant: "mono",
        recipe: {
          sourceVariant: "color",
          recipeVersion: "1.0.0",
          canvas: 24,
          scale: 0.9,
          offsetX: 0,
          offsetY: 0,
          monoColor: "currentColor",
          paddingRatio: 0.05,
        },
      });
      if (synth.violations.length > 0 || !synth.svg) {
        throw new Error(
          `Failed to synthesize mono SVG for "${slug}": ${JSON.stringify(synth.violations)}`,
        );
      }
      monoSvg = synth.svg;
    } else {
      const recolored = monoSan0.sanitizedSvg.replace(
        /\bfill="(?!none|transparent|currentColor)[^"]*"/gi,
        'fill="currentColor"',
      );
      const reSan = inspectAndSanitizeSvg(normalizeSvgWithSvgo(recolored), {
        entityId: `pkg:${slug}`,
        variant: "mono",
        rewriteIds: true,
      });
      if (reSan.violations.length > 0 || !reSan.sanitizedSvg) {
        throw new Error(
          `Failed to normalize mono SVG for "${slug}": ${JSON.stringify(reSan.violations)}`,
        );
      }
      monoSvg = normalizeStaticDimensions(normalizeSvgWithSvgo(reSan.sanitizedSvg), 24);
    }
  } else {
    const colorCheck = inspectAndSanitizeSvg(colorSvg, {
      entityId: `pkg:${slug}`,
      variant: "color",
      rewriteIds: false,
    });
    if (!colorCheck.analysis || !colorCheck.viewBox) {
      throw new Error(`Missing analysis for "${slug}"`);
    }
    const synth = synthesizeMonoSvg(colorSvg, colorCheck.viewBox, colorCheck.analysis, {
      entityId: `pkg:${slug}`,
      variant: "mono",
      recipe: {
        sourceVariant: "color",
        recipeVersion: "1.0.0",
        canvas: 24,
        scale: 0.88,
        offsetX: 0,
        offsetY: 0,
        monoColor: "currentColor",
        paddingRatio: 0.06,
      },
    });
    if (synth.svg && synth.violations.length === 0) {
      monoSvg = synth.svg;
    } else {
      // Multi-color SVG with no separate mono file: cleanly recolor non-none fills to currentColor
      const recolored = colorSvg.replace(
        /\bfill="(?!none|transparent|currentColor)[^"]*"/gi,
        'fill="currentColor"',
      );
      const reSan = inspectAndSanitizeSvg(normalizeSvgWithSvgo(recolored), {
        entityId: `pkg:${slug}`,
        variant: "mono",
        rewriteIds: true,
      });
      if (reSan.violations.length > 0 || !reSan.sanitizedSvg) {
        throw new Error(`Fallback mono failed for "${slug}"`);
      }
      monoSvg = normalizeStaticDimensions(normalizeSvgWithSvgo(reSan.sanitizedSvg), 24);
    }
  }
  monoSvg = normalizeStaticDimensions(monoSvg, 24);

  // 3. Tile style (shared across square-bg & circle-bg)
  const tile = chooseTileStyle(slug, colorSvg, metrics, declaredSquareBg);
  const concreteInk = tile.tileForegroundHint === "light" ? "#FFFFFF" : "#111827";
  let tileSourceSvg = materializeCurrentColor(colorSvg, concreteInk);
  if (tile.remapNearWhite) {
    tileSourceSvg = recolorNearWhiteToDark(tileSourceSvg, "#0F172A");
  }
  const tileSourceCheck = inspectAndSanitizeSvg(tileSourceSvg, {
    entityId: `pkg:${slug}`,
    variant: "color",
    rewriteIds: false,
  });
  if (!tileSourceCheck.viewBox) {
    throw new Error(`Missing viewBox for tile synthesis of "${slug}"`);
  }

  // 3a. square-bg (64x64 rounded rx="12")
  const sqRes = synthesizeSquareBgSvg(tileSourceSvg, tileSourceCheck.viewBox, {
    entityId: `pkg:${slug}`,
    variant: "square-bg",
    recipe: {
      sourceVariant: "color",
      recipeVersion: "1.0.0",
      canvas: 64,
      background: tile.tileBackground,
      scale: 0.68,
      offsetX: 0,
      offsetY: 0,
      cornerRadius: 12,
      paddingRatio: 0.16,
      ...(tile.monoColor ? { monoColor: tile.monoColor } : {}),
    },
  });
  if (sqRes.violations.length > 0 || !sqRes.svg) {
    throw new Error(
      `Failed to synthesize square-bg for "${slug}": ${JSON.stringify(sqRes.violations)}`,
    );
  }
  const squareBgSvg = normalizeStaticDimensions(
    materializeCurrentColor(sqRes.svg, concreteInk),
    64,
  );

  // 3b. circle-bg (64x64 circle r=32, scale=0.62 guarantees zero clipping inside inscribed circle)
  const circRes = synthesizeCircleBgSvg(tileSourceSvg, tileSourceCheck.viewBox, {
    entityId: `pkg:${slug}`,
    variant: "circle-bg",
    recipe: {
      sourceVariant: "color",
      recipeVersion: "1.0.0",
      canvas: 64,
      background: tile.tileBackground,
      scale: 0.62,
      offsetX: 0,
      offsetY: 0,
      paddingRatio: 0.19,
      ...(tile.monoColor ? { monoColor: tile.monoColor } : {}),
    },
  });
  if (circRes.violations.length > 0 || !circRes.svg) {
    throw new Error(
      `Failed to synthesize circle-bg for "${slug}": ${JSON.stringify(circRes.violations)}`,
    );
  }
  const circleBgSvg = normalizeStaticDimensions(
    materializeCurrentColor(circRes.svg, concreteInk),
    64,
  );

  const decorate = (svg: string) =>
    attributionComment ? injectIconAttributionComment(svg.trim(), attributionComment) : svg.trim();

  const finalColor = decorate(colorSvg);
  const finalMono = decorate(monoSvg);
  const finalSquareBg = decorate(squareBgSvg);
  const finalCircleBg = decorate(circleBgSvg);

  return {
    svgs: {
      color: finalColor,
      mono: finalMono,
      "square-bg": finalSquareBg,
      "circle-bg": finalCircleBg,
    },
    digests: {
      color: computeSvgDigest(finalColor),
      mono: computeSvgDigest(finalMono),
      "square-bg": computeSvgDigest(finalSquareBg),
      "circle-bg": computeSvgDigest(finalCircleBg),
    },
    metrics,
    tileBackground: tile.tileBackground,
    tileForegroundHint: tile.tileForegroundHint,
  };
}

function readJsoncSafe<T>(filePath: string): T | null {
  if (!existsSync(filePath)) return null;
  return parseJsonc(readFileSync(filePath, "utf8")) as T;
}

function readEntityDisplayName(rootDir: string, relativePath: string, kind: string): string | null {
  const fileMap: Record<string, string> = {
    org: "org.jsonc",
    provider: "provider.jsonc",
    family: "family.jsonc",
    model: "model.jsonc",
  };
  const fn = fileMap[kind];
  if (!fn) return null;
  const parsed = readJsoncSafe<{ name?: string; displayName?: string }>(
    path.join(rootDir, relativePath, fn),
  );
  return parsed?.displayName ?? parsed?.name ?? null;
}

function collectFilesRecursive(dir: string, suffix: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFilesRecursive(full, suffix, out);
    } else if (entry.isFile() && entry.name.endsWith(suffix)) {
      out.push(full);
    }
  }
  return out;
}

function normalizeLookupKey(raw: string): string {
  return raw.trim().toLowerCase().replace(/^~/, "");
}

function extractSvgIds(svg: string): string[] {
  const ids: string[] = [];
  const re = /\bid="([^"]+)"/g;
  let m: RegExpExecArray | null = re.exec(svg);
  while (m !== null) {
    ids.push(m[1]!);
    m = re.exec(svg);
  }
  return ids;
}

export async function exportModelIconsPackage(
  options: ExportPackageOptions,
): Promise<ExportPackageResult> {
  const outDir = path.resolve(options.outDir);
  const registryRoot = path.resolve(options.registryRoot ?? process.cwd());
  const existingPkgExists = existsSync(path.join(outDir, "package.json"));
  const syncMode = Boolean(options.sync || existingPkgExists);

  // Preserve existing target package.json version unless --version is explicitly provided
  let version = options.version;
  if (!version && existingPkgExists) {
    try {
      const existingPkg = JSON.parse(readFileSync(path.join(outDir, "package.json"), "utf8")) as {
        version?: unknown;
      };
      if (typeof existingPkg.version === "string" && existingPkg.version.trim().length > 0) {
        version = existingPkg.version.trim();
      }
    } catch {
      // Fall through to default version if package.json cannot be parsed
    }
  }
  const effectiveVersion = version ?? "0.1.0";

  const tmpOut = mkdtempSync(path.join(os.tmpdir(), "cch-model-icons-build-"));
  try {
    // 1. Discover & build all registry icons
    const [{ entities }, built] = await Promise.all([
      discoverEntities(registryRoot),
      buildIcons({ rootDir: registryRoot, outDir: tmpOut }),
    ]);

    if (built.violations.length > 0) {
      throw new Error(
        `model-registry icons:build failed with ${built.violations.length} violations`,
      );
    }

    const iconsBySlug = new Map<string, BuiltIconRecord>();
    const complianceByRef = new Map<string, ComplianceRecord>();
    const vendorsBySlug = new Map<string, VendorRecord>();

    // Helper to merge aliases/refs cleanly
    const addUnique = (arr: string[], val: string) => {
      const trimmed = val.trim();
      if (trimmed && !arr.includes(trimmed)) arr.push(trimmed);
    };

    // Sort registry entities deterministically: org -> provider -> family -> model
    const kindOrder: Record<string, number> = { org: 0, provider: 1, family: 2, model: 3 };
    const sortedEntities = [...entities.values()].sort((a, b) => {
      const ko = (kindOrder[a.kind] ?? 9) - (kindOrder[b.kind] ?? 9);
      if (ko !== 0) return ko;
      return a.entityId.localeCompare(b.entityId);
    });

    // 2. Register ALL orgs into vendorsBySlug & non-allowed compliance map
    for (const entity of sortedEntities) {
      if (entity.kind !== "org") continue;
      const orgMeta = readJsoncSafe<{ id?: string; name?: string; aliases?: string[] }>(
        path.join(registryRoot, entity.relativePath, "org.jsonc"),
      );
      const ns = entity.entityId.replace(/^org:/, "").split("/")[0]!;
      const localId = entity.entityId.replace(/^org:/, "").split("/")[1] ?? ns;
      const vendorSlug = ORG_TO_VENDOR_SLUG[entity.entityId] ?? localId;
      const displayName = orgMeta?.name ?? localId;

      const existingVendor = vendorsBySlug.get(vendorSlug);
      if (!existingVendor) {
        vendorsBySlug.set(vendorSlug, {
          slug: vendorSlug,
          displayName,
          orgRef: entity.entityId,
          iconSlug: null,
          aliases: [ns, localId, ...(orgMeta?.aliases ?? [])].filter(
            (x, idx, self) => x && x !== vendorSlug && self.indexOf(x) === idx,
          ),
        });
      } else {
        addUnique(existingVendor.aliases, localId);
        addUnique(existingVendor.aliases, ns);
      }

      const colorMeta = entity.variants.get("color")?.metadata;
      if (
        colorMeta &&
        colorMeta.redistribution !== "allowed" &&
        colorMeta.redistribution !== "attributed"
      ) {
        complianceByRef.set(entity.entityId, {
          ref: entity.entityId,
          slug: vendorSlug,
          displayName,
          allowed: false,
          redistribution: colorMeta.redistribution,
          license: colorMeta.license ?? null,
          rightsUrl: colorMeta.rightsUrl ?? null,
          origin: colorMeta.origin ?? null,
          source: colorMeta.source ?? null,
        });
      }
    }

    // 3. Process all distributable registry entities (`allowed` + `attributed`) across orgs, providers, families
    for (const entity of sortedEntities) {
      const colorDecl = entity.variants.get("color");
      const colorMeta: IconMetadata | undefined = colorDecl?.metadata;
      if (
        !colorMeta ||
        (colorMeta.redistribution !== "allowed" && colorMeta.redistribution !== "attributed")
      ) {
        continue;
      }

      const manifestEntry = built.manifest.entities[entity.entityId];
      const builtColor = manifestEntry?.variants.color;
      if (
        !builtColor ||
        builtColor.status !== "ok" ||
        !builtColor.outputFile ||
        builtColor.provenance.resolution === "fallback"
      ) {
        continue;
      }

      const override = ENTITY_SLUG_OVERRIDES[entity.entityId];
      const localId = entity.entityId.split("/").pop()!;
      const slug = override?.slug ?? localId;
      const category: ExportIconCategory =
        override?.category ??
        (entity.kind === "provider"
          ? "provider"
          : entity.kind === "family" || entity.kind === "model"
            ? "subbrand"
            : "org");

      const existing = iconsBySlug.get(slug);
      if (existing) {
        addUnique(existing.entityRefs, entity.entityId);
        for (const a of override?.aliases ?? []) addUnique(existing.aliases, a);
        const relKey = entity.entityId.replace(/^(org|provider|family|model):/, "");
        addUnique(existing.aliases, relKey);
        continue;
      }

      const rawColorSvg = readFileSync(path.join(tmpOut, builtColor.outputFile), "utf8");
      const builtMono = manifestEntry?.variants.mono;
      const rawMonoSvg =
        builtMono &&
        builtMono.status === "ok" &&
        builtMono.outputFile &&
        builtMono.provenance.resolution !== "fallback"
          ? readFileSync(path.join(tmpOut, builtMono.outputFile), "utf8")
          : undefined;
      const sqMeta = entity.variants.get("square-bg")?.metadata;
      const declaredSquareBg = sqMeta?.recipe?.background;

      const displayName =
        override?.displayName ??
        readEntityDisplayName(registryRoot, entity.relativePath, entity.kind) ??
        slug;

      const attributionComment =
        colorMeta.redistribution === "attributed"
          ? buildIconAttributionComment({ source: colorMeta.source, owner: displayName })
          : undefined;

      const builtFour = buildFourVariants({
        slug,
        rawColorSvg,
        rawMonoSvg,
        declaredSquareBg,
        attributionComment,
      });

      const aliases: string[] = [];
      for (const a of override?.aliases ?? []) addUnique(aliases, a);
      const relKey = entity.entityId.replace(/^(org|provider|family|model):/, "");
      if (relKey !== `${slug}/${slug}`) addUnique(aliases, relKey);

      iconsBySlug.set(slug, {
        slug,
        componentName: toComponentName(slug),
        displayName,
        category,
        entityRefs: [entity.entityId],
        aliases,
        license:
          colorMeta.license ??
          (colorMeta.redistribution === "attributed" ? "Trademark-Attribution" : "MIT"),
        redistribution: colorMeta.redistribution,
        origin: colorMeta.origin,
        source: colorMeta.source,
        rightsUrl: colorMeta.rightsUrl,
        lightContrast: builtFour.metrics.lightContrast,
        darkContrast: builtFour.metrics.darkContrast,
        usesCurrentColor: builtFour.metrics.usesCurrentColor,
        lowContrastLight: builtFour.metrics.lowContrastLight,
        lowContrastDark: builtFour.metrics.lowContrastDark,
        tileBackground: builtFour.tileBackground,
        tileForegroundHint: builtFour.tileForegroundHint,
        svgs: builtFour.svgs,
        digests: builtFour.digests,
      });
    }

    // 4. Process curated MIT extra icons from tools/icons/extra-icons/
    const extraDir = path.join(registryRoot, "tools/icons/extra-icons");
    const extraManifestPath = path.join(extraDir, "manifest.json");
    if (existsSync(extraManifestPath)) {
      const extraEntries = JSON.parse(readFileSync(extraManifestPath, "utf8")) as ExtraIconEntry[];
      for (const extra of extraEntries) {
        if (iconsBySlug.has(extra.slug)) {
          const existing = iconsBySlug.get(extra.slug)!;
          for (const a of extra.aliases ?? []) addUnique(existing.aliases, a);
          continue;
        }
        const rawColorSvg = readFileSync(path.join(extraDir, "svgs", extra.colorFile), "utf8");
        const rawMonoSvg = extra.monoFile
          ? readFileSync(path.join(extraDir, "svgs", extra.monoFile), "utf8")
          : undefined;
        const builtFour = buildFourVariants({
          slug: extra.slug,
          rawColorSvg,
          rawMonoSvg,
        });
        iconsBySlug.set(extra.slug, {
          slug: extra.slug,
          componentName: toComponentName(extra.slug),
          displayName: extra.displayName,
          category: extra.category,
          entityRefs: [],
          aliases: [...(extra.aliases ?? [])],
          license: extra.license,
          redistribution: "allowed",
          origin: "authorized_redrawn",
          source: extra.source,
          rightsUrl: extra.rightsUrl,
          lightContrast: builtFour.metrics.lightContrast,
          darkContrast: builtFour.metrics.darkContrast,
          usesCurrentColor: builtFour.metrics.usesCurrentColor,
          lowContrastLight: builtFour.metrics.lowContrastLight,
          lowContrastDark: builtFour.metrics.lowContrastDark,
          tileBackground: builtFour.tileBackground,
          tileForegroundHint: builtFour.tileForegroundHint,
          svgs: builtFour.svgs,
          digests: builtFour.digests,
        });
      }
    }

    // 5. Ensure all key vendors (including extra orgs/brands) exist in vendorsBySlug and link iconSlug
    const extraVendorSeeds: Array<{
      slug: string;
      displayName: string;
      iconSlug?: string;
      aliases?: string[];
    }> = [
      {
        slug: "google",
        displayName: "Google",
        iconSlug: "google",
        aliases: ["google-ai", "google-deepmind"],
      },
      {
        slug: "alibaba",
        displayName: "Alibaba",
        iconSlug: "alibaba",
        aliases: ["qwen", "alibaba-cn", "wan-ai", "thenlper"],
      },
      {
        slug: "tencent",
        displayName: "Tencent",
        iconSlug: "tencent",
        aliases: ["tencent-hunyuan"],
      },
      {
        slug: "amazon",
        displayName: "Amazon",
        iconSlug: "aws",
        aliases: ["aws", "amazon-bedrock"],
      },
      {
        slug: "unbiased",
        displayName: "Unbiased (UnionAlpha)",
        iconSlug: "unionalpha",
        aliases: ["unionalpha", "union-alpha"],
      },
      {
        slug: "taichu",
        displayName: "Taichu (CASIA)",
        iconSlug: "aimass",
        aliases: ["aimass", "zidongtaichu"],
      },
      { slug: "eu-jev", displayName: "Eu Jev (TypeSafe)", iconSlug: "typesafe", aliases: [] },
      {
        slug: "antgroup",
        displayName: "Ant Group",
        iconSlug: "antgroup",
        aliases: ["ant-group", "bailing", "ant"],
      },
      {
        slug: "deepcogito",
        displayName: "Deep Cogito",
        iconSlug: "deepcogito",
        aliases: ["deep-cogito", "cogito"],
      },
      { slug: "ai360", displayName: "360 AI", iconSlug: "ai360", aliases: ["360", "360zhinao"] },
      { slug: "midjourney", displayName: "Midjourney", iconSlug: "midjourney", aliases: ["mj"] },
      { slug: "suno", displayName: "Suno", iconSlug: "suno" },
      { slug: "udio", displayName: "Udio", iconSlug: "udio" },
      { slug: "coqui", displayName: "Coqui", iconSlug: "coqui" },
      { slug: "haiper", displayName: "Haiper", iconSlug: "haiper" },
      { slug: "inflection", displayName: "Inflection AI", iconSlug: "inflection" },
      { slug: "myshell", displayName: "MyShell", iconSlug: "myshell" },
      { slug: "novelai", displayName: "NovelAI", iconSlug: "novelai" },
      { slug: "openchat", displayName: "OpenChat", iconSlug: "openchat" },
      { slug: "rwkv", displayName: "RWKV", iconSlug: "rwkv" },
      { slug: "xuanyuan", displayName: "XuanYuan", iconSlug: "xuanyuan" },
      { slug: "v0", displayName: "v0 (Vercel)", iconSlug: "v0" },
      { slug: "quiverai", displayName: "QuiverAI", aliases: ["quiver-ai"] },
      {
        slug: "cognitivecomputations",
        displayName: "Cognitive Computations",
        aliases: ["dolphin"],
      },
      {
        slug: "rednote-hilab",
        displayName: "RedNote HiLab",
        iconSlug: "dotsstudio",
        aliases: ["dots-studio", "dotsstudio"],
      },
      {
        slug: "huggingface",
        displayName: "Hugging Face",
        iconSlug: "huggingface",
        aliases: ["hugging-face", "hf"],
      },
      { slug: "writer", displayName: "Writer" },
      { slug: "sarvam", displayName: "Sarvam AI", aliases: ["sarvamai"] },
      { slug: "swiss-ai", displayName: "Swiss AI" },
      { slug: "g42", displayName: "G42" },
      { slug: "teknium", displayName: "Teknium" },
      { slug: "thinkingmachines", displayName: "Thinking Machines Lab" },
      { slug: "menlo", displayName: "Menlo Research" },
      { slug: "twelvelabs", displayName: "TwelveLabs" },
    ];
    for (const seed of extraVendorSeeds) {
      const existing = vendorsBySlug.get(seed.slug);
      if (!existing) {
        vendorsBySlug.set(seed.slug, {
          slug: seed.slug,
          displayName: seed.displayName,
          iconSlug: seed.iconSlug ?? (iconsBySlug.has(seed.slug) ? seed.slug : null),
          aliases: [...(seed.aliases ?? [])],
        });
      } else {
        if (seed.iconSlug && iconsBySlug.has(seed.iconSlug)) {
          existing.iconSlug = seed.iconSlug;
        }
        for (const a of seed.aliases ?? []) addUnique(existing.aliases, a);
      }
    }

    // Link every vendor to its canonical iconSlug if available
    for (const vendor of vendorsBySlug.values()) {
      if (vendor.iconSlug && iconsBySlug.has(vendor.iconSlug)) continue;
      const mapped = VENDOR_DEFAULT_ICON[vendor.slug];
      if (mapped && iconsBySlug.has(mapped)) {
        vendor.iconSlug = mapped;
      } else if (iconsBySlug.has(vendor.slug)) {
        vendor.iconSlug = vendor.slug;
      } else {
        vendor.iconSlug = null;
      }
    }

    // 6. Verify ZERO duplicate SVG element IDs & ZERO invalid/duplicate component names
    const globalSvgIds = new Map<string, string>();
    const usedComponentNames = new Map<string, string>();
    const sortedIcons = [...iconsBySlug.values()].sort((a, b) => a.slug.localeCompare(b.slug));

    for (const icon of sortedIcons) {
      if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(icon.componentName)) {
        throw new Error(`Invalid component identifier "${icon.componentName}" for "${icon.slug}"`);
      }
      const prevComp = usedComponentNames.get(icon.componentName);
      if (prevComp) {
        throw new Error(
          `Duplicate component name "${icon.componentName}" for "${prevComp}" and "${icon.slug}"`,
        );
      }
      usedComponentNames.set(icon.componentName, icon.slug);

      for (const variant of ["color", "mono", "square-bg", "circle-bg"] as const) {
        const ids = extractSvgIds(icon.svgs[variant]);
        for (const id of ids) {
          const owner = `${icon.slug}:${variant}`;
          const prev = globalSvgIds.get(id);
          if (prev && prev !== owner) {
            throw new Error(`Duplicate SVG DOM id "${id}" in "${prev}" and "${owner}"`);
          }
          globalSvgIds.set(id, owner);
        }
      }
    }

    // 7. Extract registry models + bindings for 100% accurate registry-backed lookup
    const AMBIGUOUS_BARE_KEYS = new Set([
      "flux",
      "spark",
      "nova",
      "muse",
      "ling",
      "command",
      "solar",
      "mercury",
      "pro",
      "lite",
      "base",
      "chat",
      "mini",
      "flash",
      "default",
      "auto",
      "turbo",
      "preview",
    ]);
    const exactModels = new Map<string, string>();
    const bareKeyOwners = new Map<string, Set<string>>();
    const modelFiles = collectFilesRecursive(path.join(registryRoot, "models"), "model.jsonc");
    const modelToVendor = new Map<string, { v: string; f?: string }>();
    const modelEntries: Array<{
      nsFromId: string;
      localModelSlug: string;
      aliases: string[];
      entry: { v: string; f?: string };
    }> = [];

    const modelsRoot = path.join(registryRoot, "models");
    for (const mf of modelFiles) {
      const m = readJsoncSafe<{
        name?: string;
        family?: string;
        publisher?: string;
        aliases?: string[];
      }>(mf);
      if (!m) continue;
      const relModelDir = path.relative(modelsRoot, path.dirname(mf)).split(path.sep);
      if (relModelDir.length < 2) continue;
      const nsFromId = relModelDir[0]!;
      const localModelSlug = relModelDir.slice(1).join("/");
      const modelId = `model:${nsFromId}/${localModelSlug}`;
      const orgRef = m.publisher ?? "";
      const vendorSlug =
        ORG_TO_VENDOR_SLUG[orgRef] ??
        (orgRef.startsWith("org:") ? orgRef.replace(/^org:/, "").split("/")[1] : undefined) ??
        nsFromId;
      const familyRef = m.family ?? undefined;
      const familyHasSubbrand = familyRef ? Boolean(ENTITY_SLUG_OVERRIDES[familyRef]) : false;
      const familySlug =
        familyHasSubbrand && familyRef ? familyRef.replace(/^family:/, "") : undefined;
      const entry = familySlug ? { v: vendorSlug, f: familySlug } : { v: vendorSlug };

      modelToVendor.set(modelId, entry);
      modelEntries.push({
        nsFromId,
        localModelSlug,
        aliases: m.aliases ?? [],
        entry,
      });

      const bareKey = normalizeLookupKey(localModelSlug);
      if (bareKey) {
        let owners = bareKeyOwners.get(bareKey);
        if (!owners) {
          owners = new Set();
          bareKeyOwners.set(bareKey, owners);
        }
        owners.add(vendorSlug);
      }
    }

    const encodeModelEntry = (entry: { v: string; f?: string }): string =>
      entry.f ? `${entry.v}|${entry.f}` : entry.v;

    for (const item of modelEntries) {
      const encoded = encodeModelEntry(item.entry);
      const bareKey = normalizeLookupKey(item.localModelSlug);
      const fullKey = normalizeLookupKey(`${item.nsFromId}/${item.localModelSlug}`);
      // Only store namespaced key when namespace != vendorSlug or family has a subbrand icon
      if (item.nsFromId !== item.entry.v || item.entry.f) {
        if (!exactModels.has(fullKey)) exactModels.set(fullKey, encoded);
      }
      // Only store bare key when unambiguous across all registry vendors
      if (
        bareKey &&
        !AMBIGUOUS_BARE_KEYS.has(bareKey) &&
        (bareKeyOwners.get(bareKey)?.size ?? 0) === 1 &&
        !exactModels.has(bareKey)
      ) {
        exactModels.set(bareKey, encoded);
      }
      for (const alias of item.aliases) {
        const ak = normalizeLookupKey(alias);
        if (ak && !AMBIGUOUS_BARE_KEYS.has(ak) && !exactModels.has(ak)) {
          exactModels.set(ak, encoded);
        }
      }
    }

    // Read all provider bindings (callId -> target model -> vendor)
    const bindingFiles = collectFilesRecursive(
      path.join(registryRoot, "providers"),
      ".jsonc",
    ).filter((f) => f.includes(`${path.sep}bindings${path.sep}`));
    let bindingCount = 0;
    for (const bf of bindingFiles) {
      const b = readJsoncSafe<{ callId?: string; target?: string }>(bf);
      if (!b?.callId || !b.target) continue;
      bindingCount++;
      const targetInfo = modelToVendor.get(b.target);
      if (!targetInfo) continue;
      const ck = normalizeLookupKey(b.callId);
      if (!ck || AMBIGUOUS_BARE_KEYS.has(ck)) continue;
      // Skip trivial self-prefixed keys like `openai/gpt-4o` when no subbrand family override
      const slash = ck.indexOf("/");
      if (
        slash > 0 &&
        ck.indexOf("/", slash + 1) === -1 &&
        ck.slice(0, slash) === targetInfo.v &&
        !targetInfo.f
      ) {
        continue;
      }
      if (!exactModels.has(ck)) {
        exactModels.set(ck, encodeModelEntry(targetInfo));
      }
    }

    // 8. Build deterministic alias tables
    const iconAliases: Record<string, string> = {};
    const setIconAlias = (key: string, slug: string) => {
      const k = normalizeLookupKey(key);
      if (!k || k === slug) return;
      if (!(k in iconAliases)) {
        iconAliases[k] = slug;
      }
    };

    for (const icon of sortedIcons) {
      for (const ref of icon.entityRefs) {
        setIconAlias(ref, icon.slug);
      }
      for (const alias of icon.aliases) {
        setIconAlias(alias, icon.slug);
      }
      setIconAlias(icon.displayName, icon.slug);
    }
    for (const [vendorSlug, iconSlug] of Object.entries(VENDOR_DEFAULT_ICON)) {
      if (iconsBySlug.has(iconSlug)) {
        setIconAlias(vendorSlug, iconSlug);
      }
    }
    // Map common provider/org aliases cleanly
    const extraIconAliases: Record<string, string> = {
      "org:google/google": "google",
      "org:alibaba/alibaba": "alibaba",
      "org:tencent/tencent": "tencent",
      "org:amazon/amazon": "aws",
      "org:bytedance/bytedance": "bytedance",
      "provider:microsoft/azure": "azure",
      "provider:vercel/ai-gateway": "vercel",
      "provider:github/models": "github",
      "provider:openrouter/openrouter": "openrouter",
      "provider:together/together-api": "together",
      "provider:fireworks/fireworks-api": "fireworks",
      "provider:deepinfra/deepinfra": "deepinfra",
      "provider:groq/groq": "groq",
      "provider:cerebras/cerebras-inference": "cerebras",
      "provider:sambanova/sambacloud": "sambanova",
      "provider:nebius/token-factory": "nebius",
      "provider:novita/novita": "novita",
      "provider:ppio/ppio": "ppio",
      "provider:aihubmix/aihubmix": "aihubmix",
      "provider:fal/fal-ai": "fal",
      "provider:deepseek/api": "deepseek",
      "provider:openai/openai": "openai",
      "provider:cohere/cohere-api": "cohere",
      "provider:mistral/mistral-api": "mistral",
      "provider:perplexity/perplexity-api": "perplexity",
      "provider:stability/platform": "stability",
      "provider:databricks/mosaic-ai": "databricks",
      "provider:snowflake/cortex": "snowflake",
      "provider:deepgram/deepgram-api": "deepgram",
      "provider:cartesia/cartesia-api": "cartesia",
      "provider:elevenlabs/eleven-api": "elevenlabs",
      "provider:bfl/bfl-api": "bfl",
      "provider:typesafe/typesafe-api": "typesafe",
    };
    for (const [k, v] of Object.entries(extraIconAliases)) {
      if (iconsBySlug.has(v)) setIconAlias(k, v);
    }

    const vendorAliases: Record<string, string> = {};
    const setVendorAlias = (key: string, slug: string) => {
      const k = normalizeLookupKey(key);
      if (!k || k === slug) return;
      if (!(k in vendorAliases)) {
        vendorAliases[k] = slug;
      }
    };
    for (const v of [...vendorsBySlug.values()].sort((a, b) => a.slug.localeCompare(b.slug))) {
      if (v.orgRef) setVendorAlias(v.orgRef, v.slug);
      for (const a of v.aliases) setVendorAlias(a, v.slug);
    }
    const explicitVendorAliases: Record<string, string> = {
      moonshotai: "moonshot",
      "moonshot-ai": "moonshot",
      "moonshotai-cn": "moonshot",
      zhipuai: "zhipu",
      "zhipu-ai": "zhipu",
      "z-ai": "zhipu",
      zai: "zhipu",
      "zai-org": "zhipu",
      thudm: "zhipu",
      bigmodel: "zhipu",
      mistralai: "mistral",
      "mistral-ai": "mistral",
      "x-ai": "xai",
      spacexai: "xai",
      "meta-llama": "meta",
      llama: "meta",
      facebook: "meta",
      "deepseek-ai": "deepseek",
      "black-forest-labs": "bfl",
      "bytedance-seed": "bytedance",
      volcengine: "bytedance",
      byteplus: "bytedance",
      doubao: "bytedance",
      seed: "bytedance",
      seedance: "bytedance",
      qwen: "alibaba",
      "alibaba-cn": "alibaba",
      "wan-ai": "alibaba",
      thenlper: "alibaba",
      "google-vertex": "google",
      "google-deepmind": "google",
      "amazon-bedrock": "amazon",
      aws: "amazon",
      minimaxai: "minimax",
      "minimax-cn": "minimax",
      "stepfun-ai": "stepfun",
      xiaomimimo: "xiaomi",
      mimo: "xiaomi",
      "zero-one-ai": "01-ai",
      zeroone: "01-ai",
      "ibm-granite": "ibm",
      stabilityai: "stability",
      "stability-ai": "stability",
      paddlepaddle: "baidu",
      wenxin: "baidu",
      hunyuan: "tencent",
      "ascend-tribe": "huawei",
      "lgai-exaone": "lg-ai",
      lg: "lg-ai",
      "typesafe-ai": "typesafe",
      typesafeai: "typesafe",
      "sakana-ai": "sakana",
      voyage: "voyageai",
      mongodb: "voyageai",
      liquidai: "liquid",
      rekaai: "reka",
      sarvamai: "sarvam",
      kuaishou: "kwaipilot",
      kwaivgi: "kling",
      longcat: "meituan",
      "arcee-ai": "arcee",
      "fish-audio": "fishaudio",
      alephalpha: "aleph-alpha",
      aion: "aion-labs",
      unionalpha: "unbiased",
      "union-alpha": "unbiased",
      aimass: "taichu",
      briaai: "bria",
      essentialai: "essential",
      topazlabs: "topaz",
      tripo: "tripo3d",
      "quiver-ai": "quiverai",
      bailing: "antgroup",
      "ant-ling": "inclusionai",
      "360": "ai360",
      "360zhinao": "ai360",
      dolphin: "cognitivecomputations",
      "dots-studio": "rednote-hilab",
      dotsstudio: "rednote-hilab",
      "sapiens-ai": "agnes-ai",
      agnes: "agnes-ai",
      "all-hands": "openhands",
      bilibili: "indexteam",
    };
    for (const [k, v] of Object.entries(explicitVendorAliases)) {
      setVendorAlias(k, v);
    }

    // 9. Write static SVG assets cleanly (pruning stale deleted icon files without touching unrelated dirs)
    const svgRoot = path.join(outDir, "svg");
    const expectedSvgFiles = new Set(sortedIcons.map((icon) => `${icon.slug}.svg`));
    let staleFilesRemoved = 0;

    for (const variant of ["color", "mono", "square-bg", "circle-bg"] as const) {
      const variantDir = path.join(svgRoot, variant);
      staleFilesRemoved += removeStaleEntries(variantDir, expectedSvgFiles);
      mkdirSync(variantDir, { recursive: true });
    }

    for (const icon of sortedIcons) {
      for (const variant of ["color", "mono", "square-bg", "circle-bg"] as const) {
        writeFileSync(
          path.join(svgRoot, variant, `${icon.slug}.svg`),
          `${icon.svgs[variant]}\n`,
          "utf8",
        );
      }
    }

    // 10. Write svg/manifest.json
    const categoryCounts: Record<ExportIconCategory, number> = {
      org: 0,
      provider: 0,
      subbrand: 0,
      client: 0,
    };
    let lowContrastLightCount = 0;
    let lowContrastDarkCount = 0;
    let currentColorCount = 0;

    for (const icon of sortedIcons) {
      categoryCounts[icon.category]++;
      if (icon.lowContrastLight) lowContrastLightCount++;
      if (icon.lowContrastDark) lowContrastDarkCount++;
      if (icon.usesCurrentColor) currentColorCount++;
    }

    const manifestPayload = {
      schemaVersion: "1.0.0",
      packageName: "@cch-hq/model-icons",
      packageVersion: effectiveVersion,
      iconCount: sortedIcons.length,
      variantCount: sortedIcons.length * 4,
      variants: ["color", "mono", "square-bg", "circle-bg"],
      countsByCategory: categoryCounts,
      contrastStats: {
        usesCurrentColor: currentColorCount,
        lowContrastLight: lowContrastLightCount,
        lowContrastDark: lowContrastDarkCount,
      },
      registryStats: {
        modelsIndexed: modelToVendor.size,
        bindingsIndexed: bindingCount,
        exactLookupEntries: exactModels.size,
        vendorsIndexed: vendorsBySlug.size,
      },
      icons: sortedIcons.map((i) => ({
        slug: i.slug,
        componentName: i.componentName,
        displayName: i.displayName,
        category: i.category,
        entityRefs: i.entityRefs,
        aliases: i.aliases,
        license: i.license,
        redistribution: i.redistribution,
        origin: i.origin,
        source: i.source,
        rightsUrl: i.rightsUrl,
        lightContrast: i.lightContrast,
        darkContrast: i.darkContrast,
        usesCurrentColor: i.usesCurrentColor,
        lowContrastLight: i.lowContrastLight,
        lowContrastDark: i.lowContrastDark,
        tileBackground: i.tileBackground,
        tileForegroundHint: i.tileForegroundHint,
        files: {
          color: `color/${i.slug}.svg`,
          mono: `mono/${i.slug}.svg`,
          "square-bg": `square-bg/${i.slug}.svg`,
          "circle-bg": `circle-bg/${i.slug}.svg`,
        },
        digests: i.digests,
      })),
    };
    writeFileSync(
      path.join(svgRoot, "manifest.json"),
      `${JSON.stringify(manifestPayload, null, 2)}\n`,
      "utf8",
    );

    // 11. Write src/generated/catalog-data.ts & src/generated/svg-data.ts
    const genDir = path.join(outDir, "src/generated");
    mkdirSync(genDir, { recursive: true });

    const sortedIconMetaMap: Record<string, Record<string, unknown>> = {};
    for (const i of sortedIcons) {
      sortedIconMetaMap[i.slug] = {
        slug: i.slug,
        componentName: i.componentName,
        displayName: i.displayName,
        category: i.category,
        entityRefs: i.entityRefs,
        aliases: i.aliases,
        license: i.license,
        redistribution: i.redistribution,
        origin: i.origin,
        source: i.source,
        rightsUrl: i.rightsUrl,
        lightContrast: i.lightContrast,
        darkContrast: i.darkContrast,
        usesCurrentColor: i.usesCurrentColor,
        lowContrastLight: i.lowContrastLight,
        lowContrastDark: i.lowContrastDark,
        tileBackground: i.tileBackground,
        tileForegroundHint: i.tileForegroundHint,
      };
    }

    const sortedVendorMap: Record<string, VendorRecord> = {};
    for (const v of [...vendorsBySlug.values()].sort((a, b) => a.slug.localeCompare(b.slug))) {
      sortedVendorMap[v.slug] = v;
    }

    const sortedComplianceMap: Record<string, ComplianceRecord> = {};
    for (const [k, v] of [...complianceByRef.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      sortedComplianceMap[k] = v;
    }

    const sortedIconAliases = Object.fromEntries(
      Object.entries(iconAliases).sort((a, b) => a[0].localeCompare(b[0])),
    );
    const sortedVendorAliases = Object.fromEntries(
      Object.entries(vendorAliases).sort((a, b) => a[0].localeCompare(b[0])),
    );
    const sortedExactModels = Object.fromEntries(
      [...exactModels.entries()].sort((a, b) => a[0].localeCompare(b[0])),
    );

    const catalogTs = `// AUTO-GENERATED by model-registry/tools/icons/export-package.ts — DO NOT EDIT BY HAND.
import type { IconMeta, VendorInfo } from "../types.js";

export interface NonAllowedComplianceEntry {
  ref: string;
  slug: string;
  displayName: string;
  allowed: boolean;
  redistribution: string;
  license: string | null;
  rightsUrl: string | null;
  origin: string | null;
  source: string | null;
}

export const ICON_SLUGS: readonly string[] = ${JSON.stringify(sortedIcons.map((i) => i.slug))};

export const ICONS_BY_SLUG: Readonly<Record<string, IconMeta>> = ${JSON.stringify(sortedIconMetaMap, null, 2)};

export const VENDORS_BY_SLUG: Readonly<Record<string, VendorInfo>> = ${JSON.stringify(sortedVendorMap, null, 2)};

export const COMPLIANCE_BY_REF: Readonly<Record<string, NonAllowedComplianceEntry>> = ${JSON.stringify(sortedComplianceMap, null, 2)};

export const ICON_ALIASES: Readonly<Record<string, string>> = ${JSON.stringify(sortedIconAliases, null, 2)};

export const VENDOR_ALIASES: Readonly<Record<string, string>> = ${JSON.stringify(sortedVendorAliases, null, 2)};

export const REGISTRY_EXACT_MODELS: Readonly<Record<string, string>> = ${JSON.stringify(sortedExactModels)};
`;
    writeFileSync(path.join(genDir, "catalog-data.ts"), catalogTs, "utf8");

    const svgDataObj: Record<string, BuiltIconRecord["svgs"]> = {};
    for (const i of sortedIcons) {
      svgDataObj[i.slug] = i.svgs;
    }
    const svgDataTs = `// AUTO-GENERATED by model-registry/tools/icons/export-package.ts — DO NOT EDIT BY HAND.
import type { IconVariant } from "../types.js";

export const SVG_DATA: Readonly<Record<string, Readonly<Record<IconVariant, string>>>> = ${JSON.stringify(svgDataObj)};
`;
    writeFileSync(path.join(genDir, "svg-data.ts"), svgDataTs, "utf8");

    // 12. Generate individual per-icon tree-shakeable React compound components in src/icons/
    const iconsOutDir = path.join(outDir, "src/icons");
    const expectedIconModules = new Set<string>([
      "index.ts",
      ...sortedIcons.map((icon) => `${icon.slug}.ts`),
    ]);
    staleFilesRemoved += removeStaleEntries(iconsOutDir, expectedIconModules);
    mkdirSync(iconsOutDir, { recursive: true });

    const barrelLines: string[] = [
      "// AUTO-GENERATED by model-registry/tools/icons/export-package.ts — DO NOT EDIT BY HAND.",
    ];

    for (const icon of sortedIcons) {
      const metaJson = JSON.stringify(sortedIconMetaMap[icon.slug]);
      const svgsJson = JSON.stringify(icon.svgs);
      const iconModule = `// AUTO-GENERATED by model-registry/tools/icons/export-package.ts — DO NOT EDIT BY HAND.
import { createCompoundIcon } from "../react/create-icon.js";
import type { CompoundIconComponent, IconMeta, IconVariant } from "../types.js";

const META: IconMeta = ${metaJson};
const SVGS: Readonly<Record<IconVariant, string>> = ${svgsJson};

export const ${icon.componentName}: CompoundIconComponent = createCompoundIcon(META, SVGS);
export default ${icon.componentName};
`;
      writeFileSync(path.join(iconsOutDir, `${icon.slug}.ts`), iconModule, "utf8");
      barrelLines.push(`export { ${icon.componentName} } from "./${icon.slug}.js";`);
    }

    // Export ergonomic PascalCase aliases (skipping any that already collide with primary names)
    for (const [aliasName, targetSlug] of Object.entries(COMPONENT_EXPORT_ALIASES).sort((a, b) =>
      a[0].localeCompare(b[0]),
    )) {
      const target = iconsBySlug.get(targetSlug);
      if (!target) continue;
      if (usedComponentNames.has(aliasName)) continue;
      barrelLines.push(
        `export { ${target.componentName} as ${aliasName} } from "./${target.slug}.js";`,
      );
    }

    writeFileSync(path.join(iconsOutDir, "index.ts"), `${barrelLines.join("\n")}\n`, "utf8");

    // 13. In sync / existing-repo mode, only synchronize package.json "exports" icon subpaths if needed
    const pkgSync = syncMode
      ? syncPackageJsonExports(
          outDir,
          sortedIcons.map((i) => i.slug),
        )
      : { updated: false, preservedVersion: null };

    if (!options.silent) {
      console.log(
        `icons:package out=${outDir} mode=${syncMode ? "sync" : "export"} version=${effectiveVersion} ` +
          `icons=${sortedIcons.length} variants=${sortedIcons.length * 4} ` +
          `(org=${categoryCounts.org} provider=${categoryCounts.provider} subbrand=${categoryCounts.subbrand} client=${categoryCounts.client}) ` +
          `contrast(currentColor=${currentColorCount} lowLight=${lowContrastLightCount} lowDark=${lowContrastDarkCount}) ` +
          `registry(models=${modelToVendor.size} bindings=${bindingCount} exact=${exactModels.size} vendors=${vendorsBySlug.size}) ` +
          `staleRemoved=${staleFilesRemoved} pkgExportsUpdated=${pkgSync.updated}`,
      );
    }

    return {
      outDir,
      version: effectiveVersion,
      syncMode,
      iconCount: sortedIcons.length,
      variantCount: sortedIcons.length * 4,
      countsByCategory: categoryCounts,
      packageJsonUpdated: pkgSync.updated,
      staleFilesRemoved,
    };
  } finally {
    rmSync(tmpOut, { recursive: true, force: true });
  }
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  await exportModelIconsPackage(args);
}

if (import.meta.main) {
  await main();
}
