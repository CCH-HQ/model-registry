## Summary | 变更摘要

<!-- Concisely describe what real-world fact, correction, or tooling change this PR records, and link related issues (e.g., Closes #123). -->
<!-- 请简述本 PR 记录的真实世界事实变更、勘误或工具改动，并关联相关 Issue（如 Closes #123）。 -->

- **Related Issue(s) / 关联 Issue**: `#`

---

## Change Type | 变更类型

<!-- Check all that apply / 勾选所有适用项 -->

- [ ] **New Lab / Entity** | 新增机构 / 厂商 / 服务商 / 家族 / 基准 / 词表 (`org/`, `providers/`, `families/`, `benchmarks/`, `vocab/`)
- [ ] **New Model — Priced Commercial / Open-Weights** | 新增公开定价商用或开源权重模型 (`models/`)
- [ ] **New Model — Unpriced / Announced Preview / Invite-Only** (e.g. `GPT-Ada`, `SeedWorld 1.0 Preview` — **ZERO fake `$0` prices!**) | 新增未定价 / 预览 / 邀测模型（严禁编造 `"0"` 假价格） (`models/`, `coverage/`)
- [ ] **Price / Tariff / Schedule / Resource Update** | 官方原生币种定价 / 阶梯 / 峰谷节假日日历 / 独立计费资源更新 (`providers/*/services/*/prices/`, `calendars/`, `resources/`)
- [ ] **Spec / Capability / Bilingual Description Update** | 规格 / 能力继承 / 双语描述更新 (`models/`, `providers/*/services/`)
- [ ] **Lifecycle Event** (Deprecation / Retirement / Postponement / Withdrawal / Restoration) | 生命周期事件 (`*/events/`)
- [ ] **Benchmark / Arena Result** (3-tier separated: `static_dataset` / `live_benchmark` / `arena`) | 评测与榜单结果 (`results/`)
- [ ] **Icon Asset / Brand Rights** | SVG 图标资产与品牌版权元数据 (`*/icons/`)
- [ ] **Duplicate / Erroneous Record / Unauthorized SVG Deletion** | 重复条目 / 确凿错误记录 / 未授权 SVG 删除
- [ ] **Schema / Rules / Tooling / CI / Governance** (Protected paths — maintainer review required) | 模式 / 规则 / 工具 / CI / 治理变更（受保护路径，须维护者审核）

---

## Operation Decision | 操作类型决策 (`ADD` / `UPDATE` / `DELETE`)

- [ ] `ADD` — Adding new canonical entity, source, event, result, tariff, or vocab record | 新增规范实体、来源、事件、结果、费率或词表项
- [ ] `UPDATE` — Updating facts, adding pricing to an unpriced model, upgrading release-date evidence, retargeting rolling call IDs, or recording additive lifecycle/history entries | 更新事实、为未定价模型补录费率、升级来源证据、更新滚动调用 ID 或追加事件/历史
- [ ] `DELETE` — Removing an eligible file or record (**MANDATORY justification below!**) | 删除合规可删条目（**勾选此项必须在下方填写强制说明！**）

> **Deletion Policy Reminder / 删除红线提醒:**
> - **NEVER delete** published or retired models, snapshots, families, orgs, providers, benchmarks, historical tariffs, permanent `history/**`, or referenced `sources/**` (retired items use verified `retired` events, tariff `term.effectiveUntil`, or binding `effective.until`; stable IDs are never deleted/renamed on rebranding).
> - **MAY delete ONLY**: accidental duplicates (after merging into canonical ref), demonstrably fabricated/rumor/erroneously merged records, unauthorized `.svg` files (keeping `.jsonc` as `linkOnly`/`pending`), resolved `coverage/` `pendingItems`, or unreferenced scratch fixtures.

**Mandatory `DELETE` Justification (required if `DELETE` is checked; write `N/A` otherwise) | `DELETE` 强制说明（未涉及删除可填 `N/A`）：**
- Reason category (`duplicate` / `erroneous_or_rumor` / `unauthorized_svg` / `resolved_pending_or_fixture`):
- Canonical replacement ref (if duplicate) & confirmation that NO retired entity or permanent history record is deleted:

---

## Affected Typed Refs | 受影响的规范引用 ID

<!-- List canonical typed refs touched by this PR, e.g. `model:openai/gpt-ada`, `service:alibaba/bailian/dashscope#prices/qwen4-max`, `service:bytedance/volcengine-ark/ark-cn#bindings/doubao-seed-world-1-0-preview-261215`, `source:openai/gpt-ada-blog`, `org:xai/xai#icons/color`. -->

- `model:...`
- `service:...`
- `source:...`

---

## Primary Source Evidence Table | 一手来源证据表

<!--
Release-date 5-level evidence hierarchy (五级发布时间权威体系):
  1. press_release  >  2. official_blog  >  3. api_changelog  >  4. model_card  >  5. official_social
Other valid source kinds: api_docs, pricing_page, benchmark_paper, brand_guide, government_notice.
NEVER cite model training memory, rumors, or third-party reseller/aggregator pages as official lab truth or retirement proof.
Preserve original date/timestamp precision (never fabricate T00:00:00Z).
-->

| Entity / Field (`实体 / JSON Pointer`) | Primary Official URL (`一手官方直链`) | Source Tier (`来源级别`) | Observed Date (`核验日期 YYYY-MM-DD`) |
| --- | --- | --- | --- |
| `e.g., model:acme/foo (/release)` | `https://...` | `press_release \| official_blog \| api_changelog \| model_card \| official_social \| api_docs \| pricing_page \| benchmark_paper \| brand_guide \| government_notice` | `YYYY-MM-DD` |

---

## Mandatory Local Self-Check Checklist | 强制本地自检清单

### CLI, CI & Script Verification | 命令行与脚本校验

- [ ] `bun run registry find <query>` — Verified no duplicate entity, alias, or call ID exists | 已查重确认无重复实体、别名或调用 ID
- [ ] `bun run registry impact --base origin/main` — Reviewed inheritance propagation, `descriptionBasis` drift, affected offers/bindings, family pointers, and structured `historyDiff` (`changedSubjects`, `addedHistoryFiles`, zero `modifiedExistingHistoryFiles`, and resolved `missingHistoryUpdates`; pasted below) | 已检查影响面分析与结构化 `historyDiff`（变更主体、新增历史文件、零修改既有历史文件、缺失历史更新核验，并粘贴输出至下方）
- [ ] `bun run registry check --changed` — Incremental changed-files & reverse-dependency validation passed (`0` errors) | 已通过增量与反向依赖校验
- [ ] `bun run icons:check` (and `bun run icons:build` if touching `*/icons/`) — SVG sanitization, rights, and determinism checks passed | 已通过图标构建与合规校验
- [ ] `bun run check` — Full suite passed (`typecheck`, `schema:check`, `fields:check`, `icons:check`, `registry check`, `compat:cchp`, `bun test` incl. T01–T28) | 已通过全量检查与测试套件
- [ ] `bun run lint` — Biome formatting & lint checks passed | 已通过 Biome 代码规范检查
- [ ] `actionlint` — Passed (if `.github/workflows/` was modified; check N/A otherwise) | 若改动工作流已通过 `actionlint` 校验
- [ ] `.agents/skills/*` helper/validation scripts — Executed matching domain skill scripts (if used) | 若使用领域 Skill 已执行对应校验脚本

### Data Integrity & Editorial Checks | 数据真实性与编辑纪律检查

- [ ] **Zero fake `$0` prices & zero FX conversion**: Unpriced / announced preview / inquiry-only models (e.g. `GPT-Ada`, `SeedWorld 1.0 Preview`) are explicitly marked unpriced/inquiry-only without fabricated `"0"` prices; all public prices use native settlement currency & decimal strings | 零虚构 `"0"` 假价格、零汇率换算，均使用原生结算币种与十进制字符串
- [ ] **Mandatory vendor/provider icons & zero unauthorized SVGs**: Every new model vendor `org` or API `provider` provides an icon record (or valid fallback org with icon — CI-enforced `VENDOR_MISSING_ICON`); clean sanitized **SVG** covering all 3 core variants (`color.svg`, `mono.svg`, `square-bg.svg`, committed SVG or deterministic `recipe` — `ICON_SVG_INCOMPLETE_VARIANTS`) is provided whenever licensed (`redistribution: "allowed"`), or a verified official `linkOnly` metadata record with `rightsUrl` when trademark policy restricts redistribution; zero `.svg` committed for `linkOnly`/`pending`, zero recolor/synthesis for `prohibited`/`pending` | 新增模型厂商或提供商已强制提供图标（建议提交合规 SVG 并覆盖 `color`/`mono`/`square-bg` 三变体；商标受限时提供含 `rightsUrl` 的 `linkOnly` 元数据，零未授权 SVG 提交或违规派生）
- [ ] **Bilingual `zh-CN` + `en` descriptions checked**: Original prose in both languages, 7-item checklist covered, no literal prices/scores/availability/hype words (`最新`/`SOTA`/`latest`), and `descriptionBasis` updated | 双语描述原创合规、无禁词/价格/分数/状态词且已更新 `descriptionBasis`
- [ ] **JSONC discipline & minimal diff**: UTF-8, 2-space indent, no trailing commas, no duplicate keys, no floats/unsafe integers, untouched lines & neighboring comments preserved | 保持 JSONC 最小改动并完整保留原有注释

---

## `bun run registry impact` Output (Including `historyDiff`) | 影响面分析输出（含 `historyDiff`）

<!-- Paste the full output of `bun run registry impact --base origin/main` below, including the `historyDiff` summary (`changedSubjects`, `addedHistoryFiles`, `modifiedExistingHistoryFiles`, and `missingHistoryUpdates`). -->
<!-- 请在此粘贴 `bun run registry impact --base origin/main` 的完整输出，确认 `historyDiff` 中无非法修改既有历史文件且已核实缺失的历史记录。 -->

```text
(paste `bun run registry impact --base origin/main` output here — verify `historyDiff`: changed subjects, added history files, modified existing history files = 0, and missing history updates reviewed)
```

---

## Licensing & Originality Declaration | 许可协议与原创性声明

- [ ] **Code & Tooling ([MIT License](https://github.com/CCH-HQ/model-registry/blob/main/LICENSE))**: Any changes under `schemas/`, `rules/`, `tools/`, `compat/`, or `tests/` are contributed under the MIT License. | 代码与工具变更按 MIT 协议贡献。
- [ ] **Self-Authored Data & Original Prose ([CC0 1.0 Universal](https://github.com/CCH-HQ/model-registry/blob/main/LICENSE-DATA))**: All structured metadata edits and bilingual `zh-CN`/`en` descriptions in this PR are authored originally from verified public facts (no verbatim copied marketing paragraphs or copyrighted model cards) and dedicated under CC0 1.0 Universal. | 结构化事实与双语描述均为基于公开事实的原创撰写，按 CC0 1.0 献出。
- [ ] **Third-Party Brand Rights Respected ([TRADEMARKS.md](https://github.com/CCH-HQ/model-registry/blob/main/TRADEMARKS.md))**: Third-party trademarks, logos, weights, and short factual excerpts remain the property of their respective owners, are excluded from MIT/CC0, and comply with all documented brand permissions. | 已严格尊重第三方商标、图标与品牌版权边界。
