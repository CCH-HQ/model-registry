[English](CONTRIBUTING.md) | [简体中文](CONTRIBUTING.zh-CN.md)

# CCH-HQ Model Registry 贡献指南

欢迎参与 `CCH-HQ/model-registry`！本仓库是一个开源、由社区共同维护、严格以一手公开来源为依据的 AI 模型元数据、能力规格、原生多币种定价、评测基准、生命周期事件与品牌合规 SVG 图标注册表。人类贡献者与经授权的 AI Agent 遵循**完全一致**的证据标准与自动化质量门禁。

如需查阅面向 AI Agent 与维护者的精简版 RFC 2119 规范总则，请参阅 [AGENTS.md](AGENTS.md)；如需了解项目整体架构，请参阅 [README.zh-CN.md](README.zh-CN.md)。

---

## 1. 许可协议与法律权属边界

本仓库严格区分工具代码、贡献者原创数据/文案与第三方品牌资产：

| 资产类别 | 许可协议 | 适用范围 |
|---|---|---|
| **工具链、Schema、规则引擎、测试与 CI** | [MIT 协议](LICENSE) | `schemas/`、`rules/`、`tools/`、`compat/`、`tests/`、`.github/` |
| **原创结构化事实与原创中英双语描述** | [CC0 1.0 通用公共领域奉献](LICENSE-DATA) | 贡献者基于公开事实编写的 JSONC 元数据及原创 `zh-CN` / `en` 描述文案 |
| **第三方 Logo、商标、模型权重、外部模型卡与引用原文** | **不包含在 MIT 与 CC0 中** | 详见 [TRADEMARKS.md](TRADEMARKS.md) 与各资产权利元数据（`*/icons/*.jsonc`） |

**贡献者声明：**
- 仅提交您基于经核实公开事实**原创撰写**的描述文案，严禁整段照搬厂商营销介绍或受版权保护的模型卡原文。
- 严格区分一手来源 URL、简短事实摘录（`rawStatusText`、`locator`）与按 CC0 奉献的原创描述文本。
- 仅在 `redistribution` 为 `allowed`、`attributed`（用于指名识别品牌的官方商标 SVG，且顶部包含规范的 XML 来源与版权/商标归属注释）或 `originalOnly` 时方可向仓库提交第三方 `.svg` 文件；当授权状态为 `linkOnly` 或 `pending` 时，仅可提交 `<variant>.jsonc` 元数据文件，**绝不可提交 `.svg` 原图**。

---

## 2. 收录什么 vs. 不收录什么

| 类别 | 收录范围（Include） | 不收录范围（Exclude） | 原因说明（Why） |
|---|---|---|---|
| **AI 模型** | 全部 AI 模型类别与模态（大语言模型、多模态、推理、生图、视频、音频、实时语音、ASR、TTS、向量嵌入、重排、OCR、世界模型、3D 等）；公开商用 GA 模型、开源权重模型、经核验的社区衍生模型（须具独立作者、模型卡链接、开源协议与可追溯基座模型），以及**尚未公布价格的公开宣布 / 邀请制 / 研究预览模型**（如 `GPT-Ada`、`SeedWorld 1.0 Preview`）。 | NDA 保密协议或企业定制私下报价；未经核实的爆料、传闻或匿名截图；缺少模型卡或无法追溯基座模型的社区二次搬运产物。 | 提前收录已公开宣布但尚未定价的预览模型，可第一时间沉淀技术、发布与安全事实；拒绝传闻与私下协议则保证全部条目公开可审计。 |
| **API 平台、组织与监控目录** | 全部公开 API 平台——模型厂官方直连、托管云伙伴、开源权重托管商、代理转售商、中转站与聚合平台——按每个服务独立标注五维渠道属性（`origin`、`sale`、`operation`、`routing`、`authorization`），并在每个模型厂商组织与 API 提供商上维护结构化 `watchSources[]` 更新追踪地址。 | 将代理商或聚合平台页面当作模型厂官方发布日期、原生能力或退役停服证据；给整家公司贴单一永久的“官方/代理”标签；在本仓库内实现网页爬虫或轮询执行代码。 | 同一平台往往同时运营官方直连、开源自托管与第三方转售服务；按服务隔离权限可防事实污染，纯声明式 `watchSources` 目录让外部更新监控工具与数据仓库清晰解耦。 |
| **定价与计费资源** | 独立核算的官方原生币种价目表（`CNY`、`USD`、`EUR` 等）、独立计量计费资源（联网搜索、代码容器、文件/向量存储、微调等）、整单换档（`whole_request`）与分段累进（`graduated`）阶梯价、法定节假日峰谷分时规则与显式折扣组合规则。 | 经汇率换算得出的价格；为未定价、候补名单或需商务询价的模型编造 `"0"` / `$0` 假价格；抄录其他卖家或渠道报价。 | 静默汇率换算与虚假 `"0"` 价格会直接破坏下游计费核算，掩盖真实的商业计价规则。 |
| **模型描述** | 基于结构化事实原创撰写、按 `descriptionBasis` 数值指纹追踪的简体中文（`zh-CN`）与英文（`en`）双语描述。 | 原文抄袭厂商营销文案；写入当前价格、折扣、评测分数/排名、实时可用性/开放状态，或会随时间失效的最高级宣传词（`最新`、`最先进`、`最强`、`SOTA`、`latest`、`state-of-the-art`）。 | 保障文案符合 CC0-1.0 版权洁净要求、长期有效，且永不与结构化字段冲突。 |
| **评测与生命周期** | 严格三层隔离的评测成绩（`self_reported`、`third_party_independent`、`benchmark_maintainer`）、带观测日期的排行榜快照，以及作用域明确的官方生命周期事件。 | 将不同思考预算或脚手架混算为一个均分；把竞技场偏好分标成静态数据集成绩；仅凭新模型发布、`legacy` 标识、页面 404 或聚合站状态推断退役。 | 维护评测方法论的可比性，杜绝误报停服与下线。 |
| **图标、词表与构建产物** | 为每个模型厂商 `org` 与 API `provider` 强制提供图标记录（CI 强制检查 `VENDOR_MISSING_ICON`），优先提供安全净化的 **SVG** 资产（开放授权 `allowed` 覆盖 `color`、`mono`、`square-bg` 3 个核心变体，或官方品牌标志 `attributed` 并在顶部附规范 XML 来源与版权/商标归属注释）；同时收录开放词表（`vocab/`）与永久双时态变更日志（`history/`）。 | 缺少图标的模型厂商或提供商；`allowed` / `attributed` 缺少所需核心变体的不完整 SVG 集（`ICON_SVG_INCOMPLETE_VARIANTS`）；`attributed` SVG 缺少规范 XML 归属注释（`MISSING_ATTRIBUTION_COMMENT`）；在 `linkOnly` / `pending` 下提交 `.svg` 文件；下游 CPT 导出器、前端 UI 应用、网页爬虫代码，或提交进 git 的 `dist/` / `generated/` 构建产物。 | 确保所有模型厂商与提供商均具备完整视觉品牌覆盖，同时严守商标版权署名合规底线并保持仓库历史清晰。 |

---

## 3. 哪些可以更新 vs. 哪些可以 / 绝对不能删除

| 操作类型 | 允许 / 禁止范围 | 原因说明（Why） |
|---|---|---|
| **可以更新（CAN Update）** | 当原本未定价的预览模型正式公布价格时增量补齐价目表；更新价目表、阶梯与分时规则（通过价目表 `term.effectiveFrom`/`term.effectiveUntil`、绑定 `effective.from`/`effective.until` 与 `history/` 保留历史条款）；更高级别官方来源发布后升级发布日期（保留 `earlierSignals`）；根据一手 API 文档补齐规格以替换 `inherited`/`unknown`，并同步刷新 `descriptionBasis` 与中英双语描述；更新滚动 `callId` 绑定目标；追加生命周期事件（弃用、延期、撤回、恢复）；新增评测记录或新日期榜单快照；补充授权核验通过的图标变体；更新 `coverage/` 覆盖状态。 | 增量与带生效时间区间的更新能确保现行事实实时准确，同时完整保留历史追溯链路。 |
| **绝对不能删除（NEVER Delete）** | 已发布或已退役的模型、快照、产品家族、组织、提供商、服务、评测基准、历史价目表、永久 `history/**` 日志以及仍被引用的 `sources/**` 一手来源。即使厂商更名或产品转移归属，也**严禁**重命名或删除稳定的 `<ns>/<id>` 标识符。 | 双时态 `(asOf, knownAt)` 状态重放、历史账单审计及下游稳定引用均依赖历史实体的永久留存。退役实体一律通过经核验的 `retired` 事件、价目表 `term.effectiveUntil` 或绑定 `effective.until` 标注，绝不使用 `git rm`。 |
| **可以删除（MAY Delete）** *（须在 PR 中明确说明理由）* | 误建的重复条目（须先将已核实事实合并至规范条目后再删）；经证实为捏造、传闻或错误合并的记录；违反品牌权利误提交的第三方 `.svg` 文件（保留 `.jsonc` 并将权利标为 `linkOnly` 或 `pending`）；`coverage/` 中已解决的 `pendingItems` 条目；无任何引用的临时测试样例。 | 仅用于清除确凿错误与版权违规，同时通过 git 与 PR 评审留存完整审计记录。 |

---

## 4. 双轨写入路径与统一质量门禁

仓库写入权限完全由 [governance/trust-policy.jsonc](governance/trust-policy.jsonc) 声明，并由 [.github/CODEOWNERS](.github/CODEOWNERS) 同步镜像保护：

1. **社区 Pull Request（`role: "community"`）**
   - Fork 或新建分支，完成聚焦的 JSONC 修改，在本地通过全部检查后，按 [.github/PULL_REQUEST_TEMPLATE.md](.github/PULL_REQUEST_TEMPLATE.md) 提交 Pull Request。
   - CI 自动执行信任策略路径检查、全量 `bun run check`、`bun run lint`、`actionlint`（修改工作流时），并在 PR Summary 中输出影响分析报告（`bun run registry impact --base origin/main` + `bun run registry check --changed --base origin/main`）。
   - 维护者复核一手来源后合入。
2. **维护者与限定范围的受信 Agent 直写（`role: "maintainer"` / `role: "trusted_agent"`）**
   - 登记在 [governance/trust-policy.jsonc](governance/trust-policy.jsonc) 中的受信 Agent 仅被授权直写**数据目录**（`org/**`、`families/**`、`models/**`、`providers/**`、`resources/**`、`calendars/**`、`benchmarks/**`、`results/**`、`sources/**`、`vocab/**`、`history/**`、`coverage/**`）。
   - 受信 Agent 被 CI 与 `CODEOWNERS` 严格禁止修改受保护路径（`schemas/**`、`rules/**`、`tools/**`、`compat/**`、`governance/**`、`.github/**`、`package.json`、`bun.lock`、`tsconfig.json`、`LICENSE`、`LICENSE-DATA`、`TRADEMARKS.md`）。
   - 直写必须基于当前最新 `main` 头运行完全一致的 `impact`、`check` 与 `lint` 检查；若推送前 `main` 已推进，必须变基并重算影响后再落地。

---

## 5. 端到端贡献与维护工作流

每一次提交均遵循统一的 6 步闭环流程：

1. **一手来源网页核验**：直接查阅官方一手文档（实验室新闻稿、官方博客、API 更新日志、模型卡、认证官方社媒、官方定价页或官方品牌指南）。严禁凭模型训练记忆或代理商页面推导模型厂官方事实。
2. **检索注册表去重**：执行 `bun run registry find "<名称或调用ID>"`，确认目标实体、别名、快照或绑定是否已存在，避免重复建档。
3. **判定操作类型（`ADD` / `UPDATE` / `DELETE`）**：对照第 2、3 节判断应新增、更新还是纠错删除。如需先提报需求或讨论存疑证据，请使用 `.github/ISSUE_TEMPLATE/` 下的双语 Issue 表单：
   - [新增模型或厂商（含未定价预览模型）](.github/ISSUE_TEMPLATE/new-model-or-lab.yml)
   - [价格、规格或描述更新](.github/ISSUE_TEMPLATE/price-or-spec-update.yml)
   - [弃用或退役通知](.github/ISSUE_TEMPLATE/deprecation-or-retirement.yml)
   - [品牌图标或授权申请](.github/ISSUE_TEMPLATE/icon-or-rights.yml)
   - [数据纠错或重复条目清理](.github/ISSUE_TEMPLATE/data-error-or-duplicate.yml)
   - [Issue 表单入口配置](.github/ISSUE_TEMPLATE/config.yml)
4. **遵循 MUST / MAY / MUST NOT 规则进行编辑**：
   - 严格 JSONC：UTF-8 编码、2 空格缩进、末尾换行、**禁止尾逗号**、**禁止重复键**、金额与倍率一律采用**十进制字符串**（如 `"0.3"`、`"1.25"`，禁止浮点数与 `1e-3`）。
   - 局部最小改动并保留注释：修改人民币（`CNY`）价格时，必须保持美元（`USD`）报价、相邻注释与无关时间戳字节级不变。
   - 严禁手动编辑自动生成文件（`editor/*.schema.json`、`docs/fields/*.md`、`generated/icons/**`、`dist/**`）。
5. **运行本地全套自检**：依次运行 `impact`、`icons:check`（如涉及图标）、`registry check --changed --base origin/main`、`check`、`lint`、`build:json`，并在修改工作流时运行 `actionlint`。
6. **提交 Pull Request**：完整填写 [.github/PULL_REQUEST_TEMPLATE.md](.github/PULL_REQUEST_TEMPLATE.md) 中的增改删操作判定、受影响的强类型引用、一手来源证据表与 `bun run registry impact` 输出（授权主体按策略执行直写）。

---

## 6. 环境要求、初始化与全量校验命令

- **前置依赖**：[Bun](https://bun.sh/) `1.5+`（CI 锁定 `1.5.0`）、Git；如修改 `.github/workflows/*.yml`，建议安装 [`actionlint`](https://github.com/rhysd/actionlint)。

```sh
# 锁定版本安装依赖，并禁用不受信任的 postinstall 脚本
bun install --frozen-lockfile --ignore-scripts

# 运行全量本地验证门禁（提交 PR 或直写前必须全部通过）
bun run check

# Biome 代码格式与静态检查（改动 TypeScript 代码时必跑）
bun run lint

# 本地验证确定性编译 JSON 分发产物（输出至被忽略的 dist/，切勿提交 dist/）
bun run build:json
```

| 命令 | 校验 / 生成内容 |
|---|---|
| `bun run check` | 完整验证门禁：`typecheck` + `schema:check` + `fields:check` + `icons:check` + `registry check` + `compat:cchp` + `bun test`（含 T01–T28 验收测试）。 |
| `bun run lint` | 使用 Biome 检查 `schemas/`、`rules/`、`tools/`、`compat/` 与 `tests/` 的格式和代码规范。 |
| `bun run build:json` | 在本地被 `.gitignore` 忽略的 `dist/` 目录生成确定性编译 JSON 产物（与 `main` 提交自动发布的产物一致）。 |
| `bun run typecheck` | TypeScript 严格类型检查（`tsc --noEmit`）。 |
| `bun run schema` / `bun run schema:check` | 重新生成或校验 `editor/*.schema.json`（JSON Schema Draft 2020-12，`io: "input"`）。 |
| `bun run fields:gen` / `bun run fields:check` | 根据 Zod 4 元数据重新生成或校验 `docs/fields/*.md` 双语字段词典。 |
| `bun run icons:build` / `bun run icons:check` | 生成派生 SVG 到 `generated/icons/`，或在隔离临时目录校验双构建确定性、XML 白名单安全性、资产前缀 ID、品牌授权与亮暗对比度。 |
| `bun run registry find <query>` | 检索现有实体、别名、原样 `callId`、提供商与产品家族，防止重复创建。 |
| `bun run registry new <kind> <path-or-id>` | 按规范路径生成带字段注释的最小合规 JSONC 模板。 |
| `bun run registry impact --base origin/main` | 报告传递依赖、继承漂移、`descriptionBasis` 漂移、受影响的报价/绑定、家族指针变化及退役影响。 |
| `bun run registry check --changed --base origin/main` | 对变更文件及其反向依赖执行增量 L1/L2/L3 校验（支持 `--as-of` 与 `--known-at`）。 |
| `bun run registry history replay <entityRef>` | 从 `history/` 重放指定实体在 `(--as-of, --known-at)` 时刻的双时态状态。 |
| `bun run registry coverage` | 打印各厂商模型、定价（`covered`/`unpriced`/`inquiry_only`/`pending`）、发布日期精度、绑定核验与图标覆盖率报告。 |
| `bun run registry stats` | 打印目录实体总数、`watchSources` 覆盖统计以及**图标覆盖率（Icon Coverage）**统计（厂商组织含图标 / 可再分发 SVG / 完整 3 变体 SVG 占比，以及提供商含图标或回退 / 自有可再分发 SVG 占比）。 |
| `bun run compat:cchp` | 运行独立的 CCHP CPT 兼容审计（记录下游差异，不阻断合规的新增公开词表项）。 |
| `bun test` | 运行全部单元测试（`schemas`、`rules`、`icons`、`compat-cchp`）及 T01–T28 验收测试套件。 |
| `actionlint` *（可选）* | GitHub Actions 工作流静态检查工具——凡修改 `.github/workflows/*.yml` 时务必运行。 |

---

## 7. 零枚举修改扩展与 6 类贡献场景分步指南

新增实验室、提供商、产品家族、模型、评测基准、开放词表条目或图标变体时，**完全不需要**修改 TypeScript 模式、规则引擎或中心枚举——工具链会按目录路径与强类型引用自动发现。

> 仅在引入**全新 Schema 字段**或**新的计费/规则算子**时，才需要提交修改 `schemas/` 与 `rules/` 的代码 PR；此时须执行 `bun run schema && bun run fields:gen`、补充正反测试、通过 `bun run check && bun run lint`，并请维护者评审。

### 场景 1：新增组织 / 提供商 / 产品家族 / 开放词表 / 评测基准

参考 [`.agents/skills/manage-entities/SKILL.md`](.agents/skills/manage-entities/SKILL.md)：

1. 先查重：`bun run registry find "<名称或代码>"`。
2. 生成标准模板：
   ```sh
   bun run registry new org org:<ns>/<id>
   bun run registry new provider provider:<ns>/<id>
   bun run registry new family family:<ns>/<id>
   bun run registry new benchmark benchmark:<ns>/<id>
   bun run registry new vocab vocab:<domain>/<ns>/<key>
   ```
3. 补全一手来源（`sources/<ns>/<key>.jsonc`）及中英双语字段：
   - 严格区分研发/维护主体（`org`）、API 平台品牌（`provider`）与实际运营主体（`operator`）。
   - **为每个新增模型厂商 `org` 与 API `provider` 提供图标（CI 强制检查 `VENDOR_MISSING_ICON`）**：
     - 每个模型厂商 `org`（`roles` 含 `lab`、`provider`、`cloud`、`reseller`、`aggregator` 或 `community_author`，或名下拥有至少 1 个 `model`/`family`）**必须**在 `org/<ns>/<id>/icons/<variant>.jsonc` 提供图标；每个 `provider` **必须**提供自有 `providers/<ns>/<id>/icons/<variant>.jsonc`，或将 `iconFallbackOrg` / `brandOwner` / `operator` 指向已有图标的 `org`。
     - **强烈建议**：提供安全净化的 **SVG** 资产：开放授权使用 `redistribution: "allowed"`（官方开放品牌包 SVG、MIT `@lobehub/icons-static-svg` 或 CC0 `simple-icons`）并覆盖 **3 个核心变体**（`color.svg`、`mono.svg`、`square-bg.svg`）；专有/受商标保护的官方品牌标志使用 `redistribution: "attributed"`（`modification: "prohibited"`、`origin: "official"`），并在 SVG 顶部附规范的 XML 来源与版权/商标归属注释（`MISSING_ATTRIBUTION_COMMENT`）。
     - `redistribution: "linkOnly"`（仅提交含 `rightsUrl` 的元数据、零 `.svg`）仅保留给尚无官方 SVG 或品牌方明确要求下架的场景——切勿省略图标。
   - **为每个模型厂商 `org` 与每个 API `provider` 填写 `watchSources[]`**：至少录入 1 条可访问的 `https://` 更新监控地址，供外部工具监测模型发布、规格变更、调价或弃用（本仓库仅维护结构化目录，不内置爬虫逻辑）。
     - `kind`：`models_api` | `pricing_page` | `models_docs` | `changelog` | `news_blog` | `rss_atom` | `llms_txt` | `sdk_config` | `model_hub` | `cloud_catalog` | `deprecations` | `other`
     - `format`：`json` | `markdown` | `html` | `rss` | `atom` | `xml` | `yaml` | `text` | `unknown`
     - `scope`：`new_models` | `model_specs` | `pricing` | `deprecations` | `benchmarks` | `changelog` | `weights`
     - 可选限定字段：`authRequired`（`false` 免鉴权公开访问，`true` 需 API Key/登录）、`official`（`true` 一手官方/SDK/文档，`false` 监控该厂商的第三方云/路由目录）、`provider`（`provider:<ns>/<id>`）、`label`、`notes`。
     - 真实参考示例：OpenAI Codex `models.json`（`https://github.com/openai/codex/blob/main/codex-rs/models-manager/models.json`，`sdk_config`）、`https://openai.com/news/`（`news_blog`）、DeepSeek 更新/动态（`https://api-docs.deepseek.com/updates`、`https://api-docs.deepseek.com/news`）、Z.AI 发布说明（`https://docs.z.ai/release-notes/new-released`，`changelog`）、Kimi/MiniMax 定价页（`https://platform.kimi.com/docs/pricing/chat`、`https://platform.minimax.io/docs/pricing/overview`，`pricing_page`）、OpenRouter 公开模型列表接口（`https://openrouter.ai/api/v1/models`，`models_api`、`json`、`authRequired: false`）。
   - `family.parent` 必须保持单主父节点且无环（支持任意层级；跨主题归类请使用 `tags`）。
   - 开放词表 `vocab/<domain>/<ns>/<key>.jsonc` 的文件名 `key` 使用小写 kebab-case，同时原样保留规范 `code` 字面量（如 `key: "per-m-tokens"`、`code: "per_M_tokens"`、`denominator: "1000000"`）。
4. 校验：`bun run registry impact --base origin/main && bun run registry check --changed --base origin/main`。

### 场景 2：新增模型——已定价商用模型与未定价 / 公开预览模型

参考 [`.agents/skills/record-model/SKILL.md`](.agents/skills/record-model/SKILL.md)：

#### A. 常规已定价商用模型、开源权重模型与社区衍生模型
1. 先用 `bun run registry find "<模型名>"` 查重。若厂商仅为既有模型更新权重或发布定日版本（如 `1214` 接替 `1017`），应在其下新增**快照**（`models/<ns>/<id>/snapshots/<key>.jsonc`），绝不可新建重复的公开模型。
2. 生成模板：`bun run registry new model model:<ns>/<id>`（或 `snapshot`）。
3. 严格按五级发布日期证据优先级录入（`press_release > official_blog > api_changelog > model_card > official_social`），保留原始日期精度，严禁补造 `T00:00:00Z`。
4. 锚定前代修订号继承能力（`inherits: { from: "model:<ns>/<id>", revision: "<rev>" }`）：新闻稿未提及的继承特性直接省略；仅在有明确移除证据时显式写 `false`；来源冲突时写 `"unknown"`；集合字段使用 `{ add, remove, replace }` 补丁。严禁在 `contextWindow`、`maxInputTokens` 与 `maxOutputTokens` 之间做加减推导。
5. 社区衍生模型（量化、微调、融合、蒸馏）须填写 `derivedFrom[]`，标明独立作者 `author`（绝不可冒充上游实验室的 `publisher` 或主 `family`）、`modelCard` URL、`weightsUrl`、`license` 及可追溯的 `baseModel`。
6. 同步撰写原创 `description["zh-CN"]`、`description.en` 与 `descriptionBasis`（见场景 5）。

#### B. 未定价 / 邀请制 / 公开宣布预览模型（例如 `GPT-Ada`、`SeedWorld 1.0 Preview`）
许多公开发布、候补邀请或研究预览模型在正式公布商业定价之前，已披露了官方技术规格、发布日期或安全评估结果。应立即如实收录，但绝不伪造价格：

1. **创建 `models/<ns>/<id>/model.jsonc`**：
   - 将 `stage` 设为 `"preview"`（或按官方定位设为 `"research"` / `"experimental"`）。
   - 如实录入经核实的 `release` 来源、已披露的 `architecture`、`modalities`、`limits`、`features`、`safetyEvaluations`，以及原创中英双语描述（注意：描述中同样不可写实时价格或开放状态）。
2. **可选的调用 ID 绑定（仅在官方已公开 API / 预览调用 ID 时）**：
   - 在 `providers/<ns>/<id>/services/<key>/bindings/<key>.jsonc` 中记录原样 `callId`、`target: "model:<ns>/<id>"`、`targetState`，省略 `offers`，并显式标注 `pricingStatus: "unpriced"`（`binding.pricingStatus` 合法枚举：`"published" | "unpriced" | "inquiry_only" | "free_preview"`）。
   - **严禁**新建假价目表，也**绝对不可**填写 `"0"` / `$0` 占位价格！
3. **更新厂商覆盖清单（`coverage/<ns>/<key>.jsonc`）**：
   - 在 `models[]` 中将模型标为 `status: "covered"` 并填 `modelRef: "model:<ns>/<id>"`，同时在 `pricingUnits[]` 中配对一条 `status: "unpriced"` 的计费单元记录并填写清晰 `reason`（例如 `"已公开发布预览版，官方暂未公布 API 定价"`）。**严禁**在 `models[]` 条目上填写 `status: "unpriced"`（`models[].status` 仅接受 `"covered" | "excluded" | "pending" | "alias_of_covered" | "retired_historical"`）。
4. **后续公布定价时的增量更新流程**：
   - 官方发布正式价目后，在 `providers/<ns>/<id>/services/<key>/prices/<key>.jsonc` 新增原生币种价目表，引用官方定价发布来源与 `term.effectiveFrom`（被替代的旧价目表通过 `term.effectiveUntil` 封口）。
   - 增量更新绑定的 `pricingStatus` 为 `"published"`（严禁写 `"priced"`）并关联 `offers`，将 `coverage/` 中 `pricingUnits[]` 对应条目的状态从 `"unpriced"` 升级为 `"covered"`（补充 `tariffOffer`），并追加结构化 `history/` 日志，完整保留定价公布前的历史阶段。

**符合 Schema 的 `preview (unpriced) -> published pricing` 演进示例：**

```jsonc
// 1. 公布定价前（未定价预览阶段）
// providers/<ns>/<prov>/services/<svc>/bindings/<key>.jsonc
{
  "callId": "example-preview-261215",
  "target": "model:<ns>/<id>",
  "targetState": "verified",
  "status": "active",
  "pricingStatus": "unpriced", // 合法值："published" | "unpriced" | "inquiry_only" | "free_preview"
  "sources": ["source:<ns>/preview-docs"]
  // 省略 `offers`，严禁编造 "0" 假价目表
}

// coverage/<ns>/<slug>.jsonc（对应条目）
// models[]:       { "officialName": "Example Preview", "callId": "example-preview-261215", "modelRef": "model:<ns>/<id>", "status": "covered" }
// pricingUnits[]: { "unit": "example-preview-261215", "serviceRef": "service:<ns>/<prov>/<svc>", "status": "unpriced", "reason": "Public preview; commercial rates not yet published." }

// 2. 公布定价后（增量补齐正式定价）
// providers/<ns>/<prov>/services/<svc>/prices/example-standard.jsonc
{
  "offer": "example-standard",
  "service": "service:<ns>/<prov>/<svc>",
  "target": "model:<ns>/<id>",
  "coverage": "complete",
  "term": { "kind": "effective", "effectiveFrom": "2027-02-01T00:00:00Z" },
  "quotes": {
    "USD": { "source": "source:<ns>/pricing-launch", "unit": "per_M_tokens", "charges": { "input": "1.5", "output": "6" } }
  }
}

// 更新绑定：      "pricingStatus": "published", "offers": ["example-standard"]
// 更新 coverage pricingUnits[]：{ "unit": "per_M_tokens", "serviceRef": "service:<ns>/<prov>/<svc>", "tariffOffer": "example-standard", "status": "covered" }
```

### 场景 3：提供商调用 ID 绑定与原生多币种价目表

参考 [`.agents/skills/maintain-offers/SKILL.md`](.agents/skills/maintain-offers/SKILL.md)：

1. 先检索现有服务与调用 ID：`bun run registry find "<提供商或callId>"`。
2. 在每个 `service.jsonc` 上独立分类五维渠道（`origin`、`sale`、`operation`、`routing`、`authorization`），明确填写 `seller`、`operator` 与 `billingEntity`。
3. 原样保留 `callId` 字符串（大小写、`/`、`:`、`.` 完全一致）。滚动别名切换目标快照时，追加带生效区间（`effective.from` / `effective.until`）的新绑定并保留历史绑定。
4. 每个官方结算币种（`CNY`、`USD`、`EUR` 等）独立记录在 `quotes.<CURRENCY>` 下，附带各自的一手来源与 `term`（`term.effectiveFrom` / `term.effectiveUntil`）区间——**严禁汇率换算**、**严禁跨币种回退**，且改动 `CNY` 时保持 `USD` 与注释原封不动。
5. 精确建模复杂计费规则：
   - **阶梯价**：明确区分 `whole_request`（整单达到阈值后全量按高档计价）与 `graduated`（分段累进计价），声明 `coverage`（`"complete"` 或 `"partial"`），以及缓存读写 token 是否计入阶梯阈值（`includesCacheRead`、`includesCacheWrite`）。
   - **法定节假日峰谷分时**：显式绑定日历（如 `calendar:cn/statutory-2026`、`calendar:cn/statutory-2027`）、时区（如 `"Asia/Shanghai"`）、`weekdays`、`exclude`、`makeupWorkdaysAsWorkdays`、半开区间 `[start, end)` `windows` 及 `timeBasis`。
   - **折扣组合规则**：在 `combinations` 中显式声明 `stack`、`exclusive`、`replace` 或 `unconfirmed`，绝不默认未写明的折扣可叠加，也不跨厂商套用叠加结论。
6. 独立计量工具与平台资源（联网搜索、代码容器、文件存储等）统一维护在 `resources/<ns>/<id>/resource.jsonc`。

### 场景 4：生命周期事件与三层隔离评测结果

参考 [`.agents/skills/verify-events-and-results/SKILL.md`](.agents/skills/verify-events-and-results/SKILL.md)：

- **生命周期事件（`<entity>/events/<key>.jsonc`）**：
  - 注明有权发布公告的主体（`vendor_official`、`provider_official` 等）、精确作用域 `scope.level`（`model_global`、`snapshot`、`service`、`call_id`、`region`、`account_tier`、`market`）、定位锚点 `locator` 及原始状态文本 `rawStatusText`。
  - 准确设置 `retirement.retirementKind`：`hard`（官方硬截止时间，到达 `asOf >= deadline` 时自动评估为 `retired`）与 `tentative`、`not_before`、`pending`（仅提醒复核，永不自动退役）。
  - 延期、撤回或恢复必须以新事件通过 `supersedes` / `retracts` 关联，严禁删除旧事件。
  - 严禁因新模型发布、`legacy` 标签、文档移除、HTTP 404/500 或聚合站标记而推断模型弃用或退役。
- **三层隔离评测成绩（`results/<ns>/<benchmark>/<key>.jsonc`）**：
  - 严格区分 `reporterRelation`：`self_reported`（模型发布方自报）、`third_party_independent`（独立第三方评测）与 `benchmark_maintainer`（基准或竞技场维护方发布）。
  - 保证 `resultKind` 与 `benchmark.kind` 匹配（绝不把 `arena` 的 `human_preference_rating` 记成 `benchmark_score`，反之亦然）。
  - 精确锚定快照（`target.snapshot`），不同思考预算、推理强度、脚手架或提示词拆分为独立结果文件；严格区分样本量（`score.sampleSize`）与重复试验次数（`config.runs`）；动态榜单按日期留存快照（`snapshotDate` / `observedAt`），不覆盖历史排名。

### 场景 5：有阅读欲望、挑亮点撰写的中英双语描述（`zh-CN` + `en`）

参考 [`.agents/skills/write-descriptions/SKILL.md`](.agents/skills/write-descriptions/SKILL.md)，写作前请直接对照 [`.agents/skills/write-descriptions/examples/good.jsonc`](.agents/skills/write-descriptions/examples/good.jsonc) 中的 5 篇官方标杆示例（`Hy4.1 flash`、`Kimi K3.2 Flash`、`Claude Opus 5.6`、`GPT-Ada`、`Gemini Helium`）：

1. 每个正式模型（以及主要组织、家族、提供商、资源与评测基准）**必须**同时提供 `description["zh-CN"]` 与 `description.en`。
2. **挑亮点写、让人有读的欲望，切忌复读 JSON 字段**：重点提炼模型最亮眼的定位、代际升级、训练或能力突破、具体擅长的真实场景，以及官方建议的家族协作/使用方式（例如“由 K3.1 Pro 编排拆解、K3.2 Flash 并行执行子智能体”）。**官方发布口径与合理营销表述是可以参考并自然引述的**（如“Anthropic 表示……”、“高性价比”、“主打速度与成本效率”、“视觉与空间理解能力提升明显”、“在……上表现出色”），不要干瘪地罗列 `stream`、`function_calling`、`json_schema` 等常规布尔标志。
3. 以单段自然流畅的文字覆盖 **7 项内容核对清单**：(1) 官方公开名称（如有特色命名背景可点题）、(2) 发布实验室、(3) 清晰鲜明的产品定位、(4) 前代或家族协作关系（如适用）、(5) 最具辨识度的参数与能力亮点、(6) 具体擅长的方向与任务、(7) 本代模型的特色更新。
4. **字数参考（非阻断建议）**：中文 `120–240` 个汉字，英文 `70–140` 个单词。两种语言均应基于同一组已核实事实分别地道撰写（按 CC0-1.0 奉献，严禁直接提交未经润色的机翻）。
5. **严格禁写内容**：禁止出现任何实时价格（`$`/`¥`/`元`/`CNY`/`USD`）、折扣、具体评测分数或榜单名次、当前可用性/灰度开放状态，以及会随时间过时的绝对最高级（`最新`、`最先进`、`最强`、`SOTA`、`latest`、`most advanced`、`state-of-the-art`、`best-in-class`）。鼓励使用有依据的档位与亮点表达（`旗舰`/`flagship`、`主力`/`workhorse`、`高性价比`/`cost-efficient`、`高速低成本`、`快速`/`fast`、`轻量`/`lightweight`、`前沿`/`frontier`、`提升明显`、`表现出色`）。
6. 维护 `descriptionBasis`（引用字段路径、修订号与数值指纹）。当 `bun run registry impact` 报告 `descriptionBasis` 漂移时，必须同时复核并更新**中英双语**后再刷新指纹。

### 场景 6：厂商/提供商强制图标要求、SVG 资产与 3 核心变体

参考 [`.agents/skills/manage-icons/SKILL.md`](.agents/skills/manage-icons/SKILL.md) 与 [TRADEMARKS.md](TRADEMARKS.md)：

1. **强制要求（CI 硬校验 `VENDOR_MISSING_ICON`）**：
   - 每个新增模型厂商 `org`（角色含 `lab`、`provider`、`cloud`、`reseller`、`aggregator`、`community_author`，或名下拥有至少 1 个 `model`/`family`）**必须**在 `org/<ns>/<id>/icons/<variant>.jsonc` 提供至少一条图标记录（纯评测基准/数据集组织且无厂商角色或模型者豁免）。
   - 每个新增 API `provider` **必须**提供自有 `providers/<ns>/<id>/icons/<variant>.jsonc`，或将 `iconFallbackOrg` / `brandOwner` / `operator` 指向已有图标记录的合法 `org`。
2. **建议格式、`attributed` 官方品牌 SVG 与 3 个核心变体（`ICON_SVG_INCOMPLETE_VARIANTS`）**：
   - 强烈建议提供安全净化的 **SVG** 资产：
     - **开放授权（`redistribution: "allowed"`）**：如 MIT `@lobehub/icons-static-svg`、CC0 `simple-icons` 或官方开放 Press Kit / Brand Kit SVG，覆盖本仓库 **3 个核心变体**：**`color.svg`**、**`mono.svg`** 与 **`square-bg.svg`**（提交净化 `.svg` 或确定性 `recipe` JSONC 均可）。
     - **官方指名归属标志（`redistribution: "attributed"`、`modification: "prohibited"`、`origin: "official"`）**：专有/受商标保护官方品牌 SVG 的标准方案。每个提交及导出的 `attributed` `.svg` **必须**在顶部包含规范的 XML 归属注释（`<!-- Source: <url> | Attribution: ... -->`），记录原始来源 URL 并声明版权与商标归原品牌方所有（由 CI `MISSING_ATTRIBUTION_COMMENT` 强制校验）。
   - 凡 `org` 或 `provider` 提交了 `redistribution: "allowed"` 或 `"attributed"` 的 SVG，CI 将以 `ICON_SVG_INCOMPLETE_VARIANTS` 强制检查所需核心变体完整性（若显式声明 `layoutOnly` / `colorOnly` / `prohibited` 修改限制，则按品牌授权边界豁免受限变体）。
3. **严格的版权与商标边界**：
   - 先核查官方品牌指南（`source` 与 `rightsUrl`），在 `<entity>/icons/<variant>.jsonc` 中准确声明 `redistribution`（`allowed` | `attributed` | `originalOnly` | `linkOnly` | `pending`）和 `modification`（`allowed` | `colorOnly` | `layoutOnly` | `prohibited` | `pending`）。
   - `linkOnly` 仅保留给尚无官方 SVG 或品牌方明确要求下架的场景（须填写 `rightsUrl`）——**绝不可省略图标**，同时在 `redistribution` 为 `linkOnly` 或 `pending` 时**绝对禁止提交任何 `.svg` 文件**。
   - 当 `modification` 为 `prohibited` 或 `pending` 时，**绝对禁止变色、重绘或添加合成配方**。
4. 任意变体文件名（`mono.jsonc`、`color.jsonc`、`square-bg.jsonc`、`dark.jsonc`、`wordmark.jsonc` 等）均会被自动发现。手动提交的官方原图 `.svg` 优先级永远高于合成配方，不会被覆盖。
5. 运行 `bun run icons:build && bun run icons:check`（以及 `bun run registry lint && bun run registry stats`），验证双次临时目录构建确定性、严格 XML 白名单净化、`mr-<8hex>-` 资产前缀 ID 重写、品牌授权校验、无环回退链、亮色（`#FFFFFF`）/ 暗色（`#0B0F17`）可见性与图标覆盖率。

---

## 8. 缺失或冲突证据决策表

**严禁为通过校验而猜测、推算或填入占位数值。**

| 遇到的情况 | 必须采取的处理方式 |
|---|---|
| 已公开发布 / 邀请制 / 预览模型尚未公布价格（如 `GPT-Ada`、`SeedWorld 1.0 Preview`） | 在 `model.jsonc` 录入已核实的技术/安全/发布事实，可选在绑定中设 `pricingStatus: "unpriced"`（省略 `offers`），在 `coverage/` 中将 `models[].status` 设为 `"covered"` 并配对 `pricingUnits[].status: "unpriced"`。**严禁**伪造 `"0"` 价目表；待公布定价后再增量补齐（使用 `term.effectiveFrom` 并将绑定 `pricingStatus` 更新为 `"published"`）。 |
| 官方发布日期尚未出现在新闻稿或博客中 | 按五级证据链向下取最高级别官方一手来源（直至认证 `official_social`）；若均不存在，设 `release.dateStatus: "pending"` 或停止提交。严禁由快照后缀或代理商上架日期倒推。 |
| 新模型发布稿未提及某项既有特性 | 省略该字段以触发前代修订继承（`inherits`）；若来源矛盾则设为 `"unknown"`。无明确移除证据时严禁写 `false`。 |
| 某币种或地区档位仅支持商务询价 | 录入模型与服务并在覆盖清单标 `inquiry_only`（或定价未公开）。**严禁**填 `"0"` 或通过汇率换算生成价格。 |
| 折扣叠加规则未在官方文档中明确说明 | 在 `combinations` 中声明 `kind: "unconfirmed"` 并注明原因。严禁私自按可叠加连乘或套用其他厂商规则。 |
| 两个一手来源相互冲突（如旧价目与未标明日期的新观测） | 将冲突范围精确收窄、同时保留双方来源并标注待裁定状态，提 Issue 或 PR 由维护者仲裁。 |
| 停服日期未标明时区或口径模糊 | 原样保留 `rawDateText`，将时区/边界标为待定（`retirementKind: "pending"` 或 `"tentative"`）。严禁伪造 `T00:00:00Z`。 |
| 品牌 Logo 再分发受商标条款限制或修改权限不明确 | 切勿省略厂商 `org` 或 `provider` 的图标记录。请提交包含已核实 `rightsUrl` 的 `<variant>.jsonc`，按条款设为 `redistribution: "linkOnly"`（禁止再分发）或 `"pending"`（待核实），且**绝不提交**任何 `.svg` 文件。 |
| 需求变更超出你的受保护路径权限范围 | 禁止直写；请附上完整一手来源与 `bun run registry impact` 输出提交 Pull Request，交由维护者审核。 |

---

## 9. 提交 PR / 直写前自检清单

提交 Pull Request 或执行授权直写前，请逐项核对：

- [ ] **已完成查重**：运行 `bun run registry find` 确认不存在重复实体或别名。
- [ ] **符合收录与删改边界**：确认符合第 2 节收录范围与第 3 节 `ADD` / `UPDATE` / `DELETE` 规则，未删除任何退役实体或 `history/**` 日志。
- [ ] **一手来源与监控目录齐全**：每条新增或修改的事实均关联权威一手 URL 并保留原始日期精度（无代理商充当官方证据、无伪造 `T00:00:00Z`），且每个模型厂商 `org` 与 API `provider` 均已配置至少 1 条不重复的可访问 `watchSources` URL。
- [ ] **定价诚实合规**：仅使用官方原生币种、零汇率换算，未对未定价预览模型或商务询价模型编造 `"0"` 价格。
- [ ] **JSONC 规范无误**：UTF-8、2 空格缩进、末尾换行、无尾逗号、无重复键、金额与倍率采用十进制字符串、保留原有注释且最小化 diff。
- [ ] **双语描述合格**：`zh-CN` 与 `en` 均为 CC0-1.0 原创文案，覆盖 7 项核对清单，零价格/分数/可用性/营销最高级，且 `descriptionBasis` 已同步。
- [ ] **厂商/提供商强制图标与 SVG 合规**：新增的模型厂商 `org` 或 API `provider` 均已提供图标记录（或指向已有图标的合法回退组织，通过 `VENDOR_MISSING_ICON`）；提交的可再分发 SVG（`redistribution: "allowed"`）已覆盖 `color`、`mono`、`square-bg` 3 个核心变体（通过 `ICON_SVG_INCOMPLETE_VARIANTS`）；`redistribution` 与 `modification` 已核实，未提交未授权 `.svg`，且已通过 `bun run icons:build && bun run icons:check`。
- [ ] **未误提交生成产物**：未手改 `editor/*.schema.json` 或 `docs/fields/*.md`，`dist/` 与 `generated/` 未被跟踪。
- [ ] **本地检查全绿**：
  - 已复核 `bun run registry impact --base origin/main`
  - 已通过 `bun run registry check --changed --base origin/main`
  - 已通过 `bun run check && bun run lint && bun run build:json`
  - 已通过 `actionlint` *（若改动了 `.github/workflows/*.yml`）*

---

## 10. Agent Skills、辅助脚本与字段词典索引

`.agents/skills/` 下的 6 套按任务切分的 Skill 均内置了分步指南（`SKILL.md`）、细则矩阵（`references/rules.md`）、经 Schema 校验的正反 JSONC 示例（`examples/good.jsonc`、`examples/bad.jsonc`）；针对特定任务的辅助/格式化脚本则配套置于对应 Skill 的 `.agents/skills/<skill>/scripts/` 目录，并与仓库 `tools/` 下的核心 CLI 及校验脚本协同工作。

| Skill | 任务指南 | 细则与正反示例 | 关联 CLI 与辅助工具 |
|---|---|---|---|
| **管理基础实体 (`manage-entities`)** | [`SKILL.md`](.agents/skills/manage-entities/SKILL.md) | [`rules.md`](.agents/skills/manage-entities/references/rules.md) · [`good`](.agents/skills/manage-entities/examples/good.jsonc) · [`bad`](.agents/skills/manage-entities/examples/bad.jsonc) | `bun run registry {find,new,impact,check}`、[`docs/fields/org.md`](docs/fields/org.md)、[`family.md`](docs/fields/family.md)、[`vocab.md`](docs/fields/vocab.md) |
| **录入模型与快照 (`record-model`)** | [`SKILL.md`](.agents/skills/record-model/SKILL.md) | [`rules.md`](.agents/skills/record-model/references/rules.md) · [`good`](.agents/skills/record-model/examples/good.jsonc) · [`bad`](.agents/skills/record-model/examples/bad.jsonc) | `bun run registry {find,new,impact,check,coverage}`、[`docs/fields/model.md`](docs/fields/model.md)、[`snapshot.md`](docs/fields/snapshot.md) |
| **维护报价与绑定 (`maintain-offers`)** | [`SKILL.md`](.agents/skills/maintain-offers/SKILL.md) | [`rules.md`](.agents/skills/maintain-offers/references/rules.md) · [`good`](.agents/skills/maintain-offers/examples/good.jsonc) · [`bad`](.agents/skills/maintain-offers/examples/bad.jsonc) | `bun run registry {find,new,impact,check}`、[`docs/fields/service.md`](docs/fields/service.md)、[`binding.md`](docs/fields/binding.md)、[`tariff.md`](docs/fields/tariff.md)、[`calendar.md`](docs/fields/calendar.md) |
| **核验事件与评测 (`verify-events-and-results`)** | [`SKILL.md`](.agents/skills/verify-events-and-results/SKILL.md) | [`rules.md`](.agents/skills/verify-events-and-results/references/rules.md) · [`good`](.agents/skills/verify-events-and-results/examples/good.jsonc) · [`bad`](.agents/skills/verify-events-and-results/examples/bad.jsonc) | `bun run registry {new,impact,check,history replay}`、[`docs/fields/event.md`](docs/fields/event.md)、[`result.md`](docs/fields/result.md) |
| **撰写双语描述 (`write-descriptions`)** | [`SKILL.md`](.agents/skills/write-descriptions/SKILL.md) | [`rules.md`](.agents/skills/write-descriptions/references/rules.md) · [`good`](.agents/skills/write-descriptions/examples/good.jsonc) · [`bad`](.agents/skills/write-descriptions/examples/bad.jsonc) | `bun run registry {find,impact,check}`、[`docs/fields/model.md`](docs/fields/model.md) |
| **管理品牌图标 (`manage-icons`)** | [`SKILL.md`](.agents/skills/manage-icons/SKILL.md) | [`rules.md`](.agents/skills/manage-icons/references/rules.md) · [`good`](.agents/skills/manage-icons/examples/good.jsonc) · [`bad`](.agents/skills/manage-icons/examples/bad.jsonc) | `bun run icons:build`、`bun run icons:check`、[`docs/fields/icon.md`](docs/fields/icon.md)、[`TRADEMARKS.md`](TRADEMARKS.md) |

**仓库核心工具与格式化/生成脚本（`package.json` / `tools/`）：**
- [`tools/registry.ts`](tools/registry.ts) — `find`、`new`、`impact`、`check`、`lint`、`history replay`、`coverage`、`stats`
- [`tools/schema-gen.ts`](tools/schema-gen.ts) — `bun run schema` / `bun run schema:check`
- [`tools/fields-gen.ts`](tools/fields-gen.ts) — `bun run fields:gen` / `bun run fields:check`
- [`tools/icons/cli.ts`](tools/icons/cli.ts) — `bun run icons:build` / `bun run icons:check`
- [`compat/cchp/verify.ts`](compat/cchp/verify.ts) — `bun run compat:cchp`
- Biome 静态检查与格式化 — `bun run lint`（配置文件：[`biome.jsonc`](biome.jsonc)）
- 完整双语字段词典 — [`docs/fields/README.md`](docs/fields/README.md)
