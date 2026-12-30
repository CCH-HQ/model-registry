# Manage Entities — Rule & Error Code Reference (规则与错误码参考)

Normative reference for `org`, `family`, `provider`, `service`, `resource`, `source`, `vocab`, `calendar`, and `coverage` validation rules.

## Strict JSONC & Loader Codes

| Code | Trigger | WHY It Exists | How to Fix |
| --- | --- | --- | --- |
| `JSONC_TRAILING_COMMA` | Trailing comma in object or array | Guarantees deterministic formatting and lossless strict JSON compatibility. | Remove the trailing comma or run `scripts/format-and-check.ts <file> --write`. |
| `JSONC_DUPLICATE_KEY` | Same key declared twice in one object | Silent key overwrites corrupt pricing, features, and pointers. | Merge or delete the duplicate key. |
| `JSONC_UNSAFE_NUMBER` | Raw float (non-icon) or integer outside IEEE-754 safe range | Prevents floating-point rounding drift in prices and token limits. | Use exact decimal strings (`"0.03"`) for prices/decimals and safe integers for counts. |
| `LOAD_DUPLICATE_ID` | Two files resolve to the same canonical ref | Canonical IDs must map 1:1 to a single authoritative file. | Run `bun run registry find` and remove or merge the duplicate. |
| `LOAD_ID_PATH_MISMATCH` | Explicit `id` inside file disagrees with file path | Prevents broken reverse lookups across `sources/`, `calendars/`, `benchmarks/`. | Align `id` field with `<dir>/<ns>/<key>.jsonc`. |
| `LOAD_INLINE_SIDECAR_CONFLICT` | Same `binding`/`offer`/`snapshot` defined both inline and as sidecar | Ambiguous source of truth during merge and history replay. | Keep only the canonical sidecar file or inline block, never both. |
| `REF_MISSING_PARENT` / `REF_UNRESOLVED` | Reference (`org:`, `family:`, `service:`, `source:`, `calendar:`) does not exist | Dangling references break downstream joins and SDK bundles. | Add the target entity first or correct the ref typo. |
| `REF_MISSING_PROVIDER` | `watchSources[].provider` references a `provider:<ns>/<id>` not found in `providers/` | External watchers and join queries rely on valid provider links. | Add the referenced provider first or fix the provider ref typo. |
| `WATCH_SOURCE_DUPLICATE_URL` | Two `watchSources[]` entries on the same `org` or `provider` normalize to the same URL (case/default-port/trailing-slash insensitive) | Duplicate entries cause redundant polling and ambiguous scope/notes ownership. | Remove the duplicate entry or merge its `scope` and `notes` into one entry. |
| `VENDOR_MISSING_ICON` | Vendor `org` (roles `lab`, `provider`, `cloud`, `reseller`, `aggregator`, `community_author`, or owning any `model`/`family`) has no `icons/<variant>.jsonc`, OR `provider` has neither own `icons/<variant>.jsonc` nor any icon on `iconFallbackOrg`/`brandOwner`/`operator` | Guarantees 100% brand icon coverage across every model vendor and API provider in the catalog. | Add `<entity>/icons/color.jsonc` (recommended: sanitized SVG with `redistribution: "allowed"` covering `color`, `mono`, `square-bg`; or verified official `linkOnly` metadata with `rightsUrl` when redistribution is restricted), or point a provider's `iconFallbackOrg`/`operator` to an org with an icon. |
| `ICON_SVG_INCOMPLETE_VARIANTS` | An `org` or `provider` commits at least one `redistribution: "allowed"` icon but misses one or more required core variants (`color`, `mono`, `square-bg`) | Downstream light/dark/square-badge UI slots require a consistent 3-variant icon set whenever SVG redistribution and modification are permitted. | Commit sanitized `.svg` files or deterministic `recipe` JSONC manifests for all 3 core variants (`color`, `mono`, `square-bg`), respecting explicit `layoutOnly`/`colorOnly` brand limits, and verify with `bun run icons:build && bun run icons:check`. |
| `VOCAB_CYCLE` | `vocab.parent` points back to itself or forms a loop | Taxonomy walks must terminate deterministically. | Break the cycle so every `parent` strictly ascends. |

## Family, Description, Coverage & Governance Lint Codes

| Code | Trigger | WHY It Exists | How to Fix |
| --- | --- | --- | --- |
| `FAM_SELF_PARENT` / `FAM_CYCLE` | Family `parent` forms a self-loop or cycle | Lineage resolution requires a strict DAG. | Point `parent` strictly to the broader ancestor family. |
| `FAM_SELF_RELATED` / `FAM_ORDERING_CYCLE` | `relatedFamilies` self-ref or cyclic `orderingOverrides` | Prevents contradictory generation ordering. | Remove self-references and verify chronological order with primary sources. |
| `DESC_BANNED_PRICE` | Live currency or per-unit price (`0.03 元/次`, `CNY (0.03)`, `$0.01`) in `description` | Real audit defect in `resources/minimax/web-search` & `resources/zhipu/web-search`: price text in copy drifts immediately when rates change. | Strip all numbers/currencies from `description`; place native prices strictly in `quotes`. |
| `DESC_BANNED_SUPERLATIVE` / `DESC_BANNED_AVAILABILITY` | `最新`, `SOTA`, `现已上线`, `now available` in `description` | Marketing claims decay immediately and violate neutral catalog tone. | Rewrite in timeless, factual bilingual prose. |
| `LINT_DUPLICATE_SOURCE_URL` | Multiple `sources/**` or `officialCatalogs` entries share one generic landing URL (e.g., `https://openai.com/news/`) | Real OpenAI audit defect: generic index pages do not prove individual claims. | Replace with the specific article, docs section, or pricing page URL. |
| `LINT_RETIRED_MODEL_ACTIVE_COVERAGE` | Retired model (e.g., `claude-sonnet-4-5`) still listed as `status: "covered"` in `coverage` | Consumers rely on `coverage` to audit active catalog completeness. | Change `models[].status` to `"retired_historical"` and add a concise `reason`. |
| `LINT_NO_HARDCODED_LOCAL_LINKS` | Any `file://` URI in JSONC, Markdown, or scripts | Local absolute paths break for every other contributor and CI runner. | Replace with repo-relative paths or official `https://` URLs. |
| `TRUST_AGENT_GOVERNANCE_FORBIDDEN` / `TRUST_PROTECTED_PATH_FORBIDDEN` | Automated principal editing `trust-policy.jsonc`, `schemas/`, `rules/`, or `.github/` | Enforces human review over governance and schema boundaries. | Keep data PRs strictly within entity data paths. |

## Deletion Policy Quick Reference

- **MAY DELETE**: exact duplicates, unverified rumor entries, pre-merge typo files with zero inbound refs (`bun run registry impact`), resolved `coverage.pendingItems[]`.
- **NEVER DELETE**: retired entities, `history/**`, referenced `sources/**`, or published canonical IDs.
