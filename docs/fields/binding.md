# 调用 ID 绑定（Binding） / Call-ID Binding (`binding`)

<!-- GENERATED FILE — DO NOT EDIT MANUALLY. Run `bun run fields:gen` to update. -->

- **Schema ID / 模式标识**: `binding`
- **Canonical Path / 标准路径**: `providers/<ns>/<id>/services/<key>/bindings/<key>.jsonc`
- **JSON Schema Draft 2020-12**: [`editor/binding.schema.json`](../../editor/binding.schema.json)
- **中文说明**: 原样保存平台调用字符串 `callId`，并将其映射到公开模型、固定快照或显式标注为未披露/未验证后端。
- **English Summary**: Scoped mapping preserving a verbatim provider `callId` and linking it to a public model, fixed snapshot, or undisclosed/unverified backend.

## 顶层字段速查 / Top-Level Field Summary

| 字段 / Field | 规则号 / Rule | 必填 / Required | 类型 / Type | 词表或单位 / Vocab & Unit | 中文 / English |
| --- | --- | :---: | --- | --- | --- |
| [`callId`](#callid) | `BND-001` | ✅ 必填 / Yes | `string (pattern)` | — | 服务商 API 实际接收的原始模型调用标识符（严格区分大小写与符号，原样保留）。<br>Exact verbatim model identifier accepted by the provider API. |
| [`service`](#service) | `BND-002` | 可选 / No | `string (pattern)` | — | 该绑定归属的服务引用（`service:<ns>/<provider>/<service>`）。<br>Owning provider service reference (`service:<ns>/<provider>/<service>`). |
| [`aliasKind`](#aliaskind) | `BND-003` | 可选 / No | `enum("canonical" \| "rolling" \| "pinned" \| "legacy" \| "service_tier" \| "opaque")` | — | 调用 ID 别名类型：规范名、滚动别名、锁定快照、历史别名、服务等级别名或不透明路由名。<br>Alias classification: `canonical`, `rolling`, `pinned`, `legacy`, `service_tier`, or `opaque`. |
| [`target`](#target) | `BND-004` | 可选 / No | `string (pattern)` | — | 映射到的公开模型或固定快照引用（`model:<ns>/<id>` 或 `model:<ns>/<id>#snapshots/<key>`）。<br>Resolved public model or pinned snapshot reference (`model:<ns>/<id>[#snapshots/<key>]`). |
| [`targetState`](#targetstate) | `BND-005` | ✅ 必填 / Yes | `enum("verified" \| "model_only" \| "undisclosed" \| "unverified" \| "disputed")` | — | 目标映射的核实状态：`verified`（精确到模型或快照）、`model_only`（仅知公开模型）、`undisclosed`、`unverified`、`disputed`。<br>Verification state of the backend target (`verified`, `model_only`, `undisclosed`, `unverified`, `disputed`). |
| [`protocol`](#protocol) | `BND-006` | 可选 / No | `string (pattern)` | `vocab:protocol` | 该绑定适用的特定协议（当同 `callId` 仅在某协议下有效时填写）。<br>Specific wire protocol under which this binding applies. |
| [`endpoint`](#endpoint) | `BND-007` | 可选 / No | `string (pattern)` | — | 该调用 ID 限定的 API 路径或端点标识（如 `/v1/responses`）。<br>Specific API endpoint path or identifier scoped to this binding. |
| [`accessRegion`](#accessregion) | `BND-008` | 可选 / No | `string (pattern)` | — | 该绑定生效的接入地域。<br>Access region scoping this binding. |
| [`processingScope`](#processingscope) | `BND-009` | 可选 / No | `string (pattern)` | — | 该绑定对应的数据处理与推理驻留范围（如 cross-region inference profile）。<br>Data processing scope associated with this binding (e.g. regional vs cross-region profile). |
| [`serviceTier`](#servicetier) | `BND-010` | 可选 / No | `string (pattern)` | — | 绑定对应的服务等级（如 `standard`, `flex`, `priority`, `batch`）。<br>Service tier associated with this binding (e.g. `standard`, `flex`, `priority`, `batch`). |
| [`requestConditions`](#requestconditions) | `BND-011` | 可选 / No | `record<string, string (pattern)>` | — | 触发该绑定或子路由的额外请求头/参数条件。<br>Additional request header or parameter conditions required to select this binding. |
| [`effective`](#effective) | `BND-012` | 可选 / No | `object{from, until, transitionNote}` | — | 滚动别名的指向生效时间窗口（`from`, `until`, `transitionNote`），确保历史指向可回放。<br>Effective time window (`from`, `until`, `transitionNote`) for rolling alias target changes. |
| [`observedAt`](#observedat) | `BND-013` | 可选 / No | `string (pattern) \| string (pattern) \| string (date) \| string (date-time)` | — | 首次观测到该调用 ID 指向的时间。<br>Timestamp when this binding was first observed. |
| [`checkedAt`](#checkedat) | `BND-014` | 可选 / No | `string (pattern) \| string (pattern) \| string (date) \| string (date-time)` | — | 最近一次核验该绑定仍然有效的时间。<br>Timestamp when this binding was last verified. |
| [`status`](#status) | `BND-015` | 可选 / No | `enum("active" \| "deprecated" \| "retired" \| "unknown")` | — | 绑定当前可用状态：`active`、`deprecated`、`retired`、`unknown`。<br>Current lifecycle state of this call-ID binding. |
| [`pricingStatus`](#pricingstatus) | `BND-020` | 可选 / No | `enum("published" \| "unpriced" \| "inquiry_only" \| "free_preview")` | — | 绑定当前的定价公开状态：`published`（已公布正式报价）、`unpriced`（公开发布但暂未公布定价，如研究预览/邀测模型）、`inquiry_only`（需商务询价）、`free_preview`（官方明确免费预览）。<br>Current pricing publication status for this call-ID binding: `published` (official pricing published), `unpriced` (publicly announced or invite-only preview without published pricing yet), `inquiry_only` (enterprise sales-quoted), or `free_preview` (officially free preview). |
| [`offers`](#offers) | `BND-016` | 可选 / No | `array<string (pattern)>` | — | 关联的报价档位键名列表（对应 `tariff.offer`）。<br>List of associated commercial offer keys matching `tariff.offer`. |
| [`sources`](#sources) | `BND-017.sources` | 可选 / No | `array<string (pattern) \| string (uri)>` | — | 支撑本实体记录的一手来源列表（推荐引用 `source:<ns>/<key>`，也可填完整 HTTPS URL）。<br>Primary source references supporting this record (`source:<ns>/<key>` preferred, or direct HTTPS URLs). |
| [`evidence`](#evidence) | `BND-018.evidence` | 可选 / No | `record<string, string (pattern) \| string (uri) \| object{source, locator, publisher, publishedAt, …} \| array<string (pattern) \| string (uri) \| object{source, locator, publisher, publishedAt, …}> (min 1)>` | — | 按 JSON Pointer 映射的字段级证据列表，用于标明事实出处、权威等级、原文摘录或定位器。<br>Field-level evidence map keyed by JSON Pointer, linking individual facts to sources, authority levels, and locators. |
| [`notes`](#notes) | `BND-019.notes` | 可选 / No | `string (pattern)` | — | 维护者补充备注，用于记录边界说明或上下文，不得替代结构化事实字段。<br>Maintainer editorial note for contextual caveats; must not replace structured fact fields. |

## 字段详细规范 / Detailed Field Reference

### `callId`

- **规则编号 / Rule ID**: `BND-001`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 服务商 API 实际接收的原始模型调用标识符（严格区分大小写与符号，原样保留）。
- **English Definition**: Exact verbatim model identifier accepted by the provider API.
- **证据与约束 / Evidence Rule**: 禁止改写、规范化或猜测调用字符串。
- **修复提示 / Fix Hint**: 直接复制官方文档或 `/models` 接口返回的原始字符串。
- **正确示例 / Good Examples**:
  - `"gpt-5-2025-08-07"`
  - `"anthropic.claude-sonnet-4-20250514-v1:0"`
  - `"ep-auto"`
- **错误示例 / Bad Examples**:
  - `""`

### `service`

- **规则编号 / Rule ID**: `BND-002`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 该绑定归属的服务引用（`service:<ns>/<provider>/<service>`）。
- **English Definition**: Owning provider service reference (`service:<ns>/<provider>/<service>`).
- **证据与约束 / Evidence Rule**: 独立绑定文件应指向对应服务节点。
- **修复提示 / Fix Hint**: 使用标准 `service:` 引用格式。
- **正确示例 / Good Examples**:
  - `"service:aws/bedrock/us-east-1"`
- **错误示例 / Bad Examples**:
  - `"us-east-1"`

### `aliasKind`

- **规则编号 / Rule ID**: `BND-003`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `enum("canonical" | "rolling" | "pinned" | "legacy" | "service_tier" | "opaque")`
- **中文定义**: 调用 ID 别名类型：规范名、滚动别名、锁定快照、历史别名、服务等级别名或不透明路由名。
- **English Definition**: Alias classification: `canonical`, `rolling`, `pinned`, `legacy`, `service_tier`, or `opaque`.
- **证据与约束 / Evidence Rule**: 会随时间漂移的调用名（如 `deepseek-chat`）应标为 `rolling` 或 `opaque`。
- **修复提示 / Fix Hint**: 选择规定的 6 个枚举值之一。
- **正确示例 / Good Examples**:
  - `"pinned"`
  - `"rolling"`
  - `"opaque"`
- **错误示例 / Bad Examples**:
  - `"latest"`

### `target`

- **规则编号 / Rule ID**: `BND-004`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 映射到的公开模型或固定快照引用（`model:<ns>/<id>` 或 `model:<ns>/<id>#snapshots/<key>`）。
- **English Definition**: Resolved public model or pinned snapshot reference (`model:<ns>/<id>[#snapshots/<key>]`).
- **证据与约束 / Evidence Rule**: 当 `targetState` 为 `verified` 或 `model_only` 时必填；未披露路由不可猜测目标模型。
- **修复提示 / Fix Hint**: 使用合法的 `model:` 引用；若后端未公开则将 `targetState` 设为 `undisclosed` 并省略 `target`。
- **正确示例 / Good Examples**:
  - `"model:openai/gpt-4o#snapshots/2024-11-20"`
  - `"model:deepseek/deepseek-v3.2"`
- **错误示例 / Bad Examples**:
  - `"gpt-4o"`

### `targetState`

- **规则编号 / Rule ID**: `BND-005`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `enum("verified" | "model_only" | "undisclosed" | "unverified" | "disputed")`
- **中文定义**: 目标映射的核实状态：`verified`（精确到模型或快照）、`model_only`（仅知公开模型）、`undisclosed`、`unverified`、`disputed`。
- **English Definition**: Verification state of the backend target (`verified`, `model_only`, `undisclosed`, `unverified`, `disputed`).
- **证据与约束 / Evidence Rule**: 官方不透明路由别名或中转站未验证指向严禁标 `verified`。
- **修复提示 / Fix Hint**: 使用 5 个允许枚举值之一，并确保与 `target` 是否存在相匹配。
- **正确示例 / Good Examples**:
  - `"verified"`
  - `"undisclosed"`
- **错误示例 / Bad Examples**:
  - `"guessed"`

### `protocol`

- **规则编号 / Rule ID**: `BND-006`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **开放词表域 / Vocab Domain**: `protocol`
- **中文定义**: 该绑定适用的特定协议（当同 `callId` 仅在某协议下有效时填写）。
- **English Definition**: Specific wire protocol under which this binding applies.
- **证据与约束 / Evidence Rule**: 与服务商协议文档一致。
- **修复提示 / Fix Hint**: 使用开放词表 `protocol` 中的非空词键。
- **正确示例 / Good Examples**:
  - `"openai-responses"`
- **错误示例 / Bad Examples**:
  - `""`

### `endpoint`

- **规则编号 / Rule ID**: `BND-007`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 该调用 ID 限定的 API 路径或端点标识（如 `/v1/responses`）。
- **English Definition**: Specific API endpoint path or identifier scoped to this binding.
- **证据与约束 / Evidence Rule**: 用于区分同调用 ID 在不同端点上的行为差异。
- **修复提示 / Fix Hint**: 填写非空端点字符串。
- **正确示例 / Good Examples**:
  - `"/v1/responses"`
  - `"/v1/embeddings"`
- **错误示例 / Bad Examples**:
  - `""`

### `accessRegion`

- **规则编号 / Rule ID**: `BND-008`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 该绑定生效的接入地域。
- **English Definition**: Access region scoping this binding.
- **证据与约束 / Evidence Rule**: 区域限定部署必须标明区域。
- **修复提示 / Fix Hint**: 填写非空地域代码。
- **正确示例 / Good Examples**:
  - `"us-west-2"`
- **错误示例 / Bad Examples**:
  - `""`

### `processingScope`

- **规则编号 / Rule ID**: `BND-009`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 该绑定对应的数据处理与推理驻留范围（如 cross-region inference profile）。
- **English Definition**: Data processing scope associated with this binding (e.g. regional vs cross-region profile).
- **证据与约束 / Evidence Rule**: 跨区路由前缀（如 `us.` / `global.`）应明确标出处理范围。
- **修复提示 / Fix Hint**: 填写非空范围标识。
- **正确示例 / Good Examples**:
  - `"us-cross-region"`
  - `"global"`
- **错误示例 / Bad Examples**:
  - `""`

### `serviceTier`

- **规则编号 / Rule ID**: `BND-010`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 绑定对应的服务等级（如 `standard`, `flex`, `priority`, `batch`）。
- **English Definition**: Service tier associated with this binding (e.g. `standard`, `flex`, `priority`, `batch`).
- **证据与约束 / Evidence Rule**: 与服务商等级文档一致。
- **修复提示 / Fix Hint**: 填写非空等级标识。
- **正确示例 / Good Examples**:
  - `"priority"`
  - `"batch"`
- **错误示例 / Bad Examples**:
  - `""`

### `requestConditions`

- **规则编号 / Rule ID**: `BND-011`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `record<string, string (pattern)>`
- **中文定义**: 触发该绑定或子路由的额外请求头/参数条件。
- **English Definition**: Additional request header or parameter conditions required to select this binding.
- **证据与约束 / Evidence Rule**: 用于区分需传 beta header 才启用的行为。
- **修复提示 / Fix Hint**: 键值均须为非空字符串。
- **正确示例 / Good Examples**:
  - `{ "anthropic-beta": "context-1m-2025-08-07" }`
- **错误示例 / Bad Examples**:
  - `{ "anthropic-beta": "" }`

### `effective`

- **规则编号 / Rule ID**: `BND-012`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `object{from, until, transitionNote}`
- **中文定义**: 滚动别名的指向生效时间窗口（`from`, `until`, `transitionNote`），确保历史指向可回放。
- **English Definition**: Effective time window (`from`, `until`, `transitionNote`) for rolling alias target changes.
- **证据与约束 / Evidence Rule**: 滚动别名切换时新增记录或更新窗口，不可抹掉旧指向历史。
- **修复提示 / Fix Hint**: `from`/`until` 必须使用合法 ISO 日期或带偏移量时间戳。
- **正确示例 / Good Examples**:
  - `{ "from": "2025-12-01", "transitionNote": "Switched from V3.1 to V3.2" }`
- **错误示例 / Bad Examples**:
  - `{ "from": "last week" }`

### `observedAt`

- **规则编号 / Rule ID**: `BND-013`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern) | string (pattern) | string (date) | string (date-time)`
- **中文定义**: 首次观测到该调用 ID 指向的时间。
- **English Definition**: Timestamp when this binding was first observed.
- **证据与约束 / Evidence Rule**: 按观测精度如实记录。
- **修复提示 / Fix Hint**: 使用合法的灵活 ISO 时间戳。
- **正确示例 / Good Examples**:
  - `"2026-03-01"`
- **错误示例 / Bad Examples**:
  - `"2026/03/01"`

### `checkedAt`

- **规则编号 / Rule ID**: `BND-014`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern) | string (pattern) | string (date) | string (date-time)`
- **中文定义**: 最近一次核验该绑定仍然有效的时间。
- **English Definition**: Timestamp when this binding was last verified.
- **证据与约束 / Evidence Rule**: 定期巡检时刷新核验时间。
- **修复提示 / Fix Hint**: 使用合法的灵活 ISO 时间戳。
- **正确示例 / Good Examples**:
  - `"2026-04-01"`
- **错误示例 / Bad Examples**:
  - `"today"`

### `status`

- **规则编号 / Rule ID**: `BND-015`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `enum("active" | "deprecated" | "retired" | "unknown")`
- **中文定义**: 绑定当前可用状态：`active`、`deprecated`、`retired`、`unknown`。
- **English Definition**: Current lifecycle state of this call-ID binding.
- **证据与约束 / Evidence Rule**: 废弃或下线变更应配合对应 `event` 记录。
- **修复提示 / Fix Hint**: 使用 `active`, `deprecated`, `retired`, 或 `unknown`。
- **正确示例 / Good Examples**:
  - `"active"`
  - `"deprecated"`
- **错误示例 / Bad Examples**:
  - `"enabled"`

### `pricingStatus`

- **规则编号 / Rule ID**: `BND-020`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `enum("published" | "unpriced" | "inquiry_only" | "free_preview")`
- **中文定义**: 绑定当前的定价公开状态：`published`（已公布正式报价）、`unpriced`（公开发布但暂未公布定价，如研究预览/邀测模型）、`inquiry_only`（需商务询价）、`free_preview`（官方明确免费预览）。
- **English Definition**: Current pricing publication status for this call-ID binding: `published` (official pricing published), `unpriced` (publicly announced or invite-only preview without published pricing yet), `inquiry_only` (enterprise sales-quoted), or `free_preview` (officially free preview).
- **证据与约束 / Evidence Rule**: 当模型公开调用 ID 但官方暂未公布定价时显式标记 `unpriced` 且不填 `offers`（严禁虚构 `0` 价格）；官方公布定价后再切换为 `published` 并补充 `offers`。
- **修复提示 / Fix Hint**: 使用 `published`, `unpriced`, `inquiry_only`, 或 `free_preview`；标记为 `unpriced` 或 `inquiry_only` 时不得同时填写非空 `offers`。
- **正确示例 / Good Examples**:
  - `"unpriced"`
  - `"published"`
  - `"inquiry_only"`
  - `"free_preview"`
- **错误示例 / Bad Examples**:
  - `"tbd"`
  - `"zero"`

### `offers`

- **规则编号 / Rule ID**: `BND-016`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `array<string (pattern)>`
- **中文定义**: 关联的报价档位键名列表（对应 `tariff.offer`）。
- **English Definition**: List of associated commercial offer keys matching `tariff.offer`.
- **证据与约束 / Evidence Rule**: 帮助从调用 ID 唯一定位到适用价目。
- **修复提示 / Fix Hint**: 提供非空字符串数组。
- **正确示例 / Good Examples**:
  - `["standard-paygo", "batch-50off"]`
- **错误示例 / Bad Examples**:
  - `[""]`

### `sources`

- **规则编号 / Rule ID**: `BND-017.sources`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `array<string (pattern) | string (uri)>`
- **中文定义**: 支撑本实体记录的一手来源列表（推荐引用 `source:<ns>/<key>`，也可填完整 HTTPS URL）。
- **English Definition**: Primary source references supporting this record (`source:<ns>/<key>` preferred, or direct HTTPS URLs).
- **证据与约束 / Evidence Rule**: 优先引用一手官方发布页、API 文档或模型卡，禁止无来源编造。
- **修复提示 / Fix Hint**: 使用合法的 `source:<ns>/<key>` 引用或 `https://` URL，且数组内不得含空字符串。
- **正确示例 / Good Examples**:
  - `["source:openai/pricing-page", "https://openai.com/api/pricing/"]`
- **错误示例 / Bad Examples**:
  - `["http://insecure.example.com", ""]`

### `evidence`

- **规则编号 / Rule ID**: `BND-018.evidence`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `record<string, string (pattern) | string (uri) | object{source, locator, publisher, publishedAt, …} | array<string (pattern) | string (uri) | object{source, locator, publisher, publishedAt, …}> (min 1)>`
- **中文定义**: 按 JSON Pointer 映射的字段级证据列表，用于标明事实出处、权威等级、原文摘录或定位器。
- **English Definition**: Field-level evidence map keyed by JSON Pointer, linking individual facts to sources, authority levels, and locators.
- **证据与约束 / Evidence Rule**: 每个 JSON Pointer 必须以 `/` 开头并指向有效字段；高敏感事实应绑定最高权威一手来源。
- **修复提示 / Fix Hint**: 将键改为以 `/` 开头的合法 JSON Pointer（例如 `/limits/contextWindow`），值提供来源引用或证据条目。
- **正确示例 / Good Examples**:
  - `{ "/release/date": ["source:openai/gpt-5-launch"] }`
- **错误示例 / Bad Examples**:
  - `{ "release.date": ["https://example.com"] }`

### `notes`

- **规则编号 / Rule ID**: `BND-019.notes`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 维护者补充备注，用于记录边界说明或上下文，不得替代结构化事实字段。
- **English Definition**: Maintainer editorial note for contextual caveats; must not replace structured fact fields.
- **证据与约束 / Evidence Rule**: 若备注中包含可验证事实，应优先落入正式字段并附来源。
- **修复提示 / Fix Hint**: 提供非空字符串说明，或省略该字段。
- **正确示例 / Good Examples**:
  - `"Official pricing table updated after 2026-04 regional split."`
- **错误示例 / Bad Examples**:
  - `""`
