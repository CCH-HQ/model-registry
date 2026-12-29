---
name: verify-events-and-results
description: Record scoped model/service lifecycle events (deprecation, hard/tentative/not_before/pending retirement, postponement, withdrawal, restoration) and 3-tier benchmark evaluations & dated leaderboard snapshots in CCH-HQ/model-registry.
---

# Verify Events & Results (`verify-events-and-results`)

Use this skill to maintain lifecycle events (`<entity>/events/<key>.jsonc`) and evaluation results / leaderboard snapshots (`results/<ns>/<benchmark>/<key>.jsonc`) with strict scope isolation, honest temporal semantics, and non-conflated benchmark methodology.

## Trigger Conditions

Activate this skill whenever you need to:
- Record an official deprecation notice, scheduled shutdown deadline, postponement, withdrawal, or service restoration (`events/<key>.jsonc`).
- Record a model release-stage transition (e.g., public preview -> GA/stable).
- Record first-party benchmark results from a lab announcement or model card (`reporterRelation: "first_party"`).
- Record independent third-party evaluations (`reporterRelation: "independent"`).
- Capture a dated public leaderboard or preference-arena snapshot (`reporterRelation: "leaderboard"`).

## Pre-Flight Checklist

1. **Verify scope & authority**: Confirm the announcement comes from the entity authorized to change **that exact** model, snapshot, provider, deployment, or region. Never infer deprecation from a new model launch, a `"legacy"` badge, a removed webpage, HTTP errors, or an aggregator's status column.
2. **Classify retirement precision**: Separate `hard` (explicit official shutdown deadline -> auto-retires at `asOf >= deadline`) from `tentative`, `not_before`, and `pending` (review-only — never auto-retire).
3. **Confirm exact evaluation target**: Pin results to an exact snapshot (`model:<ns>/<id>#snapshots/<key>`) whenever disclosed. If a rolling alias later moves to a new snapshot, **NEVER** carry old scores onto the new target.
4. **Verify benchmark definition exists**: Run `bun run registry find <benchmark>` to confirm `benchmark:<ns>/<id>` exists (otherwise use `manage-entities` first).
5. **Separate evaluation configurations**: Different thinking budgets, scaffolds, tools, prompts, or trial counts **MUST** be recorded as separate result entries — never pick the higher score or average them into an unofficial composite.

## Step-by-Step Commands

```sh
# 1. Locate target model, snapshot, service, or benchmark definition
bun run registry find "<model-or-benchmark-name>"

# 2. Scaffold a lifecycle event OR evaluation result
bun run registry new event --target model:<ns>/<id> --key <event-key>
# or: bun run registry new result --benchmark benchmark:<ns>/<id> --key <result-key>

# 3. Edit ONLY the target JSONC file:
#    - For events: exact scope, authoritative source, verbatim status text,
#      retirement.kind (hard|tentative|not_before|pending), and supersedes/retracts if amending
#    - For results: reporterRelation (first_party|independent|leaderboard), exact pinned target,
#      methodology (dataset version, sampleCount, trials, thinkingBudget, scaffold/tools),
#      raw value & unit (never confuse percentage vs ratio)

# 4. Inspect impact on family pointers (latestStable / latestAvailable), bindings, and history
bun run registry impact --base origin/main

# 5. Validate changed files, temporal rules, and cross-file references
bun run registry check --changed

# 6. Run full verification suite
bun run check
```

## Field References

- [docs/fields/event.md](file:///home/ding/github/model-registry/docs/fields/event.md) — Lifecycle events, `retirement.kind`, scope, `supersedes`, `retracts`
- [docs/fields/result.md](file:///home/ding/github/model-registry/docs/fields/result.md) — 3-tier benchmark runs, methodology, statistics, leaderboard snapshots
- [docs/fields/benchmark.md](file:///home/ding/github/model-registry/docs/fields/benchmark.md) — Canonical benchmark/leaderboard definitions
- [docs/fields/README.md](file:///home/ding/github/model-registry/docs/fields/README.md) — Full field index

## MUST / SHOULD / MUST NOT

| Level | Rule |
|---|---|
| **MUST** | Isolate every lifecycle event to its exact scope (model vs snapshot, provider, deployment, region) and cite the authorized publisher. |
| **MUST** | Distinguish `retirement.kind`: `hard` (auto-retires when `asOf >= deadline`) vs `tentative`, `not_before`, and `pending` (never auto-retire). |
| **MUST** | Model postponements, withdrawals, and restorations as separate linked events (`supersedes` / `retracts`) preserving full history. |
| **MUST** | Separate evaluation `reporterRelation` into `first_party`, `independent`, and `leaderboard`, and pin exact snapshots when disclosed. |
| **MUST** | Record separate result entries for distinct thinking budgets, scaffolds, tools, sample counts, and trial counts (e.g., 500 problems vs 50 trials). |
| **MUST** | Save dynamic leaderboards as dated observation snapshots (`asOf` / `observedAt`) without overwriting earlier dates or backfilling past ranks. |
| **SHOULD** | Record official migration recommendations separately from predecessor/successor lineage (a successor model is not automatically an official migration target). |
| **SHOULD** | Preserve verbatim anonymous leaderboard codenames and link them to official models only after verified public disclosure. |
| **MUST NOT** | Infer deprecation or retirement from a successor release, `"legacy"` label, docs removal, API errors, or third-party directory status (T13). |
| **MUST NOT** | Fabricate UTC midnight (`T00:00:00Z`) when a retirement notice gives only a local date or omits timezone. |
| **MUST NOT** | Carry an old snapshot's benchmark scores forward onto a shifted rolling alias, average disparate budgets into one score, or record total leaderboard votes as one model's vote count (T14 / T20). |

## References & Examples

- Detailed rules, temporal decision matrix & 3-tier benchmark specs: [references/rules.md](file:///home/ding/github/model-registry/.agents/skills/verify-events-and-results/references/rules.md)
- Valid JSONC example: [examples/good.jsonc](file:///home/ding/github/model-registry/.agents/skills/verify-events-and-results/examples/good.jsonc)
- Anti-pattern example (annotated failures): [examples/bad.jsonc](file:///home/ding/github/model-registry/.agents/skills/verify-events-and-results/examples/bad.jsonc)

## Missing-Evidence Exit Protocol

When lifecycle dates or evaluation conditions are missing or ambiguous:
1. **Deprecation announced without shutdown date**: Record `status: "deprecated"` with `retirement.kind: "pending"` — never invent a deadline.
2. **Shutdown date given without clear timezone or date semantics**: Preserve the raw date text and mark timezone/boundary pending — **NEVER** fabricate `T00:00:00Z`.
3. **Score from screenshot or repost lacking methodology/target**: **STOP** — do not commit unverified benchmark results; wait for the original experiment runner's report or leaderboard source.
4. **Rolling alias evaluated without disclosed snapshot**: Target the service/alias with `observedAt` date and mark underlying snapshot undisclosed — never guess which snapshot ran.
5. **Leaderboard reuse/redistribution terms unclear**: Verify permitted data storage scope before saving full snapshots; if restricted, stop and flag for maintainer review.
