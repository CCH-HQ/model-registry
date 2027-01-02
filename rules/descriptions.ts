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

interface ZhTranslatedNumeralMatch {
  matched: string;
  label: string;
}

const AUTH_LINGPAI_PREFIX_RE =
  /(?:访问|身份|授权|认证|安全|会话|刷新|连接|鉴权|登录|个人|临时|一次性|Bearer\s*|OAuth\s*|JWT\s*|API\s*|SDK\s*)$/i;
const AUTH_LINGPAI_SUFFIX_RE = /^(?:鉴权|认证|授权)/;

const ZH_TRANSLATED_NUMERAL_RULES: Array<{ regex: RegExp; label: string }> = [
  {
    regex: /词元/g,
    label: "machine-translated token noun ('词元' -> use 'token')",
  },
  {
    regex: /[零〇○一二三四五六七八九]{4}\s*年/g,
    label: "Chinese-spelled year (use Arabic digits, e.g. '2026 年')",
  },
  {
    regex:
      /(?:(?:19|20)\d{2}\s*年\s*)?(?:十[一二]|[一二三四五六七八九十])月\s*(?:二?十[一二三四五六七八九]?|三十一?|[一二三四五六七八九])日/g,
    label: "Chinese-spelled date (use Arabic digits, e.g. '2026 年 10 月 10 日')",
  },
  {
    regex: /(?:19|20)\d{2}\s*年\s*(?:十[一二]|[一二三四五六七八九十])月/g,
    label: "Chinese-spelled month (use Arabic digits, e.g. '2026 年 6 月')",
  },
  {
    regex: /百分之[零一二两三四五六七八九十百千点]+/g,
    label: "Chinese-spelled percentage (use Arabic digits + '%', e.g. '95%')",
  },
  {
    regex:
      /(?<![零一二两三四五六七八九十百千])[零一二两三四五六七八九十百千]+点[零一二三四五六七八九]+(?!滴|线)/g,
    label: "Chinese-spelled decimal (use Arabic digits, e.g. '5.4')",
  },
  {
    regex:
      /(?:千赫兹|兆赫兹|(?<![数几上近逾超零一二两三四五六七八九十百千])[零一二两三四五六七八九十百千]+赫兹|帧每秒|每秒\s*(?:[零一二两三四五六七八九十百]+|\d+(?:\.\d+)?)\s*帧|千字节|兆字节|吉字节|太字节|百万像素|(?<![数几上近逾超零一二两三四五六七八九十百千])(?:亚?百|[零一二两三四五六七八九十百千]+)(?:毫秒|微秒)|(?<![低高多单双零一二两三四五六七八九十百])[零一二两三四五六七八九十百]+(?:比特(?=量化|浮点|整数|权重|精度|色深|音频|采样|编码|通道)|位(?=量化|浮点|精度|色深|采样)))/g,
    label:
      "Chinese-translated technical unit (use standard English unit: kHz/MHz/Hz, fps, KB/MB/GB/TB, MP, ms/μs, 4-bit)",
  },
  {
    regex:
      /(?:(?<!\d)\d+(?:\.\d+)?\s*(?:万亿|千亿|百亿|十亿|亿|百万)|(?<![数几上近逾超零一二两三四五六七八九十百千万点])亚?[零一二两三四五六七八九十百千万点]+亿)\s*(?:(?:余|多)\s*)?(?:(?:级|个)\s*)?(?:总|活跃|激活|有效|骨干|专家|视觉|语言|模型|稀疏|稠密)?参数/g,
    label: "Chinese-scaled parameter count (use Arabic digits + M/B/T, e.g. '220B 参数')",
  },
  {
    regex:
      /(?:参数(?:量|规模)?|权重(?:量|规模)?)(?:约|达|为|共|近|超过|高达|突破|含|包含|精确包含)?\s*(?:\d+(?:\.\d+)?\s*(?:万亿|千亿|百亿|十亿|亿|百万)|(?<![数几上近逾超])[零一二两三四五六七八九十百千万点]+亿)(?!亿次)/g,
    label: "Chinese-scaled parameter count (use Arabic digits + M/B/T, e.g. '参数量约 220B')",
  },
  {
    regex:
      /(?:(?<!\d)\d+(?:\.\d+)?|(?<![数几上近逾超零一二两三四五六七八九十百千万点])[零一二两三四五六七八九十百千万点]+)\s*(?:万亿|千亿|百亿|十亿|亿|百万|十万|万|千)\s*(?:(?:余|多)\s*)?(?:(?:级|个)\s*)?(?:[Tt]okens?|上下文|窗口|最大输出|输出长度|输入长度|输出上限|输入上限)/g,
    label:
      "Chinese-scaled token or context count (use Arabic digits + K/M/B/T + 'token', e.g. '1M token 上下文')",
  },
  {
    regex:
      /(?<![数几上近逾超\d零一二两三四五六七八九十百千万亿点])(?:万亿|千亿|百亿|十亿|亿|百万|十万)\s*(?:(?:余|多)\s*)?(?:(?:级|个)\s*)?(?:[Tt]okens?|上下文|窗口|最大输出|输出长度|输入长度|输出上限|输入上限)/g,
    label:
      "Chinese-scaled token or context count (use Arabic digits + K/M/B/T + 'token', e.g. '1M token')",
  },
  {
    regex:
      /(?<![零一二两三四五六七八九十百千万亿第数几上近逾超])(?:[一二两三四五六七八九]千(?:零?[一二三四五六七八九]?百)?(?:零?[一二三四五六七八九]?十)?[一二三四五六七八九]?|[一二两三四五六七八九]百(?:零?[一二三四五六七八九]?十)?[一二三四五六七八九]?|[二三四五六七八九]十[一二三四五六七八九]?|十[一二三四五六七八九])(?:余|多)?(?:种|个|项|类|门|层|道|张|部|名|位|维|倍|步|次|帧|秒|分钟|小时|天|页|行|专家|语言|语种|模态|任务|场景|领域|基准|维度|通道|像素|线|代|集|篇|句|词|字符|样本|实例|工具|插件|平台|国家|地区|行业|学科|类别|标签|电极|关节|视角|镜头|乐器|音色|声道|说话人|分辨率)(?!分之一|进制|面体)/g,
    label: "Chinese-spelled technical count >= 10 (use Arabic digits, e.g. '24 层', '14 种语言')",
  },
];

/**
 * Detect machine-translated Chinese numerals, dates, token nouns, and technical units
 * in `zh-CN` descriptions so copy aligns with the canonical Arabic-numeral & English-unit style.
 */
export function findZhTranslatedNumeralIssues(text: string): ZhTranslatedNumeralMatch[] {
  const matches: ZhTranslatedNumeralMatch[] = [];

  // Check LLM '令牌' while allowing genuine auth/security/API tokens.
  for (const m of text.matchAll(/令牌/g)) {
    const idx = m.index ?? 0;
    const prefix = text.slice(Math.max(0, idx - 16), idx);
    const suffix = text.slice(idx + m[0].length, idx + m[0].length + 8);
    if (!AUTH_LINGPAI_PREFIX_RE.test(prefix) && !AUTH_LINGPAI_SUFFIX_RE.test(suffix)) {
      matches.push({
        matched: m[0],
        label:
          "machine-translated LLM token noun ('令牌' -> use 'token'; auth/security tokens like '访问令牌' are allowed)",
      });
      break;
    }
  }

  for (const rule of ZH_TRANSLATED_NUMERAL_RULES) {
    rule.regex.lastIndex = 0;
    const m = rule.regex.exec(text);
    if (m) {
      matches.push({ matched: m[0], label: rule.label });
    }
  }

  return matches;
}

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

    if (locale === "zh-CN") {
      for (const hit of findZhTranslatedNumeralIssues(trimmed)) {
        if (!isTermOverridden(hit.matched, overrides)) {
          diagnostics.push(
            makeDiagnostic({
              ruleId: "DESC_ZH_TRANSLATED_NUMERAL",
              severity: "error",
              file: options.file,
              raw: options.raw,
              pointer,
              message: `Description 'zh-CN' on '${options.entityId}' contains forbidden ${hit.label}: '${hit.matched}'.`,
              fix: "Use Arabic numerals, standard English units (M/B/T, K/M token, kHz, fps, GB/MB, ms, 4-bit), and 'token' instead of machine-translated Chinese numerals/units.",
            }),
          );
        }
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
