# 独立计量资源（Resource） / Metered Platform Resource (`resource`)

<!-- GENERATED FILE — DO NOT EDIT MANUALLY. Run `bun run fields:gen` to update. -->

- **Schema ID / 模式标识**: `resource`
- **Canonical Path / 标准路径**: `resources/<ns>/<id>.jsonc`
- **JSON Schema Draft 2020-12**: [`editor/resource.schema.json`](../../editor/resource.schema.json)
- **中文说明**: 定义独立于模型 token 之外单独计费的内置工具、沙箱容器、上下文缓存存储、媒体流水线或微调算力资源。
- **English Summary**: Independently metered built-in tool, container runtime, cache storage, media pipeline, or fine-tuning resource.

## 顶层字段速查 / Top-Level Field Summary

| 字段 / Field | 规则号 / Rule | 必填 / Required | 类型 / Type | 词表或单位 / Vocab & Unit | 中文 / English |
| --- | --- | :---: | --- | --- | --- |
| [`name`](#name) | `RES-001` | ✅ 必填 / Yes | `string (pattern)` | — | 平台资源或内置工具的官方名称。<br>Official name of the metered platform resource or built-in tool. |
| [`owner`](#owner) | `RES-002` | ✅ 必填 / Yes | `string (pattern) \| string (pattern)` | — | 提供并计费该资源的组织或平台引用（`org:` 或 `provider:`）。<br>Owning organization or provider reference (`org:` or `provider:`). |
| [`category`](#category) | `RES-003` | ✅ 必填 / Yes | `enum("builtin_tool" \| "container_runtime" \| "storage_cache" \| "media_pipeline" \| "search_grounding" \| … +3)` | — | 资源类别枚举（内置工具、容器运行时、缓存存储、媒体流水线、搜索增强、微调、部署算力等）。<br>Resource category classification. |
| [`description`](#description) | `RES-004` | ✅ 必填 / Yes | `object{zh-CN, en}` | — | 资源的双语说明（含 `zh-CN` 与 `en`），解释其计费触发方式与范围。<br>Mandatory bilingual (`zh-CN` and `en`) explanation of the resource and how metering applies. |
| [`meter`](#meter) | `RES-005` | ✅ 必填 / Yes | `string (pattern)` | `vocab:unit` | 资源的核心计量单位或计量维度（如 `per_1k_calls`、`per_container_session`、`per_1M_tokens_per_hour`）。<br>Primary metering dimension/unit for this resource. |
| [`invocationModes`](#invocationmodes) | `RES-006` | 可选 / No | `array<string (pattern)> (min 1)` | — | 支持的调用模式或档位（如 `search_context_low`, `search_context_high`, `preview`）。<br>Supported invocation modes or tiers affecting resource pricing. |
| [`applicableModels`](#applicablemodels) | `RES-007` | 可选 / No | `array<string (pattern)>` | — | 可使用该资源的公开模型引用列表。<br>Public models compatible with this resource (`model:<ns>/<id>`). |
| [`applicableServices`](#applicableservices) | `RES-008` | 可选 / No | `array<string (pattern)>` | — | 提供该资源的服务部署引用列表。<br>Provider services exposing this resource (`service:<ns>/<provider>/<service>`). |
| [`quotes`](#quotes) | `RES-009` | 可选 / No | `record<string, object{source, sources, term, coverage, …}>` | — | 该资源的原生多币种独立报价表（结构与 `tariff.quotes` 一致）。<br>Independent native-currency quotes for this resource (same structure as `tariff.quotes`). |
| [`sources`](#sources) | `RES-010.sources` | ✅ 必填 / Yes | `array<string (pattern) \| string (uri)> (min 1)` | — | 支撑本实体记录的一手来源列表（推荐引用 `source:<ns>/<key>`，也可填完整 HTTPS URL）。<br>Primary source references supporting this record (`source:<ns>/<key>` preferred, or direct HTTPS URLs). |
| [`evidence`](#evidence) | `RES-011.evidence` | 可选 / No | `record<string, string (pattern) \| string (uri) \| object{source, locator, publisher, publishedAt, …} \| array<string (pattern) \| string (uri) \| object{source, locator, publisher, publishedAt, …}> (min 1)>` | — | 按 JSON Pointer 映射的字段级证据列表，用于标明事实出处、权威等级、原文摘录或定位器。<br>Field-level evidence map keyed by JSON Pointer, linking individual facts to sources, authority levels, and locators. |
| [`notes`](#notes) | `RES-012.notes` | 可选 / No | `string (pattern)` | — | 维护者补充备注，用于记录边界说明或上下文，不得替代结构化事实字段。<br>Maintainer editorial note for contextual caveats; must not replace structured fact fields. |

## 字段详细规范 / Detailed Field Reference

### `name`

- **规则编号 / Rule ID**: `RES-001`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 平台资源或内置工具的官方名称。
- **English Definition**: Official name of the metered platform resource or built-in tool.
- **证据与约束 / Evidence Rule**: 与平台定价文档中的工具/资源名一致。
- **修复提示 / Fix Hint**: 填写非空名称。
- **正确示例 / Good Examples**:
  - `"Web Search Tool"`
  - `"Code Interpreter Container"`
  - `"Context Cache Storage"`
- **错误示例 / Bad Examples**:
  - `""`

### `owner`

- **规则编号 / Rule ID**: `RES-002`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern) | string (pattern)`
- **中文定义**: 提供并计费该资源的组织或平台引用（`org:` 或 `provider:`）。
- **English Definition**: Owning organization or provider reference (`org:` or `provider:`).
- **证据与约束 / Evidence Rule**: 必须指向已存在的 `org` 或 `provider`。
- **修复提示 / Fix Hint**: 使用标准 `org:<ns>/<id>` 或 `provider:<ns>/<id>` 引用。
- **正确示例 / Good Examples**:
  - `"provider:openai/openai"`
  - `"org:google/google"`
- **错误示例 / Bad Examples**:
  - `"openai"`

### `category`

- **规则编号 / Rule ID**: `RES-003`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `enum("builtin_tool" | "container_runtime" | "storage_cache" | "media_pipeline" | "search_grounding" | … +3)`
- **中文定义**: 资源类别枚举（内置工具、容器运行时、缓存存储、媒体流水线、搜索增强、微调、部署算力等）。
- **English Definition**: Resource category classification.
- **证据与约束 / Evidence Rule**: 按平台实际计费维度归类。
- **修复提示 / Fix Hint**: 选择枚举值之一：`builtin_tool`, `container_runtime`, `storage_cache`, `media_pipeline`, `search_grounding`, `fine_tuning`, `deployment_compute`, `other`。
- **正确示例 / Good Examples**:
  - `"builtin_tool"`
  - `"container_runtime"`
  - `"storage_cache"`
- **错误示例 / Bad Examples**:
  - `"plugin"`

### `description`

- **规则编号 / Rule ID**: `RES-004`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `object{zh-CN, en}`
- **中文定义**: 资源的双语说明（含 `zh-CN` 与 `en`），解释其计费触发方式与范围。
- **English Definition**: Mandatory bilingual (`zh-CN` and `en`) explanation of the resource and how metering applies.
- **证据与约束 / Evidence Rule**: 明确说明是否与模型 token 费用叠加。
- **修复提示 / Fix Hint**: 同时提供非空 `zh-CN` 与 `en`。
- **正确示例 / Good Examples**:
  - `{ "zh-CN": "OpenAI Responses API 内置联网搜索工具，按工具调用次数另行计费。", "en": "OpenAI Responses API built-in web search tool billed per tool call in addition to model tokens." }`
- **错误示例 / Bad Examples**:
  - `{ "en": "Web search" }`

### `meter`

- **规则编号 / Rule ID**: `RES-005`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **开放词表域 / Vocab Domain**: `unit`
- **中文定义**: 资源的核心计量单位或计量维度（如 `per_1k_calls`、`per_container_session`、`per_1M_tokens_per_hour`）。
- **English Definition**: Primary metering dimension/unit for this resource.
- **证据与约束 / Evidence Rule**: 遵循开放词表 `unit` 语义，保留原始计费口径。
- **修复提示 / Fix Hint**: 填写非空计量单位词键。
- **正确示例 / Good Examples**:
  - `"per_1k_calls"`
  - `"per_gb_day"`
  - `"per_container_session"`
- **错误示例 / Bad Examples**:
  - `""`

### `invocationModes`

- **规则编号 / Rule ID**: `RES-006`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `array<string (pattern)> (min 1)`
- **中文定义**: 支持的调用模式或档位（如 `search_context_low`, `search_context_high`, `preview`）。
- **English Definition**: Supported invocation modes or tiers affecting resource pricing.
- **证据与约束 / Evidence Rule**: 与官方 API 参数档位一致。
- **修复提示 / Fix Hint**: 提供至少 1 个非空模式名，或省略。
- **正确示例 / Good Examples**:
  - `["low", "medium", "high"]`
- **错误示例 / Bad Examples**:
  - `[]`

### `applicableModels`

- **规则编号 / Rule ID**: `RES-007`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `array<string (pattern)>`
- **中文定义**: 可使用该资源的公开模型引用列表。
- **English Definition**: Public models compatible with this resource (`model:<ns>/<id>`).
- **证据与约束 / Evidence Rule**: 按平台文档列出的兼容范围填写。
- **修复提示 / Fix Hint**: 使用标准 `model:` 引用数组。
- **正确示例 / Good Examples**:
  - `["model:openai/gpt-5"]`
- **错误示例 / Bad Examples**:
  - `["gpt-5"]`

### `applicableServices`

- **规则编号 / Rule ID**: `RES-008`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `array<string (pattern)>`
- **中文定义**: 提供该资源的服务部署引用列表。
- **English Definition**: Provider services exposing this resource (`service:<ns>/<provider>/<service>`).
- **证据与约束 / Evidence Rule**: 确保仅关联实际开放该工具的服务。
- **修复提示 / Fix Hint**: 使用标准 `service:` 引用数组。
- **正确示例 / Good Examples**:
  - `["service:openai/openai/api-global"]`
- **错误示例 / Bad Examples**:
  - `["openai-api"]`

### `quotes`

- **规则编号 / Rule ID**: `RES-009`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `record<string, object{source, sources, term, coverage, …}>`
- **中文定义**: 该资源的原生多币种独立报价表（结构与 `tariff.quotes` 一致）。
- **English Definition**: Independent native-currency quotes for this resource (same structure as `tariff.quotes`).
- **证据与约束 / Evidence Rule**: 金额须为十进制字符串且附一手来源。
- **修复提示 / Fix Hint**: 按 `quotes` 规范提供 ISO 4217 货币映射及字符串单价。
- **正确示例 / Good Examples**:
  - `{ "USD": { "source": "source:openai/pricing", "unit": "per_1k_calls", "charges": { "tool_call": "10.00" } } }`
- **错误示例 / Bad Examples**:
  - `{ "USD": { "charges": { "tool_call": 10 } } }`

### `sources`

- **规则编号 / Rule ID**: `RES-010.sources`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `array<string (pattern) | string (uri)> (min 1)`
- **中文定义**: 支撑本实体记录的一手来源列表（推荐引用 `source:<ns>/<key>`，也可填完整 HTTPS URL）。
- **English Definition**: Primary source references supporting this record (`source:<ns>/<key>` preferred, or direct HTTPS URLs).
- **证据与约束 / Evidence Rule**: 优先引用一手官方发布页、API 文档或模型卡，禁止无来源编造。
- **修复提示 / Fix Hint**: 使用合法的 `source:<ns>/<key>` 引用或 `https://` URL，且数组内不得含空字符串。
- **正确示例 / Good Examples**:
  - `["source:openai/pricing-page", "https://openai.com/api/pricing/"]`
- **错误示例 / Bad Examples**:
  - `["http://insecure.example.com", ""]`

### `evidence`

- **规则编号 / Rule ID**: `RES-011.evidence`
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

- **规则编号 / Rule ID**: `RES-012.notes`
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
