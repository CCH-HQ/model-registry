# 公开模型（Model） / Public AI Model (`model`)

<!-- GENERATED FILE — DO NOT EDIT MANUALLY. Run `bun run fields:gen` to update. -->

- **Schema ID / 模式标识**: `model`
- **Canonical Path / 标准路径**: `models/<ns>/<id>/model.jsonc`
- **JSON Schema Draft 2020-12**: [`editor/model.schema.json`](../../editor/model.schema.json)
- **中文说明**: 公开 AI 模型权威记录，支持全模型类型（文本/多模态/向量/生图/视频/语音/重排等）、锁版本继承、社区派生与双语介绍。
- **English Summary**: Canonical public AI model record supporting all AI model modalities, pinned predecessor inheritance, community derivation, and bilingual copy.

## 顶层字段速查 / Top-Level Field Summary

| 字段 / Field | 规则号 / Rule | 必填 / Required | 类型 / Type | 词表或单位 / Vocab & Unit | 中文 / English |
| --- | --- | :---: | --- | --- | --- |
| [`name`](#name) | `MOD-001` | ✅ 必填 / Yes | `string (pattern)` | — | 模型的官方公开名称（非特定服务商的 API 调用 ID）。<br>Official public model name (distinct from provider-specific API call IDs). |
| [`family`](#family) | `MOD-002` | ✅ 必填 / Yes | `string (pattern)` | — | 所属产品家族引用（`family:<ns>/<id>`）。<br>Owning product family reference (`family:<ns>/<id>`). |
| [`publisher`](#publisher) | `MOD-003` | 可选 / No | `string (pattern)` | — | 模型发布方组织引用（当与所属家族发布方不同或为联合发布/社区派生时显式填写）。<br>Publishing organization reference (`org:<ns>/<id>`), especially when distinct from the family publisher. |
| [`revision`](#revision) | `MOD-004` | 可选 / No | `string (pattern)` | — | 本模型记录的版本标识符，供子模型在 `inherits.revision` 中显式锁定依赖。<br>Revision identifier of this model record, pinned by downstream models via `inherits.revision`. |
| [`tasks`](#tasks) | `MOD-005` | 可选 / No | `array<string (pattern)> (min 1)` | `vocab:task` | 模型任务类型列表（源自开放词表 `task` 域，支持文本生成、向量、生图、生视频、ASR、TTS、重排等）。<br>Task categories from the open `task` vocabulary (chat, embedding, image-generation, video, asr, tts, rerank, etc.). |
| [`positioning`](#positioning) | `MOD-006` | 可选 / No | `array<string (pattern)>` | `vocab:positioning` | 模型在家族中的定位标签（如旗舰、轻量、实时语音、代码专精）。<br>Positioning tags within its family (e.g. flagship, mini, realtime, coding). |
| [`stage`](#stage) | `MOD-007` | 可选 / No | `enum("ga" \| "preview" \| "experimental" \| "research" \| "open_weights_only")` | — | 模型当前发布阶段（`ga`, `preview`, `experimental`, `research`, `open_weights_only`）。退役状态由 `event` 记录。<br>Current release maturity stage (`ga`, `preview`, `experimental`, `research`, `open_weights_only`); retirements live in `event`. |
| [`release`](#release) | `MOD-008` | ✅ 必填 / Yes | `object{date, dateStatus, source, sourceKind, …}` | — | 首次公开发布信息对象，包含保留原始精度的发布时间、一手来源及可选早期预告信号。<br>Initial public release metadata with original-precision timestamp, primary source, and optional earlier signals. |
| [`inherits`](#inherits) | `MOD-009` | 可选 / No | `object{from, revision, fields, priority} \| array<object{from, revision, fields, priority}> (min 1) \| object{predecessors, fieldPriority}` | — | 显式锁版本的前代能力继承声明（支持单前代、多前代数组或带字段优先级的对象）。<br>Pinned predecessor capability inheritance declaration (single predecessor, array, or field-priority object). |
| [`derivedFrom`](#derivedfrom) | `MOD-010` | 可选 / No | `array<object{baseModel, method, author, modelCard, …}> (min 1)` | — | 社区微调、量化、合并或蒸馏模型的上游底座与来源声明（与官方前代 `inherits` 明确区分）。<br>Community fine-tune, quantization, merge, or distillation provenance (distinct from official `inherits`). |
| [`architecture`](#architecture) | `MOD-011` | 可选 / No | `object{kind, openWeights, license, weightsUrl, …}` | — | 模型架构与开放权重信息（架构类型、是否开源权重、许可证、参数规模、知识截止时间）。<br>Model architecture, open-weights status, license, parameter counts, and knowledge cutoff. |
| [`limits`](#limits) | `MOD-012` | 可选 / No | `object{contextWindow, maxInputTokens, maxOutputTokens, thinkingIncludedInOutput, …}` | — | 与任务匹配的容量与规格上限（上下文窗口、最大输出、向量维度、分辨率、时长、采样率等）。<br>Task-appropriate specification limits (token windows, embedding dimensions, resolutions, durations, sample rates, etc.). |
| [`modalities`](#modalities) | `MOD-013` | 可选 / No | `object{input, output, inputFormats, outputFormats, …}` | `vocab:modality` | 输入/输出模态、文件格式及显式摄取路径分类（原生直读 / 服务端 OCR / 文件抽取 / 客户端转换）。<br>Input/output modalities, formats, and explicit ingestion path classification (native vs OCR/extraction). |
| [`reasoning`](#reasoning) | `MOD-014` | 可选 / No | `object{supported, toggleable, defaultEffort, effortLevels, …}` | — | 思考/推理能力配置，区分支持开关、默认档位、可选档位与别名映射。<br>Reasoning/thinking configuration separating toggle support, effort levels, aliases, and output budget inclusion. |
| [`features`](#features) | `MOD-015` | 可选 / No | `record<string, boolean \| literal("unknown") \| object{state, conditions, limits, scope, …}>` | `vocab:feature` | 模型能力特性映射（键源自开放词表 `feature` 域；值为布尔、`unknown` 或带说明的结构化条目）。<br>Model capability map keyed by open `feature` vocabulary terms (`true`, `false`, `unknown`, or structured entry). |
| [`parameters`](#parameters) | `MOD-016` | 可选 / No | `record<string, object{behavior, mappedTo, defaultValue, when, …}>` | — | API 请求参数行为矩阵（显式区分生效 `effective`、静默忽略 `ignored`、报错拒绝 `rejected`、重映射 `remapped`）。<br>Parameter runtime behavior map separating `effective`, `ignored`, `rejected`, `remapped`, and `unknown`. |
| [`safetyEvaluations`](#safetyevaluations) | `MOD-017` | 可选 / No | `array<object{framework, version, domain, rating, …}>` | — | 按官方安全框架（ASL、Preparedness 等）记录的模型安全等级评估。<br>Structured safety framework evaluations (e.g. ASL, Preparedness) with version, domain, rating, and source. |
| [`setPatches`](#setpatches) | `MOD-018` | 可选 / No | `record<string, object{add, remove, replace}>` | — | 继承前代集合字段时的显式差量补丁（`add` / `remove` / `replace`），避免静默覆盖。<br>Explicit set-level diff patches (`add`, `remove`, `replace`) applied when inheriting collection fields. |
| [`snapshots`](#snapshots) | `MOD-019` | 可选 / No | `record<string, object{officialName, revision, releasedAt, source, …}>` | — | 归属于本公开模型的固定日期快照/权重小版本（内联形式），不额外虚增公开模型数量。<br>Inline map of dated snapshots or weight drops owned by this public model without inflating model counts. |
| [`description`](#description) | `MOD-020` | ✅ 必填 / Yes | `object{zh-CN, en}` | — | 面向读者的中英双语模型介绍（必须同时含 `zh-CN` 与 `en`，遵循 7 项信息清单与客观中立写法）。<br>Mandatory bilingual (`zh-CN` and `en`) model summary following the 7-item editorial checklist and neutral tone. |
| [`descriptionBasis`](#descriptionbasis) | `MOD-021` | 可选 / No | `record<string, object{factPaths, revision, factFingerprint, reviewedAt, …}>` | — | 双语介绍的事实依赖指针与指纹清单，用于自动检测底层事实变动后介绍是否陈旧，并记录清单缺项理由。<br>Fact-dependency JSON pointers, fingerprint, and editorial checklist audit metadata for `description` freshness checks. |
| [`docsUrl`](#docsurl) | `MOD-022` | 可选 / No | `string (uri)` | — | 模型官方说明页或模型卡 HTTPS URL。<br>Official model documentation or model card HTTPS URL. |
| [`tags`](#tags) | `MOD-023` | 可选 / No | `array<string (pattern)>` | — | 面向检索的开放辅助标签数组。<br>Supplemental search/classification tags. |
| [`sources`](#sources) | `MOD-024.sources` | 可选 / No | `array<string (pattern) \| string (uri)>` | — | 支撑本实体记录的一手来源列表（推荐引用 `source:<ns>/<key>`，也可填完整 HTTPS URL）。<br>Primary source references supporting this record (`source:<ns>/<key>` preferred, or direct HTTPS URLs). |
| [`evidence`](#evidence) | `MOD-025.evidence` | 可选 / No | `record<string, string (pattern) \| string (uri) \| object{source, locator, publisher, publishedAt, …} \| array<string (pattern) \| string (uri) \| object{source, locator, publisher, publishedAt, …}> (min 1)>` | — | 按 JSON Pointer 映射的字段级证据列表，用于标明事实出处、权威等级、原文摘录或定位器。<br>Field-level evidence map keyed by JSON Pointer, linking individual facts to sources, authority levels, and locators. |
| [`notes`](#notes) | `MOD-026.notes` | 可选 / No | `string (pattern)` | — | 维护者补充备注，用于记录边界说明或上下文，不得替代结构化事实字段。<br>Maintainer editorial note for contextual caveats; must not replace structured fact fields. |

## 字段详细规范 / Detailed Field Reference

### `name`

- **规则编号 / Rule ID**: `MOD-001`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 模型的官方公开名称（非特定服务商的 API 调用 ID）。
- **English Definition**: Official public model name (distinct from provider-specific API call IDs).
- **证据与约束 / Evidence Rule**: 以发布方模型卡或发布公告中的正式名称为准。
- **修复提示 / Fix Hint**: 填写非空官方公开模型名。
- **正确示例 / Good Examples**:
  - `"Claude Sonnet 4.6"`
  - `"DeepSeek-V3.2"`
  - `"text-embedding-3-large"`
- **错误示例 / Bad Examples**:
  - `""`

### `family`

- **规则编号 / Rule ID**: `MOD-002`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 所属产品家族引用（`family:<ns>/<id>`）。
- **English Definition**: Owning product family reference (`family:<ns>/<id>`).
- **证据与约束 / Evidence Rule**: 必须指向已存在的家族实体。
- **修复提示 / Fix Hint**: 使用标准 `family:<ns>/<id>` 引用格式。
- **正确示例 / Good Examples**:
  - `"family:deepseek/deepseek-v"`
- **错误示例 / Bad Examples**:
  - `"deepseek-v"`

### `publisher`

- **规则编号 / Rule ID**: `MOD-003`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 模型发布方组织引用（当与所属家族发布方不同或为联合发布/社区派生时显式填写）。
- **English Definition**: Publishing organization reference (`org:<ns>/<id>`), especially when distinct from the family publisher.
- **证据与约束 / Evidence Rule**: 应与模型卡署名主体一致。
- **修复提示 / Fix Hint**: 填写标准 `org:<ns>/<id>` 引用。
- **正确示例 / Good Examples**:
  - `"org:deepseek/deepseek"`
- **错误示例 / Bad Examples**:
  - `"deepseek"`

### `revision`

- **规则编号 / Rule ID**: `MOD-004`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 本模型记录的版本标识符，供子模型在 `inherits.revision` 中显式锁定依赖。
- **English Definition**: Revision identifier of this model record, pinned by downstream models via `inherits.revision`.
- **证据与约束 / Evidence Rule**: 任何被其他模型锁定的事实变更应递增 `revision`。
- **修复提示 / Fix Hint**: 填写非空修订号字符串。
- **正确示例 / Good Examples**:
  - `"2026-04-01.1"`
  - `"r3"`
- **错误示例 / Bad Examples**:
  - `""`

### `tasks`

- **规则编号 / Rule ID**: `MOD-005`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `array<string (pattern)> (min 1)`
- **开放词表域 / Vocab Domain**: `task`
- **中文定义**: 模型任务类型列表（源自开放词表 `task` 域，支持文本生成、向量、生图、生视频、ASR、TTS、重排等）。
- **English Definition**: Task categories from the open `task` vocabulary (chat, embedding, image-generation, video, asr, tts, rerank, etc.).
- **证据与约束 / Evidence Rule**: 按官方宣称的主要用途分类，不强迫非文本模型套用对话属性。
- **修复提示 / Fix Hint**: 提供至少 1 个非空任务词键。
- **正确示例 / Good Examples**:
  - `["chat", "reasoning"]`
  - `["embedding"]`
  - `["image-generation"]`
- **错误示例 / Bad Examples**:
  - `[]`

### `positioning`

- **规则编号 / Rule ID**: `MOD-006`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `array<string (pattern)>`
- **开放词表域 / Vocab Domain**: `positioning`
- **中文定义**: 模型在家族中的定位标签（如旗舰、轻量、实时语音、代码专精）。
- **English Definition**: Positioning tags within its family (e.g. flagship, mini, realtime, coding).
- **证据与约束 / Evidence Rule**: 应忠实对应官方产品层级定位。
- **修复提示 / Fix Hint**: 提供非空字符串数组。
- **正确示例 / Good Examples**:
  - `["flagship", "coding"]`
- **错误示例 / Bad Examples**:
  - `[""]`

### `stage`

- **规则编号 / Rule ID**: `MOD-007`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `enum("ga" | "preview" | "experimental" | "research" | "open_weights_only")`
- **中文定义**: 模型当前发布阶段（`ga`, `preview`, `experimental`, `research`, `open_weights_only`）。退役状态由 `event` 记录。
- **English Definition**: Current release maturity stage (`ga`, `preview`, `experimental`, `research`, `open_weights_only`); retirements live in `event`.
- **证据与约束 / Evidence Rule**: 废弃或退役必须写入 `event` 文件以保留作用域与软硬日期，不得只改此字段。
- **修复提示 / Fix Hint**: 使用允许的阶段枚举值之一。
- **正确示例 / Good Examples**:
  - `"ga"`
  - `"preview"`
  - `"open_weights_only"`
- **错误示例 / Bad Examples**:
  - `"deprecated"`
  - `"retired"`

### `release`

- **规则编号 / Rule ID**: `MOD-008`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `object{date, dateStatus, source, sourceKind, …}`
- **中文定义**: 首次公开发布信息对象，包含保留原始精度的发布时间、一手来源及可选早期预告信号。
- **English Definition**: Initial public release metadata with original-precision timestamp, primary source, and optional earlier signals.
- **证据与约束 / Evidence Rule**: 禁止凭空补 `00:00:00Z` 或猜测日期；确无确切日期时使用 `dateStatus: "pending"`。
- **修复提示 / Fix Hint**: 提供 `source` 以及 `date`（或 `dateStatus: "pending"`）。
- **正确示例 / Good Examples**:
  - `{ "date": "2025-12-01", "source": "source:deepseek/v3-2-release", "sourceKind": "official_blog" }`
- **错误示例 / Bad Examples**:
  - `{ "date": "2025-12-01T00:00:00Z" }`

### `inherits`

- **规则编号 / Rule ID**: `MOD-009`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `object{from, revision, fields, priority} | array<object{from, revision, fields, priority}> (min 1) | object{predecessors, fieldPriority}`
- **中文定义**: 显式锁版本的前代能力继承声明（支持单前代、多前代数组或带字段优先级的对象）。
- **English Definition**: Pinned predecessor capability inheritance declaration (single predecessor, array, or field-priority object).
- **证据与约束 / Evidence Rule**: 任何继承必须显式锁定 `revision`，防止修改旧模型静默污染新模型。
- **修复提示 / Fix Hint**: 为每个前代同时提供 `from`（`model:` 引用）和 `revision`。
- **正确示例 / Good Examples**:
  - `{ "from": "model:anthropic/claude-sonnet-4", "revision": "2026-01-01.1" }`
- **错误示例 / Bad Examples**:
  - `{ "from": "model:anthropic/claude-sonnet-4" }`

### `derivedFrom`

- **规则编号 / Rule ID**: `MOD-010`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `array<object{baseModel, method, author, modelCard, …}> (min 1)`
- **中文定义**: 社区微调、量化、合并或蒸馏模型的上游底座与来源声明（与官方前代 `inherits` 明确区分）。
- **English Definition**: Community fine-tune, quantization, merge, or distillation provenance (distinct from official `inherits`).
- **证据与约束 / Evidence Rule**: 社区派生模型必须标注 `baseModel`、`method`、`modelCard`（HTTPS）与 `license`。
- **修复提示 / Fix Hint**: 补全必填键并使用合法 `model:` 引用和 `https://` 模型卡地址。
- **正确示例 / Good Examples**:
  - `[{ "baseModel": "model:deepseek/deepseek-r1", "method": "distillation", "modelCard": "https://huggingface.co/example/card", "license": "MIT" }]`
- **错误示例 / Bad Examples**:
  - `[{ "baseModel": "deepseek-r1", "method": "finetune" }]`

### `architecture`

- **规则编号 / Rule ID**: `MOD-011`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `object{kind, openWeights, license, weightsUrl, …}`
- **中文定义**: 模型架构与开放权重信息（架构类型、是否开源权重、许可证、参数规模、知识截止时间）。
- **English Definition**: Model architecture, open-weights status, license, parameter counts, and knowledge cutoff.
- **证据与约束 / Evidence Rule**: 参数量若官方仅公布约数，保留 `raw` 字符串而不伪造精确个位数。
- **修复提示 / Fix Hint**: `openWeights` 使用布尔值或 `"unknown"`；参数量写入 `raw` 字符串。
- **正确示例 / Good Examples**:
  - `{ "kind": "moe", "openWeights": true, "license": "MIT", "parameters": { "total": { "raw": "671B" }, "activePerToken": { "raw": "37B" } }, "knowledgeCutoff": "2025-07" }`
- **错误示例 / Bad Examples**:
  - `{ "openWeights": "yes" }`

### `limits`

- **规则编号 / Rule ID**: `MOD-012`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `object{contextWindow, maxInputTokens, maxOutputTokens, thinkingIncludedInOutput, …}`
- **中文定义**: 与任务匹配的容量与规格上限（上下文窗口、最大输出、向量维度、分辨率、时长、采样率等）。
- **English Definition**: Task-appropriate specification limits (token windows, embedding dimensions, resolutions, durations, sample rates, etc.).
- **证据与约束 / Evidence Rule**: 非文本模型不要填无意义的 `contextWindow`；官方只写 `1M` 时可用 `{ "raw": "1M" }` 保留原口径。
- **修复提示 / Fix Hint**: 整数上限使用安全正整数，或 `{ raw, exact?, unit?, approximate? }` 对象。
- **正确示例 / Good Examples**:
  - `{ "contextWindow": 200000, "maxOutputTokens": 64000, "thinkingIncludedInOutput": true }`
  - `{ "embeddingDimensions": [256, 1024, 3072], "defaultEmbeddingDimension": 3072 }`
- **错误示例 / Bad Examples**:
  - `{ "contextWindow": 128000.5 }`

### `modalities`

- **规则编号 / Rule ID**: `MOD-013`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `object{input, output, inputFormats, outputFormats, …}`
- **开放词表域 / Vocab Domain**: `modality`
- **中文定义**: 输入/输出模态、文件格式及显式摄取路径分类（原生直读 / 服务端 OCR / 文件抽取 / 客户端转换）。
- **English Definition**: Input/output modalities, formats, and explicit ingestion path classification (native vs OCR/extraction).
- **证据与约束 / Evidence Rule**: 不得将服务端转文本/OCR 混同为模型原生模态理解。
- **修复提示 / Fix Hint**: `ingestionPaths` 值必须为 `native`、`server_ocr`、`file_extraction`、`client_conversion` 或 `unknown`。
- **正确示例 / Good Examples**:
  - `{ "input": ["text", "image", "pdf"], "output": ["text"], "ingestionPaths": { "pdf": "native" } }`
- **错误示例 / Bad Examples**:
  - `{ "ingestionPaths": { "pdf": "magic" } }`

### `reasoning`

- **规则编号 / Rule ID**: `MOD-014`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `object{supported, toggleable, defaultEffort, effortLevels, …}`
- **中文定义**: 思考/推理能力配置，区分支持开关、默认档位、可选档位与别名映射。
- **English Definition**: Reasoning/thinking configuration separating toggle support, effort levels, aliases, and output budget inclusion.
- **证据与约束 / Evidence Rule**: 不同厂商档位名称保持原名并在 `effortAliases` 中说明映射关系。
- **修复提示 / Fix Hint**: 布尔开关字段仅接受 `true`、`false` 或 `"unknown"`。
- **正确示例 / Good Examples**:
  - `{ "supported": true, "toggleable": true, "effortLevels": ["low", "medium", "high"], "thinkingIncludedInOutput": true }`
- **错误示例 / Bad Examples**:
  - `{ "supported": "always" }`

### `features`

- **规则编号 / Rule ID**: `MOD-015`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `record<string, boolean | literal("unknown") | object{state, conditions, limits, scope, …}>`
- **开放词表域 / Vocab Domain**: `feature`
- **中文定义**: 模型能力特性映射（键源自开放词表 `feature` 域；值为布尔、`unknown` 或带说明的结构化条目）。
- **English Definition**: Model capability map keyed by open `feature` vocabulary terms (`true`, `false`, `unknown`, or structured entry).
- **证据与约束 / Evidence Rule**: 不得将未知能力默认为 `false`；无法确认时显式标为 `"unknown"`。
- **修复提示 / Fix Hint**: 使用 `true`、`false`、`"unknown"` 或 `{ value, scope?, note?, source? }`。
- **正确示例 / Good Examples**:
  - `{ "tool_calling": true, "structured_outputs": true, "prompt_caching": { "value": true, "note": "Implicit and explicit caching" } }`
- **错误示例 / Bad Examples**:
  - `{ "tool_calling": "yes" }`

### `parameters`

- **规则编号 / Rule ID**: `MOD-016`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `record<string, object{behavior, mappedTo, defaultValue, when, …}>`
- **中文定义**: API 请求参数行为矩阵（显式区分生效 `effective`、静默忽略 `ignored`、报错拒绝 `rejected`、重映射 `remapped`）。
- **English Definition**: Parameter runtime behavior map separating `effective`, `ignored`, `rejected`, `remapped`, and `unknown`.
- **证据与约束 / Evidence Rule**: 推理模型禁用或忽略采样参数时必须如实记录，避免下游调用出错。
- **修复提示 / Fix Hint**: 每个参数条目必须包含 `behavior` 枚举值。
- **正确示例 / Good Examples**:
  - `{ "temperature": { "behavior": "ignored", "when": "reasoning enabled", "note": "Fixed by model in thinking mode" } }`
- **错误示例 / Bad Examples**:
  - `{ "temperature": false }`

### `safetyEvaluations`

- **规则编号 / Rule ID**: `MOD-017`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `array<object{framework, version, domain, rating, …}>`
- **中文定义**: 按官方安全框架（ASL、Preparedness 等）记录的模型安全等级评估。
- **English Definition**: Structured safety framework evaluations (e.g. ASL, Preparedness) with version, domain, rating, and source.
- **证据与约束 / Evidence Rule**: 必须完整记录框架版本、领域、评级与来源，不得简化为单一安全布尔值。
- **修复提示 / Fix Hint**: 补齐 `framework`, `version`, `domain`, `rating`, `evaluator`, `source`。
- **正确示例 / Good Examples**:
  - `[{ "framework": "Anthropic RSP", "version": "2.0", "domain": "cbrn", "rating": "ASL-3", "evaluator": "org:anthropic/anthropic", "source": "source:anthropic/system-card" }]`
- **错误示例 / Bad Examples**:
  - `[{ "framework": "RSP", "rating": "safe" }]`

### `setPatches`

- **规则编号 / Rule ID**: `MOD-018`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `record<string, object{add, remove, replace}>`
- **中文定义**: 继承前代集合字段时的显式差量补丁（`add` / `remove` / `replace`），避免静默覆盖。
- **English Definition**: Explicit set-level diff patches (`add`, `remove`, `replace`) applied when inheriting collection fields.
- **证据与约束 / Evidence Rule**: `replace` 不得与 `add`/`remove` 同用，且每个补丁至少包含一种操作。
- **修复提示 / Fix Hint**: 仅使用 `{ add, remove }` 或单独使用 `{ replace }`。
- **正确示例 / Good Examples**:
  - `{ "tasks": { "add": ["computer-use"] } }`
- **错误示例 / Bad Examples**:
  - `{ "tasks": { "replace": ["chat"], "add": ["code"] } }`

### `snapshots`

- **规则编号 / Rule ID**: `MOD-019`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `record<string, object{officialName, revision, releasedAt, source, …}>`
- **中文定义**: 归属于本公开模型的固定日期快照/权重小版本（内联形式），不额外虚增公开模型数量。
- **English Definition**: Inline map of dated snapshots or weight drops owned by this public model without inflating model counts.
- **证据与约束 / Evidence Rule**: 每个快照须提供真实发布时间与一手来源。
- **修复提示 / Fix Hint**: 快照条目须包含合法 `releasedAt` 与 `source`。
- **正确示例 / Good Examples**:
  - `{ "2025-12-01": { "releasedAt": "2025-12-01", "source": "source:deepseek/v3-2-release" } }`
- **错误示例 / Bad Examples**:
  - `{ "latest": { "releasedAt": "soon" } }`

### `description`

- **规则编号 / Rule ID**: `MOD-020`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `object{zh-CN, en}`
- **中文定义**: 面向读者的中英双语模型介绍（必须同时含 `zh-CN` 与 `en`，遵循 7 项信息清单与客观中立写法）。
- **English Definition**: Mandatory bilingual (`zh-CN` and `en`) model summary following the 7-item editorial checklist and neutral tone.
- **证据与约束 / Evidence Rule**: 事实须来自本文件或关联文件；禁用绝对化营销词，且配套 `descriptionBasis` 做陈旧度校验。
- **修复提示 / Fix Hint**: 同时填写非空 `zh-CN` 与 `en` 客观描述。
- **正确示例 / Good Examples**:
  - `{ "zh-CN": "DeepSeek-V3.2 是 DeepSeek 发布的通用混合专家模型，在长上下文与代码推理任务上相对前代提升明显。", "en": "DeepSeek-V3.2 is DeepSeek’s general-purpose MoE model delivering stronger long-context and coding performance over its predecessor." }`
- **错误示例 / Bad Examples**:
  - `{ "en": "The best revolutionary AI model ever!" }`

### `descriptionBasis`

- **规则编号 / Rule ID**: `MOD-021`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `record<string, object{factPaths, revision, factFingerprint, reviewedAt, …}>`
- **中文定义**: 双语介绍的事实依赖指针与指纹清单，用于自动检测底层事实变动后介绍是否陈旧，并记录清单缺项理由。
- **English Definition**: Fact-dependency JSON pointers, fingerprint, and editorial checklist audit metadata for `description` freshness checks.
- **证据与约束 / Evidence Rule**: 每条依赖路径必须是以 `/` 开头的 JSON Pointer，缺失 7 项清单条目时在 `omittedChecklistItems` 说明原因。
- **修复提示 / Fix Hint**: 提供至少 1 个 `/...` 指针路径和非空 `factFingerprint`。
- **正确示例 / Good Examples**:
  - `{ "zh-CN": { "factPaths": ["/name", "/family", "/limits/contextWindow"], "factFingerprint": "sha256:abc123", "reviewedAt": "2026-04-01" } }`
- **错误示例 / Bad Examples**:
  - `{ "zh-CN": { "factPaths": [] } }`

### `docsUrl`

- **规则编号 / Rule ID**: `MOD-022`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (uri)`
- **中文定义**: 模型官方说明页或模型卡 HTTPS URL。
- **English Definition**: Official model documentation or model card HTTPS URL.
- **证据与约束 / Evidence Rule**: 应指向官方模型介绍页或技术报告。
- **修复提示 / Fix Hint**: 使用合法的 `https://` URL。
- **正确示例 / Good Examples**:
  - `"https://platform.openai.com/docs/models/gpt-5"`
- **错误示例 / Bad Examples**:
  - `"http://platform.openai.com/docs"`

### `tags`

- **规则编号 / Rule ID**: `MOD-023`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `array<string (pattern)>`
- **中文定义**: 面向检索的开放辅助标签数组。
- **English Definition**: Supplemental search/classification tags.
- **证据与约束 / Evidence Rule**: 标签需与模型已核实事实一致。
- **修复提示 / Fix Hint**: 确保每项为非空字符串。
- **正确示例 / Good Examples**:
  - `["moe", "long-context"]`
- **错误示例 / Bad Examples**:
  - `[""]`

### `sources`

- **规则编号 / Rule ID**: `MOD-024.sources`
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

- **规则编号 / Rule ID**: `MOD-025.evidence`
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

- **规则编号 / Rule ID**: `MOD-026.notes`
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

### `release.date`

- **规则编号 / Rule ID**: `MOD-008a`
- **是否必填 / Required**: 可选 / Optional
- **中文定义**: 首次发布时间，按原始精度存储（`YYYY`、`YYYY-MM`、`YYYY-MM-DD` 或带时区偏移的完整 ISO 8601 时间）。
- **English Definition**: Release timestamp preserving exact original precision (`YYYY`, `YYYY-MM`, `YYYY-MM-DD`, or ISO-8601 datetime with offset).
- **证据与约束 / Evidence Rule**: 不得删去原始时区，也不得给仅有日期的公告补零点时刻。
- **修复提示 / Fix Hint**: 改用合法的 ISO 日期或带偏移量（`Z` 或 `±HH:MM`）的 ISO 时间戳。
- **正确示例 / Good Examples**:
  - `"2026-03-15"`
  - `"2026-03-15T10:00:00-07:00"`
  - `"2025-05"`
- **错误示例 / Bad Examples**:
  - `"2026-03-15T10:00:00"`
  - `"March 15, 2026"`

### `inherits.from`

- **规则编号 / Rule ID**: `MOD-009a`
- **是否必填 / Required**: 必填 / Required
- **中文定义**: 被继承前代模型的规范引用（`model:<ns>/<id>`）。
- **English Definition**: Canonical model reference (`model:<ns>/<id>`) of the pinned predecessor.
- **证据与约束 / Evidence Rule**: 前代模型必须存在于注册表且无继承环。
- **修复提示 / Fix Hint**: 使用标准 `model:<ns>/<id>` 格式。
- **正确示例 / Good Examples**:
  - `"model:openai/gpt-4.1"`
- **错误示例 / Bad Examples**:
  - `"gpt-4.1"`

### `limits.contextWindow`

- **规则编号 / Rule ID**: `MOD-012a`
- **是否必填 / Required**: 可选 / Optional
- **计量单位 / Unit**: `token`
- **中文定义**: 模型总上下文窗口上限（安全正整数，或保留官方原始标注如 `"1M"` 的对象）。
- **English Definition**: Maximum total context window (safe positive integer or `{ raw, exact?, approximate? }` preserving vendor notation).
- **证据与约束 / Evidence Rule**: 1M 究竟是 1,000,000 还是 1,048,576 未核实时仅写 `raw: "1M"`。
- **修复提示 / Fix Hint**: 使用正安全整数或 `{ raw: "1M" }` 对象。
- **正确示例 / Good Examples**:
  - `200000`
  - `{ "raw": "1M", "exact": 1000000 }`
- **错误示例 / Bad Examples**:
  - `"200k"`
  - `-1`

### `modalities.ingestionPaths`

- **规则编号 / Rule ID**: `MOD-013a`
- **是否必填 / Required**: 可选 / Optional
- **中文定义**: 按格式标明模型处理输入文件的真实路径（区分原生理解与外挂 OCR/文本抽取）。
- **English Definition**: Per-format mapping distinguishing native model ingestion from server OCR or client conversion.
- **证据与约束 / Evidence Rule**: 需以官方文档说明为准；未披露时填 `unknown`。
- **修复提示 / Fix Hint**: 使用规定的 5 个枚举值之一。
- **正确示例 / Good Examples**:
  - `{ "pdf": "native", "docx": "file_extraction" }`
- **错误示例 / Bad Examples**:
  - `{ "pdf": true }`
