import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { parseStrictJsonc, validateIconMetadata } from "./jsonc.ts";
import {
  type DiscoveredEntity,
  type DiscoveredVariant,
  ENTITY_DIR_TO_KIND,
  ENTITY_DIRS,
  ENTITY_MAIN_FILE,
  type EntityDirName,
  type EntityKind,
  type EntityRelations,
  type IconViolation,
} from "./types.ts";

const SKIP_SUBDIRS = new Set([
  "icons",
  "events",
  "snapshots",
  "services",
  "bindings",
  "prices",
  "node_modules",
  ".git",
]);

function toPosixPath(p: string): string {
  return p.split(path.sep).join("/");
}

async function pathExists(p: string): Promise<boolean> {
  try {
    await stat(p);
    return true;
  } catch {
    return false;
  }
}

async function isDirectory(p: string): Promise<boolean> {
  try {
    return (await stat(p)).isDirectory();
  } catch {
    return false;
  }
}

function asStringRef(val: unknown, expectedPrefix?: string): string | undefined {
  if (typeof val !== "string" || val.length === 0) return undefined;
  const base = val.split("#")[0] ?? val;
  if (expectedPrefix && !base.startsWith(expectedPrefix)) return undefined;
  return base;
}

function extractEntityRelations(kind: EntityKind, data: unknown): EntityRelations {
  const relations: EntityRelations = {
    authorizedBrandOrgs: [],
  };

  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    return relations;
  }

  const obj = data as Record<string, unknown>;

  if (kind === "model") {
    relations.family = asStringRef(obj.family, "family:");
    relations.org =
      asStringRef(obj.org, "org:") ??
      asStringRef(obj.developer, "org:") ??
      asStringRef(obj.lab, "org:") ??
      asStringRef(obj.publisher, "org:");
  } else if (kind === "family") {
    relations.parent = asStringRef(obj.parent, "family:");
    relations.org =
      asStringRef(obj.org, "org:") ??
      asStringRef(obj.publisher, "org:") ??
      asStringRef(obj.developer, "org:") ??
      asStringRef(obj.lab, "org:");
  } else if (kind === "provider") {
    const allowed = new Set<string>();
    const addOrg = (candidate: unknown) => {
      const ref = asStringRef(candidate, "org:");
      if (ref) allowed.add(ref);
    };
    const addOrgList = (candidate: unknown) => {
      if (Array.isArray(candidate)) {
        for (const item of candidate) addOrg(item);
      }
    };

    // Only explicitly authorized brand org fields grant a provider permission
    // to reuse an org's brand icon. Hosted model labs or generic operators are
    // intentionally excluded unless explicitly listed here.
    addOrg(obj.iconFallbackOrg);
    addOrg(obj.authorizedBrandOrg);
    addOrgList(obj.authorizedBrandOrgs);
    if (
      typeof obj.brandAssets === "object" &&
      obj.brandAssets !== null &&
      !Array.isArray(obj.brandAssets)
    ) {
      const ba = obj.brandAssets as Record<string, unknown>;
      addOrg(ba.authorizedOrg);
      addOrgList(ba.authorizedOrgs);
      addOrg(ba.fallbackOrg);
    }

    relations.authorizedBrandOrgs = [...allowed].sort();
  } else if (kind === "benchmark") {
    relations.maintainer = asStringRef(obj.maintainer, "org:");
  } else if (kind === "resource") {
    relations.org = asStringRef(obj.org, "org:");
  }

  return relations;
}

async function discoverEntityDirsUnderKind(
  kindRoot: string,
  kind: EntityKind,
  relSegments: string[],
  out: Array<{ dirPath: string; relPathUnderKind: string }>,
): Promise<void> {
  const entries = await readdir(kindRoot, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));

  const mainFileName = ENTITY_MAIN_FILE[kind];
  const hasMainFile = entries.some((e) => e.isFile() && e.name === mainFileName);
  const hasIconsDir = entries.some((e) => e.isDirectory() && e.name === "icons");

  if (relSegments.length > 0 && (hasMainFile || hasIconsDir)) {
    out.push({
      dirPath: kindRoot,
      relPathUnderKind: relSegments.join("/"),
    });
    return;
  }

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith(".") || SKIP_SUBDIRS.has(entry.name)) continue;
    await discoverEntityDirsUnderKind(
      path.join(kindRoot, entry.name),
      kind,
      [...relSegments, entry.name],
      out,
    );
  }
}

export async function discoverEntities(
  rootDir: string,
): Promise<{ entities: DiscoveredEntity[]; violations: IconViolation[] }> {
  const resolvedRoot = path.resolve(rootDir);
  const entities: DiscoveredEntity[] = [];
  const violations: IconViolation[] = [];

  for (const dirName of ENTITY_DIRS) {
    const kind = ENTITY_DIR_TO_KIND[dirName];
    const kindRoot = path.join(resolvedRoot, dirName);
    if (!(await isDirectory(kindRoot))) {
      continue;
    }

    const foundDirs: Array<{ dirPath: string; relPathUnderKind: string }> = [];
    await discoverEntityDirsUnderKind(kindRoot, kind, [], foundDirs);

    for (const found of foundDirs) {
      const entityId = `${kind}:${found.relPathUnderKind}`;
      const relativePath = `${dirName}/${found.relPathUnderKind}`;
      const mainFilePath = path.join(found.dirPath, ENTITY_MAIN_FILE[kind]);
      const entityParseViolations: IconViolation[] = [];

      let relations: EntityRelations = { authorizedBrandOrgs: [] };
      let hasMainFile = false;

      if (await pathExists(mainFilePath)) {
        hasMainFile = true;
        const rawMain = await readFile(mainFilePath, "utf8");
        const parsedMain = parseStrictJsonc(
          rawMain,
          toPosixPath(path.relative(resolvedRoot, mainFilePath)),
        );
        if (parsedMain.violations.length > 0) {
          for (const v of parsedMain.violations) {
            entityParseViolations.push({ ...v, entityId });
          }
        } else {
          relations = extractEntityRelations(kind, parsedMain.value);
        }
      }

      const variants = new Map<string, DiscoveredVariant>();
      const orphanSvgs: string[] = [];
      const iconsDir = path.join(found.dirPath, "icons");

      if (await isDirectory(iconsDir)) {
        const iconEntries = await readdir(iconsDir, { withFileTypes: true });
        iconEntries.sort((a, b) => a.name.localeCompare(b.name));

        const jsoncFiles = iconEntries
          .filter((e) => e.isFile() && e.name.endsWith(".jsonc"))
          .map((e) => e.name);
        const svgFiles = new Set(
          iconEntries.filter((e) => e.isFile() && e.name.endsWith(".svg")).map((e) => e.name),
        );
        const claimedSvgs = new Set<string>();

        for (const jsoncFile of jsoncFiles) {
          const variant = jsoncFile.slice(0, -".jsonc".length);
          const jsoncPath = path.join(iconsDir, jsoncFile);
          const relJsoncPath = toPosixPath(path.relative(resolvedRoot, jsoncPath));
          const rawJsonc = await readFile(jsoncPath, "utf8");

          const parsed = parseStrictJsonc(rawJsonc, relJsoncPath);
          const variantViolations: IconViolation[] = parsed.violations.map((v) => ({
            ...v,
            entityId,
            variant,
          }));

          let metadata: DiscoveredVariant["metadata"];
          if (parsed.violations.length === 0) {
            const validated = validateIconMetadata(parsed.value, variant, {
              entityId,
              filePath: relJsoncPath,
            });
            metadata = validated.metadata;
            variantViolations.push(...validated.violations);
          }

          const defaultSvgName = `${variant}.svg`;
          const targetSvgName = metadata?.file ?? defaultSvgName;
          const declaredFilePath = metadata?.file ? path.join(iconsDir, metadata.file) : undefined;

          let svgPath: string | undefined;
          if (svgFiles.has(targetSvgName)) {
            svgPath = path.join(iconsDir, targetSvgName);
            claimedSvgs.add(targetSvgName);
          } else if (metadata?.file === undefined && svgFiles.has(defaultSvgName)) {
            svgPath = path.join(iconsDir, defaultSvgName);
            claimedSvgs.add(defaultSvgName);
          }

          // Also claim default sibling svg if metadata.file pointed elsewhere so
          // we still surface linkOnly/pending violations accurately.
          if (svgFiles.has(defaultSvgName) && !svgPath) {
            svgPath = path.join(iconsDir, defaultSvgName);
            claimedSvgs.add(defaultSvgName);
          }

          variants.set(variant, {
            variant,
            entityId,
            jsoncPath,
            svgPath,
            declaredFilePath,
            rawJsonc,
            metadata,
            parseViolations: variantViolations,
          });
        }

        for (const svgFile of [...svgFiles].sort()) {
          if (!claimedSvgs.has(svgFile)) {
            const fullPath = path.join(iconsDir, svgFile);
            const relSvgPath = toPosixPath(path.relative(resolvedRoot, fullPath));
            orphanSvgs.push(fullPath);
            entityParseViolations.push({
              code: "ORPHAN_SVG_WITHOUT_METADATA",
              severity: "error",
              entityId,
              variant: svgFile.slice(0, -".svg".length),
              file: relSvgPath,
              message: `SVG file "${relSvgPath}" has no sibling "<variant>.jsonc" rights metadata file.`,
              fix: `Create a sibling "${svgFile.slice(0, -4)}.jsonc" recording source, rightsUrl, redistribution, and modification, or remove the SVG.`,
            });
          }
        }
      }

      entities.push({
        entityId,
        kind,
        dirName: dirName as EntityDirName,
        relativePath,
        dirPath: found.dirPath,
        mainFilePath: hasMainFile ? mainFilePath : undefined,
        relations,
        variants,
        orphanSvgs,
        parseViolations: entityParseViolations,
      });

      violations.push(...entityParseViolations);
      for (const v of variants.values()) {
        violations.push(...v.parseViolations);
      }
    }
  }

  entities.sort((a, b) => a.entityId.localeCompare(b.entityId));
  return { entities, violations };
}
