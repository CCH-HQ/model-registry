# Maintain Offers — Rule & Error Code Reference (规则与错误码参考)

Normative error-code catalog for `tariff` (`prices/*.jsonc`) and `binding` (`bindings/*.jsonc`) records.

## Pricing Engine Codes (`rules/pricing.ts`)

| Code | Trigger | WHY It Exists | How to Fix |
| --- | --- | --- | --- |
| `PRICE_EMPTY_BANDS` | Volume rule defines zero bands | A volume rule without bands cannot price any request. | Add contiguous bands covering `[0, ∞)` (or mark `coverage: "partial"`). |
| `PRICE_INVALID_BAND` | Lower bound > upper bound, or negative threshold | Impossible interval produces undefined pricing. | Fix `gte`/`gt`/`lte`/`lt` bounds so `lower <= upper`. |
| `PRICE_OVERLAPPING_BANDS` | Two bands cover the same token count | Ambiguous billing rate at boundary tokens. | Use non-overlapping half-open/closed pairs (e.g., `lte: 128000` followed by `gt: 128000`). |
| `PRICE_MISSING_FIRST_TIER` | `coverage: "complete"` volume rule does not start at `0` | Leaves small requests unpriced despite claiming complete coverage. | Start the first band at `0` (e.g., `lte: 128000` or `gte: 0, lte: ...`) or set `coverage: "partial"`. |
| `PRICE_BAND_GAP` | Gap between consecutive bands under `coverage: "complete"` | Requests inside the gap return `undecided`. | Close the gap with matching boundaries (`lte: X` then `gt: X`). |
| `PRICE_COMBINATION_UNKNOWN_RULE` | `combinations[]` references a rule key absent from `quote.rules` | Typos silently disable exclusivity/stacking guards. | Match every referenced rule name to a key in `quote.rules`. |
| `PRICE_COMBINATION_CYCLE` / `PRICE_COMBINATION_SELF_REPLACE` | Cyclic `replace` graph or rule replacing itself | Infinite replacement loop during evaluation. | Express precedence as a strict acyclic chain. |
| `PRICE_COMBINATION_CONTRADICTION` | Same rule pair marked both `stack` and `exclusive` | Mutually contradictory pricing semantics. | Keep only the verified vendor policy (`stack`, `exclusive`, `replace`, or `unconfirmed`). |
| `PRICE_INVALID_TIMEZONE` | Schedule `timezone` is not a valid IANA zone (e.g., `"UTC+8"` or `"CST"`) | Ambiguous abbreviations break DST and local date lookups. | Use canonical IANA zones (`Asia/Shanghai`, `America/Los_Angeles`, `UTC`). |
| `PRICE_MISSING_CALENDAR` | Schedule references a `calendar:<ns>/<id>` not present in `calendars/` | Holiday exclusion cannot be evaluated without the calendar file. | Add `calendars/<ns>/<id>.jsonc` or fix the calendar ref. |

## Real-World Data Lint Codes (Audit Guardrails)

| Code | Trigger | WHY It Exists | How to Fix |
| --- | --- | --- | --- |
| `LINT_CACHE_WRITE_MISPRICED_AS_READ` | `context_cache` rule sets `multiplier < 1` across `cache_write` without explicit `charges.cache_write`, or `cache_write < input` | **Real Alibaba Bailian bug (7 tariffs)**: `multiplier: "0.1"` undercharged `cache_write` by 10× instead of 1.25×. | Set `multiplier: "1"` and declare explicit `charges.cache_read` and `charges.cache_write`. |
| `LINT_INVERTED_OUTPUT_BELOW_INPUT` | Standard token tariff has `output < input` (`0 < output < input`) | **Real BytePlus `seed-2-0-mini` bug**: swapped input (`0.75`) and output (`0.422`) columns. | Re-verify vendor pricing table columns; swap back if inverted (or document explicitly in `notes` if truly vendor-confirmed). |
| `LINT_FAKE_ZERO_PRICE_FOR_UNPRICED` | `input: "0"` / `output: "0"` without `pricingStatus: "free"` | **Unpriced-model trap**: fabricating `"0"` for previews misleads cost routers into treating paid previews as free. | Delete the fake tariff; omit `binding.offers` and mark unpriced until rates publish. |
| `LINT_UNPRICED_BINDING_WITH_OFFERS` | Unpriced / `inquiry_only` binding still lists `offers[]` | Contradictory state between binding pricing status and attached tariffs. | Omit `offers` until commercial tariffs are published. |
| `LINT_TARIFF_MISSING_COVERAGE` | Neither tariff root nor quote specifies `coverage` (`complete` / `partial`) | Reviewers cannot tell if unmodeled tiers are omitted intentionally or accidentally. | Add `"coverage": "complete"` or `"coverage": "partial"` explicitly. |

## Quick Calculation Pitfalls

- **Zero FX conversion**: never derive `USD` from `CNY` or vice versa.
- **`processingScope` isolation**: separate regional scopes (`global`, `us`, `eu`, `cn`) into distinct tariff files so `evaluateTariff` refuses silent cross-region mixing (`undecided`).
- **Peak/off-peak calendars**: remember `calendar:cn/statutory-2026` covers `2026-01-01..2026-12-31`; dates outside that span return `undecided` until the next year's calendar is added.
