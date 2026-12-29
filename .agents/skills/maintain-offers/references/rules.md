# Rules Reference: `maintain-offers`

## 1. Five-Axis Channel Taxonomy (Spec §3.3)

Classify **each service** independently — never assign one permanent label to an entire provider organization:

| Axis | Starter Vocab Values | Evidence Basis |
|---|---|---|
| `origin` | `own`, `partner`, `external`, `unknown` | Relationship between the selling entity and the model's publishing lab |
| `sale` | `direct`, `resale`, `marketplace`, `unknown` | Who sets price and contracts with the customer; whether reselling another party's service |
| `operation` | `selfHosted`, `managedPartner`, `upstream`, `mixed`, `unknown` | Who physically runs inference (self-hosting open weights != reselling upstream API) |
| `routing` | `native`, `relay`, `aggregate`, `unknown` | Native single backend, single-hop relay, or multi-upstream aggregator |
| `authorization` | `confirmed`, `unverified`, `notApplicable` | Publicly selling a model does NOT prove official authorization; require verifiable proof for `confirmed` |

Rules:
- Using an OpenAI-compatible relay protocol does not by itself prove `resale`.
- If a single offer routes across multiple backends, record the routing pool and known members rather than attributing all traffic to one upstream.
- If distinct routing paths carry different prices (e.g., global vs EU processing scope in Frankfurt), split them into distinct service scopes (`T16`).

## 2. Verbatim Call-ID Bindings & Rolling Aliases (Spec §3.4)

- Bindings are scoped by provider, endpoint, protocol, access region, processing scope, `callId`, request conditions, and effective time.
- Preserve `callId` verbatim (exact case, `/`, `:`, `.`).
- Maintain fixed snapshot names, rolling aliases, and service-tier aliases separately.
- When a rolling alias switches target:
  - Append a new binding record with official source & effective window.
  - Keep the old binding in history (`T14`); never overwrite historical evaluation results or prices that belonged to the prior target.
  - If the exact switchover instant was not disclosed, preserve the uncertain transition window rather than fabricating a timestamp.
- Conflicting deterministic targets for the same `callId` in the same scope and time window MUST fail validation.

## 3. Native Multi-Currency Isolation (Spec §6.1)

- Store each official settlement currency (`CNY`, `USD`, `EUR`, etc.) independently under `quotes.<CURRENCY>` with its own `source`, `effective`/observation metadata, and rules.
- Website language indicates document edition only — a `zh-CN` page does not automatically mean Mainland-China-only billing, and a `$` symbol does not prove USD settlement is open to all accounts.
- Never check FX ratios between `CNY` and `USD`, never derive missing currencies via exchange rates, and never fall back across currency columns (`T15`).
- Separate `observedOn`/`checkedAt` (when verified) from `effective.from`/`effective.until` (when the price took effect).

## 4. Volume Bands, Schedules & Combinations (Spec §6.2–§6.5)

### Volume Modes (`volume`)
- **`whole_request`**: Single band selected by total request volume reprices **all** affected items (`affects: ["input", "output"]`) for the entire request. Example: DashScope `qwen3-vl-plus` (Frankfurt, global scope): 32,000 input tokens = `1 CNY/M` input + `10 CNY/M` output; 32,001 input tokens reprices the entire request to `1.5 CNY/M` + `15 CNY/M` (`T16`).
- **`graduated`**: Marginal per-band metering where each slice pays its own band rate.
- **Threshold Basis**: Explicitly state whether cache read/write tokens count toward the tier threshold (e.g., Anthropic >100K threshold includes cache read/write: 99,000 fresh + 1,001 cache read crosses into the higher band).
- **`coverage: "complete"` vs `"partial"`**: `complete` requires provable gap-free, non-overlapping coverage across the declared domain (`T18`). `partial` leaves uncovered regions `unknown` — never free or fallback-low.

### Peak/Off-Peak Schedules (`schedule`)
- Always declare `timezone` (e.g., `"Asia/Shanghai"`), `calendar` (`calendar:cn/statutory-2026`), `weekdays` (`1` = Monday .. `7` = Sunday), `exclude` (e.g., `["statutoryHoliday"]`), `makeupWorkdaysAsWorkdays` (`false` when weekends remain off-peak even on official makeup Saturdays, `T17`), half-open `[start, end)` `windows`, `defaultRate`, and `timeBasis` (`"request_start"` | `"request_end"` | `"usage_time"` | `"unknown"`).
- When `asOf` falls outside a calendar's `[coveredFrom, coveredThrough]` range and determining the rate depends on the calendar, evaluation MUST return `unknown` (`T17`).

### Discount & Modifier Combinations (`combination`)
- `stack`: Requires explicit `order[]`, `basis` (`"base_price"` | `"previous_result"`), and `charges[]`.
- `exclusive`: Lists mutually incompatible rule IDs (cannot produce a combined discounted price).
- `replace`: Declares which rule overrides another.
- `unconfirmed`: Records pending verification; never silently stacks or picks minimum.
- Validation rejects missing rule IDs, cyclic `stack` orders, or any pair listed as both `stack` and `exclusive` (`T18`).
- Never copy stacking conclusions across vendors (e.g., Anthropic cache+batch stack vs DashScope Qwen Max batch+cache mutually exclusive).
