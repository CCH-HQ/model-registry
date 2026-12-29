---
name: maintain-offers
description: Maintain API provider services, 5-axis channel classifications, verbatim call-ID bindings, rolling aliases, native multi-currency tariffs (zero FX), volume bands, holiday peak/off-peak schedules, and discount combination policies in CCH-HQ/model-registry.
---

# Maintain Offers (`maintain-offers`)

Use this skill to record or update API services, call-ID bindings, native-currency price tables (`tariff`), standalone billable resources (`resource`), and statutory holiday calendars (`calendar`).

## Trigger Conditions

Activate this skill whenever you need to:
- Add a new hosted/direct/resale/aggregate API service for a model or snapshot (`providers/<ns>/<id>/services/<key>/service.jsonc`).
- Add or update a `callId` binding or rolling alias redirect (`.../bindings/<key>.jsonc`).
- Add or update official pricing in one or more settlement currencies (`.../prices/<key>.jsonc`).
- Configure `whole_request` vs `graduated` volume tiers, peak/off-peak time windows, statutory holiday calendars, or promotion/discount `combination` rules (`stack`, `exclusive`, `replace`, `unconfirmed`).
- Add or update a standalone billable resource (web search, code container, file/vector storage, fine-tuning, cache storage) under `resources/<ns>/<id>/resource.jsonc`.

## Pre-Flight Checklist

1. **Locate existing service & quotes**: Run `bun run registry find <provider-or-callId>` so you edit only the affected currency, binding, or rule instead of creating duplicate services.
2. **Verify seller & billing authority**: Confirm the price page belongs to the exact named `seller` / `billingEntity` for this offer. A reseller's quote can **never** prove a lab's direct price (and vice versa).
3. **Classify all 5 channel axes independently**: Determine `origin`, `sale`, `operation`, `routing`, and `authorization` for **this specific service** — never copy a company-wide label.
4. **Check all official settlement currencies**: If the vendor publishes separate `CNY` and `USD` official pages, record each as an independent quote under `quotes.<CURRENCY>` with its own source and effective term. **NEVER** apply FX conversion.
5. **Prepare boundary verification cases**: For tiered pricing (`whole_request` vs `graduated`), cache-inclusive thresholds, or peak/off-peak schedules, verify exact boundary inputs (e.g., `32000` vs `32001`, `08:59` vs `09:00`, statutory holiday, makeup Saturday, expired calendar).

## Step-by-Step Commands

```sh
# 1. Search existing providers, services, call IDs, and tariffs
bun run registry find "<provider-or-call-id>"

# 2. Scaffold new service, binding, tariff, resource, or calendar as needed
bun run registry new service --provider provider:<ns>/<id> --key <service-key>
# or: bun run registry new tariff --service service:<ns>/<id>/<service-key> --key <tariff-key>
# or: bun run registry new binding --service service:<ns>/<id>/<service-key> --key <binding-key>
# or: bun run registry new resource --ns <ns> --id <id>
# or: bun run registry new calendar --ns <ns> --id <calendar-id>

# 3. Perform a minimal, comment-preserving edit:
#    - Keep verbatim `callId` casing/slashes/colons/dots
#    - Write ALL prices & multipliers as non-negative decimal strings (no floats, no scientific notation)
#    - When only one currency changes, leave sibling currency quotes and comments untouched

# 4. Preview affected offers, binding transitions, and structured history diff
bun run registry impact --base origin/main

# 5. Validate changed files, pricing coverage, schedules, and combinations
bun run registry check --changed

# 6. Run full repository verification (including pricing & schedule tests)
bun run check
```

## Field References

- [docs/fields/service.md](file:///home/ding/github/model-registry/docs/fields/service.md) — Deployments, protocols, 5-axis `channel`, offers
- [docs/fields/binding.md](file:///home/ding/github/model-registry/docs/fields/binding.md) — Verbatim `callId`, `target`, rolling alias history, `targetState`
- [docs/fields/tariff.md](file:///home/ding/github/model-registry/docs/fields/tariff.md) — Native multi-currency `quotes`, `volume`, `schedule`, `combination`, `coverage`
- [docs/fields/resource.md](file:///home/ding/github/model-registry/docs/fields/resource.md) — Standalone billable resources & metering units
- [docs/fields/calendar.md](file:///home/ding/github/model-registry/docs/fields/calendar.md) — Statutory holidays, makeup workdays, coverage window
- [docs/fields/README.md](file:///home/ding/github/model-registry/docs/fields/README.md) — Full field index

## MUST / SHOULD / MUST NOT

| Level | Rule |
|---|---|
| **MUST** | Record every official settlement currency (`CNY`, `USD`, etc.) independently with its own source, effective term, and rules. |
| **MUST** | Preserve exact verbatim `callId` strings (casing, `/`, `:`, `.`) and separate rolling aliases from fixed snapshot bindings. |
| **MUST** | Classify every service across all 5 channel axes (`origin`, `sale`, `operation`, `routing`, `authorization`) using `"unknown"` where unverified. |
| **MUST** | Encode all prices and multipliers as non-negative decimal strings (`"0.006"`, `"1.5"`), never floats or scientific notation. |
| **MUST** | Explicitly distinguish `whole_request` (entire request reprices at threshold) from `graduated` (marginal per-band pricing) and record whether cache tokens count toward the threshold. |
| **MUST** | Reference an explicit `calendar:<ns>/<id>`, `timezone`, `makeupWorkdaysAsWorkdays`, and `timeBasis` for holiday-aware peak/off-peak schedules. |
| **MUST** | Encode discount interactions explicitly using `stack`, `exclusive`, `replace`, or `unconfirmed` — never assume undocumented stacking. |
| **SHOULD** | Keep edits strictly local: changing a `CNY` rate should leave `USD` values, timestamps, and comments byte-for-byte unchanged (T02 / T15). |
| **SHOULD** | Document exact boundary expectations (threshold ± 1 token, window edges, makeup Saturdays, deployment scope) in tests or PR notes. |
| **MUST NOT** | Apply FX conversion, copy another seller's price, or fall back to another currency column when a currency is unquoted. |
| **MUST NOT** | Record contact-sales or undisclosed fees as `"0"`, confuse `included`/`free`/`not_applicable`/`unknown`, or treat `checkedAt`/`observedOn` as `effective.from`. |
| **MUST NOT** | Share discount stacking conclusions across different vendors (e.g., applying Anthropic's cache+batch stacking rule to Alibaba DashScope). |

## References & Examples

- Detailed rules, 5-axis taxonomy, pricing & schedule mechanics: [references/rules.md](file:///home/ding/github/model-registry/.agents/skills/maintain-offers/references/rules.md)
- Valid JSONC example: [examples/good.jsonc](file:///home/ding/github/model-registry/.agents/skills/maintain-offers/examples/good.jsonc)
- Anti-pattern example (annotated failures): [examples/bad.jsonc](file:///home/ding/github/model-registry/.agents/skills/maintain-offers/examples/bad.jsonc)

## Missing-Evidence Exit Protocol

When pricing, routing, or schedule details are incomplete or ambiguous:
1. **Undisclosed or contact-sales price**: Record the offer/model and mark the price undisclosed — **NEVER** write `"0"` or convert from another currency.
2. **Unconfirmed discount stacking**: Record `combination` with `kind: "unconfirmed"` and a pending reason — **NEVER** multiply discounts or pick the cheaper rate by assumption.
3. **Opaque custom reseller model name**: Record the service, verbatim `callId`, and seller's own quote with `targetState: "undisclosed"` or `"unverified"` — **NEVER** guess the underlying model from string similarity.
4. **Undisclosed schedule `timeBasis` or expired holiday calendar**: Record `timeBasis: "unknown"` and do not fabricate future holiday dates; boundary-crossing requests or out-of-range dates evaluate to `unknown` until official data is published.
5. **Undated price change conflicting with active tariff**: Preserve both observations, narrow the uncertain interval (`T19`), and **STOP** rather than rewriting historical validity.
