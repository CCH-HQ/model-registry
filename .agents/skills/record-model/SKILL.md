---
name: record-model
description: End-to-end maintainer playbook for recording and updating canonical models, immutable snapshots, unpriced/invite-only previews, and community derivatives with pinned inheritance and verified release evidence.
---

# Record Model / 录入与维护模型及快照

Canonical maintainer playbook for `models/<ns>/<id>/model.jsonc` and `models/<ns>/<id>/snapshots/<snap>.jsonc`.

## Scope — What We Include vs Exclude (收录范围与排除边界)

| Included (收录) | Excluded (不收录) | WHY (原因) |
| --- | --- | --- |
| Official commercial API models, GA & preview/experimental/research models, and official open-weights models | Unconfirmed leaks, rumors, or playground codenames with no primary announcement | Registry entries are source-backed facts, not speculation. |
| Announced unpriced / invite-only previews with official system cards or announcements (e.g., `GPT-Ada`, `SeedWorld 1.0 Preview`) | Fabricated context limits, guessed modality lists, or fake `"0"` prices attached to unpriced previews | Recording confirmed facts (`stage: "preview"`, `safetyEvaluations`) while omitting unconfirmed limits preserves accuracy; pricing is added additively later. |
| Immutable dated snapshots (`snapshots/<snap>.jsonc`) and verified community derivatives (`derivedFrom`, e.g., Unsloth GGUF / MLX) | Community quantizations/fine-tunes impersonating the upstream lab as `publisher`, or wrappers with no `modelCard` | Protects attribution integrity (`AUTH_DERIVATIVE_LAB_IMPERSONATION`) and keeps provenance auditable. |
| Officially verified capabilities (`features`, `parameters`, `reasoning`, `modalities`) | Unverified bare `false` feature guesses or unpinned `inherits` references | Omission means "unknown/unverified"; bare `false` asserts an officially disproven absence. |

---

## Step 1: Primary Source Web Verification (从来源网页核实开始)

1. **Follow the 5-Level Release-Date Evidence Hierarchy** (exact priority enforced by `rules/families.ts`; record the highest available source in `sources/<ns>/<key>.jsonc` and set `release.sourceKind` using valid `sourceKind` enum values from `schemas/primitives.ts`):
   - **Level 1 (`press_release`)**: Official lab press release (highest priority).
   - **Level 2 (`official_blog`)**: Official lab release blog post.
   - **Level 3 (`api_changelog`)**: Official API changelog initial release entry.
   - **Level 4 (`model_card`)**: Official model card, system card, weights release, or official repository release.
   - **Level 5 (`official_social`)**: Verified official lab X / Weibo / WeChat launch post.
   - **When no verifiable release date exists yet**: omit `release.date`, set `release.dateStatus: "pending"`, and record `earlierSignals` if observed.
   - *(Full `sourceKind` enum in `schemas/primitives.ts`: `press_release`, `official_blog`, `api_changelog`, `api_docs`, `pricing_page`, `model_card`, `official_social`, `benchmark_paper`, `brand_guide`, `government_notice`, `third_party`.)*
2. **NEVER fabricate clock times**:
   - If the source only states a calendar day (`June 15, 2026`), record `"2026-06-15"` — **NEVER** invent `"2026-06-15T00:00:00Z"`.
3. **Separate labs from community derivatives**:
   - For GGUF/AWQ/MLX/LoRA derivatives (e.g., `models/unsloth/llama-4-scout-17b-16e-instruct-gguf/model.jsonc`), verify the Hugging Face/ModelScope `modelCard`, exact `baseModel`, `method`, `license`, and `quantization`, and set both `publisher` and `derivedFrom[].author` to the community author org (`org:unsloth/unsloth`).
4. **Unpriced / invite-only announced previews** (e.g., `GPT-Ada`):
   - Set `stage: "preview"` (or `"research"` / `"experimental"`), record published `safetyEvaluations` and verified modalities/reasoning facts from the official system card, **omit** unconfirmed `limits`, and **do not** create a fake `"0"` tariff. Add limits and tariffs additively in follow-up PRs once published.

---

## Step 2: Query Existing Registry & Decide ADD vs UPDATE vs DELETE (查询现有条目并决策增/改/删)

```bash
bun run registry find "<model-name-or-call-id>"
bun run registry new model models/<ns>/<slug>/model.jsonc
```

| Action | When to Choose | Concrete Rule & WHY |
| --- | --- | --- |
| **ADD (新增)** | Distinct model release, new dated snapshot (`snapshots/<snap>.jsonc`), or new verified community derivative not found via `registry find`. | Create `models/<ns>/<slug>/model.jsonc` (and prerequisite `org`, `family`, `source` if missing). |
| **UPDATE (更新)** | Official docs expand `limits`, publish previously omitted `features`/`parameters`, promote `stage` (`preview` -> `ga`), or add `safetyEvaluations`. | Bump `revision` (e.g., `r1` -> `r2`) when material specs change; refresh `description` and `descriptionBasis` if any referenced `factPaths` changed (`DESC_BASIS_DRIFT`). |
| **MAY-DELETE (允许删除)** | Exact duplicate model directory, unverified rumor entry before release, or misfiled draft with zero inbound references. | Confirm zero inbound refs with `bun run registry impact` first. |
| **NEVER-DELETE (严禁删除)** | Retired models, retired snapshots, `history/**`, or referenced `sources/**`. | Record retirement via an append-only `events/<date>-retirement.jsonc` event (see `verify-events-and-results`) and update `coverage` to `retired_historical`. |

---

## Step 3: Field-by-Field Matrix (`MUST` / `SHOULD & MAY` / `MUST NOT`)

| Category | Fields & Types | Example | WHY |
| --- | --- | --- | --- |
| **MUST** | `name` (string), `family` (`family:<ns>/<id>`), `release` (`{ date \| dateStatus: "pending", source, sourceKind? }`), `description` (`{ "zh-CN", "en" }` — highlight-driven & engaging prose modeled on all 5 canonical exemplars in [`write-descriptions/examples/good.jsonc`](../write-descriptions/examples/good.jsonc); official launch positioning & strengths MAY be referenced instead of reciting dry JSON flags) | `"family": "family:anthropic/claude-opus"`, `"release": { "date": "2026-06-15", "dateStatus": "confirmed", "source": "source:anthropic/models-overview", "sourceKind": "api_changelog" }` | Establishes stable identity, family lineage, verifiable release provenance, and compelling bilingual copy people want to read. |
| **SHOULD & MAY** | `publisher` (`org:`), `revision` (`"r1"`), `stage` (`ga\|preview\|experimental\|research\|open_weights_only`), `tasks`, `positioning`, `inherits` (`{ from, revision, fields? }`), `derivedFrom` (`[{ baseModel, method, author, modelCard, weightsUrl?, license, quantization? }]`), `architecture` (`kind`, `openWeights`, `license`, `parameters: { total, activePerToken }`), `limits` (`contextWindow`, `maxOutputTokens`, `maxThinkingTokens`), `modalities` (`input`, `output`, `ingestionPaths`), `reasoning` (`supported`, `toggleable`, `effortLevels`), `features` (`true` or `{ state: "supported"\|"unsupported"\|"conditional"\|"unknown"\|"disputed", conditions?, source?, note? }`), `parameters` (`behavior: effective\|ignored\|rejected\|remapped\|unknown`), `safetyEvaluations`, `setPatches`, `descriptionBasis`, `docsUrl`, `tags`, `sources`, `evidence` | `"inherits": { "from": "model:anthropic/claude-opus-5-5", "revision": "r1" }`, `"fast_mode": { "state": "conditional", "conditions": ["service_tier=fast"], "note": "..." }` | Captures full technical fidelity without duplicating predecessor specs or guessing unverified behavior. |
| **MUST NOT** | Unpinned `inherits` (missing `revision`), `[]` empty array override on inheriting models (`INH_EMPTY_ARRAY_OVERRIDE`), bare `false` in `features` without official disproof, fabricated `T00:00:00Z` release timestamps, lab impersonation in `derivedFrom`, price/score/availability/superlative leaks in `description`, local `file://` links | **BAD**: `"features": { "json_mode": false }`, `"date": "2026-04-06T00:00:00Z"`, `"tasks": []` | Prevents silent predecessor drift (`INH_PREDECESSOR_DRIFT`), accidental capability erasure, false unsupported claims, and brand impersonation. |

---

## Step 4: Real-Repo Good vs Bad Examples (+ WHY)

| Example File | Scenario | Verdict & Real-Repo Lesson (WHY) |
| --- | --- | --- |
| [examples/good.jsonc](examples/good.jsonc) | Priced flagship with `inherits` | **PASS** — modeled on [models/anthropic/claude-opus-5-6/model.jsonc](../../../models/anthropic/claude-opus-5-6/model.jsonc): pins `inherits.revision: "r1"`, uses conditional `fast_mode`, omits unverified features, and syncs `descriptionBasis`. |
| [examples/good-unpriced-preview.jsonc](examples/good-unpriced-preview.jsonc) | Unpriced invite-only preview (`GPT-Ada`) | **PASS** — `stage: "preview"`, records published `safetyEvaluations`, omits unconfirmed `limits` and tariffs, zero fake `"0"` prices. |
| [examples/good-derivative.jsonc](examples/good-derivative.jsonc) | Community GGUF derivative | **PASS** — modeled on [models/unsloth/llama-4-scout-17b-16e-instruct-gguf/model.jsonc](../../../models/unsloth/llama-4-scout-17b-16e-instruct-gguf/model.jsonc): `publisher` and `derivedFrom[].author` both point to `org:unsloth/unsloth` with `modelCard` and `license`. |
| [examples/bad.jsonc](examples/bad.jsonc) | 5 combined anti-patterns | **FAIL** — triggers `RELEASE_FABRICATED_MIDNIGHT`, `AUTH_DERIVATIVE_LAB_IMPERSONATION`, `FEATURE_UNVERIFIED_FALSE`, `INH_EMPTY_ARRAY_OVERRIDE`, `DESC_BANNED_PRICE`, and `DESC_BANNED_SUPERLATIVE`. |

---

## Step 5: Runnable Self-Audit Script (`scripts/check-model.ts`)

Run the bundled model validator before running full repo checks:

```bash
bun run .agents/skills/record-model/scripts/check-model.ts <models/ns/slug/model.jsonc>
```

What it verifies: strict JSONC & `modelSchema`, fabricated UTC midnight timestamps, pinned `inherits.revision` & empty-array override guard, `derivedFrom` author/modelCard/impersonation rules, bare `false` feature guard, unpriced-preview reminders, and bilingual `description` + `descriptionBasis` fingerprint drift.

---

## Step 6: Local Self-Check & Self-Audit Checklist

```bash
bun run .agents/skills/record-model/scripts/check-model.ts models/<ns>/<slug>/model.jsonc
bun run .agents/skills/write-descriptions/scripts/check-description.ts models/<ns>/<slug>/model.jsonc --compute-basis
bun run registry impact
bun run registry check --changed
bun run check
bun run lint
```

Manual diff self-audit:
- [ ] `release.date` matches the exact granularity of the primary source (no synthetic `T00:00:00Z`).
- [ ] Every `inherits` predecessor pins its current `revision` and uses `setPatches` instead of `[]` to remove inherited tags/modalities.
- [ ] Community derivatives never impersonate upstream lab `publisher` orgs.
- [ ] Unknown features are omitted (never bare `false`); conditional features specify `condition`.
- [ ] `descriptionBasis` fingerprints match the final edited model fields (`0` drift errors).
- [ ] If unpriced/preview, no fake `"0"` tariff was created.

---

## Step 7: Writing & Submitting the PR (提交 PR 规范)

1. **Title & commit convention**: `feat(models): add <ns>/<slug> model metadata` or `fix(models): update <ns>/<slug> limits and descriptionBasis`.
2. **Fill [.github/PULL_REQUEST_TEMPLATE.md](../../../.github/PULL_REQUEST_TEMPLATE.md)**: cite official model card / docs URLs, note whether the model is priced or an unpriced preview, and paste `bun run registry impact` + `bun run registry check --changed`.
3. **CI & Trusted-Agent Boundaries**: keep changes scoped to data directories (`models/`, `sources/`, `families/`, `coverage/`); automated agents never modify governance or schema files in a data PR.

See [references/rules.md](references/rules.md) for the complete `INH_*`, `AUTH_DERIVATIVE_*`, and `DESC_*` error-code catalog.
