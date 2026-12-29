import {
  canonicalizeJson,
  encodeJsonPointer,
  getByJsonPointer,
  makeDiagnostic,
  type RegistryCatalog,
  type RuleDiagnostic,
  sha256Hex,
} from "./types.ts";

export interface DescriptionBasisLike {
  factPaths: string[];
  revision?: string;
  factFingerprint: string;
  reviewedAt?: string;
  warningOverrides?: Array<{ term: string; context: string }>;
}

interface BannedPatternRule {
  ruleId: string;
  category: "superlative" | "price" | "benchmark" | "availability";
  regex: RegExp;
  label: string;
}

const PLACEHOLDER_RE =
  /^(?:tbd|todo|tba|n\/a|none|placeholder|coming\s+soon|pending|xxx+|\.{3,}|待补充|暂无|占位|待定|待完善)$/i;

const EMBEDDED_PLACEHOLDER_RE =
  /(?:^|[\s，。,.;:!?()（）])(?:TBD|TODO|TBA|FIXME|待补充|待完善|占位符)(?=$|[\s，。,.;:!?()（）])/i;

const BANNED_PATTERNS: BannedPatternRule[] = [
  // Time-decaying superlatives / hype
  {
    ruleId: "DESC_BANNED_SUPERLATIVE",
    category: "superlative",
    regex:
      /(?:最新|最先进|最强|史上最强|全球第一|世界第一|行业领先|\bSOTA\b|\bstate-of-the-art\b|\bstate of the art\b|\blatest\b|\bmost advanced\b|\bbest-in-class\b|\bworld's best\b|\b#1\b)/i,
    label: "time-decaying superlative or marketing hype",
  },
  // Live prices / commercial currency amounts
  {
    ruleId: "DESC_BANNED_PRICE",
    category: "price",
    regex:
      /(?:[$¥￥€£]\s*\d+(?:\.\d+)?|\d+(?:\.\d+)?\s*(?:美元|元|人民币)(?!\s*(?:素|件|组|年|月|日|代|宇宙|数据|信息|认知|学习|编程|语言|模型|架构|层|节点|特征))|\d+(?:\.\d+)?\s*(?:CNY|USD|EUR|GBP|JPY)\b|\b(?:CNY|USD|EUR|GBP|JPY)\s*(?:\(\s*\d+(?:\.\d+)?\s*\)|\d+(?:\.\d+)?)|\d+(?:\.\d+)?\s*(?:美元|元|人民币|CNY|USD|EUR|GBP|JPY)?\s*\/\s*(?:百万|千|1M|M|1K|K)\s*(?:tokens|Token)?|\d+(?:\.\d+)?\s*(?:美元|元|人民币|CNY|USD|EUR|GBP|JPY)\s*\/\s*(?:次|页|分钟|小时|张|首|秒|条)|\d+\.\d+\s*\/\s*(?:次|页|分钟|小时|张|首)|\/\s*(?:1?M|1?K)\s*tokens|\bper\s+million\s+tokens\b|限时折扣|半价优惠|\d+折优惠)/i,
    label: "live pricing or discount amount",
  },
  // Benchmark scores / leaderboard rankings
  {
    ruleId: "DESC_BANNED_BENCHMARK",
    category: "benchmark",
    regex:
      /(?:\b(?:SWE-bench|GPQA|MMLU|AIME|LiveCodeBench|MMMU|Terminal-Bench|HLE|Arena)\b[^。.\n]{0,40}\d+(?:\.\d+)?%|\bElo\s*(?:score\s*)?\d{3,4}\b|\bscored\s+\d+(?:\.\d+)?%|\branked\s*#\d+|排名第[一二三四五\d]|得分\s*\d+(?:\.\d+)?)/i,
    label: "benchmark score or leaderboard ranking",
  },
  // Live availability / rollout status
  {
    ruleId: "DESC_BANNED_AVAILABILITY",
    category: "availability",
    regex:
      /(?:现已上线|现已开放|目前可用|即将上线|公测中|灰度发布中|限量内测中|\bnow available\b|\bavailable today\b|\bcurrently available\b|\brolling out now\b|\bcoming soon\b|\bin open beta\b)/i,
    label: "live availability or rollout status claim",
  },
];

/**
 * Compute the deterministic SHA-256 fingerprint for a set of JSON Pointer `factPaths`
 * against an entity document (Spec §7.2, T21).
 */
export function computeFactFingerprint(entityData: unknown, factPaths: readonly string[]): string {
  const uniqueSorted = [...new Set(factPaths)].sort();
  const payload: Record<string, unknown> = {};
  for (const pointer of uniqueSorted) {
    const lookup = getByJsonPointer(entityData, pointer);
    payload[pointer] = lookup.found ? lookup.value : "__MISSING__";
  }
  return `sha256:${sha256Hex(canonicalizeJson(payload))}`;
}

/** Count non-whitespace characters for `zh-CN` advisory length check (target: 120–240). */
export function countZhChars(text: string): number {
  return text.replace(/\s+/g, "").length;
}

/** Count English words for `en` advisory length check (target: 70–140). */
export function countEnWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) {
    return 0;
  }
  return trimmed.split(/\s+/).length;
}

export interface DescriptionAuditOptions {
  entityId: string;
  file: string;
  raw: string;
  entityData: unknown;
  description: Record<string, string> | undefined;
  descriptionBasis?: Record<string, DescriptionBasisLike>;
  /** True for formal public models where 120–240 CJK / 70–140 word advisory guidance applies. */
  isFormalModel: boolean;
  /** Base JSON Pointer prefix (empty for root entity, e.g. `/snapshots/r1` for inline snapshot). */
  basePointer?: string;
}

function isTermOverridden(
  matchedText: string,
  overrides: Array<{ term: string; context: string }> | undefined,
): boolean {
  if (!overrides || overrides.length === 0) {
    return false;
  }
  const needle = matchedText.trim().toLowerCase();
  return overrides.some((ov) => ov.term.trim().toLowerCase() === needle);
}

/** Validate bilingual description & `descriptionBasis` invariants for a single entity. */
export function validateEntityDescription(options: DescriptionAuditOptions): RuleDiagnostic[] {
  const diagnostics: RuleDiagnostic[] = [];
  const prefix = options.basePointer ?? "";
  const desc = options.description;

  if (!desc) {
    diagnostics.push(
      makeDiagnostic({
        ruleId: "DESC_MISSING_LOCALE",
        severity: "error",
        file: options.file,
        raw: options.raw,
        pointer: `${prefix}/description`,
        message: `Entity '${options.entityId}' is missing mandatory bilingual description ('zh-CN' and 'en').`,
      }),
    );
    return diagnostics;
  }

  // 1. Mandatory zh-CN & en presence
  for (const requiredLocale of ["zh-CN", "en"] as const) {
    const val = desc[requiredLocale];
    if (typeof val !== "string" || val.trim().length === 0) {
      diagnostics.push(
        makeDiagnostic({
          ruleId: "DESC_MISSING_LOCALE",
          severity: "error",
          file: options.file,
          raw: options.raw,
          pointer: `${prefix}${encodeJsonPointer(["description", requiredLocale])}`,
          message: `Entity '${options.entityId}' is missing mandatory '${requiredLocale}' description.`,
          fix: `Provide an original, fact-grounded '${requiredLocale}' description.`,
        }),
      );
    }
  }

  const zh = desc["zh-CN"]?.trim() ?? "";
  const en = desc.en?.trim() ?? "";

  // 2. Reject identical copy-paste across zh-CN and en
  if (zh.length > 0 && en.length > 0 && zh === en) {
    diagnostics.push(
      makeDiagnostic({
        ruleId: "DESC_IDENTICAL_BILINGUAL",
        severity: "error",
        file: options.file,
        raw: options.raw,
        pointer: `${prefix}/description`,
        message: `Entity '${options.entityId}' has identical text in 'zh-CN' and 'en' (copy-paste placeholder).`,
        fix: "Write independent idiomatic Simplified Chinese and English descriptions.",
      }),
    );
  }

  // 3. Per-locale checks (auto-discovers any extra locales beyond zh-CN & en)
  for (const [locale, text] of Object.entries(desc)) {
    const trimmed = text.trim();
    const pointer = `${prefix}${encodeJsonPointer(["description", locale])}`;
    if (trimmed.length === 0) {
      diagnostics.push(
        makeDiagnostic({
          ruleId: "DESC_EMPTY_LOCALE",
          severity: "error",
          file: options.file,
          raw: options.raw,
          pointer,
          message: `Description locale '${locale}' on '${options.entityId}' is empty.`,
        }),
      );
      continue;
    }

    if (PLACEHOLDER_RE.test(trimmed)) {
      diagnostics.push(
        makeDiagnostic({
          ruleId: "DESC_PLACEHOLDER",
          severity: "error",
          file: options.file,
          raw: options.raw,
          pointer,
          message: `Description locale '${locale}' on '${options.entityId}' contains placeholder text '${trimmed}'.`,
          fix: "Replace placeholder text with verified bilingual prose.",
        }),
      );
      continue;
    }

    const embeddedPlaceholder = EMBEDDED_PLACEHOLDER_RE.exec(trimmed);
    if (embeddedPlaceholder) {
      diagnostics.push(
        makeDiagnostic({
          ruleId: "DESC_PLACEHOLDER",
          severity: "error",
          file: options.file,
          raw: options.raw,
          pointer,
          message: `Description locale '${locale}' on '${options.entityId}' contains embedded placeholder marker '${embeddedPlaceholder[0].trim()}'.`,
          fix: "Replace placeholder marker with verified bilingual prose.",
        }),
      );
    }

    const overrides = options.descriptionBasis?.[locale]?.warningOverrides;
    for (const pat of BANNED_PATTERNS) {
      const m = pat.regex.exec(trimmed);
      if (m && !isTermOverridden(m[0], overrides)) {
        diagnostics.push(
          makeDiagnostic({
            ruleId: pat.ruleId,
            severity: "error",
            file: options.file,
            raw: options.raw,
            pointer,
            message: `Description '${locale}' on '${options.entityId}' contains forbidden ${pat.label}: '${m[0]}'.`,
            fix: "Remove ephemeral/hype wording (or record an explicit warningOverride if legitimately quoted).",
          }),
        );
      }
    }

    // Advisory length bands for formal models (Spec §7.2: zh-CN 120–240 chars, en 70–140 words)
    if (options.isFormalModel) {
      if (locale === "zh-CN") {
        const count = countZhChars(trimmed);
        if (count < 120 || count > 240) {
          diagnostics.push(
            makeDiagnostic({
              ruleId: "DESC_LENGTH_ADVISORY",
              severity: "warning",
              file: options.file,
              raw: options.raw,
              pointer,
              message: `Model '${options.entityId}' zh-CN description is ${count} non-space chars (recommended target: 120–240).`,
            }),
          );
        }
      } else if (locale === "en") {
        const words = countEnWords(trimmed);
        if (words < 70 || words > 140) {
          diagnostics.push(
            makeDiagnostic({
              ruleId: "DESC_LENGTH_ADVISORY",
              severity: "warning",
              file: options.file,
              raw: options.raw,
              pointer,
              message: `Model '${options.entityId}' en description is ${words} words (recommended target: 70–140).`,
            }),
          );
        }
      }
    }
  }

  // 4. `descriptionBasis` SHA-256 fact-value fingerprint drift check (T21)
  if (options.descriptionBasis) {
    for (const requiredLocale of ["zh-CN", "en"] as const) {
      if (!Object.hasOwn(options.descriptionBasis, requiredLocale)) {
        diagnostics.push(
          makeDiagnostic({
            ruleId: "DESC_BASIS_INCOMPLETE_LOCALES",
            severity: "warning",
            file: options.file,
            raw: options.raw,
            pointer: `${prefix}/descriptionBasis`,
            message: `descriptionBasis on '${options.entityId}' is missing '${requiredLocale}' entry.`,
          }),
        );
      }
    }

    for (const [locale, basis] of Object.entries(options.descriptionBasis)) {
      const basisPtr = `${prefix}${encodeJsonPointer(["descriptionBasis", locale])}`;
      for (let i = 0; i < basis.factPaths.length; i++) {
        const fp = basis.factPaths[i]!;
        const lookup = getByJsonPointer(options.entityData, fp);
        if (!lookup.found) {
          diagnostics.push(
            makeDiagnostic({
              ruleId: "DESC_BASIS_PATH_MISSING",
              severity: "warning",
              file: options.file,
              raw: options.raw,
              pointer: `${basisPtr}/factPaths/${i}`,
              message: `descriptionBasis['${locale}'] references missing fact path '${fp}' on '${options.entityId}'.`,
            }),
          );
        }
      }

      const expected = computeFactFingerprint(options.entityData, basis.factPaths);
      if (basis.factFingerprint !== expected) {
        diagnostics.push(
          makeDiagnostic({
            ruleId: "DESC_BASIS_DRIFT",
            severity: "error",
            file: options.file,
            raw: options.raw,
            pointer: `${basisPtr}/factFingerprint`,
            message: `bilingual_review_required: structured fact values under descriptionBasis['${locale}'] on '${options.entityId}' changed (recorded '${basis.factFingerprint}', computed '${expected}'). Re-review both zh-CN and en descriptions before updating factFingerprint.`,
            fix: `Re-review '${locale}' (and paired bilingual copy) against [${basis.factPaths.join(", ")}] and update factFingerprint to '${expected}'.`,
          }),
        );
      }
    }
  }

  return diagnostics;
}

/** Validate bilingual descriptions and `descriptionBasis` fingerprints across the entire catalog. */
export function validateDescriptions(catalog: RegistryCatalog): RuleDiagnostic[] {
  const diagnostics: RuleDiagnostic[] = [];

  for (const rec of catalog.models.values()) {
    diagnostics.push(
      ...validateEntityDescription({
        entityId: rec.id,
        file: rec.file,
        raw: rec.raw,
        entityData: rec.data,
        description: rec.data.description,
        descriptionBasis: rec.data.descriptionBasis,
        isFormalModel: true,
      }),
    );
  }

  for (const rec of catalog.snapshots.values()) {
    if (rec.data.description) {
      diagnostics.push(
        ...validateEntityDescription({
          entityId: rec.id,
          file: rec.file,
          raw: rec.raw,
          entityData: rec.data,
          description: rec.data.description,
          descriptionBasis: rec.data.descriptionBasis,
          isFormalModel: false,
          basePointer: rec.inline && rec.localKey ? `/snapshots/${rec.localKey}` : "",
        }),
      );
    }
  }

  for (const rec of catalog.orgs.values()) {
    diagnostics.push(
      ...validateEntityDescription({
        entityId: rec.id,
        file: rec.file,
        raw: rec.raw,
        entityData: rec.data,
        description: rec.data.description,
        descriptionBasis: (rec.data as { descriptionBasis?: Record<string, DescriptionBasisLike> })
          .descriptionBasis,
        isFormalModel: false,
      }),
    );
  }

  for (const rec of catalog.families.values()) {
    diagnostics.push(
      ...validateEntityDescription({
        entityId: rec.id,
        file: rec.file,
        raw: rec.raw,
        entityData: rec.data,
        description: rec.data.description,
        descriptionBasis: (rec.data as { descriptionBasis?: Record<string, DescriptionBasisLike> })
          .descriptionBasis,
        isFormalModel: false,
      }),
    );
  }

  for (const rec of catalog.providers.values()) {
    diagnostics.push(
      ...validateEntityDescription({
        entityId: rec.id,
        file: rec.file,
        raw: rec.raw,
        entityData: rec.data,
        description: rec.data.description,
        descriptionBasis: (rec.data as { descriptionBasis?: Record<string, DescriptionBasisLike> })
          .descriptionBasis,
        isFormalModel: false,
      }),
    );
  }

  for (const rec of catalog.benchmarks.values()) {
    diagnostics.push(
      ...validateEntityDescription({
        entityId: rec.id,
        file: rec.file,
        raw: rec.raw,
        entityData: rec.data,
        description: rec.data.description,
        descriptionBasis: (rec.data as { descriptionBasis?: Record<string, DescriptionBasisLike> })
          .descriptionBasis,
        isFormalModel: false,
      }),
    );
  }

  for (const rec of catalog.resources.values()) {
    diagnostics.push(
      ...validateEntityDescription({
        entityId: rec.id,
        file: rec.file,
        raw: rec.raw,
        entityData: rec.data,
        description: rec.data.description,
        descriptionBasis: (rec.data as { descriptionBasis?: Record<string, DescriptionBasisLike> })
          .descriptionBasis,
        isFormalModel: false,
      }),
    );
  }

  return diagnostics;
}
