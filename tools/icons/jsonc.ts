import {
  getNodeValue,
  type Node,
  type ParseError,
  parseTree,
  printParseErrorCode,
} from "jsonc-parser";
import type {
  IconMetadata,
  IconModification,
  IconOrigin,
  IconRecipe,
  IconRedistribution,
  IconTheme,
  IconViolation,
} from "./types.ts";

const REDISTRIBUTION_VALUES = new Set<IconRedistribution>([
  "allowed",
  "attributed",
  "originalOnly",
  "linkOnly",
  "pending",
]);

const MODIFICATION_VALUES = new Set<IconModification>([
  "allowed",
  "colorOnly",
  "layoutOnly",
  "prohibited",
  "pending",
]);

const ORIGIN_VALUES = new Set<IconOrigin>(["official", "authorized_redrawn", "derived"]);

const THEME_VALUES = new Set<IconTheme>(["light", "dark", "any"]);

const ALLOWED_ICON_META_KEYS = new Set([
  "variant",
  "source",
  "rightsUrl",
  "redistribution",
  "modification",
  "origin",
  "file",
  "digest",
  "viewBox",
  "themes",
  "fallback",
  "recipe",
  "license",
  "evidence",
  "notes",
]);

const ALLOWED_RECIPE_KEYS = new Set([
  "sourceVariant",
  "inputDigest",
  "recipeVersion",
  "canvas",
  "background",
  "scale",
  "offsetX",
  "offsetY",
  "cornerRadius",
  "monoColor",
  "paddingRatio",
]);

const SHA256_RE = /^sha256:[0-9a-f]{64}$/;
const VARIANT_NAME_RE = /^[a-z0-9][a-z0-9-]*$/;
const FALLBACK_REF_RE =
  /^(org|family|model|provider|benchmark|resource):[a-z0-9][a-z0-9._/-]*(?:#icons\/[a-z0-9][a-z0-9-]*)?$/;
const NUMBER_TOKEN_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
const DECIMAL_STRING_RE = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/;

function parseRecipeNumeric(val: unknown): number | undefined {
  if (typeof val === "number" && Number.isFinite(val)) {
    return val;
  }
  if (typeof val === "string" && DECIMAL_STRING_RE.test(val)) {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

export function offsetToLineCol(text: string, offset: number): { line: number; column: number } {
  let line = 1;
  let column = 1;
  const clamped = Math.max(0, Math.min(offset, text.length));
  for (let i = 0; i < clamped; i++) {
    if (text.charCodeAt(i) === 10) {
      line++;
      column = 1;
    } else {
      column++;
    }
  }
  return { line, column };
}

function checkDuplicateKeys(
  node: Node,
  raw: string,
  pointer: string,
  filePath: string | undefined,
  violations: IconViolation[],
): void {
  if (node.type === "object" && node.children) {
    const seen = new Set<string>();
    for (const prop of node.children) {
      if (prop.type !== "property" || !prop.children || prop.children.length < 2) {
        continue;
      }
      const keyNode = prop.children[0];
      const valNode = prop.children[1];
      if (!keyNode || !valNode) {
        continue;
      }
      const key = String(keyNode.value);
      const childPointer = `${pointer}/${key.replace(/~/g, "~0").replace(/\//g, "~1")}`;
      if (seen.has(key)) {
        const pos = offsetToLineCol(raw, keyNode.offset);
        violations.push({
          code: "JSONC_DUPLICATE_KEY",
          severity: "error",
          file: filePath,
          line: pos.line,
          column: pos.column,
          message: `Duplicate key "${key}" at ${childPointer}`,
          fix: `Remove or merge the duplicate "${key}" property.`,
        });
      } else {
        seen.add(key);
      }
      checkDuplicateKeys(valNode, raw, childPointer, filePath, violations);
    }
  } else if (node.type === "array" && node.children) {
    for (let i = 0; i < node.children.length; i++) {
      const child = node.children[i];
      if (child) {
        checkDuplicateKeys(child, raw, `${pointer}/${i}`, filePath, violations);
      }
    }
  }
}

export function parseStrictJsonc<T = unknown>(
  raw: string,
  filePath?: string,
): { value?: T; violations: IconViolation[] } {
  const errors: ParseError[] = [];
  const root = parseTree(raw, errors, {
    allowTrailingComma: false,
    disallowComments: false,
  });

  const violations: IconViolation[] = [];

  for (const err of errors) {
    const pos = offsetToLineCol(raw, err.offset);
    violations.push({
      code: "JSONC_PARSE_ERROR",
      severity: "error",
      file: filePath,
      line: pos.line,
      column: pos.column,
      message: `JSONC syntax error (${printParseErrorCode(err.error)}) at ${pos.line}:${pos.column}`,
      fix: "Fix JSONC syntax and ensure no trailing commas are used.",
    });
  }

  if (!root) {
    if (violations.length === 0) {
      violations.push({
        code: "JSONC_EMPTY",
        severity: "error",
        file: filePath,
        line: 1,
        column: 1,
        message: "JSONC document is empty.",
      });
    }
    return { violations };
  }

  checkDuplicateKeys(root, raw, "", filePath, violations);

  if (violations.length > 0) {
    return { violations };
  }

  return {
    value: getNodeValue(root) as T,
    violations: [],
  };
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isValidHttpsUrl(v: unknown): v is string {
  if (typeof v !== "string" || v.length === 0) return false;
  try {
    const u = new URL(v);
    return u.protocol === "https:";
  } catch {
    return false;
  }
}

function isValidViewBoxString(v: string): boolean {
  const parts = v.trim().split(/[\s,]+/);
  if (parts.length !== 4) return false;
  const nums: number[] = [];
  for (const part of parts) {
    if (!NUMBER_TOKEN_RE.test(part)) return false;
    const n = Number(part);
    if (!Number.isFinite(n)) return false;
    nums.push(n);
  }
  const width = nums[2];
  const height = nums[3];
  return width !== undefined && height !== undefined && width > 0 && height > 0;
}

export function validateIconMetadata(
  raw: unknown,
  expectedVariant: string,
  context: { entityId: string; filePath: string },
): { metadata?: IconMetadata; violations: IconViolation[] } {
  const violations: IconViolation[] = [];
  const pushErr = (code: string, message: string, fix?: string) => {
    violations.push({
      code,
      severity: "error",
      entityId: context.entityId,
      variant: expectedVariant,
      file: context.filePath,
      message,
      fix,
    });
  };

  if (!isPlainObject(raw)) {
    pushErr("ICON_META_INVALID_ROOT", "Icon metadata must be a JSON object.");
    return { violations };
  }

  for (const key of Object.keys(raw)) {
    if (!ALLOWED_ICON_META_KEYS.has(key)) {
      pushErr(
        "ICON_META_UNKNOWN_KEY",
        `Unknown key "${key}" in icon metadata.`,
        `Remove unsupported key "${key}".`,
      );
    }
  }

  if (typeof raw.variant !== "string" || !VARIANT_NAME_RE.test(raw.variant)) {
    pushErr(
      "ICON_META_INVALID_VARIANT",
      `Field "variant" must be a lowercase kebab-case identifier (got ${JSON.stringify(raw.variant)}).`,
    );
  } else if (raw.variant !== expectedVariant) {
    pushErr(
      "ICON_META_VARIANT_MISMATCH",
      `Metadata "variant" ("${raw.variant}") does not match filename "${expectedVariant}.jsonc".`,
      `Set "variant": "${expectedVariant}" or rename the file.`,
    );
  }

  if (!isValidHttpsUrl(raw.source)) {
    pushErr("ICON_META_INVALID_SOURCE", `Field "source" must be a valid https:// URL.`);
  }

  if (!isValidHttpsUrl(raw.rightsUrl)) {
    pushErr("ICON_META_INVALID_RIGHTS_URL", `Field "rightsUrl" must be a valid https:// URL.`);
  }

  if (
    typeof raw.redistribution !== "string" ||
    !REDISTRIBUTION_VALUES.has(raw.redistribution as IconRedistribution)
  ) {
    pushErr(
      "ICON_META_INVALID_REDISTRIBUTION",
      `Field "redistribution" must be one of: allowed, attributed, originalOnly, linkOnly, pending.`,
    );
  }

  if (
    typeof raw.modification !== "string" ||
    !MODIFICATION_VALUES.has(raw.modification as IconModification)
  ) {
    pushErr(
      "ICON_META_INVALID_MODIFICATION",
      `Field "modification" must be one of: allowed, colorOnly, layoutOnly, prohibited, pending.`,
    );
  }

  if (typeof raw.origin !== "string" || !ORIGIN_VALUES.has(raw.origin as IconOrigin)) {
    pushErr(
      "ICON_META_INVALID_ORIGIN",
      `Field "origin" must be one of: official, authorized_redrawn, derived.`,
    );
  }

  if (raw.file !== undefined) {
    if (
      typeof raw.file !== "string" ||
      raw.file.length === 0 ||
      raw.file.includes("/") ||
      raw.file.includes("\\") ||
      raw.file.includes("..") ||
      !raw.file.endsWith(".svg")
    ) {
      pushErr(
        "ICON_META_INVALID_FILE",
        `Field "file" must be a sibling .svg filename without path separators (got ${JSON.stringify(raw.file)}).`,
      );
    }
  }

  if (raw.digest !== undefined) {
    if (typeof raw.digest !== "string" || !SHA256_RE.test(raw.digest)) {
      pushErr(
        "ICON_META_INVALID_DIGEST",
        `Field "digest" must match "sha256:<64-hex>" (got ${JSON.stringify(raw.digest)}).`,
      );
    }
  }

  if (raw.viewBox !== undefined) {
    if (typeof raw.viewBox !== "string" || !isValidViewBoxString(raw.viewBox)) {
      pushErr(
        "ICON_META_INVALID_VIEWBOX",
        `Field "viewBox" must have 4 finite numbers with positive width and height (got ${JSON.stringify(raw.viewBox)}).`,
      );
    }
  }

  if (!Array.isArray(raw.themes) || raw.themes.length === 0) {
    pushErr(
      "ICON_META_INVALID_THEMES",
      `Field "themes" must be a non-empty array of "light", "dark", or "any".`,
    );
  } else {
    const seenThemes = new Set<string>();
    for (const t of raw.themes) {
      if (typeof t !== "string" || !THEME_VALUES.has(t as IconTheme)) {
        pushErr(
          "ICON_META_INVALID_THEMES",
          `Invalid theme value ${JSON.stringify(t)}; allowed: "light", "dark", "any".`,
        );
      } else if (seenThemes.has(t)) {
        pushErr("ICON_META_DUPLICATE_THEME", `Duplicate theme "${t}" in "themes".`);
      } else {
        seenThemes.add(t);
      }
    }
  }

  if (raw.fallback !== undefined) {
    if (typeof raw.fallback !== "string" || !FALLBACK_REF_RE.test(raw.fallback)) {
      pushErr(
        "ICON_META_INVALID_FALLBACK",
        `Field "fallback" must be a valid entity/icon ref such as "org:acme/acme#icons/color" (got ${JSON.stringify(raw.fallback)}).`,
      );
    }
  }

  if (raw.license !== undefined && (typeof raw.license !== "string" || raw.license.length === 0)) {
    pushErr("ICON_META_INVALID_LICENSE", `Field "license" must be a non-empty string.`);
  }

  if (raw.evidence !== undefined && !isPlainObject(raw.evidence)) {
    pushErr("ICON_META_INVALID_EVIDENCE", `Field "evidence" must be an object.`);
  }

  if (raw.notes !== undefined && typeof raw.notes !== "string") {
    pushErr("ICON_META_INVALID_NOTES", `Field "notes" must be a string.`);
  }

  let validatedRecipe: IconRecipe | undefined;
  if (raw.recipe !== undefined) {
    if (!isPlainObject(raw.recipe)) {
      pushErr("ICON_RECIPE_INVALID", `Field "recipe" must be an object.`);
    } else {
      const r = raw.recipe;
      for (const rk of Object.keys(r)) {
        if (!ALLOWED_RECIPE_KEYS.has(rk)) {
          pushErr("ICON_RECIPE_UNKNOWN_KEY", `Unknown key "${rk}" in icon recipe.`);
        }
      }

      if (typeof r.sourceVariant !== "string" || !VARIANT_NAME_RE.test(r.sourceVariant)) {
        pushErr(
          "ICON_RECIPE_INVALID_SOURCE_VARIANT",
          `Recipe "sourceVariant" must be a valid variant identifier.`,
        );
      }
      if (
        r.inputDigest !== undefined &&
        (typeof r.inputDigest !== "string" || !SHA256_RE.test(r.inputDigest))
      ) {
        pushErr(
          "ICON_RECIPE_INVALID_INPUT_DIGEST",
          `Recipe "inputDigest" must match "sha256:<64-hex>".`,
        );
      }
      if (typeof r.recipeVersion !== "string" || r.recipeVersion.trim().length === 0) {
        pushErr(
          "ICON_RECIPE_INVALID_VERSION",
          `Recipe "recipeVersion" must be a non-empty string.`,
        );
      }
      if (typeof r.canvas !== "number" || !Number.isFinite(r.canvas) || r.canvas <= 0) {
        pushErr("ICON_RECIPE_INVALID_CANVAS", `Recipe "canvas" must be a finite positive number.`);
      }
      const scaleVal = parseRecipeNumeric(r.scale);
      if (scaleVal === undefined || scaleVal <= 0) {
        pushErr(
          "ICON_RECIPE_INVALID_SCALE",
          `Recipe "scale" must be a finite positive number or decimal string.`,
        );
      }
      const offsetXVal = r.offsetX === undefined ? undefined : parseRecipeNumeric(r.offsetX);
      if (r.offsetX !== undefined && offsetXVal === undefined) {
        pushErr(
          "ICON_RECIPE_INVALID_OFFSET",
          `Recipe "offsetX" must be a finite number or decimal string.`,
        );
      }
      const offsetYVal = r.offsetY === undefined ? undefined : parseRecipeNumeric(r.offsetY);
      if (r.offsetY !== undefined && offsetYVal === undefined) {
        pushErr(
          "ICON_RECIPE_INVALID_OFFSET",
          `Recipe "offsetY" must be a finite number or decimal string.`,
        );
      }
      const cornerRadiusVal =
        r.cornerRadius === undefined ? undefined : parseRecipeNumeric(r.cornerRadius);
      if (r.cornerRadius !== undefined && (cornerRadiusVal === undefined || cornerRadiusVal < 0)) {
        pushErr(
          "ICON_RECIPE_INVALID_CORNER_RADIUS",
          `Recipe "cornerRadius" must be a finite non-negative number or decimal string.`,
        );
      }
      if (
        r.background !== undefined &&
        (typeof r.background !== "string" || r.background.trim().length === 0)
      ) {
        pushErr(
          "ICON_RECIPE_INVALID_BACKGROUND",
          `Recipe "background" must be a non-empty CSS color string.`,
        );
      }
      if (
        r.monoColor !== undefined &&
        (typeof r.monoColor !== "string" || r.monoColor.trim().length === 0)
      ) {
        pushErr(
          "ICON_RECIPE_INVALID_MONO_COLOR",
          `Recipe "monoColor" must be a non-empty CSS color string or "currentColor".`,
        );
      }
      const paddingRatioVal =
        r.paddingRatio === undefined ? undefined : parseRecipeNumeric(r.paddingRatio);
      if (
        r.paddingRatio !== undefined &&
        (paddingRatioVal === undefined || paddingRatioVal < 0 || paddingRatioVal >= 0.5)
      ) {
        pushErr(
          "ICON_RECIPE_INVALID_PADDING",
          `Recipe "paddingRatio" must be a finite number or decimal string in [0, 0.5).`,
        );
      }

      if (violations.length === 0 && scaleVal !== undefined) {
        validatedRecipe = {
          sourceVariant: r.sourceVariant as string,
          inputDigest: r.inputDigest as string | undefined,
          recipeVersion: r.recipeVersion as string,
          canvas: r.canvas as number,
          background: r.background as string | undefined,
          scale: scaleVal,
          offsetX: offsetXVal,
          offsetY: offsetYVal,
          cornerRadius: cornerRadiusVal,
          monoColor: r.monoColor as string | undefined,
          paddingRatio: paddingRatioVal,
        };
      }
    }
  }

  if (violations.length > 0) {
    return { violations };
  }

  return {
    metadata: {
      variant: raw.variant as string,
      source: raw.source as string,
      rightsUrl: raw.rightsUrl as string,
      redistribution: raw.redistribution as IconRedistribution,
      modification: raw.modification as IconModification,
      origin: raw.origin as IconOrigin,
      file: raw.file as string | undefined,
      digest: raw.digest as string | undefined,
      viewBox: raw.viewBox as string | undefined,
      themes: raw.themes as IconTheme[],
      fallback: raw.fallback as string | undefined,
      recipe: validatedRecipe,
      license: raw.license as string | undefined,
      evidence: raw.evidence as Record<string, unknown> | undefined,
      notes: raw.notes as string | undefined,
    },
    violations: [],
  };
}
