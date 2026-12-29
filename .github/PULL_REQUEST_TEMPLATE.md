## Summary

<!-- Describe what real-world fact or tooling change this PR records. -->

## Change Scope

- [ ] Entities / Vocab (`org/`, `families/`, `providers/`, `benchmarks/`, `vocab/`)
- [ ] Model / Snapshot (`models/`)
- [ ] Offers / Bindings / Native-Currency Tariffs / Calendars (`providers/*/services/`, `resources/`, `calendars/`)
- [ ] Lifecycle Events / Benchmark Results (`*/events/`, `results/`)
- [ ] Bilingual Descriptions (`zh-CN` + `en`)
- [ ] SVG Brand Icons (`*/icons/`)
- [ ] Protected Code / Schema / Rules / Governance (requires maintainer review)

## Primary Sources

<!-- List direct primary source URLs, evidence tier, and retrieval date (YYYY-MM-DD). Never cite model memory or use a reseller page as proof of official lab facts. -->

- Source 1: `<https://...>` (tier: `press_release | official_blog | api_changelog | model_card | official_social | pricing_page | api_docs | brand_guide`, retrieved: `YYYY-MM-DD`)

## Verification Checklist

- [ ] **Primary Sources Verified**: Every new or changed fact links to an authoritative primary source with accurate date/timestamp precision.
- [ ] **JSONC Discipline**: UTF-8, 2-space indent, no trailing commas, no duplicate keys, decimal strings for prices/multipliers, untouched comments preserved.
- [ ] **Bilingual `zh-CN` + `en` Check** (if adding/updating descriptions or specs referenced by descriptions): Both `zh-CN` and `en` are original, pass the 7-item checklist, contain no banned words/prices/scores/availability, and update `descriptionBasis`.
- [ ] **Icon Rights Check** (if touching `*/icons/`): `source`, `rightsUrl`, `redistribution`, and `modification` are recorded; no `.svg` committed for `linkOnly`/`pending`; no unauthorized redraw/recolor; `bun run icons:build && bun run icons:check` passed.
- [ ] **Local Checks Passed**:
  - [ ] `bun run registry impact --base origin/main` reviewed
  - [ ] `bun run registry check --changed` passed
  - [ ] `bun run check` passed
  - [ ] `bun run lint` passed (if touching TypeScript files)
