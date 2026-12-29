# 厂商覆盖清单（Coverage） / Lab Coverage Manifest (`coverage`)

<!-- GENERATED FILE — DO NOT EDIT MANUALLY. Run `bun run fields:gen` to update. -->

- **Schema ID / 模式标识**: `coverage`
- **Canonical Path / 标准路径**: `coverage/<ns>/<lab>.jsonc`
- **JSON Schema Draft 2020-12**: [`editor/coverage.schema.json`](../../editor/coverage.schema.json)
- **中文说明**: 按实验室逐项对账官方模型目录与定价页，将每个模型和计费单元明确归类为已覆盖、显式排除（附理由）或待补。
- **English Summary**: Per-lab completeness audit reconciling official catalogs into covered, explicitly excluded (with rationale), or pending models and pricing units.

## 顶层字段速查 / Top-Level Field Summary

| 字段 / Field | 规则号 / Rule | 必填 / Required | 类型 / Type | 词表或单位 / Vocab & Unit | 中文 / English |
| --- | --- | :---: | --- | --- | --- |
| [`lab`](#lab) | `COV-001` | ✅ 必填 / Yes | `string (pattern)` | — | 被审计覆盖度的模型实验室组织引用（`org:<ns>/<id>`）。<br>Audited AI lab organization reference (`org:<ns>/<id>`). |
| [`group`](#group) | `COV-002` | ✅ 必填 / Yes | `enum("intl_frontier" \| "cn_frontier" \| "open_weights" \| "vertical" \| "community")` | — | 实验室分组类别：`intl_frontier`、`cn_frontier`、`open_weights`、`vertical`、`community`。<br>Lab cohort classification (`intl_frontier`, `cn_frontier`, `open_weights`, `vertical`, `community`). |
| [`baselineDate`](#baselinedate) | `COV-003` | ✅ 必填 / Yes | `string (date)` | — | 本次全量覆盖对账的基准日期（`YYYY-MM-DD`）。<br>Baseline reconciliation date (`YYYY-MM-DD`) of this coverage audit. |
| [`catalogRevision`](#catalogrevision) | `COV-004` | 可选 / No | `string (pattern)` | — | 官方目录页或 API 列表的快照版本标记。<br>Optional snapshot revision tag of the audited official catalog. |
| [`scope`](#scope) | `COV-005` | ✅ 必填 / Yes | `object{includeRetired, includeOpenWeightsOnly, includePreview, regions, …}` | — | 本次对账声明的覆盖口径（是否包含历史退役模型、纯开源权重模型、预览模型及适用区域）。<br>Declared scope boundaries for this lab audit (retired, open-weights-only, preview, regions). |
| [`officialCatalogs`](#officialcatalogs) | `COV-006` | ✅ 必填 / Yes | `array<object{url, kind, label, checkedAt}> (min 1)` | — | 用作对账真值基准的官方模型目录页与定价页清单（至少 1 项）。<br>Non-empty list of official catalog/pricing pages audited as the baseline. |
| [`models`](#models) | `COV-007` | ✅ 必填 / Yes | `array<object{officialName, callId, modelRef, status, …}>` | — | 官方目录中每个公开模型的覆盖台账条目（`covered` 须附 `modelRef`，`excluded` 须附 `reason`）。<br>Per-model reconciliation list (`covered` requires `modelRef`; `excluded` requires `reason`). |
| [`pricingUnits`](#pricingunits) | `COV-008` | ✅ 必填 / Yes | `array<object{unit, serviceRef, tariffOffer, status, …}>` | — | 官方定价页或公开发布目录中每个计费单元（模型/模式/工具）的覆盖台账条目。<br>Per-pricing-unit reconciliation list tracking tariff coverage across official pricing tables and publicly announced unpriced previews. |
| [`pendingItems`](#pendingitems) | `COV-009` | 可选 / No | `array<object{kind, subject, reason, source}>` | — | 显式登记的已知待补缺口（模型、定价、评测、图标、退役信息等）及原因。<br>Explicit backlog of known pending gaps (model, pricing, benchmark, icon, retirement) with reasons. |
| [`evidence`](#evidence) | `COV-010.evidence` | 可选 / No | `record<string, string (pattern) \| string (uri) \| object{source, locator, publisher, publishedAt, …} \| array<string (pattern) \| string (uri) \| object{source, locator, publisher, publishedAt, …}> (min 1)>` | — | 按 JSON Pointer 映射的字段级证据列表，用于标明事实出处、权威等级与原文定位。<br>Field-level evidence map keyed by JSON Pointer linking specific fields to primary sources and locators. |
| [`notes`](#notes) | `COV-011.notes` | 可选 / No | `string (pattern)` | — | 维护者备注信息，不得替代结构化事实字段。<br>Editorial maintainer note; must not replace structured fact fields. |

## 字段详细规范 / Detailed Field Reference

### `lab`

- **规则编号 / Rule ID**: `COV-001`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 被审计覆盖度的模型实验室组织引用（`org:<ns>/<id>`）。
- **English Definition**: Audited AI lab organization reference (`org:<ns>/<id>`).
- **证据与约束 / Evidence Rule**: 须与文件位置对应。
- **修复提示 / Fix Hint**: 使用标准 `org:<ns>/<id>` 引用。
- **正确示例 / Good Examples**:
  - `"org:openai/openai"`
  - `"org:deepseek/deepseek"`
- **错误示例 / Bad Examples**:
  - `"openai"`

### `group`

- **规则编号 / Rule ID**: `COV-002`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `enum("intl_frontier" | "cn_frontier" | "open_weights" | "vertical" | "community")`
- **中文定义**: 实验室分组类别：`intl_frontier`、`cn_frontier`、`open_weights`、`vertical`、`community`。
- **English Definition**: Lab cohort classification (`intl_frontier`, `cn_frontier`, `open_weights`, `vertical`, `community`).
- **证据与约束 / Evidence Rule**: 对应 Spec §10 覆盖度分组基线。
- **修复提示 / Fix Hint**: 选择规定的 5 个枚举值之一。
- **正确示例 / Good Examples**:
  - `"intl_frontier"`
  - `"cn_frontier"`
- **错误示例 / Bad Examples**:
  - `"tier1"`

### `baselineDate`

- **规则编号 / Rule ID**: `COV-003`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (date)`
- **中文定义**: 本次全量覆盖对账的基准日期（`YYYY-MM-DD`）。
- **English Definition**: Baseline reconciliation date (`YYYY-MM-DD`) of this coverage audit.
- **证据与约束 / Evidence Rule**: 应与官方目录页核验时间同步。
- **修复提示 / Fix Hint**: 使用 `YYYY-MM-DD` 日期格式。
- **正确示例 / Good Examples**:
  - `"2026-04-01"`
- **错误示例 / Bad Examples**:
  - `"2026-04"`

### `catalogRevision`

- **规则编号 / Rule ID**: `COV-004`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 官方目录页或 API 列表的快照版本标记。
- **English Definition**: Optional snapshot revision tag of the audited official catalog.
- **证据与约束 / Evidence Rule**: 便于定位哪次目录盘点。
- **修复提示 / Fix Hint**: 填写非空版本字符串或省略。
- **正确示例 / Good Examples**:
  - `"2026-04-01-rev1"`
- **错误示例 / Bad Examples**:
  - `""`

### `scope`

- **规则编号 / Rule ID**: `COV-005`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `object{includeRetired, includeOpenWeightsOnly, includePreview, regions, …}`
- **中文定义**: 本次对账声明的覆盖口径（是否包含历史退役模型、纯开源权重模型、预览模型及适用区域）。
- **English Definition**: Declared scope boundaries for this lab audit (retired, open-weights-only, preview, regions).
- **证据与约束 / Evidence Rule**: 覆盖口径必须透明，防止口径漂移。
- **修复提示 / Fix Hint**: 各布尔开关使用 `true`/`false`。
- **正确示例 / Good Examples**:
  - `{ "includeRetired": true, "includeOpenWeightsOnly": true, "includePreview": true }`
- **错误示例 / Bad Examples**:
  - `{ "includeRetired": "yes" }`

### `officialCatalogs`

- **规则编号 / Rule ID**: `COV-006`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `array<object{url, kind, label, checkedAt}> (min 1)`
- **中文定义**: 用作对账真值基准的官方模型目录页与定价页清单（至少 1 项）。
- **English Definition**: Non-empty list of official catalog/pricing pages audited as the baseline.
- **证据与约束 / Evidence Rule**: 每项须提供官方 `https://` URL、`kind` 与 `checkedAt`。
- **修复提示 / Fix Hint**: 至少列出 1 个官方文档页地址。
- **正确示例 / Good Examples**:
  - `[{ "url": "https://platform.openai.com/docs/models", "kind": "models_docs", "checkedAt": "2026-04-01" }]`
- **错误示例 / Bad Examples**:
  - `[]`

### `models`

- **规则编号 / Rule ID**: `COV-007`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `array<object{officialName, callId, modelRef, status, …}>`
- **中文定义**: 官方目录中每个公开模型的覆盖台账条目（`covered` 须附 `modelRef`，`excluded` 须附 `reason`）。
- **English Definition**: Per-model reconciliation list (`covered` requires `modelRef`; `excluded` requires `reason`).
- **证据与约束 / Evidence Rule**: 禁止把未录入模型静默省略；凡排除项必须写明客观理由。
- **修复提示 / Fix Hint**: `covered` 条目补齐 `modelRef`，`excluded` 条目补齐 `reason`。
- **正确示例 / Good Examples**:
  - `[{ "officialName": "DeepSeek-V3.2", "callId": "deepseek-chat", "modelRef": "model:deepseek/deepseek-v3.2", "status": "covered" }]`
- **错误示例 / Bad Examples**:
  - `[{ "officialName": "Foo", "status": "excluded" }]`

### `pricingUnits`

- **规则编号 / Rule ID**: `COV-008`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `array<object{unit, serviceRef, tariffOffer, status, …}>`
- **中文定义**: 官方定价页或公开发布目录中每个计费单元（模型/模式/工具）的覆盖台账条目。
- **English Definition**: Per-pricing-unit reconciliation list tracking tariff coverage across official pricing tables and publicly announced unpriced previews.
- **证据与约束 / Evidence Rule**: 每个定价表单元必须明确是已覆盖（`covered`）、暂未公布定价（`unpriced`）、商务询价（`inquiry_only`）、待补（`pending`）或显式排除（`excluded`，带理由）。
- **修复提示 / Fix Hint**: `excluded` 条目必须填写 `reason`；未公布定价的公开预览模型使用 `unpriced`。
- **正确示例 / Good Examples**:
  - `[{ "unit": "deepseek-chat standard USD", "tariffOffer": "deepseek-chat-paygo", "status": "covered" }]`
  - `[{ "unit": "seedworld-1-0-preview", "status": "unpriced", "reason": "Invite-only preview; official pricing not yet published" }]`
- **错误示例 / Bad Examples**:
  - `[{ "unit": "batch", "status": "excluded" }]`

### `pendingItems`

- **规则编号 / Rule ID**: `COV-009`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `array<object{kind, subject, reason, source}>`
- **中文定义**: 显式登记的已知待补缺口（模型、定价、评测、图标、退役信息等）及原因。
- **English Definition**: Explicit backlog of known pending gaps (model, pricing, benchmark, icon, retirement) with reasons.
- **证据与约束 / Evidence Rule**: 所有暂无法补齐的项必须透明登记在此。
- **修复提示 / Fix Hint**: `kind` 须为 `model`, `pricing`, `benchmark`, `icon`, `retirement`, 或 `other`。
- **正确示例 / Good Examples**:
  - `[{ "kind": "icon", "subject": "org:example/example", "reason": "Awaiting official brand pack rights clarification" }]`
- **错误示例 / Bad Examples**:
  - `[{ "kind": "unknown_type", "subject": "x", "reason": "y" }]`

### `evidence`

- **规则编号 / Rule ID**: `COV-010.evidence`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `record<string, string (pattern) | string (uri) | object{source, locator, publisher, publishedAt, …} | array<string (pattern) | string (uri) | object{source, locator, publisher, publishedAt, …}> (min 1)>`
- **中文定义**: 按 JSON Pointer 映射的字段级证据列表，用于标明事实出处、权威等级与原文定位。
- **English Definition**: Field-level evidence map keyed by JSON Pointer linking specific fields to primary sources and locators.
- **证据与约束 / Evidence Rule**: 所有键必须为以 `/` 开头的合法 JSON Pointer。
- **修复提示 / Fix Hint**: 使用以 `/` 开头的 JSON Pointer 键。
- **正确示例 / Good Examples**:
  - `{ "/name/en": ["source:cn/gov-2026-holidays"] }`
- **错误示例 / Bad Examples**:
  - `{ "name.en": ["source:cn/gov-2026-holidays"] }`

### `notes`

- **规则编号 / Rule ID**: `COV-011.notes`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 维护者备注信息，不得替代结构化事实字段。
- **English Definition**: Editorial maintainer note; must not replace structured fact fields.
- **证据与约束 / Evidence Rule**: 备注保持简洁客观。
- **修复提示 / Fix Hint**: 提供非空字符串或省略。
- **正确示例 / Good Examples**:
  - `"Verified against 2026 official State Council notice."`
- **错误示例 / Bad Examples**:
  - `""`

## 关键嵌套字段 / Key Nested Fields

### `models[].status`

- **规则编号 / Rule ID**: `COV-007a`
- **是否必填 / Required**: 必填 / Required
- **中文定义**: 单个模型的覆盖状态：`covered`、`excluded`、`pending`、`alias_of_covered`、`retired_historical`。
- **English Definition**: Coverage status of a catalog model entry.
- **证据与约束 / Evidence Rule**: 验收门禁要求无未说明的静默遗漏。
- **修复提示 / Fix Hint**: 选择 5 个允许枚举值之一。
- **正确示例 / Good Examples**:
  - `"covered"`
  - `"excluded"`
  - `"pending"`
- **错误示例 / Bad Examples**:
  - `"todo"`

### `pricingUnits[].status`

- **规则编号 / Rule ID**: `COV-008a`
- **是否必填 / Required**: 必填 / Required
- **中文定义**: 定价单元覆盖状态：`covered`、`excluded`、`pending`、`inquiry_only`、`unpriced`（公开发布/邀测/研究预览但官方暂未公布定价）。
- **English Definition**: Coverage status of a pricing unit entry: `covered`, `excluded`, `pending`, `inquiry_only`, or `unpriced` (publicly announced, invite-only, or research preview model whose official pricing has not been published yet).
- **证据与约束 / Evidence Rule**: 仅需商务报价且无公开价格的条目使用 `inquiry_only`；公开发布但暂未公布定价的预览模型使用 `unpriced`（两者均单独统计、不计入公开定价覆盖率分母，严禁虚构 `0` 价格）。
- **修复提示 / Fix Hint**: 选择 5 个允许枚举值之一：`covered`、`excluded`、`pending`、`inquiry_only`、`unpriced`。
- **正确示例 / Good Examples**:
  - `"covered"`
  - `"inquiry_only"`
  - `"unpriced"`
- **错误示例 / Bad Examples**:
  - `"na"`
