# 评测基准（Benchmark） / Benchmark Definition (`benchmark`)

<!-- GENERATED FILE — DO NOT EDIT MANUALLY. Run `bun run fields:gen` to update. -->

- **Schema ID / 模式标识**: `benchmark`
- **Canonical Path / 标准路径**: `benchmarks/<ns>/<id>/benchmark.jsonc`
- **JSON Schema Draft 2020-12**: [`editor/benchmark.schema.json`](../../editor/benchmark.schema.json)
- **中文说明**: 定义公开评测集或动态排行榜的维护方、版本、任务、指标、量纲与分值方向。
- **English Summary**: Canonical definition of an evaluation benchmark or leaderboard including maintainer, version, task, metric, unit, and score direction.

## 顶层字段速查 / Top-Level Field Summary

| 字段 / Field | 规则号 / Rule | 必填 / Required | 类型 / Type | 词表或单位 / Vocab & Unit | 中文 / English |
| --- | --- | :---: | --- | --- | --- |
| [`id`](#id) | `BMK-001` | ✅ 必填 / Yes | `string (pattern)` | — | 评测基准规范引用 ID（`benchmark:<ns>/<id>`）。<br>Canonical benchmark reference ID (`benchmark:<ns>/<id>`). |
| [`name`](#name) | `BMK-002` | ✅ 必填 / Yes | `string (pattern)` | — | 评测基准的官方公开名称。<br>Official public name of the benchmark or leaderboard. |
| [`maintainer`](#maintainer) | `BMK-003` | ✅ 必填 / Yes | `string (pattern)` | — | 评测基准维护组织引用（`org:<ns>/<id>`）。<br>Maintaining organization reference (`org:<ns>/<id>`). |
| [`version`](#version) | `BMK-004` | ✅ 必填 / Yes | `string (pattern)` | — | 基准数据集或榜单协议版本标识（避免不同版本分数被直接横向比较）。<br>Benchmark dataset or protocol version string preventing cross-version score conflation. |
| [`task`](#task) | `BMK-005` | ✅ 必填 / Yes | `string (pattern)` | `vocab:task` | 评测核心任务域（源自开放词表 `task` 域，如 `coding`, `math`, `reasoning`, `multimodal`）。<br>Primary evaluated task domain from the open `task` vocabulary. |
| [`subsets`](#subsets) | `BMK-006` | 可选 / No | `array<object{key, name, sampleCount}>` | — | 基准下属子集列表（如 `diamond`、`verified`、`hard`）及样本数。<br>Optional list of official benchmark subsets with keys, names, and sample counts. |
| [`metric`](#metric) | `BMK-007` | ✅ 必填 / Yes | `string (pattern)` | `vocab:metric` | 核心评测指标名称（源自开放词表 `metric` 域，如 `pass@1`、`accuracy`、`elo`）。<br>Primary evaluation metric from the open `metric` vocabulary (e.g. `pass@1`, `accuracy`, `elo`). |
| [`unit`](#unit) | `BMK-008` | ✅ 必填 / Yes | `string (pattern)` | `vocab:unit` | 指标数值单位（如 `percent`、`elo_points`、`ratio`、`seconds`）。<br>Unit of the reported score (e.g. `percent`, `elo_points`, `ratio`). |
| [`range`](#range) | `BMK-009` | 可选 / No | `object{min, max}` | — | 分值理论取值范围（精确十进制字符串 `min` / `max`）。<br>Theoretical score range expressed as decimal strings (`min`, `max`). |
| [`direction`](#direction) | `BMK-010` | ✅ 必填 / Yes | `enum("higher_is_better" \| "lower_is_better")` | — | 分值优劣方向：`higher_is_better`（越高越好）或 `lower_is_better`（越低越好，如 WER/延迟）。<br>Optimization direction of the metric (`higher_is_better` or `lower_is_better`). |
| [`description`](#description) | `BMK-011` | ✅ 必填 / Yes | `object{zh-CN, en}` | — | 评测基准的双语说明（含 `zh-CN` 与 `en`），概述评测内容与局限性。<br>Mandatory bilingual (`zh-CN` and `en`) description of what the benchmark measures. |
| [`sources`](#sources) | `BMK-012` | ✅ 必填 / Yes | `array<string (pattern)> (min 1)` | — | 基准论文、官方仓库或榜单首页来源列表（至少 1 项）。<br>Non-empty list of primary sources (paper, repo, official leaderboard). |
| [`homepage`](#homepage) | `BMK-013` | 可选 / No | `string (uri)` | — | 评测基准官网或排行榜主页面 HTTPS URL。<br>Official benchmark homepage or leaderboard HTTPS URL. |
| [`kind`](#kind) | `BMK-014` | 可选 / No | `enum("static_dataset" \| "dynamic_leaderboard" \| "human_preference" \| "composite_index" \| "arena")` | — | 评测类型：静态数据集、动态排行榜、人工偏好对战、综合指数或 Arena。<br>Benchmark archetype (`static_dataset`, `dynamic_leaderboard`, `human_preference`, `composite_index`, `arena`). |
| [`tags`](#tags) | `BMK-015` | 可选 / No | `array<string (pattern)>` | — | 基准分类辅助标签。<br>Supplemental taxonomy tags. |
| [`evidence`](#evidence) | `BMK-016.evidence` | 可选 / No | `record<string, string (pattern) \| string (uri) \| object{source, locator, publisher, publishedAt, …} \| array<string (pattern) \| string (uri) \| object{source, locator, publisher, publishedAt, …}> (min 1)>` | — | 按 JSON Pointer 映射的字段级证据列表，用于标明事实出处、权威等级与原文定位。<br>Field-level evidence map keyed by JSON Pointer linking specific fields to primary sources and locators. |
| [`notes`](#notes) | `BMK-017.notes` | 可选 / No | `string (pattern)` | — | 维护者备注信息，不得替代结构化事实字段。<br>Editorial maintainer note; must not replace structured fact fields. |

## 字段详细规范 / Detailed Field Reference

### `id`

- **规则编号 / Rule ID**: `BMK-001`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 评测基准规范引用 ID（`benchmark:<ns>/<id>`）。
- **English Definition**: Canonical benchmark reference ID (`benchmark:<ns>/<id>`).
- **证据与约束 / Evidence Rule**: 与目录路径 `benchmarks/<ns>/<id>/benchmark.jsonc` 保持一致。
- **修复提示 / Fix Hint**: 使用标准 `benchmark:<ns>/<id>` 格式。
- **正确示例 / Good Examples**:
  - `"benchmark:swebench/swe-bench-verified"`
  - `"benchmark:lmarena/chatbot-arena"`
- **错误示例 / Bad Examples**:
  - `"swe-bench-verified"`

### `name`

- **规则编号 / Rule ID**: `BMK-002`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 评测基准的官方公开名称。
- **English Definition**: Official public name of the benchmark or leaderboard.
- **证据与约束 / Evidence Rule**: 以基准论文或官方仓库命名为准。
- **修复提示 / Fix Hint**: 填写非空名称。
- **正确示例 / Good Examples**:
  - `"SWE-bench Verified"`
  - `"GPQA Diamond"`
- **错误示例 / Bad Examples**:
  - `""`

### `maintainer`

- **规则编号 / Rule ID**: `BMK-003`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 评测基准维护组织引用（`org:<ns>/<id>`）。
- **English Definition**: Maintaining organization reference (`org:<ns>/<id>`).
- **证据与约束 / Evidence Rule**: 用于自动区分自报成绩与基准维护方官方成绩。
- **修复提示 / Fix Hint**: 使用标准 `org:<ns>/<id>` 引用。
- **正确示例 / Good Examples**:
  - `"org:princeton-nlp/princeton-nlp"`
  - `"org:lmarena/lmarena"`
- **错误示例 / Bad Examples**:
  - `"Princeton NLP"`

### `version`

- **规则编号 / Rule ID**: `BMK-004`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 基准数据集或榜单协议版本标识（避免不同版本分数被直接横向比较）。
- **English Definition**: Benchmark dataset or protocol version string preventing cross-version score conflation.
- **证据与约束 / Evidence Rule**: 基准子集或题目更新时应显式区分版本。
- **修复提示 / Fix Hint**: 填写非空版本字符串。
- **正确示例 / Good Examples**:
  - `"verified-500"`
  - `"2025-01"`
  - `"v1.0"`
- **错误示例 / Bad Examples**:
  - `""`

### `task`

- **规则编号 / Rule ID**: `BMK-005`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **开放词表域 / Vocab Domain**: `task`
- **中文定义**: 评测核心任务域（源自开放词表 `task` 域，如 `coding`, `math`, `reasoning`, `multimodal`）。
- **English Definition**: Primary evaluated task domain from the open `task` vocabulary.
- **证据与约束 / Evidence Rule**: 与开放词表任务域保持一致。
- **修复提示 / Fix Hint**: 填写非空任务词键。
- **正确示例 / Good Examples**:
  - `"software-engineering"`
  - `"graduate-science"`
  - `"general-chat"`
- **错误示例 / Bad Examples**:
  - `""`

### `subsets`

- **规则编号 / Rule ID**: `BMK-006`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `array<object{key, name, sampleCount}>`
- **中文定义**: 基准下属子集列表（如 `diamond`、`verified`、`hard`）及样本数。
- **English Definition**: Optional list of official benchmark subsets with keys, names, and sample counts.
- **证据与约束 / Evidence Rule**: 样本数按官方论文或数据集卡片填写正整数。
- **修复提示 / Fix Hint**: 每项须含非空 `key`、`name`，可选 `sampleCount` 为正安全整数。
- **正确示例 / Good Examples**:
  - `[{ "key": "diamond", "name": "GPQA Diamond", "sampleCount": 198 }]`
- **错误示例 / Bad Examples**:
  - `[{ "key": "", "name": "Diamond", "sampleCount": -1 }]`

### `metric`

- **规则编号 / Rule ID**: `BMK-007`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **开放词表域 / Vocab Domain**: `metric`
- **中文定义**: 核心评测指标名称（源自开放词表 `metric` 域，如 `pass@1`、`accuracy`、`elo`）。
- **English Definition**: Primary evaluation metric from the open `metric` vocabulary (e.g. `pass@1`, `accuracy`, `elo`).
- **证据与约束 / Evidence Rule**: 须与官方排行榜或论文定义一致。
- **修复提示 / Fix Hint**: 填写非空指标词键。
- **正确示例 / Good Examples**:
  - `"resolved_rate"`
  - `"accuracy"`
  - `"elo"`
- **错误示例 / Bad Examples**:
  - `""`

### `unit`

- **规则编号 / Rule ID**: `BMK-008`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **开放词表域 / Vocab Domain**: `unit`
- **中文定义**: 指标数值单位（如 `percent`、`elo_points`、`ratio`、`seconds`）。
- **English Definition**: Unit of the reported score (e.g. `percent`, `elo_points`, `ratio`).
- **证据与约束 / Evidence Rule**: 避免把 `0.78` 比例与 `78` 百分比混用。
- **修复提示 / Fix Hint**: 填写非空单位字符串。
- **正确示例 / Good Examples**:
  - `"percent"`
  - `"elo_points"`
- **错误示例 / Bad Examples**:
  - `""`

### `range`

- **规则编号 / Rule ID**: `BMK-009`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `object{min, max}`
- **中文定义**: 分值理论取值范围（精确十进制字符串 `min` / `max`）。
- **English Definition**: Theoretical score range expressed as decimal strings (`min`, `max`).
- **证据与约束 / Evidence Rule**: 范围边界用十进制字符串，无上界指标（如 Elo）可省略 `max`。
- **修复提示 / Fix Hint**: 使用十进制字符串表示 `min` 与 `max`。
- **正确示例 / Good Examples**:
  - `{ "min": "0", "max": "100" }`
- **错误示例 / Bad Examples**:
  - `{ "min": 0, "max": 100 }`

### `direction`

- **规则编号 / Rule ID**: `BMK-010`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `enum("higher_is_better" | "lower_is_better")`
- **中文定义**: 分值优劣方向：`higher_is_better`（越高越好）或 `lower_is_better`（越低越好，如 WER/延迟）。
- **English Definition**: Optimization direction of the metric (`higher_is_better` or `lower_is_better`).
- **证据与约束 / Evidence Rule**: 决定排序与对比方向。
- **修复提示 / Fix Hint**: 使用 `higher_is_better` 或 `lower_is_better`。
- **正确示例 / Good Examples**:
  - `"higher_is_better"`
  - `"lower_is_better"`
- **错误示例 / Bad Examples**:
  - `"asc"`

### `description`

- **规则编号 / Rule ID**: `BMK-011`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `object{zh-CN, en}`
- **中文定义**: 评测基准的双语说明（含 `zh-CN` 与 `en`），概述评测内容与局限性。
- **English Definition**: Mandatory bilingual (`zh-CN` and `en`) description of what the benchmark measures.
- **证据与约束 / Evidence Rule**: 客观描述任务范围与版本特征。
- **修复提示 / Fix Hint**: 同时填写非空 `zh-CN` 与 `en`。
- **正确示例 / Good Examples**:
  - `{ "zh-CN": "经人工核验的 500 道真实 GitHub 仓库软件工程修复评测集。", "en": "Human-verified 500-task subset of real GitHub software engineering issues." }`
- **错误示例 / Bad Examples**:
  - `{ "en": "Coding benchmark" }`

### `sources`

- **规则编号 / Rule ID**: `BMK-012`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `array<string (pattern)> (min 1)`
- **中文定义**: 基准论文、官方仓库或榜单首页来源列表（至少 1 项）。
- **English Definition**: Non-empty list of primary sources (paper, repo, official leaderboard).
- **证据与约束 / Evidence Rule**: 至少包含 1 条一手官方资料。
- **修复提示 / Fix Hint**: 提供至少 1 个非空来源字符串。
- **正确示例 / Good Examples**:
  - `["source:benchmarks/swe-bench-verified"]`
- **错误示例 / Bad Examples**:
  - `[]`

### `homepage`

- **规则编号 / Rule ID**: `BMK-013`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (uri)`
- **中文定义**: 评测基准官网或排行榜主页面 HTTPS URL。
- **English Definition**: Official benchmark homepage or leaderboard HTTPS URL.
- **证据与约束 / Evidence Rule**: 指向官方公开主页。
- **修复提示 / Fix Hint**: 使用合法 `https://` URL。
- **正确示例 / Good Examples**:
  - `"https://www.swebench.com/"`
- **错误示例 / Bad Examples**:
  - `"http://swebench.com"`

### `kind`

- **规则编号 / Rule ID**: `BMK-014`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `enum("static_dataset" | "dynamic_leaderboard" | "human_preference" | "composite_index" | "arena")`
- **中文定义**: 评测类型：静态数据集、动态排行榜、人工偏好对战、综合指数或 Arena。
- **English Definition**: Benchmark archetype (`static_dataset`, `dynamic_leaderboard`, `human_preference`, `composite_index`, `arena`).
- **证据与约束 / Evidence Rule**: 动态排行榜需配合 `result.snapshotDate` 使用。
- **修复提示 / Fix Hint**: 选择允许的 5 个枚举值之一。
- **正确示例 / Good Examples**:
  - `"static_dataset"`
  - `"arena"`
- **错误示例 / Bad Examples**:
  - `"quiz"`

### `tags`

- **规则编号 / Rule ID**: `BMK-015`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `array<string (pattern)>`
- **中文定义**: 基准分类辅助标签。
- **English Definition**: Supplemental taxonomy tags.
- **证据与约束 / Evidence Rule**: 与基准任务特征一致。
- **修复提示 / Fix Hint**: 使用非空字符串数组。
- **正确示例 / Good Examples**:
  - `["agentic", "python"]`
- **错误示例 / Bad Examples**:
  - `[""]`

### `evidence`

- **规则编号 / Rule ID**: `BMK-016.evidence`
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

- **规则编号 / Rule ID**: `BMK-017.notes`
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
