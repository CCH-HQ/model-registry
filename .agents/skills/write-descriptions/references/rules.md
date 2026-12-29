# Rules Reference: `write-descriptions`

## 1. Seven-Item Editorial Checklist (Spec §7.2)

Each language is written as a single cohesive, idiomatic paragraph (sentence order is flexible). Check coverage across all 7 items:

1. **Official public name** — Exact official casing/punctuation (do not translate product names or API IDs).
2. **Publishing lab** — Official lab name (`深度求索` / `DeepSeek`, etc.).
3. **Product positioning** — Evidence-backed tier (`旗舰`/`flagship`, `主力`/`workhorse`, `快速`/`fast`, `轻量`/`lightweight`).
4. **Predecessor relationship** — State explicitly when a verified predecessor or prior snapshot exists; skip cleanly for first-generation or parallel lines and log the reason in editorial metadata.
5. **Verified parameters & capabilities** — Concrete modalities, context window, thinking modes, tool use, or architectural details confirmed by primary sources.
6. **Primary strengths & target tasks** — Coding, multi-step agentic workflows, document analysis, etc., attributed to the lab's positioning where evaluative.
7. **Generation-specific highlights** — Concrete upgrades introduced by this generation or named snapshot (never attribute a newer snapshot's feature to earlier snapshots).

## 2. Canonical Bilingual Style Reference (`DeepSeek-V4.1-Flash`, Spec §7.2)

Reference copy authored from DeepSeek's release notes and official API specifications (notice how the `1214` snapshot upgrade is scoped explicitly to `1214` rather than all snapshots, contains zero prices/scores/hype, and reads idiomatically in both languages):

**简体中文** (~136 CJK chars — within 120–240 CJK guidance):
> DeepSeek-V4.1-Flash 是深度求索发布的 Flash 系列多模态模型，支持图像理解、1M token 上下文和思考模式切换。它面向代码编写和需要多步操作的任务。接替 1017 快照的 1214 版本加强了并行工具调用，减少等待工具返回的次数。配合智能体框架，模型可以读取屏幕，并按指令连续操作电脑。

**English** (~83 words — within 70–140 word guidance):
> DeepSeek-V4.1-Flash is a multimodal model in DeepSeek’s Flash family for coding and tasks that require multiple steps. It supports image understanding, a 1M-token context window and a choice of thinking modes. The 1214 revision succeeds the 1017 snapshot and makes greater use of parallel tool calls to reduce the number of times the model waits for results. With an agent framework, it can read the screen and carry out a sequence of computer actions in response to instructions.

## 3. Hard-Fail vs. Non-Blocking Warning Rules

| Check | Severity | Trigger & Resolution |
|---|---|---|
| Missing `zh-CN` or `en` on formal model | **HARD FAIL** | Blocks both community PRs and trusted-Agent direct writes. Both languages must ship together. |
| Empty, whitespace-only, or placeholder (`TBD`, `TODO`, duplicated text across locales) | **HARD FAIL** | Replace with original idiomatic copy in both languages. |
| Contradicts structured fields (e.g., prose says `128K` while `specs.contextWindowRaw` is `1M`) | **HARD FAIL** | Reconcile prose with verified structured specs and refresh `descriptionBasis`. |
| `descriptionBasis` value fingerprint drift (`T21`) | **HARD FAIL** (until re-reviewed) | Triggered whenever a referenced field's value changes, even if its JSON Pointer path did not change. Review both `zh-CN` and `en`. |
| Contains prices, discounts, scores, rankings, or live availability | **HARD FAIL** | Remove ephemeral commercial/benchmark details; keep them in `tariff` and `results`. |
| Length outside 120–240 CJK chars (`zh-CN`) or 70–140 words (`en`) | **WARNING** (non-blocking) | Advisory readability check; concise first-gen or specialized models may remain outside the band when justified. |
| Banned-word heuristic match (`最新`, `最先进`, `最强`, `SOTA`, `latest`, `state-of-the-art`) | **WARNING / REVIEW** | Replace hype words with concrete facts or permitted tier labels (`旗舰`/`主力`/`快速`/`轻量`). True false positives may record contextual justification. |

## 4. `descriptionBasis` Fingerprint Tracking

- Store `descriptionBasis` per language referencing exact JSON Pointers (`paths[]`), source revision (`revision`), and reviewed value digest (`fingerprint` / `valueHash`).
- Keep `parameters.total`, `parameters.activePerToken`, `contextWindow`, and `thinkingBudget` strictly separate in both prose and basis paths.
- Pure wording polish in one language re-checks only that language; any structured fact change triggers review across **both** `zh-CN` and `en`.
- Price-only edits do **not** require rewriting model descriptions.
- Internal snapshots reuse the parent model's description unless they have independent public change notes, in which case snapshot notes are also maintained bilingually.
