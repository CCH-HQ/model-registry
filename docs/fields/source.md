# 一手来源（Source） / Primary Source (`source`)

<!-- GENERATED FILE — DO NOT EDIT MANUALLY. Run `bun run fields:gen` to update. -->

- **Schema ID / 模式标识**: `source`
- **Canonical Path / 标准路径**: `sources/<ns>/<key>.jsonc`
- **JSON Schema Draft 2020-12**: [`editor/source.schema.json`](../../editor/source.schema.json)
- **中文说明**: 可复用的权威一手来源记录，保留出处类型、发布主体、原始精度发布时间、检索时间与内容指纹。
- **English Summary**: Reusable primary source citation capturing URL, source kind, publisher, publication precision, retrieval time, and content hash.

## 顶层字段速查 / Top-Level Field Summary

| 字段 / Field | 规则号 / Rule | 必填 / Required | 类型 / Type | 词表或单位 / Vocab & Unit | 中文 / English |
| --- | --- | :---: | --- | --- | --- |
| [`id`](#id) | `SRC-001` | ✅ 必填 / Yes | `string (pattern)` | — | 来源规范引用 ID（`source:<ns>/<key>`）。<br>Canonical source reference ID (`source:<ns>/<key>`). |
| [`url`](#url) | `SRC-002` | ✅ 必填 / Yes | `string (uri)` | — | 一手原始页面的规范 HTTPS URL。<br>Canonical HTTPS URL of the primary source document. |
| [`kind`](#kind) | `SRC-003` | ✅ 必填 / Yes | `enum("press_release" \| "official_blog" \| "api_changelog" \| "api_docs" \| "pricing_page" \| … +6)` | — | 来源文档权威类型（定价页、API 文档、变更日志、模型卡、政府公报、官方博客、基准论文等）。<br>Source authority document kind (pricing_page, api_docs, api_changelog, model_card, government_notice, etc.). |
| [`publisher`](#publisher) | `SRC-004` | 可选 / No | `string (pattern) \| string (pattern)` | — | 发布该来源的组织或平台引用（`org:` 或 `provider:`）。<br>Publishing organization or provider reference (`org:` or `provider:`). |
| [`title`](#title) | `SRC-005` | ✅ 必填 / Yes | `string (pattern)` | — | 来源页面或文档的原始标题。<br>Original title of the referenced source document. |
| [`publishedAt`](#publishedat) | `SRC-006` | 可选 / No | `string (pattern) \| string (pattern) \| string (date) \| string (date-time)` | — | 来源原始发布时间（按原始精度存储，未披露则省略）。<br>Original publication timestamp preserving vendor precision (omit if undisclosed). |
| [`retrievedAt`](#retrievedat) | `SRC-007` | ✅ 必填 / Yes | `string (pattern) \| string (pattern) \| string (date) \| string (date-time)` | — | 维护者或校验脚本检索核对该来源的时间。<br>Timestamp when this source was retrieved and verified. |
| [`contentHash`](#contenthash) | `SRC-008` | 可选 / No | `string (pattern)` | — | 检索时正文或归档快照的摘要哈希（如 `sha256:...`），用于检测上游静默修改。<br>Optional content digest (e.g. `sha256:...`) captured at retrieval time to detect silent upstream edits. |
| [`authorityScope`](#authorityscope) | `SRC-009` | 可选 / No | `array<string (pattern)>` | — | 声明本来源具备权威证明力的事实域（如 `pricing`, `release`, `retirement`, `calendar`）。<br>Fact domains for which this source is authoritative (e.g. `pricing`, `release`, `retirement`, `calendar`). |
| [`excerpt`](#excerpt) | `SRC-010` | 可选 / No | `string (pattern)` | — | 从来源中截取的关键原文短摘录（便于审阅而不侵犯版权）。<br>Short verbatim excerpt supporting key facts from the source. |
| [`revision`](#revision) | `SRC-011` | 可选 / No | `string (pattern)` | — | 来源文档自身标注的版本号或修订标识。<br>Vendor-assigned document revision or edition identifier. |
| [`language`](#language) | `SRC-012` | 可选 / No | `string (pattern)` | — | 来源正文语言代码（BCP 47，如 `zh-CN`、`en`）。<br>BCP 47 language code of the source document. |
| [`accountHandle`](#accounthandle) | `SRC-013` | 可选 / No | `string (pattern)` | — | 当 `kind` 为 `official_social` 时的官方账号 handle（须与 `org.accounts` 对应）。<br>Verified social account handle when `kind` is `official_social`. |
| [`archiveUrl`](#archiveurl) | `SRC-014` | 可选 / No | `string (uri)` | — | 来源的第三方永久归档链接（如 Wayback Machine HTTPS URL）。<br>Optional permanent archive HTTPS URL (e.g. Wayback Machine). |
| [`license`](#license) | `SRC-015` | 可选 / No | `string (pattern)` | — | 来源文档适用的公开许可协议（如 `CC-BY-4.0`）。<br>License governing the referenced source document, if specified. |
| [`notes`](#notes) | `SRC-016.notes` | 可选 / No | `string (pattern)` | — | 维护者备注信息，不得替代结构化事实字段。<br>Editorial maintainer note; must not replace structured fact fields. |

## 字段详细规范 / Detailed Field Reference

### `id`

- **规则编号 / Rule ID**: `SRC-001`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 来源规范引用 ID（`source:<ns>/<key>`）。
- **English Definition**: Canonical source reference ID (`source:<ns>/<key>`).
- **证据与约束 / Evidence Rule**: 与文件路径 `sources/<ns>/<key>.jsonc` 一一对应。
- **修复提示 / Fix Hint**: 使用标准 `source:<ns>/<key>` 格式。
- **正确示例 / Good Examples**:
  - `"source:cn/gov-2026-holidays"`
  - `"source:openai/gpt-5-release"`
- **错误示例 / Bad Examples**:
  - `"gov-2026-holidays"`

### `url`

- **规则编号 / Rule ID**: `SRC-002`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (uri)`
- **中文定义**: 一手原始页面的规范 HTTPS URL。
- **English Definition**: Canonical HTTPS URL of the primary source document.
- **证据与约束 / Evidence Rule**: 必须指向原始来源页面而非二次搬运链接。
- **修复提示 / Fix Hint**: 提供合法 `https://` URL。
- **正确示例 / Good Examples**:
  - `"https://www.gov.cn/zhengce/content/202511/content_7000000.htm"`
- **错误示例 / Bad Examples**:
  - `"http://example.com"`

### `kind`

- **规则编号 / Rule ID**: `SRC-003`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `enum("press_release" | "official_blog" | "api_changelog" | "api_docs" | "pricing_page" | … +6)`
- **中文定义**: 来源文档权威类型（定价页、API 文档、变更日志、模型卡、政府公报、官方博客、基准论文等）。
- **English Definition**: Source authority document kind (pricing_page, api_docs, api_changelog, model_card, government_notice, etc.).
- **证据与约束 / Evidence Rule**: 决定该来源在五级证据权威体系中的优先级。
- **修复提示 / Fix Hint**: 选择规定的 11 种枚举值之一。
- **正确示例 / Good Examples**:
  - `"pricing_page"`
  - `"government_notice"`
  - `"model_card"`
- **错误示例 / Bad Examples**:
  - `"webpage"`

### `publisher`

- **规则编号 / Rule ID**: `SRC-004`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern) | string (pattern)`
- **中文定义**: 发布该来源的组织或平台引用（`org:` 或 `provider:`）。
- **English Definition**: Publishing organization or provider reference (`org:` or `provider:`).
- **证据与约束 / Evidence Rule**: 用于自动校验发布方域名一致性。
- **修复提示 / Fix Hint**: 使用标准 `org:` 或 `provider:` 引用。
- **正确示例 / Good Examples**:
  - `"org:openai/openai"`
  - `"provider:aws/bedrock"`
- **错误示例 / Bad Examples**:
  - `"OpenAI"`

### `title`

- **规则编号 / Rule ID**: `SRC-005`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 来源页面或文档的原始标题。
- **English Definition**: Original title of the referenced source document.
- **证据与约束 / Evidence Rule**: 尽量保留来源原题。
- **修复提示 / Fix Hint**: 填写非空标题字符串。
- **正确示例 / Good Examples**:
  - `"国务院办公厅关于2026年部分节假日安排的通知"`
- **错误示例 / Bad Examples**:
  - `""`

### `publishedAt`

- **规则编号 / Rule ID**: `SRC-006`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern) | string (pattern) | string (date) | string (date-time)`
- **中文定义**: 来源原始发布时间（按原始精度存储，未披露则省略）。
- **English Definition**: Original publication timestamp preserving vendor precision (omit if undisclosed).
- **证据与约束 / Evidence Rule**: 禁止凭空补时刻或猜发布日。
- **修复提示 / Fix Hint**: 使用 `YYYY`、`YYYY-MM`、`YYYY-MM-DD` 或带偏移量的 ISO 时间。
- **正确示例 / Good Examples**:
  - `"2025-11-04"`
  - `"2026-03-01T17:00:00Z"`
- **错误示例 / Bad Examples**:
  - `"2025-11-04T00:00:00"`

### `retrievedAt`

- **规则编号 / Rule ID**: `SRC-007`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern) | string (pattern) | string (date) | string (date-time)`
- **中文定义**: 维护者或校验脚本检索核对该来源的时间。
- **English Definition**: Timestamp when this source was retrieved and verified.
- **证据与约束 / Evidence Rule**: 便于追踪动态页面（如定价页）的核验新鲜度。
- **修复提示 / Fix Hint**: 填写合法灵活 ISO 时间戳。
- **正确示例 / Good Examples**:
  - `"2026-04-01"`
  - `"2026-04-01T08:30:00Z"`
- **错误示例 / Bad Examples**:
  - `""`

### `contentHash`

- **规则编号 / Rule ID**: `SRC-008`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 检索时正文或归档快照的摘要哈希（如 `sha256:...`），用于检测上游静默修改。
- **English Definition**: Optional content digest (e.g. `sha256:...`) captured at retrieval time to detect silent upstream edits.
- **证据与约束 / Evidence Rule**: 推荐为高敏感定价页与放假通知记录内容哈希。
- **修复提示 / Fix Hint**: 提供非空摘要字符串或省略。
- **正确示例 / Good Examples**:
  - `"sha256:e3b0c44298fc1c149afbf4c8996fb924"`
- **错误示例 / Bad Examples**:
  - `""`

### `authorityScope`

- **规则编号 / Rule ID**: `SRC-009`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `array<string (pattern)>`
- **中文定义**: 声明本来源具备权威证明力的事实域（如 `pricing`, `release`, `retirement`, `calendar`）。
- **English Definition**: Fact domains for which this source is authoritative (e.g. `pricing`, `release`, `retirement`, `calendar`).
- **证据与约束 / Evidence Rule**: 例如官方社媒可用于首发预告，但定价仍应以 `pricing_page` 为最高权威。
- **修复提示 / Fix Hint**: 提供非空字符串数组。
- **正确示例 / Good Examples**:
  - `["pricing", "limits"]`
  - `["calendar"]`
- **错误示例 / Bad Examples**:
  - `[""]`

### `excerpt`

- **规则编号 / Rule ID**: `SRC-010`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 从来源中截取的关键原文短摘录（便于审阅而不侵犯版权）。
- **English Definition**: Short verbatim excerpt supporting key facts from the source.
- **证据与约束 / Evidence Rule**: 仅摘录支撑事实的必要短句，不可大段复制受版权保护正文。
- **修复提示 / Fix Hint**: 填写简短非空摘录或省略。
- **正确示例 / Good Examples**:
  - `"Input: $2.50 / 1M tokens; Output: $10.00 / 1M tokens."`
- **错误示例 / Bad Examples**:
  - `""`

### `revision`

- **规则编号 / Rule ID**: `SRC-011`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 来源文档自身标注的版本号或修订标识。
- **English Definition**: Vendor-assigned document revision or edition identifier.
- **证据与约束 / Evidence Rule**: 适用于多版本模型卡或 PDF 论文（如 arXiv v2）。
- **修复提示 / Fix Hint**: 填写非空版本字符串。
- **正确示例 / Good Examples**:
  - `"v2.1"`
- **错误示例 / Bad Examples**:
  - `""`

### `language`

- **规则编号 / Rule ID**: `SRC-012`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 来源正文语言代码（BCP 47，如 `zh-CN`、`en`）。
- **English Definition**: BCP 47 language code of the source document.
- **证据与约束 / Evidence Rule**: 有助于分辨中英文双站文档差异。
- **修复提示 / Fix Hint**: 填写非空语言标签。
- **正确示例 / Good Examples**:
  - `"zh-CN"`
  - `"en"`
- **错误示例 / Bad Examples**:
  - `""`

### `accountHandle`

- **规则编号 / Rule ID**: `SRC-013`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 当 `kind` 为 `official_social` 时的官方账号 handle（须与 `org.accounts` 对应）。
- **English Definition**: Verified social account handle when `kind` is `official_social`.
- **证据与约束 / Evidence Rule**: 社媒来源须可回溯至组织已核验账号。
- **修复提示 / Fix Hint**: 填写非空账号 handle。
- **正确示例 / Good Examples**:
  - `"@OpenAI"`
  - `"@AnthropicAI"`
- **错误示例 / Bad Examples**:
  - `""`

### `archiveUrl`

- **规则编号 / Rule ID**: `SRC-014`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (uri)`
- **中文定义**: 来源的第三方永久归档链接（如 Wayback Machine HTTPS URL）。
- **English Definition**: Optional permanent archive HTTPS URL (e.g. Wayback Machine).
- **证据与约束 / Evidence Rule**: 防止原页面改版或下线导致死链。
- **修复提示 / Fix Hint**: 使用合法 `https://` 归档地址。
- **正确示例 / Good Examples**:
  - `"https://web.archive.org/web/20260401000000/https://openai.com/api/pricing/"`
- **错误示例 / Bad Examples**:
  - `"http://web.archive.org/..."`

### `license`

- **规则编号 / Rule ID**: `SRC-015`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 来源文档适用的公开许可协议（如 `CC-BY-4.0`）。
- **English Definition**: License governing the referenced source document, if specified.
- **证据与约束 / Evidence Rule**: 按来源页面底部声明记录。
- **修复提示 / Fix Hint**: 填写非空许可证字符串。
- **正确示例 / Good Examples**:
  - `"CC-BY-4.0"`
- **错误示例 / Bad Examples**:
  - `""`

### `notes`

- **规则编号 / Rule ID**: `SRC-016.notes`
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
