import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  ENTITY_SCHEMAS,
  type FieldDocMeta,
  getSchemaTopLevelKeys,
  SCHEMA_FIELD_DOCS,
  SCHEMA_NAMES,
  type SchemaDocBundle,
  type SchemaName,
} from "../schemas/index.ts";
import { buildJsonSchema } from "./schema-gen.ts";

const REPO_ROOT = path.resolve(import.meta.dir, "..");
const DOCS_FIELDS_DIR = path.join(REPO_ROOT, "docs", "fields");

export interface FieldDocValidationError {
  schema: SchemaName;
  field?: string;
  message: string;
}

interface JsonSchemaPropertyInfo {
  typeSummary: string;
  required: boolean;
}

function summarizeJsonSchemaNode(node: Record<string, unknown> | undefined): string {
  if (!node || typeof node !== "object") return "unknown";
  if (
    typeof node.const === "string" ||
    typeof node.const === "number" ||
    typeof node.const === "boolean"
  ) {
    return `literal(${JSON.stringify(node.const)})`;
  }
  if (Array.isArray(node.enum)) {
    const values = node.enum.map((v) => JSON.stringify(v));
    return values.length <= 6
      ? `enum(${values.join(" | ")})`
      : `enum(${values.slice(0, 5).join(" | ")} | … +${values.length - 5})`;
  }
  if (Array.isArray(node.anyOf)) {
    const parts = node.anyOf.map((branch) =>
      summarizeJsonSchemaNode(branch as Record<string, unknown>),
    );
    return parts.join(" | ");
  }
  if (Array.isArray(node.oneOf)) {
    const parts = node.oneOf.map((branch) =>
      summarizeJsonSchemaNode(branch as Record<string, unknown>),
    );
    return parts.join(" | ");
  }
  const typeVal = node.type;
  if (typeVal === "array") {
    const itemSummary = summarizeJsonSchemaNode(node.items as Record<string, unknown> | undefined);
    const minItems = typeof node.minItems === "number" ? ` (min ${node.minItems})` : "";
    return `array<${itemSummary}>${minItems}`;
  }
  if (typeVal === "object") {
    if (node.properties && typeof node.properties === "object") {
      const keys = Object.keys(node.properties as Record<string, unknown>);
      return keys.length <= 4
        ? `object{${keys.join(", ")}}`
        : `object{${keys.slice(0, 4).join(", ")}, …}`;
    }
    if (node.additionalProperties && typeof node.additionalProperties === "object") {
      const valSummary = summarizeJsonSchemaNode(
        node.additionalProperties as Record<string, unknown>,
      );
      return `record<string, ${valSummary}>`;
    }
    return "object";
  }
  if (typeof typeVal === "string") {
    if (typeof node.format === "string") return `${typeVal} (${node.format})`;
    if (typeof node.pattern === "string") return `${typeVal} (pattern)`;
    return typeVal;
  }
  if (typeof node.$ref === "string") {
    return `$ref(${node.$ref})`;
  }
  return "any";
}

function inspectTopLevelProperties(name: SchemaName): Map<string, JsonSchemaPropertyInfo> {
  const jsonSchema = buildJsonSchema(name);
  const props = (jsonSchema.properties ?? {}) as Record<string, Record<string, unknown>>;
  const requiredSet = new Set<string>(
    Array.isArray(jsonSchema.required) ? (jsonSchema.required as string[]) : [],
  );
  const out = new Map<string, JsonSchemaPropertyInfo>();
  for (const [key, propSchema] of Object.entries(props)) {
    out.set(key, {
      typeSummary: summarizeJsonSchemaNode(propSchema),
      required: requiredSet.has(key),
    });
  }
  return out;
}

/**
 * Strictly enforce that EVERY schema and EVERY top-level key has complete bilingual
 * documentation (ZH + EN, ruleId, >=1 good example, >=1 bad example, evidenceRule, fixHint)
 * and matches the schema's requiredness.
 */
export function validateFieldDocsCoverage(): FieldDocValidationError[] {
  const errors: FieldDocValidationError[] = [];

  for (const name of SCHEMA_NAMES) {
    const bundle = SCHEMA_FIELD_DOCS[name];
    if (!bundle) {
      errors.push({ schema: name, message: `Missing SCHEMA_FIELD_DOCS bundle for '${name}'` });
      continue;
    }

    const topLevelKeys = getSchemaTopLevelKeys(ENTITY_SCHEMAS[name]);
    const topLevelSet = new Set(topLevelKeys);
    const jsonSchemaProps = inspectTopLevelProperties(name);

    // 1. Every top-level key in the Zod schema must be documented
    for (const key of topLevelKeys) {
      const doc = bundle.fields[key];
      if (!doc) {
        errors.push({
          schema: name,
          field: key,
          message: `Undocumented top-level field '${name}.${key}'`,
        });
        continue;
      }
      const propInfo = jsonSchemaProps.get(key);
      if (propInfo && doc.required !== propInfo.required) {
        errors.push({
          schema: name,
          field: key,
          message: `Requiredness mismatch on '${name}.${key}': docs say required=${doc.required}, schema says required=${propInfo.required}`,
        });
      }
    }

    // 2. Every documented entry (top-level or nested) must satisfy quality requirements
    for (const [fieldPath, doc] of Object.entries(bundle.fields)) {
      const isTopLevel = !fieldPath.includes(".") && !fieldPath.includes("[");
      if (isTopLevel && !topLevelSet.has(fieldPath)) {
        errors.push({
          schema: name,
          field: fieldPath,
          message: `Orphaned top-level field doc '${name}.${fieldPath}' not present in Zod schema`,
        });
      }
      validateSingleFieldDoc(name, fieldPath, doc, errors);
    }
  }

  return errors;
}

function validateSingleFieldDoc(
  schema: SchemaName,
  field: string,
  doc: FieldDocMeta,
  errors: FieldDocValidationError[],
): void {
  if (!doc.ruleId || doc.ruleId.trim().length === 0) {
    errors.push({ schema, field, message: `Missing ruleId on '${schema}.${field}'` });
  }
  if (!doc.zh || doc.zh.trim().length === 0) {
    errors.push({
      schema,
      field,
      message: `Missing Chinese description (zh) on '${schema}.${field}'`,
    });
  }
  if (!doc.en || doc.en.trim().length === 0) {
    errors.push({
      schema,
      field,
      message: `Missing English description (en) on '${schema}.${field}'`,
    });
  }
  if (
    !Array.isArray(doc.goodExamples) ||
    doc.goodExamples.filter((e) => e.trim().length > 0).length === 0
  ) {
    errors.push({
      schema,
      field,
      message: `Field '${schema}.${field}' must include at least 1 non-empty goodExample`,
    });
  }
  if (
    !Array.isArray(doc.badExamples) ||
    doc.badExamples.filter((e) => e.trim().length > 0).length === 0
  ) {
    errors.push({
      schema,
      field,
      message: `Field '${schema}.${field}' must include at least 1 non-empty badExample`,
    });
  }
  if (!doc.evidenceRule || doc.evidenceRule.trim().length === 0) {
    errors.push({ schema, field, message: `Missing evidenceRule on '${schema}.${field}'` });
  }
  if (!doc.fixHint || doc.fixHint.trim().length === 0) {
    errors.push({ schema, field, message: `Missing fixHint on '${schema}.${field}'` });
  }
}

function escapeTableCell(value: string): string {
  return value.replaceAll("|", "\\|").replaceAll("\n", " ");
}

function renderSchemaDocMarkdown(name: SchemaName, bundle: SchemaDocBundle): string {
  const topLevelKeys = getSchemaTopLevelKeys(ENTITY_SCHEMAS[name]);
  const topLevelSet = new Set(topLevelKeys);
  const propInfoMap = inspectTopLevelProperties(name);
  const nestedKeys = Object.keys(bundle.fields).filter((k) => !topLevelSet.has(k));

  const lines: string[] = [];
  lines.push(`# ${bundle.titleZh} / ${bundle.titleEn} (\`${name}\`)`);
  lines.push("");
  lines.push("<!-- GENERATED FILE — DO NOT EDIT MANUALLY. Run `bun run fields:gen` to update. -->");
  lines.push("");
  lines.push(`- **Schema ID / 模式标识**: \`${name}\``);
  lines.push(`- **Canonical Path / 标准路径**: \`${bundle.pathPattern}\``);
  lines.push(
    `- **JSON Schema Draft 2020-12**: [\`editor/${name}.schema.json\`](../../editor/${name}.schema.json)`,
  );
  lines.push(`- **中文说明**: ${bundle.summaryZh}`);
  lines.push(`- **English Summary**: ${bundle.summaryEn}`);
  lines.push("");

  lines.push("## 顶层字段速查 / Top-Level Field Summary");
  lines.push("");
  lines.push(
    "| 字段 / Field | 规则号 / Rule | 必填 / Required | 类型 / Type | 词表或单位 / Vocab & Unit | 中文 / English |",
  );
  lines.push("| --- | --- | :---: | --- | --- | --- |");

  for (const key of topLevelKeys) {
    const doc = bundle.fields[key]!;
    const propInfo = propInfoMap.get(key);
    const vocabUnit = [
      doc.vocabDomain ? `vocab:${doc.vocabDomain}` : null,
      doc.unit ? `unit:${doc.unit}` : null,
    ]
      .filter(Boolean)
      .join(", ");
    lines.push(
      `| [\`${key}\`](#${anchorForField(key)}) | \`${doc.ruleId}\` | ${doc.required ? "✅ 必填 / Yes" : "可选 / No"} | \`${escapeTableCell(propInfo?.typeSummary ?? "any")}\` | ${vocabUnit ? `\`${escapeTableCell(vocabUnit)}\`` : "—"} | ${escapeTableCell(doc.zh)}<br>${escapeTableCell(doc.en)} |`,
    );
  }
  lines.push("");

  lines.push("## 字段详细规范 / Detailed Field Reference");
  lines.push("");

  for (const key of topLevelKeys) {
    const doc = bundle.fields[key]!;
    const propInfo = propInfoMap.get(key);
    appendFieldSection(lines, key, doc, propInfo?.typeSummary);
  }

  if (nestedKeys.length > 0) {
    lines.push("## 关键嵌套字段 / Key Nested Fields");
    lines.push("");
    for (const nestedKey of nestedKeys) {
      const doc = bundle.fields[nestedKey]!;
      appendFieldSection(lines, nestedKey, doc);
    }
  }

  return `${lines.join("\n").trimEnd()}\n`;
}

function anchorForField(field: string): string {
  return field
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function appendFieldSection(
  lines: string[],
  fieldPath: string,
  doc: FieldDocMeta,
  typeSummary?: string,
): void {
  lines.push(`### \`${fieldPath}\``);
  lines.push("");
  lines.push(`- **规则编号 / Rule ID**: \`${doc.ruleId}\``);
  lines.push(`- **是否必填 / Required**: ${doc.required ? "必填 / Required" : "可选 / Optional"}`);
  if (typeSummary) {
    lines.push(`- **输入类型 / Input Type**: \`${typeSummary}\``);
  }
  if (doc.vocabDomain) {
    lines.push(`- **开放词表域 / Vocab Domain**: \`${doc.vocabDomain}\``);
  }
  if (doc.unit) {
    lines.push(`- **计量单位 / Unit**: \`${doc.unit}\``);
  }
  lines.push(`- **中文定义**: ${doc.zh}`);
  lines.push(`- **English Definition**: ${doc.en}`);
  lines.push(`- **证据与约束 / Evidence Rule**: ${doc.evidenceRule}`);
  lines.push(`- **修复提示 / Fix Hint**: ${doc.fixHint}`);
  lines.push("- **正确示例 / Good Examples**:");
  for (const ex of doc.goodExamples) {
    lines.push(`  - \`${ex}\``);
  }
  lines.push("- **错误示例 / Bad Examples**:");
  for (const ex of doc.badExamples) {
    lines.push(`  - \`${ex}\``);
  }
  lines.push("");
}

function renderReadmeMarkdown(): string {
  const lines: string[] = [];
  lines.push("# Model Registry 双语字段词典 / Bilingual Field Dictionary");
  lines.push("");
  lines.push("<!-- GENERATED FILE — DO NOT EDIT MANUALLY. Run `bun run fields:gen` to update. -->");
  lines.push("");
  lines.push(
    "本目录由 `schemas/` 中的 Zod 4 严格输入模式与 `SCHEMA_FIELD_DOCS` 自动生成，确保所有 19 个注册表实体模式的顶层字段与关键嵌套字段均有完整的中文/英文定义、正确与错误示例、证据规则和修复建议。",
  );
  lines.push("");
  lines.push(
    "This directory is auto-generated from the strict Zod 4 input schemas in `schemas/` and `SCHEMA_FIELD_DOCS`, guaranteeing complete bilingual documentation, positive/negative examples, evidence rules, and fix hints across all 19 entity schemas.",
  );
  lines.push("");
  lines.push("## 实体模式索引 / Entity Schema Index");
  lines.push("");
  lines.push(
    "| 模式 / Schema | 名称 / Title | 标准路径 / Path Pattern | 顶层字段 / Top-Level | 必填 / Required | 关键嵌套 / Nested | JSON Schema |",
  );
  lines.push("| --- | --- | --- | :---: | :---: | :---: | --- |");

  let totalTopLevel = 0;
  let totalNested = 0;

  for (const name of SCHEMA_NAMES) {
    const bundle = SCHEMA_FIELD_DOCS[name];
    const topLevelKeys = getSchemaTopLevelKeys(ENTITY_SCHEMAS[name]);
    const topLevelSet = new Set(topLevelKeys);
    const requiredCount = topLevelKeys.filter((k) => bundle.fields[k]?.required).length;
    const nestedCount = Object.keys(bundle.fields).filter((k) => !topLevelSet.has(k)).length;
    totalTopLevel += topLevelKeys.length;
    totalNested += nestedCount;

    lines.push(
      `| [\`${name}\`](./${name}.md) | ${escapeTableCell(bundle.titleZh)} / ${escapeTableCell(bundle.titleEn)} | \`${escapeTableCell(bundle.pathPattern)}\` | ${topLevelKeys.length} | ${requiredCount} | ${nestedCount} | [\`${name}.schema.json\`](../../editor/${name}.schema.json) |`,
    );
  }

  lines.push("");
  lines.push(
    `> 共计 / Total: **${SCHEMA_NAMES.length}** schemas, **${totalTopLevel}** documented top-level fields, **${totalNested}** documented nested fields.`,
  );
  lines.push("");
  lines.push("## 全局输入与格式规范 / Global Input Invariants");
  lines.push("");
  lines.push(
    "- **严格 JSONC / Strict JSONC**: 允许 `//` 与 `/* */` 注释，严禁尾逗号、重复键（含 Unicode 转义等价键）与非安全整数（金额与小数必须使用十进制字符串）。",
  );
  lines.push(
    '- **零隐式转换 / Zero Coercion**: 所有模式按 `io: "input"` 严格校验，不做类型强转或静默默认值补齐，且所有对象均为 `z.strictObject` 拒绝未知字段。',
  );
  lines.push(
    "- **原生多币种 / Native Currencies**: 定价按 ISO 4217 货币码独立存储原生报价与一手来源，严禁汇率换算。",
  );
  lines.push(
    "- **原始时间精度 / Original Timestamp Precision**: 支持 `YYYY`、`YYYY-MM`、`YYYY-MM-DD` 与带时区偏移的完整 ISO-8601 时间戳，禁止补假零点或丢失时区。",
  );
  lines.push("");

  return `${lines.join("\n").trimEnd()}\n`;
}

export function renderAllFieldDocs(): Map<string, string> {
  const errors = validateFieldDocsCoverage();
  if (errors.length > 0) {
    const details = errors
      .map((e) => `  - [${e.schema}${e.field ? `.${e.field}` : ""}] ${e.message}`)
      .join("\n");
    throw new Error(
      `Field documentation coverage validation failed (${errors.length} error(s)):\n${details}`,
    );
  }

  const files = new Map<string, string>();
  files.set("README.md", renderReadmeMarkdown());
  for (const name of SCHEMA_NAMES) {
    files.set(`${name}.md`, renderSchemaDocMarkdown(name, SCHEMA_FIELD_DOCS[name]));
  }
  return files;
}

export async function runFieldsGen(options: { check?: boolean; outDir?: string } = {}): Promise<{
  ok: boolean;
  written: string[];
  drifted: string[];
  extra: string[];
}> {
  const check = options.check ?? false;
  const outDir = options.outDir ?? DOCS_FIELDS_DIR;
  const files = renderAllFieldDocs();
  const written: string[] = [];
  const drifted: string[] = [];
  const extra: string[] = [];

  if (!check) {
    await mkdir(outDir, { recursive: true });
  }

  for (const [fileName, expected] of files.entries()) {
    const fullPath = path.join(outDir, fileName);
    if (check) {
      let existing: string | null = null;
      try {
        existing = await readFile(fullPath, "utf8");
      } catch {
        existing = null;
      }
      if (existing !== expected) {
        drifted.push(fileName);
      }
    } else {
      await writeFile(fullPath, expected, "utf8");
      written.push(fileName);
    }
  }

  if (check) {
    try {
      const entries = await readdir(outDir);
      for (const entry of entries) {
        if (entry.endsWith(".md") && !files.has(entry)) {
          extra.push(entry);
        }
      }
    } catch {
      // Directory missing -> all files already in drifted
    }
  }

  return {
    ok: drifted.length === 0 && extra.length === 0,
    written,
    drifted,
    extra,
  };
}

if (import.meta.main) {
  const check = process.argv.includes("--check");
  try {
    const result = await runFieldsGen({ check });
    if (check) {
      if (!result.ok) {
        if (result.drifted.length > 0) {
          console.error(
            `[fields:check] Drift detected in ${result.drifted.length} doc file(s):\n  - ${result.drifted.join("\n  - ")}`,
          );
        }
        if (result.extra.length > 0) {
          console.error(
            `[fields:check] Unexpected extra markdown file(s) in docs/fields/:\n  - ${result.extra.join("\n  - ")}`,
          );
        }
        console.error("[fields:check] Run `bun run fields:gen` to regenerate docs/fields/*.md.");
        process.exit(1);
      }
      console.log(
        `[fields:check] OK — README.md and all ${SCHEMA_NAMES.length} bilingual field dictionaries are complete and up to date.`,
      );
    } else {
      console.log(
        `[fields:gen] Generated ${result.written.length} bilingual field dictionary files in docs/fields/.`,
      );
    }
  } catch (err) {
    console.error(
      `[fields:${check ? "check" : "gen"}] FAILED:`,
      err instanceof Error ? err.message : err,
    );
    process.exit(1);
  }
}
