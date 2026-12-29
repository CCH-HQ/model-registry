import {
  applyEdits,
  createScanner,
  findNodeAtLocation,
  getNodeValue,
  modify,
  type Node,
  type ParseError,
  parseTree,
  printParseErrorCode,
  type SyntaxKind,
} from "jsonc-parser";

// Numeric token codes matching jsonc-parser's ambient const enum SyntaxKind
// (defined locally so strict TypeScript isolatedModules builds cleanly).
const TOKEN_CLOSE_BRACE = 2 as SyntaxKind;
const TOKEN_CLOSE_BRACKET = 4 as SyntaxKind;
const TOKEN_COMMA = 5 as SyntaxKind;
const TOKEN_EOF = 17 as SyntaxKind;

export type JsoncDiagnosticCode =
  | "JSONC_SYNTAX_ERROR"
  | "JSONC_TRAILING_COMMA"
  | "JSONC_DUPLICATE_KEY"
  | "JSONC_UNSAFE_NUMBER"
  | "JSONC_EMPTY_DOCUMENT"
  | "JSONC_INVALID_EDIT";

export interface JsoncDiagnostic {
  code: JsoncDiagnosticCode;
  file?: string;
  line: number;
  column: number;
  pointer: string;
  message: string;
  fix: string;
}

export interface ParseJsoncOptions {
  /** Optional file path attached to diagnostics for editor/CLI reporting. */
  file?: string;
  /**
   * When false (default), rejects any floating-point literal, exponent notation,
   * or integer outside Number.isSafeInteger with "Use a decimal string".
   * Set to true only for opt-in geometry files (e.g., SVG icon layout recipes).
   */
  allowFiniteFloats?: boolean;
}

export class JsoncDiagnosticError extends Error {
  readonly code: JsoncDiagnosticCode;
  readonly file?: string;
  readonly line: number;
  readonly column: number;
  readonly pointer: string;
  readonly fix: string;
  readonly diagnostics: readonly JsoncDiagnostic[];

  constructor(diagnostic: JsoncDiagnostic, allDiagnostics?: readonly JsoncDiagnostic[]) {
    const loc = diagnostic.file
      ? `${diagnostic.file}:${diagnostic.line}:${diagnostic.column}`
      : `${diagnostic.line}:${diagnostic.column}`;
    const ptr = diagnostic.pointer ? ` (${diagnostic.pointer})` : "";
    super(`[${diagnostic.code}] ${loc}${ptr}: ${diagnostic.message}`);
    this.name = "JsoncDiagnosticError";
    this.code = diagnostic.code;
    this.file = diagnostic.file;
    this.line = diagnostic.line;
    this.column = diagnostic.column;
    this.pointer = diagnostic.pointer;
    this.fix = diagnostic.fix;
    this.diagnostics = allDiagnostics && allDiagnostics.length > 0 ? allDiagnostics : [diagnostic];
  }
}

/**
 * Converts a 0-based UTF-16 code unit offset into 1-based line and column numbers.
 */
export function offsetToLineColumn(raw: string, offset: number): { line: number; column: number } {
  const clamped = Math.max(0, Math.min(offset, raw.length));
  let line = 1;
  let column = 1;
  for (let i = 0; i < clamped; i++) {
    if (raw.charCodeAt(i) === 10 /* \n */) {
      line += 1;
      column = 1;
    } else {
      column += 1;
    }
  }
  return { line, column };
}

/**
 * Escapes a single RFC 6901 JSON Pointer segment.
 */
export function escapeJsonPointerSegment(segment: string | number): string {
  return String(segment).replaceAll("~", "~0").replaceAll("/", "~1");
}

/**
 * Formats a JSON path into an RFC 6901 JSON Pointer (`""` for root, `"/a/b"` otherwise).
 */
export function formatJsonPointer(path: ReadonlyArray<string | number>): string {
  if (path.length === 0) return "";
  return `/${path.map(escapeJsonPointerSegment).join("/")}`;
}

interface ScannedToken {
  kind: SyntaxKind;
  offset: number;
  length: number;
}

function scanSignificantTokens(raw: string): ScannedToken[] {
  const scanner = createScanner(raw, true);
  const tokens: ScannedToken[] = [];
  while (scanner.scan() !== TOKEN_EOF) {
    tokens.push({
      kind: scanner.getToken(),
      offset: scanner.getTokenOffset(),
      length: scanner.getTokenLength(),
    });
  }
  return tokens;
}

const CANONICAL_INT_PATTERN = /^-?(?:0|[1-9]\d*)$/;
const MIN_SAFE_BIGINT = BigInt(Number.MIN_SAFE_INTEGER);
const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

function isStrictSafeIntegerToken(rawToken: string, parsedValue: unknown): boolean {
  if (typeof parsedValue !== "number" || !Number.isSafeInteger(parsedValue)) {
    return false;
  }
  if (!CANONICAL_INT_PATTERN.test(rawToken)) {
    return false;
  }
  if (rawToken === "-0") {
    return false;
  }
  try {
    const big = BigInt(rawToken);
    return big >= MIN_SAFE_BIGINT && big <= MAX_SAFE_BIGINT;
  } catch {
    return false;
  }
}

/**
 * Parses JSONC and collects all strict structural diagnostics without throwing.
 */
export function collectJsoncDiagnostics(
  raw: string,
  options: ParseJsoncOptions = {},
): { root?: Node; value?: unknown; diagnostics: JsoncDiagnostic[] } {
  const file = options.file;
  const allowFiniteFloats = options.allowFiniteFloats ?? false;
  const diagnostics: JsoncDiagnostic[] = [];

  const parseErrors: ParseError[] = [];
  const root = parseTree(raw, parseErrors, {
    allowTrailingComma: false,
    disallowComments: false,
  });

  if (parseErrors.length > 0) {
    const tokens = scanSignificantTokens(raw);
    if (tokens.length === 0) {
      const { line, column } = offsetToLineColumn(raw, 0);
      diagnostics.push({
        code: "JSONC_EMPTY_DOCUMENT",
        file,
        line,
        column,
        pointer: "",
        message: "JSONC document contains no root value.",
        fix: "Provide a valid JSONC root value (typically an object '{ ... }').",
      });
      return { root, diagnostics };
    }
    const seenTrailingOffsets = new Set<number>();

    for (const err of parseErrors) {
      const idx = tokens.findIndex((t) => t.offset >= err.offset);
      const curr = idx >= 0 ? tokens[idx] : undefined;
      const prev = idx > 0 ? tokens[idx - 1] : tokens[tokens.length - 1];

      const isTrailingComma =
        prev?.kind === TOKEN_COMMA &&
        (curr?.kind === TOKEN_CLOSE_BRACE || curr?.kind === TOKEN_CLOSE_BRACKET);

      if (isTrailingComma && prev) {
        if (seenTrailingOffsets.has(prev.offset)) {
          continue;
        }
        seenTrailingOffsets.add(prev.offset);
        const { line, column } = offsetToLineColumn(raw, prev.offset);
        diagnostics.push({
          code: "JSONC_TRAILING_COMMA",
          file,
          line,
          column,
          pointer: "",
          message: `Trailing comma is forbidden in strict JSONC at ${line}:${column}.`,
          fix: "Remove the trailing comma before the closing '}' or ']'.",
        });
        continue;
      }

      const { line, column } = offsetToLineColumn(raw, err.offset);
      const errName = printParseErrorCode(err.error);
      diagnostics.push({
        code: "JSONC_SYNTAX_ERROR",
        file,
        line,
        column,
        pointer: "",
        message: `JSONC syntax error (${errName}) at ${line}:${column}.`,
        fix: "Fix the malformed JSONC syntax; comments (// and /* */) are allowed, trailing commas are forbidden.",
      });
    }

    return { root, diagnostics };
  }

  if (!root) {
    const { line, column } = offsetToLineColumn(raw, 0);
    diagnostics.push({
      code: "JSONC_EMPTY_DOCUMENT",
      file,
      line,
      column,
      pointer: "",
      message: "JSONC document contains no root value.",
      fix: "Provide a valid JSONC root value (typically an object '{ ... }').",
    });
    return { diagnostics };
  }

  function walk(node: Node, path: Array<string | number>): void {
    if (node.type === "object") {
      const seen = new Map<string, { line: number; column: number }>();
      for (const prop of node.children ?? []) {
        if (prop.type !== "property") continue;
        const keyNode = prop.children?.[0];
        const valueNode = prop.children?.[1];
        if (!keyNode || typeof keyNode.value !== "string") continue;

        const key = keyNode.value;
        const nextPath = [...path, key];
        const prevLoc = seen.get(key);
        if (prevLoc) {
          const { line, column } = offsetToLineColumn(raw, keyNode.offset);
          const rawKey = raw.slice(keyNode.offset, keyNode.offset + keyNode.length);
          const escapedHint = rawKey !== JSON.stringify(key) ? ` (unescaped from ${rawKey})` : "";
          diagnostics.push({
            code: "JSONC_DUPLICATE_KEY",
            file,
            line,
            column,
            pointer: formatJsonPointer(nextPath),
            message: `Duplicate key "${key}"${escapedHint} (first defined at ${prevLoc.line}:${prevLoc.column}).`,
            fix: `Remove or merge the duplicate "${key}" property so every key appears at most once per object.`,
          });
        } else {
          seen.set(key, offsetToLineColumn(raw, keyNode.offset));
        }

        if (valueNode) {
          walk(valueNode, nextPath);
        }
      }
      return;
    }

    if (node.type === "array") {
      const children = node.children ?? [];
      for (let i = 0; i < children.length; i++) {
        const elem = children[i];
        if (elem) {
          walk(elem, [...path, i]);
        }
      }
      return;
    }

    if (node.type === "number") {
      const rawToken = raw.slice(node.offset, node.offset + node.length);
      const isSafeInt = isStrictSafeIntegerToken(rawToken, node.value);
      if (!isSafeInt) {
        const isAllowedFloat =
          allowFiniteFloats &&
          typeof node.value === "number" &&
          Number.isFinite(node.value) &&
          /^-?(?:0|[1-9]\d*)\.\d+$/.test(rawToken);
        if (!isAllowedFloat) {
          const { line, column } = offsetToLineColumn(raw, node.offset);
          diagnostics.push({
            code: "JSONC_UNSAFE_NUMBER",
            file,
            line,
            column,
            pointer: formatJsonPointer(path),
            message: `Non-safe-integer numeric literal ${rawToken}. Use a decimal string instead.`,
            fix: `Replace ${rawToken} with the decimal string "${rawToken}" (or use a safe integer for counts).`,
          });
        }
      }
    }
  }

  walk(root, []);

  if (diagnostics.length > 0) {
    return { root, diagnostics };
  }

  return { root, value: getNodeValue(root), diagnostics };
}

/**
 * Strictly parses a JSONC string and returns both the AST root and decoded JS value.
 * Throws JsoncDiagnosticError on any syntax error, trailing comma, duplicate key,
 * or non-safe integer.
 */
export function parseJsoncTree(
  raw: string,
  options: ParseJsoncOptions = {},
): { root: Node; value: unknown } {
  const result = collectJsoncDiagnostics(raw, options);
  if (result.diagnostics.length > 0 || !result.root) {
    const first = result.diagnostics[0] ?? {
      code: "JSONC_EMPTY_DOCUMENT" as const,
      file: options.file,
      line: 1,
      column: 1,
      pointer: "",
      message: "Failed to parse JSONC document.",
      fix: "Provide valid JSONC content.",
    };
    throw new JsoncDiagnosticError(first, result.diagnostics);
  }
  return { root: result.root, value: result.value };
}

/**
 * Strictly parses a JSONC string into a plain JS value.
 * Rejects syntax errors, trailing commas, duplicate keys (including unicode-escaped duplicates),
 * floats, exponent literals, and integers outside Number.isSafeInteger.
 */
export function parseJsonc(raw: string, options: ParseJsoncOptions = {}): unknown {
  return parseJsoncTree(raw, options).value;
}

/** Alias matching Model-Registry-v3 reference examples. */
export const readJsonc = parseJsonc;

/**
 * Resolves an RFC 6901 JSON Pointer or path segments to its 1-based line/column in raw JSONC.
 */
export function findPointerLocation(
  raw: string,
  pointerOrPath: string | ReadonlyArray<string | number>,
): { line: number; column: number; offset: number } | undefined {
  const errors: ParseError[] = [];
  const root = parseTree(raw, errors, {
    allowTrailingComma: false,
    disallowComments: false,
  });
  if (!root) return undefined;

  const segments: Array<string | number> =
    typeof pointerOrPath === "string"
      ? pointerOrPath === ""
        ? []
        : pointerOrPath
            .replace(/^\//, "")
            .split("/")
            .map((seg) => {
              const decoded = seg.replaceAll("~1", "/").replaceAll("~0", "~");
              return /^(?:0|[1-9]\d*)$/.test(decoded) ? Number(decoded) : decoded;
            })
      : [...pointerOrPath];

  const node = segments.length === 0 ? root : findNodeAtLocation(root, segments);
  if (!node) return undefined;
  const { line, column } = offsetToLineColumn(raw, node.offset);
  return { line, column, offset: node.offset };
}

/**
 * Performs a targeted local edit at `path` inside a JSONC string using jsonc-parser's
 * `modify` + `applyEdits`, preserving all comments, formatting, and untouched bytes,
 * then strictly re-validates the resulting JSONC document.
 */
export function editJsoncPath(
  raw: string,
  path: ReadonlyArray<string | number>,
  value: unknown,
  options: ParseJsoncOptions = {},
): string {
  // 1. Validate source strictly before editing.
  parseJsonc(raw, options);

  if (path.length === 0) {
    throw new JsoncDiagnosticError({
      code: "JSONC_INVALID_EDIT",
      file: options.file,
      line: 1,
      column: 1,
      pointer: "",
      message: "editJsoncPath requires a non-empty path to preserve surrounding structure.",
      fix: "Pass at least one object key or array index in `path`.",
    });
  }

  // 2. Apply surgical AST edit preserving comments and untouched lines.
  const edits = modify(raw, [...path], value, {
    formattingOptions: {
      tabSize: 2,
      insertSpaces: true,
      eol: raw.includes("\r\n") ? "\r\n" : "\n",
    },
  });

  const updated = applyEdits(raw, edits);

  // 3. Re-validate edited output strictly (catches unsafe numbers, syntax issues, etc.).
  parseJsonc(updated, options);

  return updated;
}
