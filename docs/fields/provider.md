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
| [`watchSources`](#watchsources) | `PRV-016` | 可选 / No | `array<object{url, kind, format, scope, …}> (min 1)` | — | 面向外部更新监控工具的结构化追踪地址清单，记录该 API 提供商新增模型、变更规格、调整定价或发布弃用通知时会更新的模型接口、定价页或变更日志（每个 API 提供商均应配置至少 1 条可访问地址）。<br>Structured update-monitoring URL directory polled by external tooling when this API provider adds, updates, reprices, or deprecates models (every API provider should record at least 1 reachable URL). |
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

### `watchSources`

- **规则编号 / Rule ID**: `PRV-016`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `array<object{url, kind, format, scope, …}> (min 1)`
- **中文定义**: 面向外部更新监控工具的结构化追踪地址清单，记录该 API 提供商新增模型、变更规格、调整定价或发布弃用通知时会更新的模型接口、定价页或变更日志（每个 API 提供商均应配置至少 1 条可访问地址）。
- **English Definition**: Structured update-monitoring URL directory polled by external tooling when this API provider adds, updates, reprices, or deprecates models (every API provider should record at least 1 reachable URL).
- **证据与约束 / Evidence Rule**: 每条 URL 必须为真实可访问的 HTTPS 地址，同实体内不得出现归一化后重复的 URL（`WATCH_SOURCE_DUPLICATE_URL`）；本仓库仅维护结构化目录，不内置爬虫逻辑。
- **修复提示 / Fix Hint**: 至少填写 1 条包含合法 `https://` `url` 与允许 `kind` 枚举的对象；若省略则不写空数组 `[]`。
- **正确示例 / Good Examples**:
  - `[{ "url": "https://openrouter.ai/api/v1/models", "kind": "models_api", "format": "json", "scope": ["new_models", "model_specs", "pricing"], "authRequired": false, "official": true, "provider": "provider:openrouter/openrouter", "label": "OpenRouter Public Models API" }]`
- **错误示例 / Bad Examples**:
  - `[]`
  - `[{ "url": "http://example.com/models", "kind": "invalid_kind" }]`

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

## 关键嵌套字段 / Key Nested Fields

### `watchSources[].url`

- **规则编号 / Rule ID**: `PRV-016a`
- **是否必填 / Required**: 必填 / Required
- **中文定义**: 供外部监控工具轮询或比对变更的 HTTPS URL，同一实体下不可重复。
- **English Definition**: HTTPS URL monitored by external tooling for updates; must be unique (after URL normalization) within the same entity.
- **证据与约束 / Evidence Rule**: 必须指向真实存在的官方接口、文档、博客、订阅源、SDK 配置文件或云目录页面。
- **修复提示 / Fix Hint**: 填写完整的 `https://` URL，并移除同实体内归一化重复项。
- **正确示例 / Good Examples**:
  - `"https://openrouter.ai/api/v1/models"`
  - `"https://github.com/openai/codex/blob/main/codex-rs/models-manager/models.json"`
- **错误示例 / Bad Examples**:
  - `"http://api.example.com/models"`
  - `"not-a-url"`

### `watchSources[].kind`

- **规则编号 / Rule ID**: `PRV-016b`
- **是否必填 / Required**: 必填 / Required
- **中文定义**: 监控源类别枚举：`models_api`、`pricing_page`、`models_docs`、`changelog`、`news_blog`、`rss_atom`、`llms_txt`、`sdk_config`、`model_hub`、`cloud_catalog`、`deprecations`、`other`。
- **English Definition**: Watch source category enum: `models_api`, `pricing_page`, `models_docs`, `changelog`, `news_blog`, `rss_atom`, `llms_txt`, `sdk_config`, `model_hub`, `cloud_catalog`, `deprecations`, or `other`.
- **证据与约束 / Evidence Rule**: 按该 URL 承载的主变更内容选择最精准的类别。
- **修复提示 / Fix Hint**: 使用 12 个允许的 `kind` 枚举值之一。
- **正确示例 / Good Examples**:
  - `"models_api"`
  - `"sdk_config"`
  - `"pricing_page"`
  - `"news_blog"`
- **错误示例 / Bad Examples**:
  - `"blog"`
  - `"api"`

### `watchSources[].format`

- **规则编号 / Rule ID**: `PRV-016c`
- **是否必填 / Required**: 可选 / Optional
- **中文定义**: 该 URL 返回内容的预期格式：`json`、`markdown`、`html`、`rss`、`atom`、`xml`、`yaml`、`text`、`unknown`。
- **English Definition**: Expected payload/document format at the URL: `json`, `markdown`, `html`, `rss`, `atom`, `xml`, `yaml`, `text`, or `unknown`.
- **证据与约束 / Evidence Rule**: 按实际 HTTP 响应或托管文件类型标注，不确定时用 `unknown`。
- **修复提示 / Fix Hint**: 使用允许的 `format` 枚举值之一或省略。
- **正确示例 / Good Examples**:
  - `"json"`
  - `"markdown"`
  - `"html"`
  - `"rss"`
- **错误示例 / Bad Examples**:
  - `"pdf"`
  - `"csv"`

### `watchSources[].scope`

- **规则编号 / Rule ID**: `PRV-016d`
- **是否必填 / Required**: 可选 / Optional
- **中文定义**: 该监控源覆盖的变更信号范围（至少 1 项）：`new_models`、`model_specs`、`pricing`、`deprecations`、`benchmarks`、`changelog`、`weights`。
- **English Definition**: Update signals covered by this URL (min 1 item): `new_models`, `model_specs`, `pricing`, `deprecations`, `benchmarks`, `changelog`, or `weights`.
- **证据与约束 / Evidence Rule**: 仅勾选该页面或接口实际会更新的信号类别。
- **修复提示 / Fix Hint**: 提供至少 1 个合法 `scope` 枚举值的数组，或省略该字段。
- **正确示例 / Good Examples**:
  - `["new_models", "model_specs", "pricing"]`
  - `["deprecations", "changelog"]`
- **错误示例 / Bad Examples**:
  - `[]`
  - `["prices"]`

### `watchSources[].authRequired`

- **规则编号 / Rule ID**: `PRV-016e`
- **是否必填 / Required**: 可选 / Optional
- **中文定义**: 读取该 URL 是否需要鉴权：`false` 表示公开免鉴权即可访问，`true` 表示需要 API Key 或登录态。
- **English Definition**: Whether polling this URL requires authentication (`false` = public zero-auth access; `true` = API key or login required).
- **证据与约束 / Evidence Rule**: 优先收录 `authRequired: false` 的公开端点或页面，需 Bearer Key 的 `/v1/models` 须如实标 `true`。
- **修复提示 / Fix Hint**: 使用布尔值 `true` 或 `false`，或省略。
- **正确示例 / Good Examples**:
  - `false`
  - `true`
- **错误示例 / Bad Examples**:
  - `"no"`
  - `0`

### `watchSources[].official`

- **规则编号 / Rule ID**: `PRV-016f`
- **是否必填 / Required**: 可选 / Optional
- **中文定义**: 是否由该厂商或平台一手官方发布：`true` 表示一手实验室/SDK/官方文档，`false` 表示监控该厂商的第三方云平台、路由或转售商目录。
- **English Definition**: Whether this source is first-party (`true` = official lab/SDK/docs/platform) or third-party (`false` = 3P cloud/router/reseller catalog watching this vendor).
- **证据与约束 / Evidence Rule**: 云平台、OpenRouter 等第三方目录挂在模型厂商下时必须标注 `official: false`。
- **修复提示 / Fix Hint**: 使用布尔值 `true` 或 `false`，或省略。
- **正确示例 / Good Examples**:
  - `true`
  - `false`
- **错误示例 / Bad Examples**:
  - `"official"`

### `watchSources[].provider`

- **规则编号 / Rule ID**: `PRV-016g`
- **是否必填 / Required**: 可选 / Optional
- **中文定义**: 可选提供商引用（`provider:<ns>/<id>`），当该监控源归属于特定 API 提供商、云平台或转售商时填写。
- **English Definition**: Optional provider reference (`provider:<ns>/<id>`) when this watch source belongs to a specific API provider, cloud, or reseller.
- **证据与约束 / Evidence Rule**: 所引用的 `provider:<ns>/<id>` 必须已在 `providers/` 目录中存在（否则触发 `REF_MISSING_PROVIDER`）。
- **修复提示 / Fix Hint**: 填写已存在的 `provider:<ns>/<id>` 引用或省略。
- **正确示例 / Good Examples**:
  - `"provider:openrouter/openrouter"`
  - `"provider:openai/openai"`
- **错误示例 / Bad Examples**:
  - `"openrouter"`
  - `"provider:nonexistent/missing"`

### `watchSources[].label`

- **规则编号 / Rule ID**: `PRV-016h`
- **是否必填 / Required**: 可选 / Optional
- **中文定义**: 面向人类与监控面板的简短可读名称。
- **English Definition**: Short human-readable label identifying the watch source.
- **证据与约束 / Evidence Rule**: 清晰概括来源归属与用途，避免冗长正文。
- **修复提示 / Fix Hint**: 填写非空字符串或省略。
- **正确示例 / Good Examples**:
  - `"OpenAI Codex CLI models.json"`
  - `"DeepSeek API News & Updates"`
- **错误示例 / Bad Examples**:
  - `""`

### `watchSources[].notes`

- **规则编号 / Rule ID**: `PRV-016i`
- **是否必填 / Required**: 可选 / Optional
- **中文定义**: 给外部监控工具的解析提示或注意事项（如索引页路径模式、需传请求头或已知限制）。
- **English Definition**: Hints for external watchers (e.g. index structure, path pattern, header notes, or caveats).
- **证据与约束 / Evidence Rule**: 仅记录客观解析提示，避免写入易过期的价格数字。
- **修复提示 / Fix Hint**: 填写非空字符串或省略。
- **正确示例 / Good Examples**:
  - `"Directory index of newsYYYYMMDD posts"`
  - `"Returns JSON model catalog with context_length and per-token pricing"`
- **错误示例 / Bad Examples**:
  - `""`
