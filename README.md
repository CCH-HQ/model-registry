[English](README.md) | [简体中文](README.zh-CN.md)

# CCH-HQ Model Registry

An independent, open-source, source-backed AI model metadata, pricing, capability, benchmark, lifecycle, and brand-compliant SVG icon registry.

`CCH-HQ/model-registry` serves as the canonical public metadata store for AI labs, organizations, product families, public models, fixed snapshots, API providers, standalone billable resources, native-currency pricing tariffs, statutory holiday calendars, benchmarks, evaluation results, open vocabularies, brand-rights-verified SVG icon assets, and permanent bitemporal change history.

## Project Vision & Phase-1 Scope

The registry is designed around a single discipline: **record every verified public fact once in its authoritative source file**, and let deterministic tooling derive JSON Schemas, bilingual field documentation, SVG icon variants, compiled JSON distribution bundles, impact reports, and audit diagnostics.

- **In Scope (Phase 1)**:
  - Canonical JSONC source files backed by strict Zod 4 schemas, cross-file semantic/temporal rules, and deterministic replayable bitemporal history.
  - Full-coverage verification tooling (`bun run check`, `bun run lint`, `bun run compat:cchp`, unit tests, and the T01–T28 acceptance suite).
  - **Deterministic compiled JSON distribution artifacts** built via `bun run build:json` and published automatically on every `main` commit through GitHub Actions / GitHub Releases (never committed as `dist/` bundles in git).
  - Dual-track governance (`governance/trust-policy.jsonc`), task-scoped Agent Skills (`.agents/skills/`), and bilingual GitHub Issue & Pull Request templates.
- **Explicitly Excluded from Phase 1**:
  - **Automated web crawlers or scrapers** — all facts enter through verified primary sources reviewed by human contributors or authorized Agents.
  - **Web UI rendering or frontend apps** — downstream consumers build dashboards, directories, or pricing explorers on top of the published JSON artifacts.
  - **Downstream CCHP Cloud Pricing Table (CPT) exporters** — the source data model stays vendor- and consumer-neutral; compatibility with CCHP CPT is verified independently and non-blockingly via `compat/cchp/`.

## What We Include vs. Do NOT Include

| Category | What We Include | What We Do NOT Include | Why |
|---|---|---|---|
| **AI Models** | All AI modalities & tasks (LLM, multimodal, reasoning, image, video, audio, realtime, ASR, TTS, embedding, rerank, OCR, world models, 3D, etc.); commercial GA, open-weights, verified community derivatives (independent author, model card, traceable base model), and **publicly announced / invite-only / research preview models without public pricing yet** (e.g., `GPT-Ada`, `SeedWorld 1.0 Preview`). | NDA or private custom enterprise contracts; unverified leaks, rumors, or anonymous screenshots; community re-uploads lacking a model card or traceable base model. | The registry is a public, auditable source of truth. Recording announced preview models early preserves technical, safety, and release facts without waiting for billing GA, while excluding rumors protects factual integrity. |
| **Providers & Channels** | All public API platforms — first-party labs, managed cloud partners, open-weights hosts, resellers, relays, and aggregators — classified independently per service across 5 channel axes (`origin`, `sale`, `operation`, `routing`, `authorization`). | Reseller or aggregator pages cited as proof of an official lab release date, native capability, or retirement; single company-wide "official/reseller" tags. | One company often operates both direct and resold services; per-service authority scoping prevents cross-platform contamination. |
| **Pricing & Resources** | Native-currency official tariffs (`CNY`, `USD`, `EUR`, etc.), standalone billable resources (web search, containers, storage, fine-tuning), `whole_request` vs. `graduated` volume tiers, holiday-aware peak/off-peak schedules, and explicit discount combination policies. | FX-converted prices; fabricated `"0"` / `$0` dummy tariffs for unpriced, waitlist, or inquiry-only models; copied competitor/reseller prices. | Fake `"0"` prices and silent FX conversions corrupt downstream billing calculators and hide real commercial terms. |
| **Descriptions** | Original, structured-fact-backed bilingual descriptions in both `zh-CN` and `en` dedicated under CC0-1.0, tracked via `descriptionBasis` fingerprints. | Verbatim copied vendor marketing copy; current prices, discounts, benchmark scores/rankings, live availability claims, or time-decaying superlatives (`最新`, `SOTA`, `latest`, `state-of-the-art`). | Descriptions must remain legally clean (CC0-1.0), evergreen, and non-contradictory with structured fields. |
| **Benchmarks & Lifecycle** | 3-tier separated evaluations (`self_reported`, `third_party_independent`, `benchmark_maintainer`) and dated leaderboard snapshots; explicit, scoped deprecation/retirement/postponement/withdrawal/restoration events. | Mixed-methodology headline averages; arena preference ratings stored as static dataset scores; inferred retirements from successor launches, `"legacy"` badges, HTTP 404s, or aggregator flags. | Preserves methodological comparability and avoids false shutdown alerts. |
| **Icons & Repo Artifacts** | Rights-verified SVG brand marks (`redistribution` & `modification` explicitly recorded), open vocabularies (`vocab/`), and permanent bitemporal `history/`. | Unauthorized third-party `.svg` files (`linkOnly` / `pending` rights); downstream CPT/UI/crawler code; committed `dist/` or `generated/` build bundles. | Respects trademark/copyright boundaries and keeps git history clean and merge-conflict-free. |

## What CAN Be Updated vs. What CAN / CANNOT Be Deleted

| Operation | Scope & Rules | Why |
|---|---|---|
| **CAN Update** | Adding tariffs when an unpriced preview model publishes public rates; updating tariffs, tiers, and schedules (preserving old terms via `effective.from`/`until` and `history/`); upgrading a release date to a higher-tier official source (preserving `earlierSignals`); filling verified API-doc specs to replace `inherited`/`unknown` and refreshing `descriptionBasis` + `zh-CN`/`en` copy; retargeting rolling `callId` bindings; appending lifecycle events (deprecation, postponement, withdrawal, restoration); adding new benchmark runs/snapshots; adding verified icon variants; updating `coverage/` statuses. | Real-world AI catalogs evolve continuously; additive and time-scoped updates keep current data fresh without erasing past truth. |
| **NEVER Delete** | Published or retired models, snapshots, families, orgs, providers, services, benchmarks, historical tariffs, permanent `history/**` entries, or referenced `sources/**` records. Never rename or delete stable `<ns>/<id>` identifiers when a lab rebrands or transfers product ownership. | Bitemporal `(asOf, knownAt)` replay, historical billing verification, and downstream stable references break permanently if historical entities are removed. Retired items receive a verified lifecycle event or `effective.until` — never `git rm`. |
| **MAY Delete** *(with explicit PR justification)* | Accidental duplicate entries (after merging facts into the canonical record); demonstrably fabricated, rumor-based, or erroneously merged records; unauthorized `.svg` files committed in violation of brand rights (keep the `.jsonc` metadata with `linkOnly` or `pending`); resolved `pendingItems` entries in `coverage/`; unreferenced temporary scratch fixtures. | Removes genuine errors and legal violations while preserving full auditability in git and PR history. |

## Design Pillars

1. **JSONC + Bun + TypeScript + Zod 4 → JSON Schema & Bilingual Field Docs**: Human- and machine-readable JSONC source files (`//` and `/* */` comments preserved via local AST edits, no trailing commas, duplicate-key and unsafe-integer rejection, decimal strings for money/ratios) validated by 19 strict Zod 4 input schemas (`z.strictObject`, `io: "input"`), automatically generating JSON Schema Draft 2020-12 (`editor/*.schema.json`) and bilingual field dictionaries (`docs/fields/*.md`).
2. **Zero-Enum-Edit Extensibility**: Labs, providers, arbitrary-depth product-family trees, models across all AI modalities, benchmarks, icon variants, and open vocabularies (`vocab/`) are discovered purely by directory layout and typed references (`org:<ns>/<id>`, `family:<ns>/<id>`, `model:<ns>/<id>`, `provider:<ns>/<id>`, `service:<ns>/<id>/<key>`, `calendar:<ns>/<id>`, `source:<ns>/<key>#<locator>`).
3. **Bitemporal History (`asOf` / `knownAt`) & JSON Pointer Evidence Scoping**: Source authority is enforced per JSON Pointer with strict longest-prefix matching (a failing child override never falls back to a parent source). Structured `history/` logs support both effective-time (`asOf`) and knowledge-time (`knownAt`) reconstruction with deterministic replay checks.
4. **Honest Capability Inheritance**: New models inherit known capabilities from a pinned predecessor revision (`inherits: { from, revision }`) without turning unmentioned press-release features into `false`. Explicit `false` requires removal proof; `"unknown"` pauses inheritance; set-valued fields use `{ add, remove, replace }` patches; predecessor edits trigger drift alerts via `bun run registry impact`.
5. **Evidence-Gated Retirement & Automatic Hard Sunset**: Lifecycle states follow explicit scoped announcements. Official `hard` shutdown deadlines evaluate automatically to `retired` (`deadlineElapsed`) once `asOf >= deadline` with timezone precision, while postponements, withdrawals, and restorations are linked via `supersedes` / `retracts`. `tentative`, `not_before`, `pending`, `"legacy"` labels, and missing catalog pages never trigger automatic retirement.
6. **Native-Currency Multi-Tier, Holiday & Peak/Off-Peak Pricing**: Each official settlement currency (`CNY`, `USD`, `EUR`, etc.) is recorded independently with zero FX conversion. Supports `whole_request` vs. `graduated` volume tiers, cache-inclusive threshold rules, holiday-aware peak/off-peak windows (`Asia/Shanghai` + statutory calendars such as `calendar:cn/statutory-2026` / `2027` with `makeupWorkdaysAsWorkdays` and `timeBasis`), and explicit discount combinations (`stack`, `exclusive`, `replace`, `unconfirmed`).
7. **Unpriced / Announced Preview Model Support**: Publicly announced, invite-only, or research preview models without published pricing yet (such as `GPT-Ada` and `SeedWorld 1.0 Preview`) are recorded immediately with verified technical, release, and safety facts (`model.jsonc`), optional call-ID bindings marked `pricingStatus: "unpriced"`, and coverage entries marked `status: "unpriced"` — **never** fabricating `$0` prices. Once public pricing launches, tariffs and updated statuses are added additively.
8. **Mandatory Bilingual Descriptions (`zh-CN` + `en`)**: Every formal model entry ships with original, idiomatic Simplified Chinese and English descriptions following a 7-item editorial checklist, strict banned-content checks, and `descriptionBasis` value-fingerprint tracking.
9. **Deterministic Rights-Compliant SVG Pipeline**: Builds reproducible derived icon variants (`mono.svg`, `color.svg`, `square-bg.svg`, and custom variants) with strict XML allowlisting (`fast-xml-parser`), deterministic asset-prefixed IDs (`mr-<8hex>-`), light (`#FFFFFF`) and dark (`#0B0F17`) visibility checks, and hard brand-rights enforcement (`redistribution` × `modification`).
10. **Dual-Track Governance (`governance/trust-policy.jsonc`)**: Community Pull Requests (`role: "community"`) and scoped data-only trusted Agents (`role: "trusted_agent"`) pass the exact same validation, lint, impact, and trust-scope CI gates.

## Repository Layout

```text
org/<ns>/<id>/org.jsonc                              # Labs, companies, benchmark maintainers, community authors
families/<ns>/<id>/family.jsonc                      # Arbitrary-depth product-line trees & computed family pointers
models/<ns>/<id>/model.jsonc                         # Public product models (specs, inherits, zh-CN+en copy)
models/<ns>/<id>/snapshots/<key>.jsonc               # Fixed weight/date snapshots under a public model
models/<ns>/<id>/events/<key>.jsonc                  # Scoped deprecation, retirement, postponement, restoration events
providers/<ns>/<id>/provider.jsonc                   # API brands, operators, official catalogs, brand assets
providers/<ns>/<id>/services/<key>/service.jsonc     # 5-axis channel scope, protocols, endpoints, rate limits
providers/<ns>/<id>/services/<key>/bindings/*.jsonc  # Verbatim call-ID bindings & rolling alias transitions
providers/<ns>/<id>/services/<key>/prices/*.jsonc    # Native-currency tariffs, volume tiers, schedules, combinations
resources/<ns>/<id>/resource.jsonc                   # Standalone billable resources (web search, containers, storage)
calendars/<ns>/<id>.jsonc                            # Statutory holiday & makeup-workday calendars
benchmarks/<ns>/<id>/benchmark.jsonc                 # Benchmark & leaderboard definitions
results/<ns>/<benchmark>/<key>.jsonc                 # 3-tier benchmark runs & dated leaderboard snapshots
sources/<ns>/<key>.jsonc                             # Reusable official primary sources & revisions
vocab/<domain>/<ns>/<key>.jsonc                      # Open vocabularies (units, charge keys, tasks, modalities, etc.)
history/<kind>/<ns>/<id>/<change>.jsonc              # Permanent bitemporal structured change logs (asOf + knownAt)
coverage/<ns>/<key>.jsonc                            # Per-lab official catalog coverage & denominator manifests
<entity>/icons/<variant>.jsonc                       # SVG icon metadata, brand rights, manual SVG or synthesis recipe
schemas/                                             # Zod 4 strict input schemas & JSONC parser (source of truth)
rules/                                               # Loader, authority, inheritance, pricing, lifecycle, history, coverage
tools/                                               # Schema/field generators, SVG pipeline, registry CLI, JSON builder
editor/                                              # Auto-generated JSON Schema Draft 2020-12 files
docs/fields/                                         # Auto-generated bilingual field reference dictionary
compat/cchp/                                         # Independent non-blocking CCHP CPT compatibility audit
fixtures/  tests/                                    # Fixtures, unit tests, and T01–T28 acceptance test suite
governance/trust-policy.jsonc                        # Dual-track write authorization & protected path manifest
.github/ISSUE_TEMPLATE/                              # Bilingual GitHub Issue Forms (5 forms + config)
.github/PULL_REQUEST_TEMPLATE.md                     # Bilingual PR checklist, operation decision & evidence table
.github/workflows/                                   # CI, PR Impact, Scheduled Temporal Check, JSON Release workflows
.agents/skills/                                      # 6 task-scoped Agent Skills (rules, good/bad examples, helpers)
AGENTS.md  CONTRIBUTING.md  CONTRIBUTING.zh-CN.md    # Normative Agent master guide & bilingual contributor guides
LICENSE  LICENSE-DATA  TRADEMARKS.md                 # MIT code, CC0-1.0 self-authored data, third-party brand boundaries
```

> Ignored build outputs (`generated/`, `dist/`, `build/`) are never committed to git.

## Quick Start & CLI Reference

**Prerequisites**: [Bun](https://bun.sh/) `1.5+` (CI uses `1.5.0`), Git, and optional `actionlint` when modifying `.github/workflows/*.yml`.

```sh
# Install locked dependencies without running untrusted lifecycle scripts
bun install --frozen-lockfile --ignore-scripts

# Run the complete local verification suite
bun run check && bun run lint
```

| Command | Purpose |
|---|---|
| `bun run check` | Full gate: `typecheck` → `schema:check` → `fields:check` → `icons:check` → `registry check` → `compat:cchp` → `bun test` (unit + T01–T28 acceptance suite). |
| `bun run lint` | Biome formatting & lint verification across `schemas/`, `rules/`, `tools/`, `compat/`, and `tests/`. |
| `bun run build:json` | Build deterministic compiled JSON distribution artifacts locally into `dist/` (the same bundle published on `main` commits; never commit `dist/`). |
| `bun run typecheck` | Strict TypeScript type checking (`tsc --noEmit`). |
| `bun run schema` / `bun run schema:check` | Regenerate or verify `editor/*.schema.json` (JSON Schema Draft 2020-12, `io: "input"`). |
| `bun run fields:gen` / `bun run fields:check` | Regenerate or verify `docs/fields/*.md` from Zod 4 field metadata. |
| `bun run icons:build` / `bun run icons:check` | Deterministically build derived SVG variants into `generated/icons/` or verify determinism, XML safety, rights, and contrast in isolated temp dirs. |
| `bun run registry find <query>` | Deduplicate & search entities, aliases, verbatim `callId`s, providers, and families. |
| `bun run registry new <kind> <path-or-id>` | Scaffold minimal schema-valid JSONC templates with field hints (zero central enum edits). |
| `bun run registry impact [--base <ref>]` | Inspect transitive dependents, inheritance drift, `descriptionBasis` drift, affected offers/bindings, family pointer shifts, and retirement impacts. |
| `bun run registry check [--changed] [--base <ref>] [--as-of <iso>] [--known-at <iso>]` | Run full or incremental L1/L2/L3 validation across JSONC syntax, refs, authority, pricing, schedules, bilingual descriptions, and bitemporal history replay. |
| `bun run registry history replay <entityRef> [--as-of <iso>] [--known-at <iso>]` | Reconstruct an entity's bitemporal state at `(asOf, knownAt)` from permanent `history/` logs. |
| `bun run registry coverage` | Print per-lab model, pricing (`covered` / `unpriced` / `inquiry_only` / `pending`), release precision, binding, and icon coverage reports. |
| `bun run compat:cchp` | Run the independent CCHP CPT Appendix A/B compatibility baseline audit (non-blocking for valid new public vocab terms). |
| `bun test` | Run all unit tests and the T01–T28 end-to-end acceptance suite (`tests/acceptance-t01-t28.test.ts`). |

## CI, Temporal Audits & Release Artifacts

- **Every Commit & Pull Request ([`.github/workflows/ci.yml`](.github/workflows/ci.yml))**: Enforces trust-policy diff scope (`governance/trust-policy.jsonc`), runs the full `bun run check` gate (including unit tests and the T01–T28 acceptance suite), runs `bun run lint`, and validates workflow files with `actionlint` on PRs modifying `.github/workflows/`.
- **Every Pull Request ([`.github/workflows/pr-impact.yml`](.github/workflows/pr-impact.yml))**: Runs `bun run registry impact --base origin/main` and `bun run registry check --changed --base origin/main`, publishing a structured impact summary directly to the GitHub Step Summary.
- **Daily Temporal Audit ([`.github/workflows/scheduled-temporal-check.yml`](.github/workflows/scheduled-temporal-check.yml))**: Runs daily at `01:00 UTC` (and on manual `workflow_dispatch` with optional `as_of`) to catch newly elapsed `hard` retirement deadlines (`asOf >= deadline`), expiring statutory holiday calendars, and coverage gaps even with zero new commits.
- **Every `main` Commit (JSON Bundle Release)**: Runs `bun run build:json` after validation passes to emit deterministic compiled JSON artifacts and publish them via GitHub Actions / GitHub Releases for downstream consumers.

## Contributing, Agent Skills & Issue Templates

New contributors and AI Agents should start with:
- **[CONTRIBUTING.md](CONTRIBUTING.md)** / **[CONTRIBUTING.zh-CN.md](CONTRIBUTING.zh-CN.md)** — Full step-by-step contributor guides, all 6 contribution scenarios (including unpriced preview models), and decision tables.
- **[AGENTS.md](AGENTS.md)** — Concise normative RFC 2119 rules, write-path boundaries, and CLI workflow.
- **[docs/fields/README.md](docs/fields/README.md)** — Auto-generated bilingual field dictionary for all 19 schemas.

### Task-Scoped Agent Skills (`.agents/skills/`)

| Skill | Scope |
|---|---|
| [`manage-entities`](.agents/skills/manage-entities/SKILL.md) | Organizations, labs, providers, arbitrary-depth families, benchmarks, open vocabularies |
| [`record-model`](.agents/skills/record-model/SKILL.md) | Priced & unpriced/preview models, snapshots, predecessor inheritance, capabilities, community derivatives |
| [`maintain-offers`](.agents/skills/maintain-offers/SKILL.md) | Services, 5-axis channels, verbatim call-ID bindings, native multi-currency tariffs, schedules, resources |
| [`verify-events-and-results`](.agents/skills/verify-events-and-results/SKILL.md) | Scoped lifecycle events (deprecation/retirement/postponement/restoration) & 3-tier benchmarks/leaderboards |
| [`write-descriptions`](.agents/skills/write-descriptions/SKILL.md) | Mandatory original `zh-CN` + `en` descriptions, 7-item checklist, `descriptionBasis` fingerprints |
| [`manage-icons`](.agents/skills/manage-icons/SKILL.md) | Brand rights verification, manual SVG originals, deterministic recipes, `icons:build` / `icons:check` |

### GitHub Issue & Pull Request Templates

- **Pull Requests**: [`.github/PULL_REQUEST_TEMPLATE.md`](.github/PULL_REQUEST_TEMPLATE.md)
- **Issue Chooser Config**: [`.github/ISSUE_TEMPLATE/config.yml`](.github/ISSUE_TEMPLATE/config.yml)
- **New Model or Lab (Priced or Unpriced Preview)**: [`.github/ISSUE_TEMPLATE/new-model-or-lab.yml`](.github/ISSUE_TEMPLATE/new-model-or-lab.yml)
- **Price, Spec, or Description Update**: [`.github/ISSUE_TEMPLATE/price-or-spec-update.yml`](.github/ISSUE_TEMPLATE/price-or-spec-update.yml)
- **Deprecation or Retirement Notice**: [`.github/ISSUE_TEMPLATE/deprecation-or-retirement.yml`](.github/ISSUE_TEMPLATE/deprecation-or-retirement.yml)
- **Brand Icon or Rights Request**: [`.github/ISSUE_TEMPLATE/icon-or-rights.yml`](.github/ISSUE_TEMPLATE/icon-or-rights.yml)
- **Data Error or Duplicate Cleanup**: [`.github/ISSUE_TEMPLATE/data-error-or-duplicate.yml`](.github/ISSUE_TEMPLATE/data-error-or-duplicate.yml)

## Licensing & Trademarks

- **Code, Schemas, Rules, Tooling & Tests**: [MIT License](LICENSE)
- **Self-Authored Structured Facts & Original Bilingual Descriptions**: [CC0 1.0 Universal](LICENSE-DATA)
- **Third-Party Logos, Trademarks, Weights & Quoted Materials**: Excluded from MIT and CC0; see [TRADEMARKS.md](TRADEMARKS.md) and per-asset rights metadata.
