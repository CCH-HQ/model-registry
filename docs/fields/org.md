# 组织（Organization） / Organization (`org`)

<!-- GENERATED FILE — DO NOT EDIT MANUALLY. Run `bun run fields:gen` to update. -->

- **Schema ID / 模式标识**: `org`
- **Canonical Path / 标准路径**: `org/<ns>/<id>/org.jsonc`
- **JSON Schema Draft 2020-12**: [`editor/org.schema.json`](../../editor/org.schema.json)
- **中文说明**: 定义模型实验室、API 运营公司、评测机构或开源社区作者的权威主体档案与已验证域名/账号。
- **English Summary**: Canonical profile for an AI lab, API operator, benchmark maintainer, or community author including verified domains and accounts.

## 顶层字段速查 / Top-Level Field Summary

| 字段 / Field | 规则号 / Rule | 必填 / Required | 类型 / Type | 词表或单位 / Vocab & Unit | 中文 / English |
| --- | --- | :---: | --- | --- | --- |
| [`name`](#name) | `ORG-001` | ✅ 必填 / Yes | `string (pattern)` | — | 组织的对外标准名称（保持官方拼写与大小写）。<br>Official canonical display name of the organization. |
| [`localizedNames`](#localizednames) | `ORG-002` | 可选 / No | `record<string, string (pattern)>` | — | 按 BCP 47 语言标签索引的本地化官方名称（如 `zh-CN`、`ja`）。<br>Localized official organization names keyed by BCP 47 language tag. |
| [`roles`](#roles) | `ORG-003` | ✅ 必填 / Yes | `array<enum("lab" \| "provider" \| "company" \| "research_team" \| "benchmark_org" \| … +4)> (min 1)` | — | 该组织在生态中的角色列表（实验室、提供商、评测机构、开源作者等）。<br>Non-empty list of roles played by this organization in the ecosystem. |
| [`description`](#description) | `ORG-004` | ✅ 必填 / Yes | `object{zh-CN, en}` | — | 面向读者的双语组织简介（必须同时包含 `zh-CN` 与 `en`）。<br>Mandatory bilingual (`zh-CN` and `en`) summary of the organization. |
| [`homepage`](#homepage) | `ORG-005` | ✅ 必填 / Yes | `string (uri)` | — | 组织官方主站 HTTPS URL。<br>Official organization homepage HTTPS URL. |
| [`blog`](#blog) | `ORG-006` | 可选 / No | `string (uri)` | — | 组织官方发布博客或新闻页 URL。<br>Official announcement blog or newsroom HTTPS URL. |
| [`docs`](#docs) | `ORG-007` | 可选 / No | `string (uri)` | — | 组织官方开发者文档首页 URL。<br>Official developer documentation portal HTTPS URL. |
| [`pricingPage`](#pricingpage) | `ORG-008` | 可选 / No | `string (uri)` | — | 组织官方 API 定价总览页 URL。<br>Official API pricing page HTTPS URL. |
| [`brandGuide`](#brandguide) | `ORG-009` | 可选 / No | `string (uri)` | — | 组织官方品牌与 Logo 使用规范页 URL。<br>Official brand guidelines and trademark usage HTTPS URL. |
| [`country`](#country) | `ORG-010` | 可选 / No | `string (pattern)` | — | 组织总部所在国家/地区两位大写 ISO 3166-1 alpha-2 代码。<br>Headquarters ISO 3166-1 alpha-2 uppercase country code. |
| [`parentOrg`](#parentorg) | `ORG-011` | 可选 / No | `string (pattern)` | — | 上级母公司或所属主体引用（`org:<ns>/<id>`）。<br>Parent organization reference (`org:<ns>/<id>`). |
| [`verifiedDomains`](#verifieddomains) | `ORG-012` | 可选 / No | `array<string (pattern)>` | — | 该组织经核验的官方域名列表，供来源权威校验规则使用。<br>List of verified official hostnames used by evidence authority checks. |
| [`accounts`](#accounts) | `ORG-013` | 可选 / No | `object{github, huggingface, x, weibo, …}` | — | 组织经核验的官方代码托管与社媒账号（GitHub、Hugging Face、X 等）。<br>Verified official code-hosting and social accounts (GitHub, Hugging Face, X, etc.). |
| [`aliases`](#aliases) | `ORG-014` | 可选 / No | `array<string (pattern)>` | — | 组织常见别名、缩写或历史曾用名，便于检索与归并。<br>Known aliases, acronyms, or former names for lookup and deduplication. |
| [`watchSources`](#watchsources) | `ORG-018` | 可选 / No | `array<object{url, kind, format, scope, …}> (min 1)` | — | 面向外部更新监控工具的结构化追踪地址清单，记录模型发布、规格变更、调价或弃用时会更新的官方或平台页面/接口（每个模型厂商组织均应配置至少 1 条可访问地址）。<br>Structured update-monitoring URL directory polled by external tooling when this vendor releases, updates, reprices, or deprecates models (every model vendor org should record at least 1 reachable URL). |
| [`sources`](#sources) | `ORG-015.sources` | 可选 / No | `array<string (pattern) \| string (uri)>` | — | 支撑本实体记录的一手来源列表（推荐引用 `source:<ns>/<key>`，也可填完整 HTTPS URL）。<br>Primary source references supporting this record (`source:<ns>/<key>` preferred, or direct HTTPS URLs). |
| [`evidence`](#evidence) | `ORG-016.evidence` | 可选 / No | `record<string, string (pattern) \| string (uri) \| object{source, locator, publisher, publishedAt, …} \| array<string (pattern) \| string (uri) \| object{source, locator, publisher, publishedAt, …}> (min 1)>` | — | 按 JSON Pointer 映射的字段级证据列表，用于标明事实出处、权威等级、原文摘录或定位器。<br>Field-level evidence map keyed by JSON Pointer, linking individual facts to sources, authority levels, and locators. |
| [`notes`](#notes) | `ORG-017.notes` | 可选 / No | `string (pattern)` | — | 维护者补充备注，用于记录边界说明或上下文，不得替代结构化事实字段。<br>Maintainer editorial note for contextual caveats; must not replace structured fact fields. |

## 字段详细规范 / Detailed Field Reference

### `name`

- **规则编号 / Rule ID**: `ORG-001`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 组织的对外标准名称（保持官方拼写与大小写）。
- **English Definition**: Official canonical display name of the organization.
- **证据与约束 / Evidence Rule**: 应与组织官网页眉或品牌指南一致。
- **修复提示 / Fix Hint**: 填写非空官方组织名，不含首尾空白。
- **正确示例 / Good Examples**:
  - `"OpenAI"`
  - `"DeepSeek"`
  - `"Anthropic"`
- **错误示例 / Bad Examples**:
  - `""`
  - `"   "`

### `localizedNames`

- **规则编号 / Rule ID**: `ORG-002`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `record<string, string (pattern)>`
- **中文定义**: 按 BCP 47 语言标签索引的本地化官方名称（如 `zh-CN`、`ja`）。
- **English Definition**: Localized official organization names keyed by BCP 47 language tag.
- **证据与约束 / Evidence Rule**: 仅收录官方公布或通用权威译名。
- **修复提示 / Fix Hint**: 每个语言键对应非空字符串。
- **正确示例 / Good Examples**:
  - `{ "zh-CN": "深度求索", "en": "DeepSeek" }`
- **错误示例 / Bad Examples**:
  - `{ "zh-CN": "" }`

### `roles`

- **规则编号 / Rule ID**: `ORG-003`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `array<enum("lab" | "provider" | "company" | "research_team" | "benchmark_org" | … +4)> (min 1)`
- **中文定义**: 该组织在生态中的角色列表（实验室、提供商、评测机构、开源作者等）。
- **English Definition**: Non-empty list of roles played by this organization in the ecosystem.
- **证据与约束 / Evidence Rule**: 按组织实际对外角色标注，可多选。
- **修复提示 / Fix Hint**: 至少选择 1 个枚举值：`lab`, `provider`, `company`, `research_team`, `benchmark_org`, `community_author`, `reseller`, `aggregator`, `standards_body`。
- **正确示例 / Good Examples**:
  - `["lab", "provider"]`
  - `["benchmark_org"]`
- **错误示例 / Bad Examples**:
  - `[]`
  - `["vendor"]`

### `description`

- **规则编号 / Rule ID**: `ORG-004`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `object{zh-CN, en}`
- **中文定义**: 面向读者的双语组织简介（必须同时包含 `zh-CN` 与 `en`）。
- **English Definition**: Mandatory bilingual (`zh-CN` and `en`) summary of the organization.
- **证据与约束 / Evidence Rule**: 表述须客观中立，避免营销夸张词。
- **修复提示 / Fix Hint**: 同时提供非空的 `zh-CN` 和 `en` 两个键。
- **正确示例 / Good Examples**:
  - `{ "zh-CN": "专注前沿基础模型与推理模型研发的人工智能实验室。", "en": "AI research lab developing frontier foundation and reasoning models." }`
- **错误示例 / Bad Examples**:
  - `{ "en": "Only English provided." }`

### `homepage`

- **规则编号 / Rule ID**: `ORG-005`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (uri)`
- **中文定义**: 组织官方主站 HTTPS URL。
- **English Definition**: Official organization homepage HTTPS URL.
- **证据与约束 / Evidence Rule**: 必须指向该组织实际控制的一手主站域名。
- **修复提示 / Fix Hint**: 填写以 `https://` 开头的完整合法 URL。
- **正确示例 / Good Examples**:
  - `"https://www.anthropic.com/"`
- **错误示例 / Bad Examples**:
  - `"http://anthropic.com"`
  - `"anthropic.com"`

### `blog`

- **规则编号 / Rule ID**: `ORG-006`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (uri)`
- **中文定义**: 组织官方发布博客或新闻页 URL。
- **English Definition**: Official announcement blog or newsroom HTTPS URL.
- **证据与约束 / Evidence Rule**: 优先填写发布模型卡与公告的官方博客。
- **修复提示 / Fix Hint**: 使用合法的 `https://` URL，或省略该字段。
- **正确示例 / Good Examples**:
  - `"https://openai.com/news/"`
- **错误示例 / Bad Examples**:
  - `"http://blog.example.com"`

### `docs`

- **规则编号 / Rule ID**: `ORG-007`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (uri)`
- **中文定义**: 组织官方开发者文档首页 URL。
- **English Definition**: Official developer documentation portal HTTPS URL.
- **证据与约束 / Evidence Rule**: 应指向官方 API / 模型文档入口。
- **修复提示 / Fix Hint**: 使用完整的 `https://` URL。
- **正确示例 / Good Examples**:
  - `"https://docs.anthropic.com/"`
- **错误示例 / Bad Examples**:
  - `"docs.anthropic.com"`

### `pricingPage`

- **规则编号 / Rule ID**: `ORG-008`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (uri)`
- **中文定义**: 组织官方 API 定价总览页 URL。
- **English Definition**: Official API pricing page HTTPS URL.
- **证据与约束 / Evidence Rule**: 用于审计定价覆盖与来源域名一致性。
- **修复提示 / Fix Hint**: 填写以 `https://` 开头的官方定价页地址。
- **正确示例 / Good Examples**:
  - `"https://api-docs.deepseek.com/quick_start/pricing"`
- **错误示例 / Bad Examples**:
  - `"ftp://pricing.example.com"`

### `brandGuide`

- **规则编号 / Rule ID**: `ORG-009`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (uri)`
- **中文定义**: 组织官方品牌与 Logo 使用规范页 URL。
- **English Definition**: Official brand guidelines and trademark usage HTTPS URL.
- **证据与约束 / Evidence Rule**: 作为该组织所有图标资产 `rightsUrl` 的权威参考。
- **修复提示 / Fix Hint**: 填写官方品牌规范页的 `https://` URL。
- **正确示例 / Good Examples**:
  - `"https://openai.com/brand/"`
- **错误示例 / Bad Examples**:
  - `"not-a-url"`

### `country`

- **规则编号 / Rule ID**: `ORG-010`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 组织总部所在国家/地区两位大写 ISO 3166-1 alpha-2 代码。
- **English Definition**: Headquarters ISO 3166-1 alpha-2 uppercase country code.
- **证据与约束 / Evidence Rule**: 依据公司注册地或官方披露总部填写。
- **修复提示 / Fix Hint**: 改为两位大写字母（如 `US`、`CN`）。
- **正确示例 / Good Examples**:
  - `"US"`
  - `"CN"`
  - `"FR"`
- **错误示例 / Bad Examples**:
  - `"China"`
  - `"us"`

### `parentOrg`

- **规则编号 / Rule ID**: `ORG-011`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 上级母公司或所属主体引用（`org:<ns>/<id>`）。
- **English Definition**: Parent organization reference (`org:<ns>/<id>`).
- **证据与约束 / Evidence Rule**: 需有公开股权或隶属关系依据。
- **修复提示 / Fix Hint**: 使用标准 `org:<ns>/<id>` 引用格式。
- **正确示例 / Good Examples**:
  - `"org:alphabet/alphabet"`
- **错误示例 / Bad Examples**:
  - `"alphabet"`

### `verifiedDomains`

- **规则编号 / Rule ID**: `ORG-012`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `array<string (pattern)>`
- **中文定义**: 该组织经核验的官方域名列表，供来源权威校验规则使用。
- **English Definition**: List of verified official hostnames used by evidence authority checks.
- **证据与约束 / Evidence Rule**: 仅填纯主机名，且必须是官方一手控制的域名。
- **修复提示 / Fix Hint**: 去掉协议与路径，只填域名字符串数组。
- **正确示例 / Good Examples**:
  - `["openai.com", "platform.openai.com"]`
- **错误示例 / Bad Examples**:
  - `["https://openai.com/"]`

### `accounts`

- **规则编号 / Rule ID**: `ORG-013`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `object{github, huggingface, x, weibo, …}`
- **中文定义**: 组织经核验的官方代码托管与社媒账号（GitHub、Hugging Face、X 等）。
- **English Definition**: Verified official code-hosting and social accounts (GitHub, Hugging Face, X, etc.).
- **证据与约束 / Evidence Rule**: 账号须可在官网或认证资料中双向核验。
- **修复提示 / Fix Hint**: 仅使用允许的平台键（`github`, `huggingface`, `x`, `weibo`, `wechat`, `youtube`, `discord`, `modelscope`）。
- **正确示例 / Good Examples**:
  - `{ "github": ["deepseek-ai"], "huggingface": ["deepseek-ai"] }`
- **错误示例 / Bad Examples**:
  - `{ "tiktok": ["unofficial"] }`

### `aliases`

- **规则编号 / Rule ID**: `ORG-014`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `array<string (pattern)>`
- **中文定义**: 组织常见别名、缩写或历史曾用名，便于检索与归并。
- **English Definition**: Known aliases, acronyms, or former names for lookup and deduplication.
- **证据与约束 / Evidence Rule**: 仅收录公开可查的官方别名或曾用名。
- **修复提示 / Fix Hint**: 确保每个别名均为非空字符串。
- **正确示例 / Good Examples**:
  - `["Zhipu AI", "Z.ai", "智谱清言"]`
- **错误示例 / Bad Examples**:
  - `[""]`

### `watchSources`

- **规则编号 / Rule ID**: `ORG-018`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `array<object{url, kind, format, scope, …}> (min 1)`
- **中文定义**: 面向外部更新监控工具的结构化追踪地址清单，记录模型发布、规格变更、调价或弃用时会更新的官方或平台页面/接口（每个模型厂商组织均应配置至少 1 条可访问地址）。
- **English Definition**: Structured update-monitoring URL directory polled by external tooling when this vendor releases, updates, reprices, or deprecates models (every model vendor org should record at least 1 reachable URL).
- **证据与约束 / Evidence Rule**: 每条 URL 必须为真实可访问的 HTTPS 地址，同实体内不得出现归一化后重复的 URL（`WATCH_SOURCE_DUPLICATE_URL`）；本仓库仅维护结构化目录，不内置爬虫逻辑。
- **修复提示 / Fix Hint**: 至少填写 1 条包含合法 `https://` `url` 与允许 `kind` 枚举的对象；若省略则不写空数组 `[]`。
- **正确示例 / Good Examples**:
  - `[{ "url": "https://openai.com/news/", "kind": "news_blog", "format": "html", "scope": ["new_models"], "authRequired": false, "official": true, "label": "OpenAI News" }, { "url": "https://github.com/openai/codex/blob/main/codex-rs/models-manager/models.json", "kind": "sdk_config", "format": "json", "scope": ["new_models", "model_specs"], "authRequired": false, "official": true, "label": "OpenAI Codex CLI models.json" }]`
- **错误示例 / Bad Examples**:
  - `[]`
  - `[{ "url": "http://example.com/models", "kind": "invalid_kind" }]`

### `sources`

- **规则编号 / Rule ID**: `ORG-015.sources`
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

- **规则编号 / Rule ID**: `ORG-016.evidence`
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

- **规则编号 / Rule ID**: `ORG-017.notes`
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

- **规则编号 / Rule ID**: `ORG-018a`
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

- **规则编号 / Rule ID**: `ORG-018b`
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

- **规则编号 / Rule ID**: `ORG-018c`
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

- **规则编号 / Rule ID**: `ORG-018d`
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

- **规则编号 / Rule ID**: `ORG-018e`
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

- **规则编号 / Rule ID**: `ORG-018f`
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

- **规则编号 / Rule ID**: `ORG-018g`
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

- **规则编号 / Rule ID**: `ORG-018h`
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

- **规则编号 / Rule ID**: `ORG-018i`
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
