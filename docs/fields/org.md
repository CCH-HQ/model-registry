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
