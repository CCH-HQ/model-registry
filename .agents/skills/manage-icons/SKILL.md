---
name: manage-icons
description: End-to-end maintainer playbook for rights-first brand icon metadata, safe static SVG sanitization, deterministic recipe derivation, explicit fallback declarations, and unauthorized-SVG cleanup.
---

# Manage Icons / 品牌图标版权、安全清洗与派生规范

Canonical maintainer playbook for `<entity>/icons/<variant>.jsonc` and `<entity>/icons/<variant>.svg` across `org`, `families`, `models`, `providers`, and `resources`.

## Scope — What We Include vs Exclude (收录范围与排除边界)

| Included (收录) | Excluded (不收录) | WHY (原因) |
| --- | --- | --- |
| **Mandatory** brand icon records for every model vendor `org` and API `provider` (`VENDOR_MISSING_ICON`), preferring clean sanitized **SVG** assets: `allowed` covering all **3 core repository variants** (`color`, `mono`, `square-bg`), or `attributed` official brand SVGs with canonical top-level XML attribution comments (`ICON_SVG_INCOMPLETE_VARIANTS`, `MISSING_ATTRIBUTION_COMMENT`) | Vendor `org` or API `provider` missing an icon record, committing an incomplete `allowed`/`attributed` SVG set, or committing an `attributed` SVG without the canonical XML source + copyright/trademark comment | Guarantees 100% visual brand coverage across every model vendor and provider while keeping every trademarked mark transparently attributed and verifiable. |
| Official proprietary/trademarked brand SVGs under `redistribution: "attributed"` (`modification: "prohibited"`, `origin: "official"`) for nominative brand identification, carrying `<!-- Source: <url> | Attribution: ... -->` at the top of the SVG; reserve `linkOnly` strictly for entities where no official SVG exists yet or an explicit takedown requires metadata-only linking | Committing any `.svg` file (or declaring `file`) when `redistribution` is `"linkOnly"` or `"pending"` (`RIGHTS_REDISTRIBUTION_FORBIDDEN_FILE`), or omitting the canonical XML attribution comment on `attributed` SVGs (`MISSING_ATTRIBUTION_COMMENT`) | Balances full visual coverage with strict nominative-use copyright/trademark attribution and rapid takedown compliance. |
| Official or open-licensed sanitized static SVGs (`@lobehub/icons-static-svg` MIT, `simple-icons` CC0-1.0, `thesvg` MIT, `gilbarbara/logos` CC0-1.0, or verified official brand SVGs) when `redistribution` is `"allowed"`, `"attributed"`, or `"originalOnly"` | Unsafe SVG constructs (`<script>`, `<foreignObject>`, `<iframe>`, `on*` handlers, `javascript:` URIs, external `http(s)://` refs, `<feImage>`, `<!DOCTYPE>`/`<!ENTITY>`) | Prevents XSS, SSRF, and external tracking leaks when downstream apps inline SVGs. |
| Deterministic derived variants (`origin: "derived"` + `recipe`) ONLY when `redistribution === "allowed"` AND `modification` permits the transformation (`allowed`, `layoutOnly`, or `colorOnly`) | Declaring `recipe` or synthesizing derivatives when `modification` is `"prohibited"` / `"pending"`, or `redistribution === "originalOnly"` (`RIGHTS_RECIPE_FORBIDDEN`) | Respects brand guidelines that permit verbatim redistribution but forbid recoloring or badge framing. |
| Explicit brand-authorized `fallback` / `provider.iconFallbackOrg` references | Unverified fan-redrawn SVGs, misattributed brand logos (e.g. substituting another company's mark), orphan `.svg` files without `<variant>.jsonc`, or invisible low-contrast marks (`LOW_CONTRAST_*`) | Guarantees every shipped icon is legally traceable, brand-accurate, and visually legible on light and dark themes. |

---

## Step 1: 4-Tier Sourcing Workflow & Rights Verification (四级溯源与版权核验)

Every new model vendor `org` (`roles` containing `lab`, `provider`, `cloud`, `reseller`, `aggregator`, or `community_author`, or owning any `model`/`family`) and every new API `provider` **MUST** provide an icon (`VENDOR_MISSING_ICON`). Follow this strict **4-tier sourcing priority** to ship clean, brand-accurate SVGs with transparent attribution:

1. **Tier 1 (Preferred for Open Marks) — MIT `@lobehub/icons-static-svg`**:
   - Check `@lobehub/icons-static-svg` (MIT license; clean AI-ecosystem color & mono SVGs) and verify the mark visually matches the exact vendor/provider brand (beware same-name collisions!).
   - Set `redistribution: "allowed"`, `modification: "allowed"`, `license: "MIT"`, `source` to the verified upstream SVG URL, and `rightsUrl` to the vendor's official brand/trademark terms or package `LICENSE`.
   - Cover all **3 core repository variants**: `color` (`color.svg`), `mono` (`mono.svg` or deterministic `mono` recipe), and `square-bg` (deterministic `square-bg` recipe or official badge SVG).
2. **Tier 2 — CC0 `simple-icons` / Open SVG Libraries / Official Open Press-Kit SVG**:
   - If not in `@lobehub/icons-static-svg`, check CC0-1.0 `simple-icons` (monochrome marks), MIT `glincker/thesvg`, CC0-1.0 `gilbarbara/logos`, or an official vendor open-licensed press kit / brand kit SVG.
   - Verify the exact brand match (never substitute a different product with the same name, and never use a platform/OS logo for an independent community author).
   - Classify `redistribution` (`allowed` vs `originalOnly`) and `modification` (`allowed` | `colorOnly` | `layoutOnly` | `prohibited`) accurately; whenever `redistribution === "allowed"`, cover all **3 core variants** (`color`, `mono`, `square-bg`) to satisfy `ICON_SVG_INCOMPLETE_VARIANTS`.
3. **Tier 3 (Standard for Proprietary/Trademarked Official Brand SVGs) — `redistribution: "attributed"`**:
   - When an entity has an official SVG logo (official website, official brand/press kit, official GitHub/Hugging Face/docs logo) that is proprietary or trademarked rather than open-licensed, bundle the sanitized official `color.svg` with:
     - `redistribution: "attributed"`, `modification: "prohibited"`, `origin: "official"`, `file: "color.svg"`, `license: "Trademark-Attribution"`, verified `source` (exact official SVG or brand page URL), `rightsUrl` (official brand/trademark terms or website), and accurate `digest` + `viewBox` + `themes`.
     - **MANDATORY top-level XML attribution comment** (generated via `buildIconAttributionComment` / `injectIconAttributionComment` in `tools/icons/sanitize.ts`, enforced by **`MISSING_ATTRIBUTION_COMMENT`**):
       ```xml
       <!-- Source: https://example.com/brand/logo.svg | Attribution: Official brand mark of Example AI; copyright and trademark rights belong to their respective owners; included solely for nominative brand identification. -->
       ```
   - `bun run icons:check` fails with `MISSING_ATTRIBUTION_COMMENT` if any `attributed` SVG lacks a top-level XML comment containing both `Source: https://...` and a copyright/trademark attribution notice. `tools/icons/export-package.ts` preserves this XML attribution comment across all 4 exported variants (`color`, `mono`, `square-bg`, `circle-bg`) and renders `attributed` badges on a clean light (`#FFFFFF`) tile.
4. **Tier 4 (Strict Reserve Fallback) — Verified Official `linkOnly` Metadata Record**:
   - Reserve `redistribution: "linkOnly"` **strictly** for entities where **no official SVG exists yet** (e.g., raster-only or no logo published) or where an **explicit brand-owner takedown request** requires metadata-only linking.
   - Commit `icons/color.jsonc` with verified `source`, `rightsUrl`, `redistribution: "linkOnly"`, `modification: "prohibited"`, and **ZERO `file` field and ZERO `.svg` on disk**.
   - **Never omit the icon** on a vendor `org` or `provider`, and **never commit an SVG "temporarily"** while rights are unverified (`redistribution: "pending"` also requires ZERO `file` and ZERO `.svg`).

### 3 Core Repository Variants (`color`, `mono`, `square-bg`)

Whenever an `org` or `provider` commits any icon with `redistribution: "allowed"` or `"attributed"`, CI enforces **`ICON_SVG_INCOMPLETE_VARIANTS`** for all required core variants:

| Variant | File | How to Provide | Purpose |
| --- | --- | --- | --- |
| **`color`** | `icons/color.jsonc` + `icons/color.svg` | Committed sanitized color SVG (full brand mark, explicit `viewBox`, WCAG `>= 3.0` on declared `themes`). | Default brand mark in catalogs, model pickers, and documentation. |
| **`mono`** | `icons/mono.jsonc` (+ `mono.svg` OR `origin: "derived"` + `recipe`) | Committed sanitized single-tone `currentColor` SVG, OR deterministic `mono` recipe (`monoColor: "currentColor"`) when `modification` permits recoloring (`allowed`/`colorOnly`). | Compact monochrome UI slots, dark/light adaptive sidebars, and inline badges. |
| **`square-bg`** | `icons/square-bg.jsonc` (+ `square-bg.svg` OR `origin: "derived"` + `recipe`) | Committed square badge SVG, OR deterministic `square-bg` recipe (`canvas: 64`, `background`, `scale`, `cornerRadius`, `paddingRatio`) when `modification` permits layout framing (`allowed`/`layoutOnly`). | Square avatars, app tiles, and consistent light/dark card framing. |

*(Single-axis and prohibited brand restrictions are respected: if `modification` is `"prohibited"` — as with `attributed` official brand marks — only `color` is required in the registry; if `"layoutOnly"`, `mono` is exempt; if `"colorOnly"`, `square-bg` is exempt; if verbatim-only redistribution with no modification is permitted, use `redistribution: "originalOnly"`.)*

---

## Step 2: Query Existing Registry & Decide ADD vs UPDATE vs DELETE (查询现有条目并决策增/改/删)

```bash
bun run registry find "<org-or-brand>"
bun run icons:check
```

| Action | When to Choose | Concrete Rule & WHY |
| --- | --- | --- |
| **ADD (新增)** | New brand/provider/model icon metadata (`color.jsonc`), newly authorized static `.svg`, or permitted derived recipe (`square-bg.jsonc`, `mono.jsonc`). | Always pair every `.svg` with a `<variant>.jsonc` manifest (`ORPHAN_SVG_WITHOUT_METADATA`); NEVER commit an SVG without its rights manifest. |
| **UPDATE (更新)** | Official brand kit publishes a rebrand or updated license terms (`rightsUrl`), or contrast/viewBox fixes are needed on an `allowed` SVG. | Re-run `scripts/check-icon.ts` and `bun run icons:build && bun run icons:check` after every change; manually committed `.svg` files are never overwritten by synthesis. |
| **MAY-DELETE (允许删除)** | **IMMEDIATELY DELETE** any unauthorized `.svg` committed under `linkOnly`/`pending`, any infringing third-party SVG, or orphan `.svg` files with no manifest. | Copyright/trademark takedown compliance is a hard requirement — delete the `.svg` immediately while keeping the `<variant>.jsonc` manifest updated to `redistribution: "linkOnly"` (and remove `file`). |
| **NEVER-DELETE (严禁删除)** | Valid `linkOnly` / `prohibited` metadata manifests documenting brand restrictions, `history/**`, or referenced `sources/**`. | Keeping `linkOnly` manifests prevents future contributors from mistakenly re-uploading restricted brand logos! |

---

## Step 3: Field-by-Field Matrix (`MUST` / `SHOULD & MAY` / `MUST NOT`)

| Category | Fields & Types | Example | WHY |
| --- | --- | --- | --- |
| **MUST** | `variant` (`color\|mono\|square-bg\|wordmark`), `source` (`https://`), `rightsUrl` (`https://`), `redistribution` (`allowed\|attributed\|originalOnly\|linkOnly\|pending`), `modification` (`allowed\|colorOnly\|layoutOnly\|prohibited\|pending`), `origin` (`official\|authorized_redrawn\|derived`), `themes` (min 1 of `light\|dark\|any`) | `"variant": "color", "redistribution": "attributed", "modification": "prohibited", "origin": "official", "file": "color.svg", "themes": ["light", "dark"]` | Enforces rights-first governance, attribution compliance, and theme contrast auditing for every icon slot. |
| **SHOULD & MAY** | `file` (relative SVG filename — ONLY when `redistribution` is `allowed`, `attributed`, or `originalOnly`), `digest` (`sha256:...`), `viewBox` (`"0 0 24 24"`), `fallback` (explicit authorized fallback ref), `recipe` (`{ sourceVariant, recipeVersion, canvas, scale, background?, offsetX?, offsetY?, cornerRadius?, monoColor?, paddingRatio? }` — REQUIRED when `origin: "derived"`), `license`, `evidence`, `notes` | `"recipe": { "sourceVariant": "color", "recipeVersion": "1.0.0", "canvas": 64, "background": "#0B0F17", "scale": 0.68, "cornerRadius": 12, "paddingRatio": 0.16 }` | Supports deterministic reproducible icon synthesis and verifiable integrity digests. |
| **MUST NOT** | Declare `file` or commit `.svg` when `redistribution` is `linkOnly` or `pending`; commit an `attributed` `.svg` without the canonical top-level XML attribution comment (`MISSING_ATTRIBUTION_COMMENT`); omit `recipe` when `origin === "derived"`; declare `recipe` when `modification` is `prohibited` / `pending` or `redistribution === "originalOnly"`; commit SVGs with `<script>`, `<foreignObject>`, `on*`, `javascript:`, external URLs, unprefixed colliding IDs, or `< 3.0` contrast | **BAD**: `redistribution: "linkOnly"` + `"file": "color.svg"`; `redistribution: "attributed"` without `<!-- Source: ... -->`; `modification: "prohibited"` + `"recipe": {...}`; `<script>` inside `.svg` | Blocks trademark violations, missing attributions, XSS injection vectors, and invisible icons in dark/light themes. |

---

## Step 4: Real-Repo Good vs Bad Examples (+ WHY)

| Example File | Scenario | Verdict & Real-Repo Lesson (WHY) |
| --- | --- | --- |
| [examples/good.jsonc](examples/good.jsonc) | Tier 3 `linkOnly` rights metadata | **PASS** — modeled on [org/openai/openai/icons/color.jsonc](../../../org/openai/openai/icons/color.jsonc): `redistribution: "linkOnly"`, `modification: "prohibited"`, ZERO `file` and ZERO `.svg`. |
| [examples/good-svg-color.jsonc](examples/good-svg-color.jsonc) + [examples/good-svg-color.svg](examples/good-svg-color.svg) | Tier 1/2 open-licensed `color` SVG | **PASS** — `redistribution: "allowed"`, `modification: "allowed"`, `license: "MIT"`, sanitized static SVG with explicit `viewBox` and WCAG `>= 3.0` contrast on both `#FFFFFF` and `#0B0F17`. |
| [examples/good-mono-recipe.jsonc](examples/good-mono-recipe.jsonc) | Permitted derived `mono` recipe | **PASS** — `variant: "mono"`, `origin: "derived"`, deterministic `monoColor: "currentColor"` recipe covering the monochrome core variant. |
| [examples/good-recipe.jsonc](examples/good-recipe.jsonc) | Permitted derived `square-bg` recipe | **PASS** — `redistribution: "allowed"`, `modification: "allowed"`, `origin: "derived"`, deterministic `recipe` with `canvas: 64`, `scale: 0.68`, `background: "#0B0F17"` covering the square badge core variant. |
| [examples/bad.jsonc](examples/bad.jsonc) | `linkOnly` + committed `file` | **FAIL** — violates `iconSchema` refinement & `RIGHTS_REDISTRIBUTION_FORBIDDEN_FILE_FIELD`. |
| [examples/bad-recipe-prohibited.jsonc](examples/bad-recipe-prohibited.jsonc) | `modification: "prohibited"` + `recipe` | **FAIL** — caught by `scripts/check-icon.ts` via `evaluateDeclaredVariantRights` (`RIGHTS_RECIPE_FORBIDDEN`). |
| [examples/bad-incomplete-variants.jsonc](examples/bad-incomplete-variants.jsonc) | `allowed` SVG missing `mono` & `square-bg` | **FAIL** — caught by `scripts/check-icon.ts --check-variants` and CI `registry lint` / `registry check` (`ICON_SVG_INCOMPLETE_VARIANTS`). |
| [examples/bad-unsafe.svg](examples/bad-unsafe.svg) | Malicious SVG (`<script>`, `<foreignObject>`, `javascript:`, `onclick`) | **FAIL** — caught in dry-run by `scripts/check-icon.ts --svg` via `tools/icons/sanitize.ts` (`FORBIDDEN_ELEMENT`, `FORBIDDEN_URI_SCHEME`, `FORBIDDEN_EVENT_HANDLER`). |

---

## Step 5: Runnable Icon Rights, Variant Completeness & SVG Dry-Run Script (`scripts/check-icon.ts`)

Validate any icon manifest, verify 3-variant completeness (`color`, `mono`, `square-bg`), AND dry-run SVG sanitization + WCAG contrast checks without writing files:

```bash
# Validate icon metadata, rights boundaries, sibling .svg, and (in canonical org/provider icons/) 3-variant completeness
bun run .agents/skills/manage-icons/scripts/check-icon.ts <entity/icons/variant.jsonc>

# Explicitly enforce 3-variant completeness on standalone or staging directories
bun run .agents/skills/manage-icons/scripts/check-icon.ts <icon.jsonc> --check-variants

# Dry-run SVG security & visibility sanitization against a candidate SVG file
bun run .agents/skills/manage-icons/scripts/check-icon.ts <icon.jsonc> --svg <candidate.svg>
```

What it verifies: strict JSONC (with recipe floats allowed) + `iconSchema`, `evaluateDeclaredVariantRights` + `evaluateSynthesisRights` (`RIGHTS_*`), 3-variant completeness for `redistribution: "allowed"` icons (`ICON_SVG_INCOMPLETE_VARIANTS`), dry-run `inspectAndSanitizeSvg` (XML allowlist, forbidden elements/handlers/URIs, viewBox, SHA-256 digest), and `evaluateVisibility` (`>= 3.0` graphical contrast on light `#FFFFFF` and dark `#0B0F17`).

---

## Step 6: Local Self-Check & Self-Audit Checklist

```bash
bun run .agents/skills/manage-icons/scripts/check-icon.ts <changed-icon.jsonc>
bun run icons:build
bun run icons:check
bun run registry check --changed
bun run registry lint
bun run registry stats
bun run check
bun run lint
```

Manual diff self-audit:
- [ ] Every new vendor `org` and API `provider` has an icon record (or valid fallback org with icon — `VENDOR_MISSING_ICON` passes).
- [ ] Every `redistribution: "allowed"` `org`/`provider` icon set covers all 3 core variants (`color`, `mono`, `square-bg` — `ICON_SVG_INCOMPLETE_VARIANTS` passes).
- [ ] `rightsUrl` points directly to the official brand guideline or open license page (not a generic homepage), and the SVG visually matches the exact brand.
- [ ] Every `redistribution: "attributed"` `.svg` begins with the canonical top-level XML attribution comment (`<!-- Source: <url> | Attribution: ... -->`) and passes `MISSING_ATTRIBUTION_COMMENT`.
- [ ] Zero `.svg` files exist for any `linkOnly` or `pending` manifest.
- [ ] `modification` mode (`layoutOnly` vs `colorOnly` vs `prohibited`) is strictly respected by any `recipe`.
- [ ] Every committed `.svg` passes `icons:check` with zero security or low-contrast violations.
- [ ] `generated/` artifacts (if regenerated) remain untracked or clean per repo rules.

---

## Step 7: Writing & Submitting the PR (提交 PR 规范)

1. **Title & commit convention**: `feat(icons): add <org> linkOnly brand metadata` or `fix(icons): remove unauthorized svg and switch <org> to linkOnly`.
2. **Fill [.github/PULL_REQUEST_TEMPLATE.md](../../../.github/PULL_REQUEST_TEMPLATE.md)**: cite official `rightsUrl` & `source`, state exact `redistribution` / `modification` classification, and paste `check-icon.ts` + `bun run icons:check` output.
3. **CI & Trusted-Agent Boundaries**: scope edits to `<entity>/icons/**` and `sources/**`; never weaken `tools/icons/sanitize.ts` or `tools/icons/rights.ts` to bypass a security or rights violation.

See [references/rules.md](references/rules.md) for the complete `RIGHTS_*` and SVG sanitizer error-code catalog.
