# Manage Icons — Rule & Error Code Reference (规则与错误码参考)

Normative error-code catalog enforced by `tools/icons/rights.ts`, `tools/icons/sanitize.ts`, and `scripts/check-icon.ts`.

## Mandatory Coverage & 3-Variant Completeness Codes (`rules/data-lint.ts`, `scripts/check-icon.ts`)

| Code | Trigger | WHY It Exists | How to Fix |
| --- | --- | --- | --- |
| `VENDOR_MISSING_ICON` | Vendor `org` (`roles` in `lab`/`provider`/`cloud`/`reseller`/`aggregator`/`community_author`, or owning any `model`/`family`) has no `icons/<variant>.jsonc`, OR `provider` has no own `icons/<variant>.jsonc` and none of `iconFallbackOrg`/`brandOwner`/`operator` have an icon | Enforces 100% icon coverage across every model vendor and API provider in CI (`registry check` & `registry lint`). | Add `<entity>/icons/color.jsonc` using the 4-tier sourcing workflow (Tier 1 MIT `@lobehub/icons-static-svg` -> Tier 2 CC0 `simple-icons`/open SVG -> Tier 3 `attributed` official brand SVG with top-level XML attribution comment -> Tier 4 `linkOnly` strictly when no official SVG exists), or set `iconFallbackOrg`/`operator` on a provider. |
| `ICON_SVG_INCOMPLETE_VARIANTS` | An `org` or `provider` commits at least one `redistribution: "allowed"` or `"attributed"` icon without covering all required core variants (`color`, `mono`, `square-bg`, honoring `layoutOnly`/`colorOnly`/`prohibited` modification restrictions) | Ensures redistributable SVG icon sets support light, dark, monochrome, and square-badge UI slots consistently. | Provide all required core variants (`color.jsonc`, `mono.jsonc`, `square-bg.jsonc`) as committed sanitized `.svg` files or deterministic `recipe` JSONC manifests, then verify via `bun run icons:build && bun run icons:check`. |

## Brand Rights & Metadata Codes (`tools/icons/rights.ts`, `schemas/entities/icon.ts`)

| Code | Trigger | WHY It Exists | How to Fix |
| --- | --- | --- | --- |
| `RIGHTS_REDISTRIBUTION_FORBIDDEN_FILE` | Sibling `.svg` committed on disk while `redistribution` is `"linkOnly"` or `"pending"` | Committing restricted trademarks infringes brand terms. | Delete the `.svg` immediately and keep only `<variant>.jsonc`. |
| `RIGHTS_REDISTRIBUTION_FORBIDDEN_FILE_FIELD` | Manifest declares `"file": "..."` while `redistribution` is `"linkOnly"` or `"pending"` | Metadata must not claim a local redistributed SVG exists. | Remove `"file"` from `<variant>.jsonc`. |
| `RIGHTS_RECIPE_FORBIDDEN` | Manifest declares `recipe` while `modification` is `"prohibited"` / `"pending"`, or `redistribution` is `"originalOnly"`, or recipe violates `layoutOnly`/`colorOnly` | Respects brand alteration bans (e.g., no mono recolor on `layoutOnly`; no badge frame on `colorOnly`). | Remove `recipe` (use an official variant or `fallback`), or restrict the recipe to the permitted modification axis. |
| `MISSING_REFERENCED_SVG` | Manifest declares `"file": "x.svg"`, but `x.svg` is missing in `icons/` | Broken asset reference fails icon builds. | Commit the sanitized `x.svg` (if permitted) or remove `"file"`. |
| `MISSING_ATTRIBUTION_COMMENT` | Committed SVG for a `redistribution: "attributed"` variant lacks a canonical top-level XML attribution comment (`<!-- Source: https://... | Attribution: ... copyright/trademark ... -->`) | Ensures every nominative-use official brand SVG carries transparent upstream source provenance and copyright/trademark ownership notice inside the SVG file itself. | Prepend the canonical XML comment using `buildIconAttributionComment` / `injectIconAttributionComment` from `tools/icons/sanitize.ts` and re-run `bun run icons:check`. |
| `ORPHAN_SVG_WITHOUT_METADATA` | `<variant>.svg` committed without matching `<variant>.jsonc` | Every SVG MUST carry verifiable `source`, `rightsUrl`, and rights flags. | Add `<variant>.jsonc` with verified rights or delete the orphan `.svg`. |

## SVG Security & Visual Contrast Codes (`tools/icons/sanitize.ts`)

| Code | Trigger | WHY It Exists | How to Fix |
| --- | --- | --- | --- |
| `EMPTY_SVG` / `INVALID_XML` / `INVALID_SVG_ROOT` | Empty file, malformed XML, or root tag not `<svg>` | Prevents parser crashes and broken embeds. | Export valid standalone XML SVG with `<svg xmlns="http://www.w3.org/2000/svg" viewBox="...">`. |
| `FORBIDDEN_DOCTYPE_OR_ENTITY` / `FORBIDDEN_PROCESSING_INSTRUCTION` | `<!DOCTYPE>`, `<!ENTITY>`, or `<?...?>` (other than `<?xml?>`) | Blocks XXE / billion-laughs XML entity expansion attacks. | Strip all DTD/entity declarations and processing instructions. |
| `FORBIDDEN_ELEMENT` / `DISALLOWED_ELEMENT` | `<script>`, `<foreignObject>`, `<iframe>`, `<object>`, `<embed>`, `<feImage>`, HTML form/media tags, or non-allowlisted elements | Blocks script execution, HTML injection, and external image loading inside SVGs. | Keep strictly static vector geometry (`path`, `circle`, `rect`, `g`, `defs`, gradients, masks, clipPaths). |
| `FORBIDDEN_EVENT_HANDLER` | Any `on*` attribute (`onclick`, `onload`, `onerror`, etc.) | Prevents inline JS XSS execution when embedded in browsers. | Remove all `on*` attributes. |
| `FORBIDDEN_URI_SCHEME` / `FORBIDDEN_EXTERNAL_REF` | `javascript:`, `vbscript:`, `data:text/html`, or `http(s)://` / `//` inside `href` / `xlink:href` / `url(...)` | Blocks script URIs, SSRF, and runtime third-party tracking requests. | Inline vector paths; only local `#id` fragment references are allowed. |
| `FORBIDDEN_CSS_IMPORT` / `FORBIDDEN_CSS_EXPRESSION` / `FORBIDDEN_CSS_EXTERNAL_URL` | `@import`, `expression(...)`, or external `url(...)` in `<style>` / `style=""` | Blocks CSS-based exfiltration and legacy script execution. | Convert inline CSS to explicit SVG presentation attributes (`fill`, `stroke`). |
| `INVALID_VIEWBOX` | Missing or non-positive `viewBox` (`width <= 0` or `height <= 0`) | Required for predictable responsive scaling and recipe synthesis. | Set explicit numeric `viewBox="0 0 W H"`. |
| `UNPREFIXED_SVG_ID` / `UNPREFIXED_SVG_ID_REF` | Colliding unprefixed `id` / `url(#...)` in built outputs | Multiple inline SVGs on one HTML page collide on `#clip0` / `#grad1`. | Run `bun run icons:build` to auto-prefix IDs deterministically. |
| `LOW_CONTRAST_SURFACE` / `LOW_CONTRAST_LIGHT` / `LOW_CONTRAST_DARK` | Graphical contrast `< 3.0` against declared theme surface (`#FFFFFF` light / `#0B0F17` dark) | Prevents dark-on-dark or white-on-white invisible icons. | Restrict `themes` accurately (e.g., `["light"]` only), use `currentColor` for `mono`, or add an explicit `square-bg` variant if modification permits. |
