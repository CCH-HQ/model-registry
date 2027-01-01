import { createHash } from "node:crypto";
import { XMLBuilder, XMLParser, XMLValidator } from "fast-xml-parser";
import type {
  IconTheme,
  IconViolation,
  RGBA,
  SvgVisualAnalysis,
  ViewBox,
  VisibilityReport,
} from "./types.ts";

export const STANDARD_LIGHT_BG = "#FFFFFF";
export const STANDARD_DARK_BG = "#0B0F17";
export const MIN_GRAPHICAL_CONTRAST = 3.0;

const LIGHT_BG_RGBA: RGBA = { r: 255, g: 255, b: 255, a: 1 };
const DARK_BG_RGBA: RGBA = { r: 11, g: 15, b: 23, a: 1 };
const CURRENT_COLOR_ON_LIGHT: RGBA = { r: 17, g: 24, b: 39, a: 1 }; // #111827
const CURRENT_COLOR_ON_DARK: RGBA = { r: 249, g: 250, b: 251, a: 1 }; // #F9FAFB

const FORBIDDEN_ELEMENTS = new Set([
  "script",
  "foreignobject",
  "iframe",
  "object",
  "embed",
  "audio",
  "video",
  "applet",
  "base",
  "link",
  "meta",
  "form",
  "input",
  "button",
  "textarea",
  "select",
  "canvas",
  "frame",
  "frameset",
  "handler",
  "listener",
  "feimage",
]);

/** Explicit safe static SVG element allowlist (Spec §9 / README strict XML allowlisting). */
const ALLOWED_SVG_ELEMENTS = new Set([
  // Structural & container elements
  "svg",
  "g",
  "defs",
  "symbol",
  "use",
  "switch",
  // Basic shapes & vector geometry
  "path",
  "circle",
  "ellipse",
  "rect",
  "line",
  "polyline",
  "polygon",
  // Paint servers, clipping, masking & markers
  "lineargradient",
  "radialgradient",
  "stop",
  "clippath",
  "mask",
  "pattern",
  "marker",
  // Descriptive & embedded style metadata
  "title",
  "desc",
  "metadata",
  "style",
  // Static vector text wordmarks
  "text",
  "tspan",
  "textpath",
  // Safe self-contained filter primitives (excluding feImage)
  "filter",
  "feblend",
  "fecolormatrix",
  "fecomponenttransfer",
  "fecomposite",
  "feconvolvematrix",
  "fediffuselighting",
  "fedisplacementmap",
  "fedistantlight",
  "fedropshadow",
  "feflood",
  "fefunca",
  "fefuncb",
  "fefuncg",
  "fefuncr",
  "fegaussianblur",
  "femerge",
  "femergenode",
  "femorphology",
  "feoffset",
  "fepointlight",
  "fespecularlighting",
  "fespotlight",
  "fetile",
  "feturbulence",
]);

const REF_ONLY_ATTRS = new Set([
  "href",
  "src",
  "action",
  "formaction",
  "poster",
  "data",
  "codebase",
]);

const URL_PRESENTATION_ATTRS = new Set([
  "fill",
  "stroke",
  "clip-path",
  "mask",
  "filter",
  "marker",
  "marker-start",
  "marker-mid",
  "marker-end",
  "cursor",
]);

const IDREF_LIST_ATTRS = new Set(["aria-labelledby", "aria-describedby", "headers"]);

const SHAPE_ELEMENTS = new Set([
  "path",
  "rect",
  "circle",
  "ellipse",
  "polygon",
  "polyline",
  "line",
  "text",
  "tspan",
]);

const NAMED_COLORS: Record<string, string> = {
  black: "#000000",
  white: "#ffffff",
  red: "#ff0000",
  green: "#008000",
  blue: "#0000ff",
  yellow: "#ffff00",
  cyan: "#00ffff",
  aqua: "#00ffff",
  magenta: "#ff00ff",
  fuchsia: "#ff00ff",
  gray: "#808080",
  grey: "#808080",
  silver: "#c0c0c0",
  maroon: "#800000",
  olive: "#808000",
  lime: "#00ff00",
  teal: "#008080",
  navy: "#000080",
  purple: "#800080",
  orange: "#ffa500",
  indigo: "#4b0082",
  violet: "#ee82ee",
  pink: "#ffc0cb",
  gold: "#ffd700",
  crimson: "#dc143c",
  coral: "#ff7f50",
  steelblue: "#4682b4",
  royalblue: "#4169e1",
  slategray: "#708090",
  slategrey: "#708090",
  darkgray: "#a9a9a9",
  darkgrey: "#a9a9a9",
  lightgray: "#d3d3d3",
  lightgrey: "#d3d3d3",
};

const NUMBER_TOKEN_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

export type OrderedXmlNode = Record<string, unknown>;

const xmlParser = new XMLParser({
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

const xmlBuilder = new XMLBuilder({
  preserveOrder: true,
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  suppressEmptyNode: true,
  processEntities: false,
  commentPropName: "#comment",
  cdataPropName: "#cdata",
});

export function normalizeLineEndings(text: string): string {
  return text.replace(/\r\n?/g, "\n");
}

export function computeAssetIdPrefix(entityId: string, variant: string): string {
  const hash = createHash("sha256")
    .update(`${entityId}#icons/${variant}`, "utf8")
    .digest("hex")
    .slice(0, 8);
  return `mr-${hash}-`;
}

export function computeSvgDigest(svgText: string): string {
  const normalized = normalizeLineEndings(svgText);
  const hash = createHash("sha256").update(normalized, "utf8").digest("hex");
  return `sha256:${hash}`;
}

export function parseViewBox(raw: string | undefined): ViewBox | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  const tokens = trimmed.split(/[\s,]+/);
  if (tokens.length !== 4) return null;
  const nums: number[] = [];
  for (const tok of tokens) {
    if (!NUMBER_TOKEN_RE.test(tok)) return null;
    const n = Number(tok);
    if (!Number.isFinite(n)) return null;
    nums.push(n);
  }
  const minX = nums[0];
  const minY = nums[1];
  const width = nums[2];
  const height = nums[3];
  if (
    minX === undefined ||
    minY === undefined ||
    width === undefined ||
    height === undefined ||
    width <= 0 ||
    height <= 0
  ) {
    return null;
  }
  return { minX, minY, width, height, raw: `${minX} ${minY} ${width} ${height}` };
}

function stripNamespace(name: string): string {
  const idx = name.indexOf(":");
  return idx >= 0 ? name.slice(idx + 1) : name;
}

function decodeHtmlEntitiesForSecurity(input: string): string {
  return input
    .replace(/&#x([0-9a-fA-F]+);?/g, (_, hex: string) => {
      const cp = Number.parseInt(hex, 16);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    })
    .replace(/&#(\d+);?/g, (_, dec: string) => {
      const cp = Number.parseInt(dec, 10);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    })
    .replace(/&colon;/gi, ":")
    .replace(/&tab;/gi, "\t")
    .replace(/&newline;/gi, "\n");
}

function normalizeForSchemeCheck(input: string): string {
  const decoded = decodeHtmlEntitiesForSecurity(input);
  // Remove ASCII control characters and whitespace (<= 0x20) used to obfuscate schemes
  let cleaned = "";
  for (let i = 0; i < decoded.length; i++) {
    if (decoded.charCodeAt(i) > 0x20) {
      cleaned += decoded[i]!;
    }
  }
  return cleaned.toLowerCase();
}

function hasForbiddenUriScheme(value: string): string | null {
  const norm = normalizeForSchemeCheck(value);
  if (norm.includes("javascript:")) return "javascript:";
  if (norm.includes("vbscript:")) return "vbscript:";
  if (norm.includes("data:text/html")) return "data:text/html";
  if (norm.includes("data:application/xhtml")) return "data:application/xhtml";
  if (norm.includes("data:image/svg+xml")) return "data:image/svg+xml";
  return null;
}

function isExternalReference(value: string): boolean {
  const trimmed = decodeHtmlEntitiesForSecurity(value).trim();
  if (trimmed.length === 0) return false;
  if (trimmed.startsWith("#")) return false;
  const norm = normalizeForSchemeCheck(trimmed);
  if (
    norm.startsWith("http:") ||
    norm.startsWith("https:") ||
    norm.startsWith("//") ||
    norm.startsWith("ftp:") ||
    norm.startsWith("file:") ||
    norm.startsWith("ws:") ||
    norm.startsWith("wss:") ||
    norm.startsWith("data:")
  ) {
    return true;
  }
  // Any non-fragment href/src (relative path or unknown scheme) is disallowed in self-contained SVGs
  return true;
}

function extractCssUrls(css: string): string[] {
  const urls: string[] = [];
  const re = /url\s*\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s]+))\s*\)/gi;
  let m: RegExpExecArray | null = re.exec(css);
  while (m !== null) {
    const val = (m[1] ?? m[2] ?? m[3] ?? "").trim();
    urls.push(val);
    m = re.exec(css);
  }
  return urls;
}

function inspectCssContent(
  css: string,
  location: string,
  context: { entityId: string; variant: string; file?: string },
  violations: IconViolation[],
): void {
  const strippedComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const unescaped = strippedComments.replace(/\\([0-9a-fA-F]{1,6})\s?/g, (_, h: string) => {
    const cp = Number.parseInt(h, 16);
    if (!Number.isFinite(cp) || cp <= 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) {
      return "\uFFFD";
    }
    return String.fromCodePoint(cp);
  });
  const lower = unescaped.toLowerCase();

  if (/@import\b/.test(lower)) {
    violations.push({
      code: "FORBIDDEN_CSS_IMPORT",
      severity: "error",
      entityId: context.entityId,
      variant: context.variant,
      file: context.file,
      message: `Forbidden CSS @import found in ${location}.`,
      fix: "Remove @import rules so the SVG is completely self-contained.",
    });
  }

  if (
    /expression\s*\(/.test(lower) ||
    lower.includes("-moz-binding") ||
    /\bbehavior\s*:/.test(lower)
  ) {
    violations.push({
      code: "FORBIDDEN_CSS_EXPRESSION",
      severity: "error",
      entityId: context.entityId,
      variant: context.variant,
      file: context.file,
      message: `Forbidden active CSS construct found in ${location}.`,
      fix: "Remove active CSS expressions or bindings.",
    });
  }

  const badScheme = hasForbiddenUriScheme(unescaped);
  if (badScheme) {
    violations.push({
      code: "FORBIDDEN_URI_SCHEME",
      severity: "error",
      entityId: context.entityId,
      variant: context.variant,
      file: context.file,
      message: `Forbidden URI scheme "${badScheme}" found in ${location}.`,
      fix: "Remove script or HTML data URIs.",
    });
  }

  for (const target of extractCssUrls(unescaped)) {
    if (!target.startsWith("#")) {
      violations.push({
        code: "FORBIDDEN_CSS_EXTERNAL_URL",
        severity: "error",
        entityId: context.entityId,
        variant: context.variant,
        file: context.file,
        message: `Forbidden external or non-fragment CSS url(${target}) in ${location}.`,
        fix: "Only internal fragment references like url(#id) are permitted.",
      });
    }
  }
}

export function getElementTagName(node: OrderedXmlNode): string | null {
  for (const key of Object.keys(node)) {
    if (key === ":@" || key === "#text" || key === "#comment" || key === "#cdata") {
      continue;
    }
    return key;
  }
  return null;
}

export function getElementChildren(node: OrderedXmlNode, tagName: string): OrderedXmlNode[] {
  const children = node[tagName];
  return Array.isArray(children) ? (children as OrderedXmlNode[]) : [];
}

export function getElementAttrs(node: OrderedXmlNode): Record<string, string> {
  const attrs = node[":@"];
  if (typeof attrs === "object" && attrs !== null && !Array.isArray(attrs)) {
    return attrs as Record<string, string>;
  }
  return {};
}

function getTextFromChildren(children: OrderedXmlNode[]): string {
  let out = "";
  for (const child of children) {
    if (typeof child["#text"] === "string") {
      out += child["#text"];
    } else if (Array.isArray(child["#cdata"])) {
      for (const cd of child["#cdata"] as OrderedXmlNode[]) {
        if (typeof cd["#text"] === "string") {
          out += cd["#text"];
        }
      }
    }
  }
  return out;
}

function inspectNodeSecurity(
  node: OrderedXmlNode,
  context: { entityId: string; variant: string; file?: string },
  violations: IconViolation[],
): void {
  const tagName = getElementTagName(node);
  if (!tagName) return;

  if (tagName.startsWith("?")) {
    if (tagName.toLowerCase() !== "?xml") {
      violations.push({
        code: "FORBIDDEN_PROCESSING_INSTRUCTION",
        severity: "error",
        entityId: context.entityId,
        variant: context.variant,
        file: context.file,
        message: `Forbidden XML processing instruction <${tagName}>.`,
        fix: "Remove processing instructions such as <?xml-stylesheet?>.",
      });
    }
    return;
  }

  const localTag = stripNamespace(tagName).toLowerCase();
  if (FORBIDDEN_ELEMENTS.has(localTag)) {
    violations.push({
      code: "FORBIDDEN_ELEMENT",
      severity: "error",
      entityId: context.entityId,
      variant: context.variant,
      file: context.file,
      message: `Forbidden SVG/HTML element <${tagName}> is not allowed.`,
      fix: `Remove <${tagName}> from the SVG.`,
    });
  } else if (!ALLOWED_SVG_ELEMENTS.has(localTag)) {
    violations.push({
      code: "DISALLOWED_ELEMENT",
      severity: "error",
      entityId: context.entityId,
      variant: context.variant,
      file: context.file,
      message: `Element <${tagName}> is not in the safe SVG element allowlist.`,
      fix: `Replace or remove non-allowlisted element <${tagName}> using standard static SVG elements.`,
    });
  }

  const attrs = getElementAttrs(node);
  for (const [rawAttrKey, rawVal] of Object.entries(attrs)) {
    if (!rawAttrKey.startsWith("@_")) continue;
    const attrName = rawAttrKey.slice(2);
    const localAttr = stripNamespace(attrName).toLowerCase();
    const val = String(rawVal);

    // Reject all inline event handlers (onload, onclick, onerror, ...)
    if (/^on[a-z]/.test(localAttr)) {
      violations.push({
        code: "FORBIDDEN_EVENT_HANDLER",
        severity: "error",
        entityId: context.entityId,
        variant: context.variant,
        file: context.file,
        message: `Forbidden event handler attribute "${attrName}" on <${tagName}>.`,
        fix: `Remove attribute "${attrName}".`,
      });
    }

    // Reject dangerous URI schemes in ANY attribute
    const badScheme = hasForbiddenUriScheme(val);
    if (badScheme) {
      violations.push({
        code: "FORBIDDEN_URI_SCHEME",
        severity: "error",
        entityId: context.entityId,
        variant: context.variant,
        file: context.file,
        message: `Forbidden URI scheme "${badScheme}" in attribute "${attrName}" on <${tagName}>.`,
        fix: `Remove "${badScheme}" from "${attrName}".`,
      });
    }

    // Reject external href / xlink:href / src / data / etc.
    if (REF_ONLY_ATTRS.has(localAttr)) {
      if (isExternalReference(val)) {
        violations.push({
          code: "FORBIDDEN_EXTERNAL_REF",
          severity: "error",
          entityId: context.entityId,
          variant: context.variant,
          file: context.file,
          message: `Forbidden external or non-fragment reference "${attrName}=${JSON.stringify(val)}" on <${tagName}>.`,
          fix: `Use only internal "#id" references; remove external URLs.`,
        });
      }
    }

    // Reject animation elements targeting href or event attributes
    if (
      (localTag === "animate" ||
        localTag === "set" ||
        localTag === "animatetransform" ||
        localTag === "animatemotion") &&
      localAttr === "attributename"
    ) {
      const targetAttr = stripNamespace(val.trim()).toLowerCase();
      if (REF_ONLY_ATTRS.has(targetAttr) || /^on[a-z]/.test(targetAttr)) {
        violations.push({
          code: "FORBIDDEN_ANIMATED_ATTR",
          severity: "error",
          entityId: context.entityId,
          variant: context.variant,
          file: context.file,
          message: `Forbidden animation target attributeName="${val}" on <${tagName}>.`,
        });
      }
    }

    // Inspect inline style attribute
    if (localAttr === "style") {
      inspectCssContent(val, `style attribute on <${tagName}>`, context, violations);
    }

    // Inspect url(...) in presentation attributes
    if (URL_PRESENTATION_ATTRS.has(localAttr)) {
      for (const target of extractCssUrls(val)) {
        if (!target.startsWith("#")) {
          violations.push({
            code: "FORBIDDEN_EXTERNAL_REF",
            severity: "error",
            entityId: context.entityId,
            variant: context.variant,
            file: context.file,
            message: `Forbidden external url(${target}) in "${attrName}" on <${tagName}>.`,
            fix: "Only internal url(#id) references are allowed.",
          });
        }
      }
    }
  }

  const children = getElementChildren(node, tagName);
  if (localTag === "style") {
    const cssText = getTextFromChildren(children);
    inspectCssContent(cssText, "<style> block", context, violations);
  }

  for (const child of children) {
    inspectNodeSecurity(child, context, violations);
  }
}

function collectDeclaredIds(nodes: OrderedXmlNode[], ids: Set<string>): void {
  for (const node of nodes) {
    const tagName = getElementTagName(node);
    if (!tagName || tagName.startsWith("?")) continue;
    const attrs = getElementAttrs(node);
    const idVal = attrs["@_id"];
    if (typeof idVal === "string" && idVal.trim().length > 0) {
      ids.add(idVal.trim());
    }
    collectDeclaredIds(getElementChildren(node, tagName), ids);
  }
}

function rewriteUrlRefs(value: string, idMap: Map<string, string>, prefix: string): string {
  return value.replace(
    /url\(\s*(["']?)#([^)"'\s]+)\1\s*\)/gi,
    (_match, quote: string, rawId: string) => {
      const mapped = idMap.get(rawId) ?? (rawId.startsWith(prefix) ? rawId : `${prefix}${rawId}`);
      return `url(${quote}#${mapped}${quote})`;
    },
  );
}

function rewriteCssTextIds(css: string, idMap: Map<string, string>, prefix: string): string {
  let out = rewriteUrlRefs(css, idMap, prefix);
  for (const [oldId, newId] of idMap.entries()) {
    if (oldId === newId) continue;
    const escaped = oldId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // Rewrite CSS ID selectors (#oldId followed by delimiter/combinator or end-of-string) without touching hex colors
    const selectorRe = new RegExp(`#${escaped}(?=[\\s,{.:\\[>+~)]|$)`, "g");
    out = out.replace(selectorRe, `#${newId}`);
  }
  return out;
}

function rewriteIdsInNodes(
  nodes: OrderedXmlNode[],
  idMap: Map<string, string>,
  prefix: string,
  usedIds: Set<string> = new Set(),
): void {
  for (const node of nodes) {
    const tagName = getElementTagName(node);
    if (!tagName || tagName.startsWith("?")) continue;
    const attrs = getElementAttrs(node);

    for (const [rawKey, rawVal] of Object.entries(attrs)) {
      if (!rawKey.startsWith("@_")) continue;
      const attrName = rawKey.slice(2);
      const localAttr = stripNamespace(attrName).toLowerCase();
      const val = String(rawVal);

      if (localAttr === "id") {
        const trimmed = val.trim();
        if (trimmed.length > 0) {
          const base =
            idMap.get(trimmed) ?? (trimmed.startsWith(prefix) ? trimmed : `${prefix}${trimmed}`);
          let candidate = base;
          let suffix = 2;
          while (usedIds.has(candidate)) {
            candidate = `${base}-${suffix++}`;
          }
          usedIds.add(candidate);
          attrs[rawKey] = candidate;
        }
      } else if (localAttr === "href") {
        const trimmed = val.trim();
        if (trimmed.startsWith("#")) {
          const rawId = trimmed.slice(1);
          const mapped =
            idMap.get(rawId) ?? (rawId.startsWith(prefix) ? rawId : `${prefix}${rawId}`);
          attrs[rawKey] = `#${mapped}`;
        }
      } else if (IDREF_LIST_ATTRS.has(localAttr)) {
        const tokens = val.trim().split(/\s+/).filter(Boolean);
        attrs[rawKey] = tokens
          .map((tok) => idMap.get(tok) ?? (tok.startsWith(prefix) ? tok : `${prefix}${tok}`))
          .join(" ");
      } else if (localAttr === "style") {
        attrs[rawKey] = rewriteCssTextIds(val, idMap, prefix);
      } else if (val.includes("url(")) {
        attrs[rawKey] = rewriteUrlRefs(val, idMap, prefix);
      }
    }

    const children = getElementChildren(node, tagName);
    if (stripNamespace(tagName).toLowerCase() === "style") {
      for (const child of children) {
        if (typeof child["#text"] === "string") {
          child["#text"] = rewriteCssTextIds(child["#text"], idMap, prefix);
        } else if (Array.isArray(child["#cdata"])) {
          for (const cd of child["#cdata"] as OrderedXmlNode[]) {
            if (typeof cd["#text"] === "string") {
              cd["#text"] = rewriteCssTextIds(cd["#text"], idMap, prefix);
            }
          }
        }
      }
    }

    rewriteIdsInNodes(children, idMap, prefix, usedIds);
  }
}

export function parseCssColor(raw: string | undefined): RGBA | null {
  if (!raw) return null;
  const s = raw.trim().toLowerCase();
  if (
    s.length === 0 ||
    s === "none" ||
    s === "transparent" ||
    s === "currentcolor" ||
    s === "inherit" ||
    s.startsWith("url(")
  ) {
    return null;
  }

  const named = NAMED_COLORS[s];
  const target = named ?? s;

  if (target.startsWith("#")) {
    const hex = target.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      const r = Number.parseInt(hex[0]! + hex[0]!, 16);
      const g = Number.parseInt(hex[1]! + hex[1]!, 16);
      const b = Number.parseInt(hex[2]! + hex[2]!, 16);
      const a = hex.length === 4 ? Number.parseInt(hex[3]! + hex[3]!, 16) / 255 : 1;
      if ([r, g, b, a].every(Number.isFinite)) {
        return { r, g, b, a };
      }
    } else if (hex.length === 6 || hex.length === 8) {
      const r = Number.parseInt(hex.slice(0, 2), 16);
      const g = Number.parseInt(hex.slice(2, 4), 16);
      const b = Number.parseInt(hex.slice(4, 6), 16);
      const a = hex.length === 8 ? Number.parseInt(hex.slice(6, 8), 16) / 255 : 1;
      if ([r, g, b, a].every(Number.isFinite)) {
        return { r, g, b, a };
      }
    }
    return null;
  }

  const rgbMatch = target.match(
    /^rgba?\(\s*([\d.]+%?)\s*[,\s]\s*([\d.]+%?)\s*[,\s]\s*([\d.]+%?)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/,
  );
  if (rgbMatch) {
    const parseChannel = (tok: string): number =>
      tok.endsWith("%") ? Math.round((Number.parseFloat(tok) / 100) * 255) : Number.parseFloat(tok);
    const r = Math.max(0, Math.min(255, parseChannel(rgbMatch[1]!)));
    const g = Math.max(0, Math.min(255, parseChannel(rgbMatch[2]!)));
    const b = Math.max(0, Math.min(255, parseChannel(rgbMatch[3]!)));
    let a = 1;
    if (rgbMatch[4] !== undefined) {
      a = rgbMatch[4].endsWith("%")
        ? Number.parseFloat(rgbMatch[4]) / 100
        : Number.parseFloat(rgbMatch[4]);
      a = Math.max(0, Math.min(1, a));
    }
    if ([r, g, b, a].every(Number.isFinite)) {
      return { r, g, b, a };
    }
  }

  return null;
}

function rgbaToNormalizedHex(c: RGBA): string {
  const hex2 = (n: number) =>
    Math.round(Math.max(0, Math.min(255, n)))
      .toString(16)
      .padStart(2, "0");
  if (c.a >= 0.999) {
    return `#${hex2(c.r)}${hex2(c.g)}${hex2(c.b)}`;
  }
  return `#${hex2(c.r)}${hex2(c.g)}${hex2(c.b)}${hex2(c.a * 255)}`;
}

function compositeOver(fg: RGBA, bg: RGBA): RGBA {
  const a = Math.max(0, Math.min(1, fg.a));
  return {
    r: fg.r * a + bg.r * (1 - a),
    g: fg.g * a + bg.g * (1 - a),
    b: fg.b * a + bg.b * (1 - a),
    a: 1,
  };
}

function srgbToLinear(c255: number): number {
  const s = c255 / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(rgb: RGBA): number {
  return 0.2126 * srgbToLinear(rgb.r) + 0.7152 * srgbToLinear(rgb.g) + 0.0722 * srgbToLinear(rgb.b);
}

export function computeContrastRatio(fg: RGBA, bg: RGBA): number {
  const blended = fg.a < 1 ? compositeOver(fg, bg) : fg;
  const l1 = relativeLuminance(blended);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function parseInlineStyleDecls(style: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!style) return out;
  for (const part of style.split(";")) {
    const idx = part.indexOf(":");
    if (idx <= 0) continue;
    const prop = part.slice(0, idx).trim().toLowerCase();
    const val = part.slice(idx + 1).trim();
    if (prop && val) out[prop] = val;
  }
  return out;
}

function parseNumericAttr(raw: string | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/px$/i, "");
  if (!NUMBER_TOKEN_RE.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function analyzeSvgVisualsFromAst(rootSvg: OrderedXmlNode, viewBox: ViewBox): SvgVisualAnalysis {
  let hasGradients = false;
  let hasPatterns = false;
  let hasFilters = false;
  let usesCurrentColor = false;

  const gradientStops = new Map<string, string[]>();
  const distinctColorSet = new Set<string>();
  const markColorSet = new Set<string>();
  let backgroundFill: string | undefined;

  // First pass: gather gradients, patterns, filters, and <style> colors
  const gatherDefs = (nodes: OrderedXmlNode[]) => {
    for (const node of nodes) {
      const tagName = getElementTagName(node);
      if (!tagName || tagName.startsWith("?")) continue;
      const local = stripNamespace(tagName).toLowerCase();
      const attrs = getElementAttrs(node);
      const children = getElementChildren(node, tagName);

      if (local === "lineargradient" || local === "radialgradient") {
        hasGradients = true;
        const gradId = attrs["@_id"]?.trim();
        const stops: string[] = [];
        for (const child of children) {
          const ct = getElementTagName(child);
          if (ct && stripNamespace(ct).toLowerCase() === "stop") {
            const cAttrs = getElementAttrs(child);
            const st = parseInlineStyleDecls(cAttrs["@_style"]);
            const stopColor = st["stop-color"] ?? cAttrs["@_stop-color"];
            if (stopColor) {
              if (stopColor.trim().toLowerCase() === "currentcolor") {
                usesCurrentColor = true;
              } else {
                const parsed = parseCssColor(stopColor);
                if (parsed && parsed.a > 0) {
                  const hex = rgbaToNormalizedHex(parsed);
                  stops.push(hex);
                  distinctColorSet.add(hex);
                }
              }
            }
          }
        }
        if (gradId) {
          gradientStops.set(gradId, stops);
        }
      } else if (local === "pattern") {
        hasPatterns = true;
      } else if (local === "filter") {
        hasFilters = true;
      } else if (local === "style") {
        const css = getTextFromChildren(children);
        const declRe = /(?:fill|stroke|stop-color)\s*:\s*([^;}\n]+)/gi;
        let m: RegExpExecArray | null = declRe.exec(css);
        while (m !== null) {
          const val = m[1]!.trim();
          if (val.toLowerCase() === "currentcolor") {
            usesCurrentColor = true;
          } else {
            const parsed = parseCssColor(val);
            if (parsed && parsed.a > 0) {
              const hex = rgbaToNormalizedHex(parsed);
              distinctColorSet.add(hex);
              markColorSet.add(hex);
            }
          }
          m = declRe.exec(css);
        }
      }

      gatherDefs(children);
    }
  };

  gatherDefs(getElementChildren(rootSvg, getElementTagName(rootSvg)!));

  // Second pass: walk rendered tree with inherited fill/stroke
  let seenFirstShape = false;

  const recordPaint = (
    paint: string | undefined,
    opacity: number,
    targetSet: Set<string>,
    isBgCandidate: boolean,
  ): string | undefined => {
    if (!paint) return undefined;
    const trimmed = paint.trim();
    const lower = trimmed.toLowerCase();
    if (lower === "none" || lower === "transparent") return undefined;
    if (lower === "currentcolor") {
      usesCurrentColor = true;
      return "currentColor";
    }
    const urlMatch = trimmed.match(/^url\(\s*["']?#([^)"'\s]+)["']?\s*\)$/i);
    if (urlMatch) {
      const stops = gradientStops.get(urlMatch[1]!) ?? [];
      for (const s of stops) {
        distinctColorSet.add(s);
        if (!isBgCandidate) targetSet.add(s);
      }
      return stops[0];
    }
    const parsed = parseCssColor(trimmed);
    if (parsed) {
      const withOpacity: RGBA = { ...parsed, a: parsed.a * opacity };
      if (withOpacity.a > 0.01) {
        const hex = rgbaToNormalizedHex(withOpacity);
        distinctColorSet.add(hex);
        if (!isBgCandidate) {
          targetSet.add(hex);
        }
        return hex;
      }
    }
    return undefined;
  };

  const walkRender = (
    nodes: OrderedXmlNode[],
    inheritedFill: string,
    inheritedStroke: string,
    inheritedOpacity: number,
    inDefs: boolean,
    inClippedOrTransformed: boolean,
  ) => {
    for (const node of nodes) {
      const tagName = getElementTagName(node);
      if (!tagName || tagName.startsWith("?")) continue;
      const local = stripNamespace(tagName).toLowerCase();
      const children = getElementChildren(node, tagName);

      if (
        inDefs ||
        local === "defs" ||
        local === "clippath" ||
        local === "mask" ||
        local === "lineargradient" ||
        local === "radialgradient" ||
        local === "pattern" ||
        local === "filter" ||
        local === "title" ||
        local === "desc" ||
        local === "metadata" ||
        local === "style"
      ) {
        continue;
      }

      const attrs = getElementAttrs(node);
      const st = parseInlineStyleDecls(attrs["@_style"]);
      const fillAttr = st.fill ?? attrs["@_fill"];
      const strokeAttr = st.stroke ?? attrs["@_stroke"];
      const opacityAttr = parseNumericAttr(st.opacity ?? attrs["@_opacity"]);
      const fillOpacityAttr = parseNumericAttr(st["fill-opacity"] ?? attrs["@_fill-opacity"]);
      const strokeOpacityAttr = parseNumericAttr(st["stroke-opacity"] ?? attrs["@_stroke-opacity"]);

      const effectiveFill =
        fillAttr && fillAttr.toLowerCase() !== "inherit" ? fillAttr : inheritedFill;
      const effectiveStroke =
        strokeAttr && strokeAttr.toLowerCase() !== "inherit" ? strokeAttr : inheritedStroke;
      const effectiveOpacity = inheritedOpacity * (opacityAttr !== null ? opacityAttr : 1);
      const nodeClippedOrTransformed =
        inClippedOrTransformed ||
        Boolean(
          attrs["@_clip-path"] ||
            st["clip-path"] ||
            attrs["@_mask"] ||
            st.mask ||
            attrs["@_transform"],
        );

      if (SHAPE_ELEMENTS.has(local)) {
        let isFullBleedBgRect = false;
        if (!seenFirstShape && local === "rect" && !nodeClippedOrTransformed) {
          const rx = parseNumericAttr(attrs["@_x"]) ?? 0;
          const ry = parseNumericAttr(attrs["@_y"]) ?? 0;
          const rw = parseNumericAttr(attrs["@_width"]);
          const rh = parseNumericAttr(attrs["@_height"]);
          if (
            rw !== null &&
            rh !== null &&
            Math.abs(rx - viewBox.minX) <= 0.5 &&
            Math.abs(ry - viewBox.minY) <= 0.5 &&
            rw >= viewBox.width * 0.95 &&
            rh >= viewBox.height * 0.95
          ) {
            isFullBleedBgRect = true;
          }
        }
        seenFirstShape = true;

        const fillHex = recordPaint(
          effectiveFill,
          effectiveOpacity * (fillOpacityAttr ?? 1),
          markColorSet,
          isFullBleedBgRect,
        );
        if (isFullBleedBgRect && fillHex && fillHex !== "currentColor") {
          backgroundFill = fillHex;
        }
        recordPaint(
          effectiveStroke,
          effectiveOpacity * (strokeOpacityAttr ?? 1),
          markColorSet,
          false,
        );
      }

      walkRender(
        children,
        effectiveFill,
        effectiveStroke,
        effectiveOpacity,
        false,
        nodeClippedOrTransformed,
      );
    }
  };

  const rootAttrs = getElementAttrs(rootSvg);
  const rootStyle = parseInlineStyleDecls(rootAttrs["@_style"]);
  const rootFill = rootStyle.fill ?? rootAttrs["@_fill"] ?? "#000000";
  const rootStroke = rootStyle.stroke ?? rootAttrs["@_stroke"] ?? "none";

  walkRender(
    getElementChildren(rootSvg, getElementTagName(rootSvg)!),
    rootFill,
    rootStroke,
    1,
    false,
    false,
  );

  const distinctColors = [...distinctColorSet].sort();
  const markColors = [...markColorSet].sort();

  // If the only shape was a full-bleed rect (unlikely for an icon, e.g. a colored square logo),
  // don't treat it as a separate background container.
  if (backgroundFill && markColors.length === 0 && !usesCurrentColor) {
    markColors.push(backgroundFill);
    backgroundFill = undefined;
  }

  const isComplexColor =
    hasGradients ||
    hasPatterns ||
    distinctColors.length > 1 ||
    (distinctColors.length >= 1 && usesCurrentColor);
  const isSingleTone = !isComplexColor && (distinctColors.length <= 1 || usesCurrentColor);

  return {
    hasGradients,
    hasPatterns,
    hasFilters,
    usesCurrentColor,
    distinctColors,
    markColors,
    backgroundFill,
    isSingleTone,
    isComplexColor,
  };
}

export interface SanitizeSvgOptions {
  entityId: string;
  variant: string;
  file?: string;
  rewriteIds?: boolean;
}

export interface SanitizeSvgResult {
  sanitizedSvg?: string;
  viewBox?: ViewBox;
  idPrefix: string;
  declaredIds: string[];
  analysis?: SvgVisualAnalysis;
  digest?: string;
  violations: IconViolation[];
}

export function inspectAndSanitizeSvg(
  svgText: string,
  options: SanitizeSvgOptions,
): SanitizeSvgResult {
  const idPrefix = computeAssetIdPrefix(options.entityId, options.variant);
  const violations: IconViolation[] = [];
  const normalizedInput = normalizeLineEndings(svgText).trim();

  if (normalizedInput.length === 0) {
    violations.push({
      code: "EMPTY_SVG",
      severity: "error",
      entityId: options.entityId,
      variant: options.variant,
      file: options.file,
      message: "SVG file is empty.",
    });
    return { idPrefix, declaredIds: [], violations };
  }

  // Raw XML pre-checks before parsing (defends against XXE / DOCTYPE / stylesheet PI)
  if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(normalizedInput)) {
    violations.push({
      code: "FORBIDDEN_DOCTYPE_OR_ENTITY",
      severity: "error",
      entityId: options.entityId,
      variant: options.variant,
      file: options.file,
      message: "SVG must not contain <!DOCTYPE> or <!ENTITY> declarations.",
      fix: "Strip DOCTYPE/ENTITY declarations from the SVG.",
    });
  }

  const piRe = /<\?([a-zA-Z0-9:_-]+)/g;
  let piMatch: RegExpExecArray | null = piRe.exec(normalizedInput);
  while (piMatch !== null) {
    if (piMatch[1]!.toLowerCase() !== "xml") {
      violations.push({
        code: "FORBIDDEN_PROCESSING_INSTRUCTION",
        severity: "error",
        entityId: options.entityId,
        variant: options.variant,
        file: options.file,
        message: `Forbidden XML processing instruction <?${piMatch[1]}?>.`,
        fix: "Remove processing instructions other than <?xml?>.",
      });
    }
    piMatch = piRe.exec(normalizedInput);
  }

  const valid = XMLValidator.validate(normalizedInput, {
    allowBooleanAttributes: false,
  });
  if (valid !== true) {
    violations.push({
      code: "INVALID_XML",
      severity: "error",
      entityId: options.entityId,
      variant: options.variant,
      file: options.file,
      line: valid.err.line,
      column: valid.err.col,
      message: `Malformed SVG XML (${valid.err.code}): ${valid.err.msg}`,
    });
    return { idPrefix, declaredIds: [], violations };
  }

  const ast = xmlParser.parse(normalizedInput) as OrderedXmlNode[];

  // Locate root <svg>
  const rootElements = ast.filter((n) => {
    const tag = getElementTagName(n);
    return tag !== null && !tag.startsWith("?");
  });

  if (rootElements.length !== 1) {
    violations.push({
      code: "INVALID_SVG_ROOT",
      severity: "error",
      entityId: options.entityId,
      variant: options.variant,
      file: options.file,
      message: `SVG must have exactly one root <svg> element (found ${rootElements.length}).`,
    });
    return { idPrefix, declaredIds: [], violations };
  }

  const rootSvg = rootElements[0]!;
  const rootTag = getElementTagName(rootSvg)!;
  if (stripNamespace(rootTag).toLowerCase() !== "svg") {
    violations.push({
      code: "INVALID_SVG_ROOT",
      severity: "error",
      entityId: options.entityId,
      variant: options.variant,
      file: options.file,
      message: `Root element must be <svg> (found <${rootTag}>).`,
    });
    return { idPrefix, declaredIds: [], violations };
  }

  // Run full AST security inspection across every node
  for (const topNode of ast) {
    inspectNodeSecurity(topNode, options, violations);
  }

  // Validate finite positive viewBox
  const rootAttrs = getElementAttrs(rootSvg);
  const viewBox = parseViewBox(rootAttrs["@_viewBox"]);
  if (!viewBox) {
    violations.push({
      code: "INVALID_VIEWBOX",
      severity: "error",
      entityId: options.entityId,
      variant: options.variant,
      file: options.file,
      message: `Root <svg> must specify a finite positive viewBox="minX minY width height" (got ${JSON.stringify(rootAttrs["@_viewBox"])}).`,
      fix: 'Add a valid viewBox attribute such as viewBox="0 0 64 64".',
    });
  }

  if (violations.length > 0 || !viewBox) {
    return { idPrefix, declaredIds: [], viewBox: viewBox ?? undefined, violations };
  }

  // Collect declared IDs
  const declaredIdSet = new Set<string>();
  collectDeclaredIds([rootSvg], declaredIdSet);

  const idMap = new Map<string, string>();
  for (const oldId of [...declaredIdSet].sort()) {
    const newId = oldId.startsWith(idPrefix) ? oldId : `${idPrefix}${oldId}`;
    idMap.set(oldId, newId);
  }

  if (options.rewriteIds !== false && idMap.size > 0) {
    rewriteIdsInNodes([rootSvg], idMap, idPrefix);
  }

  // Analyze colors/gradients after validation
  const analysis = analyzeSvgVisualsFromAst(rootSvg, viewBox);

  // Strip XML declaration nodes on rebuild so output is clean inlineable <svg>
  const cleanAst = ast.filter((n) => {
    const tag = getElementTagName(n);
    return tag !== null && !tag.startsWith("?");
  });

  const rebuilt = `${normalizeLineEndings(xmlBuilder.build(cleanAst)).trim()}\n`;
  const digest = computeSvgDigest(rebuilt);

  return {
    sanitizedSvg: rebuilt,
    viewBox,
    idPrefix,
    declaredIds: [...idMap.values()].sort(),
    analysis,
    digest,
    violations: [],
  };
}

/**
 * Verifies that EVERY `id` and internal `#id` reference in an SVG uses the expected asset prefix.
 */
export function verifyAssetIdPrefixes(
  svgText: string,
  expectedPrefix: string,
  context: { entityId: string; variant: string; file?: string },
): IconViolation[] {
  const violations: IconViolation[] = [];
  const valid = XMLValidator.validate(svgText, { allowBooleanAttributes: false });
  if (valid !== true) {
    violations.push({
      code: "INVALID_XML",
      severity: "error",
      entityId: context.entityId,
      variant: context.variant,
      file: context.file,
      message: `Output SVG XML invalid: ${valid.err.msg}`,
    });
    return violations;
  }

  const ast = xmlParser.parse(svgText) as OrderedXmlNode[];

  const checkNodes = (nodes: OrderedXmlNode[]) => {
    for (const node of nodes) {
      const tag = getElementTagName(node);
      if (!tag || tag.startsWith("?")) continue;
      const attrs = getElementAttrs(node);

      for (const [rawKey, rawVal] of Object.entries(attrs)) {
        if (!rawKey.startsWith("@_")) continue;
        const attrName = rawKey.slice(2);
        const localAttr = stripNamespace(attrName).toLowerCase();
        const val = String(rawVal);

        if (localAttr === "id" && val.trim().length > 0) {
          if (!val.trim().startsWith(expectedPrefix)) {
            violations.push({
              code: "UNPREFIXED_SVG_ID",
              severity: "error",
              entityId: context.entityId,
              variant: context.variant,
              file: context.file,
              message: `SVG element <${tag}> has id="${val}" without required asset prefix "${expectedPrefix}".`,
            });
          }
        } else if (localAttr === "href" && val.trim().startsWith("#")) {
          const refId = val.trim().slice(1);
          if (!refId.startsWith(expectedPrefix)) {
            violations.push({
              code: "UNPREFIXED_SVG_ID_REF",
              severity: "error",
              entityId: context.entityId,
              variant: context.variant,
              file: context.file,
              message: `SVG reference ${attrName}="${val}" does not use asset prefix "${expectedPrefix}".`,
            });
          }
        } else if (IDREF_LIST_ATTRS.has(localAttr)) {
          for (const tok of val.trim().split(/\s+/).filter(Boolean)) {
            if (!tok.startsWith(expectedPrefix)) {
              violations.push({
                code: "UNPREFIXED_SVG_ID_REF",
                severity: "error",
                entityId: context.entityId,
                variant: context.variant,
                file: context.file,
                message: `SVG ${attrName} token "${tok}" does not use asset prefix "${expectedPrefix}".`,
              });
            }
          }
        }

        if (val.includes("url(")) {
          for (const u of extractCssUrls(val)) {
            if (u.startsWith("#") && !u.slice(1).startsWith(expectedPrefix)) {
              violations.push({
                code: "UNPREFIXED_SVG_ID_REF",
                severity: "error",
                entityId: context.entityId,
                variant: context.variant,
                file: context.file,
                message: `SVG url(${u}) in "${attrName}" does not use asset prefix "${expectedPrefix}".`,
              });
            }
          }
        }
      }

      checkNodes(getElementChildren(node, tag));
    }
  };

  checkNodes(ast);
  return violations;
}

function roundRatio(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Evaluates WCAG 2.1 graphical object contrast (>= 3.0:1) on light (#FFFFFF)
 * and dark (#0B0F17) backgrounds (or against the icon's own square-bg tile surface).
 */
export function evaluateVisibility(
  analysis: SvgVisualAnalysis,
  themes: IconTheme[],
  context: {
    entityId: string;
    variant: string;
    file?: string;
    explicitSurfaceBg?: string;
  },
): { report: VisibilityReport; violations: IconViolation[] } {
  const violations: IconViolation[] = [];
  const notes: string[] = [];

  const surfaceHex = context.explicitSurfaceBg ?? analysis.backgroundFill;
  const surfaceRgba = surfaceHex ? parseCssColor(surfaceHex) : null;

  const fgColorHexes =
    analysis.markColors.length > 0 ? analysis.markColors : analysis.distinctColors;
  const fgRgbas = fgColorHexes.map((c) => parseCssColor(c)).filter((c): c is RGBA => c !== null);

  // Case 1: Self-contained tile background (square-bg)
  if (surfaceRgba && surfaceHex) {
    let bestSurfaceContrast: number | null = null;
    for (const fg of fgRgbas) {
      const ratio = computeContrastRatio(fg, surfaceRgba);
      if (bestSurfaceContrast === null || ratio > bestSurfaceContrast) {
        bestSurfaceContrast = ratio;
      }
    }
    if (bestSurfaceContrast === null && analysis.usesCurrentColor) {
      // currentColor inside square-bg adapts per theme; check worst case vs tile surface
      const onLight = computeContrastRatio(CURRENT_COLOR_ON_LIGHT, surfaceRgba);
      const onDark = computeContrastRatio(CURRENT_COLOR_ON_DARK, surfaceRgba);
      bestSurfaceContrast = Math.min(onLight, onDark);
      notes.push("currentColor mark inside square-bg tile evaluated on light/dark foregrounds");
    }

    const tileLightContrast = roundRatio(computeContrastRatio(surfaceRgba, LIGHT_BG_RGBA));
    const tileDarkContrast = roundRatio(computeContrastRatio(surfaceRgba, DARK_BG_RGBA));
    const roundedSurface = bestSurfaceContrast !== null ? roundRatio(bestSurfaceContrast) : null;
    const markVisibleOnSurface =
      roundedSurface !== null && roundedSurface >= MIN_GRAPHICAL_CONTRAST;

    if (!markVisibleOnSurface) {
      violations.push({
        code: "LOW_CONTRAST_SURFACE",
        severity: "error",
        entityId: context.entityId,
        variant: context.variant,
        file: context.file,
        message: `Mark contrast against tile background ${surfaceHex} is ${roundedSurface ?? 0}:1 (minimum ${MIN_GRAPHICAL_CONTRAST}:1).`,
        fix: "Choose a tile background color with at least 3.0:1 WCAG contrast against the foreground mark.",
      });
    }

    return {
      report: {
        lightContrast: tileLightContrast,
        darkContrast: tileDarkContrast,
        surfaceContrast: roundedSurface,
        surfaceColor: surfaceHex,
        lightVisible: markVisibleOnSurface,
        darkVisible: markVisibleOnSurface,
        ok: violations.length === 0,
        notes,
      },
      violations,
    };
  }

  // Case 2: Transparent background (color, mono, wordmark, dark, etc.)
  let bestLight: number | null = null;
  let bestDark: number | null = null;

  for (const fg of fgRgbas) {
    const lc = computeContrastRatio(fg, LIGHT_BG_RGBA);
    const dc = computeContrastRatio(fg, DARK_BG_RGBA);
    if (bestLight === null || lc > bestLight) bestLight = lc;
    if (bestDark === null || dc > bestDark) bestDark = dc;
  }

  if (analysis.usesCurrentColor) {
    const lc = computeContrastRatio(CURRENT_COLOR_ON_LIGHT, LIGHT_BG_RGBA);
    const dc = computeContrastRatio(CURRENT_COLOR_ON_DARK, DARK_BG_RGBA);
    if (bestLight === null || lc > bestLight) bestLight = lc;
    if (bestDark === null || dc > bestDark) bestDark = dc;
    notes.push("uses currentColor (adapts to theme foreground)");
  }

  const lightContrast = bestLight !== null ? roundRatio(bestLight) : null;
  const darkContrast = bestDark !== null ? roundRatio(bestDark) : null;
  const lightVisible = lightContrast !== null && lightContrast >= MIN_GRAPHICAL_CONTRAST;
  const darkVisible = darkContrast !== null && darkContrast >= MIN_GRAPHICAL_CONTRAST;

  const requiresLight = themes.includes("light") || themes.includes("any");
  const requiresDark = themes.includes("dark") || themes.includes("any");

  if (requiresLight && !lightVisible) {
    violations.push({
      code: "LOW_CONTRAST_LIGHT",
      severity: "error",
      entityId: context.entityId,
      variant: context.variant,
      file: context.file,
      message: `Icon declares light theme support but contrast on ${STANDARD_LIGHT_BG} is ${lightContrast ?? 0}:1 (minimum ${MIN_GRAPHICAL_CONTRAST}:1).`,
      fix: `Restrict "themes" to ["dark"] or provide a visible light-theme variant.`,
    });
  }

  if (requiresDark && !darkVisible) {
    violations.push({
      code: "LOW_CONTRAST_DARK",
      severity: "error",
      entityId: context.entityId,
      variant: context.variant,
      file: context.file,
      message: `Icon declares dark theme support but contrast on ${STANDARD_DARK_BG} is ${darkContrast ?? 0}:1 (minimum ${MIN_GRAPHICAL_CONTRAST}:1).`,
      fix: `Restrict "themes" to ["light"] or provide a dedicated dark-theme variant.`,
    });
  }

  return {
    report: {
      lightContrast,
      darkContrast,
      lightVisible,
      darkVisible,
      ok: violations.length === 0,
      notes,
    },
    violations,
  };
}

/**
 * Builds the canonical XML attribution comment required on every `redistribution: "attributed"`
 * brand SVG distributed in this open-source project for nominative identification.
 */
export function buildIconAttributionComment(options: {
  source: string;
  owner?: string | Record<string, unknown>;
}): string {
  const safeSource = String(options.source ?? "")
    .replace(/--/g, "%2D%2D")
    .trim();
  const rawOwner =
    typeof options.owner === "string"
      ? options.owner
      : options.owner && typeof options.owner === "object"
        ? String(
            (options.owner as Record<string, unknown>).en ??
              (options.owner as Record<string, unknown>)["zh-CN"] ??
              Object.values(options.owner as Record<string, unknown>).find(
                (v) => typeof v === "string",
              ) ??
              "the respective brand owner",
          )
        : "the respective brand owner";
  const safeOwner = (rawOwner || "the respective brand owner")
    .replace(/--/g, "-")
    .replace(/[\r\n]+/g, " ")
    .trim();
  return `<!-- Source: ${safeSource} | Attribution: Official brand icon of ${safeOwner}. Copyright and trademark rights belong to their respective owners; distributed solely for nominative identification in this open-source project (see TRADEMARKS.md). -->`;
}

/**
 * Checks whether an SVG string carries a top-level XML attribution comment containing
 * an `https://` source URL and explicit copyright & trademark ownership attribution.
 */
export function hasIconAttributionComment(rawSvg: string, expectedSource?: string): boolean {
  const head = rawSvg.slice(0, 2000);
  const comments = head.match(/<!--[\s\S]*?-->/g);
  if (!comments || comments.length === 0) return false;
  return comments.some((c) => {
    const hasUrl = /https?:\/\/[^\s<>"]+/.test(c);
    const hasRights = /copyright|trademark|版权|商标/i.test(c);
    if (!hasUrl || !hasRights) return false;
    if (expectedSource) {
      const safeExpected = expectedSource.replace(/--/g, "%2D%2D").trim();
      return c.includes(expectedSource.trim()) || c.includes(safeExpected);
    }
    return true;
  });
}

/**
 * Prepends (or replaces) the canonical attribution comment deterministically right before `<svg`.
 */
export function injectIconAttributionComment(svgText: string, comment: string): string {
  const stripped = svgText
    .replace(/^(\s*<\?xml[^>]*\?>\s*)?(?:<!--[\s\S]*?-->\s*)*/i, "$1")
    .trimStart();
  if (/^<\?xml/i.test(stripped)) {
    return stripped.replace(/^(<\?xml[^>]*\?>\s*)/i, `$1${comment}\n`);
  }
  return `${comment}\n${stripped}`;
}

/**
 * Adapts pure/near-white concrete fills/strokes inside multi-color SVGs so white sub-shapes
 * remain legible when placed on a clean `#FFFFFF` light tile.
 */
export function recolorNearWhiteToDark(svgText: string, darkHex = "#0F172A"): string {
  return svgText.replace(
    /\b(fill|stroke)="(#[0-9a-fA-F]{3,8}|white|rgb\([^)]+\))"/gi,
    (match, attr: string, rawVal: string) => {
      const parsed = parseCssColor(rawVal);
      if (!parsed || parsed.a < 0.1) return match;
      // Only remap genuinely white/near-white fills (relative luminance >= 0.90)
      if (relativeLuminance(parsed) >= 0.9) {
        return `${attr}="${darkHex}"`;
      }
      return match;
    },
  );
}
