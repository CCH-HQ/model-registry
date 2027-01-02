import { describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { RELEASE_EVIDENCE_PRIORITY } from "../rules/families.ts";
import {
  collectJsoncDiagnostics,
  ENTITY_SCHEMAS,
  parseEntityJsonc,
  type SchemaName,
} from "../schemas/index.ts";
import { sourceKindEnum } from "../schemas/primitives.ts";

const REPO_ROOT = resolve(import.meta.dir, "..");
const SKILLS_ROOT = join(REPO_ROOT, ".agents/skills");

const EXPECTED_SKILLS = [
  "manage-entities",
  "record-model",
  "maintain-offers",
  "verify-events-and-results",
  "write-descriptions",
  "manage-icons",
] as const;

const GOOD_EXAMPLE_SCHEMAS: Record<string, SchemaName> = {
  "manage-entities/examples/good.jsonc": "vocab",
  "manage-entities/examples/good-org.jsonc": "org",
  "manage-entities/examples/good-provider.jsonc": "provider",
  "manage-entities/examples/good-resource.jsonc": "resource",
  "manage-entities/examples/good-coverage.jsonc": "coverage",
  "record-model/examples/good.jsonc": "model",
  "record-model/examples/good-unpriced-preview.jsonc": "model",
  "record-model/examples/good-derivative.jsonc": "model",
  "maintain-offers/examples/good.jsonc": "tariff",
  "maintain-offers/examples/good-unpriced-binding.jsonc": "binding",
  "maintain-offers/examples/good-holiday-schedule.jsonc": "tariff",
  "verify-events-and-results/examples/good.jsonc": "event",
  "verify-events-and-results/examples/good-arena-result.jsonc": "result",
  "write-descriptions/examples/good.jsonc": "model",
  "manage-icons/examples/good.jsonc": "icon",
  "manage-icons/examples/good-svg-color.jsonc": "icon",
  "manage-icons/examples/good-mono-recipe.jsonc": "icon",
  "manage-icons/examples/good-recipe.jsonc": "icon",
};

function walkFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const abs = join(dir, entry);
    const stat = statSync(abs);
    if (stat.isDirectory()) {
      results.push(...walkFiles(abs));
    } else {
      results.push(abs);
    }
  }
  return results.sort();
}

function runSkillScript(scriptRelPath: string, args: string[]) {
  const proc = Bun.spawnSync(["bun", "run", join(SKILLS_ROOT, scriptRelPath), ...args], {
    cwd: REPO_ROOT,
    stdout: "pipe",
    stderr: "pipe",
  });
  return {
    exitCode: proc.exitCode,
    stdout: proc.stdout.toString("utf8"),
    stderr: proc.stderr.toString("utf8"),
    output: `${proc.stdout.toString("utf8")}\n${proc.stderr.toString("utf8")}`,
  };
}

describe("in-repo agent skills structure and hygiene", () => {
  test("all 6 skills contain SKILL.md, references/rules.md, good/bad examples, and runnable scripts", () => {
    for (const skill of EXPECTED_SKILLS) {
      const skillDir = join(SKILLS_ROOT, skill);
      const skillMdPath = join(skillDir, "SKILL.md");
      const rulesMdPath = join(skillDir, "references/rules.md");
      const examplesDir = join(skillDir, "examples");
      const scriptsDir = join(skillDir, "scripts");

      const skillMd = readFileSync(skillMdPath, "utf8");
      const rulesMd = readFileSync(rulesMdPath, "utf8");

      expect(skillMd).toMatch(new RegExp(`^---[\\s\\S]*?name:\\s*${skill}\\b`));
      expect(skillMd).toContain("## Step 1:");
      expect(skillMd).toContain("## Step 2:");
      expect(skillMd).toContain("## Step 3:");
      expect(skillMd).toContain("## Step 4:");
      expect(skillMd).toContain("## Step 5:");
      expect(skillMd).toContain("## Step 6:");
      expect(skillMd).toContain("## Step 7:");
      expect(rulesMd.trim().length).toBeGreaterThan(200);

      const exampleFiles = readdirSync(examplesDir);
      expect(exampleFiles).toContain("good.jsonc");
      expect(exampleFiles).toContain("bad.jsonc");
      expect(exampleFiles.some((f) => f.startsWith("good") && f.endsWith(".jsonc"))).toBe(true);
      expect(exampleFiles.some((f) => f.startsWith("bad") && f.endsWith(".jsonc"))).toBe(true);

      const scriptFiles = readdirSync(scriptsDir).filter((f) => f.endsWith(".ts"));
      expect(scriptFiles.length).toBeGreaterThanOrEqual(1);
    }
  });

  test("zero file:// links exist anywhere under .agents/skills/ (excluding test fixture/code strings checking for file://)", () => {
    const allFiles = walkFiles(SKILLS_ROOT);
    const markdownFiles = allFiles.filter((f) => f.endsWith(".md"));
    const goodExampleFiles = allFiles.filter((f) => /\/examples\/good.*\.jsonc$/.test(f));

    for (const file of [...markdownFiles, ...goodExampleFiles]) {
      const content = readFileSync(file, "utf8");
      const rel = relative(REPO_ROOT, file);
      // Allow mentioning the literal scheme `file://` as a prohibited pattern in backticks,
      // but forbid any actual `file:///` hyperlink or local path URI.
      expect(content, `${rel} must not contain hardcoded file:/// links`).not.toMatch(
        /file:\/\/\//,
      );
      expect(content, `${rel} must not contain markdown file:// links`).not.toMatch(
        /\]\(file:\/\//,
      );
    }
  });

  test("zero internal spec version references (v3/V3) exist in .agents/skills/ docs or scripts", () => {
    const allFiles = walkFiles(SKILLS_ROOT);
    for (const file of allFiles) {
      const content = readFileSync(file, "utf8");
      const rel = relative(REPO_ROOT, file);
      // Strip legitimate AI model names like deepseek-v3 / deepseek-v3.2 before asserting.
      const scrubbed = content.replace(/deepseek-v3(?:\.\d+)?/gi, "");
      expect(scrubbed, `${rel} must not reference internal spec version v3/V3`).not.toMatch(
        /\bv3\b/i,
      );
    }
  });

  test("skill docs, root guides, and GitHub templates match exact schemas/enums and forbid invalid values", () => {
    const recordModelSkill = readFileSync(join(SKILLS_ROOT, "record-model/SKILL.md"), "utf8");
    const recordModelRules = readFileSync(
      join(SKILLS_ROOT, "record-model/references/rules.md"),
      "utf8",
    );
    const maintainOffersSkill = readFileSync(join(SKILLS_ROOT, "maintain-offers/SKILL.md"), "utf8");
    const manageEntitiesSkill = readFileSync(join(SKILLS_ROOT, "manage-entities/SKILL.md"), "utf8");
    const verifyEventsSkill = readFileSync(
      join(SKILLS_ROOT, "verify-events-and-results/SKILL.md"),
      "utf8",
    );
    const prTemplate = readFileSync(join(REPO_ROOT, ".github/PULL_REQUEST_TEMPLATE.md"), "utf8");

    // Exact sourceKind enum and release evidence hierarchy in record-model skill docs.
    for (const kind of sourceKindEnum.options) {
      expect(recordModelSkill, `record-model/SKILL.md should list sourceKind '${kind}'`).toContain(
        `\`${kind}\``,
      );
    }
    for (const tier of Object.keys(RELEASE_EVIDENCE_PRIORITY)) {
      expect(recordModelSkill).toContain(tier);
      expect(recordModelRules).toContain(tier);
    }
    expect(recordModelSkill).not.toMatch(/`announcement`|"announcement"/);
    expect(recordModelRules).not.toMatch(/`announcement`|"announcement"/);

    // Exact timeBasis values & binding pricingStatus values in maintain-offers/SKILL.md.
    for (const basis of [
      "request_start",
      "request_end",
      "usage_occurred",
      "billing_recorded",
      "unknown",
    ]) {
      expect(maintainOffersSkill).toContain(basis);
    }
    for (const status of ["published", "unpriced", "inquiry_only", "free_preview"]) {
      expect(maintainOffersSkill).toContain(`\`${status}\``);
    }

    // Exact canonical typed refs in verify-events-and-results/SKILL.md (no standalone snapshot:/binding:).
    expect(verifyEventsSkill).toContain("model:<ns>/<slug>#snapshots/<key>");
    expect(verifyEventsSkill).toContain("service:<ns>/<provider>/<service>#bindings/<key>");
    expect(verifyEventsSkill).toContain("service:<ns>/<provider>/<service>#prices/<key>");
    expect(verifyEventsSkill).not.toMatch(/(?:^|[\s`(|])snapshot:/);
    expect(verifyEventsSkill).not.toMatch(/(?:^|[\s`(|])binding:/);

    // Exact 4-segment vocab path layout in manage-entities/SKILL.md.
    expect(manageEntitiesSkill).toContain("vocab/<domain>/<namespace>/<key>.jsonc");

    // Canonical tariff ID & historyDiff alignment in PR template.
    expect(prTemplate).toContain("service:alibaba/bailian/dashscope#prices/qwen4-max");
    expect(prTemplate).toContain("historyDiff");

    // Global hygiene across all skill markdowns, root guides, and GitHub templates.
    const checkedDocs = [
      join(REPO_ROOT, "CONTRIBUTING.md"),
      join(REPO_ROOT, "CONTRIBUTING.zh-CN.md"),
      join(REPO_ROOT, "AGENTS.md"),
      join(REPO_ROOT, ".github/ISSUE_TEMPLATE/price-or-spec-update.yml"),
      join(REPO_ROOT, ".github/PULL_REQUEST_TEMPLATE.md"),
      ...walkFiles(SKILLS_ROOT).filter((f) => f.endsWith(".md")),
    ];

    for (const absPath of checkedDocs) {
      const content = readFileSync(absPath, "utf8");
      const rel = relative(REPO_ROOT, absPath);
      const scrubbed = content.replace(/deepseek-v3(?:\.\d+)?/gi, "");

      expect(scrubbed, `${rel} must not mention internal v3/V3`).not.toMatch(/\bv3\b/i);
      expect(content, `${rel} must not contain file:/// links`).not.toMatch(/file:\/\/\//i);
      expect(content, `${rel} must not mention invalid repo_release`).not.toMatch(
        /\brepo_release\b/,
      );
      expect(content, `${rel} must not mention invalid billing_utc`).not.toMatch(/\bbilling_utc\b/);
      expect(content, `${rel} must not use invalid pricingStatus: "priced"`).not.toMatch(
        /pricingStatus["']?\s*[:=]\s*["']priced["']/i,
      );
      expect(content, `${rel} must not use invalid provider:...#prices/... ref`).not.toMatch(
        /provider:[^\s`"]+?#prices\//i,
      );
    }
  });

  test("all relative links in CONTRIBUTING*.md, AGENTS.md, PR template, and .agents/skills/** resolve cleanly", () => {
    const markdownFiles = [
      join(REPO_ROOT, "CONTRIBUTING.md"),
      join(REPO_ROOT, "CONTRIBUTING.zh-CN.md"),
      join(REPO_ROOT, "AGENTS.md"),
      join(REPO_ROOT, ".github/PULL_REQUEST_TEMPLATE.md"),
      ...walkFiles(SKILLS_ROOT).filter((f) => f.endsWith(".md")),
    ];

    const linkRe = /!?\[[^\]]*\]\(([^)]+)\)/g;
    for (const absPath of markdownFiles) {
      const raw = readFileSync(absPath, "utf8");
      const rel = relative(REPO_ROOT, absPath);
      const withoutCodeBlocks = raw.replace(/```[\s\S]*?```/g, "");
      let match = linkRe.exec(withoutCodeBlocks);
      while (match !== null) {
        const rawTarget = (match[1] ?? "").trim().split(/\s+/)[0] ?? "";
        match = linkRe.exec(withoutCodeBlocks);
        if (!rawTarget || /^(https?:|mailto:|#)/i.test(rawTarget)) continue;
        const cleanTarget = rawTarget.split("#")[0]?.split("?")[0] ?? "";
        if (!cleanTarget) continue;
        const resolved = resolve(dirname(absPath), cleanTarget);
        expect(
          existsSync(resolved),
          `Broken relative link in ${rel}: '${rawTarget}' -> '${resolved}'`,
        ).toBe(true);
      }
    }
  });
});

describe("skill examples/good*.jsonc schema validation", () => {
  test("every discovered examples/good*.jsonc file is mapped and passes parseEntityJsonc", () => {
    const discovered = walkFiles(SKILLS_ROOT)
      .filter((f) => /\/examples\/good[^/]*\.jsonc$/.test(f))
      .map((f) => relative(SKILLS_ROOT, f))
      .sort();

    expect(discovered).toEqual(Object.keys(GOOD_EXAMPLE_SCHEMAS).sort());

    for (const [relPath, schemaKind] of Object.entries(GOOD_EXAMPLE_SCHEMAS)) {
      const raw = readFileSync(join(SKILLS_ROOT, relPath), "utf8");
      const { diagnostics, value } = collectJsoncDiagnostics(raw, {
        file: relPath,
        allowFiniteFloats: schemaKind === "icon",
      });
      expect(diagnostics, `${relPath} JSONC diagnostics`).toEqual([]);
      if (Array.isArray(value)) {
        expect(value.length, `${relPath} array should be non-empty`).toBeGreaterThan(0);
        for (const item of value) {
          const parsed = ENTITY_SCHEMAS[schemaKind].parse(item);
          expect(parsed, `${relPath} item should parse as ${schemaKind}`).toBeTruthy();
        }
      } else {
        const parsed = parseEntityJsonc(schemaKind, raw);
        expect(parsed, `${relPath} should parse as ${schemaKind}`).toBeTruthy();
      }
    }
  });
});

describe("skill scripts execution on good and bad examples", () => {
  test("manage-entities/scripts/format-and-check.ts passes good examples, rejects bad examples, and formats comments safely", () => {
    const script = "manage-entities/scripts/format-and-check.ts";

    const goodVocab = runSkillScript(script, [
      "--check",
      "--kind",
      "vocab",
      ".agents/skills/manage-entities/examples/good.jsonc",
    ]);
    expect(goodVocab.exitCode, goodVocab.output).toBe(0);

    const goodOrg = runSkillScript(script, [
      "--check",
      "--kind",
      "org",
      ".agents/skills/manage-entities/examples/good-org.jsonc",
    ]);
    expect(goodOrg.exitCode, goodOrg.output).toBe(0);

    const goodProvider = runSkillScript(script, [
      "--check",
      "--kind",
      "provider",
      ".agents/skills/manage-entities/examples/good-provider.jsonc",
    ]);
    expect(goodProvider.exitCode, goodProvider.output).toBe(0);

    const goodResource = runSkillScript(script, [
      "--check",
      "--kind",
      "resource",
      ".agents/skills/manage-entities/examples/good-resource.jsonc",
    ]);
    expect(goodResource.exitCode, goodResource.output).toBe(0);

    const goodCoverage = runSkillScript(script, [
      "--check",
      "--kind",
      "coverage",
      ".agents/skills/manage-entities/examples/good-coverage.jsonc",
    ]);
    expect(goodCoverage.exitCode, goodCoverage.output).toBe(0);

    const badResource = runSkillScript(script, [
      "--check",
      "--kind",
      "resource",
      ".agents/skills/manage-entities/examples/bad.jsonc",
    ]);
    expect(badResource.exitCode).not.toBe(0);
    expect(badResource.output).toContain("DESC_BANNED_PRICE");
    expect(badResource.output).toContain("LINT_NO_HARDCODED_LOCAL_LINKS");

    const badCoverage = runSkillScript(script, [
      "--check",
      "--kind",
      "coverage",
      ".agents/skills/manage-entities/examples/bad-coverage.jsonc",
    ]);
    expect(badCoverage.exitCode).not.toBe(0);

    // Canonical org/provider paths enforce mandatory icon & 3-variant SVG completeness
    const tmpRoot = mkdtempSync(join(tmpdir(), "skill-entity-icon-"));
    try {
      const orgDir = join(tmpRoot, "org/demo/demo");
      const orgPath = join(orgDir, "org.jsonc");
      const iconsDir = join(orgDir, "icons");
      mkdirSync(orgDir, { recursive: true });
      const goodOrgJsonc = readFileSync(
        join(REPO_ROOT, ".agents/skills/manage-entities/examples/good-org.jsonc"),
        "utf8",
      );
      writeFileSync(orgPath, goodOrgJsonc, "utf8");

      const missingIconRes = runSkillScript(script, ["--check", "--kind", "org", orgPath]);
      expect(missingIconRes.exitCode).not.toBe(0);
      expect(missingIconRes.output).toContain("VENDOR_MISSING_ICON");

      mkdirSync(iconsDir, { recursive: true });
      writeFileSync(
        join(iconsDir, "color.svg"),
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect x="2" y="2" width="20" height="20" fill="#3B82F6"/></svg>\n',
        "utf8",
      );
      writeFileSync(
        join(iconsDir, "color.jsonc"),
        `${JSON.stringify(
          {
            variant: "color",
            source: "https://example.org/logo.svg",
            rightsUrl: "https://example.org/LICENSE",
            redistribution: "allowed",
            modification: "allowed",
            origin: "official",
            file: "color.svg",
            viewBox: "0 0 24 24",
            themes: ["light", "dark"],
            license: "MIT",
          },
          null,
          2,
        )}\n`,
        "utf8",
      );

      const incompleteVariantsRes = runSkillScript(script, ["--check", "--kind", "org", orgPath]);
      expect(incompleteVariantsRes.exitCode).not.toBe(0);
      expect(incompleteVariantsRes.output).toContain("ICON_SVG_INCOMPLETE_VARIANTS");

      writeFileSync(
        join(iconsDir, "mono.jsonc"),
        `${JSON.stringify(
          {
            variant: "mono",
            source: "https://example.org/logo.svg",
            rightsUrl: "https://example.org/LICENSE",
            redistribution: "allowed",
            modification: "allowed",
            origin: "derived",
            themes: ["any"],
            license: "MIT",
            recipe: {
              sourceVariant: "color",
              recipeVersion: "1.0.0",
              canvas: 24,
              scale: 0.9,
              monoColor: "currentColor",
              paddingRatio: 0.05,
            },
          },
          null,
          2,
        )}\n`,
        "utf8",
      );
      writeFileSync(
        join(iconsDir, "square-bg.jsonc"),
        `${JSON.stringify(
          {
            variant: "square-bg",
            source: "https://example.org/logo.svg",
            rightsUrl: "https://example.org/LICENSE",
            redistribution: "allowed",
            modification: "allowed",
            origin: "derived",
            themes: ["light", "dark"],
            license: "MIT",
            recipe: {
              sourceVariant: "color",
              recipeVersion: "1.0.0",
              canvas: 64,
              scale: 0.68,
              background: "#0B0F17",
              cornerRadius: 12,
              paddingRatio: 0.16,
            },
          },
          null,
          2,
        )}\n`,
        "utf8",
      );

      const completeOrgRes = runSkillScript(script, ["--check", "--kind", "org", orgPath]);
      expect(completeOrgRes.exitCode, completeOrgRes.output).toBe(0);

      const provDir = join(tmpRoot, "providers/orphan/api");
      const provPath = join(provDir, "provider.jsonc");
      mkdirSync(provDir, { recursive: true });
      writeFileSync(
        provPath,
        `${JSON.stringify(
          {
            name: "Orphan API",
            operator: "org:orphan/orphan",
            description: {
              "zh-CN": "这是一个用于测试图标覆盖校验逻辑的独立商业模型服务提供商示例记录。",
              en: "This standalone commercial model API provider fixture verifies mandatory icon enforcement.",
            },
            homepage: "https://orphan.example.org",
            supportedCurrencies: ["USD"],
          },
          null,
          2,
        )}\n`,
        "utf8",
      );
      const missingProvIconRes = runSkillScript(script, [
        "--check",
        "--kind",
        "provider",
        provPath,
      ]);
      expect(missingProvIconRes.exitCode).not.toBe(0);
      expect(missingProvIconRes.output).toContain("VENDOR_MISSING_ICON");
    } finally {
      rmSync(tmpRoot, { recursive: true, force: true });
    }
    expect(badCoverage.output).toContain("LINT_DUPLICATE_SOURCE_URL");
    expect(badCoverage.output).toContain("LINT_RETIRED_MODEL_ACTIVE_COVERAGE");

    // Verify comment-preserving --write on a temporary unformatted JSONC copy.
    const tmpDir = mkdtempSync(join(tmpdir(), "mr-skill-fmt-"));
    try {
      const tmpFile = join(tmpDir, "vocab.jsonc");
      const rawGood = readFileSync(
        join(SKILLS_ROOT, "manage-entities/examples/good.jsonc"),
        "utf8",
      );
      const messy = `// Keep this top comment!\n${rawGood.replace(/\n {2}/g, "\n    ").trimEnd()}`;
      writeFileSync(tmpFile, messy, "utf8");

      const checkFail = runSkillScript(script, ["--check", "--kind", "vocab", tmpFile]);
      expect(checkFail.exitCode).not.toBe(0);

      const writeOk = runSkillScript(script, ["--write", "--kind", "vocab", tmpFile]);
      expect(writeOk.exitCode, writeOk.output).toBe(0);

      const formatted = readFileSync(tmpFile, "utf8");
      expect(formatted).toContain("// Keep this top comment!");
      expect(formatted.endsWith("\n")).toBe(true);

      const checkPass = runSkillScript(script, ["--check", "--kind", "vocab", tmpFile]);
      expect(checkPass.exitCode, checkPass.output).toBe(0);

      // Verify path-based kind detection on 4-segment vocab/<domain>/<namespace>/<slug>.jsonc
      // vs legacy 3-segment vocab/<domain>/<slug>.jsonc (using `{}` so data fallback cannot trigger).
      const nestedVocabDir = join(tmpDir, "vocab/domains/core");
      mkdirSync(nestedVocabDir, { recursive: true });
      const nestedVocabFile = join(nestedVocabDir, "sample.jsonc");
      writeFileSync(nestedVocabFile, formatted, "utf8");
      const autoNested = runSkillScript(script, ["--check", nestedVocabFile]);
      expect(autoNested.exitCode, autoNested.output).toBe(0);
      expect(autoNested.output).toContain("(kind=vocab)");

      const nestedEmptyFile = join(nestedVocabDir, "empty.jsonc");
      writeFileSync(nestedEmptyFile, "{}\n", "utf8");
      const autoNestedEmpty = runSkillScript(script, ["--check", nestedEmptyFile]);
      expect(autoNestedEmpty.exitCode).not.toBe(0);
      expect(autoNestedEmpty.output).toContain("(kind=vocab)");
      expect(autoNestedEmpty.output).toContain("SCHEMA_VOCAB");

      const legacyVocabFile = join(tmpDir, "vocab/domains/legacy.jsonc");
      writeFileSync(legacyVocabFile, "{}\n", "utf8");
      const autoLegacy = runSkillScript(script, ["--check", legacyVocabFile]);
      expect(autoLegacy.exitCode).not.toBe(0);
      expect(autoLegacy.output).toContain("KIND_UNKNOWN");
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }

    // Verify auto-detection on a live repository vocab/<domain>/<namespace>/<slug>.jsonc file.
    const liveVocab = runSkillScript(script, ["--check", "vocab/channels/core/origin.jsonc"]);
    expect(liveVocab.exitCode, liveVocab.output).toBe(0);
    expect(liveVocab.output).toContain("(kind=vocab)");
  }, 120_000);

  test("record-model/scripts/check-model.ts passes all 3 good models and rejects bad.jsonc", () => {
    const script = "record-model/scripts/check-model.ts";

    for (const file of [
      ".agents/skills/record-model/examples/good.jsonc",
      ".agents/skills/record-model/examples/good-unpriced-preview.jsonc",
      ".agents/skills/record-model/examples/good-derivative.jsonc",
    ]) {
      const res = runSkillScript(script, [file]);
      expect(res.exitCode, `${file}\n${res.output}`).toBe(0);
      expect(res.output).toContain("PASS");
    }

    const badRes = runSkillScript(script, [".agents/skills/record-model/examples/bad.jsonc"]);
    expect(badRes.exitCode).not.toBe(0);
    expect(badRes.output).toContain("RELEASE_FABRICATED_MIDNIGHT");
    expect(badRes.output).toContain("INH_EMPTY_ARRAY_OVERRIDE");
    expect(badRes.output).toContain("AUTH_DERIVATIVE_LAB_IMPERSONATION");
    expect(badRes.output).toContain("FEATURE_UNVERIFIED_FALSE");
    expect(badRes.output).toContain("DESC_BANNED_PRICE");
  }, 120_000);

  test("maintain-offers/scripts/simulate-tariff.ts passes good tariffs/bindings and catches all real-repo rate traps", () => {
    const script = "maintain-offers/scripts/simulate-tariff.ts";

    const goodTariff = runSkillScript(script, [
      ".agents/skills/maintain-offers/examples/good.jsonc",
    ]);
    expect(goodTariff.exitCode, goodTariff.output).toBe(0);
    expect(goodTariff.output).toContain("SIM   CNY");
    expect(goodTariff.output).toContain("total=0.175");
    expect(goodTariff.output).toContain("total=8.75");
    expect(goodTariff.output).toContain("SIM   USD");
    expect(goodTariff.output).toContain("total=0.2625");

    const goodBinding = runSkillScript(script, [
      ".agents/skills/maintain-offers/examples/good-unpriced-binding.jsonc",
    ]);
    expect(goodBinding.exitCode, goodBinding.output).toBe(0);
    expect(goodBinding.output).toContain("PASS");

    const goodHoliday = runSkillScript(script, [
      ".agents/skills/maintain-offers/examples/good-holiday-schedule.jsonc",
    ]);
    expect(goodHoliday.exitCode, goodHoliday.output).toBe(0);
    expect(goodHoliday.output).toContain("2026-01-05T14:00:00+08:00 => status=priced total=0.4");
    expect(goodHoliday.output).toContain("2026-01-01T14:00:00+08:00 => status=priced total=0.2");
    expect(goodHoliday.output).toContain("2026-01-01T14:00:00+08:00 => status=priced total=0.03");

    // Verify live BytePlus Mini & Lite tariffs pass cleanly (no false positive on batch note text).
    const byteplusMini = runSkillScript(script, [
      "providers/bytedance/volcengine-ark/services/byteplus-modelark/prices/seed-2-0-mini.jsonc",
    ]);
    expect(byteplusMini.exitCode, byteplusMini.output).toBe(0);
    expect(byteplusMini.output).toContain("PASS  0 errors, 0 warnings.");

    const byteplusLite = runSkillScript(script, [
      "providers/bytedance/volcengine-ark/services/byteplus-modelark/prices/seed-2-0-lite.jsonc",
    ]);
    expect(byteplusLite.exitCode, byteplusLite.output).toBe(0);
    expect(byteplusLite.output).toContain("PASS  0 errors, 0 warnings.");

    // Verify explicit --tokens 128001 is honored on volume-tiered tariffs.
    const byteplusMini128k = runSkillScript(script, [
      "providers/bytedance/volcengine-ark/services/byteplus-modelark/prices/seed-2-0-mini.jsonc",
      "--tokens",
      "128001",
    ]);
    expect(byteplusMini128k.exitCode, byteplusMini128k.output).toBe(0);
    expect(byteplusMini128k.output).toContain("in=128001/");
    expect(byteplusMini128k.output).toContain("band=128k_to_256k");

    const good128k = runSkillScript(script, [
      ".agents/skills/maintain-offers/examples/good.jsonc",
      "--tokens",
      "128001",
    ]);
    expect(good128k.exitCode, good128k.output).toBe(0);
    expect(good128k.output).toContain("in=128001/");
    expect(good128k.output).toContain("band=gt-128k");

    // Verify live DeepSeek Flash 2027 derives 2027 peak/off-peak/holiday timestamps and resolves all priced.
    const deepseek2027 = runSkillScript(script, [
      "providers/deepseek/api/services/platform/prices/deepseek-flash-2027.jsonc",
    ]);
    expect(deepseek2027.exitCode, deepseek2027.output).toBe(0);
    expect(deepseek2027.output).toContain(
      "at=2027-01-04T14:00:00+08:00 => status=priced total=0.4",
    );
    expect(deepseek2027.output).toContain(
      "at=2027-01-04T02:00:00+08:00 => status=priced total=0.2",
    );
    expect(deepseek2027.output).toContain(
      "at=2027-01-01T14:00:00+08:00 => status=priced total=0.2",
    );
    expect(deepseek2027.output).toContain("PASS  0 errors, 0 warnings.");

    // Verify unresolved simulations (e.g. calendar_expired) fail with non-zero exit instead of PASS.
    const deepseekExpired = runSkillScript(script, [
      "providers/deepseek/api/services/platform/prices/deepseek-flash-2027.jsonc",
      "--at",
      "2029-06-01T14:00:00+08:00",
    ]);
    expect(deepseekExpired.exitCode).not.toBe(0);
    expect(deepseekExpired.output).toContain("calendar_expired");
    expect(deepseekExpired.output).toContain("SIM_ALL_UNRESOLVED");

    const badTariff = runSkillScript(script, [".agents/skills/maintain-offers/examples/bad.jsonc"]);
    expect(badTariff.exitCode).not.toBe(0);
    expect(badTariff.output).toContain("LINT_TARIFF_MISSING_COVERAGE");
    expect(badTariff.output).toContain("LINT_CACHE_WRITE_MISPRICED_AS_READ");
    expect(badTariff.output).toContain("LINT_INVERTED_OUTPUT_BELOW_INPUT");
    expect(badTariff.output).toContain("LINT_FAKE_ZERO_PRICE_FOR_UNPRICED");
  }, 120_000);

  test("verify-events-and-results/scripts/check-event-result.ts passes good event/arena result and rejects bad ones", () => {
    const script = "verify-events-and-results/scripts/check-event-result.ts";

    const goodEvent = runSkillScript(script, [
      ".agents/skills/verify-events-and-results/examples/good.jsonc",
    ]);
    expect(goodEvent.exitCode, goodEvent.output).toBe(0);
    expect(goodEvent.output).toContain("PASS");

    const goodArena = runSkillScript(script, [
      ".agents/skills/verify-events-and-results/examples/good-arena-result.jsonc",
    ]);
    expect(goodArena.exitCode, goodArena.output).toBe(0);
    expect(goodArena.output).toContain("PASS");

    const badEvent = runSkillScript(script, [
      ".agents/skills/verify-events-and-results/examples/bad.jsonc",
    ]);
    expect(badEvent.exitCode).not.toBe(0);
    expect(badEvent.output).toContain("AUTH_THIRD_PARTY_LIFECYCLE");
    expect(badEvent.output).toContain("LIFE_HARD_RETIREMENT_MISSING_TIMEZONE");
    expect(badEvent.output).toContain("EVENT_INFERRED_RETIREMENT_FORBIDDEN");

    const badArena = runSkillScript(script, [
      ".agents/skills/verify-events-and-results/examples/bad-arena-result.jsonc",
    ]);
    expect(badArena.exitCode).not.toBe(0);
    expect(badArena.output).toContain("RESULT_INDEPENDENCE_VIOLATION");
    expect(badArena.output).toContain("RESULT_KIND_BENCHMARK_MISMATCH");
    expect(badArena.output).toContain("LINT_BENCHMARK_EXECUTOR_UNIT_MISMATCH");
  }, 120_000);

  test("write-descriptions/scripts/check-description.ts passes all 5 canonical exemplars in good.jsonc (--strict & --compute-basis) and rejects bad.jsonc", () => {
    const script = "write-descriptions/scripts/check-description.ts";

    const goodStrict = runSkillScript(script, [
      ".agents/skills/write-descriptions/examples/good.jsonc",
      "--strict",
      "--compute-basis",
    ]);
    expect(goodStrict.exitCode, goodStrict.output).toBe(0);
    expect(goodStrict.output).toContain("PASS");
    for (const modelName of [
      "Hy4.1 flash",
      "Kimi K3.2 Flash",
      "Claude Opus 5.6",
      "GPT-Ada",
      "Gemini Helium",
    ]) {
      expect(goodStrict.output).toContain(modelName);
    }

    const badDesc = runSkillScript(script, [
      ".agents/skills/write-descriptions/examples/bad.jsonc",
    ]);
    expect(badDesc.exitCode).not.toBe(0);
    expect(badDesc.output).toContain("DESC_BANNED_PRICE");
    expect(badDesc.output).toContain("DESC_BANNED_BENCHMARK");
    expect(badDesc.output).toContain("DESC_BANNED_AVAILABILITY");
    expect(badDesc.output).toContain("DESC_BANNED_SUPERLATIVE");
    expect(badDesc.output).toContain("DESC_ZH_TRANSLATED_NUMERAL");
    expect(badDesc.output).toContain("DESC_BASIS_DRIFT");
  }, 120_000);

  test("manage-icons/scripts/check-icon.ts passes good manifests and rejects rights violations and unsafe SVGs", () => {
    const script = "manage-icons/scripts/check-icon.ts";

    const goodLinkOnly = runSkillScript(script, [
      ".agents/skills/manage-icons/examples/good.jsonc",
    ]);
    expect(goodLinkOnly.exitCode, goodLinkOnly.output).toBe(0);

    const goodRecipe = runSkillScript(script, [
      ".agents/skills/manage-icons/examples/good-recipe.jsonc",
    ]);
    expect(goodRecipe.exitCode, goodRecipe.output).toBe(0);

    const goodSvgColor = runSkillScript(script, [
      ".agents/skills/manage-icons/examples/good-svg-color.jsonc",
    ]);
    expect(goodSvgColor.exitCode, goodSvgColor.output).toBe(0);

    const goodMonoRecipe = runSkillScript(script, [
      ".agents/skills/manage-icons/examples/good-mono-recipe.jsonc",
    ]);
    expect(goodMonoRecipe.exitCode, goodMonoRecipe.output).toBe(0);

    const badIncompleteVariants = runSkillScript(script, [
      ".agents/skills/manage-icons/examples/bad-incomplete-variants.jsonc",
      "--check-variants",
    ]);
    expect(badIncompleteVariants.exitCode).not.toBe(0);
    expect(badIncompleteVariants.output).toContain("ICON_SVG_INCOMPLETE_VARIANTS");

    const badLinkOnlyFile = runSkillScript(script, [
      ".agents/skills/manage-icons/examples/bad.jsonc",
    ]);
    expect(badLinkOnlyFile.exitCode).not.toBe(0);

    const badProhibitedRecipe = runSkillScript(script, [
      ".agents/skills/manage-icons/examples/bad-recipe-prohibited.jsonc",
    ]);
    expect(badProhibitedRecipe.exitCode).not.toBe(0);
    expect(badProhibitedRecipe.output).toContain("RIGHTS_RECIPE_FORBIDDEN");

    const badUnsafeSvg = runSkillScript(script, [
      ".agents/skills/manage-icons/examples/good-recipe.jsonc",
      "--svg",
      ".agents/skills/manage-icons/examples/bad-unsafe.svg",
    ]);
    expect(badUnsafeSvg.exitCode).not.toBe(0);
    expect(badUnsafeSvg.output).toContain("FORBIDDEN_ELEMENT");
    expect(badUnsafeSvg.output).toContain("FORBIDDEN_URI_SCHEME");
    expect(badUnsafeSvg.output).toContain("FORBIDDEN_EVENT_HANDLER");
  }, 120_000);
});
