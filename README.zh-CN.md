[English](README.md) | [简体中文](README.zh-CN.md)

# CCH-HQ Model Registry

一个独立、开源、以一手官方来源为依据的 AI 模型元数据、原生多币种定价、能力规格、评测基准、生命周期与品牌合规 SVG 图标注册表。

`CCH-HQ/model-registry` 是面向社区与下游生态的权威公开元数据仓库，统一收录 AI 实验室、组织机构、产品家族、公开模型、固定权重快照、API 服务提供商、独立计量资源、原生币种价目表、法定节假日日历、评测基准与结果、开放词表、品牌授权核验后的 SVG 图标资产，以及永久保存的双时态变更历史。

## 项目愿景与第一阶段（Phase 1）边界

本仓库坚持一条核心原则：**每一条经核实的公开事实只在其权威源文件中维护一次**，其余 JSON Schema、双语字段词典、派生 SVG 图标、编译后的确定性 JSON 分发产物、变更影响分析与审计报告全部由工具链确定性生成。

- **第一阶段包含（In Scope）**：
  - 基于严格 Zod 4 模式、跨文件语义与时间规则以及可确定性重放双时态历史的规范 JSONC 源文件。
  - 全链路校验工具（`bun run check`、`bun run lint`、`bun run compat:cchp`、单元测试与 T01–T28 验收测试套件）。
  - **确定性编译 JSON 分发产物**：每次向 `main` 提交代码时，通过 `bun run build:json` 自动构建确定性 JSON 包并经 GitHub Actions / GitHub Releases 发布（`dist/` 构建产物永不提交进 git 仓库）。
  - 双轨治理机制（`governance/trust-policy.jsonc`）、按任务切分的 Agent Skills（`.agents/skills/`）以及中英双语 GitHub Issue 与 Pull Request 模板。
- **第一阶段明确排除（Out of Scope）**：
  - **自动网页爬虫或抓取器**：所有数据均来自人工贡献者或受信 Agent 直接核验的一手公开来源。
  - **Web 前端或可视化 UI 渲染**：下游应用基于发布的 JSON 产物自行构建面板、目录或价格浏览页。
  - **下游 CCHP Cloud Pricing Table（CPT）导出器**：源数据模型保持中立，不被任何单一消费方字段污染；与 CCHP CPT 的兼容性通过 `compat/cchp/` 进行独立、非阻断审计。

## 收录什么 vs. 不收录什么

| 类别 | 收录范围（Include） | 不收录范围（Exclude） | 原因说明（Why） |
|---|---|---|---|
| **AI 模型** | 覆盖全部 AI 模态与任务（大语言模型、多模态、推理、生图、视频、音频、实时语音、ASR、TTS、向量嵌入、重排、OCR、世界模型、3D 等）；公开商用 GA 模型、开源权重模型、经核验的社区衍生模型（须具独立作者、模型卡与可追溯基座模型），以及**尚未公布价格的公开宣布 / 邀请制 / 研究预览模型**（如 `GPT-Ada`、`SeedWorld 1.0 Preview`）。 | NDA 保密协议或企业定制私下报价；未经核实的爆料、传闻或匿名截图；缺少模型卡或无法追溯基座模型的社区二次搬运产物。 | 本仓库是公开可审计的事实源。提前收录已公开发布但尚未定价的预览模型，可第一时间沉淀技术规格、安全评估与发布事实；拒绝传闻则守住事实底线。 |
| **提供商与渠道** | 全部公开 API 平台——包括模型厂官方直连、托管云合作伙伴、开源权重托管商、代理转售商、中转与聚合平台——按每个服务独立标注五维渠道属性（`origin`、`sale`、`operation`、`routing`、`authorization`）。 | 将代理商或聚合平台页面当作模型厂官方发布日期、原生能力或下线退役证据；给整家公司贴单一永久的“官方/代理”标签。 | 同一平台常同时提供自研直连、开源自托管与第三方转售服务；按服务隔离权限才能杜绝跨平台数据污染。 |
| **定价与计费资源** | 各官方结算币种原生报价（`CNY`、`USD`、`EUR` 等）、独立计费资源（联网搜索、代码容器、文件存储、微调等）、整单阶梯（`whole_request`）与分段累进（`graduated`）阶梯价、结合法定节假日日历的峰谷分时定价，以及显式折扣叠加规则。 | 经汇率换算生成的价格；为未定价、候补名单或需商务询价的模型编造 `"0"` / `$0` 假价格；复制其他卖家或渠道的报价。 | 虚假 `"0"` 价格和静默汇率换算会直接破坏下游计费系统，并掩盖真实的商业计价条款。 |
| **模型描述** | 基于结构化事实原创撰写、按 CC0-1.0 发布的**简体中文 + 英文**双语描述，并通过 `descriptionBasis` 指纹追踪事实变动。 | 原文照搬厂商营销文案；在描述中写入实时价格、折扣、榜单分数/排名、实时可用性/灰度状态，或会随时间过期的营销最高级（`最新`、`最先进`、`最强`、`SOTA`、`latest`、`state-of-the-art`）。 | 确保描述文本版权清晰（CC0-1.0）、长期有效，且永不与结构化字段自相矛盾。 |
| **评测与生命周期** | 严格三层隔离的评测结果（`self_reported`、`third_party_independent`、`benchmark_maintainer`）与带观测日期的排行榜快照；具明确作用域和官方公告依据的弃用、退役、延期、撤回与恢复事件。 | 混合不同思考预算/脚手架的综合均分；将竞技场人工偏好分写成静态数据集分数；仅凭新模型发布、`legacy` 标签、页面 404 或聚合站状态推断退役。 | 保障评测方法论的可比性，防止误报模型停服或下线。 |
| **图标与仓库产物** | 经品牌权利核验并显式标注 `redistribution` 与 `modification` 的 SVG 资产、开放词表（`vocab/`）与永久双时态历史（`history/`）。 | 未获再分发授权的第三方 `.svg` 文件（`linkOnly` / `pending`）；下游 CPT 导出器、前端 UI 或爬虫代码；提交进 git 的 `dist/` 或 `generated/` 构建产物。 | 严格遵守商标与版权边界，同时保持 git 历史整洁、减少合并冲突。 |

## 哪些可以更新 vs. 哪些可以 / 绝对不能删除

| 操作类型 | 适用范围与规则 | 原因说明（Why） |
|---|---|---|
| **可以更新（CAN Update）** | 为原本未定价的预览模型补充正式价目表；更新价目表、阶梯与分时规则（通过 `effective.from`/`until` 与 `history/` 保留旧版本）；当更高级别官方来源发布时升级发布日期（保留 `earlierSignals`）；用一手 API 文档补全规格以替换 `inherited`/`unknown` 并同步刷新 `descriptionBasis` 与中英双语描述；更新滚动 `callId` 绑定目标；追加生命周期事件（弃用、延期、撤回、恢复）；新增评测结果与榜单快照；补充经授权核验的图标变体；更新 `coverage/` 状态。 | AI 模型生态持续演进，采用增量、带时间作用域的更新方式既能保持现行数据准确，又完整保留历史事实。 |
| **绝对不能删除（NEVER Delete）** | 已发布或已退役的模型、快照、产品家族、组织、提供商、服务、评测基准、历史价目表、永久 `history/**` 记录以及仍被引用的 `sources/**` 一手来源。即使厂商更名或转移产品归属，也**严禁**重命名或删除稳定的 `<ns>/<id>` 标识符。 | 双时态 `(asOf, knownAt)` 历史重放、历史账单核对与下游稳定引用都依赖历史实体的永久留存。下线模型一律通过经核验的退役事件或 `effective.until` 标注，绝不使用 `git rm`。 |
| **可以删除（MAY Delete）** *（须在 PR 中写明理由）* | 误建的重复条目（先将事实合并至规范条目后再删）；经证实为捏造、传闻或错误合并的异常记录；违反品牌权利误提交的第三方 `.svg` 文件（须保留 `.jsonc` 并将权利标为 `linkOnly` 或 `pending`）；`coverage/` 中已解决的 `pendingItems` 条目；无任何引用的临时测试草稿。 | 仅用于清理确凿错误与版权违规，同时在 git 与 PR 评审记录中保留完整审计痕迹。 |

## 核心设计支柱

1. **JSONC + Bun + TypeScript + Zod 4 → JSON Schema 与双语字段词典**：采用兼顾人类阅读与机器校验的 JSONC 源文件（局部 AST 编辑保留 `//` 与 `/* */` 注释，禁止尾逗号、重复键与非安全整数，金额与倍率一律采用十进制字符串），以 19 个严格 Zod 4 输入模式（`z.strictObject`、`io: "input"`）作为单一事实源，自动生成 JSON Schema Draft 2020-12（`editor/*.schema.json`）和双语字段词典（`docs/fields/*.md`）。
2. **零枚举修改扩展（Zero-Enum-Edit）**：实验室、提供商、任意深度产品家族树、全模态模型、评测基准、图标变体与开放词表（`vocab/`）全部按目录结构与强类型引用（`org:<ns>/<id>`、`family:<ns>/<id>`、`model:<ns>/<id>`、`provider:<ns>/<id>`、`service:<ns>/<id>/<key>`、`calendar:<ns>/<id>`、`source:<ns>/<key>#<locator>`）自动发现，新增实体或词条无需改动任何中心枚举。
3. **双时态历史（`asOf` / `knownAt`）与 JSON Pointer 细粒度证据权限**：来源权威按 JSON Pointer 最长前缀匹配校验，子字段覆盖独立校验且失败时**绝不回退**到父级来源；结构化 `history/` 记录支持按业务生效时间（`asOf`）和知识入库时间（`knownAt`）双重重放并校验一致性。
4. **诚实的能力继承机制**：新模型默认锚定前代版本修订号（`inherits: { from, revision }`）继承已知能力，绝不把新闻稿未提及的功能误标为 `false`；仅在有明确移除证据时显式写 `false`，存在冲突或待核实时写 `"unknown"`，集合类字段使用 `{ add, remove, replace }` 补丁，并在前代修订变化时通过 `bun run registry impact` 发出漂移提示。
5. **证据驱动的生命周期与硬截止自动退役**：生命周期状态严格依据对应作用域的官方公告。具备明确截止时间的 `hard` 退役通知在 `asOf >= deadline` 时按时区边界自动评估为 `retired`（`deadlineElapsed`）；延期、撤回与恢复通过 `supersedes` / `retracts` 串联留痕。`tentative`、`not_before`、`pending`、`legacy` 标签或文档移除永不触发自动退役。
6. **原生多币种、多阶梯与法定节假日峰谷定价**：每个官方结算币种（`CNY`、`USD`、`EUR` 等）独立建表、零汇率换算。原生支持 `whole_request`（整单换档）与 `graduated`（分段累进）阶梯价、缓存 token 是否计入阶梯阈值、结合法定节假日日历的峰谷分时（如 `Asia/Shanghai` + `calendar:cn/statutory-2026` / `2027`、`makeupWorkdaysAsWorkdays`、`timeBasis`），以及显式折扣组合规则（`stack`、`exclusive`、`replace`、`unconfirmed`）。
7. **未定价 / 公开预览模型原生支持**：对于已公开发布技术、安全评估或邀请制预览信息但尚未公布定价的模型（例如 `GPT-Ada`、`SeedWorld 1.0 Preview`），可先完整录入 `model.jsonc` 事实、可选录入带 `pricingStatus: "unpriced"` 的调用 ID 绑定，并在 `coverage/` 中标记 `status: "unpriced"`，**绝不编造 `$0` 假价格**；待官方公布定价后增量补齐价目表并更新状态即可。
8. **强制原创双语描述（`zh-CN` + `en`）**：每个正式模型必须同步提交原创、地道的简体中文与英文描述，遵守 7 项内容核对清单、禁词检查与 `descriptionBasis` 数值指纹追踪。
9. **确定性、品牌合规的 SVG 图标流水线**：支持确定性生成多变体图标（`mono.svg`、`color.svg`、`square-bg.svg` 及任意自定义变体），执行严格 XML 白名单净化（`fast-xml-parser`）、确定性资产前缀 ID 重写（`mr-<8hex>-`）、亮色（`#FFFFFF`）与暗色（`#0B0F17`）背景可见性检查，以及 `redistribution` × `modification` 品牌授权硬门禁。
10. **双轨治理（`governance/trust-policy.jsonc`）**：社区 Pull Request（`role: "community"`）与限定数据目录的受信 Agent 直写（`role: "trusted_agent"`）执行完全一致的 Schema、语义、Lint、影响分析与路径权限门禁。

## 仓库目录结构

```text
org/<ns>/<id>/org.jsonc                              # 实验室、公司、评测维护方与社区作者
families/<ns>/<id>/family.jsonc                      # 任意深度产品家族树与计算型家族指针
models/<ns>/<id>/model.jsonc                         # 公开模型（规格、继承、中英双语描述）
models/<ns>/<id>/snapshots/<key>.jsonc               # 公开模型下的固定权重/日期快照
models/<ns>/<id>/events/<key>.jsonc                  # 作用域明确的弃用、退役、延期、恢复事件
providers/<ns>/<id>/provider.jsonc                   # API 平台品牌、运营主体、官方目录与品牌资产
providers/<ns>/<id>/services/<key>/service.jsonc     # 五维渠道分类、协议、端点与速率限制
providers/<ns>/<id>/services/<key>/bindings/*.jsonc  # 原样保留的 callId 绑定与滚动别名迁移
providers/<ns>/<id>/services/<key>/prices/*.jsonc    # 原生币种价目表、阶梯价、分时与折扣组合规则
resources/<ns>/<id>/resource.jsonc                   # 独立计量计费资源（联网搜索、代码容器、存储等）
calendars/<ns>/<id>.jsonc                            # 法定节假日与调休工作日历
benchmarks/<ns>/<id>/benchmark.jsonc                 # 评测基准与排行榜定义
results/<ns>/<benchmark>/<key>.jsonc                 # 三层隔离的评测成绩与带日期榜单快照
sources/<ns>/<key>.jsonc                             # 可复用官方一手来源与修订记录
vocab/<domain>/<ns>/<key>.jsonc                      # 开放词表（计费单位、计费项、任务、模态、特性等）
history/<kind>/<ns>/<id>/<change>.jsonc              # 永久双时态结构化变更日志（asOf + knownAt）
coverage/<ns>/<key>.jsonc                            # 各厂商官方目录覆盖率与分母审计清单
<entity>/icons/<variant>.jsonc                       # SVG 图标元数据、品牌权利声明、手动原图或合成配方
schemas/                                             # Zod 4 严格输入模式与 JSONC 解析器（单一事实源）
rules/                                               # 加载器、权威校验、继承、定价、生命周期、历史与覆盖率引擎
tools/                                               # Schema/字段文档生成器、SVG 流水线、注册表 CLI 与 JSON 构建器
editor/                                              # 自动生成的 JSON Schema Draft 2020-12 校验文件
docs/fields/                                         # 自动生成的中英双语字段词典
compat/cchp/                                         # 独立、非阻断的 CCHP CPT 兼容基线审计
fixtures/  tests/                                    # 测试样例、单元测试与 T01–T28 验收测试套件
governance/trust-policy.jsonc                        # 双轨写入授权策略与受保护路径清单
.github/ISSUE_TEMPLATE/                              # 中英双语 GitHub Issue 表单（5 套表单 + 配置）
.github/PULL_REQUEST_TEMPLATE.md                     # 中英双语 PR 清单、增改删判定与一手来源表
.github/workflows/                                   # CI、PR 影响分析、每日时间门禁与 JSON 发布流水线
.agents/skills/                                      # 6 套按任务切分的 Agent Skills（规则、正反例与辅助脚本）
AGENTS.md  CONTRIBUTING.md  CONTRIBUTING.zh-CN.md    # 规范性 Agent 总指南与中英双语贡献指南
LICENSE  LICENSE-DATA  TRADEMARKS.md                 # 代码 MIT、自创数据 CC0-1.0 与第三方品牌权属声明
```

> 本地生成的构建产物目录（`generated/`、`dist/`、`build/`）均已加入 `.gitignore`，严禁提交至 git。

## 快速开始与 CLI 命令速查

**环境要求**：[Bun](https://bun.sh/) `1.5+`（CI 固定版本为 `1.5.0`）、Git；如需修改 `.github/workflows/*.yml`，建议安装 `actionlint`。

```sh
# 锁定依赖安装且不执行不受信任的生命周期脚本
bun install --frozen-lockfile --ignore-scripts

# 运行完整本地验证门禁
bun run check && bun run lint
```

| 命令 | 用途 |
|---|---|
| `bun run check` | 全量验证套件：依次运行 `typecheck` → `schema:check` → `fields:check` → `icons:check` → `registry check` → `compat:cchp` → `bun test`（含单元测试与 T01–T28 验收测试）。 |
| `bun run lint` | 使用 Biome 检查 `schemas/`、`rules/`、`tools/`、`compat/`、`tests/` 的代码格式与静态规范。 |
| `bun run build:json` | 在本地 `dist/` 生成确定性编译 JSON 分发产物（与 `main` 提交自动发布的产物一致，请勿提交 `dist/`）。 |
| `bun run typecheck` | TypeScript 严格类型检查（`tsc --noEmit`）。 |
| `bun run schema` / `bun run schema:check` | 重新生成或校验 `editor/*.schema.json`（JSON Schema Draft 2020-12，`io: "input"`）。 |
| `bun run fields:gen` / `bun run fields:check` | 根据 Zod 4 字段元数据重新生成或校验 `docs/fields/*.md` 双语字段词典。 |
| `bun run icons:build` / `bun run icons:check` | 确定性生成派生 SVG 到 `generated/icons/`，或在隔离临时目录中校验确定性、XML 安全性、品牌授权与亮暗可见性。 |
| `bun run registry find <query>` | 模糊/精确去重检索实体名称、别名、原样 `callId`、提供商与产品家族。 |
| `bun run registry new <kind> <path-or-id>` | 生成带字段提示的最小合规 JSONC 模板（零中心枚举改动）。 |
| `bun run registry impact [--base <ref>]` | 分析传递依赖、继承漂移、`descriptionBasis` 漂移、受影响报价与绑定、家族指针变动及退役影响。 |
| `bun run registry check [--changed] [--base <ref>] [--as-of <iso>] [--known-at <iso>]` | 执行全量或增量（`--changed`）L1/L2/L3 校验，涵盖 JSONC 语法、引用、来源权威、定价、分时日历、双语描述与双时态历史重放。 |
| `bun run registry history replay <entityRef> [--as-of <iso>] [--known-at <iso>]` | 从永久 `history/` 日志按 `(asOf, knownAt)` 重建实体的双时态状态。 |
| `bun run registry coverage` | 输出各厂商模型、定价（`covered` / `unpriced` / `inquiry_only` / `pending`）、发布日期精度、绑定核验与图标覆盖率报告。 |
| `bun run compat:cchp` | 运行独立的 CCHP CPT 附录 A/B 兼容基线审计（对合规新增公开词表项仅提示不阻断）。 |
| `bun test` | 运行全部单元测试及 T01–T28 端到端验收测试（`tests/acceptance-t01-t28.test.ts`）。 |

## CI 门禁、每日时间巡检与产物发布

- **每次提交与 PR（[`.github/workflows/ci.yml`](.github/workflows/ci.yml)）**：校验 `governance/trust-policy.jsonc` 写入路径权限，执行全量 `bun run check`（含单元测试与 T01–T28 验收测试）及 `bun run lint`；修改工作流文件时同步执行 `actionlint` 静态检查。
- **每次 Pull Request（[`.github/workflows/pr-impact.yml`](.github/workflows/pr-impact.yml)）**：自动执行 `bun run registry impact --base origin/main` 与 `bun run registry check --changed --base origin/main`，并将影响范围摘要直接写入 GitHub Step Summary。
- **每日定时时间巡检（[`.github/workflows/scheduled-temporal-check.yml`](.github/workflows/scheduled-temporal-check.yml)）**：每日 `01:00 UTC` 自动触发（也支持带 `as_of` 参数手动触发），在零文件变更的情况下自动发现已到期的 `hard` 退役截止日（`asOf >= deadline`）、即将过期的法定节假日日历与覆盖率缺口。
- **每次 `main` 提交（确定性 JSON 产物发布）**：校验通过后运行 `bun run build:json` 构建确定性 JSON 分发包，并通过 GitHub Actions / GitHub Releases 自动发布，供下游生态零耦合消费。

## 参与贡献、Agent Skills 与 Issue 模板

人类贡献者与 AI Agent 请优先查阅：
- **[CONTRIBUTING.zh-CN.md](CONTRIBUTING.zh-CN.md)** / **[CONTRIBUTING.md](CONTRIBUTING.md)** — 完整分步贡献指南、全部 6 类场景实操（含未定价预览模型）与证据冲突决策表。
- **[AGENTS.md](AGENTS.md)** — 精简版 RFC 2119 规范总则、写入权限边界与标准 CLI 工作流。
- **[docs/fields/README.md](docs/fields/README.md)** — 自动生成的 19 个实体模式双语字段词典。

### 按任务切分的 Agent Skills（`.agents/skills/`）

| Skill | 适用任务范围 |
|---|---|
| [`manage-entities`](.agents/skills/manage-entities/SKILL.md) | 组织、实验室、提供商、任意深度产品家族、评测基准与开放词表 |
| [`record-model`](.agents/skills/record-model/SKILL.md) | 已定价与未定价预览模型、固定快照、前代继承、能力规格与社区衍生模型 |
| [`maintain-offers`](.agents/skills/maintain-offers/SKILL.md) | API 服务、五维渠道分类、原样调用 ID 绑定、原生多币种价目表、峰谷日历与独立计费资源 |
| [`verify-events-and-results`](.agents/skills/verify-events-and-results/SKILL.md) | 作用域明确的生命周期事件（弃用/退役/延期/撤回/恢复）与三层隔离评测成绩/榜单快照 |
| [`write-descriptions`](.agents/skills/write-descriptions/SKILL.md) | 强制原创 `zh-CN` + `en` 双语描述、7 项核对清单与 `descriptionBasis` 数值指纹追踪 |
| [`manage-icons`](.agents/skills/manage-icons/SKILL.md) | 品牌授权核验、手动原图 SVG、确定性合成配方与 `icons:build` / `icons:check` 校验 |

### GitHub Issue 与 Pull Request 模板

- **Pull Request 模板**：[`.github/PULL_REQUEST_TEMPLATE.md`](.github/PULL_REQUEST_TEMPLATE.md)
- **Issue 表单入口配置**：[`.github/ISSUE_TEMPLATE/config.yml`](.github/ISSUE_TEMPLATE/config.yml)
- **新增模型或厂商（含未定价预览模型）**：[`.github/ISSUE_TEMPLATE/new-model-or-lab.yml`](.github/ISSUE_TEMPLATE/new-model-or-lab.yml)
- **价格、规格或描述更新**：[`.github/ISSUE_TEMPLATE/price-or-spec-update.yml`](.github/ISSUE_TEMPLATE/price-or-spec-update.yml)
- **弃用或退役通知**：[`.github/ISSUE_TEMPLATE/deprecation-or-retirement.yml`](.github/ISSUE_TEMPLATE/deprecation-or-retirement.yml)
- **品牌图标或授权申请**：[`.github/ISSUE_TEMPLATE/icon-or-rights.yml`](.github/ISSUE_TEMPLATE/icon-or-rights.yml)
- **数据纠错或重复条目清理**：[`.github/ISSUE_TEMPLATE/data-error-or-duplicate.yml`](.github/ISSUE_TEMPLATE/data-error-or-duplicate.yml)

## 许可协议与商标声明

- **代码、Schema、规则引擎、工具与测试**：[MIT 协议](LICENSE)
- **原创结构化元数据与原创中英双语描述**：[CC0 1.0 通用公共领域奉献](LICENSE-DATA)
- **第三方品牌 Logo、商标、模型权重与引用材料**：不包含在 MIT 与 CC0 授权范围内；详见 [TRADEMARKS.md](TRADEMARKS.md) 及各资产权利元数据。
