# Verify Events and Results — Rule & Error Code Reference (规则与错误码参考)

Normative error-code catalog for `event`, `benchmark`, and `result` validation rules.

## Lifecycle & Authority Codes (`rules/lifecycle.ts`, `rules/authority.ts`)

| Code | Trigger | WHY It Exists | How to Fix |
| --- | --- | --- | --- |
| `AUTH_THIRD_PARTY_LIFECYCLE` | `deprecation`, `retirement_notice`, or `retirement_confirmed` has `authority: "third_party_report"` | Third-party rumors or scraped blogs cannot authoritatively retire a model. | Cite an official vendor/provider deprecation doc (`vendor_official` / `provider_official` / `upstream_notice` / `official_social`). |
| `LIFE_HARD_RETIREMENT_MISSING_TIMEZONE` | `retirementKind: "hard"` lacks an ISO-8601 offset (`-07:00`, `+08:00`, `Z`) AND lacks a valid IANA `timezoneNote` | Bare calendar dates are ambiguous across up to 26 hours of global timezones; never synthesize UTC midnight. | Add the vendor's published offset/IANA `timezoneNote`, or downgrade `retirementKind` to `tentative` / `not_before`. |
| `LIFE_UNRESOLVED_SUPERSEDES` | `supersedes` or `retracts` points to a nonexistent event ref | Broken correction chains prevent accurate timeline reconstruction. | Reference the exact existing event ref (`model:<ns>/<id>#events/<slug>`). |
| `LIFE_SUPERSESSION_CYCLE` | `supersedes` chain forms a cycle | Event chains must be strict DAGs. | Remove circular `supersedes` pointers. |
| `EVENT_INFERRED_RETIREMENT_FORBIDDEN` | Lifecycle event `rawStatusText`/`notes` relies on HTTP 404, legacy UI badge, or successor launch | API errors, UI redesigns, and new launches are NOT official shutdown notices. | Wait for and cite an explicit official deprecation/shutdown notice. |
| `LINT_RETIRED_MODEL_ACTIVE_COVERAGE` | Model has a confirmed retirement event, yet `coverage` still lists `status: "covered"` | Active catalog coverage must stay synchronized with lifecycle state. | Update `coverage/<ns>/*.jsonc` model entry to `status: "retired_historical"`. |

## Benchmark & Result Codes (`rules/authority.ts`, `rules/lifecycle.ts`)

| Code | Trigger | WHY It Exists | How to Fix |
| --- | --- | --- | --- |
| `RESULT_INDEPENDENCE_VIOLATION` | `reporterRelation: "third_party_independent"` while `reporter` or `executor` matches target model's lab org | Prevents self-published evaluations from masquerading as independent audits. | Change `reporterRelation` to `"self_reported"` (or cite a genuinely independent evaluator). |
| `RESULT_MAINTAINER_MISMATCH` | `reporterRelation: "benchmark_maintainer"` while `reporter !== benchmark.maintainer` | Maintainer-endorsed status is reserved for the benchmark's canonical maintainer org. | Match `reporter` to `benchmark.maintainer` or use `"third_party_independent"` / `"self_reported"`. |
| `RESULT_SELF_REPORTED_UNAUTHORIZED` | `self_reported` result cites a source not authorized for the target lab | Self-reported scores must come from the lab's own verified domains or official channels. | Cite the lab's official model card, blog post, or technical report. |
| `RESULT_KIND_BENCHMARK_MISMATCH` | `resultKind` incompatible with `benchmark.kind` (e.g., `benchmark_score` on `kind: "arena"`) | Prevents mixing ELO preference ratings with accuracy percentages. | Use `human_preference_rating` + `method: "arena_voting"` for `arena` benchmarks. |
| `LINT_BENCHMARK_EXECUTOR_UNIT_MISMATCH` | Arena `executor` set to model lab (`org:xai/xai`), or `score.unit` (`"index"`) mismatches `benchmark.unit` (`"elo"`) | **Real `results/xai/chatbot-arena-text/grok-3.jsonc` audit bug**: Arena votes are executed by `org:lmarena/lmarena` and measured in `elo`. | Set `executor: "org:lmarena/lmarena"` and align `score.unit` with `benchmark.unit`. |
| `LIFE_RESULT_MISSING_SNAPSHOT` | `result.target.snapshot` references a snapshot ref not present in the registry | Results pinned to a snapshot must resolve cleanly. | Add the snapshot under `models/<ns>/<id>/snapshots/` or fix the snapshot ref. |
