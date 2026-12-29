# Rules Reference: `record-model`

## 1. Public Model vs. Internal Snapshot vs. Derivative (Spec §3.1)

| Real-World Fact | Required Object | Boundary |
|---|---|---|
| Lab announces a new product with distinct name & positioning | `models/<ns>/<id>/model.jsonc` | Judge by version/name, positioning, and release notice — never by date suffix alone. |
| Same model receives updated weights or a dated revision | `models/<ns>/<id>/snapshots/<key>.jsonc` | Referenced as `model:<ns>/<id>#snapshots/<key>`. May have its own capability delta, release date, icon, or retirement event, but never inflates public model count. |
| Community quantization, fine-tune, merge, or distillation | Derivative `model.jsonc` with `derivedFrom[]` | Requires independent publisher, model card URL, weights link, license, and traceable base model/snapshot. Identical weight quant artifacts without independent identity are variants, not separate models. |

## 2. Release-Date 5-Level Evidence Hierarchy (Spec §4.1)

Select the highest-priority primary source announcing the specific model launch (exclude teasers, reposts, and generic page edit timestamps):
1. `press_release`
2. `official_blog`
3. `api_changelog`
4. `model_card` (including official weights or repository release)
5. `official_social` (verified institutional account, e.g., X)

Rules:
- `official_social` alone is sufficient to record an official release date and enter family ordering.
- When a higher-tier source appears later, preserve the earliest public clue alongside the new authoritative source, update the official date, and recompute family ordering (T07).
- Never splice a clock time from a social post onto a date-only press release unless both prove the exact same event timestamp.
- Never fabricate `T00:00:00Z` when only `YYYY-MM-DD` or `YYYY-MM` is published.

## 3. Default Capability Inheritance & Pinned Revisions (Spec §5.1)

| Feature | Predecessor | Child Record | Effective Result |
|---|---|---|---|
| `textOutput` | `true` | *(omitted)* | `true` (`provenance: "inherited"`, opens API-doc review task) |
| `toolCalls` | `true` | `false` | `false` (`provenance: "direct"`, requires explicit removal evidence) |
| `imageInput` | `false` | `true` | `true` (`provenance: "direct"`, requires launch/API evidence) |
| `videoInput` | `true` | `"unknown"` | `"unknown"` (pauses inheritance; records conflict/pending reason) |
| `thinkingLevels` | `["low", "high"]` | `{ "add": ["max"] }` | `["low", "high", "max"]` (set patch preserves per-item provenance) |

Rules:
- Always pin `inherits: { from: "model:<ns>/<id>", revision: "<rev>" }`. If the predecessor later changes in a newer revision, historical children stay frozen and `bun run registry impact` flags them for review (T09).
- Set-valued fields MUST use `{ add, remove, replace }` patches — never pass an empty array `[]` to imply removing all inherited values.
- Never inherit cross-platform prices, rate limits, model names, parameter counts, benchmark scores, release dates, lifecycle events, or licenses.
- Keep model-native capabilities separate from provider-level hiding or restrictions.

## 4. Specs, Parameter Behavior & Non-Text Models (Spec §5.2 & §8.3)

- **Capacities**: Record `contextWindow`, `maxInputTokens`, `maxOutputTokens`, and `thinkingBudget` separately. Keep raw notation (e.g., `"1M"`) and only add exact integers when the vendor defines the conversion factor (`1,000,000` vs `1,048,576`). Explicitly note whether thinking tokens count toward output limits.
- **Input/Output vs. Parsing Path**: Distinguish native vision from server-side OCR, file extraction, or client conversion. Accepting PNG uploads does not automatically prove native vision.
- **Parameter Behavior**: Classify each parameter as `effective`, `ignored`, `rejected`, `remapped`, or `unknown`.
  - Example: If `xhigh` is silently mapped to `high`, record `remapped` (do not add `xhigh` as an independent native thinking level).
  - Example: If `temperature` is accepted in thinking mode without affecting sampling, record `ignored` (never `rejected`).
- **Non-Text Models (T03)**: Embedding models record vector dimensions and truncation behavior; media models record resolution, duration, and frame rate. Never fabricate text token limits to satisfy unused fields.
