---
name: verify-events-and-results
description: End-to-end maintainer playbook for recording verified lifecycle events (deprecations, retirements, migrations, corrections) and reproducible benchmark / Arena leaderboard results with strict authority and executor rules.
---

# Verify Events and Results / 核验生命周期事件与评测结果

Canonical maintainer playbook for `models/<ns>/<id>/events/<event>.jsonc`, `benchmarks/<ns>/<id>/benchmark.jsonc`, and `results/<ns>/<bench>/<slug>.jsonc`.

## Scope — What We Include vs Exclude (收录范围与排除边界)

| Included (收录) | Excluded (不收录) | WHY (原因) |
| --- | --- | --- |
| Official deprecation, retirement notice, confirmed shutdown, stage change, migration update, and lifecycle correction events (`vendor_official`, `provider_official`, `upstream_notice`, `official_social`) | Retiring or deprecating models based on HTTP 404s, playground "legacy" UI badges, successor model launches, or `third_party_report` blog posts/tweets | Premature or inferred retirements break live API routing and contradict vendor SLAs (`AUTH_THIRD_PARTY_LIFECYCLE`). |
| Hard retirement deadlines with explicit ISO-8601 offset or IANA `timezoneNote`, or `tentative` / `not_before` / `pending` when official wording is imprecise | Synthesizing `T00:00:00Z` UTC midnight when a vendor only announces a calendar day without timezone | Exact cutoff semantics must never invent precision the vendor did not state (`LIFE_HARD_RETIREMENT_MISSING_TIMEZONE`). |
| Canonical `benchmark` definitions and verifiable `result` records (`static_dataset`, `dynamic_leaderboard`, `human_preference`, `composite_index`, `arena`) | Lab-reported scores claiming `third_party_independent`, Arena results setting `executor` to the model lab (real `grok-3` bug!), or `score.unit` mismatching the benchmark (real `"index"` vs `"elo"` bug!) | Preserves evaluation provenance, independence boundaries, and cross-model comparability. |

---

## Step 1: Primary Source Web Verification (从来源网页核实开始)

1. **For lifecycle `event` records**:
   - Locate the vendor's **official** deprecations page, API changelog, provider notice, or verified official social announcement; record it in `sources/<ns>/<key>.jsonc`.
   - Copy the exact verbatim quote into `rawStatusText` and record the page section heading in `locator`.
   - Classify `retirement.retirementKind` strictly by vendor wording:
     - **`hard`**: official notice states a fixed shutdown deadline **with an explicit timezone** (e.g., `2026-05-15T12:00:00-07:00` + `timezoneNote: "America/Los_Angeles"`). If the vendor gives a date without timezone, use `tentative` or `not_before` until timezone is confirmed — **NEVER** invent UTC midnight!
     - **`not_before`**: vendor says "no earlier than YYYY-MM-DD".
     - **`tentative`**: planned target date subject to revision.
     - **`pending`**: deprecated with shutdown date not yet announced (MUST omit `retirement.date`!).
2. **For `benchmark` & `result` records**:
   - Verify the **benchmark definition** first (`benchmarks/<ns>/<id>/benchmark.jsonc`): confirm `kind`, `maintainer`, `metric`, `unit`, and `direction`.
   - Verify **three distinct roles** independently:
     - **`executor`**: who actually ran the evaluation / voting platform! For Chatbot Arena (`benchmark:lmarena/chatbot-arena-text`), `executor` is **ALWAYS** `org:lmarena/lmarena` — **NEVER** the model lab (`org:xai/xai`), even if xAI announced the score!
     - **`reporter`**: who published the specific `source` you are citing (e.g., `org:xai/xai` if citing xAI's launch blog; `org:lmarena/lmarena` if citing LMArena's leaderboard directly).
     - **`reporterRelation`**: `self_reported` (model lab reported the score), `benchmark_maintainer` (`reporter === benchmark.maintainer`), or `third_party_independent` (neither `reporter` nor `executor` belongs to the target model's org!).
   - Verify `resultKind` & `method` match `benchmark.kind`: an `arena` benchmark MUST use `resultKind: "human_preference_rating"` and `method: "arena_voting"` (NEVER `benchmark_score`!), and `score.unit` MUST match `benchmark.unit` (`"elo"`, NEVER `"index"`!).
3. **Unpriced / invite-only previews** (e.g., `GPT-Ada`):
   - You MAY record official `safetyEvaluations` on `model.jsonc` and verified `result` entries referencing the official system card (`reporterRelation: "self_reported"`) without waiting for commercial API pricing. Never fabricate pricing events for unpriced previews.

---

## Step 2: Query Existing Registry & Decide ADD vs UPDATE vs DELETE (查询现有条目并决策增/改/删)

```bash
bun run registry find "<model-or-benchmark>"
bun run registry new event models/<ns>/<slug>/events/<date>-<kind>.jsonc
bun run registry new result results/<ns>/<benchmark>/<slug>.jsonc
```

| Action | When to Choose | Concrete Rule & WHY |
| --- | --- | --- |
| **ADD (新增)** | Every new lifecycle notice, extension, retraction, or new benchmark evaluation run / leaderboard snapshot date. | Lifecycle events are **append-only**: when a vendor postpones or cancels a retirement, ADD a new `lifecycle_correction` or `retirement_notice` pointing `supersedes` / `retracts` to the earlier event! |
| **UPDATE (更新)** | Fixing audit defects on existing files (e.g., fixing `grok-3` Arena `executor` from `org:xai/xai` to `org:lmarena/lmarena` and `unit` to `"elo"`), updating `checkedAt`, or updating `coverage/<ns>/*.jsonc` to `retired_historical` once retirement is confirmed. | Never silently alter an already-confirmed historical retirement date; emit a `lifecycle_correction` with `supersedes` instead so bitemporal replay stays auditable. |
| **MAY-DELETE (允许删除)** | Exact duplicate event/result files or unverified rumor entries mistakenly added before merge. | Verify zero `supersedes`/`retracts` references via `bun run registry impact` first. |
| **NEVER-DELETE (严禁删除)** | Confirmed lifecycle events, superseded historical events (needed by `supersedes` chains), archived benchmark results, `history/**`, or referenced `sources/**`. | Deleting superseded events breaks `LIFE_UNRESOLVED_SUPERSEDES` and destroys audit history. |

---

## Step 3: Field-by-Field Matrix (`MUST` / `SHOULD & MAY` / `MUST NOT`)

### `event` (`models/<ns>/<id>/events/<slug>.jsonc`)
- **MUST**: `kind` (`stage_change|deprecation|retirement_notice|retirement_confirmed|migration_update|lifecycle_correction|pricing_announcement|binding_change`), `subject` (canonical typed ref: `model:<ns>/<slug>`, `model:<ns>/<slug>#snapshots/<key>`, `service:<ns>/<provider>/<service>`, `service:<ns>/<provider>/<service>#bindings/<key>`, `service:<ns>/<provider>/<service>#prices/<key>`, `provider:<ns>/<id>`, or `family:<ns>/<id>`), `scope` (`{ level: model_global|snapshot|service|call_id|region|account_tier|market, ... }`), `authority` (`vendor_official|provider_official|upstream_notice|official_social|third_party_report`), `announcedAt`, `checkedAt`, `source`, `locator`, `rawStatusText`. **WHY**: grounds every lifecycle transition in an auditable verbatim vendor statement.
- **SHOULD & MAY**: `newStage`, `retirement` (`{ date?, retirementKind: hard|tentative|not_before|pending, rawDateText?, timezoneNote? }`), `migration` (`{ recommendedTarget?, callIdReplacement?, compatible?, notes? }`), `supersedes`, `retracts`, `effectiveFrom`, `evidence`, `notes`.
- **MUST NOT**: use `authority: "third_party_report"` for `deprecation` / `retirement_notice` / `retirement_confirmed` (`AUTH_THIRD_PARTY_LIFECYCLE`); omit timezone on `retirementKind: "hard"` (`LIFE_HARD_RETIREMENT_MISSING_TIMEZONE`); include `retirement.date` on `retirementKind: "pending"`; retire models from HTTP 404 / legacy UI badges / successor launches; create `supersedes` cycles (`LIFE_SUPERSESSION_CYCLE`).

### `result` (`results/<ns>/<bench>/<slug>.jsonc`)
- **MUST**: `benchmark` (`benchmark:<ns>/<id>`), `resultKind` (`benchmark_score|leaderboard_rank|human_preference_rating|composite_index`), `reporterRelation` (`self_reported|third_party_independent|benchmark_maintainer`), `executor` (`org:`), `reporter` (`org:`), `method` (`official_harness|independent_reproduction|arena_voting|vendor_eval|custom_harness|unknown`), `target` (`{ model, snapshot? }`), `observedAt`, `config` (object), `score` (`{ value: decimalString, metric?, unit?, ciLow?, ciHigh?, rank?, voteCount?, sampleSize? }`), `source`. **WHY**: ensures reproducible, apples-to-apples benchmark comparisons.
- **SHOULD & MAY**: `subset`, `batchId`, `evaluatedAt`, `snapshotDate` (strongly recommended for all dynamic leaderboards & arenas!), `leaderboardMeta`, `comparabilityNote`, `redistribution`, `locator`, `evidence`, `notes`.
- **MUST NOT**: claim `third_party_independent` when `reporter` or `executor` is the target model's lab (`RESULT_INDEPENDENCE_VIOLATION`); set `executor` to the model lab on an Arena leaderboard (`LINT_BENCHMARK_EXECUTOR_UNIT_MISMATCH`); use `benchmark_score` on `kind: "arena"` (`RESULT_KIND_BENCHMARK_MISMATCH`); mismatch `score.unit` against `benchmark.unit`; reference a nonexistent `target.snapshot` (`LIFE_RESULT_MISSING_SNAPSHOT`).

---

## Step 4: Real-Repo Good vs Bad Examples (+ WHY)

| Example File | Kind & Scenario | Verdict & Real-Repo Lesson (WHY) |
| --- | --- | --- |
| [examples/good.jsonc](examples/good.jsonc) | Hard-deadline retirement `event` | **PASS** — modeled on [models/xai/grok-3/events/2026-05-15-retirement.jsonc](../../../models/xai/grok-3/events/2026-05-15-retirement.jsonc): `vendor_official`, explicit `-07:00` offset + `America/Los_Angeles`, verbatim `rawStatusText`, and `migration` target `model:xai/grok-4.3`. |
| [examples/good-arena-result.jsonc](examples/good-arena-result.jsonc) | Arena leaderboard `result` | **PASS** — modeled on [results/xai/chatbot-arena-text/grok-3.jsonc](../../../results/xai/chatbot-arena-text/grok-3.jsonc): `human_preference_rating`, `arena_voting`, `executor: "org:lmarena/lmarena"`, `reporter: "org:xai/xai"`, `self_reported`, `unit: "elo"`, `snapshotDate`. |
| [examples/bad.jsonc](examples/bad.jsonc) | Bad retirement `event` | **FAIL** — triggers `AUTH_THIRD_PARTY_LIFECYCLE`, `LIFE_HARD_RETIREMENT_MISSING_TIMEZONE`, and `EVENT_INFERRED_RETIREMENT_FORBIDDEN` (404 / legacy badge / successor launch). |
| [examples/bad-arena-result.jsonc](examples/bad-arena-result.jsonc) | Real `grok-3` Arena audit bugs | **FAIL** — reproduces `benchmark_score` on Arena (`RESULT_KIND_BENCHMARK_MISMATCH`), `executor: "org:xai/xai"` & `unit: "index"` (`LINT_BENCHMARK_EXECUTOR_UNIT_MISMATCH`), and false `third_party_independent` (`RESULT_INDEPENDENCE_VIOLATION`). |

---

## Step 5: Runnable Event & Result Audit Script (`scripts/check-event-result.ts`)

Validate any `event`, `result`, or `benchmark` file directly against schema, authority, timezone, and benchmark cross-check rules:

```bash
bun run .agents/skills/verify-events-and-results/scripts/check-event-result.ts <path/to/event-or-result.jsonc>
```

What it verifies: strict JSONC + Zod schema, `AUTH_THIRD_PARTY_LIFECYCLE`, `resolveHardRetirementDeadline` (`LIFE_HARD_RETIREMENT_MISSING_TIMEZONE`), inferred-retirement phrase guard, `RESULT_INDEPENDENCE_VIOLATION`, `RESULT_KIND_BENCHMARK_MISMATCH`, `RESULT_MAINTAINER_MISMATCH`, Arena `executor` & `unit` cross-checks against repo `benchmarks/`, and `snapshotDate` advisory.

---

## Step 6: Local Self-Check & Self-Audit Checklist

```bash
bun run .agents/skills/verify-events-and-results/scripts/check-event-result.ts <changed-file.jsonc>
bun run registry impact
bun run registry check --changed
bun run check
bun run lint
```

Manual diff self-audit:
- [ ] Every retirement/deprecation event cites an official vendor/provider notice with verbatim `rawStatusText`.
- [ ] Every `retirementKind: "hard"` deadline has an explicit ISO offset or valid IANA `timezoneNote`.
- [ ] When confirming a model retirement, the corresponding `coverage/<ns>/*.jsonc` entry was updated to `retired_historical`.
- [ ] Every Arena result sets `executor: "org:lmarena/lmarena"`, `resultKind: "human_preference_rating"`, `method: "arena_voting"`, and `unit: "elo"`.
- [ ] Self-reported scores never set `reporterRelation: "third_party_independent"`.

---

## Step 7: Writing & Submitting the PR (提交 PR 规范)

1. **Title & commit convention**: `feat(events): record <ns>/<model> retirement notice` or `fix(results): correct <ns>/<model> arena executor and unit`.
2. **Fill [.github/PULL_REQUEST_TEMPLATE.md](../../../.github/PULL_REQUEST_TEMPLATE.md)**: link official deprecation notice or leaderboard snapshot URL, paste `check-event-result.ts`, `bun run registry impact`, and `bun run registry check --changed`.
3. **CI & Trusted-Agent Boundaries**: scope edits to `models/*/events/`, `benchmarks/`, `results/`, `sources/`, and `coverage/`; never modify protected governance or schema paths in data PRs.

See [references/rules.md](references/rules.md) for the complete `LIFE_*`, `AUTH_*`, and `RESULT_*` error-code reference.
