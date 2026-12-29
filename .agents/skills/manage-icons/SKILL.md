---
name: manage-icons
description: Manage brand-compliant SVG icon assets, rights verification (redistribution and modification permissions), manual originals, deterministic synthesis recipes, light/dark visibility checks, and icons:build/check pipelines in CCH-HQ/model-registry.
---

# Manage Icons (`manage-icons`)

Use this skill to register, verify, and deterministically build SVG icon variants (`mono.svg`, `color.svg`, `square-bg.svg`, and arbitrary custom variants) under `<entity>/icons/<variant>.jsonc` while strictly respecting brand trademark rights and SVG security rules.

## Trigger Conditions

Activate this skill whenever you need to:
- Add an official SVG brand mark for an org, family, model, provider, benchmark, or resource (`<entity>/icons/<variant>.jsonc` + optional `.svg`).
- Add a deterministic synthesis recipe (`mono`, `square-bg`, or custom variant) when brand rights permit modification.
- Register a new custom variant (e.g., `dark`, `wordmark`, `high-contrast`) — discovered automatically by filename without changing code.
- Record a brand asset whose redistribution is `linkOnly` or `pending` (metadata only, **no `.svg` committed**).
- Configure or audit per-variant fallback chains (`model -> family -> org`, or `provider -> authorized brand org`).

## Pre-Flight Checklist

1. **Read [TRADEMARKS.md](file:///home/ding/github/model-registry/TRADEMARKS.md)**: Third-party logos are **excluded** from MIT and CC0. Downloadable artwork does **NOT** imply permission to redistribute, recolor, or redraw.
2. **Verify primary brand guidelines**: Locate the official brand kit URL (`source`) and brand license/guidelines URL (`rightsUrl`), then classify:
   - `redistribution`: `allowed` | `originalOnly` | `linkOnly` | `pending`
   - `modification`: `allowed` | `colorOnly` | `layoutOnly` | `prohibited` | `pending`
3. **Check file commitment legality**:
   - If `redistribution` is `linkOnly` or `pending`, **DO NOT** commit any `.svg` file — commit only `<variant>.jsonc`.
   - If `modification` is `prohibited` or `pending`, **DO NOT** add a synthesis recipe or recolor/redraw the brand mark.
4. **Never overwrite manual originals**: A manually committed official `.svg` file always takes precedence over any generated recipe output.
5. **Verify fallback rules**: Models fall back `model -> family -> org`. Providers may fall back **only** to an explicitly authorized brand org — **NEVER** borrow a hosted model lab's logo.

## Step-by-Step Commands

```sh
# 1. Inspect existing entity and icon assets
bun run registry find "<entity-name>"

# 2. Scaffold icon metadata (or create <entity>/icons/<variant>.jsonc)
bun run registry new icon --target <entity-ref> --variant <color|mono|square-bg|custom>

# 3. Edit <entity>/icons/<variant>.jsonc with verified source, rightsUrl,
#    redistribution, modification, origin, viewBox, themes, and optional recipe.
#    Commit sibling <variant>.svg ONLY if redistribution is "allowed" or "originalOnly".

# 4. Build deterministic derived SVG variants into generated/icons/
bun run icons:build

# 5. Verify determinism (double temp-dir rebuild), XML sanitization, asset-prefixed IDs,
#    rights compliance, fallback provenance, and light/dark visibility
bun run icons:check

# 6. Validate cross-file references and full suite
bun run registry check --changed && bun run check
```

## Field References

- [docs/fields/icon.md](file:///home/ding/github/model-registry/docs/fields/icon.md) — `variant`, `source`, `rightsUrl`, `redistribution`, `modification`, `origin`, `file`, `digest`, `viewBox`, `themes`, `fallback`, `recipe`
- [docs/fields/README.md](file:///home/ding/github/model-registry/docs/fields/README.md) — Full field index
- [TRADEMARKS.md](file:///home/ding/github/model-registry/TRADEMARKS.md) — Legal separation & takedown policy

## MUST / SHOULD / MUST NOT

| Level | Rule |
|---|---|
| **MUST** | Record `source`, `rightsUrl`, `redistribution`, `modification`, `origin`, and `themes` on every `<entity>/icons/<variant>.jsonc`. |
| **MUST** | Run `bun run icons:build && bun run icons:check` after any icon or recipe change to guarantee deterministic output, XML safety, asset-prefixed IDs, and light/dark contrast checks. |
| **MUST** | Keep `generated/icons/` outputs separate from committed source/manual SVGs; never overwrite a manual `.svg` original. |
| **MUST** | Preserve exact provenance (`sourceEntity`, `sourceVariant`, `resolution`) on fallback assets — never claim a fallback icon as an entity's dedicated official icon. |
| **MUST** | Respect brand clear-space rules in `square-bg` recipes (`scale`, `offsetX`, `offsetY`, `paddingRatio`) rather than forcing one universal scale across all brands. |
| **SHOULD** | Prefer an official monochrome SVG over derived `mono` conversion, and add new custom variants (`dark.svg`, `wordmark.svg`) simply by dropping `<variant>.jsonc`. |
| **SHOULD** | Inspect both light (`#FFFFFF`) and dark (`#0B0F17`) visibility and edge clipping for every committed or derived SVG. |
| **MUST NOT** | Commit any `.svg` file when `redistribution` is `linkOnly` or `pending`. |
| **MUST NOT** | Recolor, redraw, or synthesize derived variants when `modification` is `prohibited` or `pending` (e.g., restricted brand marks like OpenAI). |
| **MUST NOT** | Flatten a complex multi-color gradient logo into monochrome `currentColor` unconditionally, or commit SVGs containing `<script>`, `<foreignObject>`, `on*` handlers, or external `href` links. |
| **MUST NOT** | Borrow a hosted model lab's icon as a provider's fallback, or create circular fallback chains (`T22`). |

## References & Examples

- Detailed rights matrix, sanitization, ID prefixing & fallback rules: [references/rules.md](file:///home/ding/github/model-registry/.agents/skills/manage-icons/references/rules.md)
- Valid JSONC example: [examples/good.jsonc](file:///home/ding/github/model-registry/.agents/skills/manage-icons/examples/good.jsonc)
- Anti-pattern example (annotated rights & security violations): [examples/bad.jsonc](file:///home/ding/github/model-registry/.agents/skills/manage-icons/examples/bad.jsonc)

## Missing-Evidence Exit Protocol

When brand redistribution or modification terms cannot be verified from official guidelines:
1. **Unclear redistribution terms**: Commit `<variant>.jsonc` with `redistribution: "pending"`, `modification: "pending"`, and **NO `.svg` file** (`file` omitted). Never upload the SVG "just in case".
2. **Downloadable official logo without explicit modification permission**: Set `redistribution: "originalOnly"` (if public distribution of untouched originals is permitted) and `modification: "prohibited"` (or `"pending"`). Do **NOT** synthesize `mono.svg` or `square-bg.svg`.
3. **Missing icon**: Missing icons never block model, pricing, or benchmark facts from landing — record the gap honestly so `bun run registry coverage` reports it accurately.
