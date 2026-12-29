# Rules Reference: `manage-entities`

## 1. Identity & Path Discovery

- File path defines canonical identity:
  - `org/<ns>/<id>/org.jsonc` -> `org:<ns>/<id>`
  - `providers/<ns>/<id>/provider.jsonc` -> `provider:<ns>/<id>`
  - `families/<ns>/<id>/family.jsonc` -> `family:<ns>/<id>`
  - `benchmarks/<ns>/<id>/benchmark.jsonc` -> `benchmark:<ns>/<id>`
  - `vocab/<domain>/<ns>/<key>.jsonc` -> `vocab:<domain>/<ns>/<key>`
- Sharding directories that do not alter identity are permitted only if they never map two files to the same typed reference.
- Never rename `<ns>/<id>` solely because an organization rebrands or transfers product ownership; update display names and historical metadata instead.

## 2. Developer vs. Provider vs. Operator

- **`org`**: A legal/research entity (AI lab, cloud vendor, university group, benchmark maintainer, or independent community author). Can play multiple roles (`lab`, `operator`, `benchmarkMaintainer`, `communityAuthor`).
- **`provider`**: An API product brand / storefront through which services are sold or accessed. References its operating organization (`operator: "org:<ns>/<id>"`).
- A single platform may sell direct first-party models, self-host open weights, and resell third-party APIs simultaneously. Never hardcode a company-wide channel label on `provider.jsonc`; classify the 5 channel axes per `service.jsonc`.

## 3. Arbitrary-Depth Family Trees (Spec §3.2)

- Every model belongs to **exactly one** primary family (`model.family`).
- Every family may specify an optional primary `parent: "family:<ns>/<id>"` with no business depth cap.
- Validation strictly rejects:
  - Self-references (`family:acme/a` -> `parent: "family:acme/a"`).
  - Indirect cycles (`A -> B -> C -> A`).
- Cross-cutting groupings (e.g., `"multimodal"`, `"open-weights"`, `"reasoning"`) MUST use tags or lateral relations, never multiple primary parents.
- Family pointers are computed by tooling, never hand-edited:
  - `latestAnnounced` (default): newest officially announced model (including public previews), ordered by initial release date.
  - `latestStable`: newest GA/stable model ordered by original release date.
  - `latestAvailable(scope)`: filtered by provider/market/service/account/operator with active evidence and non-elapsed retirement.

## 4. Open Vocabulary Contracts (Spec §8.3)

Locked schema for `vocab/<domain>/<ns>/<key>.jsonc`:
- `domain` (string): Must match `<domain>` directory (e.g., `price-units`, `tasks`, `modalities`, `formats`, `features`, `protocols`, `triggers`, `charge-keys`, `channels`, `positioning`, `derivation-methods`, `metrics`).
- `key` (string): Lowercase kebab-case filename stem (`[a-z0-9-]+`).
- `code` (string): Exact canonical literal used in records (e.g., `per_M_tokens`, `per_GB_day`, `function_calling`).
- `name`: Bilingual `{ "zh-CN": "...", "en": "..." }`.
- `definition`: Bilingual `{ "zh-CN": "...", "en": "..." }`.
- `examples`: Non-empty array of concrete usage examples.
- Optional: `parent` (`vocab:<domain>/<ns>/<key>`, acyclic), `applicableDomains`, `dimension` (e.g., `tokens`, `storage_time`, `calls`), `denominator` (decimal string, e.g., `"1000000"`), `deprecated` (boolean), `sources` (URLs or `source:` refs).
- **CCHP Compatibility Note (T24)**: Adding a valid new unit or charge key to `vocab/` is always allowed in the public registry even if CCHP CPT v1 does not map it yet. `bun run compat:cchp` reports unmapped terms as non-blocking deltas.

## 5. Benchmark Definition Contract (Spec §7.1)

Locked schema for `benchmarks/<ns>/<id>/benchmark.jsonc`:
- `id`: `"benchmark:<ns>/<id>"`
- `name`, `maintainer` (`org:<ns>/<id>`), `version`, `task`, optional `subsets[]` (`{ key, name, sampleCount }`), `metric`, `unit`, optional `range` (`{ min?, max? }` as decimal strings), `direction` (`"higher_is_better"` | `"lower_is_better"`), bilingual `description` (`zh-CN` + `en`), and `sources[]`.
- Keep benchmark definitions strictly separate from evaluation runs (`results/`). Never put scores, leaderboards, or model rankings inside `benchmark.jsonc`.
