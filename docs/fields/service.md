# 提供商服务（Service） / Provider Service (`service`)

<!-- GENERATED FILE — DO NOT EDIT MANUALLY. Run `bun run fields:gen` to update. -->

- **Schema ID / 模式标识**: `service`
- **Canonical Path / 标准路径**: `providers/<ns>/<id>/services/<key>/service.jsonc`
- **JSON Schema Draft 2020-12**: [`editor/service.schema.json`](../../editor/service.schema.json)
- **中文说明**: 描述服务商在特定区域/主体/协议下的部署作用域，使用五轴独立 `channel` 模型避免用模糊标签替代事实。
- **English Summary**: Provider deployment scope capturing seller, operator, billing entity, 5-axis independent channel taxonomy, protocols, and optional inline bindings/offers.

## 顶层字段速查 / Top-Level Field Summary

| 字段 / Field | 规则号 / Rule | 必填 / Required | 类型 / Type | 词表或单位 / Vocab & Unit | 中文 / English |
| --- | --- | :---: | --- | --- | --- |
| [`name`](#name) | `SVC-001` | ✅ 必填 / Yes | `string (pattern)` | — | 服务部署节点的清晰名称（体现平台、区域或产品线边界）。<br>Descriptive name of this provider service deployment scope. |
| [`provider`](#provider) | `SVC-002` | 可选 / No | `string (pattern)` | — | 所属 API 提供商引用（`provider:<ns>/<id>`）。<br>Parent API provider reference (`provider:<ns>/<id>`). |
| [`seller`](#seller) | `SVC-003` | ✅ 必填 / Yes | `string (pattern)` | — | 直接向客户售卖该 API 服务的销售主体（`org:<ns>/<id>`）。<br>Organization selling access to this service (`org:<ns>/<id>`). |
| [`operator`](#operator) | `SVC-004` | ✅ 必填 / Yes | `string (pattern)` | — | 实际运维推理基础设施或 API 网关的运营主体（`org:<ns>/<id>`）。<br>Organization operating the serving infrastructure or gateway (`org:<ns>/<id>`). |
| [`billingEntity`](#billingentity) | `SVC-005` | ✅ 必填 / Yes | `string (pattern)` | — | 承担结算与账单责任的实体引用（`org:<ns>/<id>`）。<br>Billing/invoicing legal entity reference (`org:<ns>/<id>`). |
| [`channel`](#channel) | `SVC-006` | ✅ 必填 / Yes | `object{origin, sale, operation, routing, …}` | `vocab:channel` | 五轴独立渠道事实对象（`origin` / `sale` / `operation` / `routing` / `authorization`），彻底替代模糊的官方/第三方二分法。<br>Five-axis independent channel taxonomy (`origin`, `sale`, `operation`, `routing`, `authorization`). |
| [`routingPool`](#routingpool) | `SVC-007` | 可选 / No | `array<object{upstream, region, confirmed, weightNote}>` | — | 当 `channel.routing` 为 `relay` 或 `aggregate` 时，列出已知或可能的上游池成员。<br>Upstream pool members when `channel.routing` is `relay` or `aggregate`. |
| [`protocols`](#protocols) | `SVC-008` | ✅ 必填 / Yes | `array<string (pattern)> (min 1)` | `vocab:protocol` | 服务支持的 API 协议列表（源自开放词表 `protocol` 域，如 `openai-responses`、`anthropic-messages`）。<br>Supported API wire protocols from the open `protocol` vocabulary. |
| [`endpoints`](#endpoints) | `SVC-009` | 可选 / No | `array<object{url, accessRegion, processingScope, protocol, …}>` | — | 该服务对外暴露的接入端点清单（含接入区与处理范围）。<br>Exposed service API endpoints with access regions and processing scopes. |
| [`accessRegion`](#accessregion) | `SVC-010` | 可选 / No | `string (pattern)` | — | 服务默认接入地域（如 `us-east-1`、`cn-beijing`、`global`）。<br>Default client access region for this service. |
| [`processingScope`](#processingscope) | `SVC-011` | 可选 / No | `string (pattern)` | — | 官方承诺的模型推理数据处理边界（如 `eu-data-residency`、`us-only`、`global`）。<br>Documented data processing residency scope (distinct from client `accessRegion`). |
| [`markets`](#markets) | `SVC-012` | 可选 / No | `array<string (pattern)>` | — | 服务面向的市场或站点区分（如 `cn-mainland`、`intl`、`eu`）。<br>Target commercial markets or storefronts served by this deployment. |
| [`featureOverrides`](#featureoverrides) | `SVC-013` | 可选 / No | `record<string, boolean \| literal("unknown") \| object{state, conditions, limits, scope, …}>` | `vocab:feature` | 相对底层模型能力，该服务层面的支持或限制覆写（如某云平台暂不支持批处理或上下文缓存）。<br>Service-level capability overrides where the deployment differs from the underlying model. |
| [`parameterOverrides`](#parameteroverrides) | `SVC-014` | 可选 / No | `record<string, object{behavior, mappedTo, defaultValue, when, …}>` | — | 该服务网关层面对请求参数的额外拦截、忽略或重映射行为。<br>Gateway-level parameter behavior overrides (ignored, rejected, remapped). |
| [`serviceLimits`](#servicelimits) | `SVC-015` | 可选 / No | `array<object{accountTier, region, rpm, tpm, …}>` | — | 服务层面的限流、并发与缓存 TTL 约束（按账户等级与区域区分）。<br>Service-level rate limits (RPM/TPM/concurrency) and cache TTLs scoped by account tier and region. |
| [`bindings`](#bindings) | `SVC-016` | 可选 / No | `record<string, object{callId, service, aliasKind, target, …}>` | — | 可选的内联调用 ID 绑定表（当条目较多时推荐使用独立 `bindings/*.jsonc` 文件）。<br>Optional inline map of call-ID bindings (use standalone `bindings/*.jsonc` files for large catalogs). |
| [`offers`](#offers) | `SVC-017` | 可选 / No | `record<string, object{name, seller, billingEntity, markets, …}>` | — | 服务内联报价档位元数据表，供对应 `tariff.offer` 关联商业作用域。<br>Optional inline commercial offer descriptors referenced by `tariff.offer`. |
| [`sources`](#sources) | `SVC-018.sources` | 可选 / No | `array<string (pattern) \| string (uri)>` | — | 支撑本实体记录的一手来源列表（推荐引用 `source:<ns>/<key>`，也可填完整 HTTPS URL）。<br>Primary source references supporting this record (`source:<ns>/<key>` preferred, or direct HTTPS URLs). |
| [`evidence`](#evidence) | `SVC-019.evidence` | 可选 / No | `record<string, string (pattern) \| string (uri) \| object{source, locator, publisher, publishedAt, …} \| array<string (pattern) \| string (uri) \| object{source, locator, publisher, publishedAt, …}> (min 1)>` | — | 按 JSON Pointer 映射的字段级证据列表，用于标明事实出处、权威等级、原文摘录或定位器。<br>Field-level evidence map keyed by JSON Pointer, linking individual facts to sources, authority levels, and locators. |
| [`notes`](#notes) | `SVC-020.notes` | 可选 / No | `string (pattern)` | — | 维护者补充备注，用于记录边界说明或上下文，不得替代结构化事实字段。<br>Maintainer editorial note for contextual caveats; must not replace structured fact fields. |

## 字段详细规范 / Detailed Field Reference

### `name`

- **规则编号 / Rule ID**: `SVC-001`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 服务部署节点的清晰名称（体现平台、区域或产品线边界）。
- **English Definition**: Descriptive name of this provider service deployment scope.
- **证据与约束 / Evidence Rule**: 命名应能清晰区分同平台下的不同部署或区域服务。
- **修复提示 / Fix Hint**: 填写非空服务名。
- **正确示例 / Good Examples**:
  - `"OpenAI Direct API (Global)"`
  - `"Azure AI Foundry (East US)"`
- **错误示例 / Bad Examples**:
  - `""`

### `provider`

- **规则编号 / Rule ID**: `SVC-002`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 所属 API 提供商引用（`provider:<ns>/<id>`）。
- **English Definition**: Parent API provider reference (`provider:<ns>/<id>`).
- **证据与约束 / Evidence Rule**: 应与文件目录对应的提供商一致。
- **修复提示 / Fix Hint**: 使用标准 `provider:<ns>/<id>` 引用。
- **正确示例 / Good Examples**:
  - `"provider:openai/openai"`
- **错误示例 / Bad Examples**:
  - `"openai"`

### `seller`

- **规则编号 / Rule ID**: `SVC-003`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 直接向客户售卖该 API 服务的销售主体（`org:<ns>/<id>`）。
- **English Definition**: Organization selling access to this service (`org:<ns>/<id>`).
- **证据与约束 / Evidence Rule**: 用于与 `operator` 和模型 `publisher` 解耦，准确刻画转售与云托管。
- **修复提示 / Fix Hint**: 使用标准 `org:<ns>/<id>` 引用。
- **正确示例 / Good Examples**:
  - `"org:aws/aws"`
- **错误示例 / Bad Examples**:
  - `"AWS"`

### `operator`

- **规则编号 / Rule ID**: `SVC-004`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 实际运维推理基础设施或 API 网关的运营主体（`org:<ns>/<id>`）。
- **English Definition**: Organization operating the serving infrastructure or gateway (`org:<ns>/<id>`).
- **证据与约束 / Evidence Rule**: 聚合商或中转服务应如实填写网关运营方，并在 `routingPool` 中注明已知上游。
- **修复提示 / Fix Hint**: 使用标准 `org:<ns>/<id>` 引用。
- **正确示例 / Good Examples**:
  - `"org:aws/aws"`
- **错误示例 / Bad Examples**:
  - `"aws"`

### `billingEntity`

- **规则编号 / Rule ID**: `SVC-005`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 承担结算与账单责任的实体引用（`org:<ns>/<id>`）。
- **English Definition**: Billing/invoicing legal entity reference (`org:<ns>/<id>`).
- **证据与约束 / Evidence Rule**: 区分国内站与国际站等不同计费主体。
- **修复提示 / Fix Hint**: 使用标准 `org:<ns>/<id>` 引用。
- **正确示例 / Good Examples**:
  - `"org:aliyun/aliyun-cn"`
- **错误示例 / Bad Examples**:
  - `"Alibaba Cloud"`

### `channel`

- **规则编号 / Rule ID**: `SVC-006`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `object{origin, sale, operation, routing, …}`
- **开放词表域 / Vocab Domain**: `channel`
- **中文定义**: 五轴独立渠道事实对象（`origin` / `sale` / `operation` / `routing` / `authorization`），彻底替代模糊的官方/第三方二分法。
- **English Definition**: Five-axis independent channel taxonomy (`origin`, `sale`, `operation`, `routing`, `authorization`).
- **证据与约束 / Evidence Rule**: 五个轴均须独立填写；未经一手确认的授权必须标为 `unverified`，绝不猜为 `confirmed`。
- **修复提示 / Fix Hint**: 完整填写 `origin`, `sale`, `operation`, `routing`, `authorization` 五个枚举键。
- **正确示例 / Good Examples**:
  - `{ "origin": "own", "sale": "direct", "operation": "selfHosted", "routing": "native", "authorization": "notApplicable" }`
  - `{ "origin": "partner", "sale": "marketplace", "operation": "managedPartner", "routing": "native", "authorization": "confirmed" }`
- **错误示例 / Bad Examples**:
  - `{ "kind": "official" }`

### `routingPool`

- **规则编号 / Rule ID**: `SVC-007`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `array<object{upstream, region, confirmed, weightNote}>`
- **中文定义**: 当 `channel.routing` 为 `relay` 或 `aggregate` 时，列出已知或可能的上游池成员。
- **English Definition**: Upstream pool members when `channel.routing` is `relay` or `aggregate`.
- **证据与约束 / Evidence Rule**: 未确认上游不得把 `confirmed` 设为 `true`。
- **修复提示 / Fix Hint**: 每项包含合法的 `org:`/`provider:`/`service:` 引用。
- **正确示例 / Good Examples**:
  - `[{ "upstream": "provider:anthropic/anthropic", "confirmed": true }]`
- **错误示例 / Bad Examples**:
  - `["anthropic"]`

### `protocols`

- **规则编号 / Rule ID**: `SVC-008`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `array<string (pattern)> (min 1)`
- **开放词表域 / Vocab Domain**: `protocol`
- **中文定义**: 服务支持的 API 协议列表（源自开放词表 `protocol` 域，如 `openai-responses`、`anthropic-messages`）。
- **English Definition**: Supported API wire protocols from the open `protocol` vocabulary.
- **证据与约束 / Evidence Rule**: 仅填该服务官方实际支持并文档化的协议。
- **修复提示 / Fix Hint**: 至少填写 1 个非空协议键。
- **正确示例 / Good Examples**:
  - `["openai-responses", "openai-chat-completions"]`
  - `["anthropic-messages"]`
- **错误示例 / Bad Examples**:
  - `[]`

### `endpoints`

- **规则编号 / Rule ID**: `SVC-009`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `array<object{url, accessRegion, processingScope, protocol, …}>`
- **中文定义**: 该服务对外暴露的接入端点清单（含接入区与处理范围）。
- **English Definition**: Exposed service API endpoints with access regions and processing scopes.
- **证据与约束 / Evidence Rule**: 接入地域（`accessRegion`）与实际数据驻留/处理范围（`processingScope`）应严格区分。
- **修复提示 / Fix Hint**: 端点 URL 必须为 `https://`。
- **正确示例 / Good Examples**:
  - `[{ "url": "https://api.openai.com/v1", "accessRegion": "global", "processingScope": "us" }]`
- **错误示例 / Bad Examples**:
  - `[{ "url": "http://api.example.com" }]`

### `accessRegion`

- **规则编号 / Rule ID**: `SVC-010`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 服务默认接入地域（如 `us-east-1`、`cn-beijing`、`global`）。
- **English Definition**: Default client access region for this service.
- **证据与约束 / Evidence Rule**: 与云平台或 API 控制台区域代码一致。
- **修复提示 / Fix Hint**: 填写非空字符串或省略。
- **正确示例 / Good Examples**:
  - `"cn-beijing"`
  - `"global"`
- **错误示例 / Bad Examples**:
  - `""`

### `processingScope`

- **规则编号 / Rule ID**: `SVC-011`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 官方承诺的模型推理数据处理边界（如 `eu-data-residency`、`us-only`、`global`）。
- **English Definition**: Documented data processing residency scope (distinct from client `accessRegion`).
- **证据与约束 / Evidence Rule**: 不可把接入端点所在地域直接等同于数据驻留承诺。
- **修复提示 / Fix Hint**: 填写官方声明的处理范围或省略。
- **正确示例 / Good Examples**:
  - `"eu-data-residency"`
  - `"global"`
- **错误示例 / Bad Examples**:
  - `""`

### `markets`

- **规则编号 / Rule ID**: `SVC-012`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `array<string (pattern)>`
- **中文定义**: 服务面向的市场或站点区分（如 `cn-mainland`、`intl`、`eu`）。
- **English Definition**: Target commercial markets or storefronts served by this deployment.
- **证据与约束 / Evidence Rule**: 用于区分国内外双站定价与账户体系。
- **修复提示 / Fix Hint**: 提供非空字符串数组。
- **正确示例 / Good Examples**:
  - `["cn-mainland"]`
  - `["intl"]`
- **错误示例 / Bad Examples**:
  - `[""]`

### `featureOverrides`

- **规则编号 / Rule ID**: `SVC-013`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `record<string, boolean | literal("unknown") | object{state, conditions, limits, scope, …}>`
- **开放词表域 / Vocab Domain**: `feature`
- **中文定义**: 相对底层模型能力，该服务层面的支持或限制覆写（如某云平台暂不支持批处理或上下文缓存）。
- **English Definition**: Service-level capability overrides where the deployment differs from the underlying model.
- **证据与约束 / Evidence Rule**: 模型支持但平台未开放的功能在此显式标 `false`。
- **修复提示 / Fix Hint**: 使用布尔、`"unknown"` 或结构化特性条目。
- **正确示例 / Good Examples**:
  - `{ "batch_api": false, "prompt_caching": true }`
- **错误示例 / Bad Examples**:
  - `{ "batch_api": "no" }`

### `parameterOverrides`

- **规则编号 / Rule ID**: `SVC-014`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `record<string, object{behavior, mappedTo, defaultValue, when, …}>`
- **中文定义**: 该服务网关层面对请求参数的额外拦截、忽略或重映射行为。
- **English Definition**: Gateway-level parameter behavior overrides (ignored, rejected, remapped).
- **证据与约束 / Evidence Rule**: 依据服务商 API 文档记录。
- **修复提示 / Fix Hint**: 每个键映射到含 `behavior` 字段的对象。
- **正确示例 / Good Examples**:
  - `{ "logprobs": { "behavior": "rejected", "note": "Disabled on Bedrock" } }`
- **错误示例 / Bad Examples**:
  - `{ "logprobs": false }`

### `serviceLimits`

- **规则编号 / Rule ID**: `SVC-015`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `array<object{accountTier, region, rpm, tpm, …}>`
- **中文定义**: 服务层面的限流、并发与缓存 TTL 约束（按账户等级与区域区分）。
- **English Definition**: Service-level rate limits (RPM/TPM/concurrency) and cache TTLs scoped by account tier and region.
- **证据与约束 / Evidence Rule**: 限流数值须来自官方配额文档并标明账户等级。
- **修复提示 / Fix Hint**: `rpm`/`tpm`/`concurrency`/`cacheTtlSeconds` 须为正安全整数。
- **正确示例 / Good Examples**:
  - `[{ "accountTier": "tier-1", "rpm": 500, "tpm": 200000, "cacheTtlSeconds": 300 }]`
- **错误示例 / Bad Examples**:
  - `[{ "accountTier": "tier-1", "rpm": 0 }]`

### `bindings`

- **规则编号 / Rule ID**: `SVC-016`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `record<string, object{callId, service, aliasKind, target, …}>`
- **中文定义**: 可选的内联调用 ID 绑定表（当条目较多时推荐使用独立 `bindings/*.jsonc` 文件）。
- **English Definition**: Optional inline map of call-ID bindings (use standalone `bindings/*.jsonc` files for large catalogs).
- **证据与约束 / Evidence Rule**: 当 `targetState` 为 `verified` 或 `model_only` 时必须提供 `target`。
- **修复提示 / Fix Hint**: 每条绑定需符合 `binding` 约束。
- **正确示例 / Good Examples**:
  - `{ "claude-sonnet-4": { "callId": "claude-sonnet-4-20250514", "target": "model:anthropic/claude-sonnet-4", "targetState": "verified" } }`
- **错误示例 / Bad Examples**:
  - `{ "bad": { "callId": "x", "targetState": "verified" } }`

### `offers`

- **规则编号 / Rule ID**: `SVC-017`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `record<string, object{name, seller, billingEntity, markets, …}>`
- **中文定义**: 服务内联报价档位元数据表，供对应 `tariff.offer` 关联商业作用域。
- **English Definition**: Optional inline commercial offer descriptors referenced by `tariff.offer`.
- **证据与约束 / Evidence Rule**: 清晰区分标准按量、Batch、Priority、Flex 等报价档位。
- **修复提示 / Fix Hint**: `taxBehavior` 须为 `tax_exclusive`、`tax_inclusive` 或 `unknown`。
- **正确示例 / Good Examples**:
  - `{ "standard-paygo": { "serviceMode": "standard", "taxBehavior": "tax_exclusive" } }`
- **错误示例 / Bad Examples**:
  - `{ "bad": { "taxBehavior": "plus_vat" } }`

### `sources`

- **规则编号 / Rule ID**: `SVC-018.sources`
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

- **规则编号 / Rule ID**: `SVC-019.evidence`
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

- **规则编号 / Rule ID**: `SVC-020.notes`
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

### `channel.origin`

- **规则编号 / Rule ID**: `SVC-006a`
- **是否必填 / Required**: 必填 / Required
- **中文定义**: 模型来源关系：`own`（自有模型）、`partner`（官方合作托管）、`external`（外部第三方）、`unknown`。
- **English Definition**: Model origin relationship: `own`, `partner`, `external`, or `unknown`.
- **证据与约束 / Evidence Rule**: 云厂商托管合作伙伴模型填 `partner`，未签约聚合平台填 `external`。
- **修复提示 / Fix Hint**: 使用四个允许枚举值之一。
- **正确示例 / Good Examples**:
  - `"own"`
  - `"partner"`
- **错误示例 / Bad Examples**:
  - `"first-party"`

### `channel.authorization`

- **规则编号 / Rule ID**: `SVC-006b`
- **是否必填 / Required**: 必填 / Required
- **中文定义**: 合作授权核实状态：`confirmed`（双方一手确认）、`unverified`（未获权威核实）、`notApplicable`（自有模型不适用）。
- **English Definition**: Authorization verification status: `confirmed`, `unverified`, or `notApplicable`.
- **证据与约束 / Evidence Rule**: 仅当模型方或官方合作公告明确确认时才填 `confirmed`。
- **修复提示 / Fix Hint**: 使用 `confirmed`、`unverified` 或 `notApplicable`。
- **正确示例 / Good Examples**:
  - `"confirmed"`
  - `"notApplicable"`
- **错误示例 / Bad Examples**:
  - `true`
