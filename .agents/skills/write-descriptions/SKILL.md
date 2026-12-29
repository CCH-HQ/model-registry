---
name: write-descriptions
description: End-to-end maintainer playbook for authoring and auditing timeless, neutral, independently written bilingual (zh-CN + en) descriptions and syncing SHA-256 descriptionBasis fact fingerprints.
---

# Write Descriptions / 撰写双语说明与事实指纹同步

Canonical maintainer playbook for `description` (`zh-CN` + `en`) across `model`, `family`, `org`, `provider`, `resource`, and `benchmark` entities, plus `model.descriptionBasis` SHA-256 fact fingerprints.

## Scope — What We Include vs Exclude (收录范围与排除边界)

| Included (收录) | Excluded (不收录) | WHY (原因) |
| --- | --- | --- |
| Neutral, timeless, independently authored `zh-CN` and `en` descriptions grounded strictly in structured entity facts (`limits`, `modalities`, `reasoning`, `architecture`, `features`, `safetyEvaluations`) | Literal word-for-word machine translation or identical strings in both locales (`DESC_IDENTICAL_BILINGUAL`) | Both Chinese and English readers need natural, idiomatic technical prose rather than translationese. |
| Concrete positioning, family lineage, verified technical boundaries, and real engineering use cases (`120–240` CJK chars in `zh-CN`; `70–140` words in `en` for formal models) | Live prices (`CNY (0.03)`, `0.03 元/次`, `$2/M`), benchmark scores (`SWE-bench 92.4%`, `Elo 1402`), live availability (`现已上线`, `now available`), and time-decaying superlatives (`最新`, `SOTA`, `world's best`) | Prices, leaderboard ranks, rollout status, and "latest" claims live in structured entities (`tariff`, `result`, `event`) and decay immediately inside prose. |
| `descriptionBasis` with sorted `factPaths` and exact `sha256:...` `factFingerprint` on every `model.jsonc` | Stale fingerprints (`DESC_BASIS_DRIFT`), missing locales, or dropping `descriptionBasis` to bypass drift checks | Guarantees that any edit to `limits`, `features`, or `stage` automatically alerts reviewers to re-verify the prose. |

---

## Step 1: Primary Source Web Verification (从来源网页核实开始)

1. **Read the entity's own verified fields AND primary official docs first**:
   - Inspect `model.jsonc` (or `resource.jsonc` / `org.jsonc`) alongside the linked `sources/<ns>/<key>.jsonc` official model card or docs page.
   - **Never invent capabilities** not present in the entity's verified fields (e.g., do not claim image input when `modalities.input` is `["text"]`).
2. **Unpriced / invite-only announced previews** (e.g., `GPT-Ada`, `SeedWorld 1.0 Preview`):
   - Describe only officially published facts (preview stage, target domain, `safetyEvaluations`, core modalities) and explicitly note that commercial API pricing or full quota specs have not yet been published — **never** speculate on price tiers or GA timelines!
3. **Billable `resource` descriptions** (e.g., `resources/minimax/web-search/resource.jsonc`):
   - Describe what the resource does and how it is metered (`per_request`, `per_hour`), but put **ZERO currency symbols or numeric prices** in `description` — all rates belong strictly in `quotes`!

---

## Step 2: Query Existing Registry & Decide ADD vs UPDATE vs DELETE (查询现有条目并决策增/改/删)

```bash
bun run registry find "<entity-name>"
bun run .agents/skills/write-descriptions/scripts/check-description.ts <entity.jsonc> --compute-basis
```

| Action | When to Choose | Concrete Rule & WHY |
| --- | --- | --- |
| **ADD (新增)** | Every new `model`, `family`, `org`, `provider`, `resource`, or `benchmark` entity. | Author both `zh-CN` and `en` simultaneously plus `descriptionBasis` for models; never commit placeholders (`TBD`, `待补充`, `coming soon` -> `DESC_PLACEHOLDER`). |
| **UPDATE (更新)** | Whenever `bun run registry impact` or `check-description.ts` flags `DESC_BASIS_DRIFT` after structural fields change, or when auditing away leaked prices/scores/superlatives. | Re-read the prose to ensure it reflects the updated facts, edit BOTH `zh-CN` and `en` cleanly, then recompute `factFingerprint` and bump `reviewedAt`. |
| **MAY-DELETE (允许删除)** | Removing stale `warningOverrides` entries that are no longer triggered, or removing leaked price/hype clauses from prose. | Keep `warningOverrides` strictly minimal and justified. |
| **NEVER-DELETE (严禁删除)** | Deleting one locale (`zh-CN` or `en`), or deleting `descriptionBasis` to silence `DESC_BASIS_DRIFT`. | Both locales are mandatory (`DESC_MISSING_LOCALE`), and `descriptionBasis` is the drift safety net. |

---

## Step 3: Field-by-Field Matrix (`MUST` / `SHOULD & MAY` / `MUST NOT`) & 7-Point Checklist

### Required & Optional Fields
- **MUST**: `description["zh-CN"]` (non-empty idiomatic Chinese), `description.en` (non-empty idiomatic English). **WHY**: bilingual catalog parity is enforced across all descriptive schemas (`DESC_MISSING_LOCALE`).
- **SHOULD & MAY** (on `model`): `descriptionBasis["zh-CN"]` and `descriptionBasis.en`, each with `factPaths` (JSON Pointers like `"/name"`, `"/limits"`, `"/features"`), `revision`, `factFingerprint` (`sha256:...` from `computeFactFingerprint`), `reviewedAt` (`YYYY-MM-DD`), optional `omittedChecklistItems` (explaining intentionally omitted checklist dimensions, e.g., when a model inherits or omits unconfirmed specs), and optional `warningOverrides` (`[{ term, context }]` ONLY for legitimate proper nouns that overlap a pattern).
- **MUST NOT**: include prices (`CNY (0.03)`, `0.03 元/次`, `$2/M`, `per million tokens`, `限时折扣`), benchmark scores (`SWE-bench 92.4%`, `Elo 1402`, `排名第一`), availability (`现已上线`, `now available`, `coming soon`), superlatives (`最新`, `最强`, `SOTA`, `latest`, `world's best`, `#1`), placeholders (`TBD`, `待补充`), or stale `factFingerprint`.

### 7-Point Editorial Checklist for Formal Models (`120–240` CJK chars / `70–140` EN words)
1. **Identity & Positioning**: model name, publisher, tier (`flagship`, `fast`, `open-weights`, `preview`).
2. **Lineage / Family**: family placement and key evolution from predecessor (when relevant).
3. **Core Technical Specs**: verified `architecture` (MoE / open weights + license), `limits` (`1M` context / `384K` output), `modalities`.
4. **Key Capabilities**: verified `reasoning` (toggleable / effort levels / always-on), `features` (tool calling, structured output, caching, batch).
5. **Typical Use Cases**: concrete engineering workloads (long-repo coding, batch extraction, multimodal document synthesis).
6. **Practical Boundaries / Trade-offs**: honest caveats (text-only input, fast-mode cost overhead, gated preview without public API tariff, always-on thinking latency).
7. **Independent Bilingual Craft**: write `zh-CN` and `en` naturally in each language's technical register; verify lengths fall cleanly inside `120–240` CJK chars and `70–140` English words.

---

## Step 4: Worked Real-Repo Comparisons & Good vs Bad Examples (+ WHY)

### Real-Repo Reference Patterns

| Model / Reference | Key Fact Anchors to Highlight | Editorial Boundary / Caveat to State |
| --- | --- | --- |
| **DeepSeek-V4.1-Flash** ([model.jsonc](../../../models/deepseek/deepseek-v4.1-flash/model.jsonc)) | Open-weights MIT MoE, `1M` context / `384K` output, toggleable reasoning, implicit caching | Text-only input/output; native image/audio requires multimodal models. |
| **GPT-Ada** ([good-unpriced-preview.jsonc](../record-model/examples/good-unpriced-preview.jsonc)) | Preview frontier reasoning model, published Preparedness Framework `safetyEvaluations` | Invite-only preview with no published public API tariff or finalized limits; zero price speculation. |
| **Claude Opus 5.6** ([model.jsonc](../../../models/anthropic/claude-opus-5-6/model.jsonc)) | Inherits `claude-opus-5-5`, `1M` / `128K`, text+image+PDF native, 4-level extended thinking, conditional `fast_mode` | Fast-mode service tier incurs higher per-token overhead; records `omittedChecklistItems` where appropriate. |
| **Gemini Helium** ([model.jsonc](../../../models/google/gemini-helium/model.jsonc)) | Google DeepMind workhorse reasoning, `1,048,576` context / `65,536` output, 5 effort levels (`minimal`..`xhigh`) | State effort-level latency/cost trade-off neutrally without quoting prices. |
| **Kimi K3.2 Flash** ([model.jsonc](../../../models/moonshot/kimi-k3.2-flash/model.jsonc)) | Always-on thinking (`thinking` param rejected; `reasoning_effort` default `max`), fast reasoning | Explicitly note reasoning cannot be toggled off, affecting minimal-latency non-thinking tasks. |
| **Hunyuan-Flash / Hy4.1 flash** ([model.jsonc](../../../models/tencent/hunyuan-flash/model.jsonc)) | High-throughput fast lineage, `128K` context, implicit context caching, function calling & structured output | Tuned for high-frequency classification/extraction/chat rather than deep frontier reasoning. |

### Worked Good vs Bad Fixtures

| Example File | Verdict & WHY |
| --- | --- |
| [examples/good.jsonc](examples/good.jsonc) | **PASS** — `DeepSeek-V4.1-Flash` with idiomatic `zh-CN` (~190 CJK chars) + `en` (~85 words), zero banned terms, and exact matching `descriptionBasis` SHA-256 fingerprint (`0` errors, `0` warnings). |
| [examples/bad.jsonc](examples/bad.jsonc) | **FAIL** — intentionally triggers `DESC_BANNED_PRICE` (`0.03 元/次`, `CNY (0.03)`, `$2 per million tokens`), `DESC_BANNED_BENCHMARK` (`SWE-bench 92.4%`), `DESC_BANNED_AVAILABILITY` (`现已上线`, `now available`), `DESC_BANNED_SUPERLATIVE` (`最新`, `SOTA`, `world's best`), `DESC_LENGTH_ADVISORY`, and `DESC_BASIS_DRIFT`. |

---

## Step 5: Runnable Description Audit & Fingerprint Script (`scripts/check-description.ts`)

Check lengths, banned patterns, and compute exact copy-pasteable `descriptionBasis` SHA-256 fingerprints:

```bash
# Audit description copy, lengths, and descriptionBasis drift
bun run .agents/skills/write-descriptions/scripts/check-description.ts <entity.jsonc>

# Print ready-to-paste descriptionBasis JSON computed from the model's live fields
bun run .agents/skills/write-descriptions/scripts/check-description.ts <model.jsonc> --compute-basis

# Strict mode (also fails on length advisory warnings)
bun run .agents/skills/write-descriptions/scripts/check-description.ts <model.jsonc> --strict
```

What it verifies: strict JSONC + Zod schema, `validateEntityDescription` (all `DESC_*` rules), exact `countZhChars` (target `120–240`) and `countEnWords` (target `70–140`), and deterministic `computeFactFingerprint` hashes matching `rules/descriptions.ts`.

---

## Step 6: Local Self-Check & Self-Audit Checklist

```bash
bun run .agents/skills/write-descriptions/scripts/check-description.ts <changed-entity.jsonc> --strict
bun run registry impact
bun run registry check --changed
bun run check
bun run lint
```

Manual diff self-audit:
- [ ] `zh-CN` is 120–240 CJK chars and `en` is 70–140 words (for formal models).
- [ ] Zero currency symbols, numeric prices, `/次`, benchmark percentages, Elo scores, `现已上线`/`now available`, or `最新`/`SOTA`.
- [ ] Both locales read naturally on their own (not stiff word-for-word translations).
- [ ] Every capability mentioned in prose exists in the entity's structured JSONC fields.
- [ ] `descriptionBasis` `factFingerprint` matches `--compute-basis` output with zero drift.

---

## Step 7: Writing & Submitting the PR (提交 PR 规范)

1. **Title & commit convention**: `docs(models): write bilingual description and basis for <ns>/<slug>` or `fix(descriptions): remove price leak in <entity>`.
2. **Fill [.github/PULL_REQUEST_TEMPLATE.md](../../../.github/PULL_REQUEST_TEMPLATE.md)**: paste `check-description.ts --strict` output (showing char/word counts and fingerprint sync), `bun run registry impact`, and `bun run registry check --changed`.
3. **CI & Trusted-Agent Boundaries**: scope edits to entity `description` / `descriptionBasis` fields; never edit `rules/descriptions.ts` or `schemas/` to weaken validation rules in a copy PR.

See [references/rules.md](references/rules.md) for the complete `DESC_*` error-code catalog and exact banned pattern details.
