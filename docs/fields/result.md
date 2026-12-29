# 评测成绩（Result） / Benchmark Result (`result`)

<!-- GENERATED FILE — DO NOT EDIT MANUALLY. Run `bun run fields:gen` to update. -->

- **Schema ID / 模式标识**: `result`
- **Canonical Path / 标准路径**: `benchmarks/<ns>/<id>/results/<key>.jsonc`
- **JSON Schema Draft 2020-12**: [`editor/result.schema.json`](../../editor/result.schema.json)
- **中文说明**: 记录单条评测分数或排行榜快照，强制区分自报/独立第三方/维护方成绩并完整留存评测配置与可比性边界。
- **English Summary**: Single evaluation score or leaderboard snapshot enforcing executor/reporter separation, full eval config, and comparability boundaries.

## 顶层字段速查 / Top-Level Field Summary

| 字段 / Field | 规则号 / Rule | 必填 / Required | 类型 / Type | 词表或单位 / Vocab & Unit | 中文 / English |
| --- | --- | :---: | --- | --- | --- |
| [`benchmark`](#benchmark) | `RST-001` | ✅ 必填 / Yes | `string (pattern)` | — | 关联的评测基准引用（`benchmark:<ns>/<id>`）。<br>Referenced benchmark definition (`benchmark:<ns>/<id>`). |
| [`subset`](#subset) | `RST-002` | 可选 / No | `string (pattern)` | — | 评测具体子集键名（对应 `benchmark.subsets[].key`）。<br>Benchmark subset key matching `benchmark.subsets[].key`. |
| [`resultKind`](#resultkind) | `RST-003` | ✅ 必填 / Yes | `enum("benchmark_score" \| "leaderboard_rank" \| "human_preference_rating" \| "composite_index")` | — | 成绩记录形态：基准分数、榜单排名、人工偏好评分或综合指数。<br>Result archetype (`benchmark_score`, `leaderboard_rank`, `human_preference_rating`, `composite_index`). |
| [`reporterRelation`](#reporterrelation) | `RST-004` | ✅ 必填 / Yes | `enum("self_reported" \| "third_party_independent" \| "benchmark_maintainer")` | — | 报告方与被测模型发布方的利益关系：`self_reported`（自报）、`third_party_independent`（独立第三方）、`benchmark_maintainer`（基准维护方）。<br>Relationship between reporter and model publisher (`self_reported`, `third_party_independent`, `benchmark_maintainer`). |
| [`executor`](#executor) | `RST-005` | ✅ 必填 / Yes | `string (pattern)` | — | 实际运行评测代码的执行组织引用（`org:<ns>/<id>`）。<br>Organization that actually ran the evaluation (`org:<ns>/<id>`). |
| [`reporter`](#reporter) | `RST-006` | ✅ 必填 / Yes | `string (pattern)` | — | 公开披露该条分数的报告组织引用（`org:<ns>/<id>`）。<br>Organization publishing/reporting this score (`org:<ns>/<id>`). |
| [`method`](#method) | `RST-007` | ✅ 必填 / Yes | `enum("official_harness" \| "independent_reproduction" \| "arena_voting" \| "vendor_eval" \| "custom_harness" \| "unknown")` | — | 评测运行方法：官方框架、独立复现、盲测投票、厂商评测、自定义脚手架或未知。<br>Evaluation execution methodology (`official_harness`, `independent_reproduction`, `arena_voting`, `vendor_eval`, `custom_harness`, `unknown`). |
| [`batchId`](#batchid) | `RST-008` | 可选 / No | `string (pattern)` | — | 同一次评测批次 ID，用于标识同一配置/同一天跑出的可直接横向对比结果集。<br>Evaluation batch identifier grouping scores run under identical harness and settings for direct comparability. |
| [`target`](#target) | `RST-009` | ✅ 必填 / Yes | `object{model, snapshot, service, callId, …}` | — | 被测对象详情（必填 `model` 引用，推荐同时注明 `snapshot`、`service`、`callId`）。<br>Evaluated model target (required `model` ref plus optional `snapshot`, `service`, `callId`, `provider`). |
| [`evaluatedAt`](#evaluatedat) | `RST-010` | 可选 / No | `string (pattern) \| string (pattern) \| string (date) \| string (date-time)` | — | 评测实际运行日期或时间（保留原始精度）。<br>Timestamp when the evaluation was executed (original precision). |
| [`snapshotDate`](#snapshotdate) | `RST-011` | 可选 / No | `string (date)` | — | 动态排行榜的抓取快照日期（`YYYY-MM-DD`），对 Arena 等滚动榜单必填以防时间漂移。<br>Snapshot date (`YYYY-MM-DD`) for dynamic leaderboards. |
| [`observedAt`](#observedat) | `RST-012` | ✅ 必填 / Yes | `string (pattern) \| string (pattern) \| string (date) \| string (date-time)` | — | 维护者核验并收录该条分数的时间。<br>Timestamp when this result was observed and recorded. |
| [`config`](#config) | `RST-013` | ✅ 必填 / Yes | `object{thinking, effort, maxTokens, promptStrategy, …}` | — | 评测运行配置对象（是否开启思考、effort 档位、工具、采样次数、脚手架版本等）。<br>Evaluation runtime configuration (thinking toggle, effort, tools, prompt strategy, runs, harness version). |
| [`score`](#score) | `RST-014` | ✅ 必填 / Yes | `object{value, metric, unit, ciLow, …}` | — | 评测分数对象（主值 `value` 必须为十进制字符串，可选置信区间、标准差、排名、投票数、样本数）。<br>Score payload with exact decimal string `value` and optional confidence interval, rank, votes, and sample size. |
| [`leaderboardMeta`](#leaderboardmeta) | `RST-015` | 可选 / No | `object{category, rankingMethod, cutDate, provisional, …}` | — | 动态榜单附加元数据（分类、排序算法、截断日期、是否临时分等）。<br>Leaderboard-specific metadata (category, ranking method, cut date, provisional flag). |
| [`comparabilityNote`](#comparabilitynote) | `RST-016` | 可选 / No | `string (pattern)` | — | 与其他结果对比时必须注意的口径差异说明（如使用了定制 Agent 脚手架或高测试时算力）。<br>Explicit note highlighting methodology or harness differences affecting cross-model comparability. |
| [`redistribution`](#redistribution) | `RST-017` | 可选 / No | `enum("public_score_fact" \| "link_only" \| "restricted")` | — | 成绩数据再分发边界（`public_score_fact`、`link_only`、`restricted`）。<br>Redistribution permission for this score (`public_score_fact`, `link_only`, `restricted`). |
| [`source`](#source) | `RST-018` | ✅ 必填 / Yes | `string (pattern) \| string (uri)` | — | 该条分数的一手来源引用或 HTTPS 链接。<br>Primary source citation (`source:` ref or HTTPS URL) for this score. |
| [`locator`](#locator) | `RST-019` | 可选 / No | `string (pattern)` | — | 分数在来源文档中的精确位置（如表格编号、页码、章节标题）。<br>Exact locator inside the source document (e.g. Table 3, Section 4.2, p.12). |
| [`evidence`](#evidence) | `RST-020.evidence` | 可选 / No | `record<string, string (pattern) \| string (uri) \| object{source, locator, publisher, publishedAt, …} \| array<string (pattern) \| string (uri) \| object{source, locator, publisher, publishedAt, …}> (min 1)>` | — | 按 JSON Pointer 映射的字段级证据列表，用于标明事实出处、权威等级与原文定位。<br>Field-level evidence map keyed by JSON Pointer linking specific fields to primary sources and locators. |
| [`notes`](#notes) | `RST-021.notes` | 可选 / No | `string (pattern)` | — | 维护者备注信息，不得替代结构化事实字段。<br>Editorial maintainer note; must not replace structured fact fields. |

## 字段详细规范 / Detailed Field Reference

### `benchmark`

- **规则编号 / Rule ID**: `RST-001`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 关联的评测基准引用（`benchmark:<ns>/<id>`）。
- **English Definition**: Referenced benchmark definition (`benchmark:<ns>/<id>`).
- **证据与约束 / Evidence Rule**: 必须指向已存在的 `benchmark` 实体。
- **修复提示 / Fix Hint**: 使用标准 `benchmark:<ns>/<id>` 引用。
- **正确示例 / Good Examples**:
  - `"benchmark:swebench/swe-bench-verified"`
- **错误示例 / Bad Examples**:
  - `"swe-bench-verified"`

### `subset`

- **规则编号 / Rule ID**: `RST-002`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 评测具体子集键名（对应 `benchmark.subsets[].key`）。
- **English Definition**: Benchmark subset key matching `benchmark.subsets[].key`.
- **证据与约束 / Evidence Rule**: 多子集基准不可省略具体子集。
- **修复提示 / Fix Hint**: 填写非空子集键。
- **正确示例 / Good Examples**:
  - `"diamond"`
  - `"verified"`
- **错误示例 / Bad Examples**:
  - `""`

### `resultKind`

- **规则编号 / Rule ID**: `RST-003`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `enum("benchmark_score" | "leaderboard_rank" | "human_preference_rating" | "composite_index")`
- **中文定义**: 成绩记录形态：基准分数、榜单排名、人工偏好评分或综合指数。
- **English Definition**: Result archetype (`benchmark_score`, `leaderboard_rank`, `human_preference_rating`, `composite_index`).
- **证据与约束 / Evidence Rule**: 避免把 Elo 排名和静态准确率混在同一比较视图中。
- **修复提示 / Fix Hint**: 选择规定的 4 个枚举值之一。
- **正确示例 / Good Examples**:
  - `"benchmark_score"`
  - `"human_preference_rating"`
- **错误示例 / Bad Examples**:
  - `"score"`

### `reporterRelation`

- **规则编号 / Rule ID**: `RST-004`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `enum("self_reported" | "third_party_independent" | "benchmark_maintainer")`
- **中文定义**: 报告方与被测模型发布方的利益关系：`self_reported`（自报）、`third_party_independent`（独立第三方）、`benchmark_maintainer`（基准维护方）。
- **English Definition**: Relationship between reporter and model publisher (`self_reported`, `third_party_independent`, `benchmark_maintainer`).
- **证据与约束 / Evidence Rule**: 厂商发布博客中贴的自家分数必须标为 `self_reported`。
- **修复提示 / Fix Hint**: 选择 3 个允许枚举值之一。
- **正确示例 / Good Examples**:
  - `"self_reported"`
  - `"benchmark_maintainer"`
- **错误示例 / Bad Examples**:
  - `"official"`

### `executor`

- **规则编号 / Rule ID**: `RST-005`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 实际运行评测代码的执行组织引用（`org:<ns>/<id>`）。
- **English Definition**: Organization that actually ran the evaluation (`org:<ns>/<id>`).
- **证据与约束 / Evidence Rule**: 区分实际跑分方（`executor`）与转述/发布方（`reporter`）。
- **修复提示 / Fix Hint**: 使用标准 `org:<ns>/<id>` 引用。
- **正确示例 / Good Examples**:
  - `"org:anthropic/anthropic"`
  - `"org:lmarena/lmarena"`
- **错误示例 / Bad Examples**:
  - `"Anthropic"`

### `reporter`

- **规则编号 / Rule ID**: `RST-006`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 公开披露该条分数的报告组织引用（`org:<ns>/<id>`）。
- **English Definition**: Organization publishing/reporting this score (`org:<ns>/<id>`).
- **证据与约束 / Evidence Rule**: 须与 `source` 发布主体一致。
- **修复提示 / Fix Hint**: 使用标准 `org:<ns>/<id>` 引用。
- **正确示例 / Good Examples**:
  - `"org:anthropic/anthropic"`
- **错误示例 / Bad Examples**:
  - `"blog"`

### `method`

- **规则编号 / Rule ID**: `RST-007`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `enum("official_harness" | "independent_reproduction" | "arena_voting" | "vendor_eval" | "custom_harness" | "unknown")`
- **中文定义**: 评测运行方法：官方框架、独立复现、盲测投票、厂商评测、自定义脚手架或未知。
- **English Definition**: Evaluation execution methodology (`official_harness`, `independent_reproduction`, `arena_voting`, `vendor_eval`, `custom_harness`, `unknown`).
- **证据与约束 / Evidence Rule**: 不同评测脚手架结果默认不可直接对比。
- **修复提示 / Fix Hint**: 选择允许的 6 个枚举值之一。
- **正确示例 / Good Examples**:
  - `"official_harness"`
  - `"vendor_eval"`
- **错误示例 / Bad Examples**:
  - `"standard"`

### `batchId`

- **规则编号 / Rule ID**: `RST-008`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 同一次评测批次 ID，用于标识同一配置/同一天跑出的可直接横向对比结果集。
- **English Definition**: Evaluation batch identifier grouping scores run under identical harness and settings for direct comparability.
- **证据与约束 / Evidence Rule**: 仅同一论文表格或同一榜单快照共享 `batchId`。
- **修复提示 / Fix Hint**: 填写非空批次标识或省略。
- **正确示例 / Good Examples**:
  - `"anthropic-2026-02-launch-table"`
- **错误示例 / Bad Examples**:
  - `""`

### `target`

- **规则编号 / Rule ID**: `RST-009`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `object{model, snapshot, service, callId, …}`
- **中文定义**: 被测对象详情（必填 `model` 引用，推荐同时注明 `snapshot`、`service`、`callId`）。
- **English Definition**: Evaluated model target (required `model` ref plus optional `snapshot`, `service`, `callId`, `provider`).
- **证据与约束 / Evidence Rule**: 务必精确到具体模型/快照，防止不同权重版本分数混淆。
- **修复提示 / Fix Hint**: `target.model` 使用合法 `model:<ns>/<id>` 引用。
- **正确示例 / Good Examples**:
  - `{ "model": "model:anthropic/claude-sonnet-4", "snapshot": "2025-05-14" }`
- **错误示例 / Bad Examples**:
  - `{ "model": "claude-sonnet-4" }`

### `evaluatedAt`

- **规则编号 / Rule ID**: `RST-010`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern) | string (pattern) | string (date) | string (date-time)`
- **中文定义**: 评测实际运行日期或时间（保留原始精度）。
- **English Definition**: Timestamp when the evaluation was executed (original precision).
- **证据与约束 / Evidence Rule**: 仅在来源披露跑分日期时填写。
- **修复提示 / Fix Hint**: 使用合法灵活 ISO 时间戳。
- **正确示例 / Good Examples**:
  - `"2026-02-10"`
- **错误示例 / Bad Examples**:
  - `"Feb 2026"`

### `snapshotDate`

- **规则编号 / Rule ID**: `RST-011`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (date)`
- **中文定义**: 动态排行榜的抓取快照日期（`YYYY-MM-DD`），对 Arena 等滚动榜单必填以防时间漂移。
- **English Definition**: Snapshot date (`YYYY-MM-DD`) for dynamic leaderboards.
- **证据与约束 / Evidence Rule**: 动态榜单成绩必须锁定快照日期。
- **修复提示 / Fix Hint**: 使用 `YYYY-MM-DD` 日期格式。
- **正确示例 / Good Examples**:
  - `"2026-04-01"`
- **错误示例 / Bad Examples**:
  - `"2026-04"`

### `observedAt`

- **规则编号 / Rule ID**: `RST-012`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern) | string (pattern) | string (date) | string (date-time)`
- **中文定义**: 维护者核验并收录该条分数的时间。
- **English Definition**: Timestamp when this result was observed and recorded.
- **证据与约束 / Evidence Rule**: 如实记录核对日期或完整时间戳。
- **修复提示 / Fix Hint**: 使用合法灵活 ISO 时间戳。
- **正确示例 / Good Examples**:
  - `"2026-04-01"`
- **错误示例 / Bad Examples**:
  - `""`

### `config`

- **规则编号 / Rule ID**: `RST-013`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `object{thinking, effort, maxTokens, promptStrategy, …}`
- **中文定义**: 评测运行配置对象（是否开启思考、effort 档位、工具、采样次数、脚手架版本等）。
- **English Definition**: Evaluation runtime configuration (thinking toggle, effort, tools, prompt strategy, runs, harness version).
- **证据与约束 / Evidence Rule**: 思考模式与工具配置决定分数可比性，禁止隐去高预算/多采样条件。
- **修复提示 / Fix Hint**: `thinking` 使用布尔或 `"unknown"`；`temperature` 使用十进制字符串。
- **正确示例 / Good Examples**:
  - `{ "thinking": true, "effort": "high", "runs": 1, "promptStrategy": "zero-shot" }`
- **错误示例 / Bad Examples**:
  - `{ "thinking": "on", "temperature": 0.6 }`

### `score`

- **规则编号 / Rule ID**: `RST-014`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `object{value, metric, unit, ciLow, …}`
- **中文定义**: 评测分数对象（主值 `value` 必须为十进制字符串，可选置信区间、标准差、排名、投票数、样本数）。
- **English Definition**: Score payload with exact decimal string `value` and optional confidence interval, rank, votes, and sample size.
- **证据与约束 / Evidence Rule**: 严禁 JSON 浮点；保留来源公布的有效小数位。
- **修复提示 / Fix Hint**: `value`/`ciLow`/`ciHigh`/`stdDev` 均须为十进制字符串。
- **正确示例 / Good Examples**:
  - `{ "value": "74.5", "unit": "percent", "sampleSize": 500 }`
- **错误示例 / Bad Examples**:
  - `{ "value": 74.5 }`

### `leaderboardMeta`

- **规则编号 / Rule ID**: `RST-015`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `object{category, rankingMethod, cutDate, provisional, …}`
- **中文定义**: 动态榜单附加元数据（分类、排序算法、截断日期、是否临时分等）。
- **English Definition**: Leaderboard-specific metadata (category, ranking method, cut date, provisional flag).
- **证据与约束 / Evidence Rule**: 仅适用于排行榜类成绩。
- **修复提示 / Fix Hint**: `cutDate` 使用 `YYYY-MM-DD` 格式。
- **正确示例 / Good Examples**:
  - `{ "category": "overall", "provisional": false, "cutDate": "2026-03-31" }`
- **错误示例 / Bad Examples**:
  - `{ "cutDate": "March 2026" }`

### `comparabilityNote`

- **规则编号 / Rule ID**: `RST-016`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 与其他结果对比时必须注意的口径差异说明（如使用了定制 Agent 脚手架或高测试时算力）。
- **English Definition**: Explicit note highlighting methodology or harness differences affecting cross-model comparability.
- **证据与约束 / Evidence Rule**: 存在非标准设置时必须说明，防止误导对比。
- **修复提示 / Fix Hint**: 填写非空对比提示或省略。
- **正确示例 / Good Examples**:
  - `"Evaluated with custom scaffold and 64x majority voting."`
- **错误示例 / Bad Examples**:
  - `""`

### `redistribution`

- **规则编号 / Rule ID**: `RST-017`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `enum("public_score_fact" | "link_only" | "restricted")`
- **中文定义**: 成绩数据再分发边界（`public_score_fact`、`link_only`、`restricted`）。
- **English Definition**: Redistribution permission for this score (`public_score_fact`, `link_only`, `restricted`).
- **证据与约束 / Evidence Rule**: 尊重第三方评测机构条款，受限榜单仅存链接与必要摘要。
- **修复提示 / Fix Hint**: 使用 3 个允许枚举值之一。
- **正确示例 / Good Examples**:
  - `"public_score_fact"`
  - `"link_only"`
- **错误示例 / Bad Examples**:
  - `"free"`

### `source`

- **规则编号 / Rule ID**: `RST-018`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern) | string (uri)`
- **中文定义**: 该条分数的一手来源引用或 HTTPS 链接。
- **English Definition**: Primary source citation (`source:` ref or HTTPS URL) for this score.
- **证据与约束 / Evidence Rule**: 任何分数无一手来源不得入库。
- **修复提示 / Fix Hint**: 提供合法 `source:` 引用或 `https://` URL。
- **正确示例 / Good Examples**:
  - `"source:anthropic/claude-4-system-card"`
- **错误示例 / Bad Examples**:
  - `""`

### `locator`

- **规则编号 / Rule ID**: `RST-019`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 分数在来源文档中的精确位置（如表格编号、页码、章节标题）。
- **English Definition**: Exact locator inside the source document (e.g. Table 3, Section 4.2, p.12).
- **证据与约束 / Evidence Rule**: 便于审计复核长论文或系统卡中的数据。
- **修复提示 / Fix Hint**: 填写非空定位文本。
- **正确示例 / Good Examples**:
  - `"Table 2, p. 11"`
- **错误示例 / Bad Examples**:
  - `""`

### `evidence`

- **规则编号 / Rule ID**: `RST-020.evidence`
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

- **规则编号 / Rule ID**: `RST-021.notes`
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

## 关键嵌套字段 / Key Nested Fields

### `target.model`

- **规则编号 / Rule ID**: `RST-009a`
- **是否必填 / Required**: 必填 / Required
- **中文定义**: 被测公开模型的规范引用（`model:<ns>/<id>`）。
- **English Definition**: Canonical public model reference (`model:<ns>/<id>`).
- **证据与约束 / Evidence Rule**: 须指向注册表中的已有模型。
- **修复提示 / Fix Hint**: 使用标准 `model:<ns>/<id>` 引用。
- **正确示例 / Good Examples**:
  - `"model:openai/gpt-5"`
- **错误示例 / Bad Examples**:
  - `"gpt-5"`

### `config.thinking`

- **规则编号 / Rule ID**: `RST-013a`
- **是否必填 / Required**: 可选 / Optional
- **中文定义**: 评测时是否启用了模型推理/思考模式（`true`、`false` 或 `unknown`）。
- **English Definition**: Whether reasoning/thinking mode was enabled during evaluation.
- **证据与约束 / Evidence Rule**: 来源未说明时写 `"unknown"`。
- **修复提示 / Fix Hint**: 使用布尔值或 `"unknown"`。
- **正确示例 / Good Examples**:
  - `true`
  - `false`
  - `"unknown"`
- **错误示例 / Bad Examples**:
  - `"enabled"`

### `score.value`

- **规则编号 / Rule ID**: `RST-014a`
- **是否必填 / Required**: 必填 / Required
- **中文定义**: 核心评测分数的精确十进制字符串表示。
- **English Definition**: Exact decimal string representation of the primary score.
- **证据与约束 / Evidence Rule**: 不带百分号等单位字符，单位放在 `unit`。
- **修复提示 / Fix Hint**: 去掉符号并改为纯十进制字符串。
- **正确示例 / Good Examples**:
  - `"74.5"`
  - `"1382"`
  - `"0.892"`
- **错误示例 / Bad Examples**:
  - `74.5`
  - `"74.5%"`
