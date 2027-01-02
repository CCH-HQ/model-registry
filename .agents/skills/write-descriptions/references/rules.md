# Write Descriptions — Rule, Editorial Craft & Error Code Reference (写作精髓与规则错误码参考)

Normative editorial craft guidance and error-code catalog enforced by `rules/descriptions.ts` and `scripts/check-description.ts`.

## Editorial Craft Rubric — Highlight-Driven Prose vs. Robotic Spec Dumps

Our goal is **high-signal, readable, genuinely informative model cards** modeled on the 5 canonical exemplars in [`examples/good.jsonc`](../examples/good.jsonc) (`Hy4.1 flash`, `Kimi K3.2 Flash`, `Claude Opus 5.6`, `GPT-Ada`, `Gemini Helium`).

| Dimension | Do This (Good — 让人有读的欲望) | Avoid This (Weak — 干瘪复读 JSON) |
| --- | --- | --- |
| **Voice & official launch messaging** | Reference the lab's real launch positioning and behavioral claims with natural attribution (`Anthropic 表示……` / `月之暗面建议……` / `高性价比` / `视觉与空间理解能力提升明显` / `在芯片设计与 GPU 内核优化上表现出色`). | Stripping away every human highlight until the paragraph sounds like an automated form readout, OR pasting ungrounded hype (`最强` / `最新` / `SOTA`). |
| **Spec selection** | Cherry-pick ONLY the 2–3 signature specs that define the model (`总参数量约 220B、激活约 12B`, `1M 上下文`, `PDF/Office/OpenDocument 输入`, `新增 minimal 思考档位，默认 high`). | Mechanically enumerating `stream`, `function_calling`, `json_schema`, `structured_output`, `knowledgeCutoff`, and every boolean in `features`. |
| **Use cases & workflow value** | Name tangible workloads and practical family recipes (`PPT 编辑、Word 文档与表格处理`、`仿真可视化与 3D 建模`、`K3.1 Pro 负责编排拆解 + K3.2 Flash 并行执行子智能体`). | Vague boilerplate (`适合日常对话、代码分析与长文档问答`) that could describe any model in the catalog. |
| **Timeless boundaries** | Keep zero live prices, zero benchmark scores/ranks, zero live rollout claims (`现已上线`/`公测中`), and zero time-decaying superlatives (`最新`/`最先进`/`SOTA`). | Putting `$2/M`, `SWE-bench 92.4%`, `现已上线`, or `最新旗舰` directly into prose. |
| **`zh-CN` numerals, units & `token`** | Use Arabic digits, uppercase `M`/`B`/`T`/`K` scales, standard lowercase engineering units (`kHz`, `fps`, `ms`, `4-bit`), and `token` (`总参数量约 220B、单 token 激活约 12B`、`1M token 上下文`、`2026 年 6 月`、`48kHz`). Keep auth tokens (`访问令牌`, `API 令牌`, `Bearer 令牌`) and natural idioms (`统一`, `零样本`, `第一代`). | Machine-translated `词元`, LLM `令牌`, `二〇二六年十月`, `二十三点九亿参数`, `十二万八千上下文`, `百分之九十五`, `四十八千赫兹`, `吉字节`, or `二十四层`. |

## Description Validation Codes (`rules/descriptions.ts`)

| Code | Severity | Trigger | WHY It Exists | How to Fix |
| --- | --- | --- | --- | --- |
| `DESC_MISSING_LOCALE` | Error | `description` omits `zh-CN` or `en` | Registry is strictly bilingual; missing locales break UI/SDK consumers. | Author both `zh-CN` and `en` independently. |
| `DESC_EMPTY_LOCALE` | Error | Locale value is empty or whitespace | Empty descriptions defeat catalog discoverability. | Provide factual, complete prose in both locales. |
| `DESC_IDENTICAL_BILINGUAL` | Error | `zh-CN` and `en` strings are identical | Catches copy-pasting English into `zh-CN` (or vice versa). | Write natural Chinese in `zh-CN` and natural English in `en`. |
| `DESC_PLACEHOLDER` | Error | Contains `TBD`, `TODO`, `TBA`, `coming soon`, `待补充`, `暂无`, `占位` | Prevents unfinished stub copy from landing in production. | Replace with verified entity facts before opening a PR. |
| `DESC_BANNED_SUPERLATIVE` | Error | Matches `最新`, `最先进`, `最强`, `史上最强`, `全球第一`, `SOTA`, `state-of-the-art`, `latest`, `most advanced`, `best-in-class`, `world's best`, `#1` | Time-decaying superlatives become false upon the next release. | Keep grounded positioning tiers & lab highlights (`旗舰`, `主力`, `高性价比`, `高速低成本`, `轻量`, `前沿`, `提升明显`, `表现出色`) instead of absolute superlatives. |
| `DESC_BANNED_PRICE` | Error | Matches `$`, `¥`, `€`, `£`, `元/次`, `CNY (0.03)`, `USD 1.5`, `/M tokens`, `per million tokens`, `限时折扣`, `半价优惠` | **Real MiniMax/Zhipu web-search audit bug**: live prices rot immediately inside text; tariffs belong strictly in `prices/*.jsonc` or `resource.quotes`. | Remove all currency amounts and discount phrases from `description`. |
| `DESC_BANNED_BENCHMARK` | Error | Matches `SWE-bench 92.4%`, `GPQA ...%`, `Elo 1402`, `scored 88%`, `ranked #1`, `排名第一`, `得分 90` | Scores belong in structured `results/**` with harness configs and snapshots. | Describe qualitative domain strengths (`芯片设计`, `3D 建模`, `密集图表阅读`) without quoting raw scores. |
| `DESC_BANNED_AVAILABILITY` | Error | Matches `现已上线`, `现已开放`, `目前可用`, `即将上线`, `公测中`, `now available`, `available today`, `rolling out now`, `in open beta` | Rollout status changes continuously and is tracked by `stage` and `events/**`. | Use timeless framing (e.g., `面向少数企业与研究机构开放的前沿模型` / `preview-stage model`) tied to `stage`. |
| `DESC_ZH_TRANSLATED_NUMERAL` | Error | In `zh-CN`: `词元`, non-auth `令牌`, Chinese-spelled years/dates (`二〇二六年`, `2025年十一月二十日`, `2026 年三月`), percentages/decimals (`百分之九十五`, `五点四`), translated units (`千赫兹`, `帧每秒`, `吉字节`, `百万像素`, `四比特量化`), Chinese-scaled parameters/tokens (`70 亿参数`, `12.8 万上下文`), or spelled-out technical counts ≥ 10 (`二十四层`, `十四种语言`) | Aligns all `zh-CN` copy with the 5 canonical exemplars, eliminates machine-translated jargon, and prevents 10x `亿`/`B` conversion bugs. Auth/security tokens (`访问令牌`, `Bearer 令牌`, `API 令牌`, `会话令牌`) and natural idioms (`统一`, `零样本`, `第一代`, `十六进制`) are allowed. | Rewrite using Arabic numerals, `token`, and standard English units (`2026 年 6 月`, `220B 参数`, `1M token 上下文`, `128K`, `48kHz`, `30fps`, `GB`, `95%`, `24 层`). |
| `DESC_LENGTH_ADVISORY` | Warning | Formal model `zh-CN` outside `120–240` non-whitespace chars, or `en` outside `70–140` words | Keeps catalog cards dense, scannable, and consistent with the 5 canonical exemplars. | Tighten verbose boilerplate or enrich thin copy with concrete highlights to hit target bounds. |
| `DESC_BASIS_INCOMPLETE_LOCALES` | Error | `descriptionBasis` provided for only one of `zh-CN` / `en` | Drift detection must protect both locales equally. | Include matching `zh-CN` and `en` entries inside `descriptionBasis`. |
| `DESC_BASIS_PATH_MISSING` | Error | A JSON Pointer in `descriptionBasis.<locale>.factPaths` does not exist on the entity | Stale/typo pointers silently compute `__MISSING__` instead of pinning real specs. | Point every path in `factPaths` to an existing JSON Pointer on the model. |
| `DESC_BASIS_DRIFT` | Error | Stored `factFingerprint` disagrees with `computeFactFingerprint(model, factPaths)` | Alerts reviewers whenever `limits`, `features`, `stage`, or `architecture` changed without updating the prose. | Review and update `description` for the changed facts, then recompute via `scripts/check-description.ts <model.jsonc> --compute-basis`. |

## Fingerprint Computation Note

`computeFactFingerprint(entityData, factPaths)` sorts unique pointers lexicographically, canonicalizes keys recursively, serializes to compact JSON, and hashes with SHA-256 (`sha256:<64-hex>`). Always generate it with `scripts/check-description.ts --compute-basis` instead of hashing by hand.
