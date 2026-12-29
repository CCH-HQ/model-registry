# 价目表（Tariff） / Pricing Tariff (`tariff`)

<!-- GENERATED FILE — DO NOT EDIT MANUALLY. Run `bun run fields:gen` to update. -->

- **Schema ID / 模式标识**: `tariff`
- **Canonical Path / 标准路径**: `providers/<ns>/<id>/tariffs/<offer>.jsonc`
- **JSON Schema Draft 2020-12**: [`editor/tariff.schema.json`](../../editor/tariff.schema.json)
- **中文说明**: 记录单报价档位的原生多币种独立定价（严禁汇率换算）、精确十进制字符串费率、阶梯/整单分档、节假日分时规则及规则叠加矩阵。
- **English Summary**: Provider offer pricing with independent native-currency quotes (zero FX conversion), exact decimal strings, whole-request/graduated tiers, holiday schedules, and explicit combination policies.

## 顶层字段速查 / Top-Level Field Summary

| 字段 / Field | 规则号 / Rule | 必填 / Required | 类型 / Type | 词表或单位 / Vocab & Unit | 中文 / English |
| --- | --- | :---: | --- | --- | --- |
| [`offer`](#offer) | `TRF-001` | ✅ 必填 / Yes | `string (pattern)` | — | 报价档位唯一标识，关联服务与绑定（如 `standard-paygo`、`batch`、`priority-cn`）。<br>Unique commercial offer identifier linking service, bindings, and tariff. |
| [`service`](#service) | `TRF-002` | 可选 / No | `string (pattern)` | — | 适用服务引用（`service:<ns>/<provider>/<service>`）。<br>Applicable provider service reference (`service:<ns>/<provider>/<service>`). |
| [`target`](#target) | `TRF-003` | 可选 / No | `string (pattern)` | — | 适用公开模型或快照引用（当价目按模型而非单调用 ID 统一发布时填写）。<br>Applicable public model or snapshot reference (`model:<ns>/<id>`). |
| [`seller`](#seller) | `TRF-004` | 可选 / No | `string (pattern)` | — | 本价目的销售主体（若与所属服务默认主体不同时覆写）。<br>Selling organization override (`org:<ns>/<id>`) if distinct from the parent service. |
| [`billingEntity`](#billingentity) | `TRF-005` | 可选 / No | `string (pattern)` | — | 本价目的结算账单主体（`org:<ns>/<id>`）。<br>Billing entity override (`org:<ns>/<id>`). |
| [`callIds`](#callids) | `TRF-006` | 可选 / No | `array<string (pattern)> (min 1)` | — | 适用本价目的原始 API 调用 ID 列表。<br>Verbatim provider call IDs covered by this tariff. |
| [`accessRegion`](#accessregion) | `TRF-007` | 可选 / No | `string (pattern)` | — | 价目适用的接入区域（如 `us-east-1`、`eu-central-1`）。<br>Access region scoping this tariff. |
| [`processingScope`](#processingscope) | `TRF-008` | 可选 / No | `string (pattern)` | — | 价目对应的数据处理范围（如全球路由 vs 单区数据驻留加价 10%）。<br>Data processing scope governing regional/residency pricing differences. |
| [`market`](#market) | `TRF-009` | 可选 / No | `string (pattern)` | — | 商业市场/站点标识（如 `cn-mainland`、`intl`）。<br>Commercial storefront or market scope (e.g. `cn-mainland`, `intl`). |
| [`accountTier`](#accounttier) | `TRF-010` | 可选 / No | `string (pattern)` | — | 适用账户等级或付费方案（如 `free`, `paygo`, `enterprise`）。<br>Applicable account tier or billing plan (e.g. `free`, `paygo`, `enterprise`). |
| [`serviceMode`](#servicemode) | `TRF-011` | 可选 / No | `string (pattern)` | — | 服务模式（如 `standard`, `batch`, `priority`, `flex`, `provisioned`）。<br>Service execution mode (e.g. `standard`, `batch`, `priority`, `flex`, `provisioned`). |
| [`taxBehavior`](#taxbehavior) | `TRF-012` | 可选 / No | `enum("tax_exclusive" \| "tax_inclusive" \| "unknown")` | — | 标价含税口径：`tax_exclusive`（不含税）、`tax_inclusive`（含税）或 `unknown`。<br>Tax inclusion basis for listed prices: `tax_exclusive`, `tax_inclusive`, or `unknown`. |
| [`observedOn`](#observedon) | `TRF-013` | 可选 / No | `string (date)` | — | 定价页观测快照日期（`YYYY-MM-DD`），当官方未公布精确生效时刻时用于标注快照基准日。<br>Pricing page observation date (`YYYY-MM-DD`) when the vendor does not publish an exact effective timestamp. |
| [`term`](#term) | `TRF-014` | 可选 / No | `object{kind, effectiveFrom, effectiveUntil, observedOn, …}` | — | 价目生效或观测时间窗口（区分 `effective` 官方生效期与 `observed_snapshot` 观测快照）。<br>Effective or observed time window separating official effective dates from observation snapshots. |
| [`unit`](#unit) | `TRF-015` | 可选 / No | `string (pattern)` | `vocab:unit` | 默认计费单位（源自开放词表 `unit` 域，如 `1M_tokens`、`1K_chars`、`per_image`、`per_second`）。<br>Default billing unit from the open `unit` vocabulary (e.g. `1M_tokens`, `1K_chars`, `per_image`, `per_second`). |
| [`coverage`](#coverage) | `TRF-016` | 可选 / No | `enum("complete" \| "partial")` | — | 本价目覆盖完整度：`complete`（全部公开收费项已录完）或 `partial`（部分项待补充或需询价）。<br>Tariff completeness status: `complete` or `partial`. |
| [`quotes`](#quotes) | `TRF-017` | ✅ 必填 / Yes | `record<string, object{source, sources, term, coverage, …}>` | — | 按 ISO 4217 货币码索引的独立原生报价映射（每个币种有独立来源、费率、规则与组合策略，严禁汇率换算）。<br>Native-currency quote map keyed by ISO 4217 currency code; every currency carries its own source, charges, rules, and combinations with zero FX conversion. |
| [`combinations`](#combinations) | `TRF-018` | 可选 / No | `array<object{kind, order, basis, charges, …} \| object{kind, members, charges, source, …} \| object{kind, target, replacedBy, charges, …} \| object{kind, members, reason, charges, …}>` | — | 跨币种共享的顶层规则组合策略（各币种也可在 `quotes.<currency>.combinations` 内独立定义）。<br>Optional tariff-wide rule combination policies shared across currencies. |
| [`resourceRefs`](#resourcerefs) | `TRF-019` | 可选 / No | `array<string (pattern)>` | — | 调用该模型时可能连带触发计费的独立内置工具/平台资源引用列表（`resource:<ns>/<id>`）。<br>References to independently metered platform resources (`resource:<ns>/<id>`) billable alongside this tariff. |
| [`evidence`](#evidence) | `TRF-020.evidence` | 可选 / No | `record<string, string (pattern) \| string (uri) \| object{source, locator, publisher, publishedAt, …} \| array<string (pattern) \| string (uri) \| object{source, locator, publisher, publishedAt, …}> (min 1)>` | — | 按 JSON Pointer 映射的字段级证据列表，用于标明事实出处、权威等级、原文摘录或定位器。<br>Field-level evidence map keyed by JSON Pointer, linking individual facts to sources, authority levels, and locators. |
| [`notes`](#notes) | `TRF-021.notes` | 可选 / No | `string (pattern)` | — | 维护者补充备注，用于记录边界说明或上下文，不得替代结构化事实字段。<br>Maintainer editorial note for contextual caveats; must not replace structured fact fields. |

## 字段详细规范 / Detailed Field Reference

### `offer`

- **规则编号 / Rule ID**: `TRF-001`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 报价档位唯一标识，关联服务与绑定（如 `standard-paygo`、`batch`、`priority-cn`）。
- **English Definition**: Unique commercial offer identifier linking service, bindings, and tariff.
- **证据与约束 / Evidence Rule**: 同一服务内不同计费档位必须使用不同 `offer`。
- **修复提示 / Fix Hint**: 填写非空报价档位标识符。
- **正确示例 / Good Examples**:
  - `"openai-gpt-5-standard"`
  - `"deepseek-chat-paygo"`
- **错误示例 / Bad Examples**:
  - `""`

### `service`

- **规则编号 / Rule ID**: `TRF-002`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 适用服务引用（`service:<ns>/<provider>/<service>`）。
- **English Definition**: Applicable provider service reference (`service:<ns>/<provider>/<service>`).
- **证据与约束 / Evidence Rule**: 建议显式关联所属服务。
- **修复提示 / Fix Hint**: 使用标准 `service:` 引用格式。
- **正确示例 / Good Examples**:
  - `"service:deepseek/deepseek/api-global"`
- **错误示例 / Bad Examples**:
  - `"deepseek"`

### `target`

- **规则编号 / Rule ID**: `TRF-003`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 适用公开模型或快照引用（当价目按模型而非单调用 ID 统一发布时填写）。
- **English Definition**: Applicable public model or snapshot reference (`model:<ns>/<id>`).
- **证据与约束 / Evidence Rule**: 用于将模型与报价直接关联。
- **修复提示 / Fix Hint**: 使用标准 `model:` 引用格式。
- **正确示例 / Good Examples**:
  - `"model:deepseek/deepseek-v3.2"`
- **错误示例 / Bad Examples**:
  - `"deepseek-v3.2"`

### `seller`

- **规则编号 / Rule ID**: `TRF-004`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 本价目的销售主体（若与所属服务默认主体不同时覆写）。
- **English Definition**: Selling organization override (`org:<ns>/<id>`) if distinct from the parent service.
- **证据与约束 / Evidence Rule**: 以官方计费条款为准。
- **修复提示 / Fix Hint**: 使用标准 `org:<ns>/<id>` 引用。
- **正确示例 / Good Examples**:
  - `"org:deepseek/deepseek"`
- **错误示例 / Bad Examples**:
  - `"DeepSeek"`

### `billingEntity`

- **规则编号 / Rule ID**: `TRF-005`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 本价目的结算账单主体（`org:<ns>/<id>`）。
- **English Definition**: Billing entity override (`org:<ns>/<id>`).
- **证据与约束 / Evidence Rule**: 区分国内外不同开票实体与税率口径。
- **修复提示 / Fix Hint**: 使用标准 `org:<ns>/<id>` 引用。
- **正确示例 / Good Examples**:
  - `"org:aliyun/aliyun-intl"`
- **错误示例 / Bad Examples**:
  - `"Aliyun"`

### `callIds`

- **规则编号 / Rule ID**: `TRF-006`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `array<string (pattern)> (min 1)`
- **中文定义**: 适用本价目的原始 API 调用 ID 列表。
- **English Definition**: Verbatim provider call IDs covered by this tariff.
- **证据与约束 / Evidence Rule**: 调用 ID 必须与对应 `binding.callId` 完全一致。
- **修复提示 / Fix Hint**: 提供至少 1 个非空调用 ID，或省略该字段。
- **正确示例 / Good Examples**:
  - `["deepseek-chat", "deepseek-reasoner"]`
- **错误示例 / Bad Examples**:
  - `[]`

### `accessRegion`

- **规则编号 / Rule ID**: `TRF-007`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 价目适用的接入区域（如 `us-east-1`、`eu-central-1`）。
- **English Definition**: Access region scoping this tariff.
- **证据与约束 / Evidence Rule**: 云厂商分区域定价时必须标明区域。
- **修复提示 / Fix Hint**: 填写非空区域代码。
- **正确示例 / Good Examples**:
  - `"us-east-1"`
- **错误示例 / Bad Examples**:
  - `""`

### `processingScope`

- **规则编号 / Rule ID**: `TRF-008`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 价目对应的数据处理范围（如全球路由 vs 单区数据驻留加价 10%）。
- **English Definition**: Data processing scope governing regional/residency pricing differences.
- **证据与约束 / Evidence Rule**: 区分全局端点与区域端点价差。
- **修复提示 / Fix Hint**: 填写非空范围字符串。
- **正确示例 / Good Examples**:
  - `"global"`
  - `"us-only"`
- **错误示例 / Bad Examples**:
  - `""`

### `market`

- **规则编号 / Rule ID**: `TRF-009`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 商业市场/站点标识（如 `cn-mainland`、`intl`）。
- **English Definition**: Commercial storefront or market scope (e.g. `cn-mainland`, `intl`).
- **证据与约束 / Evidence Rule**: 避免把中国站人民币价与国际站美元价混在一起。
- **修复提示 / Fix Hint**: 填写非空市场标识。
- **正确示例 / Good Examples**:
  - `"cn-mainland"`
  - `"intl"`
- **错误示例 / Bad Examples**:
  - `""`

### `accountTier`

- **规则编号 / Rule ID**: `TRF-010`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 适用账户等级或付费方案（如 `free`, `paygo`, `enterprise`）。
- **English Definition**: Applicable account tier or billing plan (e.g. `free`, `paygo`, `enterprise`).
- **证据与约束 / Evidence Rule**: 免费档与付费档差异须清晰标注。
- **修复提示 / Fix Hint**: 填写非空账户等级。
- **正确示例 / Good Examples**:
  - `"paygo"`
  - `"free"`
- **错误示例 / Bad Examples**:
  - `""`

### `serviceMode`

- **规则编号 / Rule ID**: `TRF-011`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 服务模式（如 `standard`, `batch`, `priority`, `flex`, `provisioned`）。
- **English Definition**: Service execution mode (e.g. `standard`, `batch`, `priority`, `flex`, `provisioned`).
- **证据与约束 / Evidence Rule**: 不同 SLA/批处理模式应独立标明或通过 `service_tier` 规则表达。
- **修复提示 / Fix Hint**: 填写非空模式名。
- **正确示例 / Good Examples**:
  - `"standard"`
  - `"batch"`
  - `"priority"`
- **错误示例 / Bad Examples**:
  - `""`

### `taxBehavior`

- **规则编号 / Rule ID**: `TRF-012`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `enum("tax_exclusive" | "tax_inclusive" | "unknown")`
- **中文定义**: 标价含税口径：`tax_exclusive`（不含税）、`tax_inclusive`（含税）或 `unknown`。
- **English Definition**: Tax inclusion basis for listed prices: `tax_exclusive`, `tax_inclusive`, or `unknown`.
- **证据与约束 / Evidence Rule**: 依据定价页脚注填写，未披露时写 `unknown`。
- **修复提示 / Fix Hint**: 使用 `tax_exclusive`、`tax_inclusive` 或 `unknown`。
- **正确示例 / Good Examples**:
  - `"tax_exclusive"`
  - `"tax_inclusive"`
- **错误示例 / Bad Examples**:
  - `"vat_included"`

### `observedOn`

- **规则编号 / Rule ID**: `TRF-013`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (date)`
- **中文定义**: 定价页观测快照日期（`YYYY-MM-DD`），当官方未公布精确生效时刻时用于标注快照基准日。
- **English Definition**: Pricing page observation date (`YYYY-MM-DD`) when the vendor does not publish an exact effective timestamp.
- **证据与约束 / Evidence Rule**: 与 `term` 配合使用，明确区分观测日与官方生效日。
- **修复提示 / Fix Hint**: 使用完整的 `YYYY-MM-DD` 日期格式。
- **正确示例 / Good Examples**:
  - `"2026-04-01"`
- **错误示例 / Bad Examples**:
  - `"2026-04"`

### `term`

- **规则编号 / Rule ID**: `TRF-014`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `object{kind, effectiveFrom, effectiveUntil, observedOn, …}`
- **中文定义**: 价目生效或观测时间窗口（区分 `effective` 官方生效期与 `observed_snapshot` 观测快照）。
- **English Definition**: Effective or observed time window separating official effective dates from observation snapshots.
- **证据与约束 / Evidence Rule**: 禁止把抓页面日期冒充官方生效日期。
- **修复提示 / Fix Hint**: `kind` 须为 `effective` 或 `observed_snapshot`。
- **正确示例 / Good Examples**:
  - `{ "kind": "effective", "effectiveFrom": "2026-02-26T16:30:00Z" }`
  - `{ "kind": "observed_snapshot", "observedOn": "2026-04-01" }`
- **错误示例 / Bad Examples**:
  - `{ "kind": "guessed" }`

### `unit`

- **规则编号 / Rule ID**: `TRF-015`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **开放词表域 / Vocab Domain**: `unit`
- **中文定义**: 默认计费单位（源自开放词表 `unit` 域，如 `1M_tokens`、`1K_chars`、`per_image`、`per_second`）。
- **English Definition**: Default billing unit from the open `unit` vocabulary (e.g. `1M_tokens`, `1K_chars`, `per_image`, `per_second`).
- **证据与约束 / Evidence Rule**: 须与官方定价页原计费单位一致，禁止跨量纲换算。
- **修复提示 / Fix Hint**: 填写非空单位词键。
- **正确示例 / Good Examples**:
  - `"1M_tokens"`
  - `"per_image"`
  - `"per_minute"`
- **错误示例 / Bad Examples**:
  - `""`

### `coverage`

- **规则编号 / Rule ID**: `TRF-016`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `enum("complete" | "partial")`
- **中文定义**: 本价目覆盖完整度：`complete`（全部公开收费项已录完）或 `partial`（部分项待补充或需询价）。
- **English Definition**: Tariff completeness status: `complete` or `partial`.
- **证据与约束 / Evidence Rule**: 有遗漏计费项或未公开报价时必须标为 `partial`。
- **修复提示 / Fix Hint**: 使用 `complete` 或 `partial`。
- **正确示例 / Good Examples**:
  - `"complete"`
  - `"partial"`
- **错误示例 / Bad Examples**:
  - `"done"`

### `quotes`

- **规则编号 / Rule ID**: `TRF-017`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `record<string, object{source, sources, term, coverage, …}>`
- **中文定义**: 按 ISO 4217 货币码索引的独立原生报价映射（每个币种有独立来源、费率、规则与组合策略，严禁汇率换算）。
- **English Definition**: Native-currency quote map keyed by ISO 4217 currency code; every currency carries its own source, charges, rules, and combinations with zero FX conversion.
- **证据与约束 / Evidence Rule**: 至少包含 1 个原生币种；所有金额必须为非负十进制字符串（禁止 JSON 浮点数）。
- **修复提示 / Fix Hint**: 使用三位大写 ISO 4217 货币码作键，为每个报价提供 `source` 和字符串金额。
- **正确示例 / Good Examples**:
  - `{ "USD": { "source": "source:openai/pricing", "unit": "1M_tokens", "charges": { "input": "2.50", "output": "10.00" } } }`
- **错误示例 / Bad Examples**:
  - `{}`
  - `{ "RMB": { "source": "https://example.com" } }`

### `combinations`

- **规则编号 / Rule ID**: `TRF-018`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `array<object{kind, order, basis, charges, …} | object{kind, members, charges, source, …} | object{kind, target, replacedBy, charges, …} | object{kind, members, reason, charges, …}>`
- **中文定义**: 跨币种共享的顶层规则组合策略（各币种也可在 `quotes.<currency>.combinations` 内独立定义）。
- **English Definition**: Optional tariff-wide rule combination policies shared across currencies.
- **证据与约束 / Evidence Rule**: 仅使用 `stack`, `exclusive`, `replace`, `unconfirmed` 四种显式策略。
- **修复提示 / Fix Hint**: 使用合法的组合策略对象数组。
- **正确示例 / Good Examples**:
  - `[{ "kind": "replace", "target": "standard", "replacedBy": "batch50" }]`
- **错误示例 / Bad Examples**:
  - `[{ "kind": "merge" }]`

### `resourceRefs`

- **规则编号 / Rule ID**: `TRF-019`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `array<string (pattern)>`
- **中文定义**: 调用该模型时可能连带触发计费的独立内置工具/平台资源引用列表（`resource:<ns>/<id>`）。
- **English Definition**: References to independently metered platform resources (`resource:<ns>/<id>`) billable alongside this tariff.
- **证据与约束 / Evidence Rule**: 内置工具与容器计费应独立建模为 `resource` 实体。
- **修复提示 / Fix Hint**: 使用标准 `resource:<ns>/<id>` 引用格式。
- **正确示例 / Good Examples**:
  - `["resource:openai/web-search", "resource:openai/code-interpreter"]`
- **错误示例 / Bad Examples**:
  - `["web-search"]`

### `evidence`

- **规则编号 / Rule ID**: `TRF-020.evidence`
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

- **规则编号 / Rule ID**: `TRF-021.notes`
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

### `quotes.<currency>.source`

- **规则编号 / Rule ID**: `TRF-017a`
- **是否必填 / Required**: 必填 / Required
- **中文定义**: 该币种报价的一手官方来源（不同币种各自独立溯源）。
- **English Definition**: Primary source for this specific currency quote.
- **证据与约束 / Evidence Rule**: 同一模型的中/英文定价页分别记录在 `CNY` 与 `USD` 下。
- **修复提示 / Fix Hint**: 提供合法的 `source:` 引用或 `https://` URL。
- **正确示例 / Good Examples**:
  - `"source:deepseek/pricing-cn"`
  - `"https://openai.com/api/pricing/"`
- **错误示例 / Bad Examples**:
  - `""`

### `quotes.<currency>.charges`

- **规则编号 / Rule ID**: `TRF-017b`
- **是否必填 / Required**: 可选 / Optional
- **开放词表域 / Vocab Domain**: `charge-key`
- **中文定义**: 按开放计费项词键（`input`, `freshInput`, `output`, `cacheRead`, `cacheWrite`, `audioInput`, `imageOutput` 等）索引的单价或完整计量对象。
- **English Definition**: Map of charge keys (`input`, `output`, `cacheRead`, etc.) to exact decimal strings or full metered specs.
- **证据与约束 / Evidence Rule**: 严格区分免费 `free`、包含 `included`、不适用 `not_applicable`、未确认 `unknown`；绝不用数字浮点。
- **修复提示 / Fix Hint**: 金额使用字符串（如 `"0.28"`），非计价状态使用结构化对象指定 `status`。
- **正确示例 / Good Examples**:
  - `{ "input": "0.28", "cacheRead": "0.028", "output": "0.42" }`
  - `{ "cacheWrite": { "status": "free", "note": "Implicit cache write is free" } }`
- **错误示例 / Bad Examples**:
  - `{ "input": 0.28 }`

### `quotes.<currency>.rules`

- **规则编号 / Rule ID**: `TRF-017c`
- **是否必填 / Required**: 可选 / Optional
- **中文定义**: 命名定价规则映射：支持 `volume`（整单 `whole_request` / 阶梯 `graduated`）、`schedule`（含法定节假日/调休/计费基准时刻）、`service_tier`、`promotion`、`region_adjustment`、`surcharge`。
- **English Definition**: Named pricing rules supporting `volume` (`whole_request` vs `graduated`), holiday `schedule` (`makeupWorkdaysAsWorkdays` & `timeBasis`), `service_tier`, `promotion`, `region_adjustment`, and `surcharge`.
- **证据与约束 / Evidence Rule**: 禁止可执行脚本；分时规则须注明 `timeBasis` 与 `calendar`，分档规则须显式区分 `whole_request` 与 `graduated`。
- **修复提示 / Fix Hint**: 使用受支持的 6 种 `kind` 规则结构之一，金额全用十进制字符串。
- **正确示例 / Good Examples**:
  - `{ "longContext": { "kind": "volume", "mode": "whole_request", "basis": "input_tokens", "affects": ["input", "output"], "bands": { "standard": { "lte": 200000, "input": "3", "output": "15" }, "extended": { "gt": 200000, "input": "6", "output": "22.5" } } } }`
- **错误示例 / Bad Examples**:
  - `{ "bad": { "kind": "custom_js", "code": "x * 0.5" } }`

### `quotes.<currency>.combinations`

- **规则编号 / Rule ID**: `TRF-017d`
- **是否必填 / Required**: 可选 / Optional
- **中文定义**: 多条规则同时命中时的显式组合策略：`stack`（叠加及顺序/基数）、`exclusive`（互斥）、`replace`（覆盖）或 `unconfirmed`（官方未明确）。
- **English Definition**: Explicit interaction matrix when multiple rules trigger: `stack`, `exclusive`, `replace`, or `unconfirmed`.
- **证据与约束 / Evidence Rule**: 官方未说明两条规则能否叠加时，必须显式写入 `unconfirmed`，不得私自相乘。
- **修复提示 / Fix Hint**: `stack` 至少 2 个顺序成员并指定 `basis` 与 `charges`；`exclusive`/`unconfirmed` 至少 2 个 `members`。
- **正确示例 / Good Examples**:
  - `[{ "kind": "exclusive", "members": ["batchDiscount", "offPeakPromo"] }]`
  - `[{ "kind": "unconfirmed", "members": ["longContext", "priorityTier"], "reason": "Not stated in official pricing docs" }]`
- **错误示例 / Bad Examples**:
  - `[{ "kind": "stack", "order": ["onlyOne"], "basis": "base_price", "charges": ["input"] }]`
