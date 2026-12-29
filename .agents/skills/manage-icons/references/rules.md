# Rules Reference: `manage-icons`

## 1. Standard & Custom Variants (Spec §8.1)

Any `<entity>/icons/<variant>.jsonc` under `org/`, `families/`, `models/`, `providers/`, `benchmarks/`, or `resources/` is discovered automatically with zero code edits:

| Variant | Visual Target | Allowed Sources & Rules |
|---|---|---|
| `color.svg` | Transparent background; official palette, gradients, proportions | Official color SVG preferred. Never arbitrarily colorize a monochrome mark. |
| `mono.svg` | Transparent background; monochrome `currentColor`; derived canvas `24 x 24` | Official monochrome SVG preferred. Refuse unconditionally flattening multi-color gradients; skip if modification is not permitted. |
| `square-bg.svg` | Square background with brand clear space; derived canvas `64 x 64` | Official square mark preferred. Synthesize via `recipe` (`background`, `scale`, `offsetX`, `offsetY`, `cornerRadius`, `paddingRatio`) only when modification permits (`allowed` or `layoutOnly`). |
| Custom (e.g., `dark`, `wordmark`, `high-contrast`) | Brand-specific | Auto-discovered by `<variant>.jsonc` filename without touching `tools/icons/`. |

## 2. Rights Enforcement Matrix (`redistribution` × `modification`)

| `redistribution` | `.svg` Allowed in Repo? | Pipeline Behavior |
|---|---|---|
| `allowed` | Yes | Normal processing & permitted derivations. |
| `originalOnly` | Yes (untouched official original only) | Preserves original; refuses derived variants if `modification` is `prohibited`/`pending`. |
| `linkOnly` | **NO — HARD FAIL if `.svg` exists** | Metadata link only; skips derivation and records `link_only`. |
| `pending` | **NO — HARD FAIL if `.svg` exists** | Blocks `.svg` commit until rights verified; records `pending`. |

| `modification` | `mono` Derivation | `square-bg` Framing Recipe | Structural Redraw |
|---|---|---|---|
| `allowed` | Allowed (if single-tone / safe) | Allowed | Allowed (if authorized) |
| `layoutOnly` | **FORBIDDEN** | Allowed (wraps untouched original with clear space) | **FORBIDDEN** |
| `colorOnly` | Allowed (safe single-tone `currentColor` only) | **FORBIDDEN** | **FORBIDDEN** |
| `prohibited` | **FORBIDDEN** (`restricted_modification`) | **FORBIDDEN** (`restricted_modification`) | **FORBIDDEN** |
| `pending` | **FORBIDDEN** (`restricted_modification`) | **FORBIDDEN** (`restricted_modification`) | **FORBIDDEN** |

Manual committed `.svg` files ALWAYS override recipes and MUST NEVER be overwritten by `bun run icons:build`.

## 3. Security Sanitization, ID Prefixing & Determinism (Spec §8.2)

- **Strict XML AST allowlist (`fast-xml-parser`)**: Rejects `<script>`, `<foreignObject>`, `<iframe>`, `<object>`, `<embed>`, `<audio>`, `<video>`, any `on*` attribute, `javascript:` / `data:text/html`, external `href`/`xlink:href`/`src` (`http:`, `https:`, `//`), and CSS `@import` / `url(http...)`.
- **ViewBox**: Must be finite and positive (`minX minY width height` with `width > 0`, `height > 0`).
- **Asset-Scoped ID Prefixing**: Every `id="..."` and internal reference (`url(#id)`, `href="#id"`, `xlink:href="#id"`, `aria-labelledby`, `clip-path`, `mask`, `filter`) is rewritten with deterministic prefix `mr-<8hex>-` derived from `(entity, variant)` so inlining multiple SVGs never collides (`T22`).
- **Visibility & Clipping**: Checks contrast/visibility against light (`#FFFFFF`) and dark (`#0B0F17`) backgrounds and verifies `scale`/`offsetX`/`offsetY` stay within canvas bounds without clipping.
- **Byte-for-Byte Determinism**: `bun run icons:check` executes two fresh builds into isolated temp directories and asserts identical SHA-256 outputs.

## 4. Per-Variant Fallback Resolution

- **Model**: `model -> family -> org` (per variant).
- **Provider**: Explicitly authorized brand `org` ONLY — **REJECT** borrowing a hosted model lab's icon!
- **Benchmark**: No automatic fallback unless explicitly declared.
- **Cycle Protection**: Circular fallback references MUST fail validation.
- **Honest Provenance**: Output manifest always records `{ sourceEntity, sourceVariant, resolution: "direct" | "derived" | "fallback" | "restricted" | "missing" }`.
