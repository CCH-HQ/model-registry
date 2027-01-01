[English](CONTRIBUTING.md) | [简体中文](CONTRIBUTING.zh-CN.md)

# Contributing to CCH-HQ Model Registry

Welcome! `CCH-HQ/model-registry` is an open-source, community-maintained, source-backed registry of AI model metadata, capabilities, native-currency pricing, benchmarks, lifecycle events, and brand-compliant SVG icons. Both human contributors and authorized AI Agents follow the **exact same** evidence standards and automated quality gates.

For the concise RFC 2119 normative specification for Agents and maintainers, also read [AGENTS.md](AGENTS.md). For a project overview, see [README.md](README.md).

---

## 1. Licensing & Legal Separation

This repository strictly separates tooling code, self-authored factual metadata/prose, and third-party brand assets:

| Asset Category | License | Applies To |
|---|---|---|
| **Tooling, schemas, rules, tests & CI** | [MIT License](LICENSE) | `schemas/`, `rules/`, `tools/`, `compat/`, `tests/`, `.github/` |
| **Self-authored structured facts & original descriptions** | [CC0 1.0 Universal](LICENSE-DATA) | Original JSONC metadata and original `zh-CN` / `en` prose written by contributors |
| **Third-party logos, trademarks, weights, external cards & quotes** | **Excluded from MIT & CC0** | See [TRADEMARKS.md](TRADEMARKS.md) and per-asset rights metadata (`*/icons/*.jsonc`) |

**Contributor Declaration:**
- Only submit descriptions you wrote originally from verified public facts — never copy-paste vendor marketing blurbs or copyrighted model cards verbatim as your description.
- Clearly separate primary-source URLs and brief factual citations (`rawStatusText`, `locator`) from self-authored CC0 prose.
- Never commit third-party `.svg` files unless `redistribution` is `allowed`, `attributed` (official nominative brand mark with canonical top-level XML source + copyright/trademark attribution comment), or `originalOnly`. When `redistribution` is `linkOnly` or `pending`, commit `<variant>.jsonc` metadata only — **never** the `.svg` file.

---

## 2. What We Include vs. Do NOT Include

| Category | What We Include | What We Do NOT Include | Why |
|---|---|---|---|
| **AI Models** | All AI model types and modalities (LLM, multimodal, reasoning, image, video, audio, realtime, ASR, TTS, embedding, rerank, OCR, world models, 3D, etc.); commercial GA models, open-weights models, verified community derivatives (independent author, model card URL, license, traceable base model), and **publicly announced / invite-only / research preview models without public pricing yet** (e.g., `GPT-Ada`, `SeedWorld 1.0 Preview`). | NDA or private custom enterprise contracts; unverified leaks, rumors, or anonymous screenshots; community re-uploads lacking a model card or traceable base model. | Recording announced preview models early preserves verified technical, release, and safety facts without waiting for billing GA, while excluding leaks and NDA terms keeps every record publicly auditable. |
| **API Platforms, Orgs & Watch Directory** | All public API platforms — first-party labs, managed clouds, open-weights hosts, resellers, relays, and aggregators — classified independently per service across 5 channel axes (`origin`, `sale`, `operation`, `routing`, `authorization`), plus structured `watchSources[]` update-monitoring URLs on every model vendor org and API provider. | Third-party reseller or aggregator pages cited as official lab release dates, native specs, or retirement proof; blanket company-wide "official/reseller" labels; crawler or polling execution code inside this repo. | One platform often operates direct, self-hosted, and resold offerings simultaneously; per-service authority isolation prevents contamination, and a pure declarative `watchSources` directory keeps external watchers decoupled from the registry. |
| **Pricing & Resources** | Independent native-currency tariffs (`CNY`, `USD`, `EUR`, etc.), standalone billable resources (web search, containers, file/vector storage, fine-tuning), `whole_request` vs. `graduated` volume bands, holiday-aware peak/off-peak schedules, and explicit combination rules. | FX-converted prices; fabricated `"0"` / `$0` dummy prices for unpriced, waitlist, or inquiry-only models; copied competitor or reseller pricing. | Silent FX conversions and fake `"0"` tariffs break downstream cost calculators and misrepresent commercial terms. |
| **Descriptions** | Original, fact-backed bilingual descriptions in both `zh-CN` and `en` tracked by `descriptionBasis` value fingerprints. | Verbatim copied marketing prose; current prices, discounts, benchmark scores/rankings, live availability/rollout claims, or time-decaying superlatives (`最新`, `最先进`, `最强`, `SOTA`, `latest`, `state-of-the-art`). | Keeps descriptions CC0-clean, evergreen, and strictly consistent with structured specs. |
| **Benchmarks & Lifecycle** | 3-tier separated evaluations (`self_reported`, `third_party_independent`, `benchmark_maintainer`), dated leaderboard snapshots, and explicit scoped lifecycle events. | Blended averages across disparate thinking budgets or scaffolds; arena ratings mislabeled as static dataset scores; inferred retirements from successor releases, `"legacy"` labels, HTTP 404s, or aggregator flags. | Protects benchmark comparability and prevents false outage or shutdown records. |
| **Icons, Vocab & Build Outputs** | Mandatory brand icon records for every vendor `org` and API `provider` (`VENDOR_MISSING_ICON`), preferring clean sanitized **SVG** assets (`allowed` covering all 3 core variants `color`, `mono`, `square-bg`, or `attributed` official brand SVGs with canonical top-level XML attribution comments), plus open vocabularies (`vocab/`) and permanent bitemporal `history/`. | Vendor orgs or providers missing an icon; incomplete variant sets on `allowed`/`attributed` SVGs (`ICON_SVG_INCOMPLETE_VARIANTS`); `attributed` SVGs missing canonical XML attribution comments (`MISSING_ATTRIBUTION_COMMENT`); `.svg` files committed under `linkOnly`/`pending`; downstream CPT exporters, frontend UI apps, web crawlers, or committed `dist/` / `generated/` bundles. | Ensures complete visual brand coverage across vendors while strictly enforcing trademark/copyright attribution boundaries and keeping git diffs clean. |

---

## 3. What CAN Be Updated vs. What CAN / CANNOT Be Deleted

| Operation | Allowed / Forbidden Scope | Why |
|---|---|---|
| **CAN Update** | Adding native-currency tariffs when an unpriced preview model publishes public rates; updating tariffs, volume tiers, and schedules while preserving prior terms via tariff `term.effectiveFrom`/`term.effectiveUntil` (and binding `effective.from`/`effective.until`) and `history/`; upgrading a release date to a higher-tier official source (preserving `earlierSignals`); filling verified API-doc specs to replace `inherited`/`unknown` and refreshing `descriptionBasis` + both `zh-CN` and `en` descriptions; retargeting rolling `callId` bindings; appending lifecycle events (deprecation, postponement, withdrawal, restoration); adding new benchmark runs or dated leaderboard snapshots; adding verified icon variants; updating `coverage/` statuses. | Additive and time-scoped updates keep current facts accurate without losing historical provenance. |
| **NEVER Delete** | Published or retired models, snapshots, families, organizations, providers, services, benchmarks, historical tariffs, permanent `history/**` logs, or referenced `sources/**` records. Never rename or delete stable `<ns>/<id>` identifiers when a lab rebrands or transfers ownership. | Bitemporal `(asOf, knownAt)` replay, historical billing verification, and downstream stable references depend on historical records remaining intact. Retired entities receive a verified `retired` event, tariff `term.effectiveUntil`, or binding `effective.until` — never `git rm`. |
| **MAY Delete** *(with explicit PR justification)* | Accidental duplicate entries (only after merging verified facts into the canonical record); demonstrably fabricated, rumor-based, or erroneously merged records; unauthorized `.svg` files committed in violation of brand rights (keep the `.jsonc` metadata with `linkOnly` or `pending`); resolved `pendingItems` entries in `coverage/`; unreferenced temporary scratch fixtures. | Removes genuine mistakes or legal violations while preserving transparent review justification in git and PR history. |

---

## 4. Dual Write Paths, One Quality Standard

Write authorization is governed exclusively by [governance/trust-policy.jsonc](governance/trust-policy.jsonc) and mirrored by [.github/CODEOWNERS](.github/CODEOWNERS):

1. **Community Pull Requests (`role: "community"`)**
   - Fork or create a branch, make focused JSONC edits, pass all local checks, and open a Pull Request using [.github/PULL_REQUEST_TEMPLATE.md](.github/PULL_REQUEST_TEMPLATE.md).
   - CI enforces trust-policy diff scope, runs `bun run check`, `bun run lint`, `actionlint` (on workflow edits), and posts an automated PR Impact summary (`bun run registry impact --base origin/main` + `bun run registry check --changed --base origin/main`).
   - Maintainers verify primary sources and merge.
2. **Maintainers & Scoped Trusted Agents (`role: "maintainer"` / `role: "trusted_agent"`)**
   - Trusted Agents explicitly listed in [governance/trust-policy.jsonc](governance/trust-policy.jsonc) may write directly **only** within data paths (`org/**`, `families/**`, `models/**`, `providers/**`, `resources/**`, `calendars/**`, `benchmarks/**`, `results/**`, `sources/**`, `vocab/**`, `history/**`, `coverage/**`).
   - Trusted Agents are strictly blocked from modifying protected paths (`schemas/**`, `rules/**`, `tools/**`, `compat/**`, `governance/**`, `.github/**`, `package.json`, `bun.lock`, `tsconfig.json`, `LICENSE`, `LICENSE-DATA`, `TRADEMARKS.md`).
   - Direct writes must pass the **exact same** `impact`, `check`, and `lint` gates against the current `main` head; if `main` advances before landing, recompute impact and re-verify before pushing.

---

## 5. End-to-End Contributor & Maintainer Workflow

Every change follows the same 6-stage workflow:

1. **Verify Primary Web Sources**: Read official primary documentation directly (lab press release, official blog, API changelog, model card, verified official social post, official pricing page, or official brand guidelines). Never rely on model memory or reseller pages for lab facts.
2. **Query the Registry**: Run `bun run registry find "<name-or-call-id>"` to check for existing entities, aliases, snapshots, or bindings before creating anything new.
3. **Decide `ADD` vs. `UPDATE` vs. `DELETE`**: Apply Sections 2 and 3. When filing a request or discussing uncertain evidence first, open a structured GitHub Issue using one of the bilingual forms under `.github/ISSUE_TEMPLATE/`:
   - [New Model or Lab (Priced or Unpriced Preview)](.github/ISSUE_TEMPLATE/new-model-or-lab.yml)
   - [Price, Spec, or Description Update](.github/ISSUE_TEMPLATE/price-or-spec-update.yml)
   - [Deprecation or Retirement Notice](.github/ISSUE_TEMPLATE/deprecation-or-retirement.yml)
   - [Brand Icon or Rights Request](.github/ISSUE_TEMPLATE/icon-or-rights.yml)
   - [Data Error or Duplicate Cleanup](.github/ISSUE_TEMPLATE/data-error-or-duplicate.yml)
   - [Issue Template Config](.github/ISSUE_TEMPLATE/config.yml)
4. **Edit Under MUST / MAY / MUST NOT Rules**:
   - UTF-8, 2-space indent, trailing newline, **no trailing commas**, **no duplicate keys**, **decimal strings** for prices/multipliers (`"0.3"`, `"1.25"`, never floats or `1e-3`).
   - Make minimal, comment-preserving edits: updating a `CNY` rate must leave `USD` quotes, neighboring comments, and unrelated timestamps untouched.
   - Never hand-edit generated files (`editor/*.schema.json`, `docs/fields/*.md`, `generated/icons/**`, `dist/**`).
5. **Run Local Self-Checks**: Run `impact`, `icons:check` (if icons changed), `registry check --changed --base origin/main`, `check`, `lint`, `build:json`, and `actionlint` (if workflows changed).
6. **Open Pull Request**: Complete [.github/PULL_REQUEST_TEMPLATE.md](.github/PULL_REQUEST_TEMPLATE.md) with your operation decision (`ADD`/`UPDATE`/`DELETE`), affected typed references, primary-source evidence table, and `bun run registry impact` output.

---

## 6. Prerequisites, Setup & Verification Commands

- **Prerequisites**: [Bun](https://bun.sh/) `1.5+` (CI pins `1.5.0`), Git, and optional [`actionlint`](https://github.com/rhysd/actionlint) when editing `.github/workflows/*.yml`.

```sh
# Install locked dependencies without running untrusted postinstall scripts
bun install --frozen-lockfile --ignore-scripts

# Full verification suite (must pass before PR or direct write)
bun run check

# Biome formatting & lint check (required when touching TypeScript files)
bun run lint

# Verify deterministic compiled JSON distribution output (local dist/, never commit dist/)
bun run build:json
```

| Command | What It Checks / Generates |
|---|---|
| `bun run check` | Complete gate: `typecheck` + `schema:check` + `fields:check` + `icons:check` + `registry check` + `compat:cchp` + `bun test` (incl. T01–T28 acceptance suite). |
| `bun run lint` | Biome lint & formatting check across `schemas/`, `rules/`, `tools/`, `compat/`, and `tests/`. |
| `bun run build:json` | Builds deterministic compiled JSON artifacts into ignored `dist/` (matches automated `main` release bundle). |
| `bun run typecheck` | Strict TypeScript type checking (`tsc --noEmit`). |
| `bun run schema` / `bun run schema:check` | Regenerates or verifies `editor/*.schema.json` (JSON Schema Draft 2020-12, `io: "input"`). |
| `bun run fields:gen` / `bun run fields:check` | Regenerates or verifies `docs/fields/*.md` from Zod 4 field metadata. |
| `bun run icons:build` / `bun run icons:check` | Builds derived SVGs into `generated/icons/` or verifies determinism, XML allowlist safety, asset-prefixed IDs, brand rights, and light/dark contrast. |
| `bun run registry find <query>` | Searches entities, aliases, verbatim `callId`s, providers, and families to prevent duplicates. |
| `bun run registry new <kind> <path-or-id>` | Scaffolds a minimal valid JSONC template with field hints. |
| `bun run registry impact --base origin/main` | Reports transitive dependents, inheritance drift, `descriptionBasis` drift, affected offers/bindings, family pointer shifts, and retirement impacts. |
| `bun run registry check --changed --base origin/main` | Runs incremental L1/L2/L3 validation across changed files and their reverse dependents (supports `--as-of` and `--known-at`). |
| `bun run registry history replay <entityRef>` | Reconstructs bitemporal state at `(--as-of, --known-at)` from `history/`. |
| `bun run registry coverage` | Prints per-lab model, pricing (`covered`/`unpriced`/`inquiry_only`/`pending`), release precision, binding, and icon coverage reports. |
| `bun run registry stats` | Prints concise catalog totals, `watchSources` coverage, and **Icon Coverage** counts (vendor orgs with icon / redistributable SVG / full 3-variant SVG, plus providers with icon or fallback / own redistributable SVG). |
| `bun run compat:cchp` | Runs the independent CCHP CPT compatibility audit (logs downstream gaps without blocking valid new public vocab terms). |
| `bun test` | Runs unit tests (`schemas`, `rules`, `icons`, `compat-cchp`) and the T01–T28 acceptance test suite. |
| `actionlint` *(optional)* | Static linter for GitHub Actions workflows — run whenever modifying `.github/workflows/*.yml`. |

---

## 7. Zero-Enum-Edit Extensions & 6 Contribution Scenarios

You **do not** need to modify TypeScript schemas, rules, or central enums to add new labs, providers, families, models, benchmarks, open vocabulary terms, or icon variants — tooling discovers them automatically by directory path and typed reference.

> Only open a code PR modifying `schemas/` or `rules/` when introducing a **brand-new schema field** or **new calculation/rule operator**. In that case, run `bun run schema && bun run fields:gen`, add unit/regression tests, run `bun run check && bun run lint`, and request maintainer review.

### Scenario 1: New Organization, Provider, Family, Open Vocab, or Benchmark

Follow [`.agents/skills/manage-entities/SKILL.md`](.agents/skills/manage-entities/SKILL.md):

1. Deduplicate first: `bun run registry find "<name-or-code>"`.
2. Scaffold the target file:
   ```sh
   bun run registry new org org:<ns>/<id>
   bun run registry new provider provider:<ns>/<id>
   bun run registry new family family:<ns>/<id>
   bun run registry new benchmark benchmark:<ns>/<id>
   bun run registry new vocab vocab:<domain>/<ns>/<key>
   ```
3. Fill verified primary sources (`sources/<ns>/<key>.jsonc`) and bilingual `zh-CN` + `en` fields:
   - Keep `org` (lab/company/maintainer/community author) distinct from `provider` (API storefront) and `operator`.
   - **Provide an icon for every new vendor `org` and every new API `provider` (CI-enforced `VENDOR_MISSING_ICON`)**:
     - Every vendor `org` (`roles` including `lab`, `provider`, `cloud`, `reseller`, `aggregator`, or `community_author`, or owning any `model`/`family`) **MUST** include `org/<ns>/<id>/icons/<variant>.jsonc`. Every `provider` **MUST** include its own `providers/<ns>/<id>/icons/<variant>.jsonc` OR reference a valid `iconFallbackOrg` / `brandOwner` / `operator` org with an icon record.
     - **Strongly recommended**: provide clean sanitized **SVG** assets: either `redistribution: "allowed"` (official open press-kit/brand-kit SVG, MIT `@lobehub/icons-static-svg`, or CC0 `simple-icons`) covering all **3 core repository variants** (`color.svg`, `mono.svg`, `square-bg.svg`), OR `redistribution: "attributed"` (`modification: "prohibited"`, `origin: "official"`) for official proprietary/trademarked brand SVGs with a canonical top-level XML source + copyright/trademark attribution comment (`MISSING_ATTRIBUTION_COMMENT`).
     - Reserve `redistribution: "linkOnly"` (metadata-only with `rightsUrl`, ZERO `.svg` file) strictly for entities where no official SVG exists yet or where an explicit brand-owner takedown requires it — never omit the icon.
   - **Populate `watchSources[]` on every model vendor `org` and every API `provider`**: include at least 1 reachable `https://` URL that changes on model launches, spec updates, repricings, or deprecations (directory metadata only — no crawler logic in this repo).
     - `kind`: `models_api` | `pricing_page` | `models_docs` | `changelog` | `news_blog` | `rss_atom` | `llms_txt` | `sdk_config` | `model_hub` | `cloud_catalog` | `deprecations` | `other`
     - `format`: `json` | `markdown` | `html` | `rss` | `atom` | `xml` | `yaml` | `text` | `unknown`
     - `scope`: `new_models` | `model_specs` | `pricing` | `deprecations` | `benchmarks` | `changelog` | `weights`
     - Optional qualifiers: `authRequired` (`false` for public zero-auth endpoints, `true` when API key/login is required), `official` (`true` for 1P lab/SDK/docs, `false` for 3P cloud/router/reseller catalogs), `provider` (`provider:<ns>/<id>`), `label`, `notes`.
     - Concrete real examples: OpenAI Codex `models.json` (`https://github.com/openai/codex/blob/main/codex-rs/models-manager/models.json`, `sdk_config`), `https://openai.com/news/` (`news_blog`), DeepSeek updates/news (`https://api-docs.deepseek.com/updates`, `https://api-docs.deepseek.com/news`), Z.AI release notes (`https://docs.z.ai/release-notes/new-released`, `changelog`), Kimi/MiniMax pricing pages (`https://platform.kimi.com/docs/pricing/chat`, `https://platform.minimax.io/docs/pricing/overview`, `pricing_page`), OpenRouter public models API (`https://openrouter.ai/api/v1/models`, `models_api`, `json`, `authRequired: false`).
   - Keep `family.parent` strictly single-parent and acyclic (arbitrary depth allowed; use `tags` for cross-cutting themes).
   - For open `vocab/<domain>/<ns>/<key>.jsonc`, use lowercase kebab-case filename `key` while preserving the exact canonical `code` literal (e.g., `key: "per-m-tokens"`, `code: "per_M_tokens"`, `denominator: "1000000"`).
4. Validate: `bun run registry impact --base origin/main && bun run registry check --changed --base origin/main`.

### Scenario 2: New Model — Priced Commercial Models & Unpriced / Announced Preview Models

Follow [`.agents/skills/record-model/SKILL.md`](.agents/skills/record-model/SKILL.md):

#### A. Standard Priced / GA, Open-Weights, and Community Derivative Models
1. Deduplicate via `bun run registry find "<model-name>"`. If the vendor only shipped updated weights or a dated revision of an existing product (e.g., `1214` succeeding `1017`), create a **snapshot** (`models/<ns>/<id>/snapshots/<key>.jsonc`), never a duplicate public model.
2. Scaffold: `bun run registry new model model:<ns>/<id>` (or `snapshot`).
3. Record release evidence using the 5-level hierarchy (`press_release > official_blog > api_changelog > model_card > official_social`), preserving original date precision (never fabricate `T00:00:00Z`).
4. Pin predecessor capability inheritance (`inherits: { from: "model:<ns>/<id>", revision: "<rev>" }`): omit unmentioned inherited features, use `false` **only** with explicit removal proof, use `"unknown"` when contradictory, and use `{ add, remove, replace }` patches for set-valued fields. Never derive `contextWindow`, `maxInputTokens`, and `maxOutputTokens` from one another.
5. For community derivatives (quantizations, fine-tunes, merges, distillations), populate `derivedFrom[]` with an independent `author` (never impersonating the upstream lab's `publisher` or `family`), `modelCard` URL, `weightsUrl`, `license`, and traceable `baseModel`.
6. Write original `description["zh-CN"]`, `description.en`, and `descriptionBasis` (Scenario 5).

#### B. Unpriced / Invite-Only / Announced Preview Models (e.g., `GPT-Ada`, `SeedWorld 1.0 Preview`)
Publicly announced, waitlist/invite-only, or research preview models often publish official technical, release, or safety facts weeks or months before public pricing exists. Record them honestly without fabricating dummy tariffs:

1. **Create `models/<ns>/<id>/model.jsonc`**:
   - Set `stage: "preview"` (or `"research"` / `"experimental"` per official notice).
   - Record verified `release` evidence, disclosed `architecture`, `modalities`, `limits`, `features`, `safetyEvaluations`, and original bilingual `zh-CN` + `en` descriptions (remember: no live availability or pricing statements inside `description`).
2. **Optional Call-ID Binding (only if an API/preview call ID is publicly documented)**:
   - Under `providers/<ns>/<id>/services/<key>/bindings/<key>.jsonc`, record the verbatim `callId`, `target: "model:<ns>/<id>"`, `targetState`, omit `offers`, and explicitly set `pricingStatus: "unpriced"` (valid `binding.pricingStatus` enum: `"published" | "unpriced" | "inquiry_only" | "free_preview"`).
   - **NEVER** create a dummy tariff file or enter `"0"` / `$0` rates!
3. **Update Lab Coverage Manifest (`coverage/<ns>/<key>.jsonc`)**:
   - Record the model under `models[]` with `status: "covered"` and `modelRef: "model:<ns>/<id>"`, and pair it with a `pricingUnits[]` entry using `status: "unpriced"` and a clear `reason` (e.g., `"Publicly announced preview; API pricing not yet published"`). **NEVER** set `status: "unpriced"` on a `models[]` entry (`models[].status` only accepts `"covered" | "excluded" | "pending" | "alias_of_covered" | "retired_historical"`).
4. **Update Additively Later When Public Pricing Launches**:
   - Create the native-currency tariff under `providers/<ns>/<id>/services/<key>/prices/<key>.jsonc` citing the official pricing launch source and `term.effectiveFrom` (using `term.effectiveUntil` to close any superseded tariff).
   - Update the binding's `pricingStatus` from `"unpriced"` to `"published"` (never `"priced"`) and link `offers`, update the `coverage/` `pricingUnits[]` entry from `"unpriced"` to `"covered"` (with `tariffOffer`), and append structured `history/` entries so pre-pricing history remains intact.

**Schema-accurate `preview (unpriced) -> published pricing` transition:**

```jsonc
// 1. BEFORE (unpriced preview)
// providers/<ns>/<prov>/services/<svc>/bindings/<key>.jsonc
{
  "callId": "example-preview-261215",
  "target": "model:<ns>/<id>",
  "targetState": "verified",
  "status": "active",
  "pricingStatus": "unpriced", // valid: "published" | "unpriced" | "inquiry_only" | "free_preview"
  "sources": ["source:<ns>/preview-docs"]
  // Omit `offers` — never fabricate a "0" tariff
}

// coverage/<ns>/<slug>.jsonc (relevant entries)
// models[]:       { "officialName": "Example Preview", "callId": "example-preview-261215", "modelRef": "model:<ns>/<id>", "status": "covered" }
// pricingUnits[]: { "unit": "example-preview-261215", "serviceRef": "service:<ns>/<prov>/<svc>", "status": "unpriced", "reason": "Public preview; commercial rates not yet published." }

// 2. AFTER (additive update when public rates publish)
// providers/<ns>/<prov>/services/<svc>/prices/example-standard.jsonc
{
  "offer": "example-standard",
  "service": "service:<ns>/<prov>/<svc>",
  "target": "model:<ns>/<id>",
  "coverage": "complete",
  "term": { "kind": "effective", "effectiveFrom": "2027-02-01T00:00:00Z" },
  "quotes": {
    "USD": { "source": "source:<ns>/pricing-launch", "unit": "per_M_tokens", "charges": { "input": "1.5", "output": "6" } }
  }
}

// Update binding:  "pricingStatus": "published", "offers": ["example-standard"]
// Update coverage pricingUnits[]: { "unit": "per_M_tokens", "serviceRef": "service:<ns>/<prov>/<svc>", "tariffOffer": "example-standard", "status": "covered" }
```

### Scenario 3: Provider Call-ID Bindings & Native-Currency Tariffs

Follow [`.agents/skills/maintain-offers/SKILL.md`](.agents/skills/maintain-offers/SKILL.md):

1. Check existing services and call IDs: `bun run registry find "<provider-or-call-id>"`.
2. Classify each `service.jsonc` independently across all 5 channel axes (`origin`, `sale`, `operation`, `routing`, `authorization`), naming exact `seller`, `operator`, and `billingEntity`.
3. Preserve verbatim `callId` strings (exact casing, `/`, `:`, `.`). When a rolling alias retargets to a new snapshot, append a new time-bounded binding (`effective.from` / `effective.until`) and preserve the old target in history.
4. Record each official settlement currency (`CNY`, `USD`, `EUR`, etc.) independently under `quotes.<CURRENCY>` with its own primary source and `term` (`term.effectiveFrom` / `term.effectiveUntil`) window — **zero FX conversion**, **zero cross-currency fallback**, and **minimal diffs** (changing `CNY` leaves `USD` and comments untouched).
5. Encode complex billing rules accurately:
   - **Volume tiers**: Explicitly specify `whole_request` (entire request reprices at threshold) vs. `graduated` (marginal per-band metering), `coverage` (`"complete"` vs. `"partial"`), and whether `cache_read` / `cache_write` tokens count toward the threshold (`includesCacheRead`, `includesCacheWrite`).
   - **Holiday-aware peak/off-peak schedules**: Reference an explicit calendar (`calendar:cn/statutory-2026`, `calendar:cn/statutory-2027`), `timezone` (e.g., `"Asia/Shanghai"`), `weekdays`, `exclude`, `makeupWorkdaysAsWorkdays`, half-open `[start, end)` `windows`, and `timeBasis`.
   - **Discount combinations**: Explicitly encode `combinations` using `stack`, `exclusive`, `replace`, or `unconfirmed` — never assume undocumented stacking or copy rules across vendors.
6. Record standalone billable tools/services (web search, code containers, storage) under `resources/<ns>/<id>/resource.jsonc`.

### Scenario 4: Lifecycle Events & 3-Tier Benchmark Results

Follow [`.agents/skills/verify-events-and-results/SKILL.md`](.agents/skills/verify-events-and-results/SKILL.md):

- **Lifecycle Events (`<entity>/events/<key>.jsonc`)**:
  - Cite the authorized publisher (`vendor_official`, `provider_official`, etc.), exact `scope.level` (`model_global`, `snapshot`, `service`, `call_id`, `region`, `account_tier`, `market`), `locator`, and verbatim `rawStatusText`.
  - Classify `retirement.retirementKind` accurately: `hard` (explicit official shutdown date → auto-evaluates to `retired` when `asOf >= deadline`) vs. `tentative`, `not_before`, and `pending` (review-only; never auto-retire).
  - Model postponements, withdrawals, and restorations as new linked events using `supersedes` or `retracts` — never delete prior events.
  - Never infer deprecation or retirement from a successor release, `"legacy"` badge, removed docs page, HTTP 404/500, or aggregator status.
- **3-Tier Benchmark Results (`results/<ns>/<benchmark>/<key>.jsonc`)**:
  - Strictly separate `reporterRelation`: `self_reported` (publishing lab), `third_party_independent` (independent evaluator), and `benchmark_maintainer` (benchmark/arena maintainer).
  - Match `resultKind` to `benchmark.kind` (never label an `arena` `human_preference_rating` as `benchmark_score` or vice versa).
  - Pin exact snapshots (`target.snapshot`), separate distinct thinking budgets / reasoning efforts / scaffolds / prompts into separate result files, distinguish `score.sampleSize` from `config.runs`, and record dynamic leaderboards as dated snapshots (`snapshotDate` / `observedAt`) without overwriting earlier dates.

### Scenario 5: Engaging, Highlight-Driven Bilingual `zh-CN` + `en` Descriptions

Follow [`.agents/skills/write-descriptions/SKILL.md`](.agents/skills/write-descriptions/SKILL.md) and study all 5 canonical exemplars in [`.agents/skills/write-descriptions/examples/good.jsonc`](.agents/skills/write-descriptions/examples/good.jsonc) (`Hy4.1 flash`, `Kimi K3.2 Flash`, `Claude Opus 5.6`, `GPT-Ada`, `Gemini Helium`):

1. Every formal model (and major org, family, provider, resource, and benchmark record) **MUST** ship with both `description["zh-CN"]` and `description.en` simultaneously.
2. **Write for human readers, not as a dry JSON dump**: Cherry-pick the model's sharpest strengths, signature upgrades, tangible use cases, and (where helpful) candid family comparisons or official workflow recipes. Official lab launch messaging and positioning **MAY** be referenced and attributed (e.g., `"Anthropic says..."`, `"Moonshot AI recommends..."`, `"cost-efficient"`, `"clear gains in visual and spatial understanding"`) — do not mechanically recite generic boolean `features` flags.
3. Cover the **7-item editorial checklist** naturally as one cohesive paragraph in each language: (1) official public name (plus memorable naming hook when relevant), (2) publishing lab, (3) positioning, (4) predecessor or family relationship when applicable, (5) headline parameters & capabilities, (6) concrete strengths & target tasks, and (7) generation-specific highlights.
4. **Target lengths (non-blocking guidance)**: `120–240` CJK characters (`zh-CN`) and `70–140` English words (`en`). Write idiomatic prose independently in each language from the same verified facts (original CC0-1.0 text; never commit unreviewed machine translations).
5. **Hard banned content**: ZERO current prices (`$`/`¥`/`元`/`CNY`/`USD`), ZERO discounts, ZERO benchmark scores or rankings, ZERO live availability/rollout claims, and ZERO time-decaying superlatives (`最新`, `最先进`, `最强`, `SOTA`, `latest`, `most advanced`, `state-of-the-art`, `best-in-class`). Grounded tier & capability highlights (`旗舰`/`flagship`, `主力`/`workhorse`, `高性价比`/`cost-efficient`, `快速`/`fast`, `轻量`/`lightweight`, `前沿`/`frontier`, `提升明显`, `表现出色`) are encouraged.
6. Maintain `descriptionBasis` (fact paths, revision, value fingerprint). Whenever `bun run registry impact` flags `descriptionBasis` drift, re-read and update **both** languages before refreshing the fingerprint.

### Scenario 6: Mandatory Vendor/Provider Icons, SVG Assets & 3 Core Variants

Follow [`.agents/skills/manage-icons/SKILL.md`](.agents/skills/manage-icons/SKILL.md) and [TRADEMARKS.md](TRADEMARKS.md):

1. **Mandatory requirement (CI-enforced `VENDOR_MISSING_ICON`)**:
   - Every new model vendor `org` (roles `lab`, `provider`, `cloud`, `reseller`, `aggregator`, `community_author`, or owning any `model`/`family`) **MUST** provide at least one icon record under `org/<ns>/<id>/icons/<variant>.jsonc`. (Benchmark-only / dataset-only orgs without vendor roles or models/families are exempt.)
   - Every new API `provider` **MUST** provide its own `providers/<ns>/<id>/icons/<variant>.jsonc` OR point `iconFallbackOrg` / `brandOwner` / `operator` to an org that already has an icon record.
2. **Recommended SVG format, `attributed` brand SVGs & 3 core repository variants (`ICON_SVG_INCOMPLETE_VARIANTS`)**:
   - Strongly recommended: provide clean sanitized **SVG** assets:
     - **Open-licensed (`redistribution: "allowed"`)**: e.g. MIT `@lobehub/icons-static-svg`, CC0 `simple-icons`, or an official open press-kit / brand-kit SVG covering all **3 core repository variants**: **`color.svg`**, **`mono.svg`**, and **`square-bg.svg`** (committed `.svg` or deterministic `recipe` JSONC manifests).
     - **Official nominative brand mark (`redistribution: "attributed"`, `modification: "prohibited"`, `origin: "official"`)**: standard for proprietary/trademarked official brand SVGs. Every committed and exported `attributed` `.svg` **MUST** begin with the canonical top-level XML attribution comment (`<!-- Source: <url> | Attribution: ... -->`) recording the source URL and declaring that copyright and trademark rights belong to their respective owners (enforced by `MISSING_ATTRIBUTION_COMMENT`).
   - Whenever an `org` or `provider` commits any `redistribution: "allowed"` or `"attributed"` icon, CI enforces `ICON_SVG_INCOMPLETE_VARIANTS` unless all required core variants are covered (respecting explicit `layoutOnly` / `colorOnly` / `prohibited` modification restrictions).
3. **Strict rights boundary**:
   - Verify official brand guidelines (`source` + `rightsUrl`) and set `redistribution` (`allowed` | `attributed` | `originalOnly` | `linkOnly` | `pending`) and `modification` (`allowed` | `colorOnly` | `layoutOnly` | `prohibited` | `pending`) in `<entity>/icons/<variant>.jsonc`.
   - Reserve `linkOnly` strictly for entities where no official SVG exists yet or where an explicit brand-owner takedown requires metadata-only linking (`rightsUrl` required) — **never omit the icon** and **never commit `.svg` files** when `redistribution` is `linkOnly` or `pending`.
   - **Never recolor, redraw, or add synthesis recipes** when `modification` is `prohibited` or `pending`.
4. Drop any custom variant filename (`mono.jsonc`, `color.jsonc`, `square-bg.jsonc`, `dark.jsonc`, `wordmark.jsonc`, etc.) for automatic discovery. Manual official `.svg` files always override recipes and are never overwritten.
5. Run `bun run icons:build && bun run icons:check` (and `bun run registry lint && bun run registry stats`) to verify deterministic double-builds, strict XML allowlist sanitization, `mr-<8hex>-` asset-scoped ID prefixing, brand-rights enforcement, non-cyclic fallbacks, light (`#FFFFFF`) / dark (`#0B0F17`) contrast, and icon coverage.

---

## 8. Missing or Conflicting Evidence Decision Table

**Never guess, extrapolate, or invent placeholder values to satisfy validation.**

| Situation | Required Action |
|---|---|
| Publicly announced / invite-only / preview model has no published pricing yet (e.g., `GPT-Ada`, `SeedWorld 1.0 Preview`) | Record `model.jsonc` with verified technical/safety/release facts, optional binding with `pricingStatus: "unpriced"` (omitting `offers`), and in `coverage/` record `models[].status: "covered"` paired with `pricingUnits[].status: "unpriced"`. **Never** create a fake `"0"` tariff. Add pricing additively once published (setting `term.effectiveFrom` and binding `pricingStatus: "published"`). |
| Official release date not yet in press release/blog | Use the highest available primary tier down to verified `official_social`; if none exists, mark `release.dateStatus: "pending"` or stop. Never guess from snapshot suffixes or reseller listing dates. |
| Feature not mentioned in a new launch post | Omit the key so pinned predecessor inheritance (`inherits`) applies; set `"unknown"` if sources conflict. Never write `false` without explicit removal proof. |
| Currency or regional tier is contact-sales / inquiry-only | Record the model/offer and mark coverage `inquiry_only` (or pricing undisclosed). **Never** write `"0"` or convert from another currency using FX rates. |
| Discount stacking behavior is not documented | Record `combinations` with `kind: "unconfirmed"` and a reason. Never silently stack discounts or copy another vendor's stacking rule. |
| Two primary sources conflict (e.g., active tariff vs. undated observation) | Scope the conflict narrowly, preserve both sources, record the conflict/pending state, and open an issue or PR for maintainer adjudication. |
| Shutdown date lacks timezone or exact wording | Preserve `rawDateText` and mark timezone/boundary pending (`retirementKind: "pending"` or `"tentative"`). Never fabricate `T00:00:00Z`. |
| Brand logo redistribution or modification rights are restricted or unclear | Never omit the icon on a vendor `org` or `provider`. Commit `<variant>.jsonc` with verified `rightsUrl` and `redistribution: "linkOnly"` (when trademark policy prohibits redistribution) or `"pending"` (when still under review) **without** committing any `.svg` file. |
| Requested change touches protected paths outside your authorization | Do not direct-write; submit a Pull Request with full source citations and `bun run registry impact` output for maintainer review. |

---

## 9. Pre-PR / Pre-Landing Verification Checklist

Before opening a Pull Request or landing an authorized direct write, confirm every applicable item:

- [ ] **Deduplicated**: Ran `bun run registry find` and confirmed no duplicate entity/alias exists.
- [ ] **Scope & Operation Valid**: Confirmed inclusion/exclusion criteria (Section 2) and `ADD` / `UPDATE` / `DELETE` policy (Section 3) — zero retired entities or `history/**` files deleted.
- [ ] **Primary Sources & Watch Directory**: Every new or updated fact links to an authoritative primary URL with accurate date precision (no reseller-as-lab-truth, no fake `T00:00:00Z`), and every model vendor `org` or API `provider` includes at least 1 unique reachable `watchSources` URL.
- [ ] **Honest Pricing**: Native currencies only, zero FX conversion, zero fake `"0"` prices for unpriced/preview or inquiry-only models.
- [ ] **JSONC Discipline**: UTF-8, 2-space indent, trailing newline, no trailing commas, no duplicate keys, decimal strings for prices/ratios, untouched comments preserved, minimal diff.
- [ ] **Bilingual Descriptions**: Both `zh-CN` and `en` are original CC0-1.0 prose passing the 7-item checklist with zero prices/scores/availability/hype words and synced `descriptionBasis`.
- [ ] **Mandatory Vendor/Provider Icons & SVG Rights**: Every new vendor `org` or API `provider` has an icon record (or valid fallback org with icon, passing `VENDOR_MISSING_ICON`); redistributable SVGs (`redistribution: "allowed"`) cover all 3 core variants (`color`, `mono`, `square-bg`, passing `ICON_SVG_INCOMPLETE_VARIANTS`); `redistribution` & `modification` are verified, zero unauthorized `.svg` committed, and `bun run icons:build && bun run icons:check` passed.
- [ ] **No Generated/Build Artifacts Committed**: No manual edits to `editor/*.schema.json` or `docs/fields/*.md`, and `dist/` / `generated/` remain untracked.
- [ ] **All Local Checks Green**:
  - `bun run registry impact --base origin/main` reviewed
  - `bun run registry check --changed --base origin/main` passed
  - `bun run check && bun run lint && bun run build:json` passed
  - `actionlint` passed *(if `.github/workflows/*.yml` changed)*

---

## 10. Agent Skills, Helper Scripts & Reference Index

Each task-scoped skill under `.agents/skills/` bundles normative workflows (`SKILL.md`), detailed rule matrices (`references/rules.md`), validated positive/negative JSONC examples (`examples/good.jsonc`, `examples/bad.jsonc`), and — where provided for specialized tasks — companion helper/formatter scripts under `.agents/skills/<skill>/scripts/` alongside the repository's core CLI & formatting scripts in `tools/`.

| Skill | Workflow Guide | Rules & Examples | Related CLI / Helper Tools |
|---|---|---|---|
| **Manage Entities** | [`SKILL.md`](.agents/skills/manage-entities/SKILL.md) | [`rules.md`](.agents/skills/manage-entities/references/rules.md) · [`good`](.agents/skills/manage-entities/examples/good.jsonc) · [`bad`](.agents/skills/manage-entities/examples/bad.jsonc) | `bun run registry {find,new,impact,check}`, [`docs/fields/org.md`](docs/fields/org.md), [`family.md`](docs/fields/family.md), [`vocab.md`](docs/fields/vocab.md) |
| **Record Model** | [`SKILL.md`](.agents/skills/record-model/SKILL.md) | [`rules.md`](.agents/skills/record-model/references/rules.md) · [`good`](.agents/skills/record-model/examples/good.jsonc) · [`bad`](.agents/skills/record-model/examples/bad.jsonc) | `bun run registry {find,new,impact,check,coverage}`, [`docs/fields/model.md`](docs/fields/model.md), [`snapshot.md`](docs/fields/snapshot.md) |
| **Maintain Offers** | [`SKILL.md`](.agents/skills/maintain-offers/SKILL.md) | [`rules.md`](.agents/skills/maintain-offers/references/rules.md) · [`good`](.agents/skills/maintain-offers/examples/good.jsonc) · [`bad`](.agents/skills/maintain-offers/examples/bad.jsonc) | `bun run registry {find,new,impact,check}`, [`docs/fields/service.md`](docs/fields/service.md), [`binding.md`](docs/fields/binding.md), [`tariff.md`](docs/fields/tariff.md), [`calendar.md`](docs/fields/calendar.md) |
| **Verify Events & Results** | [`SKILL.md`](.agents/skills/verify-events-and-results/SKILL.md) | [`rules.md`](.agents/skills/verify-events-and-results/references/rules.md) · [`good`](.agents/skills/verify-events-and-results/examples/good.jsonc) · [`bad`](.agents/skills/verify-events-and-results/examples/bad.jsonc) | `bun run registry {new,impact,check,history replay}`, [`docs/fields/event.md`](docs/fields/event.md), [`result.md`](docs/fields/result.md) |
| **Write Descriptions** | [`SKILL.md`](.agents/skills/write-descriptions/SKILL.md) | [`rules.md`](.agents/skills/write-descriptions/references/rules.md) · [`good`](.agents/skills/write-descriptions/examples/good.jsonc) · [`bad`](.agents/skills/write-descriptions/examples/bad.jsonc) | `bun run registry {find,impact,check}`, [`docs/fields/model.md`](docs/fields/model.md) |
| **Manage Icons** | [`SKILL.md`](.agents/skills/manage-icons/SKILL.md) | [`rules.md`](.agents/skills/manage-icons/references/rules.md) · [`good`](.agents/skills/manage-icons/examples/good.jsonc) · [`bad`](.agents/skills/manage-icons/examples/bad.jsonc) | `bun run icons:build`, `bun run icons:check`, [`docs/fields/icon.md`](docs/fields/icon.md), [`TRADEMARKS.md`](TRADEMARKS.md) |

**Repository Tooling & Generation Scripts (`package.json` / `tools/`):**
- [`tools/registry.ts`](tools/registry.ts) — `find`, `new`, `impact`, `check`, `lint`, `history replay`, `coverage`, `stats`
- [`tools/schema-gen.ts`](tools/schema-gen.ts) — `bun run schema` / `bun run schema:check`
- [`tools/fields-gen.ts`](tools/fields-gen.ts) — `bun run fields:gen` / `bun run fields:check`
- [`tools/icons/cli.ts`](tools/icons/cli.ts) — `bun run icons:build` / `bun run icons:check`
- [`compat/cchp/verify.ts`](compat/cchp/verify.ts) — `bun run compat:cchp`
- Biome linter/formatter — `bun run lint` (configured via [`biome.jsonc`](biome.jsonc))
- Full bilingual field dictionary — [`docs/fields/README.md`](docs/fields/README.md)
