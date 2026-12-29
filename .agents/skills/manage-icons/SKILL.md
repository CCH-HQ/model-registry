---
name: manage-icons
description: End-to-end maintainer playbook for rights-first brand icon metadata, safe static SVG sanitization, deterministic recipe derivation, explicit fallback declarations, and unauthorized-SVG cleanup.
---

# Manage Icons / 品牌图标版权、安全清洗与派生规范

Canonical maintainer playbook for `<entity>/icons/<variant>.jsonc` and `<entity>/icons/<variant>.svg` across `org`, `families`, `models`, `providers`, and `resources`.

## Scope — What We Include vs Exclude (收录范围与排除边界)

| Included (收录) | Excluded (不收录) | WHY (原因) |
| --- | --- | --- |
| Rights-first metadata manifests (`icons/<variant>.jsonc`) for **every** brand, including `linkOnly` / `pending` records with ZERO `.svg` committed (e.g., `org/openai/openai/icons/color.jsonc`) | Committing any `.svg` file (or declaring `file`) when `redistribution` is `"linkOnly"` or `"pending"` (`RIGHTS_REDISTRIBUTION_FORBIDDEN_FILE`) | Trademark and brand license compliance comes first; metadata records the official rights page without infringing redistribution limits. |
| Official sanitized static SVGs when `redistribution` is `"allowed"` or `"originalOnly"` | Unsafe SVG constructs (`<script>`, `<foreignObject>`, `<iframe>`, `on*` handlers, `javascript:` URIs, external `http(s)://` refs, `<feImage>`, `<!DOCTYPE>`/`<!ENTITY>`) | Prevents XSS, SSRF, and external tracking leaks when downstream apps inline SVGs. |
| Deterministic derived variants (`origin: "derived"` + `recipe`) ONLY when `redistribution === "allowed"` AND `modification` permits the transformation (`allowed`, `layoutOnly`, or `colorOnly`) | Declaring `recipe` or synthesizing derivatives when `modification` is `"prohibited"` / `"pending"`, or `redistribution === "originalOnly"` (`RIGHTS_RECIPE_FORBIDDEN`) | Respects brand guidelines that permit verbatim redistribution but forbid recoloring or badge framing. |
| Explicit brand-authorized `fallback` / `provider.iconFallbackOrg` references | Unverified fan-redrawn SVGs, orphan `.svg` files without `<variant>.jsonc`, or invisible low-contrast marks (`LOW_CONTRAST_*`) | Guarantees every shipped icon is legally traceable and visually legible on light and dark themes. |

---

## Step 1: Primary Source Web Verification (从来源网页核实开始)

1. **Verify official brand guidelines BEFORE downloading any `.svg`**:
   - Find the official press kit, brand guidelines, or legal trademark terms page (`rightsUrl`) and the exact official asset page/URL (`source`).
   - Classify **`redistribution`** conservatively:
     - `allowed`: explicit open license (MIT / Apache-2.0 / CC0 / permissive press-kit redistribution + derivation).
     - `originalOnly`: permits redistributing the official file verbatim, **forbids** derived variants (`mono` / `square-bg` synthesis).
     - `linkOnly`: brand terms restrict third-party redistribution (e.g., OpenAI, ByteDance/Volcengine) — commit **ONLY** `<variant>.jsonc` with **NO `file` field and NO `.svg`**!
     - `pending`: rights terms have not yet been verified — commit **ONLY** `<variant>.jsonc` with **NO `file` and NO `.svg`** until reviewed.
   - Classify **`modification`**: `allowed` | `colorOnly` | `layoutOnly` | `prohibited` | `pending`.
2. **Never commit an SVG "temporarily" while checking rights**:
   - Default to `redistribution: "linkOnly"` (or `"pending"`) with zero SVG on disk. You can upgrade to `allowed` and add the sanitized `.svg` in a later PR once written/published permission is verified.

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
| **MUST** | `variant` (`color\|mono\|square-bg\|wordmark`), `source` (`https://`), `rightsUrl` (`https://`), `redistribution` (`allowed\|originalOnly\|linkOnly\|pending`), `modification` (`allowed\|colorOnly\|layoutOnly\|prohibited\|pending`), `origin` (`official\|authorized_redrawn\|derived`), `themes` (min 1 of `light\|dark\|any`) | `"variant": "color", "redistribution": "linkOnly", "modification": "prohibited", "origin": "official", "themes": ["light", "dark"]` | Enforces rights-first governance and theme contrast auditing for every icon slot. |
| **SHOULD & MAY** | `file` (relative SVG filename — ONLY when `redistribution` is `allowed` or `originalOnly`), `digest` (`sha256:...`), `viewBox` (`"0 0 24 24"`), `fallback` (explicit authorized fallback ref), `recipe` (`{ sourceVariant, recipeVersion, canvas, scale, background?, offsetX?, offsetY?, cornerRadius?, monoColor?, paddingRatio? }` — REQUIRED when `origin: "derived"`), `license`, `evidence`, `notes` | `"recipe": { "sourceVariant": "color", "recipeVersion": "1.0.0", "canvas": 64, "background": "#0B0F17", "scale": 0.68, "cornerRadius": 12, "paddingRatio": 0.16 }` | Supports deterministic reproducible icon synthesis and verifiable integrity digests. |
| **MUST NOT** | Declare `file` or commit `.svg` when `redistribution` is `linkOnly` or `pending`; omit `recipe` when `origin === "derived"`; declare `recipe` when `modification` is `prohibited` / `pending` or `redistribution === "originalOnly"`; commit SVGs with `<script>`, `<foreignObject>`, `on*`, `javascript:`, external URLs, unprefixed colliding IDs, or `< 3.0` contrast | **BAD**: `redistribution: "linkOnly"` + `"file": "color.svg"`; `modification: "prohibited"` + `"recipe": {...}`; `<script>` inside `.svg` | Blocks trademark violations, XSS injection vectors, and invisible icons in dark/light themes. |

---

## Step 4: Real-Repo Good vs Bad Examples (+ WHY)

| Example File | Scenario | Verdict & Real-Repo Lesson (WHY) |
| --- | --- | --- |
| [examples/good.jsonc](examples/good.jsonc) | `linkOnly` rights metadata | **PASS** — modeled on [org/openai/openai/icons/color.jsonc](../../../org/openai/openai/icons/color.jsonc): `redistribution: "linkOnly"`, `modification: "prohibited"`, ZERO `file` and ZERO `.svg`. |
| [examples/good-recipe.jsonc](examples/good-recipe.jsonc) | Permitted derived recipe | **PASS** — `redistribution: "allowed"`, `modification: "allowed"`, `origin: "derived"`, deterministic `recipe` with `canvas: 64`, `scale: 0.68`, `background: "#0B0F17"`. |
| [examples/bad.jsonc](examples/bad.jsonc) | `linkOnly` + committed `file` | **FAIL** — violates `iconSchema` refinement & `RIGHTS_REDISTRIBUTION_FORBIDDEN_FILE_FIELD`. |
| [examples/bad-recipe-prohibited.jsonc](examples/bad-recipe-prohibited.jsonc) | `modification: "prohibited"` + `recipe` | **FAIL** — caught by `scripts/check-icon.ts` via `evaluateDeclaredVariantRights` (`RIGHTS_RECIPE_FORBIDDEN`). |
| [examples/bad-unsafe.svg](examples/bad-unsafe.svg) | Malicious SVG (`<script>`, `<foreignObject>`, `javascript:`, `onclick`) | **FAIL** — caught in dry-run by `scripts/check-icon.ts --svg` via `tools/icons/sanitize.ts` (`FORBIDDEN_ELEMENT`, `FORBIDDEN_URI_SCHEME`, `FORBIDDEN_EVENT_HANDLER`). |

---

## Step 5: Runnable Icon Rights & SVG Dry-Run Script (`scripts/check-icon.ts`)

Validate any icon manifest AND dry-run SVG sanitization + WCAG contrast checks without writing files:

```bash
# Validate icon metadata and rights boundaries (and sibling .svg if present)
bun run .agents/skills/manage-icons/scripts/check-icon.ts <entity/icons/variant.jsonc>

# Dry-run SVG security & visibility sanitization against a candidate SVG file
bun run .agents/skills/manage-icons/scripts/check-icon.ts <icon.jsonc> --svg <candidate.svg>
```

What it verifies: strict JSONC (with recipe floats allowed) + `iconSchema`, `evaluateDeclaredVariantRights` + `evaluateSynthesisRights` (`RIGHTS_*`), dry-run `inspectAndSanitizeSvg` (XML allowlist, forbidden elements/handlers/URIs, viewBox, SHA-256 digest), and `evaluateVisibility` (`>= 3.0` graphical contrast on light `#FFFFFF` and dark `#0B0F17`).

---

## Step 6: Local Self-Check & Self-Audit Checklist

```bash
bun run .agents/skills/manage-icons/scripts/check-icon.ts <changed-icon.jsonc>
bun run icons:build
bun run icons:check
bun run registry check --changed
bun run check
bun run lint
```

Manual diff self-audit:
- [ ] `rightsUrl` points directly to the official brand guideline or license page (not a generic homepage).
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
