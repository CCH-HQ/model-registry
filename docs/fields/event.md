# 生命周期事件（Event） / Lifecycle Event (`event`)

<!-- GENERATED FILE — DO NOT EDIT MANUALLY. Run `bun run fields:gen` to update. -->

- **Schema ID / 模式标识**: `event`
- **Canonical Path / 标准路径**: `models/<ns>/<id>/events/*.jsonc | providers/<ns>/<id>/events/*.jsonc`
- **JSON Schema Draft 2020-12**: [`editor/event.schema.json`](../../editor/event.schema.json)
- **中文说明**: 记录精确作用域内的废弃、退役、阶段切换或迁移公告，严格区分 `hard` / `tentative` / `not_before` / `pending` 四类退役日期并保留原文。
- **English Summary**: Scoped deprecation, retirement, stage-change, or migration notice separating `hard`, `tentative`, `not_before`, and `pending` dates with verbatim status text.

## 顶层字段速查 / Top-Level Field Summary

| 字段 / Field | 规则号 / Rule | 必填 / Required | 类型 / Type | 词表或单位 / Vocab & Unit | 中文 / English |
| --- | --- | :---: | --- | --- | --- |
| [`kind`](#kind) | `EVT-001` | ✅ 必填 / Yes | `enum("stage_change" \| "deprecation" \| "retirement_notice" \| "retirement_confirmed" \| "migration_update" \| … +3)` | — | 生命周期事件类型：阶段变更、废弃通知、退役预告、退役确认、迁移更新、生命周期勘误、调价公告、绑定变更。<br>Lifecycle event type. |
| [`subject`](#subject) | `EVT-002` | ✅ 必填 / Yes | `string (pattern) \| string (pattern) \| string (pattern) \| string (pattern)` | — | 事件作用的主实体引用（`model:`, `service:`, `provider:`, 或 `family:`）。<br>Target entity reference affected by this event (`model:`, `service:`, `provider:`, or `family:`). |
| [`scope`](#scope) | `EVT-003` | ✅ 必填 / Yes | `object{level, service, callId, accessRegion, …}` | — | 事件精确生效范围，避免把单云或单区域下线误报为全网退役。<br>Exact scope boundary preventing single-provider or single-region notices from being misread as global retirements. |
| [`authority`](#authority) | `EVT-004` | ✅ 必填 / Yes | `enum("vendor_official" \| "provider_official" \| "upstream_notice" \| "official_social" \| "third_party_report")` | — | 发布该事件公告的权威级别（模型厂商一手、平台官方、上游通知、官方社媒或第三方报道）。<br>Authority level of the event notice (`vendor_official`, `provider_official`, `upstream_notice`, `official_social`, `third_party_report`). |
| [`announcedAt`](#announcedat) | `EVT-005` | ✅ 必填 / Yes | `string (pattern) \| string (pattern) \| string (date) \| string (date-time)` | — | 公告发布时间（保留官方原始精度）。<br>Timestamp when the event was publicly announced (original precision). |
| [`checkedAt`](#checkedat) | `EVT-006` | ✅ 必填 / Yes | `string (pattern) \| string (pattern) \| string (date) \| string (date-time)` | — | 维护者核对公告的时间。<br>Timestamp when this notice was verified. |
| [`source`](#source) | `EVT-007` | ✅ 必填 / Yes | `string (pattern) \| string (uri)` | — | 事件公告的一手来源引用或 HTTPS URL。<br>Primary source citation (`source:` ref or HTTPS URL) for this event. |
| [`locator`](#locator) | `EVT-008` | ✅ 必填 / Yes | `string (pattern)` | — | 公告中对应条目的具体定位（表格行、章节锚点、日期段）。<br>Exact locator inside the source notice (section heading, table row, anchor). |
| [`rawStatusText`](#rawstatustext) | `EVT-009` | ✅ 必填 / Yes | `string (pattern)` | — | 官方公告中关于状态与下线日期的原句摘录（逐字保留，便于识别 `no earlier than` 等软措辞）。<br>Verbatim status/retirement wording quoted from the official notice. |
| [`newStage`](#newstage) | `EVT-010` | 可选 / No | `enum("ga" \| "preview" \| "experimental" \| "deprecated" \| "retired" \| "open_weights_only")` | — | 该事件引起的新生命周期阶段（`ga`, `preview`, `experimental`, `deprecated`, `retired`, `open_weights_only`）。<br>Resulting lifecycle stage established by this event. |
| [`retirement`](#retirement) | `EVT-011` | 可选 / No | `object{date, retirementKind, rawDateText, timezoneNote}` | — | 结构化退役日期对象，强制区分 `hard`（硬下线）、`tentative`（暂定）、`not_before`（不早于）、`pending`（待定无日期）。<br>Structured retirement schedule distinguishing `hard`, `tentative`, `not_before`, and `pending` dates. |
| [`migration`](#migration) | `EVT-012` | 可选 / No | `object{recommendedTarget, callIdReplacement, compatible, notes}` | — | 官方建议的替代迁移路径（推荐目标模型、替代调用 ID、兼容性与双语说明）。<br>Official migration guidance (recommended model, replacement call ID, compatibility, bilingual notes). |
| [`supersedes`](#supersedes) | `EVT-013` | 可选 / No | `string (pattern)` | — | 本事件所取代的旧事件标识（例如退役延期公告取代原退役通知）。<br>Identifier of an earlier event superseded by this notice (e.g. retirement extension). |
| [`retracts`](#retracts) | `EVT-014` | 可选 / No | `string (pattern)` | — | 本事件所撤回的错误或作废事件标识。<br>Identifier of an earlier erroneous event retracted by this record. |
| [`effectiveFrom`](#effectivefrom) | `EVT-015` | 可选 / No | `string (pattern) \| string (pattern) \| string (date) \| string (date-time)` | — | 事件生效时间（当公告日与生效日不同时填写）。<br>Timestamp when the event takes effect if distinct from `announcedAt`. |
| [`evidence`](#evidence) | `EVT-016.evidence` | 可选 / No | `record<string, string (pattern) \| string (uri) \| object{source, locator, publisher, publishedAt, …} \| array<string (pattern) \| string (uri) \| object{source, locator, publisher, publishedAt, …}> (min 1)>` | — | 按 JSON Pointer 映射的字段级证据列表，用于标明事实出处、权威等级与原文定位。<br>Field-level evidence map keyed by JSON Pointer linking specific fields to primary sources and locators. |
| [`notes`](#notes) | `EVT-017.notes` | 可选 / No | `string (pattern)` | — | 维护者备注信息，不得替代结构化事实字段。<br>Editorial maintainer note; must not replace structured fact fields. |

## 字段详细规范 / Detailed Field Reference

### `kind`

- **规则编号 / Rule ID**: `EVT-001`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `enum("stage_change" | "deprecation" | "retirement_notice" | "retirement_confirmed" | "migration_update" | … +3)`
- **中文定义**: 生命周期事件类型：阶段变更、废弃通知、退役预告、退役确认、迁移更新、生命周期勘误、调价公告、绑定变更。
- **English Definition**: Lifecycle event type.
- **证据与约束 / Evidence Rule**: 不同事件各自追加记录，通过 `supersedes`/`retracts` 修正而非覆盖历史。
- **修复提示 / Fix Hint**: 使用规定的 8 个枚举值之一。
- **正确示例 / Good Examples**:
  - `"deprecation"`
  - `"retirement_notice"`
  - `"retirement_confirmed"`
- **错误示例 / Bad Examples**:
  - `"shutdown"`

### `subject`

- **规则编号 / Rule ID**: `EVT-002`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern) | string (pattern) | string (pattern) | string (pattern)`
- **中文定义**: 事件作用的主实体引用（`model:`, `service:`, `provider:`, 或 `family:`）。
- **English Definition**: Target entity reference affected by this event (`model:`, `service:`, `provider:`, or `family:`).
- **证据与约束 / Evidence Rule**: 必须指向已存在的规范实体引用。
- **修复提示 / Fix Hint**: 使用合法的实体引用格式。
- **正确示例 / Good Examples**:
  - `"model:openai/gpt-4.5"`
  - `"service:aws/bedrock/us-east-1"`
- **错误示例 / Bad Examples**:
  - `"gpt-4.5"`

### `scope`

- **规则编号 / Rule ID**: `EVT-003`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `object{level, service, callId, accessRegion, …}`
- **中文定义**: 事件精确生效范围，避免把单云或单区域下线误报为全网退役。
- **English Definition**: Exact scope boundary preventing single-provider or single-region notices from being misread as global retirements.
- **证据与约束 / Evidence Rule**: 云平台单独下线必须标为 `service` 或 `region`，不得标 `model_global`。
- **修复提示 / Fix Hint**: `scope.level` 使用允许的 7 个层级枚举值之一。
- **正确示例 / Good Examples**:
  - `{ "level": "model_global" }`
  - `{ "level": "service", "service": "service:aws/bedrock/us-east-1", "accessRegion": "us-east-1" }`
- **错误示例 / Bad Examples**:
  - `{ "level": "everywhere" }`

### `authority`

- **规则编号 / Rule ID**: `EVT-004`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `enum("vendor_official" | "provider_official" | "upstream_notice" | "official_social" | "third_party_report")`
- **中文定义**: 发布该事件公告的权威级别（模型厂商一手、平台官方、上游通知、官方社媒或第三方报道）。
- **English Definition**: Authority level of the event notice (`vendor_official`, `provider_official`, `upstream_notice`, `official_social`, `third_party_report`).
- **证据与约束 / Evidence Rule**: 第三方传闻不得直接触发官方退役确认。
- **修复提示 / Fix Hint**: 选择 5 个允许枚举值之一。
- **正确示例 / Good Examples**:
  - `"vendor_official"`
  - `"provider_official"`
- **错误示例 / Bad Examples**:
  - `"rumor"`

### `announcedAt`

- **规则编号 / Rule ID**: `EVT-005`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern) | string (pattern) | string (date) | string (date-time)`
- **中文定义**: 公告发布时间（保留官方原始精度）。
- **English Definition**: Timestamp when the event was publicly announced (original precision).
- **证据与约束 / Evidence Rule**: 以公告页发布日期为准。
- **修复提示 / Fix Hint**: 使用合法灵活 ISO 时间戳。
- **正确示例 / Good Examples**:
  - `"2026-02-14"`
  - `"2026-02-14T18:00:00Z"`
- **错误示例 / Bad Examples**:
  - `"Feb 14, 2026"`

### `checkedAt`

- **规则编号 / Rule ID**: `EVT-006`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern) | string (pattern) | string (date) | string (date-time)`
- **中文定义**: 维护者核对公告的时间。
- **English Definition**: Timestamp when this notice was verified.
- **证据与约束 / Evidence Rule**: 用于审计事件状态新鲜度。
- **修复提示 / Fix Hint**: 使用合法灵活 ISO 时间戳。
- **正确示例 / Good Examples**:
  - `"2026-04-01"`
- **错误示例 / Bad Examples**:
  - `""`

### `source`

- **规则编号 / Rule ID**: `EVT-007`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern) | string (uri)`
- **中文定义**: 事件公告的一手来源引用或 HTTPS URL。
- **English Definition**: Primary source citation (`source:` ref or HTTPS URL) for this event.
- **证据与约束 / Evidence Rule**: 必须提供可直达核验的一手公告。
- **修复提示 / Fix Hint**: 提供合法 `source:` 引用或 `https://` URL。
- **正确示例 / Good Examples**:
  - `"source:anthropic/deprecations-page"`
- **错误示例 / Bad Examples**:
  - `""`

### `locator`

- **规则编号 / Rule ID**: `EVT-008`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 公告中对应条目的具体定位（表格行、章节锚点、日期段）。
- **English Definition**: Exact locator inside the source notice (section heading, table row, anchor).
- **证据与约束 / Evidence Rule**: 多模型共用同一废弃页时，定位器是复核关键。
- **修复提示 / Fix Hint**: 填写非空定位描述。
- **正确示例 / Good Examples**:
  - `"Model deprecations table -> claude-3-5-sonnet-20241022"`
- **错误示例 / Bad Examples**:
  - `""`

### `rawStatusText`

- **规则编号 / Rule ID**: `EVT-009`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 官方公告中关于状态与下线日期的原句摘录（逐字保留，便于识别 `no earlier than` 等软措辞）。
- **English Definition**: Verbatim status/retirement wording quoted from the official notice.
- **证据与约束 / Evidence Rule**: 必须原样摘录关键句，防止把“不早于”误判为硬下线日。
- **修复提示 / Fix Hint**: 粘贴官方状态原句。
- **正确示例 / Good Examples**:
  - `"Deprecated on 2026-01-15; retirement no earlier than 2026-07-15."`
- **错误示例 / Bad Examples**:
  - `""`

### `newStage`

- **规则编号 / Rule ID**: `EVT-010`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `enum("ga" | "preview" | "experimental" | "deprecated" | "retired" | "open_weights_only")`
- **中文定义**: 该事件引起的新生命周期阶段（`ga`, `preview`, `experimental`, `deprecated`, `retired`, `open_weights_only`）。
- **English Definition**: Resulting lifecycle stage established by this event.
- **证据与约束 / Evidence Rule**: 需与 `rawStatusText` 语义一致。
- **修复提示 / Fix Hint**: 选择允许的 6 个阶段值之一。
- **正确示例 / Good Examples**:
  - `"deprecated"`
  - `"retired"`
- **错误示例 / Bad Examples**:
  - `"sunset"`

### `retirement`

- **规则编号 / Rule ID**: `EVT-011`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `object{date, retirementKind, rawDateText, timezoneNote}`
- **中文定义**: 结构化退役日期对象，强制区分 `hard`（硬下线）、`tentative`（暂定）、`not_before`（不早于）、`pending`（待定无日期）。
- **English Definition**: Structured retirement schedule distinguishing `hard`, `tentative`, `not_before`, and `pending` dates.
- **证据与约束 / Evidence Rule**: `hard`/`not_before` 必须填 `date`；`pending` 必须省略 `date`。
- **修复提示 / Fix Hint**: 根据官方措辞选择正确的 `retirementKind` 并匹配 `date` 存在性规则。
- **正确示例 / Good Examples**:
  - `{ "date": "2026-07-15", "retirementKind": "not_before", "rawDateText": "No earlier than July 15, 2026" }`
  - `{ "retirementKind": "pending", "rawDateText": "TBD" }`
- **错误示例 / Bad Examples**:
  - `{ "date": "2026-07-15", "retirementKind": "pending" }`
  - `{ "retirementKind": "hard" }`

### `migration`

- **规则编号 / Rule ID**: `EVT-012`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `object{recommendedTarget, callIdReplacement, compatible, notes}`
- **中文定义**: 官方建议的替代迁移路径（推荐目标模型、替代调用 ID、兼容性与双语说明）。
- **English Definition**: Official migration guidance (recommended model, replacement call ID, compatibility, bilingual notes).
- **证据与约束 / Evidence Rule**: 仅收录官方明确推荐的替代项。
- **修复提示 / Fix Hint**: `recommendedTarget` 使用 `model:<ns>/<id>` 格式。
- **正确示例 / Good Examples**:
  - `{ "recommendedTarget": "model:anthropic/claude-sonnet-4", "callIdReplacement": "claude-sonnet-4-20250514", "compatible": true }`
- **错误示例 / Bad Examples**:
  - `{ "recommendedTarget": "claude-sonnet-4" }`

### `supersedes`

- **规则编号 / Rule ID**: `EVT-013`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 本事件所取代的旧事件标识（例如退役延期公告取代原退役通知）。
- **English Definition**: Identifier of an earlier event superseded by this notice (e.g. retirement extension).
- **证据与约束 / Evidence Rule**: 保留完整历史变更链。
- **修复提示 / Fix Hint**: 填写被取代事件的非空 ID 或文件名键。
- **正确示例 / Good Examples**:
  - `"2026-01-15-retirement-notice"`
- **错误示例 / Bad Examples**:
  - `""`

### `retracts`

- **规则编号 / Rule ID**: `EVT-014`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 本事件所撤回的错误或作废事件标识。
- **English Definition**: Identifier of an earlier erroneous event retracted by this record.
- **证据与约束 / Evidence Rule**: 撤回勘误时须附更正来源。
- **修复提示 / Fix Hint**: 填写被撤回事件的非空标识。
- **正确示例 / Good Examples**:
  - `"2026-02-01-erroneous-notice"`
- **错误示例 / Bad Examples**:
  - `""`

### `effectiveFrom`

- **规则编号 / Rule ID**: `EVT-015`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern) | string (pattern) | string (date) | string (date-time)`
- **中文定义**: 事件生效时间（当公告日与生效日不同时填写）。
- **English Definition**: Timestamp when the event takes effect if distinct from `announcedAt`.
- **证据与约束 / Evidence Rule**: 按公告中的生效日期填写。
- **修复提示 / Fix Hint**: 使用合法灵活 ISO 时间戳。
- **正确示例 / Good Examples**:
  - `"2026-03-01"`
- **错误示例 / Bad Examples**:
  - `"next month"`

### `evidence`

- **规则编号 / Rule ID**: `EVT-016.evidence`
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

- **规则编号 / Rule ID**: `EVT-017.notes`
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

### `scope.level`

- **规则编号 / Rule ID**: `EVT-003a`
- **是否必填 / Required**: 必填 / Required
- **中文定义**: 事件影响层级：`model_global`, `snapshot`, `service`, `call_id`, `region`, `account_tier`, `market`。
- **English Definition**: Granularity level of the lifecycle event scope.
- **证据与约束 / Evidence Rule**: 准确匹配公告实际适用的边界。
- **修复提示 / Fix Hint**: 选择 7 个允许层级枚举值之一。
- **正确示例 / Good Examples**:
  - `"call_id"`
  - `"model_global"`
- **错误示例 / Bad Examples**:
  - `"global"`

### `retirement.retirementKind`

- **规则编号 / Rule ID**: `EVT-011a`
- **是否必填 / Required**: 必填 / Required
- **中文定义**: 退役日期性质：`hard`（确切关停日）、`tentative`（预计/暂定）、`not_before`（不早于某日）、`pending`（尚未公布日期）。
- **English Definition**: Semantic firmness of the retirement date (`hard`, `tentative`, `not_before`, `pending`).
- **证据与约束 / Evidence Rule**: 如实对应官方英文/中文承诺强度。
- **修复提示 / Fix Hint**: 选择 4 个枚举值之一。
- **正确示例 / Good Examples**:
  - `"hard"`
  - `"not_before"`
  - `"pending"`
- **错误示例 / Bad Examples**:
  - `"confirmed"`

### `retirement.date`

- **规则编号 / Rule ID**: `EVT-011b`
- **是否必填 / Required**: 可选 / Optional
- **中文定义**: 退役日期或精确时间（仅当官方给出日期时填写；`pending` 时禁止填写）。
- **English Definition**: Retirement date or timestamp; required for `hard`/`not_before`, forbidden for `pending`.
- **证据与约束 / Evidence Rule**: 保持官方原始精度与时区。
- **修复提示 / Fix Hint**: 使用合法灵活 ISO 时间戳；待定状态请删去 `date` 键。
- **正确示例 / Good Examples**:
  - `"2026-07-15"`
  - `"2026-07-15T00:00:00Z"`
- **错误示例 / Bad Examples**:
  - `"TBD"`
