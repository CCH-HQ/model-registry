# 双时态历史记录（History） / Bitemporal History Record (`history`)

<!-- GENERATED FILE — DO NOT EDIT MANUALLY. Run `bun run fields:gen` to update. -->

- **Schema ID / 模式标识**: `history`
- **Canonical Path / 标准路径**: `<entity>/history/<change-id>.jsonc`
- **JSON Schema Draft 2020-12**: [`editor/history.schema.json`](../../editor/history.schema.json)
- **中文说明**: 仅追加的双时态变更日志，严格分离事实生效时间与记录/观测时间，支持字段级补丁、取代与撤回。
- **English Summary**: Append-only bitemporal change record separating valid/effective time from recorded/observed time with pointer patches, supersession, and retraction.

## 顶层字段速查 / Top-Level Field Summary

| 字段 / Field | 规则号 / Rule | 必填 / Required | 类型 / Type | 词表或单位 / Vocab & Unit | 中文 / English |
| --- | --- | :---: | --- | --- | --- |
| [`changeId`](#changeid) | `HIS-001` | ✅ 必填 / Yes | `string (pattern)` | — | 历史变更记录的唯一 ID（建议采用日期加序号，如 `2026-04-01-001`）。<br>Unique identifier of this history change record (e.g. `2026-04-01-001`). |
| [`subject`](#subject) | `HIS-002` | ✅ 必填 / Yes | `string (pattern) \| string (pattern) \| string (pattern) \| string (pattern) \| string (pattern) \| string (pattern) \| string (pattern) \| string (pattern) \| string (pattern) \| string (pattern) \| string (pattern)` | — | 本次变更关联的规范实体引用。<br>Canonical entity reference modified by this change. |
| [`subjectPath`](#subjectpath) | `HIS-003` | ✅ 必填 / Yes | `string (pattern)` | — | 被变更目标文件相对于仓库根目录的路径。<br>Repository-relative file path of the modified entity document. |
| [`revision`](#revision) | `HIS-004` | ✅ 必填 / Yes | `string (pattern)` | — | 变更后目标实体的修订版本号。<br>Post-change revision identifier of the target entity. |
| [`previousRevision`](#previousrevision) | `HIS-005` | 可选 / No | `string (pattern)` | — | 变更前目标实体的上一修订号（首次创建时省略）。<br>Prior revision identifier before this change (omitted for initial records). |
| [`changeKind`](#changekind) | `HIS-006` | ✅ 必填 / Yes | `enum("initial_record" \| "fact_update" \| "effective_change" \| "correction" \| "retraction" \| … +3)` | — | 变更性质：首次建档、事实更新、生效变动、纠错勘误、撤回、新增快照、调价变更或生命周期事件。<br>Semantic classification of the change (`initial_record`, `fact_update`, `effective_change`, `correction`, `retraction`, `snapshot_added`, `pricing_change`, `lifecycle_event`). |
| [`effective`](#effective) | `HIS-007` | ✅ 必填 / Yes | `object{kind, from, until, observedOn}` | — | 事实有效时间轴元数据（区分 `effective` 官方生效时间与 `observed_snapshot` 观测快照）。<br>Valid/effective timeline metadata (`effective` vs `observed_snapshot`). |
| [`recordedAt`](#recordedat) | `HIS-008` | ✅ 必填 / Yes | `string (date-time)` | — | 该条变更写入注册表的完整带时区 ISO-8601 时间戳（系统记录轴）。<br>Full ISO-8601 timestamp with timezone offset recording when the entry was logged. |
| [`observedAt`](#observedat) | `HIS-009` | 可选 / No | `string (pattern) \| string (pattern) \| string (date) \| string (date-time)` | — | 观测到上游事实发生变化的时间（可选，保留原始精度）。<br>Timestamp when the upstream change was observed. |
| [`actor`](#actor) | `HIS-010` | ✅ 必填 / Yes | `object{id, role, identity}` | — | 执行本次变更的主体信息（`id`, `role`, 可选 `identity`），与 `trust-policy` 对应。<br>Actor who authored/applied this change (`id`, `role`, optional `identity`). |
| [`reason`](#reason) | `HIS-011` | ✅ 必填 / Yes | `string (pattern)` | — | 本次变更的简明客观原因说明。<br>Concise objective rationale explaining why this change was recorded. |
| [`supersedes`](#supersedes) | `HIS-012` | 可选 / No | `string (pattern)` | — | 本记录取代的旧历史记录 `changeId`。<br>Earlier `changeId` superseded by this record. |
| [`retracts`](#retracts) | `HIS-013` | 可选 / No | `string (pattern)` | — | 本记录撤回的错误历史记录 `changeId`。<br>Earlier erroneous `changeId` retracted by this record. |
| [`patches`](#patches) | `HIS-014` | ✅ 必填 / Yes | `array<object{op, path, oldValue, newValue, …}> (min 1)` | — | 字段级变更补丁数组（含 `op`, JSON Pointer `path`, 可选 `oldValue`/`newValue`/`source`）。<br>Non-empty list of JSON Pointer patch operations (`op`, `path`, optional `oldValue`, `newValue`, `source`). |
| [`sources`](#sources) | `HIS-015` | ✅ 必填 / Yes | `array<string (pattern) \| string (uri)> (min 1)` | — | 支撑本次历史变更的一手来源列表（至少 1 项）。<br>Non-empty list of primary sources justifying this change. |
| [`evidence`](#evidence) | `HIS-016.evidence` | 可选 / No | `record<string, string (pattern) \| string (uri) \| object{source, locator, publisher, publishedAt, …} \| array<string (pattern) \| string (uri) \| object{source, locator, publisher, publishedAt, …}> (min 1)>` | — | 按 JSON Pointer 映射的字段级证据列表，用于标明事实出处、权威等级与原文定位。<br>Field-level evidence map keyed by JSON Pointer linking specific fields to primary sources and locators. |
| [`notes`](#notes) | `HIS-017.notes` | 可选 / No | `string (pattern)` | — | 维护者备注信息，不得替代结构化事实字段。<br>Editorial maintainer note; must not replace structured fact fields. |

## 字段详细规范 / Detailed Field Reference

### `changeId`

- **规则编号 / Rule ID**: `HIS-001`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 历史变更记录的唯一 ID（建议采用日期加序号，如 `2026-04-01-001`）。
- **English Definition**: Unique identifier of this history change record (e.g. `2026-04-01-001`).
- **证据与约束 / Evidence Rule**: 与历史文件名 `<change-id>.jsonc` 一致且不可复用。
- **修复提示 / Fix Hint**: 填写唯一非空变更 ID。
- **正确示例 / Good Examples**:
  - `"2026-04-01-001"`
- **错误示例 / Bad Examples**:
  - `""`

### `subject`

- **规则编号 / Rule ID**: `HIS-002`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern) | string (pattern) | string (pattern) | string (pattern) | string (pattern) | string (pattern) | string (pattern) | string (pattern) | string (pattern) | string (pattern) | string (pattern)`
- **中文定义**: 本次变更关联的规范实体引用。
- **English Definition**: Canonical entity reference modified by this change.
- **证据与约束 / Evidence Rule**: 必须指向合法的规范实体引用。
- **修复提示 / Fix Hint**: 使用带实体类型前缀的规范引用。
- **正确示例 / Good Examples**:
  - `"model:deepseek/deepseek-v3.2"`
  - `"service:openai/openai/api-global"`
- **错误示例 / Bad Examples**:
  - `"deepseek-v3.2"`

### `subjectPath`

- **规则编号 / Rule ID**: `HIS-003`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 被变更目标文件相对于仓库根目录的路径。
- **English Definition**: Repository-relative file path of the modified entity document.
- **证据与约束 / Evidence Rule**: 必须指向实际存在的仓库相对路径。
- **修复提示 / Fix Hint**: 填写仓库相对路径，不以 `/` 开头。
- **正确示例 / Good Examples**:
  - `"models/deepseek/deepseek-v3.2/model.jsonc"`
- **错误示例 / Bad Examples**:
  - `""`

### `revision`

- **规则编号 / Rule ID**: `HIS-004`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 变更后目标实体的修订版本号。
- **English Definition**: Post-change revision identifier of the target entity.
- **证据与约束 / Evidence Rule**: 应与目标文件中的 `revision` 字段一致。
- **修复提示 / Fix Hint**: 填写非空修订号。
- **正确示例 / Good Examples**:
  - `"2026-04-01.1"`
- **错误示例 / Bad Examples**:
  - `""`

### `previousRevision`

- **规则编号 / Rule ID**: `HIS-005`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 变更前目标实体的上一修订号（首次创建时省略）。
- **English Definition**: Prior revision identifier before this change (omitted for initial records).
- **证据与约束 / Evidence Rule**: 形成可串联的版本历史链。
- **修复提示 / Fix Hint**: 填写上一版本的非空修订号或省略。
- **正确示例 / Good Examples**:
  - `"2026-03-01.1"`
- **错误示例 / Bad Examples**:
  - `""`

### `changeKind`

- **规则编号 / Rule ID**: `HIS-006`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `enum("initial_record" | "fact_update" | "effective_change" | "correction" | "retraction" | … +3)`
- **中文定义**: 变更性质：首次建档、事实更新、生效变动、纠错勘误、撤回、新增快照、调价变更或生命周期事件。
- **English Definition**: Semantic classification of the change (`initial_record`, `fact_update`, `effective_change`, `correction`, `retraction`, `snapshot_added`, `pricing_change`, `lifecycle_event`).
- **证据与约束 / Evidence Rule**: 明确区分真实世界发生新变化（`effective_change`）与修正旧录入错误（`correction`）。
- **修复提示 / Fix Hint**: 选择规定的 8 个枚举值之一。
- **正确示例 / Good Examples**:
  - `"pricing_change"`
  - `"correction"`
  - `"retraction"`
- **错误示例 / Bad Examples**:
  - `"edit"`

### `effective`

- **规则编号 / Rule ID**: `HIS-007`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `object{kind, from, until, observedOn}`
- **中文定义**: 事实有效时间轴元数据（区分 `effective` 官方生效时间与 `observed_snapshot` 观测快照）。
- **English Definition**: Valid/effective timeline metadata (`effective` vs `observed_snapshot`).
- **证据与约束 / Evidence Rule**: 支持任意历史日期的双时态回放查询。
- **修复提示 / Fix Hint**: `kind` 须为 `effective` 或 `observed_snapshot`。
- **正确示例 / Good Examples**:
  - `{ "kind": "effective", "from": "2026-03-01T00:00:00Z" }`
  - `{ "kind": "observed_snapshot", "observedOn": "2026-04-01" }`
- **错误示例 / Bad Examples**:
  - `{ "kind": "now" }`

### `recordedAt`

- **规则编号 / Rule ID**: `HIS-008`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (date-time)`
- **中文定义**: 该条变更写入注册表的完整带时区 ISO-8601 时间戳（系统记录轴）。
- **English Definition**: Full ISO-8601 timestamp with timezone offset recording when the entry was logged.
- **证据与约束 / Evidence Rule**: 必须包含明确时区偏移量（`Z` 或 `±HH:MM`）。
- **修复提示 / Fix Hint**: 改为带时区偏移的完整 ISO-8601 时间戳。
- **正确示例 / Good Examples**:
  - `"2026-04-01T12:00:00Z"`
  - `"2026-04-01T20:00:00+08:00"`
- **错误示例 / Bad Examples**:
  - `"2026-04-01"`
  - `"2026-04-01T12:00:00"`

### `observedAt`

- **规则编号 / Rule ID**: `HIS-009`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern) | string (pattern) | string (date) | string (date-time)`
- **中文定义**: 观测到上游事实发生变化的时间（可选，保留原始精度）。
- **English Definition**: Timestamp when the upstream change was observed.
- **证据与约束 / Evidence Rule**: 记录发现变更与入库之间的时间差。
- **修复提示 / Fix Hint**: 使用合法灵活 ISO 时间戳。
- **正确示例 / Good Examples**:
  - `"2026-04-01"`
- **错误示例 / Bad Examples**:
  - `"yesterday"`

### `actor`

- **规则编号 / Rule ID**: `HIS-010`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `object{id, role, identity}`
- **中文定义**: 执行本次变更的主体信息（`id`, `role`, 可选 `identity`），与 `trust-policy` 对应。
- **English Definition**: Actor who authored/applied this change (`id`, `role`, optional `identity`).
- **证据与约束 / Evidence Rule**: 便于审计高信任度 Agent 与维护者直写记录。
- **修复提示 / Fix Hint**: `role` 须为 `maintainer`, `trusted_agent`, `community`, 或 `system`。
- **正确示例 / Good Examples**:
  - `{ "id": "trusted-maintainer-bot", "role": "trusted_agent" }`
- **错误示例 / Bad Examples**:
  - `{ "id": "bot", "role": "admin" }`

### `reason`

- **规则编号 / Rule ID**: `HIS-011`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 本次变更的简明客观原因说明。
- **English Definition**: Concise objective rationale explaining why this change was recorded.
- **证据与约束 / Evidence Rule**: 清晰说明变更动因或纠错依据。
- **修复提示 / Fix Hint**: 填写非空原因说明。
- **正确示例 / Good Examples**:
  - `"Official API pricing cut effective 2026-03-01."`
- **错误示例 / Bad Examples**:
  - `""`

### `supersedes`

- **规则编号 / Rule ID**: `HIS-012`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 本记录取代的旧历史记录 `changeId`。
- **English Definition**: Earlier `changeId` superseded by this record.
- **证据与约束 / Evidence Rule**: 历史只追加不删改。
- **修复提示 / Fix Hint**: 填写被取代记录的 `changeId`。
- **正确示例 / Good Examples**:
  - `"2026-03-01-001"`
- **错误示例 / Bad Examples**:
  - `""`

### `retracts`

- **规则编号 / Rule ID**: `HIS-013`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 本记录撤回的错误历史记录 `changeId`。
- **English Definition**: Earlier erroneous `changeId` retracted by this record.
- **证据与约束 / Evidence Rule**: 撤回必须配合说明原因与一手更正来源。
- **修复提示 / Fix Hint**: 填写被撤回记录的 `changeId`。
- **正确示例 / Good Examples**:
  - `"2026-03-15-002"`
- **错误示例 / Bad Examples**:
  - `""`

### `patches`

- **规则编号 / Rule ID**: `HIS-014`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `array<object{op, path, oldValue, newValue, …}> (min 1)`
- **中文定义**: 字段级变更补丁数组（含 `op`, JSON Pointer `path`, 可选 `oldValue`/`newValue`/`source`）。
- **English Definition**: Non-empty list of JSON Pointer patch operations (`op`, `path`, optional `oldValue`, `newValue`, `source`).
- **证据与约束 / Evidence Rule**: 每条补丁 `path` 必须是以 `/` 开头的 JSON Pointer。
- **修复提示 / Fix Hint**: 至少提供 1 条合法补丁，且 `op` 为 `add`/`replace`/`remove`。
- **正确示例 / Good Examples**:
  - `[{ "op": "replace", "path": "/quotes/USD/charges/input", "oldValue": "3.00", "newValue": "2.50" }]`
- **错误示例 / Bad Examples**:
  - `[]`
  - `[{ "op": "replace", "path": "quotes.USD.input" }]`

### `sources`

- **规则编号 / Rule ID**: `HIS-015`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `array<string (pattern) | string (uri)> (min 1)`
- **中文定义**: 支撑本次历史变更的一手来源列表（至少 1 项）。
- **English Definition**: Non-empty list of primary sources justifying this change.
- **证据与约束 / Evidence Rule**: 任何变更均须可溯源。
- **修复提示 / Fix Hint**: 至少提供 1 个合法来源引用或 HTTPS URL。
- **正确示例 / Good Examples**:
  - `["source:openai/pricing-2026-03"]`
- **错误示例 / Bad Examples**:
  - `[]`

### `evidence`

- **规则编号 / Rule ID**: `HIS-016.evidence`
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

- **规则编号 / Rule ID**: `HIS-017.notes`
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

### `effective.kind`

- **规则编号 / Rule ID**: `HIS-007a`
- **是否必填 / Required**: 必填 / Required
- **中文定义**: 生效时间口径：`effective`（官方明确生效期）或 `observed_snapshot`（页面观测日）。
- **English Definition**: Timeline basis: `effective` or `observed_snapshot`.
- **证据与约束 / Evidence Rule**: 不得将观测日伪装成官方生效日。
- **修复提示 / Fix Hint**: 使用 `effective` 或 `observed_snapshot`。
- **正确示例 / Good Examples**:
  - `"effective"`
  - `"observed_snapshot"`
- **错误示例 / Bad Examples**:
  - `"estimated"`

### `patches[].path`

- **规则编号 / Rule ID**: `HIS-014a`
- **是否必填 / Required**: 必填 / Required
- **中文定义**: 补丁指向目标文件字段的 RFC 6901 JSON Pointer 路径。
- **English Definition**: RFC 6901 JSON Pointer targeting the modified field.
- **证据与约束 / Evidence Rule**: 必须以 `/` 开头。
- **修复提示 / Fix Hint**: 改用 `/` 分隔的 JSON Pointer。
- **正确示例 / Good Examples**:
  - `"/limits/contextWindow"`
  - `"/quotes/CNY/charges/output"`
- **错误示例 / Bad Examples**:
  - `"limits.contextWindow"`
