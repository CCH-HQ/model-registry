# Record Model — Rule & Error Code Reference (规则与错误码参考)

Normative error-code catalog for `model` and `snapshot` records.

## Inheritance & Lineage Codes

| Code | Trigger | WHY It Exists | How to Fix |
| --- | --- | --- | --- |
| `INH_MODEL_NOT_FOUND` / `INH_MISSING_PREDECESSOR` | `inherits.from` points to a nonexistent model ref | Resolved specs cannot be computed without the predecessor. | Create the predecessor model first or fix the ref typo. |
| `INH_CYCLE` | Model inheritance graph contains a cycle (`A -> B -> A`) | Inheritance resolution must be a finite DAG. | Remove the circular `inherits` pointer. |
| `INH_PREDECESSOR_DRIFT` | `inherits.revision` differs from the predecessor's current `revision` | Prevents silent inheritance of upstream spec changes without review. | Inspect predecessor changes, verify overrides still hold, then bump `inherits.revision`. |
| `INH_EMPTY_ARRAY_OVERRIDE` | Inheriting model explicitly sets an array (`tasks: []`, `modalities.input: []`) to empty | Bare `[]` is ambiguous between accidental overwrite and intentional clearing. | Omit the field to inherit, or use `setPatches` (`{ remove: [...] }`) / `{ replace: [...] }`. |

## Community Derivative & Authority Codes

| Code | Trigger | WHY It Exists | How to Fix |
| --- | --- | --- | --- |
| `AUTH_DERIVATIVE_MISSING_AUTHOR` | `derivedFrom[]` entry omits `author` | Every community repackage/quantization must clearly attribute its publisher. | Add `author: "org:<community>/<author>"`. |
| `AUTH_DERIVATIVE_UNTRACEABLE_BASE` | `derivedFrom[].baseModel` does not resolve to a registered base model | Lineage graphs require an existing upstream base model. | Add the upstream base model or correct `baseModel`. |
| `AUTH_DERIVATIVE_LAB_IMPERSONATION` | Community derivative sets `publisher` to the upstream lab org (e.g., `org:meta/meta` on an Unsloth GGUF) | Prevents unofficial community weights from appearing as official first-party releases. | Set `publisher` and `derivedFrom[].author` to the community org (e.g., `org:unsloth/unsloth`). |
| `AUTH_DERIVATIVE_INVALID_MODEL_CARD` | `derivedFrom[].modelCard` is missing or not `https://` | Reviewers must be able to verify weights and license directly. | Link the official Hugging Face / ModelScope / GitHub HTTPS model card URL. |

## Release, Feature & Description Hygiene Codes

| Code | Trigger | WHY It Exists | How to Fix |
| --- | --- | --- | --- |
| `RELEASE_FABRICATED_MIDNIGHT` | `release.date` ends in `T00:00:00Z` without `timezoneNote` | Inventing UTC midnight falsifies release timing across timezones. | Use date-only `YYYY-MM-DD` unless the source publishes an exact clock timestamp with timezone. |
| `FEATURE_UNVERIFIED_FALSE` | Bare `false` in `features` without an `evidence` pointer | Unverified silence is NOT proof of non-support; false negatives break capability routing. | Omit unknown features, or use `{ "state": "unsupported", "source": "source:..." }` with official proof. |
| `DESC_MISSING_LOCALE` / `DESC_BANNED_*` / `DESC_BASIS_DRIFT` | Missing `zh-CN`/`en`, banned price/score/superlative/availability text, or stale `factFingerprint` | Keeps bilingual catalog copy accurate, neutral, and synced to structural facts. | Edit descriptions per `write-descriptions` and recompute fingerprints via `check-description.ts --compute-basis`. |

## Unpriced / Invite-Only Preview Checklist

- Set `stage: "preview"` (or `"experimental"` / `"research"`).
- Record confirmed facts (`release`, `modalities`, `reasoning`, `safetyEvaluations`) and omit unconfirmed `limits`.
- Use the exact 5-level release evidence hierarchy from `rules/families.ts`: `press_release > official_blog > api_changelog > model_card > official_social` (valid `sourceKind` values in `schemas/primitives.ts`: `press_release | official_blog | api_changelog | api_docs | pricing_page | model_card | official_social | benchmark_paper | brand_guide | government_notice | third_party`).
- Do NOT create a tariff with `"0"` rates; track the preview as unpriced in `coverage` (`models[].status: "covered"` + `pricingUnits[].status: "unpriced"`) and `binding` (`pricingStatus: "unpriced"`, omit `offers`) until commercial pricing is published.
