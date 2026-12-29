---
name: maintain-offers
description: End-to-end maintainer playbook for recording and auditing service bindings, multi-currency tariffs, volume tiers, peak/off-peak holiday schedules, combination rules, and unpriced preview bindings.
---

# Maintain Offers / 维护绑定、价目表与计费规则

Canonical maintainer playbook for `providers/<ns>/<id>/services/<svc>/bindings/<key>.jsonc` and `providers/<ns>/<id>/services/<svc>/prices/<offer>.jsonc`.

## Scope — What We Include vs Exclude (收录范围与排除边界)

| Included (收录) | Excluded (不收录) | WHY (原因) |
| --- | --- | --- |
| Official API / platform `binding` records (`callId`, `target`, `targetState`, `protocol`) and commercial `tariff` records (`quotes` per native billing currency) | FX-converted synthetic currencies (e.g., multiplying CNY by 0.14 to invent USD) | Pricing engine enforces zero-FX isolation; only vendor-published native billing currencies are factual. |
| Unpriced / invite-only preview bindings (`doubao-seed-world-1-0-preview-261215`) with `pricingStatus: "unpriced"` and `offers` omitted | Fake `"0"` input/output tariffs created for unpriced models (`LINT_FAKE_ZERO_PRICE_FOR_UNPRICED`) | `"0"` means explicitly free (`pricingStatus: "free"`), never "price not published yet". |
| Exact decimal string rates (`"1.25"`), explicit `coverage` (`complete` / `partial`), `whole_request` vs `graduated` volume bands, holiday-aware peak/off-peak schedules (`calendar:cn/statutory-2026`), and explicit `combinations` | Unconfirmed discount stacking, missing `coverage`, inverted `output < input` column-swap typos, or `< 1` `context_cache` multipliers accidentally discounting `cache_write` | Prevents silent 10× billing errors and false discount stacking caught in real repo audits. |

---

## Step 1: Primary Source Web Verification (从来源网页核实开始)

1. **Inspect the vendor's official pricing table AND API models list side by side**:
   - Confirm exact `callId` strings (`binding`), billing currency (`CNY`, `USD`, `EUR`, etc.), unit (`per_M_tokens`, `per_image`, `per_request`, `per_second`), and `taxBehavior` (`tax_exclusive` / `tax_inclusive` / `unknown`).
   - Record separate primary sources in `sources/<ns>/<key>.jsonc` when domestic (`CNY`) and international (`USD`) sites publish distinct rate cards (e.g., Alibaba Bailian vs Model Studio International; Volcengine Ark vs BytePlus ModelArk).
2. **Verify high-risk rate invariants directly against the table**:
   - **Cache Write vs Cache Read**: verify whether `cache_write` is **1.0×–1.25×** base `input` while `cache_read` is **0.1×–0.5×**! Never apply a single `multiplier: "0.1"` to `["cache_read", "cache_write"]` (real Alibaba Bailian `qwen4-max` audit catch!).
   - **Output vs Input column order**: double-check `output >= input` for standard LLM tariffs to catch column swaps (real BytePlus `seed-2-0-mini` `0.422 < 0.75` audit catch!).
   - **Volume mode**: check whether crossing a threshold (e.g., `> 128K` tokens) reprices the **entire request** (`mode: "whole_request"`) or only tokens above the threshold (`mode: "graduated"`), and whether `includesCacheRead` / `includesCacheWrite` count toward the threshold!
   - **Peak/off-peak timezone & holidays**: record exact IANA timezone (e.g., `Asia/Shanghai`), `timeBasis` (`request_start` | `request_end` | `usage_occurred` | `billing_recorded` | `unknown`), `calendar` ref (`calendar:cn/statutory-2026`), `exclude: ["statutoryHoliday"]`, and `makeupWorkdaysAsWorkdays`.
3. **Unpriced / invite-only preview bindings** (e.g., ByteDance `doubao-seed-world-1-0-preview-261215`):
   - Record the `binding` with `callId`, `target`, `targetState: "verified"`, `status: "active"`, `pricingStatus: "unpriced"`, and **omit `offers`**.
   - **NEVER** attach a tariff with `"0"` rates; create `prices/<offer>.jsonc` (with `term.effectiveFrom`), update the binding to `pricingStatus: "published"` (exact enum: `"published" | "unpriced" | "inquiry_only" | "free_preview"`), and link `binding.offers` additively in a later PR once rates publish.

---

## Step 2: Query Existing Registry & Decide ADD vs UPDATE vs DELETE (查询现有条目并决策增/改/删)

```bash
bun run registry find "<callId-or-offer>"
bun run registry new binding providers/<ns>/<prov>/services/<svc>/bindings/<key>.jsonc
bun run registry new tariff providers/<ns>/<prov>/services/<svc>/prices/<offer>.jsonc
```

| Action | When to Choose | Concrete Rule & WHY |
| --- | --- | --- |
| **ADD (新增)** | New `callId` binding, new commercial offer, new `processingScope` (`global` vs `eu` vs `us`), or a new price cut with a distinct effective date window (`term.effectiveFrom`). | Keep distinct `processingScope` tariffs separate (`T16`) and never overwrite an earlier effective window when a scheduled price cut takes effect. |
| **UPDATE (更新)** | Adding a newly published currency quote, fixing a documented typo/audit bug (e.g., Bailian `cache_write` or BytePlus column swap), updating `checkedAt`, or attaching a newly published tariff to a previously unpriced binding. | Re-run `scripts/simulate-tariff.ts` after every edit to verify exact arithmetic across bands and schedules. |
| **MAY-DELETE (允许删除)** | Duplicate tariff/binding files, erroneous fake `"0"` tariffs created for unpriced models, or unverified rumor drafts. | Check `bun run registry impact` first to confirm zero bindings/coverage entries reference the deleted offer. |
| **NEVER-DELETE (严禁删除)** | Retired tariffs, historical effective-term tariffs, retired bindings, `history/**`, or referenced `sources/**`. | Mark retired bindings `status: "retired"` (with an official lifecycle event) and close old tariffs via `term.effectiveUntil` so historical cost replay remains intact. |

---

## Step 3: Field-by-Field Matrix (`MUST` / `SHOULD & MAY` / `MUST NOT`)

### `tariff` (`prices/<offer>.jsonc`)
- **MUST**: `offer` (slug), `coverage` (`"complete" | "partial"` at root or on every quote), `quotes` (min 1 ISO 4217 currency key; each quote MUST have `source` and price rates via `charges`, `peak`/`offPeak`, `rateTables`, or `rules`, with exact decimal strings like `"1.5"`). **WHY**: prevents silent partial-coverage extrapolation and IEEE-754 float drift.
- **SHOULD & MAY**: `service`, `target`, `seller`, `billingEntity`, `callIds`, `accessRegion`, `processingScope`, `market`, `accountTier`, `serviceMode`, `taxBehavior`, `unit` (`per_M_tokens`, `per_image`, etc.), `term` (`kind: effective | observed_snapshot`, `effectiveFrom`, `effectiveUntil`, `observedOn`, `checkedAt`), `quote.pricingStatus` (`public | inquiry_only | free | not_applicable | unknown`), `rules` (`volume`, `schedule`, `service_tier`, `promotion`, `region_adjustment`, `surcharge`), `combinations` (`stack`, `exclusive`, `replace`, `unconfirmed`), `resourceRefs`, `notes`.
- **MUST NOT**:
  - Omit `coverage` (`LINT_TARIFF_MISSING_COVERAGE`).
  - Use raw JS numbers for prices (`JSONC_UNSAFE_NUMBER`) — ALWAYS use exact decimal strings!
  - Put `multiplier: "0.1"` on a `context_cache` rule covering `cache_write` without explicit `charges.cache_write` (`LINT_CACHE_WRITE_MISPRICED_AS_READ`).
  - Swap `input` and `output` columns (`output < input`, `LINT_INVERTED_OUTPUT_BELOW_INPUT`).
  - Fake `"0"` prices for unpriced models without `pricingStatus: "free"` (`LINT_FAKE_ZERO_PRICE_FOR_UNPRICED`).
  - FX-convert currencies or assume undocumented rule stacking (declare `kind: "unconfirmed"` when stacking is ambiguous!).

### `binding` (`bindings/<key>.jsonc`)
- **MUST**: `callId`, `targetState` (`verified | model_only | undisclosed | unverified | disputed`), plus `target` (`model:<ns>/<slug>` or `model:<ns>/<slug>#snapshots/<key>`) whenever `targetState` is `verified` or `model_only`. **WHY**: separates confirmed call-ID-to-model routing from opaque/disputed aliases.
- **SHOULD & MAY**: `service`, `aliasKind` (`canonical | rolling | pinned | legacy | service_tier | opaque`), `protocol`, `endpoint`, `accessRegion`, `processingScope`, `serviceTier`, `requestConditions`, `effective` (`from`, `until`, `transitionNote`), `observedAt`, `checkedAt`, `status` (`active | deprecated | retired | unknown`), `pricingStatus` (`published` | `unpriced` | `inquiry_only` | `free_preview`), `offers` (omit when unpriced!), `sources`, `notes`.
- **MUST NOT**: attach `offers` to an unpriced / `inquiry_only` binding (`LINT_UNPRICED_BINDING_WITH_OFFERS`); guess a pinned snapshot target without official proof (`use model_only` instead).

---

## Step 4: Real-Repo Good vs Bad Examples (+ WHY)

| Example File | Kind & Scenario | Verdict & Real-Repo Lesson (WHY) |
| --- | --- | --- |
| [examples/good.jsonc](examples/good.jsonc) | Multi-currency tiered `tariff` | **PASS** — modeled on [qwen4-max.jsonc](../../../providers/alibaba/bailian/services/dashscope/prices/qwen4-max.jsonc) & [claude-haiku-5-5.jsonc](../../../providers/anthropic/anthropic/services/messages-api/prices/claude-haiku-5-5.jsonc): native `CNY`/`USD`, `whole_request` volume bands, `context_cache` with `multiplier: "1"` + explicit `cache_read` (0.1×) and `cache_write` (1.25×), explicit `exclusive` combination. |
| [examples/good-unpriced-binding.jsonc](examples/good-unpriced-binding.jsonc) | Unpriced preview `binding` | **PASS** — modeled on ByteDance `doubao-seed-world-1-0-preview-261215`: verified `callId` + `target`, `offers` omitted, zero fake `"0"` tariff. |
| [examples/good-holiday-schedule.jsonc](examples/good-holiday-schedule.jsonc) | Peak/off-peak + holiday `tariff` | **PASS** — modeled on [deepseek-flash.jsonc](../../../providers/deepseek/api/services/platform/prices/deepseek-flash.jsonc): `Asia/Shanghai`, `calendar:cn/statutory-2026`, `exclude: ["statutoryHoliday"]`, `makeupWorkdaysAsWorkdays: false`. |
| [examples/bad.jsonc](examples/bad.jsonc) | 4 real tariff audit bugs | **FAIL** — reproduces real Alibaba Bailian `context_cache` 0.1× `cache_write` bug, real BytePlus `seed-2-0-mini` `output < input` (`0.422 < 0.75`) bug, fake `"0"` unpriced quote, and missing `coverage`! |

---

## Step 5: Runnable Tariff Audit & Simulation Script (`scripts/simulate-tariff.ts`)

Validate any `tariff` or `binding` file and simulate live quotes through `rules/pricing.ts` (`evaluateTariff`):

```bash
# Audit + simulate across all currencies, volume tiers, and peak/off-peak/holiday timestamps
bun run .agents/skills/maintain-offers/scripts/simulate-tariff.ts <path/to/tariff-or-binding.jsonc>

# Simulate a specific currency, token size, and ISO-8601 timestamp
bun run .agents/skills/maintain-offers/scripts/simulate-tariff.ts <tariff.jsonc> --currency CNY --tokens 250000 --at 2026-10-01T14:00:00+08:00
```

What it verifies: strict JSONC + Zod schema, `coverage` presence, `validateVolumeBands`, `validateCombinations`, IANA timezone validity, `LINT_CACHE_WRITE_MISPRICED_AS_READ`, `LINT_INVERTED_OUTPUT_BELOW_INPUT`, `LINT_FAKE_ZERO_PRICE_FOR_UNPRICED`, `LINT_UNPRICED_BINDING_WITH_OFFERS`, and real `evaluateTariff` outputs using repo `calendars/`.

---

## Step 6: Local Self-Check & Self-Audit Checklist

```bash
bun run .agents/skills/maintain-offers/scripts/simulate-tariff.ts <changed-tariff-or-binding.jsonc>
bun run registry impact
bun run registry check --changed
bun run check
bun run lint
```

Manual diff self-audit:
- [ ] Every currency quote is backed by a native vendor pricing page (zero FX conversions).
- [ ] Simulated `SIM` totals from `simulate-tariff.ts` match manual calculator spot-checks for base, high-volume band, off-peak night, and statutory holiday timestamps.
- [ ] `cache_write >= input` and `output >= input` (or explicitly documented in `notes` if the vendor genuinely prices output below input).
- [ ] Unpriced previews omit `offers` and have zero `"0"` placeholder tariffs.
- [ ] Multi-discount tariffs declare explicit `combinations` (`stack` / `exclusive` / `replace` / `unconfirmed`).

---

## Step 7: Writing & Submitting the PR (提交 PR 规范)

1. **Title & commit convention**: `feat(pricing): add <provider>/<offer> tariff` or `fix(pricing): correct <provider>/<offer> cache_write rate`.
2. **Fill [.github/PULL_REQUEST_TEMPLATE.md](../../../.github/PULL_REQUEST_TEMPLATE.md)**: link official pricing pages, paste sample `simulate-tariff.ts` output plus `bun run registry impact` and `bun run registry check --changed`.
3. **CI & Trusted-Agent Boundaries**: keep changes scoped to `providers/`, `sources/`, `calendars/`, and `coverage/`; automated agents never alter `schemas/`, `rules/`, or `trust-policy.jsonc`.

See [references/rules.md](references/rules.md) for the complete `PRICE_*` and pricing lint error-code catalog.
