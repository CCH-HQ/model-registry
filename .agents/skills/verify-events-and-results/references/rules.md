# Rules Reference: `verify-events-and-results`

## 1. Lifecycle Event Decision Matrix (Spec §5.3)

| Evidence / Temporal Condition | Effective Status at `asOf` | Rule Notes |
|---|---|---|
| Successor launched, `"legacy"` badge, webpage removed, HTTP 404/500, or aggregator flag | **No change** | Never infer deprecation or retirement without explicit official announcement (`T13`). |
| Explicit deprecation notice, no shutdown date | `deprecated` (`retirement.kind: "pending"`) | Record independently; never triggers auto-retirement. |
| Tentative date or `"not before YYYY-MM-DD"` lower bound | Scheduled review (`tentative` / `not_before`) | Never triggers automatic retirement (`T13`). |
| Official `hard` deadline with timestamp, `asOf < deadline` | `scheduled` | Displays planned retirement deadline. |
| Official `hard` deadline reached (`asOf >= deadline`), not postponed/withdrawn | `retired` (`reason: "deadlineElapsed"`) | Automatic evaluation — requires no manual confirmation commit (`T12`). |
| Official `hard` date-only deadline with known timezone | Local date preserved; conservative boundary at end of local day | Never write the derived end-of-day instant back as an official vendor timestamp. |
| Timezone or date semantics ambiguous | Pending review | Never fabricate `T00:00:00Z`. |
| Postponed, withdrawn, or restored | Apply scope-matching amendment first, then re-evaluate | Restoration preserves the earlier retired interval in history (`T12`, `T28`). |
| Vendor later confirms shutdown occurred | Add `confirmed` evidence | Keep original `deadlineElapsed` evaluation and full history. |

### Scope Isolation
- Every event specifies exact scope: `target` (model or `#snapshots/<key>`), optional `provider`, `deployment`, `region`, `processingScope`.
- Retiring `model:acme/m1#snapshots/0601` does **not** retire `model:acme/m1#snapshots/1201` or a rolling alias rebound to `1201`.
- Retiring a model on Cloud Provider A does **not** retire the same model on Provider B or self-hosted weights.

## 2. Three-Tier Benchmark & Leaderboard Separation (Spec §7.1)

| Tier (`reporterRelation`) | Meaning | Guardrails |
|---|---|---|
| `first_party` | Executed and reported by the model's publishing lab | Do not treat a lab quoting an external leaderboard as an independent run. |
| `independent` | Executed by an independent evaluation organization or researcher | Record exact runner, prompt/scaffold, tool access, and target service/snapshot. |
| `leaderboard` | Public multi-model ranking or preference voting arena (e.g., Arena Text) | Record arena org, track/category, filter criteria, snapshot date, method revision, display name, score, rank, and published CI. |

### Methodology & Non-Conflation Rules
- **Never swap `sampleCount` and `trials`**:
  - Example (Spec §7.1): SWE-bench Verified `73.3%` across `500` problems (`sampleCount: 500`), averaged over `50` trials (`trials: 50`), at `128K` thinking budget, with documented tool set and prompt.
- **Never collapse distinct reasoning budgets or scaffolds (`T20`)**:
  - Example (Spec §7.1): Terminal-Bench `40.21%` (thinking off, 6 runs) vs `41.75%` (32K thinking budget, 5 runs) MUST be stored as two separate records — never pick the max or average them into an unofficial headline score.
- **Never mix metric scales**: Preserve raw values and units (`percentage` `73.3` vs `ratio` `0.733`, Elo rating vs accuracy). Generate a comparability key covering benchmark version, subset, metric, tools, and budget; flag missing key conditions as non-comparable.
- **Dynamic leaderboards**:
  - If an arena exposes only current standings, record a snapshot stamped with `observedAt` — never backfill historical dates.
  - Never record total arena-wide vote count as a single model's vote count.
  - Preserve anonymous codenames verbatim; add an evidenced link only after public reveal.
  - Check whether candidate pool or scoring methodology changed before cross-date comparisons.
