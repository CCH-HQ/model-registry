# 日历与节假日（Calendar） / Work & Holiday Calendar (`calendar`)

<!-- GENERATED FILE — DO NOT EDIT MANUALLY. Run `bun run fields:gen` to update. -->

- **Schema ID / 模式标识**: `calendar`
- **Canonical Path / 标准路径**: `calendars/<ns>/<id>.jsonc`
- **JSON Schema Draft 2020-12**: [`editor/calendar.schema.json`](../../editor/calendar.schema.json)
- **中文说明**: 定义分时与节假日计价依赖的官方时区、法定节假日、调休补班日及覆盖区间。
- **English Summary**: Official timezone, statutory holidays, and makeup workdays governing schedule-based pricing rules.

## 顶层字段速查 / Top-Level Field Summary

| 字段 / Field | 规则号 / Rule | 必填 / Required | 类型 / Type | 词表或单位 / Vocab & Unit | 中文 / English |
| --- | --- | :---: | --- | --- | --- |
| [`id`](#id) | `CAL-001` | ✅ 必填 / Yes | `string (pattern)` | — | 日历规范引用 ID（`calendar:<ns>/<id>`）。<br>Canonical calendar identifier (`calendar:<ns>/<id>`). |
| [`name`](#name) | `CAL-002` | ✅ 必填 / Yes | `object{zh-CN, en}` | — | 日历双语名称（含 `zh-CN` 与 `en`）。<br>Mandatory bilingual (`zh-CN` and `en`) calendar display name. |
| [`timezone`](#timezone) | `CAL-003` | ✅ 必填 / Yes | `string (pattern)` | — | 该日历使用的 IANA 时区名称（如 `Asia/Shanghai`、`America/New_York`、`UTC`）。<br>IANA timezone identifier governing date boundaries in this calendar. |
| [`coveredFrom`](#coveredfrom) | `CAL-004` | ✅ 必填 / Yes | `string (date)` | — | 日历有效覆盖起始日期（`YYYY-MM-DD`）。<br>Inclusive start date of calendar coverage (`YYYY-MM-DD`). |
| [`coveredThrough`](#coveredthrough) | `CAL-005` | ✅ 必填 / Yes | `string (date)` | — | 日历有效覆盖截止日期（`YYYY-MM-DD`）；超出该日期后分时计价引擎必须返回 `unknown` 而非猜测。<br>Inclusive end date of calendar coverage (`YYYY-MM-DD`); dates past this bound must yield `unknown` in pricing. |
| [`statutoryHolidays`](#statutoryholidays) | `CAL-006` | ✅ 必填 / Yes | `array<object{date, name, source}>` | — | 官方公布的法定节假日日期列表，每条含 `date`、`name` 及可选 `source`。<br>List of statutory holiday dates with official names and optional per-entry source. |
| [`makeupWorkdays`](#makeupworkdays) | `CAL-007` | ✅ 必填 / Yes | `array<object{date, name, source}>` | — | 周末调休补班工作日列表，供 `schedule.makeupWorkdaysAsWorkdays` 精确判定是否按工作日计费。<br>Weekend makeup workday dates evaluated by `schedule.makeupWorkdaysAsWorkdays`. |
| [`sources`](#sources) | `CAL-008` | ✅ 必填 / Yes | `array<string (pattern)> (min 1)` | — | 支撑本年度日历的一手政府公告或权威来源列表（至少 1 项）。<br>Non-empty list of primary official notices backing this calendar. |
| [`exceptions`](#exceptions) | `CAL-009` | 可选 / No | `array<object{date, kind, name, source, …}>` | — | 临时特殊日程例外（如半天假或临时调整的工作日）。<br>Optional special date exceptions (e.g. half-days or emergency adjustments). |
| [`evidence`](#evidence) | `CAL-010.evidence` | 可选 / No | `record<string, string (pattern) \| string (uri) \| object{source, locator, publisher, publishedAt, …} \| array<string (pattern) \| string (uri) \| object{source, locator, publisher, publishedAt, …}> (min 1)>` | — | 按 JSON Pointer 映射的字段级证据列表，用于标明事实出处、权威等级与原文定位。<br>Field-level evidence map keyed by JSON Pointer linking specific fields to primary sources and locators. |
| [`notes`](#notes) | `CAL-011.notes` | 可选 / No | `string (pattern)` | — | 维护者备注信息，不得替代结构化事实字段。<br>Editorial maintainer note; must not replace structured fact fields. |

## 字段详细规范 / Detailed Field Reference

### `id`

- **规则编号 / Rule ID**: `CAL-001`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 日历规范引用 ID（`calendar:<ns>/<id>`）。
- **English Definition**: Canonical calendar identifier (`calendar:<ns>/<id>`).
- **证据与约束 / Evidence Rule**: 需与文件路径 `calendars/<ns>/<id>.jsonc` 一一对应。
- **修复提示 / Fix Hint**: 使用 `calendar:<ns>/<id>` 格式。
- **正确示例 / Good Examples**:
  - `"calendar:cn/cn-statutory-2026"`
- **错误示例 / Bad Examples**:
  - `"cn-2026"`

### `name`

- **规则编号 / Rule ID**: `CAL-002`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `object{zh-CN, en}`
- **中文定义**: 日历双语名称（含 `zh-CN` 与 `en`）。
- **English Definition**: Mandatory bilingual (`zh-CN` and `en`) calendar display name.
- **证据与约束 / Evidence Rule**: 明确体现国家/地区与覆盖年份。
- **修复提示 / Fix Hint**: 同时提供非空 `zh-CN` 与 `en`。
- **正确示例 / Good Examples**:
  - `{ "zh-CN": "中国 2026 年法定节假日与调休日历", "en": "China 2026 Statutory Holidays & Makeup Workdays Calendar" }`
- **错误示例 / Bad Examples**:
  - `{ "zh-CN": "2026 节假日" }`

### `timezone`

- **规则编号 / Rule ID**: `CAL-003`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 该日历使用的 IANA 时区名称（如 `Asia/Shanghai`、`America/New_York`、`UTC`）。
- **English Definition**: IANA timezone identifier governing date boundaries in this calendar.
- **证据与约束 / Evidence Rule**: 分时定价窗口须与日历时区口径一致。
- **修复提示 / Fix Hint**: 使用标准 IANA 时区名（如 `Asia/Shanghai`）。
- **正确示例 / Good Examples**:
  - `"Asia/Shanghai"`
  - `"UTC"`
- **错误示例 / Bad Examples**:
  - `"UTC+8"`
  - `""`

### `coveredFrom`

- **规则编号 / Rule ID**: `CAL-004`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (date)`
- **中文定义**: 日历有效覆盖起始日期（`YYYY-MM-DD`）。
- **English Definition**: Inclusive start date of calendar coverage (`YYYY-MM-DD`).
- **证据与约束 / Evidence Rule**: 不得晚于 `coveredThrough`。
- **修复提示 / Fix Hint**: 使用完整 ISO 日期 `YYYY-MM-DD`。
- **正确示例 / Good Examples**:
  - `"2026-01-01"`
- **错误示例 / Bad Examples**:
  - `"2026-01"`

### `coveredThrough`

- **规则编号 / Rule ID**: `CAL-005`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (date)`
- **中文定义**: 日历有效覆盖截止日期（`YYYY-MM-DD`）；超出该日期后分时计价引擎必须返回 `unknown` 而非猜测。
- **English Definition**: Inclusive end date of calendar coverage (`YYYY-MM-DD`); dates past this bound must yield `unknown` in pricing.
- **证据与约束 / Evidence Rule**: 仅覆盖已正式公布官方通知的年份。
- **修复提示 / Fix Hint**: 使用不早于 `coveredFrom` 的 `YYYY-MM-DD` 日期。
- **正确示例 / Good Examples**:
  - `"2026-12-31"`
- **错误示例 / Bad Examples**:
  - `"2025-12-31"`

### `statutoryHolidays`

- **规则编号 / Rule ID**: `CAL-006`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `array<object{date, name, source}>`
- **中文定义**: 官方公布的法定节假日日期列表，每条含 `date`、`name` 及可选 `source`。
- **English Definition**: List of statutory holiday dates with official names and optional per-entry source.
- **证据与约束 / Evidence Rule**: 每一天须源自政府公报或权威放假通知。
- **修复提示 / Fix Hint**: 每项须含 `YYYY-MM-DD` 格式 `date` 与非空 `name`。
- **正确示例 / Good Examples**:
  - `[{ "date": "2026-01-01", "name": "元旦", "source": "source:cn/gov-2026-holidays" }]`
- **错误示例 / Bad Examples**:
  - `[{ "date": "2026/01/01", "name": "" }]`

### `makeupWorkdays`

- **规则编号 / Rule ID**: `CAL-007`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `array<object{date, name, source}>`
- **中文定义**: 周末调休补班工作日列表，供 `schedule.makeupWorkdaysAsWorkdays` 精确判定是否按工作日计费。
- **English Definition**: Weekend makeup workday dates evaluated by `schedule.makeupWorkdaysAsWorkdays`.
- **证据与约束 / Evidence Rule**: 无调休机制的国家/地区填 `[]`。
- **修复提示 / Fix Hint**: 每项为 `{ date, name, source? }` 对象。
- **正确示例 / Good Examples**:
  - `[{ "date": "2026-02-14", "name": "春节调休补班", "source": "source:cn/gov-2026-holidays" }]`
- **错误示例 / Bad Examples**:
  - `["2026-02-14"]`

### `sources`

- **规则编号 / Rule ID**: `CAL-008`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `array<string (pattern)> (min 1)`
- **中文定义**: 支撑本年度日历的一手政府公告或权威来源列表（至少 1 项）。
- **English Definition**: Non-empty list of primary official notices backing this calendar.
- **证据与约束 / Evidence Rule**: 必须指向官方放假安排公告。
- **修复提示 / Fix Hint**: 至少提供 1 个非空来源引用或 URL。
- **正确示例 / Good Examples**:
  - `["source:cn/gov-2026-holidays"]`
- **错误示例 / Bad Examples**:
  - `[]`

### `exceptions`

- **规则编号 / Rule ID**: `CAL-009`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `array<object{date, kind, name, source, …}>`
- **中文定义**: 临时特殊日程例外（如半天假或临时调整的工作日）。
- **English Definition**: Optional special date exceptions (e.g. half-days or emergency adjustments).
- **证据与约束 / Evidence Rule**: 需注明来源与原因。
- **修复提示 / Fix Hint**: `kind` 须为 `holiday`, `workday`, `half_day`, 或 `special`。
- **正确示例 / Good Examples**:
  - `[{ "date": "2026-12-24", "kind": "half_day", "name": "Christmas Eve" }]`
- **错误示例 / Bad Examples**:
  - `[{ "date": "2026-12-24", "kind": "other" }]`

### `evidence`

- **规则编号 / Rule ID**: `CAL-010.evidence`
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

- **规则编号 / Rule ID**: `CAL-011.notes`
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
