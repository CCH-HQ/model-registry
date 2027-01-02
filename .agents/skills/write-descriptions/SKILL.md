---
name: write-descriptions
description: End-to-end maintainer playbook for authoring engaging, highlight-driven, timeless bilingual (zh-CN + en) model & entity descriptions modeled on the 5 canonical exemplars, plus syncing SHA-256 descriptionBasis fact fingerprints.
---

# Write Descriptions / 撰写高质量双语描述与事实指纹同步

Canonical maintainer playbook for `description` (`zh-CN` + `en`) across `model`, `family`, `org`, `provider`, `resource`, and `benchmark` entities, plus `model.descriptionBasis` SHA-256 fact fingerprints.

## Editorial Soul — Write Descriptions People Actually Want to Read (写作精髓：让人有读的欲望)

**DO NOT write robotic JSON spec sheets!** Readers can already scan structured fields (`features`, `parameters`, `limits`, `knowledgeCutoff`, `tariffs`, `results`) in cards and tables. The job of `description` is to read like a crisp, high-signal editorial briefing that makes a developer immediately understand **who this model is, what makes it genuinely exciting or useful, how it fits in its family, and what tasks it shines at**.

- **挑亮点、挑最有辨识度的写 (Lead with strengths & signature hooks)**:
  - Open with crisp positioning, lineage upgrade, or memorable origin (`高性价比多模态模型，作为 Hy4 flash 的升级版本`、`以 19 世纪数学家 Ada Lovelace 命名`、`月之暗面发布的首个 Flash 模型`).
  - Spotlight ONLY the headline technical traits that define this model (e.g., `总参数量约 220B、单 token 激活约 12B`, `1M Token 上下文`, `PDF/Office/OpenDocument 输入`, `新增 minimal 思考强度档位`), **not** an exhaustive laundry list of generic boolean flags (`流式输出、函数调用、JSON Schema、结构化输出...`).
  - Highlight **vivid, concrete real-world strengths** and training breakthroughs (`将 WorkBuddy Harness 引入强化学习训练，擅长 PPT 编辑、Word 文档与表格处理`、`仿真与可视化、密集图表阅读及 3D 建模`、`芯片设计、GPU 内核优化、机器人控制与物理工程`).
  - Include **candid family guidance & official workflow recipes** when the lab shares them (`K3.1 Pro 在更难的任务上仍然更强，月之暗面建议由 K3.1 Pro 负责编排与任务拆解，由 K3.2 Flash 作为子智能体并行执行代码库探索、改动实现和测试`).
- **官方发布口径与营销表述是可以参考的 (Official launch messaging & positioning MAY be referenced)**:
  - You **SHOULD** draw on the lab's official release blog, press release, and model card messaging to capture what actually improved and feels different — using natural attribution (`Anthropic 表示……` / `月之暗面建议……`) and confident, grounded phrasing (`高性价比`、`主打速度与成本效率`、`视觉与空间理解能力提升明显`、`在……上表现出色`).
  - Reframe promotional language into timeless, concrete capability highlights rather than empty hype or time-decaying superlatives.

## Scope — What We Include vs Exclude (收录范围与排除边界)

| Included (收录与鼓励) | Excluded (严格禁止) | WHY (原因) |
| --- | --- | --- |
| Engaging, highlight-driven `zh-CN` (`120–240` chars) and `en` (`70–140` words) written independently in each language, referencing official launch messaging, signature upgrades, concrete strengths, workflow recipes, and safety posture | Dry, lifeless recitation of generic JSON flags (`支持流式、函数调用、结构化输出、知识截止日期为……`) or literal word-for-word machine translation (`DESC_IDENTICAL_BILINGUAL`) | Prose should entice readers and convey real-world personality & practical strengths that raw boolean fields cannot express. |
| Evidence-backed positioning tiers & official capability phrasing (`旗舰`/`主力`/`高性价比`/`高速低成本`/`轻量`/`前沿`/`提升明显`/`表现出色`) | Time-decaying superlatives & empty ranking hype (`最新`, `最先进`, `最强`, `史上最强`, `SOTA`, `latest`, `most advanced`, `world's best`, `#1`) | Absolute superlatives rot the moment a newer model launches, whereas positioning tiers and concrete capability gains remain accurate. |
| Arabic numerals, standard English units (`220B`, `1M token`, `128K`, `48kHz`, `30fps`, `GB`/`MB`, `ms`, `4-bit`, `95%`), and `token` in `zh-CN` (`2026 年 6 月`、`总参数量约 220B、单 token 激活约 12B`、`1M token 上下文`) | Machine-translated Chinese numerals, dates, token nouns, and units (`词元`, LLM `令牌`, `二〇二六年十月`, `二十三点九亿参数`, `十二万八千上下文`, `百分之九十五`, `四十八千赫兹`, `帧每秒`, `吉字节`, `二十四层`) (`DESC_ZH_TRANSLATED_NUMERAL`) | Matches the 5 canonical exemplars, eliminates 10x Chinese scale translation bugs (`亿` vs `B`), and keeps technical copy crisp and immediately scannable. Genuine auth/security tokens (`访问令牌`, `API 令牌`, `Bearer 令牌`, `会话令牌`) and natural Chinese idioms (`统一`, `零样本`, `一体化`, `第一代`) remain allowed. |
| Qualitative domain strengths, family role comparison, and official safety framework ratings (`Preparedness Framework` Critical/High) | Live prices & discounts (`CNY (0.03)`, `0.03 元/次`, `$2/M`), benchmark scores & leaderboard ranks (`SWE-bench 92.4%`, `Elo 1402`), and live rollout/availability status (`现已上线`, `公测中`, `now available`) | Prices, scores, and rollout status change over time and already live in dedicated structured entities (`tariffs`, `results`, `events`). |
| `descriptionBasis` with sorted `factPaths` and exact `sha256:...` `factFingerprint` on every `model.jsonc` | Stale fingerprints (`DESC_BASIS_DRIFT`), missing locales, or dropping `descriptionBasis` to bypass drift checks | Guarantees that edits to core facts (`limits`, `modalities`, `reasoning`, `stage`) automatically alert reviewers to re-check the prose. |

---

## Step 1: Primary Source Web Verification (从来源网页核实开始)

1. **Read the official launch announcement / blog / model card FIRST (not just the JSON schema!)**:
   - Inspect `sources/<ns>/<key>.jsonc` and the lab's actual release post, blog, or system card to capture **why the lab built this model**, what concrete workloads it excels at, what improved over its predecessor, and any recommended usage pattern (e.g., orchestrator + fast subagent pairing).
   - Cross-check all numbers and capabilities mentioned in prose against `model.jsonc` — never invent parameters, context sizes, or modalities absent from verified sources.
2. **Unpriced / invite-only announced previews** (e.g., `GPT-Ada`, `SeedWorld 1.0 Preview`):
   - Highlight the program identity, naming story, vivid frontier domains, and published safety evaluations (`Preparedness Framework`) without mentioning live availability windows or speculating on future prices.
3. **Billable `resource` descriptions** (e.g., `resources/minimax/web-search/resource.jsonc`):
   - Clearly explain what the tool/resource enables and how it is billed conceptually (`per_request`, `per_hour`), with **ZERO currency symbols or numeric prices** in `description` — all rates belong strictly in `quotes`!

---

## Step 2: Query Existing Registry & Decide ADD vs UPDATE vs DELETE (查询现有条目并决策增/改/删)

```bash
bun run registry find "<entity-name>"
bun run .agents/skills/write-descriptions/scripts/check-description.ts <entity.jsonc> --compute-basis
```

| Action | When to Choose | Concrete Rule & WHY |
| --- | --- | --- |
| **ADD (新增)** | Every new `model`, `family`, `org`, `provider`, `resource`, or `benchmark` entity. | Author engaging, idiomatic `zh-CN` and `en` simultaneously plus `descriptionBasis` for models; never commit placeholders (`TBD`, `待补充`, `coming soon` -> `DESC_PLACEHOLDER`). |
| **UPDATE (更新)** | Whenever `bun run registry impact` or `check-description.ts` flags `DESC_BASIS_DRIFT`, when polishing dry spec-dump copy into vivid highlight-driven prose, or when removing leaked prices/scores/superlatives. | Re-read official release notes to keep the sharpest highlights, update BOTH `zh-CN` and `en`, recompute `factFingerprint`, bump `reviewedAt`, and append a `history/` patch when modifying an existing tracked entity. |
| **MAY-DELETE (允许删除)** | Removing stale `warningOverrides` entries that are no longer triggered, or trimming dry boilerplate clauses. | Keep prose tight, vivid, and uncluttered. |
| **NEVER-DELETE (严禁删除)** | Deleting one locale (`zh-CN` or `en`), or deleting `descriptionBasis` to silence `DESC_BASIS_DRIFT`. | Both locales are mandatory (`DESC_MISSING_LOCALE`), and `descriptionBasis` is the drift safety net. |

---

## Step 3: Field-by-Field Matrix (`MUST` / `SHOULD & MAY` / `MUST NOT`) & 7-Point Checklist

### Required & Optional Fields
- **MUST**: `description["zh-CN"]` (idiomatic, engaging Chinese), `description.en` (idiomatic, engaging English). **WHY**: bilingual catalog parity is enforced across all descriptive schemas (`DESC_MISSING_LOCALE`).
- **SHOULD & MAY** (on `model`): `descriptionBasis["zh-CN"]` and `descriptionBasis.en`, each with `factPaths` (JSON Pointers like `"/name"`, `"/limits"`, `"/modalities"`, `"/reasoning"`), `revision`, `factFingerprint` (`sha256:...` from `computeFactFingerprint`), `reviewedAt` (`YYYY-MM-DD`), optional `omittedChecklistItems`, and optional `warningOverrides` (`[{ term, context }]` ONLY for legitimate proper nouns).
- **MUST NOT**: include prices (`CNY (0.03)`, `0.03 元/次`, `$2/M`, `per million tokens`, `限时折扣`), benchmark scores (`SWE-bench 92.4%`, `Elo 1402`, `排名第一`), live availability (`现已上线`, `now available`, `coming soon`), time-decaying superlatives (`最新`, `最先进`, `最强`, `SOTA`, `latest`, `world's best`, `#1`), machine-translated `zh-CN` numerals/dates/token nouns/units (`词元`, LLM `令牌`, `二〇二六年`, `七十亿参数`, `十二万八千上下文`, `四十八千赫兹`, `百分之九十五` -> `DESC_ZH_TRANSLATED_NUMERAL`), placeholders (`TBD`, `待补充`), or stale `factFingerprint`.
- **`zh-CN` Numeral, Unit & Token Convention (阿拉伯数字 + 英文标准单位 + `token`)**:
  - **Token noun**: Always write `token` (never `词元`, and never `令牌` for LLM/context/audio/visual tokens; reserve `令牌` strictly for auth/security tokens such as `访问令牌`, `API 令牌`, `Bearer 令牌`, `会话令牌`).
  - **Years & dates**: Always use Arabic digits with clean CJK spacing (`2026 年 6 月`, `2026 年 10 月 10 日`, `19 世纪`).
  - **Parameter counts**: Always use Arabic digits + uppercase `M`/`B`/`T` (`1 亿` = `100M` / `0.1B`, `10 亿` = `1B`, `100 亿` = `10B`, `1,000 亿` = `100B`, `1 万亿` = `1T`; e.g., `220B`, `12B`, `671B`, `2.39B`, `1.5T`, `10B 级参数`) — cross-check against `architecture.parameters` and `description.en` to prevent 10x scale errors.
  - **Context, output & corpus counts**: Always use Arabic digits + uppercase `K`/`M`/`B`/`T` + `token` (`3.2 万` = `32K`, `12.8 万` = `128K`, `100 万` = `1M`, `15 万亿` = `15T`; e.g., `1M token 上下文`, `128K 输出上限`, `15T token 语料`).
  - **Engineering units, decimals, percentages & technical counts**: Use `kHz`/`MHz`/`Hz`, `fps`, `KB`/`MB`/`GB`/`TB`, `MP`, `ms`/`μs`, `4-bit`/`8-bit`, `%`, and Arabic digits for decimals & technical counts ≥ 10 (`48kHz`, `30fps`, `24GB`, `95%`, `5.4 小时`, `24 层`, `14 种语言`). Preserve natural Chinese idioms and single-digit grammar (`统一`, `一体化`, `零样本`, `第一代`, `双向`, `低比特量化`).

### 7-Point Editorial Checklist for Formal Models (`120–240` CJK chars / `70–140` EN words)
Use these 7 dimensions as a flexible editorial checklist (reorder naturally, omit predecessor or parameter count cleanly when N/A — never pad with "unknown"):
1. **模型公开名 (Model Name)** — exact public name (and memorable naming hook when noteworthy, e.g. Ada Lovelace).
2. **发布实验室 (Publishing Lab)** — lab/organization identity.
3. **模型定位 (Positioning)** — vivid, timeless tier & role (`旗舰`/`主力`/`高性价比`/`高速低成本`/`轻量`/`前沿`), drawing on official launch framing.
4. **接替的前代模型 (Predecessor / Family Role)** — what it succeeds or how it pairs with sibling models (`K3.1 Pro` vs `K3.2 Flash`).
5. **核心参数与能力亮点 (Headline Specs & Capabilities)** — only the standout parameters, context window, distinctive input formats, or thinking tiers that matter to readers (skip boring boilerplate flags).
6. **擅长的具体方向 (Concrete Strengths & Use Cases)** — specific, tangible tasks (`PPT/Word/表格`、`前端编程与视觉设计`、`3D 建模与密集图表阅读`、`芯片设计与 GPU 内核优化`、`并行子智能体工作流`).
7. **本代模型的特色 (Signature Generation Highlights)** — RL/post-training breakthroughs, behavioral upgrades attributed to the lab (`Anthropic 表示……`), recommended multi-model workflows, or official safety posture.

---

## Step 4: The 5 Canonical Good Exemplars & Bad Anti-Pattern (+ WHY)

[`examples/good.jsonc`](examples/good.jsonc) contains all **5 canonical author-approved full model exemplars** — read them directly as your gold-standard reference before writing new copy:

| Exemplar in `examples/good.jsonc` | What Makes It Great (精髓拆解) |
| --- | --- |
| **1. `Hy4.1 flash`** ([model.jsonc](../../../models/tencent/hy4-flash/model.jsonc)) | Crisp positioning (`高性价比多模态模型，作为 Hy4 flash 的升级版本`), headline MoE scale (`约 220B / 激活约 12B`, `1M Token`), plus standout post-training highlight (`WorkBuddy Harness` RL) and tangible daily/dev strengths (`PPT/Word/表格`、前端编程、视觉设计、Computer Use). |
| **2. `Kimi K3.2 Flash`** ([model.jsonc](../../../models/moonshot/kimi-k3.2-flash/model.jsonc)) | Honest, high-value family context (`K3.1 Pro 在更难的任务上仍然更强`) paired with Moonshot's concrete workflow recipe (`K3.1 Pro` 编排拆解 + `K3.2 Flash` 并行子智能体探索/改动/测试) — immediately actionable for real developers. |
| **3. `Claude Opus 5.6`** ([model.jsonc](../../../models/anthropic/claude-opus-5-6/model.jsonc)) | Uses official lab attribution (`Anthropic 表示……`) to spotlight palpable behavioral upgrades (`更注重深入阅读资料并检查自身工作`、`视觉与空间理解能力提升明显`、`仿真与可视化/前端/密集图表/3D 建模`) and safety hardening instead of dumping API flags. |
| **4. `GPT-Ada`** ([model.jsonc](../../../models/openai/gpt-ada/model.jsonc)) | Memorable opening hook (`以 19 世纪数学家 Ada Lovelace 命名` / `OpenAI Voyager`), vivid frontier domains (`芯片设计、GPU 内核优化、3D 动画、机器人控制、物理工程`), and concrete `Preparedness Framework` ratings (`Critical` / `High` vs `GPT-6.3 Astra`) with zero availability or price speculation. |
| **5. `Gemini Helium`** ([model.jsonc](../../../models/google/gemini-helium/model.jsonc)) | Leads with practical workload fit (`高并发、代码、文档、混合长度视频、并行子智能体`), names distinct input formats (`PDF、Office 和 OpenDocument`), and ends on the exact generation delta (`新增 minimal 思考强度档位，默认档位为 high`). |

### Worked Good vs Bad Fixtures

| Example File | Verdict & WHY |
| --- | --- |
| [examples/good.jsonc](examples/good.jsonc) | **PASS** — all 5 canonical exemplars (`Hy4.1 flash`, `Kimi K3.2 Flash`, `Claude Opus 5.6`, `GPT-Ada`, `Gemini Helium`) with verbatim reference `zh-CN` (`189–234` chars), vivid idiomatic `en` (`70–81` words), zero banned terms, and exact matching `descriptionBasis` SHA-256 fingerprints (`0` errors, `0` warnings). |
| [examples/bad.jsonc](examples/bad.jsonc) | **FAIL** — intentionally triggers `DESC_BANNED_PRICE` (`0.03 元/次`, `CNY (0.03)`, `$2 per million tokens`), `DESC_BANNED_BENCHMARK` (`SWE-bench 92.4%`), `DESC_BANNED_AVAILABILITY` (`现已上线`, `now available`), `DESC_BANNED_SUPERLATIVE` (`最新`, `SOTA`, `world's best`), `DESC_ZH_TRANSLATED_NUMERAL` (`词元`, `二〇二六年`, `七十亿参数`, `四十八千赫兹`), `DESC_LENGTH_ADVISORY`, and `DESC_BASIS_DRIFT`. |

---

## Step 5: Runnable Description Audit & Fingerprint Script (`scripts/check-description.ts`)

Check lengths, banned patterns, and compute exact copy-pasteable `descriptionBasis` SHA-256 fingerprints (supports both single-entity `.jsonc` files and multi-example arrays like `examples/good.jsonc`):

```bash
# Audit description copy, lengths, and descriptionBasis drift
bun run .agents/skills/write-descriptions/scripts/check-description.ts <entity.jsonc>

# Print ready-to-paste descriptionBasis JSON computed from the model's live fields
bun run .agents/skills/write-descriptions/scripts/check-description.ts <model.jsonc> --compute-basis

# Strict mode (also fails on length advisory warnings)
bun run .agents/skills/write-descriptions/scripts/check-description.ts <model.jsonc> --strict
```

What it verifies: strict JSONC + Zod schema, `validateEntityDescription` (all `DESC_*` rules), exact `countZhChars` (target `120–240`) and `countEnWords` (target `70–140`), and deterministic `computeFactFingerprint` hashes matching `rules/descriptions.ts`.

---

## Step 6: Local Self-Check & Self-Audit Checklist

```bash
bun run .agents/skills/write-descriptions/scripts/check-description.ts <changed-entity.jsonc> --strict
bun run registry impact
bun run registry check --changed
bun run check
bun run lint
```

Manual diff self-audit:
- [ ] **Readability test**: Would a developer actually enjoy reading this paragraph and immediately remember what makes this model special? (If it reads like a dry JSON field dump, rewrite it!)
- [ ] Official launch highlights, tangible use cases, and (where helpful) lab-attributed positioning or workflow recipes are front and center.
- [ ] `zh-CN` is 120–240 CJK chars and `en` is 70–140 words (for formal models).
- [ ] Zero currency symbols, numeric prices, `/次`, benchmark percentages, Elo scores, `现已上线`/`now available`, or time-decaying superlatives (`最新`/`最先进`/`最强`/`SOTA`).
- [ ] `zh-CN` uses Arabic numerals, standard English units (`M`/`B`/`T`, `K`/`M token`, `kHz`, `fps`, `GB`/`MB`, `ms`, `4-bit`, `%`), and `token` (zero `词元`, zero LLM `令牌`, zero Chinese-spelled years/dates/decimals/parameter scales).
- [ ] Both locales read naturally on their own (idiomatic Chinese + idiomatic English, not stiff word-for-word translation).
- [ ] Every concrete capability/number mentioned in prose is backed by verified official sources and consistent with the structured JSONC fields.
- [ ] `descriptionBasis` `factFingerprint` matches `--compute-basis` output with zero drift.

---

## Step 7: Writing & Submitting the PR (提交 PR 规范)

1. **Title & commit convention**: `docs(models): write bilingual description and basis for <ns>/<slug>` or `fix(descriptions): polish engaging highlights for <entity>`.
2. **Fill [.github/PULL_REQUEST_TEMPLATE.md](../../../.github/PULL_REQUEST_TEMPLATE.md)**: paste `check-description.ts --strict` output (showing char/word counts and fingerprint sync), `bun run registry impact`, and `bun run registry check --changed`.
3. **CI & Trusted-Agent Boundaries**: scope edits to entity `description` / `descriptionBasis` (and append-only `history/` patches when updating existing tracked records); never weaken `rules/descriptions.ts` or `schemas/` in a copy PR.

See [references/rules.md](references/rules.md) for the complete `DESC_*` error-code catalog, editorial style contrast, and banned pattern details.
