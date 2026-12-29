# 模型快照（Snapshot） / Model Snapshot (`snapshot`)

<!-- GENERATED FILE — DO NOT EDIT MANUALLY. Run `bun run fields:gen` to update. -->

- **Schema ID / 模式标识**: `snapshot`
- **Canonical Path / 标准路径**: `models/<ns>/<id>/snapshots/<key>.jsonc`
- **JSON Schema Draft 2020-12**: [`editor/snapshot.schema.json`](../../editor/snapshot.schema.json)
- **中文说明**: 记录单个公开模型下的固定日期版本或权重更新快照，独立文件用于变化较多的快照。
- **English Summary**: Standalone dated revision or weight drop belonging to a public model.

## 顶层字段速查 / Top-Level Field Summary

| 字段 / Field | 规则号 / Rule | 必填 / Required | 类型 / Type | 词表或单位 / Vocab & Unit | 中文 / English |
| --- | --- | :---: | --- | --- | --- |
| [`key`](#key) | `SNP-001` | ✅ 必填 / Yes | `string (pattern)` | — | 快照在所属模型内的唯一键（通常对应发布日期或官方快照标识）。<br>Unique snapshot key within its parent model (typically a release date or vendor snapshot ID). |
| [`model`](#model) | `SNP-002` | 可选 / No | `string (pattern)` | — | 所属公开模型引用（`model:<ns>/<id>`）。<br>Parent public model reference (`model:<ns>/<id>`). |
| [`officialName`](#officialname) | `SNP-003` | 可选 / No | `string (pattern)` | — | 该快照的官方完整名称（若不同于公开模型名）。<br>Official full snapshot name if distinct from the parent model name. |
| [`revision`](#revision) | `SNP-004` | 可选 / No | `string (pattern)` | — | 快照记录版本号，用于审计或被外部记录锁定。<br>Revision identifier for this snapshot record. |
| [`releasedAt`](#releasedat) | `SNP-005` | ✅ 必填 / Yes | `string (pattern) \| string (pattern) \| string (date) \| string (date-time)` | — | 快照发布时间（保留官方原始精度，不补零点）。<br>Snapshot release timestamp preserving original vendor precision. |
| [`source`](#source) | `SNP-006` | ✅ 必填 / Yes | `string (pattern) \| string (uri)` | — | 证明该快照存在与发布时间的一手来源。<br>Primary source confirming the snapshot and its release timestamp. |
| [`predecessorSnapshot`](#predecessorsnapshot) | `SNP-007` | 可选 / No | `object{snapshot, revision}` | — | 指向同模型内上一快照的锁版本链接。<br>Optional pinned link to the immediate predecessor snapshot within the same model. |
| [`changes`](#changes) | `SNP-008` | 可选 / No | `object{zh-CN, en}` | — | 相对上一快照或模型基线的双语变化摘要。<br>Bilingual summary of changes introduced by this snapshot. |
| [`description`](#description) | `SNP-009` | 可选 / No | `object{zh-CN, en}` | — | 快照专属双语说明（仅当快照特性与父模型有显著区别时填写）。<br>Optional snapshot-specific bilingual description when materially distinct from the parent model. |
| [`descriptionBasis`](#descriptionbasis) | `SNP-010` | 可选 / No | `record<string, object{factPaths, revision, factFingerprint, reviewedAt, …}>` | — | 快照双语说明的事实指针依赖与指纹。<br>Fact-dependency pointers and fingerprint for the snapshot description. |
| [`features`](#features) | `SNP-011` | 可选 / No | `record<string, boolean \| literal("unknown") \| object{state, conditions, limits, scope, …}>` | `vocab:feature` | 该快照相对父模型覆写或新增的能力特性映射。<br>Snapshot-level capability overrides relative to the parent model. |
| [`limits`](#limits) | `SNP-012` | 可选 / No | `object{contextWindow, maxInputTokens, maxOutputTokens, thinkingIncludedInOutput, …}` | — | 该快照相对父模型覆写的规格上限（如上下文或最大输出变化）。<br>Snapshot-level specification limit overrides. |
| [`modalities`](#modalities) | `SNP-013` | 可选 / No | `object{input, output, inputFormats, outputFormats, …}` | `vocab:modality` | 该快照的模态与摄取路径覆写。<br>Snapshot-level modality and ingestion path overrides. |
| [`reasoning`](#reasoning) | `SNP-014` | 可选 / No | `object{supported, toggleable, defaultEffort, effortLevels, …}` | — | 该快照的思考/推理能力覆写。<br>Snapshot-level reasoning configuration overrides. |
| [`parameters`](#parameters) | `SNP-015` | 可选 / No | `record<string, object{behavior, mappedTo, defaultValue, when, …}>` | — | 该快照的 API 参数行为覆写。<br>Snapshot-level parameter behavior overrides. |
| [`knowledgeCutoff`](#knowledgecutoff) | `SNP-016` | 可选 / No | `string (pattern) \| string (pattern) \| string (date) \| string (date-time)` | — | 该快照的知识截止时间（保留官方原始精度，如 `YYYY-MM`）。<br>Snapshot knowledge cutoff date preserving original precision (e.g. `YYYY-MM`). |
| [`evidence`](#evidence) | `SNP-017.evidence` | 可选 / No | `record<string, string (pattern) \| string (uri) \| object{source, locator, publisher, publishedAt, …} \| array<string (pattern) \| string (uri) \| object{source, locator, publisher, publishedAt, …}> (min 1)>` | — | 按 JSON Pointer 映射的字段级证据列表，用于标明事实出处、权威等级、原文摘录或定位器。<br>Field-level evidence map keyed by JSON Pointer, linking individual facts to sources, authority levels, and locators. |
| [`notes`](#notes) | `SNP-018.notes` | 可选 / No | `string (pattern)` | — | 维护者补充备注，用于记录边界说明或上下文，不得替代结构化事实字段。<br>Maintainer editorial note for contextual caveats; must not replace structured fact fields. |

## 字段详细规范 / Detailed Field Reference

### `key`

- **规则编号 / Rule ID**: `SNP-001`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 快照在所属模型内的唯一键（通常对应发布日期或官方快照标识）。
- **English Definition**: Unique snapshot key within its parent model (typically a release date or vendor snapshot ID).
- **证据与约束 / Evidence Rule**: 应与官方快照命名或发布日期对应。
- **修复提示 / Fix Hint**: 填写非空字符串键。
- **正确示例 / Good Examples**:
  - `"2025-11-20"`
  - `"0324"`
- **错误示例 / Bad Examples**:
  - `""`

### `model`

- **规则编号 / Rule ID**: `SNP-002`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 所属公开模型引用（`model:<ns>/<id>`）。
- **English Definition**: Parent public model reference (`model:<ns>/<id>`).
- **证据与约束 / Evidence Rule**: 独立快照文件建议显式声明所属模型。
- **修复提示 / Fix Hint**: 使用标准 `model:<ns>/<id>` 格式。
- **正确示例 / Good Examples**:
  - `"model:openai/gpt-4o"`
- **错误示例 / Bad Examples**:
  - `"gpt-4o"`

### `officialName`

- **规则编号 / Rule ID**: `SNP-003`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 该快照的官方完整名称（若不同于公开模型名）。
- **English Definition**: Official full snapshot name if distinct from the parent model name.
- **证据与约束 / Evidence Rule**: 按官方文档原文记录。
- **修复提示 / Fix Hint**: 填写非空字符串或省略。
- **正确示例 / Good Examples**:
  - `"gpt-4o-2024-11-20"`
- **错误示例 / Bad Examples**:
  - `""`

### `revision`

- **规则编号 / Rule ID**: `SNP-004`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 快照记录版本号，用于审计或被外部记录锁定。
- **English Definition**: Revision identifier for this snapshot record.
- **证据与约束 / Evidence Rule**: 事实修改时更新修订号。
- **修复提示 / Fix Hint**: 提供非空修订字符串。
- **正确示例 / Good Examples**:
  - `"2025-11-20.1"`
- **错误示例 / Bad Examples**:
  - `""`

### `releasedAt`

- **规则编号 / Rule ID**: `SNP-005`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern) | string (pattern) | string (date) | string (date-time)`
- **中文定义**: 快照发布时间（保留官方原始精度，不补零点）。
- **English Definition**: Snapshot release timestamp preserving original vendor precision.
- **证据与约束 / Evidence Rule**: 以官方发布日志或 API changelog 为准。
- **修复提示 / Fix Hint**: 使用 `YYYY`、`YYYY-MM`、`YYYY-MM-DD` 或带时区偏移的 ISO 时间。
- **正确示例 / Good Examples**:
  - `"2025-11-20"`
  - `"2025-11-20T18:00:00Z"`
- **错误示例 / Bad Examples**:
  - `"2025-11-20T18:00:00"`

### `source`

- **规则编号 / Rule ID**: `SNP-006`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern) | string (uri)`
- **中文定义**: 证明该快照存在与发布时间的一手来源。
- **English Definition**: Primary source confirming the snapshot and its release timestamp.
- **证据与约束 / Evidence Rule**: 必须提供 `source:` 引用或 `https://` URL。
- **修复提示 / Fix Hint**: 填写合法的来源引用或 HTTPS 链接。
- **正确示例 / Good Examples**:
  - `"source:openai/api-changelog-2025-11"`
- **错误示例 / Bad Examples**:
  - `""`

### `predecessorSnapshot`

- **规则编号 / Rule ID**: `SNP-007`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `object{snapshot, revision}`
- **中文定义**: 指向同模型内上一快照的锁版本链接。
- **English Definition**: Optional pinned link to the immediate predecessor snapshot within the same model.
- **证据与约束 / Evidence Rule**: 有助于还原同模型内部演进链路。
- **修复提示 / Fix Hint**: 提供非空 `snapshot` 键。
- **正确示例 / Good Examples**:
  - `{ "snapshot": "2024-08-06", "revision": "1" }`
- **错误示例 / Bad Examples**:
  - `{ "snapshot": "" }`

### `changes`

- **规则编号 / Rule ID**: `SNP-008`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `object{zh-CN, en}`
- **中文定义**: 相对上一快照或模型基线的双语变化摘要。
- **English Definition**: Bilingual summary of changes introduced by this snapshot.
- **证据与约束 / Evidence Rule**: 仅总结官方确认的变更点。
- **修复提示 / Fix Hint**: 同时填写非空 `zh-CN` 与 `en`。
- **正确示例 / Good Examples**:
  - `{ "zh-CN": "提升了 JSON 输出稳定性并更新知识截止时间至 2025 年 6 月。", "en": "Improved JSON output reliability and updated knowledge cutoff to June 2025." }`
- **错误示例 / Bad Examples**:
  - `{ "zh-CN": "更新" }`

### `description`

- **规则编号 / Rule ID**: `SNP-009`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `object{zh-CN, en}`
- **中文定义**: 快照专属双语说明（仅当快照特性与父模型有显著区别时填写）。
- **English Definition**: Optional snapshot-specific bilingual description when materially distinct from the parent model.
- **证据与约束 / Evidence Rule**: 遵循与模型介绍一致的中立双语规范。
- **修复提示 / Fix Hint**: 同时提供 `zh-CN` 与 `en`。
- **正确示例 / Good Examples**:
  - `{ "zh-CN": "2025 年 11 月固定快照版本。", "en": "Fixed November 2025 snapshot release." }`
- **错误示例 / Bad Examples**:
  - `{ "en": "Snapshot" }`

### `descriptionBasis`

- **规则编号 / Rule ID**: `SNP-010`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `record<string, object{factPaths, revision, factFingerprint, reviewedAt, …}>`
- **中文定义**: 快照双语说明的事实指针依赖与指纹。
- **English Definition**: Fact-dependency pointers and fingerprint for the snapshot description.
- **证据与约束 / Evidence Rule**: 指针必须以 `/` 开头。
- **修复提示 / Fix Hint**: 提供有效 JSON Pointer 列表与 `factFingerprint`。
- **正确示例 / Good Examples**:
  - `{ "zh-CN": { "factPaths": ["/releasedAt", "/knowledgeCutoff"], "factFingerprint": "sha256:def456" } }`
- **错误示例 / Bad Examples**:
  - `{ "zh-CN": { "factPaths": ["releasedAt"] } }`

### `features`

- **规则编号 / Rule ID**: `SNP-011`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `record<string, boolean | literal("unknown") | object{state, conditions, limits, scope, …}>`
- **开放词表域 / Vocab Domain**: `feature`
- **中文定义**: 该快照相对父模型覆写或新增的能力特性映射。
- **English Definition**: Snapshot-level capability overrides relative to the parent model.
- **证据与约束 / Evidence Rule**: 仅记录快照明确变更或独有的特性。
- **修复提示 / Fix Hint**: 值为布尔、`"unknown"` 或结构化特性条目。
- **正确示例 / Good Examples**:
  - `{ "structured_outputs": true }`
- **错误示例 / Bad Examples**:
  - `{ "structured_outputs": 1 }`

### `limits`

- **规则编号 / Rule ID**: `SNP-012`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `object{contextWindow, maxInputTokens, maxOutputTokens, thinkingIncludedInOutput, …}`
- **中文定义**: 该快照相对父模型覆写的规格上限（如上下文或最大输出变化）。
- **English Definition**: Snapshot-level specification limit overrides.
- **证据与约束 / Evidence Rule**: 须与官方变更说明一致。
- **修复提示 / Fix Hint**: 使用安全正整数或 `{ raw, exact? }` 结构。
- **正确示例 / Good Examples**:
  - `{ "maxOutputTokens": 16384 }`
- **错误示例 / Bad Examples**:
  - `{ "maxOutputTokens": "16k" }`

### `modalities`

- **规则编号 / Rule ID**: `SNP-013`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `object{input, output, inputFormats, outputFormats, …}`
- **开放词表域 / Vocab Domain**: `modality`
- **中文定义**: 该快照的模态与摄取路径覆写。
- **English Definition**: Snapshot-level modality and ingestion path overrides.
- **证据与约束 / Evidence Rule**: 与官方快照文档一致。
- **修复提示 / Fix Hint**: 使用模态字符串数组或集合补丁。
- **正确示例 / Good Examples**:
  - `{ "input": ["text", "image"] }`
- **错误示例 / Bad Examples**:
  - `{ "input": "text" }`

### `reasoning`

- **规则编号 / Rule ID**: `SNP-014`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `object{supported, toggleable, defaultEffort, effortLevels, …}`
- **中文定义**: 该快照的思考/推理能力覆写。
- **English Definition**: Snapshot-level reasoning configuration overrides.
- **证据与约束 / Evidence Rule**: 如实反映快照新增或移除的思考档位。
- **修复提示 / Fix Hint**: 遵循 `reasoning` 对象结构。
- **正确示例 / Good Examples**:
  - `{ "effortLevels": ["low", "medium", "high", "max"] }`
- **错误示例 / Bad Examples**:
  - `{ "supported": "yes" }`

### `parameters`

- **规则编号 / Rule ID**: `SNP-015`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `record<string, object{behavior, mappedTo, defaultValue, when, …}>`
- **中文定义**: 该快照的 API 参数行为覆写。
- **English Definition**: Snapshot-level parameter behavior overrides.
- **证据与约束 / Evidence Rule**: 与该快照实测或文档行为一致。
- **修复提示 / Fix Hint**: 为每个参数提供包含 `behavior` 的对象。
- **正确示例 / Good Examples**:
  - `{ "top_p": { "behavior": "rejected", "note": "Unsupported in this snapshot" } }`
- **错误示例 / Bad Examples**:
  - `{ "top_p": "ignored" }`

### `knowledgeCutoff`

- **规则编号 / Rule ID**: `SNP-016`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern) | string (pattern) | string (date) | string (date-time)`
- **中文定义**: 该快照的知识截止时间（保留官方原始精度，如 `YYYY-MM`）。
- **English Definition**: Snapshot knowledge cutoff date preserving original precision (e.g. `YYYY-MM`).
- **证据与约束 / Evidence Rule**: 不补齐官方未公布的具体日份。
- **修复提示 / Fix Hint**: 使用 `YYYY`、`YYYY-MM` 或 `YYYY-MM-DD`。
- **正确示例 / Good Examples**:
  - `"2025-06"`
  - `"2025-10-01"`
- **错误示例 / Bad Examples**:
  - `"June 2025"`

### `evidence`

- **规则编号 / Rule ID**: `SNP-017.evidence`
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

- **规则编号 / Rule ID**: `SNP-018.notes`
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
