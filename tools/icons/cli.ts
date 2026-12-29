import path from "node:path";
import { buildIcons, checkIcons } from "./synthesize.ts";
import type { IconViolation } from "./types.ts";

interface CliArgs {
  command: "build" | "check";
  rootDir: string;
  outDir: string;
}

function parseCliArgs(argv: string[]): CliArgs {
  const cmd = argv[0];
  if (cmd !== "build" && cmd !== "check") {
    throw new Error(`Usage: bun run tools/icons/cli.ts <build|check> [--root <dir>] [--out <dir>]`);
  }

  let rootDir = ".";
  let outDir = "generated/icons";

  for (let i = 1; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--root") {
      const next = argv[++i];
      if (!next) throw new Error("Missing value for --root");
      rootDir = next;
    } else if (arg.startsWith("--root=")) {
      rootDir = arg.slice("--root=".length);
    } else if (arg === "--out") {
      const next = argv[++i];
      if (!next) throw new Error("Missing value for --out");
      outDir = next;
    } else if (arg.startsWith("--out=")) {
      outDir = arg.slice("--out=".length);
    } else if (arg === "--help" || arg === "-h") {
      console.log("Usage: bun run tools/icons/cli.ts <build|check> [--root <dir>] [--out <dir>]");
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return {
    command: cmd,
    rootDir: path.resolve(rootDir),
    outDir: path.resolve(outDir),
  };
}

function formatViolation(v: IconViolation): string {
  const locParts: string[] = [];
  if (v.entityId) locParts.push(v.entityId);
  if (v.variant) locParts.push(`#${v.variant}`);
  if (v.file) {
    const pos = v.line !== undefined ? `:${v.line}:${v.column ?? 1}` : "";
    locParts.push(`(${v.file}${pos})`);
  }
  const loc = locParts.length > 0 ? ` ${locParts.join(" ")}` : "";
  const fix = v.fix ? `\n    fix: ${v.fix}` : "";
  return `  [${v.code}]${loc}: ${v.message}${fix}`;
}

export async function runCli(argv: string[]): Promise<number> {
  let args: CliArgs;
  try {
    args = parseCliArgs(argv);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    return 1;
  }

  if (args.command === "build") {
    const result = await buildIcons({
      rootDir: args.rootDir,
      outDir: args.outDir,
    });
    console.log(
      `icons:build root=${args.rootDir} out=${args.outDir} entities=${result.manifest.entityCount} files=${result.writtenFiles.length} violations=${result.violations.length}`,
    );
    if (result.violations.length > 0) {
      for (const v of result.violations) {
        console.error(formatViolation(v));
      }
      return 1;
    }
    return 0;
  }

  const result = await checkIcons({ rootDir: args.rootDir });
  console.log(
    `icons:check root=${args.rootDir} entities=${result.entityCount} files=${result.generatedFileCount} deterministic=${result.deterministic} violations=${result.violations.length}`,
  );
  if (result.violations.length > 0) {
    for (const v of result.violations) {
      console.error(formatViolation(v));
    }
    return 1;
  }
  return result.ok ? 0 : 1;
}

if (import.meta.main) {
  const code = await runCli(process.argv.slice(2));
  process.exit(code);
}
