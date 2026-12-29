# CCH-HQ Model Registry

An independent, open-source, source-backed AI model metadata, pricing, capability, benchmark, and SVG icon registry.

`CCH-HQ/model-registry` serves as the canonical public metadata store for AI labs, product families, models, snapshots, API providers, native-currency pricing rules, standalone billable resources, benchmarks, evaluation results, calendars, open vocabularies, brand-compliant SVG icon assets, and permanent bitemporal change history. Downstream consumers (including CCHP's Cloud Pricing Table / CPT) build their own distribution and conversion adapters on top of this repository without polluting the source data model.

## Design Pillars

- **JSONC + TypeScript + Bun + Zod 4**: Human- and machine-readable JSONC source files (`//` and `/* */` comments preserved via local AST edits, no trailing commas, duplicate-key & unsafe-integer rejection) with a single Zod 4 strict input schema source of truth generating JSON Schema Draft 2020-12 (`editor/*.schema.json`) and bilingual field reference documentation (`docs/fields/*.md`).
- **Zero-Enum-Edit Extensibility**: Labs, providers, product families (arbitrary-depth DAG), models (all AI modalities & tasks), benchmarks, icon variants, and open vocabularies (`vocab/`) are discovered purely by directory layout and typed references (`org:<ns>/<id>`, `family:<ns>/<id>`, `model:<ns>/<id>`, `provider:<ns>/<id>`, `calendar:<ns>/<id>`, `source:<ns>/<key>#<locator>`).
- **Evidence-Scoped & Bitemporal**: Source authority is enforced per JSON Pointer (child overrides never fall back to parent scope); every key fact maintains immutable structured `history/` entries supporting both effective-time (`asOf`) and knowledge-time (`knownAt`) queries with deterministic replay checks.
- **Honest Inheritance, Lifecycle & Pricing**:
  - Default capability inheritance pinned to predecessor revision (`inherits: { from, revision }`) with explicit `false` / `"unknown"` overrides and drift alerts.
  - Hard-deadline automatic retirement (`asOf >= deadline`) with timezone precision, postponements, withdrawals, and restorations—never mislabeling `legacy`, `tentative`, `not_before`, or missing catalog items as retired.
  - Independent native-currency pricing (`CNY`, `USD`, etc. with zero FX conversion), `whole_request` vs `graduated` tiers, holiday-aware peak/off-peak schedules (`Asia/Shanghai` + statutory calendars), and explicit discount combination rules (`stack`, `exclusive`, `replace`, `unconfirmed`).
- **Mandatory Bilingual Descriptions (`zh-CN` + `en`)**: Every model entry ships with original, structured-fact-backed Chinese and English descriptions following a 7-point editorial checklist and `descriptionBasis` fingerprint tracking.
- **Rights-Compliant SVG Pipeline**: Deterministic multi-variant SVG generation (`mono.svg`, `color.svg`, `square-bg.svg`, and custom variants) enforcing strict XML allowlisting, asset-prefixed IDs, light/dark visibility checks, and brand redistribution/modification permissions.
- **Agent-Native Contribution**: Ships 6 task-scoped Agent Skills under `.agents/skills/`, `AGENTS.md`, `CONTRIBUTING.md`, community PR validation, and scoped trusted-Agent direct-write verification (`governance/trust-policy.jsonc`).

## Quick Start

```sh
bun install --frozen-lockfile --ignore-scripts
bun run check
```

### Core Commands

| Command | Purpose |
|---|---|
| `bun run check` | Full verification suite: typecheck, schema sync, field docs sync, SVG pipeline check, cross-file registry check, CCHP compatibility baseline check, and all tests (incl. T01–T28 acceptance suite). |
| `bun run typecheck` | TypeScript strict type checking (`tsc --noEmit`). |
| `bun run schema` / `bun run schema:check` | Regenerate or verify `editor/*.schema.json` (JSON Schema Draft 2020-12, `io: "input"`). |
| `bun run fields:gen` / `bun run fields:check` | Regenerate or verify `docs/fields/*.md` from Zod field metadata. |
| `bun run icons:build` / `bun run icons:check` | Build deterministic derived SVG variants into `generated/icons/` or verify in an isolated temp directory. |
| `bun run registry find <query>` | Deduplicate & search entities, aliases, call IDs, providers, and families. |
| `bun run registry new <kind> ...` | Scaffold minimal valid JSONC templates with field hints. |
| `bun run registry impact [--base <ref>]` | Inspect inheritance impact, description basis drift, affected offers, family pointers, and history diff. |
| `bun run registry check [--changed]` | Run L1/L2/L3 validation across source files, references, authority, pricing, schedules, history replay, and trust policy. |
| `bun run registry coverage` | Print per-lab model, pricing, metadata, benchmark, and icon coverage reports with explicit denominators and pending items. |
| `bun run compat:cchp` | Run the independent CCHP CPT Appendix A/B compatibility audit (decoupled from source schemas). |

## Repository Layout

```text
org/<ns>/<id>/org.jsonc                        # Labs, companies, benchmark orgs, community authors
families/<ns>/<id>/family.jsonc                # Arbitrary-depth product-line trees & family pointers
models/<ns>/<id>/model.jsonc                   # Public product models (with snapshots/ & events/)
providers/<ns>/<id>/provider.jsonc             # API providers, services/, bindings/, prices/
resources/<ns>/<id>/resource.jsonc             # Standalone billable resources (search, containers, storage, etc.)
calendars/<ns>/<id>.jsonc                      # Holiday & workday calendars for peak/off-peak schedules
benchmarks/<ns>/<id>/benchmark.jsonc           # Benchmark & leaderboard definitions
results/<ns>/<benchmark>/<key>.jsonc           # 3-tier benchmark runs & leaderboard snapshots
sources/<ns>/<key>.jsonc                       # Reusable official primary sources & revisions
vocab/<domain>/<ns>/<key>.jsonc                # Open vocabularies (units, charge keys, tasks, modalities, etc.)
history/<kind>/<ns>/<id>/<change>.jsonc        # Permanent bitemporal structured change records
coverage/<ns>/<key>.jsonc                      # Mainstream lab official catalog coverage checklists
schemas/  rules/  tools/  editor/  docs/fields/
compat/cchp/  fixtures/  tests/  governance/
.agents/skills/  AGENTS.md  CONTRIBUTING.md
```

## Licensing

- **Code & Tooling**: [MIT License](LICENSE)
- **Self-Authored Data & Original Copy**: [CC0 1.0 Universal](LICENSE-DATA)
- **Third-Party Logos, Trademarks, Weights & Quoted Material**: Excluded from MIT and CC0; see [TRADEMARKS.md](TRADEMARKS.md) and per-asset metadata.
