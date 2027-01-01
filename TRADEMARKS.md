# Trademarks & Third-Party Brand Assets

`CCH-HQ/model-registry` is an independent, community-maintained, open-source AI
model metadata registry. It is **not** affiliated with, endorsed by, or
sponsored by any AI research lab, cloud provider, or benchmark organization
referenced in this repository.

## Legal Separation

1. **Tooling & Code** (`schemas/`, `rules/`, `tools/`, `compat/`, `tests/`):
   Licensed under [MIT](LICENSE).
2. **Self-Authored Data & Original Descriptions**:
   Dedicated under [CC0 1.0 Universal](LICENSE-DATA).
3. **Third-Party Trademarks, Logos, Weights & Quoted Materials**:
   **Excluded** from both MIT and CC0. All company names, product names, model
   names, logos, and brand marks are the property of their respective owners.

## Rules for Icons & Brand Assets

- Every icon metadata file (`*/icons/<variant>.jsonc`) MUST explicitly record:
  - `source`: Official source URL or repository provenance
  - `rightsUrl`: Official brand guidelines or license URL
  - `redistribution`: `allowed` | `attributed` | `originalOnly` | `linkOnly` | `pending`
  - `modification`: `allowed` | `colorOnly` | `layoutOnly` | `prohibited` | `pending`
- Assets marked `attributed` represent official brand marks distributed in this
  open-source project strictly for nominative brand identification (identifying
  the corresponding AI lab, provider, or model family). Every committed and
  exported `attributed` SVG MUST include a top-level XML attribution comment
  recording the original source URL and explicitly declaring that all copyright
  and trademark rights belong to their respective owners.
- Assets whose redistribution is `linkOnly` or `pending` MUST NOT have raw SVG
  files committed into this public repository.
- Assets whose modification is `prohibited` or `pending` MUST NOT be recolored,
  redrawn, or auto-synthesized by `bun run icons:build`.

## Brand Owner Takedown / Update Requests

If you are a trademark or copyright owner and would like an icon, brand name,
attribution, or brand guideline entry updated or removed immediately, please
open an issue in `CCH-HQ/model-registry` with the label `trademark-request` or
contact the CCH-HQ maintainers directly. Valid requests are prioritized and
resolved promptly.
