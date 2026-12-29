# 产品家族（Family） / Product Family (`family`)

<!-- GENERATED FILE — DO NOT EDIT MANUALLY. Run `bun run fields:gen` to update. -->

- **Schema ID / 模式标识**: `family`
- **Canonical Path / 标准路径**: `families/<ns>/<id>/family.jsonc`
- **JSON Schema Draft 2020-12**: [`editor/family.schema.json`](../../editor/family.schema.json)
- **中文说明**: 定义任意深度单父树形产品线节点，用于组织模型归属、横向关联、家族指针范围及编辑推荐。
- **English Summary**: Arbitrary-depth single-parent product family node organizing model lineage, lateral relations, pointer scope, and recommendations.

## 顶层字段速查 / Top-Level Field Summary

| 字段 / Field | 规则号 / Rule | 必填 / Required | 类型 / Type | 词表或单位 / Vocab & Unit | 中文 / English |
| --- | --- | :---: | --- | --- | --- |
| [`name`](#name) | `FAM-001` | ✅ 必填 / Yes | `string (pattern)` | — | 产品家族的官方公开名称。<br>Official public name of the product family. |
| [`publisher`](#publisher) | `FAM-002` | ✅ 必填 / Yes | `string (pattern)` | — | 该产品家族的发布组织引用（`org:<ns>/<id>`）。<br>Publishing organization reference (`org:<ns>/<id>`). |
| [`parent`](#parent) | `FAM-003` | 可选 / No | `string (pattern)` | — | 父级家族引用（`family:<ns>/<id>`），构建无环单父产品树；顶级家族省略此字段。<br>Optional parent family reference (`family:<ns>/<id>`) forming an acyclic single-parent tree. |
| [`description`](#description) | `FAM-004` | ✅ 必填 / Yes | `object{zh-CN, en}` | — | 产品家族双语定位说明（含 `zh-CN` 与 `en`）。<br>Mandatory bilingual (`zh-CN` and `en`) overview of the product family. |
| [`positioning`](#positioning) | `FAM-005` | 可选 / No | `array<string (pattern)>` | `vocab:positioning` | 家族的细分产品定位标签（源自开放词表 `positioning` 域）。<br>Positioning tags for this family from the open `positioning` vocabulary domain. |
| [`tags`](#tags) | `FAM-006` | 可选 / No | `array<string (pattern)>` | — | 辅助分类标签（如开源权重、多模态、长上下文等）。<br>Supplemental taxonomy tags for filtering and grouping. |
| [`relatedFamilies`](#relatedfamilies) | `FAM-007` | 可选 / No | `array<object{family, relation, note}>` | — | 非父子关系的横向关联家族（兄弟线、前代/后代线、衍生变体线等）。<br>Lateral links to non-parent related families (sibling, lineage, successor, predecessor, variant). |
| [`pointerScope`](#pointerscope) | `FAM-008` | 可选 / No | `enum("subtree" \| "direct_only")` | — | 家族最新模型指针（如 `latest`）的检索范围：`subtree`（含子家族）或 `direct_only`（仅直属模型）。<br>Scope for resolving family latest pointers: `subtree` (recursive) or `direct_only`. |
| [`orderingOverrides`](#orderingoverrides) | `FAM-009` | 可选 / No | `array<object{earlier, later, source, note}>` | — | 当同日发布或版本命名无天然顺序时，用于显式指定两模型先后关系的覆盖表。<br>Explicit chronological/generational ordering overrides when release dates tie or naming is non-monotonic. |
| [`recommendations`](#recommendations) | `FAM-010` | 可选 / No | `array<object{target, kind, scope, rationale, …}>` | — | 家族内的官方推荐或编辑推荐模型清单（严格区分 `official` 与 `editorial`）。<br>Official or editorial model recommendations within the family, explicitly tagged by authority kind. |
| [`sources`](#sources) | `FAM-011.sources` | 可选 / No | `array<string (pattern) \| string (uri)>` | — | 支撑本实体记录的一手来源列表（推荐引用 `source:<ns>/<key>`，也可填完整 HTTPS URL）。<br>Primary source references supporting this record (`source:<ns>/<key>` preferred, or direct HTTPS URLs). |
| [`evidence`](#evidence) | `FAM-012.evidence` | 可选 / No | `record<string, string (pattern) \| string (uri) \| object{source, locator, publisher, publishedAt, …} \| array<string (pattern) \| string (uri) \| object{source, locator, publisher, publishedAt, …}> (min 1)>` | — | 按 JSON Pointer 映射的字段级证据列表，用于标明事实出处、权威等级、原文摘录或定位器。<br>Field-level evidence map keyed by JSON Pointer, linking individual facts to sources, authority levels, and locators. |
| [`notes`](#notes) | `FAM-013.notes` | 可选 / No | `string (pattern)` | — | 维护者补充备注，用于记录边界说明或上下文，不得替代结构化事实字段。<br>Maintainer editorial note for contextual caveats; must not replace structured fact fields. |

## 字段详细规范 / Detailed Field Reference

### `name`

- **规则编号 / Rule ID**: `FAM-001`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 产品家族的官方公开名称。
- **English Definition**: Official public name of the product family.
- **证据与约束 / Evidence Rule**: 应与发布方官方产品线命名一致。
- **修复提示 / Fix Hint**: 填写非空字符串。
- **正确示例 / Good Examples**:
  - `"Claude"`
  - `"GPT-5"`
  - `"Qwen3"`
- **错误示例 / Bad Examples**:
  - `""`

### `publisher`

- **规则编号 / Rule ID**: `FAM-002`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 该产品家族的发布组织引用（`org:<ns>/<id>`）。
- **English Definition**: Publishing organization reference (`org:<ns>/<id>`).
- **证据与约束 / Evidence Rule**: 必须指向已存在的 `org` 实体。
- **修复提示 / Fix Hint**: 使用标准 `org:<ns>/<id>` 格式。
- **正确示例 / Good Examples**:
  - `"org:anthropic/anthropic"`
- **错误示例 / Bad Examples**:
  - `"anthropic"`

### `parent`

- **规则编号 / Rule ID**: `FAM-003`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 父级家族引用（`family:<ns>/<id>`），构建无环单父产品树；顶级家族省略此字段。
- **English Definition**: Optional parent family reference (`family:<ns>/<id>`) forming an acyclic single-parent tree.
- **证据与约束 / Evidence Rule**: 禁止形成循环引用。
- **修复提示 / Fix Hint**: 使用 `family:<ns>/<id>` 格式，或顶层家族省略该字段。
- **正确示例 / Good Examples**:
  - `"family:anthropic/claude"`
- **错误示例 / Bad Examples**:
  - `"claude"`

### `description`

- **规则编号 / Rule ID**: `FAM-004`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `object{zh-CN, en}`
- **中文定义**: 产品家族双语定位说明（含 `zh-CN` 与 `en`）。
- **English Definition**: Mandatory bilingual (`zh-CN` and `en`) overview of the product family.
- **证据与约束 / Evidence Rule**: 描述需忠实反映官方产品定位。
- **修复提示 / Fix Hint**: 同时填写非空的 `zh-CN` 与 `en` 键。
- **正确示例 / Good Examples**:
  - `{ "zh-CN": "Anthropic 的主力通用对话与代码推理模型家族。", "en": "Anthropic’s flagship general-purpose reasoning and coding model family." }`
- **错误示例 / Bad Examples**:
  - `{ "zh-CN": "缺少英文" }`

### `positioning`

- **规则编号 / Rule ID**: `FAM-005`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `array<string (pattern)>`
- **开放词表域 / Vocab Domain**: `positioning`
- **中文定义**: 家族的细分产品定位标签（源自开放词表 `positioning` 域）。
- **English Definition**: Positioning tags for this family from the open `positioning` vocabulary domain.
- **证据与约束 / Evidence Rule**: 定位标签应符合官方发布定位。
- **修复提示 / Fix Hint**: 使用非空定位词键数组。
- **正确示例 / Good Examples**:
  - `["flagship", "reasoning"]`
  - `["lightweight", "cost-optimized"]`
- **错误示例 / Bad Examples**:
  - `[""]`

### `tags`

- **规则编号 / Rule ID**: `FAM-006`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `array<string (pattern)>`
- **中文定义**: 辅助分类标签（如开源权重、多模态、长上下文等）。
- **English Definition**: Supplemental taxonomy tags for filtering and grouping.
- **证据与约束 / Evidence Rule**: 标签应与家族下属模型核心特征一致。
- **修复提示 / Fix Hint**: 提供非空字符串数组。
- **正确示例 / Good Examples**:
  - `["open-weights", "multimodal"]`
- **错误示例 / Bad Examples**:
  - `[""]`

### `relatedFamilies`

- **规则编号 / Rule ID**: `FAM-007`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `array<object{family, relation, note}>`
- **中文定义**: 非父子关系的横向关联家族（兄弟线、前代/后代线、衍生变体线等）。
- **English Definition**: Lateral links to non-parent related families (sibling, lineage, successor, predecessor, variant).
- **证据与约束 / Evidence Rule**: 纵向归属请用 `parent`，横向演进或并列关系才写入 `relatedFamilies`。
- **修复提示 / Fix Hint**: 每项须含合法 `family:<ns>/<id>` 引用与允许的 `relation` 枚举值。
- **正确示例 / Good Examples**:
  - `[{ "family": "family:openai/o-series", "relation": "predecessor" }]`
- **错误示例 / Bad Examples**:
  - `[{ "family": "o-series", "relation": "child" }]`

### `pointerScope`

- **规则编号 / Rule ID**: `FAM-008`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `enum("subtree" | "direct_only")`
- **中文定义**: 家族最新模型指针（如 `latest`）的检索范围：`subtree`（含子家族）或 `direct_only`（仅直属模型）。
- **English Definition**: Scope for resolving family latest pointers: `subtree` (recursive) or `direct_only`.
- **证据与约束 / Evidence Rule**: 用于确定 `family` 指针查询口径。
- **修复提示 / Fix Hint**: 使用 `subtree` 或 `direct_only`。
- **正确示例 / Good Examples**:
  - `"subtree"`
  - `"direct_only"`
- **错误示例 / Bad Examples**:
  - `"all"`

### `orderingOverrides`

- **规则编号 / Rule ID**: `FAM-009`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `array<object{earlier, later, source, note}>`
- **中文定义**: 当同日发布或版本命名无天然顺序时，用于显式指定两模型先后关系的覆盖表。
- **English Definition**: Explicit chronological/generational ordering overrides when release dates tie or naming is non-monotonic.
- **证据与约束 / Evidence Rule**: 每条排序覆盖必须附一手来源。
- **修复提示 / Fix Hint**: 使用合法的 `model:<ns>/<id>` 引用并提供 `source`。
- **正确示例 / Good Examples**:
  - `[{ "earlier": "model:openai/gpt-4o", "later": "model:openai/gpt-4.1", "source": "source:openai/gpt-4-1" }]`
- **错误示例 / Bad Examples**:
  - `[{ "earlier": "gpt-4o", "later": "gpt-4.1" }]`

### `recommendations`

- **规则编号 / Rule ID**: `FAM-010`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `array<object{target, kind, scope, rationale, …}>`
- **中文定义**: 家族内的官方推荐或编辑推荐模型清单（严格区分 `official` 与 `editorial`）。
- **English Definition**: Official or editorial model recommendations within the family, explicitly tagged by authority kind.
- **证据与约束 / Evidence Rule**: 严禁把编辑主观推荐标为 `official`。
- **修复提示 / Fix Hint**: 指定合法 `model:` 引用、`kind`（`official` 或 `editorial`）、`source` 与 `reviewedAt`。
- **正确示例 / Good Examples**:
  - `[{ "target": "model:anthropic/claude-sonnet-4", "kind": "official", "source": "source:anthropic/models-overview", "reviewedAt": "2026-04-01" }]`
- **错误示例 / Bad Examples**:
  - `[{ "target": "claude-sonnet-4", "kind": "best" }]`

### `sources`

- **规则编号 / Rule ID**: `FAM-011.sources`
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

- **规则编号 / Rule ID**: `FAM-012.evidence`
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

- **规则编号 / Rule ID**: `FAM-013.notes`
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
