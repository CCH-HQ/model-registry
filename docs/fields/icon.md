# 品牌图标资产（Icon） / Brand Icon Asset (`icon`)

<!-- GENERATED FILE — DO NOT EDIT MANUALLY. Run `bun run fields:gen` to update. -->

- **Schema ID / 模式标识**: `icon`
- **Canonical Path / 标准路径**: `<entity>/icons/<variant>.jsonc`
- **JSON Schema Draft 2020-12**: [`editor/icon.schema.json`](../../editor/icon.schema.json)
- **中文说明**: 管理组织/品牌/家族/模型的 SVG 图标元数据、版权再分发边界、授权回退与确定性派生配方。
- **English Summary**: SVG brand icon metadata, trademark redistribution/modification boundaries, fallback reference, and deterministic synthesis recipe.

## 顶层字段速查 / Top-Level Field Summary

| 字段 / Field | 规则号 / Rule | 必填 / Required | 类型 / Type | 词表或单位 / Vocab & Unit | 中文 / English |
| --- | --- | :---: | --- | --- | --- |
| [`variant`](#variant) | `ICN-001` | ✅ 必填 / Yes | `string (pattern)` | — | 图标变体名称（如 `color`、`mono`、`wordmark`、`avatar`、`light`、`dark`）。<br>Icon variant identifier (e.g. `color`, `mono`, `wordmark`, `avatar`). |
| [`source`](#source) | `ICN-002` | ✅ 必填 / Yes | `string (uri)` | — | 图标原始官方下载页或品牌资源包 HTTPS URL。<br>Official HTTPS URL where the source icon asset was obtained. |
| [`rightsUrl`](#rightsurl) | `ICN-003` | ✅ 必填 / Yes | `string (uri)` | — | 商标、版权或品牌使用条款页面 HTTPS URL。<br>Official trademark, copyright, or brand usage policy HTTPS URL. |
| [`redistribution`](#redistribution) | `ICN-004` | ✅ 必填 / Yes | `enum("allowed" \| "attributed" \| "originalOnly" \| "linkOnly" \| "pending")` | — | 再分发许可状态：`allowed`（开源/显式授权）、`attributed`（开源项目指示性标识分发，须在 SVG 注释中注明原链接与版权商标归属）、`originalOnly`、`linkOnly`、`pending`。`linkOnly`/`pending` 严禁在仓库提交本地 SVG。<br>Redistribution permission (`allowed`, `attributed`, `originalOnly`, `linkOnly`, `pending`); `attributed` requires an XML source + copyright/trademark attribution comment inside the SVG, while `linkOnly`/`pending` forbids committing a local `file`. |
| [`modification`](#modification) | `ICN-005` | ✅ 必填 / Yes | `enum("allowed" \| "colorOnly" \| "layoutOnly" \| "prohibited" \| "pending")` | — | 图标允许修改程度：`allowed`、`colorOnly`、`layoutOnly`、`prohibited`、`pending`。<br>Allowed modification boundary (`allowed`, `colorOnly`, `layoutOnly`, `prohibited`, `pending`). |
| [`origin`](#origin) | `ICN-006` | ✅ 必填 / Yes | `enum("official" \| "authorized_redrawn" \| "derived")` | — | 该变体文件来源性质：`official`（官方原稿）、`authorized_redrawn`（获授权重绘）、`derived`（基于合法配方派生）。<br>Asset provenance (`official`, `authorized_redrawn`, `derived`). |
| [`file`](#file) | `ICN-007` | 可选 / No | `string (pattern)` | — | 同目录下提交的清洗后 SVG 文件相对名（仅当 `redistribution` 为 `allowed`、`attributed` 或 `originalOnly` 时允许）。<br>Relative SVG filename in the icons directory (disallowed when `redistribution` is `linkOnly` or `pending`). |
| [`digest`](#digest) | `ICN-008` | 可选 / No | `string (pattern)` | — | 提交 SVG 文件的内容哈希（如 `sha256:...`），用于检测非预期漂移。<br>Content hash (e.g. `sha256:...`) of the committed SVG file. |
| [`viewBox`](#viewbox) | `ICN-009` | 可选 / No | `string (pattern)` | — | SVG 画布 `viewBox` 属性值（用于规范化尺寸与居中检查）。<br>SVG `viewBox` attribute string (e.g. `0 0 64 64`). |
| [`themes`](#themes) | `ICN-010` | ✅ 必填 / Yes | `array<enum("light" \| "dark" \| "any")> (min 1)` | — | 图标适用的界面明暗主题列表（`light`、`dark`、`any`）。<br>UI theme compatibility list (`light`, `dark`, `any`). |
| [`fallback`](#fallback) | `ICN-011` | 可选 / No | `string (pattern)` | — | 未直接提供当前变体时的显式回退引用（如指向所属组织图标 `org:acme/acme#icons/color`）。<br>Explicit authorized fallback icon reference (e.g. `org:acme/acme#icons/color`). |
| [`recipe`](#recipe) | `ICN-012` | 可选 / No | `object{sourceVariant, inputDigest, recipeVersion, canvas, …}` | — | 确定性图标派生配方（记录源变体、输入哈希、配方版本、画布大小、缩放、偏移、圆角、单色与留白比例）。<br>Deterministic synthesis recipe for derived variants (source variant, digest, canvas, scale, offsets, corner radius, mono color, padding ratio). |
| [`license`](#license) | `ICN-013` | 可选 / No | `string (pattern)` | — | 图标资产适用的开源或特定许可标识（若适用）。<br>Applicable open license identifier if the brand asset is released under a standard license. |
| [`evidence`](#evidence) | `ICN-014.evidence` | 可选 / No | `record<string, string (pattern) \| string (uri) \| object{source, locator, publisher, publishedAt, …} \| array<string (pattern) \| string (uri) \| object{source, locator, publisher, publishedAt, …}> (min 1)>` | — | 按 JSON Pointer 映射的字段级证据列表，用于标明事实出处、权威等级与原文定位。<br>Field-level evidence map keyed by JSON Pointer linking specific fields to primary sources and locators. |
| [`notes`](#notes) | `ICN-015.notes` | 可选 / No | `string (pattern)` | — | 维护者备注信息，不得替代结构化事实字段。<br>Editorial maintainer note; must not replace structured fact fields. |

## 字段详细规范 / Detailed Field Reference

### `variant`

- **规则编号 / Rule ID**: `ICN-001`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 图标变体名称（如 `color`、`mono`、`wordmark`、`avatar`、`light`、`dark`）。
- **English Definition**: Icon variant identifier (e.g. `color`, `mono`, `wordmark`, `avatar`).
- **证据与约束 / Evidence Rule**: 与文件名 `<variant>.jsonc` 对应。
- **修复提示 / Fix Hint**: 填写非空变体名。
- **正确示例 / Good Examples**:
  - `"color"`
  - `"mono"`
  - `"avatar"`
- **错误示例 / Bad Examples**:
  - `""`

### `source`

- **规则编号 / Rule ID**: `ICN-002`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (uri)`
- **中文定义**: 图标原始官方下载页或品牌资源包 HTTPS URL。
- **English Definition**: Official HTTPS URL where the source icon asset was obtained.
- **证据与约束 / Evidence Rule**: 必须追溯至官方品牌包或授权源站，禁止搬运无权图标站。
- **修复提示 / Fix Hint**: 填写合法 `https://` URL。
- **正确示例 / Good Examples**:
  - `"https://openai.com/brand/"`
- **错误示例 / Bad Examples**:
  - `"http://icon-mirror.example.com/logo.svg"`

### `rightsUrl`

- **规则编号 / Rule ID**: `ICN-003`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (uri)`
- **中文定义**: 商标、版权或品牌使用条款页面 HTTPS URL。
- **English Definition**: Official trademark, copyright, or brand usage policy HTTPS URL.
- **证据与约束 / Evidence Rule**: 作为判定 `redistribution` 与 `modification` 的法律依据。
- **修复提示 / Fix Hint**: 填写官方品牌条款的 `https://` URL。
- **正确示例 / Good Examples**:
  - `"https://openai.com/policies/brand-guidelines/"`
- **错误示例 / Bad Examples**:
  - `""`

### `redistribution`

- **规则编号 / Rule ID**: `ICN-004`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `enum("allowed" | "attributed" | "originalOnly" | "linkOnly" | "pending")`
- **中文定义**: 再分发许可状态：`allowed`（开源/显式授权）、`attributed`（开源项目指示性标识分发，须在 SVG 注释中注明原链接与版权商标归属）、`originalOnly`、`linkOnly`、`pending`。`linkOnly`/`pending` 严禁在仓库提交本地 SVG。
- **English Definition**: Redistribution permission (`allowed`, `attributed`, `originalOnly`, `linkOnly`, `pending`); `attributed` requires an XML source + copyright/trademark attribution comment inside the SVG, while `linkOnly`/`pending` forbids committing a local `file`.
- **证据与约束 / Evidence Rule**: 若无开源许可或明确授权，须注明原链接并以 `attributed` 附带版权与商标归属注释，或标记为 `linkOnly`。
- **修复提示 / Fix Hint**: 选择 5 个枚举值之一，并在 `linkOnly`/`pending` 时删除 `file` 字段。
- **正确示例 / Good Examples**:
  - `"allowed"`
  - `"attributed"`
  - `"linkOnly"`
- **错误示例 / Bad Examples**:
  - `"public"`

### `modification`

- **规则编号 / Rule ID**: `ICN-005`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `enum("allowed" | "colorOnly" | "layoutOnly" | "prohibited" | "pending")`
- **中文定义**: 图标允许修改程度：`allowed`、`colorOnly`、`layoutOnly`、`prohibited`、`pending`。
- **English Definition**: Allowed modification boundary (`allowed`, `colorOnly`, `layoutOnly`, `prohibited`, `pending`).
- **证据与约束 / Evidence Rule**: 派生工具生成单色/头像变体前必须核验 `modification` 授权。
- **修复提示 / Fix Hint**: 选择 5 个允许枚举值之一。
- **正确示例 / Good Examples**:
  - `"colorOnly"`
  - `"prohibited"`
- **错误示例 / Bad Examples**:
  - `"redraw"`

### `origin`

- **规则编号 / Rule ID**: `ICN-006`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `enum("official" | "authorized_redrawn" | "derived")`
- **中文定义**: 该变体文件来源性质：`official`（官方原稿）、`authorized_redrawn`（获授权重绘）、`derived`（基于合法配方派生）。
- **English Definition**: Asset provenance (`official`, `authorized_redrawn`, `derived`).
- **证据与约束 / Evidence Rule**: 当 `origin` 为 `derived` 时应提供 `recipe` 记录完整派生参数。
- **修复提示 / Fix Hint**: 选择 `official`, `authorized_redrawn`, 或 `derived`。
- **正确示例 / Good Examples**:
  - `"official"`
  - `"derived"`
- **错误示例 / Bad Examples**:
  - `"scraped"`

### `file`

- **规则编号 / Rule ID**: `ICN-007`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 同目录下提交的清洗后 SVG 文件相对名（仅当 `redistribution` 为 `allowed`、`attributed` 或 `originalOnly` 时允许）。
- **English Definition**: Relative SVG filename in the icons directory (disallowed when `redistribution` is `linkOnly` or `pending`).
- **证据与约束 / Evidence Rule**: 提交的 SVG 必须通过静态安全审计（无脚本、无外链、无事件属性）。
- **修复提示 / Fix Hint**: 填写相对文件名，或在受限权限下移除该字段。
- **正确示例 / Good Examples**:
  - `"color.svg"`
  - `"mono.svg"`
- **错误示例 / Bad Examples**:
  - `"/abs/path/color.svg"`

### `digest`

- **规则编号 / Rule ID**: `ICN-008`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 提交 SVG 文件的内容哈希（如 `sha256:...`），用于检测非预期漂移。
- **English Definition**: Content hash (e.g. `sha256:...`) of the committed SVG file.
- **证据与约束 / Evidence Rule**: 由图标流水线自动计算并校验。
- **修复提示 / Fix Hint**: 提供非空哈希摘要。
- **正确示例 / Good Examples**:
  - `"sha256:9f86d081884c7d659a2feaa0c55ad015"`
- **错误示例 / Bad Examples**:
  - `""`

### `viewBox`

- **规则编号 / Rule ID**: `ICN-009`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: SVG 画布 `viewBox` 属性值（用于规范化尺寸与居中检查）。
- **English Definition**: SVG `viewBox` attribute string (e.g. `0 0 64 64`).
- **证据与约束 / Evidence Rule**: 应与实际 SVG 根节点 `viewBox` 一致。
- **修复提示 / Fix Hint**: 填写非空 `viewBox` 字符串。
- **正确示例 / Good Examples**:
  - `"0 0 64 64"`
  - `"0 0 24 24"`
- **错误示例 / Bad Examples**:
  - `""`

### `themes`

- **规则编号 / Rule ID**: `ICN-010`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `array<enum("light" | "dark" | "any")> (min 1)`
- **中文定义**: 图标适用的界面明暗主题列表（`light`、`dark`、`any`）。
- **English Definition**: UI theme compatibility list (`light`, `dark`, `any`).
- **证据与约束 / Evidence Rule**: 避免深色文字版图标误用于深色模式。
- **修复提示 / Fix Hint**: 至少选择 1 个值：`light`, `dark`, 或 `any`。
- **正确示例 / Good Examples**:
  - `["light", "dark"]`
  - `["any"]`
- **错误示例 / Bad Examples**:
  - `[]`
  - `["auto"]`

### `fallback`

- **规则编号 / Rule ID**: `ICN-011`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 未直接提供当前变体时的显式回退引用（如指向所属组织图标 `org:acme/acme#icons/color`）。
- **English Definition**: Explicit authorized fallback icon reference (e.g. `org:acme/acme#icons/color`).
- **证据与约束 / Evidence Rule**: 仅允许回退到同品牌已授权图标。
- **修复提示 / Fix Hint**: 填写非空回退引用或省略。
- **正确示例 / Good Examples**:
  - `"org:openai/openai#icons/color"`
- **错误示例 / Bad Examples**:
  - `""`

### `recipe`

- **规则编号 / Rule ID**: `ICN-012`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `object{sourceVariant, inputDigest, recipeVersion, canvas, …}`
- **中文定义**: 确定性图标派生配方（记录源变体、输入哈希、配方版本、画布大小、缩放、偏移、圆角、单色与留白比例）。
- **English Definition**: Deterministic synthesis recipe for derived variants (source variant, digest, canvas, scale, offsets, corner radius, mono color, padding ratio).
- **证据与约束 / Evidence Rule**: 同一配方与输入源必须能跨平台确定性重现完全一致的 SVG。
- **修复提示 / Fix Hint**: 提供 `sourceVariant`, `recipeVersion`, 正整数 `canvas`, 与正数 `scale`。
- **正确示例 / Good Examples**:
  - `{ "sourceVariant": "color", "recipeVersion": "1", "canvas": 64, "background": "#FFFFFF", "scale": 0.68, "offsetX": 0, "offsetY": 0, "cornerRadius": 12, "paddingRatio": 0.16 }`
- **错误示例 / Bad Examples**:
  - `{ "canvas": 0, "scale": -1 }`

### `license`

- **规则编号 / Rule ID**: `ICN-013`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 图标资产适用的开源或特定许可标识（若适用）。
- **English Definition**: Applicable open license identifier if the brand asset is released under a standard license.
- **证据与约束 / Evidence Rule**: 多数商标图标受品牌指南而非开源协议约束，无公开协议时省略。
- **修复提示 / Fix Hint**: 填写非空许可名或省略。
- **正确示例 / Good Examples**:
  - `"CC-BY-4.0"`
- **错误示例 / Bad Examples**:
  - `""`

### `evidence`

- **规则编号 / Rule ID**: `ICN-014.evidence`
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

- **规则编号 / Rule ID**: `ICN-015.notes`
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

### `recipe.sourceVariant`

- **规则编号 / Rule ID**: `ICN-012a`
- **是否必填 / Required**: 必填 / Required
- **中文定义**: 派生所基于的源图标变体名（通常为 `color` 或 `mark`）。
- **English Definition**: Source variant name from which this icon was synthesized.
- **证据与约束 / Evidence Rule**: 源变体必须存在且允许对应的修改类型。
- **修复提示 / Fix Hint**: 填写同目录下的源变体名。
- **正确示例 / Good Examples**:
  - `"color"`
- **错误示例 / Bad Examples**:
  - `""`

### `recipe.canvas`

- **规则编号 / Rule ID**: `ICN-012b`
- **是否必填 / Required**: 必填 / Required
- **计量单位 / Unit**: `px`
- **中文定义**: 目标方形画布边长（像素正整数，例如 `64`）。
- **English Definition**: Target square canvas size in pixels (positive safe integer, e.g. `64`).
- **证据与约束 / Evidence Rule**: 固定画布确保不同品牌头像视觉一致。
- **修复提示 / Fix Hint**: 使用正安全整数。
- **正确示例 / Good Examples**:
  - `64`
  - `128`
- **错误示例 / Bad Examples**:
  - `0`
  - `-64`

### `recipe.scale`

- **规则编号 / Rule ID**: `ICN-012c`
- **是否必填 / Required**: 必填 / Required
- **中文定义**: 源图形在目标画布内的缩放比例（正有限数或非负十进制字符串）。
- **English Definition**: Positive scale factor placing the source mark inside the target canvas.
- **证据与约束 / Evidence Rule**: 几何参数可由配方工具精确读取复现。
- **修复提示 / Fix Hint**: 使用正数值或正十进制字符串。
- **正确示例 / Good Examples**:
  - `0.68`
  - `"0.68"`
- **错误示例 / Bad Examples**:
  - `0`
  - `-0.5`
