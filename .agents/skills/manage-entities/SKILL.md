---
name: manage-entities
description: Create and update canonical organizations, AI labs, API providers, arbitrary-depth product families, benchmark definitions, and open vocabulary terms in CCH-HQ/model-registry without editing central enums or generated indexes.
---

# Manage Entities (`manage-entities`)

Use this skill to register or update foundational registry entities (`org`, `provider`, `family`, `benchmark`) and open vocabulary terms (`vocab`) using path-based discovery and typed references.

## Trigger Conditions

Activate this skill whenever you need to:
- Add a new AI lab, company, research group, benchmark maintainer, or community author (`org/<ns>/<id>/org.jsonc`).
- Add or update an API product brand / hosting platform (`providers/<ns>/<id>/provider.jsonc`).
- Create or reorganize a product-line family or multi-level family hierarchy (`families/<ns>/<id>/family.jsonc`).
- Register a new benchmark or leaderboard definition (`benchmarks/<ns>/<id>/benchmark.jsonc`).
- Register a new open vocabulary term — price unit, task, modality, file format, feature, protocol, trigger, charge key, channel value, positioning tier, derivation method, or metric (`vocab/<domain>/<ns>/<key>.jsonc`).

## Pre-Flight Checklist

1. **Deduplicate first**: Search by official name, former name, abbreviation, domain, and namespace via `bun run registry find <query>`. Never create a duplicate entity when a marketing name or operator changes.
2. **Verify official identity**: Confirm the entity's canonical domain, documentation URL, GitHub/Hugging Face org, or official social handle directly from primary sources.
3. **Separate developer from operator**: An AI lab (`org`) that develops models is distinct from an API platform (`provider`) that sells or hosts them — even when operated by the same company.
4. **Check family ancestry**: Confirm each family has at most one primary `parent` (`family:<ns>/<id>`) and forms a strict acyclic tree (no self-loop or indirect cycle).
5. **Confirm zero code/enum edits**: Adding an org, provider, family, benchmark, or vocab term **never** requires editing `schemas/`, `rules/`, `editor/`, or `docs/fields/`.

## Step-by-Step Commands

```sh
# 1. Check for existing entities or aliases
bun run registry find "<entity-name-or-code>"

# 2. Scaffold the target entity file (choose: org | provider | family | benchmark | vocab)
bun run registry new org --ns <ns> --id <id>
# or: bun run registry new provider --ns <ns> --id <id>
# or: bun run registry new family --ns <ns> --id <id>
# or: bun run registry new benchmark --ns <ns> --id <id>
# or: bun run registry new vocab --domain <domain> --ns <ns> --key <key>

# 3. Edit ONLY the target JSONC file (UTF-8, 2-space indent, no trailing commas,
#    complete bilingual zh-CN + en fields, primary source URLs).

# 4. Inspect downstream impact (family pointers, reverse references, history diff)
bun run registry impact --base origin/main

# 5. Validate changed files and reverse dependencies
bun run registry check --changed

# 6. Run full repository verification before opening PR or direct write
bun run check
```

## Field References

Consult the generated field dictionary (derived from Zod 4 metadata — single source of truth):
- [docs/fields/README.md](file:///home/ding/github/model-registry/docs/fields/README.md) — Complete schema index
- [docs/fields/org.md](file:///home/ding/github/model-registry/docs/fields/org.md) — Organizations, labs, research teams, community authors
- [docs/fields/provider.md](file:///home/ding/github/model-registry/docs/fields/provider.md) — API brands, operators, official catalogs
- [docs/fields/family.md](file:///home/ding/github/model-registry/docs/fields/family.md) — Arbitrary-depth product lines & pointer scope
- [docs/fields/benchmark.md](file:///home/ding/github/model-registry/docs/fields/benchmark.md) — Benchmark & leaderboard definitions
- [docs/fields/vocab.md](file:///home/ding/github/model-registry/docs/fields/vocab.md) — Open vocabulary terms (`domain`, `key`, `code`, `dimension`, `denominator`)

## MUST / SHOULD / MUST NOT

| Level | Rule |
|---|---|
| **MUST** | Run `bun run registry find` before creating any entity to prevent duplicates. |
| **MUST** | Keep stable `<ns>/<id>` path identifiers immutable across rebrands or operator transfers. |
| **MUST** | Distinguish publishing lab (`org`) from API service brand (`provider`) and actual service operator (`operator`). |
| **MUST** | Provide both `zh-CN` and `en` text for `name`/`definition`/`description` fields where required by schema. |
| **MUST** | Use lowercase kebab-case `key` for vocab filenames while preserving exact canonical `code` literals (e.g., `key: "per-m-tokens"`, `code: "per_M_tokens"`). |
| **MUST** | Use decimal strings for numeric bounds/denominators (`denominator: "1000000"`, `range: { min: "0", max: "100" }`). |
| **SHOULD** | Record official website, docs, changelog, and brand-guide URLs on `org` and `provider` records to anchor downstream evidence checks. |
| **SHOULD** | Use tags or lateral relations rather than secondary parents when a family spans multiple themes. |
| **MUST NOT** | Edit generated indexes (`editor/*.schema.json`, `docs/fields/*.md`) or add static entity enums in `schemas/` to register a new entity or vocab term. |
| **MUST NOT** | Create circular `family.parent` or `vocab.parent` chains, or duplicate the same model into multiple primary ancestor families. |
| **MUST NOT** | Attach a single permanent company-wide `reseller`/`official` label to a `provider` (channel axes belong on each `service`). |

## References & Examples

- Detailed rules & edge cases: [references/rules.md](file:///home/ding/github/model-registry/.agents/skills/manage-entities/references/rules.md)
- Valid JSONC example: [examples/good.jsonc](file:///home/ding/github/model-registry/.agents/skills/manage-entities/examples/good.jsonc)
- Anti-pattern example (annotated failures): [examples/bad.jsonc](file:///home/ding/github/model-registry/.agents/skills/manage-entities/examples/bad.jsonc)

## Missing-Evidence Exit Protocol

If you cannot verify an entity's authoritative domain, official name, maintainer organization, unit denominator, or license/rights provenance from a primary source:
1. **STOP** — do **NOT** fabricate URLs, guess denominators, or invent a maintainer org.
2. Record only the verified subset or leave the unverified item in a pending coverage note / PR description explaining exactly which primary link is missing.
3. For a new open-vocab term whose calculation operator does not yet exist in `rules/`, register the term and documentation only — do **NOT** claim executable pricing/evaluation support until a versioned code PR lands.
