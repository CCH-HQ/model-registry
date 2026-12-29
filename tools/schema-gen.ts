import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { ENTITY_SCHEMAS, SCHEMA_NAMES, type SchemaName } from "../schemas/index.ts";

const REPO_ROOT = path.resolve(import.meta.dir, "..");
const EDITOR_DIR = path.join(REPO_ROOT, "editor");

export function buildJsonSchema(name: SchemaName): Record<string, unknown> {
  const schema = ENTITY_SCHEMAS[name];
  const jsonSchema = z.toJSONSchema(schema, {
    target: "draft-2020-12",
    io: "input",
    unrepresentable: "throw",
  }) as Record<string, unknown>;

  return jsonSchema;
}

export function renderJsonSchemaFile(name: SchemaName): string {
  const jsonSchema = buildJsonSchema(name);
  return `${JSON.stringify(jsonSchema, null, 2)}\n`;
}

export async function runSchemaGen(options: { check?: boolean; editorDir?: string } = {}): Promise<{
  ok: boolean;
  written: string[];
  drifted: string[];
  extra: string[];
}> {
  const check = options.check ?? false;
  const editorDir = options.editorDir ?? EDITOR_DIR;
  const written: string[] = [];
  const drifted: string[] = [];
  const extra: string[] = [];

  if (!check) {
    await mkdir(editorDir, { recursive: true });
  }

  const expectedFiles = new Set<string>();

  for (const name of SCHEMA_NAMES) {
    const fileName = `${name}.schema.json`;
    expectedFiles.add(fileName);
    const fullPath = path.join(editorDir, fileName);
    const expected = renderJsonSchemaFile(name);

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
      const entries = await readdir(editorDir);
      for (const entry of entries) {
        if (entry.endsWith(".schema.json") && !expectedFiles.has(entry)) {
          extra.push(entry);
        }
      }
    } catch {
      // Directory missing -> all files already recorded in drifted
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
  const result = await runSchemaGen({ check });
  if (check) {
    if (!result.ok) {
      if (result.drifted.length > 0) {
        console.error(
          `[schema:check] Drift detected in ${result.drifted.length} schema file(s):\n  - ${result.drifted.join("\n  - ")}`,
        );
      }
      if (result.extra.length > 0) {
        console.error(
          `[schema:check] Unexpected extra schema file(s) in editor/:\n  - ${result.extra.join("\n  - ")}`,
        );
      }
      console.error("[schema:check] Run `bun run schema` to regenerate editor/*.schema.json.");
      process.exit(1);
    }
    console.log(
      `[schema:check] OK — all ${SCHEMA_NAMES.length} JSON Schema Draft 2020-12 files are up to date.`,
    );
  } else {
    console.log(
      `[schema] Generated ${result.written.length} JSON Schema Draft 2020-12 files in editor/.`,
    );
  }
}
