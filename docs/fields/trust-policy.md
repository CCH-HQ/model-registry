# 仓库治理信任策略（Trust Policy） / Repository Governance Trust Policy (`trust-policy`)

<!-- GENERATED FILE — DO NOT EDIT MANUALLY. Run `bun run fields:gen` to update. -->

- **Schema ID / 模式标识**: `trust-policy`
- **Canonical Path / 标准路径**: `governance/trust-policy.jsonc`
- **JSON Schema Draft 2020-12**: [`editor/trust-policy.schema.json`](../../editor/trust-policy.schema.json)
- **中文说明**: 声明受保护核心路径与维护者/高信任 Agent/社区贡献者的写入模式、允许路径与禁止路径边界。
- **English Summary**: Authorization manifest separating protected repository paths from scoped maintainer, trusted-agent, and community write permissions.

## 顶层字段速查 / Top-Level Field Summary

| 字段 / Field | 规则号 / Rule | 必填 / Required | 类型 / Type | 词表或单位 / Vocab & Unit | 中文 / English |
| --- | --- | :---: | --- | --- | --- |
| [`schemaVersion`](#schemaversion) | `TRP-001` | ✅ 必填 / Yes | `string (pattern)` | — | 信任策略文件格式语义版本号（如 `"1.0.0"`）。<br>Semantic version of the trust-policy manifest schema. |
| [`protectedPaths`](#protectedpaths) | `TRP-002` | ✅ 必填 / Yes | `array<string (pattern)> (min 1)` | — | 强保护路径通配符清单（如 `schemas/**`、`rules/**`、`governance/**`、`.github/**`），禁止非授权 Agent 直接绕过 PR 修改。<br>Protected repository path globs requiring maintainer governance review (e.g. `schemas/**`, `rules/**`, `governance/**`). |
| [`principals`](#principals) | `TRP-003` | ✅ 必填 / Yes | `array<object{id, role, identities, writeMode, …}> (min 1)` | — | 授权主体清单，定义每个维护者、高信任 Agent 或社区角色的身份、写入模式、路径边界与操作权限。<br>Authorized principals defining roles, identities, write modes, path boundaries, and allowed operations. |
| [`updatedAt`](#updatedat) | `TRP-004` | 可选 / No | `string (pattern) \| string (pattern) \| string (date) \| string (date-time)` | — | 信任策略最近一次修订的时间。<br>Optional timestamp of the most recent policy update. |
| [`notes`](#notes) | `TRP-005.notes` | 可选 / No | `string (pattern)` | — | 维护者备注信息，不得替代结构化事实字段。<br>Editorial maintainer note; must not replace structured fact fields. |

## 字段详细规范 / Detailed Field Reference

### `schemaVersion`

- **规则编号 / Rule ID**: `TRP-001`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `string (pattern)`
- **中文定义**: 信任策略文件格式语义版本号（如 `"1.0.0"`）。
- **English Definition**: Semantic version of the trust-policy manifest schema.
- **证据与约束 / Evidence Rule**: 策略结构破坏性变更时递增主版本。
- **修复提示 / Fix Hint**: 填写非空语义版本字符串。
- **正确示例 / Good Examples**:
  - `"1.0.0"`
- **错误示例 / Bad Examples**:
  - `""`
  - `1`

### `protectedPaths`

- **规则编号 / Rule ID**: `TRP-002`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `array<string (pattern)> (min 1)`
- **中文定义**: 强保护路径通配符清单（如 `schemas/**`、`rules/**`、`governance/**`、`.github/**`），禁止非授权 Agent 直接绕过 PR 修改。
- **English Definition**: Protected repository path globs requiring maintainer governance review (e.g. `schemas/**`, `rules/**`, `governance/**`).
- **证据与约束 / Evidence Rule**: 所有校验器、schema、策略与 CI 工作流均须在保护列表内。
- **修复提示 / Fix Hint**: 至少列出 1 条非空路径模式。
- **正确示例 / Good Examples**:
  - `["schemas/**", "rules/**", "governance/**", ".github/**"]`
- **错误示例 / Bad Examples**:
  - `[]`

### `principals`

- **规则编号 / Rule ID**: `TRP-003`
- **是否必填 / Required**: 必填 / Required
- **输入类型 / Input Type**: `array<object{id, role, identities, writeMode, …}> (min 1)`
- **中文定义**: 授权主体清单，定义每个维护者、高信任 Agent 或社区角色的身份、写入模式、路径边界与操作权限。
- **English Definition**: Authorized principals defining roles, identities, write modes, path boundaries, and allowed operations.
- **证据与约束 / Evidence Rule**: 任何 `trusted_agent` 的 `deniedPaths` 必须覆盖核心保护路径且禁止拥有 `governance` 权限。
- **修复提示 / Fix Hint**: 为每个主体填写必填键 `id`, `role`, `identities`, `writeMode`, `allowedPaths`, `deniedPaths`, `allowedOperations`, `status`。
- **正确示例 / Good Examples**:
  - `[{ "id": "trusted-maintainer-agent", "role": "trusted_agent", "identities": ["agent:cch-registry-bot"], "writeMode": "direct", "allowedPaths": ["models/**", "providers/**"], "deniedPaths": ["schemas/**", "governance/**"], "allowedOperations": ["create", "update", "retract"], "status": "active" }]`
- **错误示例 / Bad Examples**:
  - `[]`

### `updatedAt`

- **规则编号 / Rule ID**: `TRP-004`
- **是否必填 / Required**: 可选 / Optional
- **输入类型 / Input Type**: `string (pattern) | string (pattern) | string (date) | string (date-time)`
- **中文定义**: 信任策略最近一次修订的时间。
- **English Definition**: Optional timestamp of the most recent policy update.
- **证据与约束 / Evidence Rule**: 权限变更应伴随治理记录。
- **修复提示 / Fix Hint**: 使用合法灵活 ISO 时间戳。
- **正确示例 / Good Examples**:
  - `"2026-04-01"`
- **错误示例 / Bad Examples**:
  - `"April 2026"`

### `notes`

- **规则编号 / Rule ID**: `TRP-005.notes`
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

### `principals[].role`

- **规则编号 / Rule ID**: `TRP-003a`
- **是否必填 / Required**: 必填 / Required
- **中文定义**: 主体信任角色：`maintainer`（核心维护者）、`trusted_agent`（高信任 Agent）、`community`（社区贡献者）。
- **English Definition**: Principal trust tier: `maintainer`, `trusted_agent`, or `community`.
- **证据与约束 / Evidence Rule**: 角色决定默认权限与审计级别。
- **修复提示 / Fix Hint**: 使用 3 个允许枚举值之一。
- **正确示例 / Good Examples**:
  - `"maintainer"`
  - `"trusted_agent"`
  - `"community"`
- **错误示例 / Bad Examples**:
  - `"root"`

### `principals[].writeMode`

- **规则编号 / Rule ID**: `TRP-003b`
- **是否必填 / Required**: 必填 / Required
- **中文定义**: 允许的提交写入模式：`direct`（经全部门禁检查后可直写）或 `pull_request`（必须走 PR 审阅）。
- **English Definition**: Permitted repository write mode: `direct` (subject to full gates) or `pull_request`.
- **证据与约束 / Evidence Rule**: 社区贡献者须为 `pull_request`；直写主体亦不可跳过校验门禁。
- **修复提示 / Fix Hint**: 使用 `direct` 或 `pull_request`。
- **正确示例 / Good Examples**:
  - `"direct"`
  - `"pull_request"`
- **错误示例 / Bad Examples**:
  - `"force_push"`

### `principals[].allowedOperations`

- **规则编号 / Rule ID**: `TRP-003c`
- **是否必填 / Required**: 必填 / Required
- **中文定义**: 允许执行的操作集合：`create`, `update`, `retract`, `delete`, `governance`。
- **English Definition**: Permitted operation types for this principal.
- **证据与约束 / Evidence Rule**: 高信任数据 Agent 原则上仅开放数据增改与撤回，不开放 `delete` 与 `governance`。
- **修复提示 / Fix Hint**: 至少选择 1 个允许操作枚举值。
- **正确示例 / Good Examples**:
  - `["create", "update", "retract"]`
  - `["create", "update", "retract", "delete", "governance"]`
- **错误示例 / Bad Examples**:
  - `[]`
