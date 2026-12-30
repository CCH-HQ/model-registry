#!/usr/bin/env bun
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { applyEdits, format as formatJsonc } from "jsonc-parser";
import {
  CORE_ICON_VARIANTS,
  normalizeUrlForDedup,
  VENDOR_ICON_ROLES,
} from "../../../../rules/data-lint.ts";
import { validateEntityDescription } from "../../../../rules/descriptions.ts";
import {
  collectJsoncDiagnostics,
  type Icon,
  parseEntityJsonc,
  SCHEMA_NAMES,
  type SchemaName,
} from "../../../../schemas/index.ts";

const DESCRIPTIVE_KINDS = new Set<SchemaName>([
  "org",
  "family",
  "provider",
  "resource",
  "benchmark",
  "model",
]);

interface CliOptions {
  filePath: string;
  kind?: SchemaName;
  mode: "check" | "write";
  skipFormatCheck: boolean;
}

function parseArgs(argv: string[]): CliOptions {
  let filePath: string | undefined;
  let kind: SchemaName | undefined;
  let mode: "check" | "write" = "check";
  let skipFormatCheck = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--check") {
      mode = "check";
    } else if (arg === "--write") {
      mode = "write";
    } else if (arg === "--no-format-check") {
      skipFormatCheck = true;
    } else if (arg === "--kind") {
      const next = argv[++i];
      if (!next || !(SCHEMA_NAMES as readonly string[]).includes(next)) {
        throw new Error(`Invalid --kind value: ${next ?? "(missing)"}`);
      }
      kind = next as SchemaName;
    } else if (arg.startsWith("--kind=")) {
      const val = arg.slice("--kind=".length);
      if (!(SCHEMA_NAMES as readonly string[]).includes(val)) {
        throw new Error(`Invalid --kind value: ${val}`);
      }
      kind = val as SchemaName;
    } else if (arg === "--help" || arg === "-h") {
      console.log(
        "Usage: bun run .agents/skills/manage-entities/scripts/format-and-check.ts <file.jsonc> [--kind <schema>] [--check|--write] [--no-format-check]",
      );
      process.exit(0);
    } else if (!arg.startsWith("-") && !filePath) {
      filePath = arg;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (!filePath) {
    throw new Error(
      "Missing <file.jsonc>. Usage: bun run format-and-check.ts <file.jsonc> [--kind <schema>] [--check|--write]",
    );
  }
  return { filePath, kind, mode, skipFormatCheck };
}

function inferKindFromPath(filePath: string): SchemaName | undefined {
  const norm = filePath.split(path.sep).join("/");
  if (/(?:^|\/)org\/[^/]+\/[^/]+\/org\.jsonc$/.test(norm)) return "org";
  if (/(?:^|\/)families\/[^/]+\/[^/]+\/family\.jsonc$/.test(norm)) return "family";
  if (/(?:^|\/)models\/[^/]+\/[^/]+\/model\.jsonc$/.test(norm)) return "model";
  if (/(?:^|\/)models\/[^/]+\/[^/]+\/snapshots\/[^/]+\.jsonc$/.test(norm)) return "snapshot";
  if (/(?:^|\/)events\/[^/]+\.jsonc$/.test(norm)) return "event";
  if (/(?:^|\/)providers\/[^/]+\/[^/]+\/provider\.jsonc$/.test(norm)) return "provider";
  if (/(?:^|\/)services\/[^/]+\/service\.jsonc$/.test(norm)) return "service";
  if (/(?:^|\/)bindings\/[^/]+\.jsonc$/.test(norm)) return "binding";
  if (/(?:^|\/)prices\/[^/]+\.jsonc$/.test(norm)) return "tariff";
  if (/(?:^|\/)resources\/[^/]+\/[^/]+\/resource\.jsonc$/.test(norm)) return "resource";
  if (/(?:^|\/)calendars\/[^/]+\/[^/]+\.jsonc$/.test(norm)) return "calendar";
  if (/(?:^|\/)benchmarks\/[^/]+\/[^/]+\/benchmark\.jsonc$/.test(norm)) return "benchmark";
  if (/(?:^|\/)results\/.+\.jsonc$/.test(norm)) return "result";
  if (/(?:^|\/)sources\/[^/]+\/[^/]+\.jsonc$/.test(norm)) return "source";
  if (/(?:^|\/)icons\/[^/]+\.jsonc$/.test(norm)) return "icon";
  if (/(?:^|\/)vocab\/[^/]+\/[^/]+\/[^/]+\.jsonc$/.test(norm)) return "vocab";
  if (/(?:^|\/)history\/.+\.jsonc$/.test(norm)) return "history";
  if (/(?:^|\/)coverage\/[^/]+\/[^/]+\.jsonc$/.test(norm)) return "coverage";
  if (/(?:^|\/)trust-policy\.jsonc$/.test(norm)) return "trust-policy";
  return undefined;
}

function inferKindFromData(data: unknown): SchemaName | undefined {
  if (!data || typeof data !== "object" || Array.isArray(data)) return undefined;
  const obj = data as Record<string, unknown>;
  if ("domain" in obj && "key" in obj && "code" in obj && "definition" in obj) return "vocab";
  if ("lab" in obj && "officialCatalogs" in obj && "models" in obj) return "coverage";
  if ("owner" in obj && "category" in obj && "meter" in obj) return "resource";
  if ("roles" in obj && "homepage" in obj && !("operator" in obj)) return "org";
  if ("operator" in obj && "homepage" in obj && !("channel" in obj)) return "provider";
  if ("channel" in obj && "protocols" in obj && "billingEntity" in obj) return "service";
  if ("callId" in obj && "targetState" in obj) return "binding";
  if ("offer" in obj && "quotes" in obj) return "tariff";
  if ("statutoryHolidays" in obj && "makeupWorkdays" in obj) return "calendar";
  if ("maintainer" in obj && "direction" in obj && "metric" in obj) return "benchmark";
  if ("benchmark" in obj && "resultKind" in obj && "score" in obj) return "result";
  if ("variant" in obj && "redistribution" in obj && "modification" in obj) return "icon";
  if ("url" in obj && "retrievedAt" in obj && "kind" in obj && "id" in obj) return "source";
  if ("rawStatusText" in obj && "subject" in obj && "authority" in obj) return "event";
  if ("family" in obj && "release" in obj) return "model";
  if ("publisher" in obj && "name" in obj && "description" in obj) return "family";
  return undefined;
}

/**
 * Comment-preserving JSONC formatter: 2-space indent, trimmed trailing line spaces,
 * single LF trailing newline.
 */
function formatJsoncPreservingComments(raw: string): string {
  const normalized = raw.replace(/\r\n?/g, "\n");
  const edits = formatJsonc(normalized, undefined, {
    tabSize: 2,
    insertSpaces: true,
    eol: "\n",
    keepLines: false,
  });
  const formatted = applyEdits(normalized, edits)
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/\n*$/, "\n");
  return formatted;
}

function readDirIcons(iconsDir: string): Array<{ file: string; icon: Icon }> {
  if (!existsSync(iconsDir)) return [];
  const results: Array<{ file: string; icon: Icon }> = [];
  for (const entry of readdirSync(iconsDir).sort()) {
    if (!entry.endsWith(".jsonc")) continue;
    const abs = path.join(iconsDir, entry);
    try {
      const icon = parseEntityJsonc("icon", readFileSync(abs, "utf8"), {
        file: abs,
        allowFiniteFloats: true,
      });
      results.push({ file: abs, icon });
    } catch {
      // Schema errors inside the icon file itself are reported by check-icon.ts / registry check.
    }
  }
  return results;
}

function checkAllowedVariantsComplete(
  iconsDir: string,
  icons: Array<{ file: string; icon: Icon }>,
  entityLabel: string,
  errors: string[],
): void {
  const allowedIcons = icons.filter((item) => item.icon.redistribution === "allowed");
  if (allowedIcons.length === 0) return;

  const byVariant = new Map<string, { file: string; icon: Icon }>();
  for (const item of icons) {
    byVariant.set(item.icon.variant, item);
  }
  const hasCoveringAsset = (variant: string): boolean => {
    const item = byVariant.get(variant);
    if (!item) return false;
    if (item.icon.file !== undefined || item.icon.recipe !== undefined || item.icon.fallback) {
      return true;
    }
    return existsSync(path.join(iconsDir, `${variant}.svg`));
  };

  const nonMonoAllowed = allowedIcons.filter((item) => item.icon.variant !== "mono");
  const nonSquareAllowed = allowedIcons.filter((item) => item.icon.variant !== "square-bg");
  const monoDisallowed =
    (nonMonoAllowed.length > 0 &&
      nonMonoAllowed.every(
        (item) =>
          item.icon.modification === "layoutOnly" ||
          item.icon.modification === "prohibited" ||
          item.icon.modification === "pending",
      )) ||
    byVariant.get("mono")?.icon.modification === "prohibited" ||
    byVariant.get("mono")?.icon.modification === "pending";
  const squareDisallowed =
    (nonSquareAllowed.length > 0 &&
      nonSquareAllowed.every(
        (item) =>
          item.icon.modification === "colorOnly" ||
          item.icon.modification === "prohibited" ||
          item.icon.modification === "pending",
      )) ||
    byVariant.get("square-bg")?.icon.modification === "prohibited" ||
    byVariant.get("square-bg")?.icon.modification === "pending";

  const missing: string[] = [];
  for (const variant of CORE_ICON_VARIANTS) {
    if (variant === "mono" && monoDisallowed) continue;
    if (variant === "square-bg" && squareDisallowed) continue;
    if (!hasCoveringAsset(variant)) missing.push(variant);
  }
  if (missing.length > 0) {
    errors.push(
      `[ICON_SVG_INCOMPLETE_VARIANTS] ${entityLabel} commits redistributable SVG(s) ('redistribution: "allowed"') but is missing core variant(s): ${missing.join(", ")}. Cover all 3 core variants ('color', 'mono', 'square-bg') via sanitized .svg or deterministic recipe JSONC.`,
    );
  }
}

function resolveCanonicalOrgIconsDir(repoRoot: string, orgRef: string | undefined): string | null {
  if (!orgRef || !orgRef.startsWith("org:")) return null;
  const parts = orgRef.slice("org:".length).split("/");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  return path.join(repoRoot, "org", parts[0], parts[1], "icons");
}

function main(): number {
  let opts: CliOptions;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    return 1;
  }

  const absPath = path.resolve(opts.filePath);
  const displayPath = path.relative(process.cwd(), absPath) || opts.filePath;
  let raw: string;
  try {
    raw = readFileSync(absPath, "utf8");
  } catch (err) {
    console.error(`Failed to read ${displayPath}: ${err instanceof Error ? err.message : err}`);
    return 1;
  }

  const errors: string[] = [];
  const warnings: string[] = [];

  // 1. Check hardcoded local file:// links
  if (/file:\/\/\//i.test(raw)) {
    errors.push(
      "[LINT_NO_HARDCODED_LOCAL_LINKS] File contains a hardcoded local file:/// URI. Use repo-relative links or official https:// URLs.",
    );
  }

  // 2. Formatting pass (--write rewrites in-place; --check reports drift)
  const formatted = formatJsoncPreservingComments(raw);
  if (opts.mode === "write") {
    if (formatted !== raw) {
      writeFileSync(absPath, formatted, "utf8");
      raw = formatted;
      console.log(`Formatted ${displayPath} (comments preserved).`);
    }
  } else if (!opts.skipFormatCheck && formatted !== raw) {
    errors.push(
      `[FORMAT_DRIFT] ${displayPath} is not canonically formatted (2-space indent, single trailing LF). Run with --write to format cleanly.`,
    );
  }

  // 3. Strict JSONC diagnostics (trailing commas, duplicate keys, unsafe floats, syntax)
  const initialKind = opts.kind ?? inferKindFromPath(absPath);
  const { diagnostics: jsoncDiags, value: parsedValue } = collectJsoncDiagnostics(raw, {
    file: displayPath,
    allowFiniteFloats: initialKind === "icon",
  });
  for (const diag of jsoncDiags) {
    errors.push(`[${diag.code}] line ${diag.line}:${diag.column}: ${diag.message}`);
  }

  // 4. Infer entity kind
  const kind = initialKind ?? inferKindFromData(parsedValue);
  if (!kind) {
    errors.push(
      "[KIND_UNKNOWN] Could not infer entity schema kind from path or keys. Pass --kind <schema> explicitly.",
    );
  } else if (jsoncDiags.length === 0) {
    // 5. Full Zod schema validation
    try {
      const entity = parseEntityJsonc(kind, raw, { file: displayPath });

      // 6. Description hygiene check for descriptive entities (catches price leaks like 0.03 元/次)
      if (DESCRIPTIVE_KINDS.has(kind)) {
        const record = entity as Record<string, unknown>;
        const desc = record.description as Record<string, string> | undefined;
        const basis = record.descriptionBasis as
          | Record<string, { factPaths: string[]; factFingerprint: string }>
          | undefined;
        const descDiags = validateEntityDescription({
          entityId: displayPath,
          file: displayPath,
          raw,
          entityData: entity,
          description: desc,
          descriptionBasis: basis,
          isFormalModel: kind === "model",
        });
        for (const d of descDiags) {
          if (d.severity === "error") {
            errors.push(`[${d.ruleId}] ${d.pointer ?? ""}: ${d.message}`);
          } else {
            warnings.push(`[${d.ruleId}] ${d.pointer ?? ""}: ${d.message}`);
          }
        }
      }

      // 7. WatchSources duplicate URL check + mandatory icon check on org/provider
      if (kind === "org" || kind === "provider") {
        const wsEntity = entity as {
          roles?: string[];
          operator?: string;
          brandOwner?: string;
          iconFallbackOrg?: string;
          watchSources?: Array<{ url: string }>;
        };
        const seenWatchUrls = new Map<string, number>();
        for (let i = 0; i < (wsEntity.watchSources?.length ?? 0); i++) {
          const entry = wsEntity.watchSources![i]!;
          const normUrl = normalizeUrlForDedup(entry.url);
          const firstIdx = seenWatchUrls.get(normUrl);
          if (firstIdx !== undefined) {
            errors.push(
              `[WATCH_SOURCE_DUPLICATE_URL] /watchSources/${i}/url: Duplicate watchSources URL '${entry.url}' (already listed at index ${firstIdx}).`,
            );
          } else {
            seenWatchUrls.set(normUrl, i);
          }
        }

        const normPath = absPath.split(path.sep).join("/");
        const orgMatch = normPath.match(/^(.*)\/org\/([^/]+)\/([^/]+)\/org\.jsonc$/);
        const provMatch = normPath.match(/^(.*)\/providers\/([^/]+)\/([^/]+)\/provider\.jsonc$/);
        if (kind === "org" && orgMatch) {
          const isVendor = (wsEntity.roles ?? []).some((r) => VENDOR_ICON_ROLES.has(r));
          const iconsDir = path.join(path.dirname(absPath), "icons");
          const icons = readDirIcons(iconsDir);
          if (isVendor && icons.length === 0) {
            errors.push(
              `[VENDOR_MISSING_ICON] Vendor org '${orgMatch[2]}/${orgMatch[3]}' has no icon record under '${path.relative(process.cwd(), iconsDir)}/'. Add sanitized SVGs ('color', 'mono', 'square-bg') or a verified official 'linkOnly' icon manifest.`,
            );
          }
          checkAllowedVariantsComplete(
            iconsDir,
            icons,
            `Org '${orgMatch[2]}/${orgMatch[3]}'`,
            errors,
          );
        } else if (kind === "provider" && provMatch) {
          const repoRoot = provMatch[1] || "/";
          const iconsDir = path.join(path.dirname(absPath), "icons");
          const ownIcons = readDirIcons(iconsDir);
          if (ownIcons.length > 0) {
            checkAllowedVariantsComplete(
              iconsDir,
              ownIcons,
              `Provider '${provMatch[2]}/${provMatch[3]}'`,
              errors,
            );
          } else {
            const candidates = [wsEntity.iconFallbackOrg, wsEntity.brandOwner, wsEntity.operator];
            const hasFallbackIcon = candidates.some((orgRef) => {
              const dir = resolveCanonicalOrgIconsDir(repoRoot, orgRef);
              return dir !== null && readDirIcons(dir).length > 0;
            });
            if (!hasFallbackIcon) {
              errors.push(
                `[VENDOR_MISSING_ICON] Provider '${provMatch[2]}/${provMatch[3]}' has no own icon under '${path.relative(process.cwd(), iconsDir)}/' and none of its iconFallbackOrg/brandOwner/operator orgs have an icon record.`,
              );
            }
          }
        }
      }

      // 8. Coverage-specific sanity check: flag duplicate officialCatalogs URLs
      if (kind === "coverage") {
        const cov = entity as {
          officialCatalogs?: Array<{ url: string }>;
          models?: Array<{ officialName: string; status: string; reason?: string }>;
        };
        const seenUrls = new Set<string>();
        for (const cat of cov.officialCatalogs ?? []) {
          if (seenUrls.has(cat.url)) {
            errors.push(`[LINT_DUPLICATE_SOURCE_URL] Duplicate officialCatalogs URL '${cat.url}'.`);
          }
          seenUrls.add(cat.url);
        }
        for (const m of cov.models ?? []) {
          if (
            m.status === "covered" &&
            m.reason &&
            /\b(?:retired|shutdown|shut down|sunset|deprecated and removed)\b/i.test(m.reason)
          ) {
            errors.push(
              `[LINT_RETIRED_MODEL_ACTIVE_COVERAGE] Model '${m.officialName}' has retirement reason in notes/reason but status is still 'covered'; use 'retired_historical'.`,
            );
          }
        }
      }
    } catch (err) {
      errors.push(
        `[SCHEMA_${kind.toUpperCase()}] ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  console.log(`Entity Check: ${displayPath} (kind=${kind ?? "unknown"})`);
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
