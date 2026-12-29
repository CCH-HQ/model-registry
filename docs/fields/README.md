# Model Registry 双语字段词典 / Bilingual Field Dictionary

<!-- GENERATED FILE — DO NOT EDIT MANUALLY. Run `bun run fields:gen` to update. -->

本目录由 `schemas/` 中的 Zod 4 严格输入模式与 `SCHEMA_FIELD_DOCS` 自动生成，确保所有 19 个注册表实体模式的顶层字段与关键嵌套字段均有完整的中文/英文定义、正确与错误示例、证据规则和修复建议。

This directory is auto-generated from the strict Zod 4 input schemas in `schemas/` and `SCHEMA_FIELD_DOCS`, guaranteeing complete bilingual documentation, positive/negative examples, evidence rules, and fix hints across all 19 entity schemas.

## 实体模式索引 / Entity Schema Index

| 模式 / Schema | 名称 / Title | 标准路径 / Path Pattern | 顶层字段 / Top-Level | 必填 / Required | 关键嵌套 / Nested | JSON Schema |
| --- | --- | --- | :---: | :---: | :---: | --- |
| [`org`](./org.md) | 组织（Organization） / Organization | `org/<ns>/<id>/org.jsonc` | 17 | 4 | 0 | [`org.schema.json`](../../editor/org.schema.json) |
| [`family`](./family.md) | 产品家族（Family） / Product Family | `families/<ns>/<id>/family.jsonc` | 13 | 3 | 0 | [`family.schema.json`](../../editor/family.schema.json) |
| [`model`](./model.md) | 公开模型（Model） / Public AI Model | `models/<ns>/<id>/model.jsonc` | 26 | 4 | 4 | [`model.schema.json`](../../editor/model.schema.json) |
| [`snapshot`](./snapshot.md) | 模型快照（Snapshot） / Model Snapshot | `models/<ns>/<id>/snapshots/<key>.jsonc` | 18 | 3 | 0 | [`snapshot.schema.json`](../../editor/snapshot.schema.json) |
| [`provider`](./provider.md) | API 提供商 / 平台品牌（Provider） / API Provider | `providers/<ns>/<id>/provider.jsonc` | 15 | 4 | 0 | [`provider.schema.json`](../../editor/provider.schema.json) |
| [`service`](./service.md) | 提供商服务（Service） / Provider Service | `providers/<ns>/<id>/services/<key>/service.jsonc` | 20 | 6 | 2 | [`service.schema.json`](../../editor/service.schema.json) |
| [`binding`](./binding.md) | 调用 ID 绑定（Binding） / Call-ID Binding | `providers/<ns>/<id>/services/<key>/bindings/<key>.jsonc` | 20 | 2 | 0 | [`binding.schema.json`](../../editor/binding.schema.json) |
| [`tariff`](./tariff.md) | 价目表（Tariff） / Pricing Tariff | `providers/<ns>/<id>/tariffs/<offer>.jsonc` | 21 | 2 | 4 | [`tariff.schema.json`](../../editor/tariff.schema.json) |
| [`resource`](./resource.md) | 独立计量资源（Resource） / Metered Platform Resource | `resources/<ns>/<id>.jsonc` | 12 | 6 | 0 | [`resource.schema.json`](../../editor/resource.schema.json) |
| [`calendar`](./calendar.md) | 日历与节假日（Calendar） / Work & Holiday Calendar | `calendars/<ns>/<id>.jsonc` | 11 | 8 | 0 | [`calendar.schema.json`](../../editor/calendar.schema.json) |
| [`benchmark`](./benchmark.md) | 评测基准（Benchmark） / Benchmark Definition | `benchmarks/<ns>/<id>/benchmark.jsonc` | 17 | 10 | 0 | [`benchmark.schema.json`](../../editor/benchmark.schema.json) |
| [`result`](./result.md) | 评测成绩（Result） / Benchmark Result | `benchmarks/<ns>/<id>/results/<key>.jsonc` | 21 | 11 | 3 | [`result.schema.json`](../../editor/result.schema.json) |
| [`source`](./source.md) | 一手来源（Source） / Primary Source | `sources/<ns>/<key>.jsonc` | 16 | 5 | 0 | [`source.schema.json`](../../editor/source.schema.json) |
| [`event`](./event.md) | 生命周期事件（Event） / Lifecycle Event | `models/<ns>/<id>/events/*.jsonc \| providers/<ns>/<id>/events/*.jsonc` | 17 | 9 | 3 | [`event.schema.json`](../../editor/event.schema.json) |
| [`icon`](./icon.md) | 品牌图标资产（Icon） / Brand Icon Asset | `<entity>/icons/<variant>.jsonc` | 15 | 7 | 3 | [`icon.schema.json`](../../editor/icon.schema.json) |
| [`vocab`](./vocab.md) | 开放词表条目（Vocab） / Open Vocabulary Term | `vocab/<domain>/<ns>/<key>.jsonc` | 15 | 6 | 0 | [`vocab.schema.json`](../../editor/vocab.schema.json) |
| [`history`](./history.md) | 双时态历史记录（History） / Bitemporal History Record | `<entity>/history/<change-id>.jsonc` | 17 | 11 | 2 | [`history.schema.json`](../../editor/history.schema.json) |
| [`coverage`](./coverage.md) | 厂商覆盖清单（Coverage） / Lab Coverage Manifest | `coverage/<ns>/<lab>.jsonc` | 11 | 7 | 2 | [`coverage.schema.json`](../../editor/coverage.schema.json) |
| [`trust-policy`](./trust-policy.md) | 仓库治理信任策略（Trust Policy） / Repository Governance Trust Policy | `governance/trust-policy.jsonc` | 5 | 3 | 3 | [`trust-policy.schema.json`](../../editor/trust-policy.schema.json) |

> 共计 / Total: **19** schemas, **307** documented top-level fields, **26** documented nested fields.

## 全局输入与格式规范 / Global Input Invariants

- **严格 JSONC / Strict JSONC**: 允许 `//` 与 `/* */` 注释，严禁尾逗号、重复键（含 Unicode 转义等价键）与非安全整数（金额与小数必须使用十进制字符串）。
- **零隐式转换 / Zero Coercion**: 所有模式按 `io: "input"` 严格校验，不做类型强转或静默默认值补齐，且所有对象均为 `z.strictObject` 拒绝未知字段。
- **原生多币种 / Native Currencies**: 定价按 ISO 4217 货币码独立存储原生报价与一手来源，严禁汇率换算。
- **原始时间精度 / Original Timestamp Precision**: 支持 `YYYY`、`YYYY-MM`、`YYYY-MM-DD` 与带时区偏移的完整 ISO-8601 时间戳，禁止补假零点或丢失时区。
