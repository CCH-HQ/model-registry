# 开放词表条目（Vocab） / Open Vocabulary Term (`vocab`)

<!-- GENERATED FILE — DO NOT EDIT MANUALLY. Run `bun run fields:gen` to update. -->

- **Schema ID / 模式标识**: `vocab`
- **Canonical Path / 标准路径**: `vocab/<domain>/<ns>/<key>.jsonc`
- **JSON Schema Draft 2020-12**: [`editor/vocab.schema.json`](../../editor/vocab.schema.json)
- **中文说明**: 定义开放可扩展的受控词表条目（单位、任务、模态、能力、协议、触发器、计费项、渠道、指标等），零硬编码闭集枚举。
- **English Summary**: Extensible open vocabulary term definition for units, tasks, modalities, features, protocols, triggers, charge keys, channels, and metrics.

## 顶层字段速查 / Top-Level Field Summary

| 字段 / Field | 规则号 / Rule | 必填 / Required | 类型 / Type | 词表或单位 / Vocab & Unit | 中文 / English |
| --- | --- | :---: | --- | --- | --- |
| [`domain`](#domain) | `VOC-001` | ✅ 必填 / Yes | `string (pattern)` | — | 词条所属词表域名称（如 `unit`, `task`, `modality`, `feature`, `protocol`, `trigger`, `charge-key`, `channel`, `metric`, `positioning`）。<br>Vocabulary domain name (e.g. `unit`, `task`, `modality`, `feature`, `protocol`, `trigger`, `charge-key`, `channel`, `metric`). |
| [`key`](#key) | `VOC-002` | ✅ 必填 / Yes | `string (pattern)` | — | 词条小写短横线唯一键（正则 `/^[a-z0-9][a-z0-9-]*$/`），与文件名一致。<br>Lowercase kebab-case unique term key matching `/^[a-z0-9][a-z0-9-]*$/`. |
| [`code`](#code) | `VOC-003` | ✅ 必填 / Yes | `string (pattern)` | — | 数据文件中实际书写的规范词值字面量（如 `1M_tokens`、`tool_calling`、`openai-responses`）。<br>Canonical literal code written in registry data files (e.g. `1M_tokens`, `tool_calling`). |
| [`name`](#name) | `VOC-004` | ✅ 必填 / Yes | `object{zh-CN, en}` | — | 词条的双语人类可读名称（含 `zh-CN` 与 `en`）。<br>Mandatory bilingual (`zh-CN` and `en`) human-readable term name. |
| [`definition`](#definition) | `VOC-005` | ✅ 必填 / Yes | `object{zh-CN, en}` | — | 词条的双语精确语义定义（含 `zh-CN` 与 `en`），界定边界避免歧义。<br>Mandatory bilingual (`zh-CN` and `en`) precise semantic definition. |
| [`examples`](#examples) | `VOC-006` | ✅ 必填 / Yes | `array<string (pattern)>` | — | 词条使用示例列表，帮助作者快速判断是否命中该词条。<br>List of concrete usage examples illustrating when to apply this term. |
| [`parent`](#parent) | `VOC-007` | 可选 / No | `string (pattern)` | — | 可选父词条引用（`vocab:<domain>/<ns>/<key>`），用于构造分层词表。<br>Optional parent vocabulary term reference (`vocab:<domain>/<ns>/<key>`). |
| [`applicableDomains`](#applicabledomains) | `VOC-008` | 可选 / No | `array<string (pattern)>` | — | 该词条允许被使用的实体或业务域列表（如 `["model", "service"]` 或 `["tariff"]`）。<br>Entity or domain scopes where this vocabulary term may be applied. |
| [`dimension`](#dimension) | `VOC-009` | 可选 / No | `string (pattern)` | — | 计量量纲（主要适用于 `unit` 域，如 `token`, `character`, `time`, `image`, `request`, `storage_time`）。<br>Physical or billing dimension (primarily for `unit` terms, e.g. `token`, `time`, `image`, `request`). |
| [`denominator`](#denominator) | `VOC-010` | 可选 / No | `string (pattern)` | — | 单位分母基数（主要适用于 `unit` 域，十进制字符串如 `"1000000"`、`"1000"`、`"60"`）。<br>Unit denominator base (primarily for `unit` terms, e.g. `"1000000"` for `1M_tokens`). |
| [`deprecated`](#deprecated) | `VOC-011` | 可选 / No | `boolean` | — | 是否已废弃（废弃词条仍保留解析能力，但新记录应改用推荐词条）。<br>Whether this term is deprecated (retained for compatibility, discouraged for new entries). |
| [`sources`](#sources) | `VOC-012` | 可选 / No | `array<string (pattern)>` | — | 词条定义依据的参考来源或规范列表。<br>Optional list of reference sources backing the term definition. |
| [`aliases`](#aliases) | `VOC-013` | 可选 / No | `array<string (pattern)>` | — | 行业中常见的同义写法或别名（仅用于检索提示，数据文件须统一写 `code`）。<br>Common industry synonyms for search discovery (data files must still use canonical `code`). |
| [`evidence`](#evidence) | `VOC-014.evidence` | 可选 / No | `record<string, string (pattern) \| string (uri) \| object{source, locator, publisher, publishedAt, …} \| array<string (pattern) \| string (uri) \| object{source, locator, publisher, publishedAt, …}> (min 1)>` | — | 按 JSON Pointer 映射的字段级证据列表，用于标明事实出处、权威等级与原文定位。<br>Field-level evidence map keyed by JSON Pointer linking specific fields to primary sources and locators. |
| [`notes`](#notes) | `VOC-015.notes` | 可选 / No | `string (pattern)` | — | 维护者备注信息，不得替代结构化事实字段。<br>Editorial maintainer note; must not replace structured fact fields. |

## 字段详细规范 / Detailed Field Reference

### `domain`

- **规则编号 / Rule ID**: `VOC-001`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 词条所属词表域名称（如 `unit`, `task`, `modality`, `feature`, `protocol`, `trigger`, `charge-key`, `channel`, `metric`, `positioning`）。
- **English Definition**: Vocabulary domain name (e.g. `unit`, `task`, `modality`, `feature`, `protocol`, `trigger`, `charge-key`, `channel`, `metric`).
- **证据与约束 / Evidence Rule**: 须与目录 `vocab/<domain>/...` 匹配。
- **修复提示 / Fix Hint**: 填写非空词表域名。
- **正确示例 / Good Examples**:
  - `"unit"`
  - `"feature"`
  - `"charge-key"`
- **错误示例 / Bad Examples**:
  - `""`

### `key`

- **规则编号 / Rule ID**: `VOC-002`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 词条小写短横线唯一键（正则 `/^[a-z0-9][a-z0-9-]*$/`），与文件名一致。
- **English Definition**: Lowercase kebab-case unique term key matching `/^[a-z0-9][a-z0-9-]*$/`.
- **证据与约束 / Evidence Rule**: 新词条经审核后稳定不变，不随意重命名。
- **修复提示 / Fix Hint**: 仅使用小写字母、数字和连字符，且以字母或数字开头。
- **正确示例 / Good Examples**:
  - `"per-1m-tokens"`
  - `"tool-calling"`
  - `"cache-read"`
- **错误示例 / Bad Examples**:
  - `"ToolCalling"`
  - `"_bad"`

### `code`

- **规则编号 / Rule ID**: `VOC-003`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 数据文件中实际书写的规范词值字面量（如 `1M_tokens`、`tool_calling`、`openai-responses`）。
- **English Definition**: Canonical literal code written in registry data files (e.g. `1M_tokens`, `tool_calling`).
- **证据与约束 / Evidence Rule**: 同一域内 `code` 必须全局唯一。
- **修复提示 / Fix Hint**: 填写非空规范字面量。
- **正确示例 / Good Examples**:
  - `"1M_tokens"`
  - `"tool_calling"`
  - `"openai-responses"`
- **错误示例 / Bad Examples**:
  - `""`

### `name`

- **规则编号 / Rule ID**: `VOC-004`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `object{zh-CN, en}`
- **中文定义**: 词条的双语人类可读名称（含 `zh-CN` 与 `en`）。
- **English Definition**: Mandatory bilingual (`zh-CN` and `en`) human-readable term name.
- **证据与约束 / Evidence Rule**: 供文档生成与 UI 展示使用。
- **修复提示 / Fix Hint**: 同时填写非空 `zh-CN` 与 `en`。
- **正确示例 / Good Examples**:
  - `{ "zh-CN": "每百万 Token", "en": "Per 1M Tokens" }`
- **错误示例 / Bad Examples**:
  - `{ "en": "Per 1M Tokens" }`

### `definition`

- **规则编号 / Rule ID**: `VOC-005`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `object{zh-CN, en}`
- **中文定义**: 词条的双语精确语义定义（含 `zh-CN` 与 `en`），界定边界避免歧义。
- **English Definition**: Mandatory bilingual (`zh-CN` and `en`) precise semantic definition.
- **证据与约束 / Evidence Rule**: 定义应清晰说明包含与排除边界。
- **修复提示 / Fix Hint**: 同时填写非空 `zh-CN` 与 `en` 定义。
- **正确示例 / Good Examples**:
  - `{ "zh-CN": "以 1,000,000 个模型 token 为计价基数的计费单位。", "en": "Billing unit priced per 1,000,000 model tokens." }`
- **错误示例 / Bad Examples**:
  - `{ "zh-CN": "按 token 算" }`

### `examples`

- **规则编号 / Rule ID**: `VOC-006`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `array<string (pattern)>`
- **中文定义**: 词条使用示例列表，帮助作者快速判断是否命中该词条。
- **English Definition**: List of concrete usage examples illustrating when to apply this term.
- **证据与约束 / Evidence Rule**: 尽量给出真实行业用例。
- **修复提示 / Fix Hint**: 提供非空字符串数组（可为空数组但建议至少 1 条）。
- **正确示例 / Good Examples**:
  - `["USD 2.50 per 1M input tokens", "CNY 2.00 per 1M output tokens"]`
- **错误示例 / Bad Examples**:
  - `[""]`

### `parent`

- **规则编号 / Rule ID**: `VOC-007`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 可选父词条引用（`vocab:<domain>/<ns>/<key>`），用于构造分层词表。
- **English Definition**: Optional parent vocabulary term reference (`vocab:<domain>/<ns>/<key>`).
- **证据与约束 / Evidence Rule**: 不得形成循环继承。
- **修复提示 / Fix Hint**: 使用标准 `vocab:<domain>/<ns>/<key>` 引用。
- **正确示例 / Good Examples**:
  - `"vocab:modality/core/audio"`
- **错误示例 / Bad Examples**:
  - `"audio"`

### `applicableDomains`

- **规则编号 / Rule ID**: `VOC-008`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `array<string (pattern)>`
- **中文定义**: 该词条允许被使用的实体或业务域列表（如 `["model", "service"]` 或 `["tariff"]`）。
- **English Definition**: Entity or domain scopes where this vocabulary term may be applied.
- **证据与约束 / Evidence Rule**: 辅助交叉校验规则防止跨语义误用。
- **修复提示 / Fix Hint**: 提供非空字符串数组。
- **正确示例 / Good Examples**:
  - `["tariff", "resource"]`
  - `["model", "snapshot"]`
- **错误示例 / Bad Examples**:
  - `[""]`

### `dimension`

- **规则编号 / Rule ID**: `VOC-009`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 计量量纲（主要适用于 `unit` 域，如 `token`, `character`, `time`, `image`, `request`, `storage_time`）。
- **English Definition**: Physical or billing dimension (primarily for `unit` terms, e.g. `token`, `time`, `image`, `request`).
- **证据与约束 / Evidence Rule**: 防止计价器把不同量纲的单位做非法换算。
- **修复提示 / Fix Hint**: 填写非空量纲标识。
- **正确示例 / Good Examples**:
  - `"token"`
  - `"time"`
  - `"image"`
- **错误示例 / Bad Examples**:
  - `""`

### `denominator`

- **规则编号 / Rule ID**: `VOC-010`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 单位分母基数（主要适用于 `unit` 域，十进制字符串如 `"1000000"`、`"1000"`、`"60"`）。
- **English Definition**: Unit denominator base (primarily for `unit` terms, e.g. `"1000000"` for `1M_tokens`).
- **证据与约束 / Evidence Rule**: 供精确十进制计价器使用。
- **修复提示 / Fix Hint**: 使用十进制字符串表示分母。
- **正确示例 / Good Examples**:
  - `"1000000"`
  - `"1000"`
  - `"1"`
- **错误示例 / Bad Examples**:
  - `1000000`

### `deprecated`

- **规则编号 / Rule ID**: `VOC-011`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `boolean`
- **中文定义**: 是否已废弃（废弃词条仍保留解析能力，但新记录应改用推荐词条）。
- **English Definition**: Whether this term is deprecated (retained for compatibility, discouraged for new entries).
- **证据与约束 / Evidence Rule**: 废弃词条应在 `notes` 中标明替代词条。
- **修复提示 / Fix Hint**: 使用布尔值 `true` 或 `false`。
- **正确示例 / Good Examples**:
  - `false`
  - `true`
- **错误示例 / Bad Examples**:
  - `"yes"`

### `sources`

- **规则编号 / Rule ID**: `VOC-012`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `array<string (pattern)>`
- **中文定义**: 词条定义依据的参考来源或规范列表。
- **English Definition**: Optional list of reference sources backing the term definition.
- **证据与约束 / Evidence Rule**: 非空字符串数组。
- **修复提示 / Fix Hint**: 提供非空来源引用或 URL 数组。
- **正确示例 / Good Examples**:
  - `["source:openai/responses-api-docs"]`
- **错误示例 / Bad Examples**:
  - `[""]`

### `aliases`

- **规则编号 / Rule ID**: `VOC-013`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `array<string (pattern)>`
- **中文定义**: 行业中常见的同义写法或别名（仅用于检索提示，数据文件须统一写 `code`）。
- **English Definition**: Common industry synonyms for search discovery (data files must still use canonical `code`).
- **证据与约束 / Evidence Rule**: 帮助贡献者避免重复造词。
- **修复提示 / Fix Hint**: 提供非空字符串数组。
- **正确示例 / Good Examples**:
  - `["function_calling", "tools"]`
- **错误示例 / Bad Examples**:
  - `[""]`

### `evidence`

- **规则编号 / Rule ID**: `VOC-014.evidence`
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

- **规则编号 / Rule ID**: `VOC-015.notes`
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
