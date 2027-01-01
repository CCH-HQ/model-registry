import { describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { runCli } from "../tools/icons/cli.ts";
import {
  exportModelIconsPackage,
  parseArgs as parseExportArgs,
  syncPackageJsonExports,
} from "../tools/icons/export-package.ts";
import { parseStrictJsonc, validateIconMetadata } from "../tools/icons/jsonc.ts";
import {
  buildIconAttributionComment,
  computeAssetIdPrefix,
  computeSvgDigest,
  injectIconAttributionComment,
  inspectAndSanitizeSvg,
  verifyAssetIdPrefixes,
} from "../tools/icons/sanitize.ts";
import { buildIcons, checkIcons, evaluateRecipeGeometry } from "../tools/icons/synthesize.ts";

const REPO_ROOT = path.resolve(import.meta.dir, "..");
const FIXTURES_ROOT = path.join(REPO_ROOT, "fixtures", "icons");
const INVALID_ROOT = path.join(FIXTURES_ROOT, "invalid");

async function pathExists(p: string): Promise<boolean> {
  try {
    await stat(p);
    return true;
  } catch {
    return false;
  }
}

describe("Phase-1 SVG Icon Pipeline", () => {
  test("1. Open-licensed org builds color, synthesized mono (24x24), synthesized square-bg (64x64), and auto-discovered custom wordmark", async () => {
    const outDir = await mkdtemp(path.join(os.tmpdir(), "mr-icons-test-open-"));
    try {
      const result = await buildIcons({ rootDir: FIXTURES_ROOT, outDir });
      expect(result.violations).toEqual([]);

      const acme = result.manifest.entities["org:acme/acme"];
      expect(acme).toBeDefined();

      // color.svg (direct)
      const color = acme!.variants.color!;
      expect(color.status).toBe("ok");
      expect(color.provenance).toEqual({
        sourceEntity: "org:acme/acme",
        sourceVariant: "color",
        resolution: "direct",
      });
      expect(color.viewBox).toBe("0 0 64 64");
      expect(color.visibility?.lightVisible).toBe(true);
      expect(color.visibility?.darkVisible).toBe(true);

      // mono.svg (derived 24x24 currentColor)
      const mono = acme!.variants.mono!;
      expect(mono.status).toBe("ok");
      expect(mono.viewBox).toBe("0 0 24 24");
      expect(mono.provenance).toEqual({
        sourceEntity: "org:acme/acme",
        sourceVariant: "mono",
        resolution: "derived",
      });
      const monoSvg = await readFile(path.join(outDir, mono.outputFile!), "utf8");
      expect(monoSvg).toContain('viewBox="0 0 24 24"');
      expect(monoSvg).toContain("currentColor");
      expect(monoSvg).not.toContain("#2563EB");
      expect(monoSvg).not.toContain("#2563eb");

      // square-bg.svg (derived 64x64 with rounded background)
      const sq = acme!.variants["square-bg"]!;
      expect(sq.status).toBe("ok");
      expect(sq.viewBox).toBe("0 0 64 64");
      expect(sq.provenance).toEqual({
        sourceEntity: "org:acme/acme",
        sourceVariant: "square-bg",
        resolution: "derived",
      });
      const sqSvg = await readFile(path.join(outDir, sq.outputFile!), "utf8");
      expect(sqSvg).toContain('viewBox="0 0 64 64"');
      expect(sqSvg).toContain('rx="12"');
      expect(sq.visibility?.surfaceColor).toBe("#F8FAFC");
      expect(sq.visibility?.ok).toBe(true);

      // wordmark.svg (custom variant auto-discovered with zero hardcoded lists)
      const wordmark = acme!.variants.wordmark!;
      expect(wordmark).toBeDefined();
      expect(wordmark.status).toBe("ok");
      expect(wordmark.viewBox).toBe("0 0 160 40");
      expect(wordmark.provenance).toEqual({
        sourceEntity: "org:acme/acme",
        sourceVariant: "wordmark",
        resolution: "direct",
      });
      expect(await pathExists(path.join(outDir, wordmark.outputFile!))).toBe(true);
    } finally {
      await rm(outDir, { recursive: true, force: true });
    }
  });

  test("2. Restricted brand (prohibited + originalOnly), layoutOnly, colorOnly, and complex-gradient mono refusal", async () => {
    const outDir = await mkdtemp(path.join(os.tmpdir(), "mr-icons-test-rights-"));
    try {
      const result = await buildIcons({ rootDir: FIXTURES_ROOT, outDir });
      expect(result.violations).toEqual([]);

      // Strict brand: keeps original color.svg, refuses mono and square-bg synthesis
      const strict = result.manifest.entities["org:strict-brand/strict-brand"]!;
      expect(strict.variants.color?.status).toBe("ok");
      expect(strict.variants.color?.provenance.resolution).toBe("direct");
      expect(strict.variants.mono?.status).toBe("restricted_modification");
      expect(strict.variants.mono?.provenance.resolution).toBe("restricted");
      expect(strict.variants["square-bg"]?.status).toBe("restricted_modification");
      expect(strict.variants["square-bg"]?.provenance.resolution).toBe("restricted");
      expect(await pathExists(path.join(outDir, "org/strict-brand/strict-brand/mono.svg"))).toBe(
        false,
      );
      expect(
        await pathExists(path.join(outDir, "org/strict-brand/strict-brand/square-bg.svg")),
      ).toBe(false);

      // layoutOnly (org:nova/nova): allows square-bg with custom scale 0.62 & offset, refuses mono
      const nova = result.manifest.entities["org:nova/nova"]!;
      expect(nova.variants["square-bg"]?.status).toBe("ok");
      expect(nova.variants["square-bg"]?.provenance.resolution).toBe("derived");
      expect(nova.variants.mono?.status).toBe("restricted_modification");
      expect(await pathExists(path.join(outDir, "org/nova/nova/mono.svg"))).toBe(false);

      // colorOnly (org:color-only-lab/color-only-lab): auto-derives mono.svg (24x24 currentColor), refuses square-bg
      const colorOnly = result.manifest.entities["org:color-only-lab/color-only-lab"]!;
      expect(colorOnly.variants.mono?.status).toBe("ok");
      expect(colorOnly.variants.mono?.provenance.resolution).toBe("derived");
      expect(colorOnly.variants.mono?.viewBox).toBe("0 0 24 24");
      expect(colorOnly.variants["square-bg"]?.status).toBe("restricted_modification");

      // Multi-color gradient with modification=allowed (org:prism/prism): refuses unconditional mono flattening!
      const prism = result.manifest.entities["org:prism/prism"]!;
      expect(prism.variants.mono?.status).toBe("restricted_complex_color");
      expect(prism.variants.mono?.provenance.resolution).toBe("restricted");
      expect(await pathExists(path.join(outDir, "org/prism/prism/mono.svg"))).toBe(false);
    } finally {
      await rm(outDir, { recursive: true, force: true });
    }
  });

  test("3. linkOnly brand passes cleanly without .svg and FAILS when an .svg is accidentally committed", async () => {
    const validCheck = await checkIcons({ rootDir: FIXTURES_ROOT });
    expect(validCheck.ok).toBe(true);
    const linkOnly = validCheck.manifest.entities["org:link-only-lab/link-only-lab"]!;
    expect(linkOnly.variants.color?.status).toBe("link_only");
    expect(linkOnly.variants.color?.provenance.resolution).toBe("restricted");

    const invalidCheck = await checkIcons({
      rootDir: path.join(INVALID_ROOT, "link-only-with-svg"),
    });
    expect(invalidCheck.ok).toBe(false);
    expect(
      invalidCheck.violations.some((v) => v.code === "RIGHTS_REDISTRIBUTION_FORBIDDEN_FILE"),
    ).toBe(true);
  });

  test("4. Manual square-bg.svg override is preserved untouched and never overwritten by recipe", async () => {
    const sourceManualPath = path.join(FIXTURES_ROOT, "org/prism/prism/icons/square-bg.svg");
    const beforeSourceBytes = await readFile(sourceManualPath, "utf8");

    const outDir = await mkdtemp(path.join(os.tmpdir(), "mr-icons-test-manual-"));
    try {
      const result = await buildIcons({ rootDir: FIXTURES_ROOT, outDir });
      expect(result.violations).toEqual([]);

      const prismSq = result.manifest.entities["org:prism/prism"]!.variants["square-bg"]!;
      expect(prismSq.status).toBe("ok");
      expect(prismSq.manualOverride).toBe(true);
      expect(prismSq.provenance.resolution).toBe("direct");

      const outSvg = await readFile(path.join(outDir, prismSq.outputFile!), "utf8");
      // The manual handcrafted accent circle and #0F172A bg must remain (not replaced by recipe's #111827!)
      expect(outSvg).toContain("manual-accent-dot");
      expect(outSvg.toLowerCase()).toContain("#0f172a");
      expect(outSvg.toLowerCase()).not.toContain("#111827");

      // Source committed file on disk is 100% untouched byte-for-byte
      const afterSourceBytes = await readFile(sourceManualPath, "utf8");
      expect(afterSourceBytes).toBe(beforeSourceBytes);
    } finally {
      await rm(outDir, { recursive: true, force: true });
    }
  });

  test("5. Two SVGs both containing id='grad1' receive distinct non-colliding asset-scoped prefixes", async () => {
    const outDir = await mkdtemp(path.join(os.tmpdir(), "mr-icons-test-ids-"));
    try {
      const result = await buildIcons({ rootDir: FIXTURES_ROOT, outDir });
      expect(result.violations).toEqual([]);

      const novaPrefix = computeAssetIdPrefix("org:nova/nova", "color");
      const prismPrefix = computeAssetIdPrefix("org:prism/prism", "color");
      expect(novaPrefix).not.toBe(prismPrefix);
      expect(novaPrefix).toMatch(/^mr-[0-9a-f]{8}-$/);
      expect(prismPrefix).toMatch(/^mr-[0-9a-f]{8}-$/);

      const novaSvg = await readFile(path.join(outDir, "org/nova/nova/color.svg"), "utf8");
      const prismSvg = await readFile(path.join(outDir, "org/prism/prism/color.svg"), "utf8");

      expect(novaSvg).toContain(`id="${novaPrefix}grad1"`);
      expect(novaSvg).toContain(`url(#${novaPrefix}grad1)`);
      expect(novaSvg).toContain(`id="${novaPrefix}clip1"`);
      expect(novaSvg).toContain(`url(#${novaPrefix}clip1)`);
      expect(novaSvg).not.toContain('id="grad1"');

      expect(prismSvg).toContain(`id="${prismPrefix}grad1"`);
      expect(prismSvg).toContain(`url(#${prismPrefix}grad1)`);
      expect(prismSvg).not.toContain('id="grad1"');

      // Also verify aria-labelledby prefixing on org:acme/acme
      const acmePrefix = computeAssetIdPrefix("org:acme/acme", "color");
      const acmeSvg = await readFile(path.join(outDir, "org/acme/acme/color.svg"), "utf8");
      expect(acmeSvg).toContain(`aria-labelledby="${acmePrefix}title1"`);
      expect(acmeSvg).toContain(`id="${acmePrefix}title1"`);

      // Also verify xlink:href, mask, filter, aria-labelledby directly via sanitize.ts
      const complexSvg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 64 64" aria-labelledby="t1 d1">
        <title id="t1">Test</title>
        <desc id="d1">Desc</desc>
        <defs>
          <mask id="m1"><rect width="64" height="64" fill="#fff"/></mask>
          <filter id="f1"><feGaussianBlur stdDeviation="1"/></filter>
        </defs>
        <g id="g1" mask="url(#m1)" filter="url(#f1)"><circle cx="32" cy="32" r="20" fill="#2563EB"/></g>
        <use xlink:href="#g1"/>
      </svg>`;
      const sanitized = inspectAndSanitizeSvg(complexSvg, {
        entityId: "org:test/test",
        variant: "color",
      });
      expect(sanitized.violations).toEqual([]);
      const expectedPfx = computeAssetIdPrefix("org:test/test", "color");
      expect(
        verifyAssetIdPrefixes(sanitized.sanitizedSvg!, expectedPfx, {
          entityId: "org:test/test",
          variant: "color",
        }),
      ).toEqual([]);
      expect(sanitized.sanitizedSvg).toContain(`xlink:href="#${expectedPfx}g1"`);
      expect(sanitized.sanitizedSvg).toContain(`mask="url(#${expectedPfx}m1)"`);
      expect(sanitized.sanitizedSvg).toContain(`filter="url(#${expectedPfx}f1)"`);
      expect(sanitized.sanitizedSvg).toContain(
        `aria-labelledby="${expectedPfx}t1 ${expectedPfx}d1"`,
      );
    } finally {
      await rm(outDir, { recursive: true, force: true });
    }
  });

  test("6. Malicious SVGs (<script>, onload, external href, <foreignObject>, CSS @import, javascript:, bad viewBox) are strictly rejected", async () => {
    const checkMalicious = await checkIcons({
      rootDir: path.join(INVALID_ROOT, "malicious-svg"),
    });
    expect(checkMalicious.ok).toBe(false);
    const codes = new Set(checkMalicious.violations.map((v) => v.code));
    expect(codes.has("FORBIDDEN_ELEMENT")).toBe(true);
    expect(codes.has("FORBIDDEN_EVENT_HANDLER")).toBe(true);
    expect(codes.has("FORBIDDEN_EXTERNAL_REF")).toBe(true);

    const maliciousSamples: Array<{ name: string; svg: string; expectedCode: string }> = [
      {
        name: "iframe element",
        svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><iframe src="https://evil.example"/></svg>`,
        expectedCode: "FORBIDDEN_ELEMENT",
      },
      {
        name: "audio/video/embed/object",
        svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><video/><audio/><embed/><object/></svg>`,
        expectedCode: "FORBIDDEN_ELEMENT",
      },
      {
        name: "javascript URI",
        svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><a href="javascript:alert(1)"><circle cx="12" cy="12" r="8"/></a></svg>`,
        expectedCode: "FORBIDDEN_URI_SCHEME",
      },
      {
        name: "data:text/html URI",
        svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><a xlink:href="data:text/html,<script>alert(1)</script>"><rect width="10" height="10"/></a></svg>`,
        expectedCode: "FORBIDDEN_URI_SCHEME",
      },
      {
        name: "CSS @import",
        svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><style>@import url("https://evil.example/x.css");</style><circle cx="12" cy="12" r="8"/></svg>`,
        expectedCode: "FORBIDDEN_CSS_IMPORT",
      },
      {
        name: "CSS external url()",
        svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" style="fill: url(https://evil.example/grad.svg#g)"/></svg>`,
        expectedCode: "FORBIDDEN_CSS_EXTERNAL_URL",
      },
      {
        name: "protocol-relative external src",
        svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><image href="//evil.example/track.png" width="24" height="24"/></svg>`,
        expectedCode: "FORBIDDEN_EXTERNAL_REF",
      },
      {
        name: "missing or non-positive viewBox",
        svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 0 24"><circle cx="12" cy="12" r="8"/></svg>`,
        expectedCode: "INVALID_VIEWBOX",
      },
    ];

    for (const sample of maliciousSamples) {
      const res = inspectAndSanitizeSvg(sample.svg, {
        entityId: "org:test/sec",
        variant: "color",
      });
      expect(res.violations.length).toBeGreaterThan(0);
      expect(
        res.violations.some((v) => v.code === sample.expectedCode),
        `Expected ${sample.expectedCode} for ${sample.name}, got ${JSON.stringify(res.violations.map((v) => v.code))}`,
      ).toBe(true);
    }
  });

  test("7. Fallback chains preserve true provenance; provider hosted-lab borrowing and circular fallback are rejected", async () => {
    const valid = await checkIcons({ rootDir: FIXTURES_ROOT });
    expect(valid.ok).toBe(true);

    // model -> family -> org fallback with exact provenance
    const spark1 = valid.manifest.entities["model:acme/spark-1"]!;
    expect(spark1.variants.color?.status).toBe("fallback");
    expect(spark1.variants.color?.provenance.sourceEntity).toBe("org:acme/acme");
    expect(spark1.variants.color?.provenance.sourceVariant).toBe("color");
    expect(spark1.variants.color?.provenance.resolution).toBe("fallback");
    expect(spark1.variants["square-bg"]?.provenance.sourceEntity).toBe("org:acme/acme");

    // model -> family override (color from family:acme/spark-pro, square-bg from org:acme/acme)
    const sparkPro1 = valid.manifest.entities["model:acme/spark-pro-1"]!;
    expect(sparkPro1.variants.color?.provenance.sourceEntity).toBe("family:acme/spark-pro");
    expect(sparkPro1.variants.color?.provenance.resolution).toBe("fallback");
    expect(sparkPro1.variants["square-bg"]?.provenance.sourceEntity).toBe("org:acme/acme");
    expect(sparkPro1.variants["square-bg"]?.provenance.resolution).toBe("fallback");

    // Provider with explicit authorizedBrandOrg falls back cleanly
    const acmeCloud = valid.manifest.entities["provider:acme/acme-cloud"]!;
    expect(acmeCloud.variants.color?.status).toBe("fallback");
    expect(acmeCloud.variants.color?.provenance.sourceEntity).toBe("org:acme/acme");
    expect(acmeCloud.variants.color?.provenance.resolution).toBe("fallback");

    // Provider without authorizedBrandOrg does NOT borrow operator or hosted lab icon
    const relay = valid.manifest.entities["provider:relay/relay-api"]!;
    expect(relay.variants.color?.status).toBe("missing");
    expect(relay.variants.color?.provenance.resolution).toBe("missing");

    // Benchmark without explicit fallback does NOT borrow maintainer icon
    const bench = valid.manifest.entities["benchmark:evals/geo-bench"]!;
    expect(bench.variants.color?.status).toBe("missing");
    expect(bench.variants.color?.provenance.resolution).toBe("missing");

    // Provider explicitly attempting to borrow a hosted model lab's icon is REJECTED
    const badProvider = await checkIcons({
      rootDir: path.join(INVALID_ROOT, "provider-borrowed-lab"),
    });
    expect(badProvider.ok).toBe(false);
    expect(badProvider.violations.some((v) => v.code === "FORBIDDEN_PROVIDER_FALLBACK")).toBe(true);

    // Circular fallback chain is REJECTED
    const circular = await checkIcons({
      rootDir: path.join(INVALID_ROOT, "circular-fallback"),
    });
    expect(circular.ok).toBe(false);
    expect(circular.violations.some((v) => v.code === "CIRCULAR_FALLBACK")).toBe(true);
  });

  test("8. Byte-for-byte deterministic rebuild across two temp dirs, plus clipping, contrast, JSONC strictness & empty catalog", async () => {
    // Byte-for-byte deterministic icons:check on positive fixtures
    const check = await checkIcons({ rootDir: FIXTURES_ROOT });
    expect(check.ok).toBe(true);
    expect(check.deterministic).toBe(true);
    expect(check.violations).toEqual([]);
    expect(check.entityCount).toBeGreaterThanOrEqual(10);
    expect(check.generatedFileCount).toBeGreaterThanOrEqual(10);

    // Empty catalog succeeds cleanly with 0 entities
    const emptyDir = await mkdtemp(path.join(os.tmpdir(), "mr-icons-empty-"));
    try {
      const emptyCheck = await checkIcons({ rootDir: emptyDir });
      expect(emptyCheck.ok).toBe(true);
      expect(emptyCheck.deterministic).toBe(true);
      expect(emptyCheck.entityCount).toBe(0);
      expect(emptyCheck.generatedFileCount).toBe(0);
      expect(emptyCheck.violations).toEqual([]);
    } finally {
      await rm(emptyDir, { recursive: true, force: true });
    }

    // Clipping violation check
    const badGeom = await checkIcons({
      rootDir: path.join(INVALID_ROOT, "bad-geometry"),
    });
    expect(badGeom.ok).toBe(false);
    expect(badGeom.violations.some((v) => v.code === "ICON_CLIPPED")).toBe(true);

    // Clear-space violation check
    const clearSpace = evaluateRecipeGeometry(
      { minX: 0, minY: 0, width: 64, height: 64, raw: "0 0 64 64" },
      {
        sourceVariant: "color",
        recipeVersion: "1.0.0",
        canvas: 64,
        scale: 0.85,
        paddingRatio: 0.2,
      },
      { entityId: "org:test/pad", variant: "square-bg" },
    );
    expect(clearSpace.violations.some((v) => v.code === "CLEAR_SPACE_VIOLATION")).toBe(true);

    // Light/dark WCAG contrast check
    const lowContrast = await checkIcons({
      rootDir: path.join(INVALID_ROOT, "low-contrast"),
    });
    expect(lowContrast.ok).toBe(false);
    expect(lowContrast.violations.some((v) => v.code === "LOW_CONTRAST_LIGHT")).toBe(true);

    // Strict JSONC parser rejects trailing commas & duplicate keys (including escaped)
    const dup = parseStrictJsonc('{"a": 1, "\\u0061": 2}', "test.jsonc");
    expect(dup.violations.some((v) => v.code === "JSONC_DUPLICATE_KEY")).toBe(true);
    const trailing = parseStrictJsonc('{"a": 1,}', "test.jsonc");
    expect(trailing.violations.some((v) => v.code === "JSONC_PARSE_ERROR")).toBe(true);

    // Supports both numeric and decimal-string recipe fields plus optional license/evidence
    const decMeta = validateIconMetadata(
      {
        variant: "square-bg",
        source: "https://acme.example.com/brand",
        rightsUrl: "https://acme.example.com/brand/guidelines",
        redistribution: "allowed",
        modification: "allowed",
        origin: "derived",
        themes: ["light", "dark"],
        license: "MIT",
        evidence: { "/rightsUrl": "https://acme.example.com/brand/guidelines" },
        recipe: {
          sourceVariant: "color",
          recipeVersion: "1.0.0",
          canvas: 64,
          background: "#111827",
          scale: "0.68",
          offsetX: "0",
          offsetY: "-1",
          cornerRadius: "12",
          paddingRatio: "0.16",
        },
      },
      "square-bg",
      { entityId: "org:acme/acme", filePath: "square-bg.jsonc" },
    );
    expect(decMeta.violations).toEqual([]);
    expect(decMeta.metadata?.recipe?.scale).toBe(0.68);
    expect(decMeta.metadata?.recipe?.paddingRatio).toBe(0.16);
    expect(decMeta.metadata?.license).toBe("MIT");

    // Deterministic SVG digest stability
    expect(computeSvgDigest("<svg/>\r\n")).toBe(computeSvgDigest("<svg/>\n"));

    // CLI integration: check and build
    const cliCheckCode = await runCli(["check", "--root", FIXTURES_ROOT]);
    expect(cliCheckCode).toBe(0);

    const cliOut = await mkdtemp(path.join(os.tmpdir(), "mr-icons-cli-out-"));
    try {
      const cliBuildCode = await runCli(["build", "--root", FIXTURES_ROOT, "--out", cliOut]);
      expect(cliBuildCode).toBe(0);
      expect(await pathExists(path.join(cliOut, "manifest.json"))).toBe(true);
    } finally {
      await rm(cliOut, { recursive: true, force: true });
    }
  });

  test("9. Security regressions: out-of-range CSS escapes, marker shorthand URL, trailing CSS ID selector, and strict SVG element allowlist", () => {
    // 1. Out-of-range CSS hex escape (\ffffff) and UTF-16 surrogate (\d800) must not throw RangeError
    const cssEscapeSvg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><style>.a{content:"\\ffffff \\d800";fill:#111;}</style><rect class="a" x="8" y="8" width="48" height="48"/></svg>';
    expect(() =>
      inspectAndSanitizeSvg(cssEscapeSvg, {
        entityId: "org:test/escape",
        variant: "color",
        file: "escape.svg",
      }),
    ).not.toThrow();
    const cssEscapeRes = inspectAndSanitizeSvg(cssEscapeSvg, {
      entityId: "org:test/escape",
      variant: "color",
      file: "escape.svg",
    });
    expect(cssEscapeRes.violations).toEqual([]);

    // Obfuscated external URL with out-of-range escape still caught cleanly without crashing
    const obfuscatedExternalCss =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><style>.a{content:"\\ffffff";background:\\75\\72\\6c(https://evil.example/x.png);}</style><rect x="8" y="8" width="48" height="48"/></svg>';
    const obfuscatedRes = inspectAndSanitizeSvg(obfuscatedExternalCss, {
      entityId: "org:test/obf",
      variant: "color",
      file: "obf.svg",
    });
    expect(obfuscatedRes.violations.some((v) => v.code === "FORBIDDEN_CSS_EXTERNAL_URL")).toBe(
      true,
    );

    // 2. `marker` shorthand presentation attribute with external url(...) is rejected
    const markerUrlSvg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path d="M8 8 L56 56" stroke="#111" marker="url(https://evil.example/m.svg#dot)"/></svg>';
    const markerRes = inspectAndSanitizeSvg(markerUrlSvg, {
      entityId: "org:test/marker",
      variant: "color",
      file: "marker.svg",
    });
    expect(markerRes.violations.some((v) => v.code === "FORBIDDEN_EXTERNAL_REF")).toBe(true);

    // 3. Trailing CSS ID selector `#foo` at end of string is prefixed cleanly
    const trailingIdSvg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><style>#foo{fill:#111} #foo</style><rect id="foo" x="8" y="8" width="48" height="48"/></svg>';
    const trailingRes = inspectAndSanitizeSvg(trailingIdSvg, {
      entityId: "org:test/trailing",
      variant: "color",
      file: "trailing.svg",
    });
    const prefix = computeAssetIdPrefix("org:test/trailing", "color");
    expect(trailingRes.violations).toEqual([]);
    expect(trailingRes.sanitizedSvg).toContain(`#${prefix}foo{fill:#111}`);
    expect(trailingRes.sanitizedSvg).toContain(` #${prefix}foo</style>`);
    expect(trailingRes.sanitizedSvg).not.toMatch(/#foo(?![a-zA-Z0-9_-])/);

    // 4. Non-allowlisted elements (unknown custom elements, SMIL <animate>, <feImage>) are rejected
    const customTagSvg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><custom-widget><rect x="8" y="8" width="48" height="48" fill="#111"/></custom-widget></svg>';
    const customRes = inspectAndSanitizeSvg(customTagSvg, {
      entityId: "org:test/custom",
      variant: "color",
      file: "custom.svg",
    });
    expect(customRes.violations.some((v) => v.code === "DISALLOWED_ELEMENT")).toBe(true);

    const animateSvg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="8" y="8" width="48" height="48" fill="#111"><animate attributeName="x" from="0" to="10" dur="1s"/></rect></svg>';
    const animateRes = inspectAndSanitizeSvg(animateSvg, {
      entityId: "org:test/animate",
      variant: "color",
      file: "animate.svg",
    });
    expect(animateRes.violations.some((v) => v.code === "DISALLOWED_ELEMENT")).toBe(true);

    const feImageSvg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><filter id="f1"><feImage href="https://evil.example/track.png"/></filter></defs><rect x="8" y="8" width="48" height="48" filter="url(#f1)"/></svg>';
    const feImageRes = inspectAndSanitizeSvg(feImageSvg, {
      entityId: "org:test/feimage",
      variant: "color",
      file: "feimage.svg",
    });
    expect(feImageRes.violations.some((v) => v.code === "FORBIDDEN_ELEMENT")).toBe(true);
  });

  test("10. export-package --sync preserves hand-maintained files & package.json version while updating generated assets, pruning stale files, and syncing package.json exports", async () => {
    const outDir = await mkdtemp(path.join(os.tmpdir(), "mr-icons-sync-test-"));
    try {
      // Seed a simulated existing CCH-HQ/model-icons repository with hand-maintained files
      await mkdir(path.join(outDir, "assets"), { recursive: true });
      await mkdir(path.join(outDir, "demo"), { recursive: true });
      await mkdir(path.join(outDir, ".github/workflows"), { recursive: true });
      await mkdir(path.join(outDir, "src/core"), { recursive: true });
      await mkdir(path.join(outDir, "src/react"), { recursive: true });
      await mkdir(path.join(outDir, "scripts"), { recursive: true });
      await mkdir(path.join(outDir, "tests"), { recursive: true });
      for (const variant of ["color", "mono", "square-bg", "circle-bg"]) {
        await mkdir(path.join(outDir, "svg", variant), { recursive: true });
        await writeFile(
          path.join(outDir, "svg", variant, "stale-deleted.svg"),
          "<svg viewBox='0 0 24 24'/>\n",
          "utf8",
        );
      }
      await mkdir(path.join(outDir, "src/icons"), { recursive: true });
      await writeFile(
        path.join(outDir, "src/icons/stale-deleted.ts"),
        "export default null;\n",
        "utf8",
      );

      const handMaintained: Record<string, string> = {
        "README.md": "# @cch-hq/model-icons\nHand-maintained README\n",
        "README.zh-CN.md": "# @cch-hq/model-icons\n中文说明\n",
        "assets/preview-card.png": "FAKE_PNG_BYTES_V1",
        "demo/index.html": "<!doctype html><title>Model Icons Demo</title>\n",
        ".github/workflows/publish.yml": "name: Publish Package\non:\n  push:\n    tags: ['v*']\n",
        "src/core/match.ts": "export const handMaintainedCore = true;\n",
        "src/react/components.tsx": "export const handMaintainedReact = true;\n",
        "scripts/build.ts": "console.log('hand-maintained build');\n",
        "tests/matching.test.ts": "// hand-maintained test\n",
      };
      for (const [relPath, content] of Object.entries(handMaintained)) {
        await writeFile(path.join(outDir, relPath), content, "utf8");
      }

      const wildcardPkgText = `${JSON.stringify(
        {
          name: "@cch-hq/model-icons",
          version: "1.4.2",
          files: ["dist", "svg", "LICENSE", "README.md"],
          repository: {
            type: "git",
            url: "git+https://github.com/CCH-HQ/model-icons.git",
          },
          scripts: {
            build: "bun run scripts/build.ts",
            prepublishOnly: "bun run build",
            typecheck: "tsc --noEmit",
            test: "bun test",
          },
          exports: {
            ".": {
              types: "./dist/index.d.ts",
              import: "./dist/index.mjs",
              require: "./dist/index.cjs",
            },
            "./icons/*": {
              types: "./dist/icons/*.d.ts",
              import: "./dist/icons/*.mjs",
              require: "./dist/icons/*.cjs",
            },
            "./svg/*": "./svg/*",
            "./manifest.json": "./svg/manifest.json",
          },
        },
        null,
        2,
      )}\n`;
      await writeFile(path.join(outDir, "package.json"), wildcardPkgText, "utf8");

      // 1. Run --sync against wildcard package.json repo
      const firstRun = await exportModelIconsPackage({
        registryRoot: FIXTURES_ROOT,
        outDir,
        sync: true,
        silent: true,
      });
      expect(firstRun.syncMode).toBe(true);
      expect(firstRun.version).toBe("1.4.2");
      expect(firstRun.iconCount).toBe(5); // acme, color-only-lab, nova, prism, spark-pro
      expect(firstRun.staleFilesRemoved).toBe(5); // 4 SVG variants + 1 src/icons module
      expect(firstRun.packageJsonUpdated).toBe(false);

      // Every hand-maintained file and package.json must remain byte-for-byte untouched
      expect(await readFile(path.join(outDir, "package.json"), "utf8")).toBe(wildcardPkgText);
      for (const [relPath, expectedContent] of Object.entries(handMaintained)) {
        expect(await readFile(path.join(outDir, relPath), "utf8")).toBe(expectedContent);
      }

      // Stale deleted icon files must be cleanly pruned
      for (const variant of ["color", "mono", "square-bg", "circle-bg"]) {
        expect(await pathExists(path.join(outDir, "svg", variant, "stale-deleted.svg"))).toBe(
          false,
        );
      }
      expect(await pathExists(path.join(outDir, "src/icons/stale-deleted.ts"))).toBe(false);

      // Generated svg/, manifest.json, src/generated/, and src/icons/ must be accurate
      const manifest = JSON.parse(
        await readFile(path.join(outDir, "svg/manifest.json"), "utf8"),
      ) as {
        packageVersion: string;
        iconCount: number;
        icons: Array<{ slug: string }>;
      };
      expect(manifest.packageVersion).toBe("1.4.2");
      expect(manifest.iconCount).toBe(5);
      expect(manifest.icons.map((i) => i.slug)).toEqual([
        "acme",
        "color-only-lab",
        "nova",
        "prism",
        "spark-pro",
      ]);

      for (const slug of ["acme", "color-only-lab", "nova", "prism", "spark-pro"]) {
        for (const variant of ["color", "mono", "square-bg", "circle-bg"]) {
          expect(await pathExists(path.join(outDir, "svg", variant, `${slug}.svg`))).toBe(true);
        }
        expect(await pathExists(path.join(outDir, "src/icons", `${slug}.ts`))).toBe(true);
      }
      const catalogTs = await readFile(path.join(outDir, "src/generated/catalog-data.ts"), "utf8");
      const svgDataTs = await readFile(path.join(outDir, "src/generated/svg-data.ts"), "utf8");
      const iconsIndexTs = await readFile(path.join(outDir, "src/icons/index.ts"), "utf8");
      expect(catalogTs).toContain("org:strict-brand/strict-brand");
      expect(catalogTs).toContain("org:link-only-lab/link-only-lab");
      expect(svgDataTs).toContain('"acme"');
      expect(iconsIndexTs).toContain("./acme.js");
      expect(iconsIndexTs).not.toContain("stale-deleted");

      // Idempotent second run produces zero diff and zero stale removals
      const secondRun = await exportModelIconsPackage({
        registryRoot: FIXTURES_ROOT,
        outDir,
        sync: true,
        silent: true,
      });
      expect(secondRun.staleFilesRemoved).toBe(0);
      expect(secondRun.packageJsonUpdated).toBe(false);
      expect(await readFile(path.join(outDir, "src/generated/catalog-data.ts"), "utf8")).toBe(
        catalogTs,
      );

      // 2. Test explicit per-icon package.json "exports" synchronization (updates ONLY exports)
      const explicitPkg = {
        name: "@cch-hq/model-icons",
        version: "2.3.4",
        files: ["dist", "svg", "README.md"],
        repository: {
          type: "git",
          url: "git+https://github.com/CCH-HQ/model-icons.git",
        },
        scripts: {
          build: "bun run scripts/build.ts",
          prepublishOnly: "bun run build",
        },
        exports: {
          ".": {
            types: "./dist/index.d.ts",
            import: "./dist/index.mjs",
            require: "./dist/index.cjs",
          },
          "./icons/stale-deleted": {
            types: "./dist/icons/stale-deleted.d.ts",
            import: "./dist/icons/stale-deleted.mjs",
            require: "./dist/icons/stale-deleted.cjs",
          },
          "./icons/acme": {
            types: "./dist/icons/acme.d.ts",
            import: "./dist/icons/acme.mjs",
            require: "./dist/icons/acme.cjs",
          },
          "./styles.css": "./dist/styles.css",
        },
      };
      await writeFile(
        path.join(outDir, "package.json"),
        `${JSON.stringify(explicitPkg, null, 2)}\n`,
        "utf8",
      );

      const explicitRun = await exportModelIconsPackage({
        registryRoot: FIXTURES_ROOT,
        outDir,
        sync: true,
        silent: true,
      });
      expect(explicitRun.version).toBe("2.3.4");
      expect(explicitRun.packageJsonUpdated).toBe(true);

      const updatedPkg = JSON.parse(
        await readFile(path.join(outDir, "package.json"), "utf8"),
      ) as typeof explicitPkg & { exports: Record<string, unknown> };
      expect(updatedPkg.version).toBe("2.3.4");
      expect(updatedPkg.scripts).toEqual(explicitPkg.scripts);
      expect(updatedPkg.files).toEqual(explicitPkg.files);
      expect(updatedPkg.repository).toEqual(explicitPkg.repository);
      expect(updatedPkg.exports["."]).toEqual(explicitPkg.exports["."]);
      expect(updatedPkg.exports["./styles.css"]).toBe("./dist/styles.css");
      expect(updatedPkg.exports["./icons/stale-deleted"]).toBeUndefined();
      expect(updatedPkg.exports["./icons/acme"]).toEqual({
        types: "./dist/icons/acme.d.ts",
        import: "./dist/icons/acme.mjs",
        require: "./dist/icons/acme.cjs",
      });
      expect(updatedPkg.exports["./icons/spark-pro"]).toEqual({
        types: "./dist/icons/spark-pro.d.ts",
        import: "./dist/icons/spark-pro.mjs",
        require: "./dist/icons/spark-pro.cjs",
      });

      // Second explicit-exports run must be idempotent (no further writes)
      const explicitRepeat = syncPackageJsonExports(outDir, [
        "acme",
        "color-only-lab",
        "nova",
        "prism",
        "spark-pro",
      ]);
      expect(explicitRepeat.updated).toBe(false);
      expect(explicitRepeat.preservedVersion).toBe("2.3.4");

      // 3. Test minimal package.json missing "./icons/*" receives standard icon subpaths only
      const minimalPkg = {
        name: "@cch-hq/model-icons",
        version: "3.0.0",
        scripts: { prepublishOnly: "bun run build" },
        exports: { ".": "./dist/index.mjs" },
      };
      await writeFile(
        path.join(outDir, "package.json"),
        `${JSON.stringify(minimalPkg, null, 2)}\n`,
        "utf8",
      );
      const minimalSync = syncPackageJsonExports(outDir, ["acme"]);
      expect(minimalSync.updated).toBe(true);
      expect(minimalSync.preservedVersion).toBe("3.0.0");
      const minimalUpdated = JSON.parse(
        await readFile(path.join(outDir, "package.json"), "utf8"),
      ) as { version: string; scripts: Record<string, string>; exports: Record<string, unknown> };
      expect(minimalUpdated.version).toBe("3.0.0");
      expect(minimalUpdated.scripts).toEqual({ prepublishOnly: "bun run build" });
      expect(minimalUpdated.exports["."]).toBe("./dist/index.mjs");
      expect(minimalUpdated.exports["./icons/*"]).toEqual({
        types: "./dist/icons/*.d.ts",
        import: "./dist/icons/*.mjs",
        require: "./dist/icons/*.cjs",
      });
      expect(minimalUpdated.exports["./svg/*"]).toBe("./svg/*");
      expect(minimalUpdated.exports["./manifest.json"]).toBe("./svg/manifest.json");

      // 4. Verify CLI argument parsing for --sync and --version
      const parsedSync = parseExportArgs(["--out", outDir, "--sync"]);
      expect(parsedSync.sync).toBe(true);
      expect(parsedSync.version).toBeUndefined();
      const parsedVer = parseExportArgs(["--out", outDir, "--version", "9.8.7"]);
      expect(parsedVer.sync).toBe(false);
      expect(parsedVer.version).toBe("9.8.7");
    } finally {
      await rm(outDir, { recursive: true, force: true });
    }
  });

  test("11. Attributed brand icons enforce XML attribution comments and export with zero dark/black tile backgrounds", async () => {
    const tmpRoot = await mkdtemp(path.join(os.tmpdir(), "mr-icon-attr-test-"));
    const outDir = await mkdtemp(path.join(os.tmpdir(), "mr-icon-attr-export-"));
    try {
      const orgDir = path.join(tmpRoot, "org", "acme-attr", "acme-attr");
      const iconsDir = path.join(orgDir, "icons");
      await mkdir(iconsDir, { recursive: true });
      await writeFile(
        path.join(orgDir, "org.jsonc"),
        `${JSON.stringify(
          {
            id: "org:acme-attr/acme-attr",
            slug: "acme-attr",
            name: "Acme Attr",
            kind: "lab",
            website: "https://acme-attr.example",
          },
          null,
          2,
        )}\n`,
        "utf8",
      );

      // Pure white mark (low contrast on light surface) — must be remapped to dark ink on crisp white tile, NEVER black tile!
      const rawSvg =
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="#FFFFFF"/></svg>\n';
      const meta = {
        variant: "color",
        source: "https://acme-attr.example/brand/logo.svg",
        rightsUrl: "https://acme-attr.example/brand",
        redistribution: "attributed",
        modification: "prohibited",
        origin: "official",
        file: "color.svg",
        themes: ["dark"],
        license: "Trademark-Attribution",
      };
      await writeFile(path.join(iconsDir, "color.jsonc"), `${JSON.stringify(meta, null, 2)}\n`);
      await writeFile(path.join(iconsDir, "color.svg"), rawSvg, "utf8");

      // Without attribution comment, checkIcons MUST fail with MISSING_ATTRIBUTION_COMMENT
      const missingRes = await checkIcons({ rootDir: tmpRoot });
      expect(missingRes.ok).toBe(false);
      expect(missingRes.violations.some((v) => v.code === "MISSING_ATTRIBUTION_COMMENT")).toBe(
        true,
      );

      // With canonical XML attribution comment, checkIcons MUST pass
      const commentedSvg = `${injectIconAttributionComment(
        rawSvg.trim(),
        buildIconAttributionComment({
          source: meta.source,
          owner: "Acme Attr",
        }),
      )}\n`;
      await writeFile(path.join(iconsDir, "color.svg"), commentedSvg, "utf8");

      const okRes = await checkIcons({ rootDir: tmpRoot });
      expect(okRes.violations).toEqual([]);
      expect(okRes.ok).toBe(true);

      // Export package: attributed icon MUST be exported with XML comments on all 4 variants and NEVER a dark tile!
      const exported = await exportModelIconsPackage({
        registryRoot: tmpRoot,
        outDir,
        version: "0.1.0",
        silent: true,
      });
      expect(exported.iconCount).toBe(1);
      for (const variant of ["color", "mono", "square-bg", "circle-bg"]) {
        const variantSvg = await readFile(
          path.join(outDir, "svg", variant, "acme-attr.svg"),
          "utf8",
        );
        expect(variantSvg).toContain("<!-- Source: https://acme-attr.example/brand/logo.svg");
        expect(variantSvg.toLowerCase()).toContain("trademark");
      }
      const squareBgSvg = await readFile(
        path.join(outDir, "svg", "square-bg", "acme-attr.svg"),
        "utf8",
      );
      const rectTagMatch = squareBgSvg.match(/<rect\b[^>]*>/i);
      expect(rectTagMatch).not.toBeNull();
      const rectTag = rectTagMatch![0].toLowerCase();
      expect(rectTag).not.toContain('fill="#0b0f17"');
      expect(rectTag).not.toContain('fill="#111827"');
      expect(rectTag).not.toContain('fill="#000000"');
      expect(rectTag).toMatch(/fill="#(?:fff|ffffff)"/);
      expect(squareBgSvg).toContain("<!-- Source: https://acme-attr.example/brand/logo.svg");
      expect(squareBgSvg.toLowerCase()).toContain('fill="#111827"');
    } finally {
      await rm(tmpRoot, { recursive: true, force: true });
      await rm(outDir, { recursive: true, force: true });
    }
  });
});
