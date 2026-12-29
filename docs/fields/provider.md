# API 提供商 / 平台品牌（Provider） / API Provider (`provider`)

<!-- GENERATED FILE — DO NOT EDIT MANUALLY. Run `bun run fields:gen` to update. -->

- **Schema ID / 模式标识**: `provider`
- **Canonical Path / 标准路径**: `providers/<ns>/<id>/provider.jsonc`
- **JSON Schema Draft 2020-12**: [`editor/provider.schema.json`](../../editor/provider.schema.json)
- **中文说明**: 定义对外提供模型调用接口的平台品牌、运营组织、账单实体与图标回退授权。
- **English Summary**: API platform brand definition specifying operator, brand owner, billing entities, and authorized icon fallback.

## 顶层字段速查 / Top-Level Field Summary

| 字段 / Field | 规则号 / Rule | 必填 / Required | 类型 / Type | 词表或单位 / Vocab & Unit | 中文 / English |
| --- | --- | :---: | --- | --- | --- |
| [`name`](#name) | `PRV-001` | ✅ 必填 / Yes | `string (pattern)` | — | API 平台或云服务的官方品牌名称。<br>Official brand name of the API provider or cloud platform. |
| [`operator`](#operator) | `PRV-002` | ✅ 必填 / Yes | `string (pattern)` | — | 实际运营该平台的组织引用（`org:<ns>/<id>`）。<br>Operating organization reference (`org:<ns>/<id>`). |
| [`brandOwner`](#brandowner) | `PRV-003` | 可选 / No | `string (pattern)` | — | 平台商标/品牌归属组织引用（若不同于实际运营方）。<br>Brand/trademark owning organization reference if distinct from `operator`. |
| [`iconFallbackOrg`](#iconfallbackorg) | `PRV-004` | 可选 / No | `string (pattern)` | — | 当平台本身未单独提交图标时，经核实允许回退复用的品牌组织引用。<br>Authorized organization reference whose icon may be used as fallback when no provider-specific icon exists. |
| [`description`](#description) | `PRV-005` | ✅ 必填 / Yes | `object{zh-CN, en}` | — | 平台双语定位介绍（含 `zh-CN` 与 `en`）。<br>Mandatory bilingual (`zh-CN` and `en`) summary of the provider platform. |
| [`homepage`](#homepage) | `PRV-006` | ✅ 必填 / Yes | `string (uri)` | — | 平台官方产品首页 HTTPS URL。<br>Official provider product homepage HTTPS URL. |
| [`docs`](#docs) | `PRV-007` | 可选 / No | `string (uri)` | — | 平台开发者 API 文档入口 URL。<br>Official API documentation portal HTTPS URL. |
| [`pricingPage`](#pricingpage) | `PRV-008` | 可选 / No | `string (uri)` | — | 平台官方定价页 URL。<br>Official provider pricing page HTTPS URL. |
| [`catalogUrl`](#catalogurl) | `PRV-009` | 可选 / No | `string (uri)` | — | 平台官方模型目录页或公开模型列表接口 URL。<br>Official model catalog page or public models endpoint HTTPS URL. |
| [`billingEntities`](#billingentities) | `PRV-010` | 可选 / No | `array<string (pattern)>` | — | 该平台对外开票或扣款的法人/账单主体列表（`org:<ns>/<id>`）。<br>Billing/invoicing legal entities (`org:<ns>/<id>`) associated with this provider. |
| [`supportedCurrencies`](#supportedcurrencies) | `PRV-011` | 可选 / No | `array<string (pattern)>` | — | 平台官方原生计价币种列表（三位大写 ISO 4217 货币码）。<br>Native settlement currencies published by the provider (uppercase ISO 4217 codes). |
| [`verifiedDomains`](#verifieddomains) | `PRV-012` | 可选 / No | `array<string (pattern)>` | — | 平台经核验的官方域名列表。<br>Verified official hostnames controlled by this provider. |
| [`sources`](#sources) | `PRV-013.sources` | 可选 / No | `array<string (pattern) \| string (uri)>` | — | 支撑本实体记录的一手来源列表（推荐引用 `source:<ns>/<key>`，也可填完整 HTTPS URL）。<br>Primary source references supporting this record (`source:<ns>/<key>` preferred, or direct HTTPS URLs). |
| [`evidence`](#evidence) | `PRV-014.evidence` | 可选 / No | `record<string, string (pattern) \| string (uri) \| object{source, locator, publisher, publishedAt, …} \| array<string (pattern) \| string (uri) \| object{source, locator, publisher, publishedAt, …}> (min 1)>` | — | 按 JSON Pointer 映射的字段级证据列表，用于标明事实出处、权威等级、原文摘录或定位器。<br>Field-level evidence map keyed by JSON Pointer, linking individual facts to sources, authority levels, and locators. |
| [`notes`](#notes) | `PRV-015.notes` | 可选 / No | `string (pattern)` | — | 维护者补充备注，用于记录边界说明或上下文，不得替代结构化事实字段。<br>Maintainer editorial note for contextual caveats; must not replace structured fact fields. |

## 字段详细规范 / Detailed Field Reference

### `name`

- **规则编号 / Rule ID**: `PRV-001`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: API 平台或云服务的官方品牌名称。
- **English Definition**: Official brand name of the API provider or cloud platform.
- **证据与约束 / Evidence Rule**: 与平台官网与开发者控制台品牌一致。
- **修复提示 / Fix Hint**: 填写非空官方平台名。
- **正确示例 / Good Examples**:
  - `"Amazon Bedrock"`
  - `"OpenAI Platform"`
  - `"阿里云百炼"`
- **错误示例 / Bad Examples**:
  - `""`

### `operator`

- **规则编号 / Rule ID**: `PRV-002`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 实际运营该平台的组织引用（`org:<ns>/<id>`）。
- **English Definition**: Operating organization reference (`org:<ns>/<id>`).
- **证据与约束 / Evidence Rule**: 必须指向合法的 `org` 记录。
- **修复提示 / Fix Hint**: 使用标准 `org:<ns>/<id>` 引用。
- **正确示例 / Good Examples**:
  - `"org:aws/aws"`
  - `"org:openai/openai"`
- **错误示例 / Bad Examples**:
  - `"aws"`

### `brandOwner`

- **规则编号 / Rule ID**: `PRV-003`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 平台商标/品牌归属组织引用（若不同于实际运营方）。
- **English Definition**: Brand/trademark owning organization reference if distinct from `operator`.
- **证据与约束 / Evidence Rule**: 按平台版权与商标声明填写。
- **修复提示 / Fix Hint**: 使用标准 `org:<ns>/<id>` 引用。
- **正确示例 / Good Examples**:
  - `"org:amazon/amazon"`
- **错误示例 / Bad Examples**:
  - `"amazon"`

### `iconFallbackOrg`

- **规则编号 / Rule ID**: `PRV-004`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 当平台本身未单独提交图标时，经核实允许回退复用的品牌组织引用。
- **English Definition**: Authorized organization reference whose icon may be used as fallback when no provider-specific icon exists.
- **证据与约束 / Evidence Rule**: 仅在明确品牌归属一致时填写，严禁未经核验跨品牌借用图标。
- **修复提示 / Fix Hint**: 填写合法 `org:<ns>/<id>` 引用或省略。
- **正确示例 / Good Examples**:
  - `"org:openai/openai"`
- **错误示例 / Bad Examples**:
  - `"openai"`

### `description`

- **规则编号 / Rule ID**: `PRV-005`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `object{zh-CN, en}`
- **中文定义**: 平台双语定位介绍（含 `zh-CN` 与 `en`）。
- **English Definition**: Mandatory bilingual (`zh-CN` and `en`) summary of the provider platform.
- **证据与约束 / Evidence Rule**: 客观说明平台托管与计费形态。
- **修复提示 / Fix Hint**: 同时填写非空 `zh-CN` 与 `en`。
- **正确示例 / Good Examples**:
  - `{ "zh-CN": "AWS 提供的全托管多厂商基础模型 API 平台。", "en": "AWS’s fully managed API platform hosting first-party and partner foundation models." }`
- **错误示例 / Bad Examples**:
  - `{ "zh-CN": "缺少英文" }`

### `homepage`

- **规则编号 / Rule ID**: `PRV-006`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (uri)`
- **中文定义**: 平台官方产品首页 HTTPS URL。
- **English Definition**: Official provider product homepage HTTPS URL.
- **证据与约束 / Evidence Rule**: 必须使用平台官方 HTTPS 地址。
- **修复提示 / Fix Hint**: 提供合法 `https://` URL。
- **正确示例 / Good Examples**:
  - `"https://aws.amazon.com/bedrock/"`
- **错误示例 / Bad Examples**:
  - `"http://aws.amazon.com/bedrock/"`

### `docs`

- **规则编号 / Rule ID**: `PRV-007`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (uri)`
- **中文定义**: 平台开发者 API 文档入口 URL。
- **English Definition**: Official API documentation portal HTTPS URL.
- **证据与约束 / Evidence Rule**: 用于核对协议、调用 ID 与限流信息。
- **修复提示 / Fix Hint**: 填写合法 `https://` URL。
- **正确示例 / Good Examples**:
  - `"https://docs.aws.amazon.com/bedrock/"`
- **错误示例 / Bad Examples**:
  - `"docs.aws.amazon.com"`

### `pricingPage`

- **规则编号 / Rule ID**: `PRV-008`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (uri)`
- **中文定义**: 平台官方定价页 URL。
- **English Definition**: Official provider pricing page HTTPS URL.
- **证据与约束 / Evidence Rule**: 作为该平台所有 `tariff` 报价的主参照页面。
- **修复提示 / Fix Hint**: 填写合法 `https://` URL。
- **正确示例 / Good Examples**:
  - `"https://aws.amazon.com/bedrock/pricing/"`
- **错误示例 / Bad Examples**:
  - `""`

### `catalogUrl`

- **规则编号 / Rule ID**: `PRV-009`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (uri)`
- **中文定义**: 平台官方模型目录页或公开模型列表接口 URL。
- **English Definition**: Official model catalog page or public models endpoint HTTPS URL.
- **证据与约束 / Evidence Rule**: 用于覆盖度巡检与调用 ID 核对。
- **修复提示 / Fix Hint**: 填写合法 `https://` URL。
- **正确示例 / Good Examples**:
  - `"https://openrouter.ai/api/v1/models"`
- **错误示例 / Bad Examples**:
  - `""`

### `billingEntities`

- **规则编号 / Rule ID**: `PRV-010`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `array<string (pattern)>`
- **中文定义**: 该平台对外开票或扣款的法人/账单主体列表（`org:<ns>/<id>`）。
- **English Definition**: Billing/invoicing legal entities (`org:<ns>/<id>`) associated with this provider.
- **证据与约束 / Evidence Rule**: 跨区域多主体计费时显式列出，供服务与价目引用。
- **修复提示 / Fix Hint**: 使用标准 `org:<ns>/<id>` 数组。
- **正确示例 / Good Examples**:
  - `["org:openai/openai-llc", "org:openai/openai-ireland"]`
- **错误示例 / Bad Examples**:
  - `["OpenAI LLC"]`

### `supportedCurrencies`

- **规则编号 / Rule ID**: `PRV-011`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `array<string (pattern)>`
- **中文定义**: 平台官方原生计价币种列表（三位大写 ISO 4217 货币码）。
- **English Definition**: Native settlement currencies published by the provider (uppercase ISO 4217 codes).
- **证据与约束 / Evidence Rule**: 仅填平台实际公开报价的原生币种，不得人为换算。
- **修复提示 / Fix Hint**: 改为三位大写 ISO 4217 货币码（如 `USD`, `CNY`, `EUR`）。
- **正确示例 / Good Examples**:
  - `["USD", "CNY"]`
- **错误示例 / Bad Examples**:
  - `["$", "RMB"]`

### `verifiedDomains`

- **规则编号 / Rule ID**: `PRV-012`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `array<string (pattern)>`
- **中文定义**: 平台经核验的官方域名列表。
- **English Definition**: Verified official hostnames controlled by this provider.
- **证据与约束 / Evidence Rule**: 仅填纯主机名。
- **修复提示 / Fix Hint**: 移除 `https://` 与路径部分。
- **正确示例 / Good Examples**:
  - `["api.openai.com", "platform.openai.com"]`
- **错误示例 / Bad Examples**:
  - `["https://api.openai.com"]`

### `sources`

- **规则编号 / Rule ID**: `PRV-013.sources`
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

- **规则编号 / Rule ID**: `PRV-014.evidence`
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

- **规则编号 / Rule ID**: `PRV-015.notes`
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
