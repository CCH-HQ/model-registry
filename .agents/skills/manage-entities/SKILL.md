---
name: manage-entities
description: End-to-end maintainer playbook for creating, updating, and auditing registry organizations, families, providers, services, billable resources, sources, open-vocabulary terms, calendars, and coverage manifests.
---

# Manage Entities / 维护基础实体与目录清单

Canonical maintainer playbook for `org`, `family`, `provider`, `service`, `resource`, `source`, `vocab`, `calendar`, and `coverage` files across the registry.

## Scope — What We Include vs Exclude (收录范围与排除边界)

| Included (收录) | Excluded (不收录) | WHY (原因) |
| --- | --- | --- |
| Official labs, cloud/API providers, legal billing entities, benchmark operators, and verified community packaging authors (`org`) | Unverified mirror domains, personal blogs, or resellers masquerading as upstream labs | Authority & channel resolution depend on trustworthy `org` roots and `verifiedDomains`. |
| Stable product lineages (`family`), 5-axis API deployments (`service`), and separately metered tools/runtimes (`resource`) | Marketing landing pages with no concrete product, or unconfirmed rumor endpoints | Keeps canonical IDs stable and prevents cross-file link rot. |
| Authoritative primary evidence (`source`), official holiday schedules (`calendar`), controlled terms (`vocab`), and lab audit baselines (`coverage`) | Duplicate generic landing URLs reused across multiple sources (e.g., `https://openai.com/news/`), local `file://` links, or live prices embedded inside `resource.description` | Every claim must resolve to a specific primary document; price copy in descriptions rots immediately when tariffs change. |
| Announced unpriced / invite-only previews tracked in `coverage` (`models[].status: "covered"` paired with `pricingUnits[].status: "unpriced"` or `"pending"`) without fabricating tariffs | Fake `"0"` prices or speculative `covered` pricing entries for unpriced previews (e.g., `GPT-Ada`, `SeedWorld 1.0 Preview`) | Distinguishes genuinely free services from commercial previews whose pricing has not been published yet. |

---

## Step 1: Primary Source Web Verification (从来源网页核实开始)

1. **Locate primary official pages first** — verify the publisher's root domain before recording any entity:
   - `org`: official homepage, docs portal, pricing index, brand guidelines (`brandGuide`), and verified official social/repo handles.
   - `provider` / `service`: API product docs, billing/terms page (confirm legal `billingEntity` and `seller`), endpoint regions, and supported protocols.
   - `resource`: official tool/runtime billing docs (e.g. web search, code execution container, storage cache) separating native billing currencies (`CNY`, `USD`, etc.).
   - `calendar`: official government holiday notice (e.g., State Council statutory holiday schedule for `calendar:cn/statutory-2026`).
   - `coverage`: official model catalog page + official pricing page + deprecation schedule.
2. **Separate labs from resellers and aggregators**:
   - Check `verifiedDomains` and legal terms. Never assign `channel.origin: "own"` or `channel.sale: "direct"` to a marketplace, reseller, or aggregator.
   - Record `authorization: "unverified"` unless explicit official partnership documentation confirms authorization.
3. **Create a dedicated `sources/<ns>/<key>.jsonc` record** with the specific deep URL, `kind`, `title`, and `retrievedAt` (`YYYY-MM-DD`).
   - **NEVER** reuse one generic index URL (like `https://openai.com/news/`) across multiple distinct `source` files (`LINT_DUPLICATE_SOURCE_URL`). Always cite the specific article/doc URL.
4. **Unpriced / invite-only announced previews** (e.g., `GPT-Ada`, `SeedWorld 1.0 Preview`):
   - Record the primary release post / system card in `sources/<ns>/<key>.jsonc` and track the preview in `coverage/<ns>/<slug>.jsonc`: add the model under `models[]` with `status: "covered"` + `modelRef`, and pair it with a `pricingUnits[]` entry using `status: "unpriced"` (or `"inquiry_only"` / `"pending"`) with an explicit `reason` — **never** set `status: "unpriced"` on a `models[]` entry.
   - **NEVER** fabricate `"0"` pricing or placeholder tariffs; add commercial tariffs additively (with `term.effectiveFrom`), update `binding.pricingStatus` to `"published"`, and move the `pricingUnits[]` entry to `"covered"` once rates publish.

---

## Step 2: Query Existing Registry & Decide ADD vs UPDATE vs DELETE (查询现有条目并决策增/改/删)

Always query before creating any file to avoid duplicate canonical IDs:

```bash
bun run registry find "<name-or-slug>"
bun run registry new <kind> <path-or-id>   # scaffold minimal valid JSONC when adding
```

| Action | When to Choose | Concrete Rule & WHY |
| --- | --- | --- |
| **ADD (新增)** | `registry find` returns no canonical entity for this org, family, provider, service, resource, source, vocab term, calendar, or coverage baseline. | Use lowercase kebab-case directory/file slugs matching the canonical ref (`org:<ns>/<id>`, `resource:<ns>/<id>`, etc.). |
| **UPDATE (更新)** | Entity already exists and official docs added endpoints, currencies, aliases, verified domains, family links, or moved a retired model from `covered` to `retired_historical`. | Edit in place; preserve canonical IDs so downstream refs never break. When a model retires, update `coverage` to `retired_historical` immediately (`LINT_RETIRED_MODEL_ACTIVE_COVERAGE`). |
| **MAY-DELETE (允许删除)** | Exact duplicate entity files, erroneous/rumor records with no primary source, unreferenced typo files created before merge, or resolved entries inside `coverage.pendingItems[]`. | Run `bun run registry impact` first to prove zero inbound references remain before deleting any file. |
| **NEVER-DELETE (严禁删除)** | Retired or acquired `org` / `family` / `provider` / `service` / `resource` records, any file under `history/**`, any `sources/**` referenced by active or historical entries, or published canonical IDs. | Historical bitemporal replay (`registry history replay`) and audit trails depend on stable immutable references. |

---

## Step 3: Field-by-Field Matrix (`MUST` / `SHOULD & MAY` / `MUST NOT`)

### `org` (`org/<ns>/<id>/org.jsonc`) & `provider` (`providers/<ns>/<id>/provider.jsonc`)
- **MUST**: `name`, `description` (`zh-CN` + `en`), `homepage` (`https://`); `org` MUST include `roles` (min 1 from `lab|provider|company|research_team|benchmark_org|community_author|reseller|aggregator|standards_body`); `provider` MUST include `operator` (`org:<ns>/<id>`). **WHY**: anchors authority checks, channel billing attribution, and bilingual catalog display.
- **SHOULD & MAY**: `localizedNames`, `docs`, `pricingPage`, `brandGuide`, `verifiedDomains`, `parentOrg`, `accounts`, `aliases`, `sources`, `evidence`; on `provider`: `brandOwner`, `iconFallbackOrg` (ONLY when brand-authorized), `billingEntities`, `supportedCurrencies`.
- **MUST NOT**: assign `lab` to a pure aggregator/reseller; set `iconFallbackOrg` without brand authorization; embed prices or local `file://` links.

### `family` (`families/<ns>/<id>/family.jsonc`)
- **MUST**: `name`, `publisher` (`org:<ns>/<id>`), `description` (`zh-CN` + `en`). **WHY**: groups model generations and drives family lineage pointers.
- **SHOULD & MAY**: `parent` (`family:<ns>/<id>`, acyclic!), `positioning`, `tags`, `relatedFamilies` (`sibling|lineage|successor|predecessor|variant|related`), `pointerScope` (`subtree|direct_only`), `orderingOverrides` (`earlier`, `later`, `source`), `recommendations` (`official|editorial`, `source`, `reviewedAt`).
- **MUST NOT**: create self-loops or parent/ordering cycles (`FAM_SELF_PARENT`, `FAM_CYCLE`, `FAM_ORDERING_CYCLE`).

### `service` (`providers/<ns>/<id>/services/<key>/service.jsonc`)
- **MUST**: `name`, `seller`, `operator`, `billingEntity`, `protocols` (min 1), and all 5 independent `channel` axes:
  - `origin`: `own | partner | external | unknown`
  - `sale`: `direct | resale | marketplace | unknown`
  - `operation`: `selfHosted | managedPartner | upstream | mixed | unknown`
  - `routing`: `native | relay | aggregate | unknown`
  - `authorization`: `confirmed | unverified | notApplicable`
  **WHY**: consumers filter providers independently along legal sale, infrastructure operation, and routing trust without conflating them.
- **SHOULD & MAY**: `provider`, `routingPool`, `endpoints`, `accessRegion`, `processingScope`, `markets`, `featureOverrides`, `parameterOverrides`, `serviceLimits`, `sources`.
- **MUST NOT**: set `authorization: "confirmed"` without primary evidence; mix `inline` bindings/offers with conflicting sidecar files (`LOAD_INLINE_SIDECAR_CONFLICT`).

### `resource` (`resources/<ns>/<id>/resource.jsonc`)
- **MUST**: `name`, `owner` (`org:` or `provider:`), `category` (`builtin_tool|container_runtime|storage_cache|media_pipeline|search_grounding|fine_tuning|deployment_compute|other`), `description` (`zh-CN` + `en`), `meter` (e.g., `per_request`, `per_hour`), `sources` (min 1). **WHY**: cleanly separates tool/runtime surcharges from token tariffs.
- **SHOULD & MAY**: `invocationModes`, `applicableModels`, `applicableServices`, `quotes` (keyed by ISO 4217 currency with native `charges`, `unit`, `coverage`, `source`).
- **MUST NOT**: write live currency amounts (`0.03 元/次`, `CNY (0.03)`, `$0.01`) inside `description` (`DESC_BANNED_PRICE` — caught in real MiniMax/Zhipu web-search audits!).

### `source`, `vocab`, `calendar`, `coverage`
- **`source`** (`sources/<ns>/<key>.jsonc`): MUST have `id`, `url` (`https://`), `kind`, `title`, `retrievedAt`. MUST NOT duplicate a generic landing-page URL across multiple source files (`LINT_DUPLICATE_SOURCE_URL`).
- **`vocab`** (`vocab/<domain>/<namespace>/<key>.jsonc`): MUST have `domain`, `key` (kebab-case), `code`, `name` (bilingual), `definition` (bilingual), `examples` (min 1). MUST NOT form `parent` cycles (`VOCAB_CYCLE`).
- **`calendar`** (`calendars/<ns>/<id>.jsonc`): MUST have `id`, `name` (bilingual), `timezone` (valid IANA), `coveredFrom <= coveredThrough`, `statutoryHolidays`, `makeupWorkdays`, `sources` (min 1). **WHY**: holiday-aware pricing schedules return `undecided` if a date falls outside `coveredFrom..coveredThrough`.
- **`coverage`** (`coverage/<ns>/<slug>.jsonc`): MUST have `lab`, `group` (`intl_frontier|cn_frontier|open_weights|vertical|community`), `baselineDate`, `scope`, `officialCatalogs` (min 1), `models` (`status`: `covered|excluded|pending|alias_of_covered|retired_historical`), `pricingUnits` (`status`: `covered|excluded|pending|inquiry_only|unpriced`). MUST mark retired models `retired_historical` (NEVER `covered`) and MUST track unpriced previews as `models[].status: "covered"` paired with `pricingUnits[].status: "unpriced"` without fake tariffs.

---

## Step 4: Real-Repo Good vs Bad Examples (+ WHY)

| Example File | Entity Kind | Verdict & Real-Repo Lesson (WHY) |
| --- | --- | --- |
| [examples/good.jsonc](examples/good.jsonc) | `vocab` | **PASS** — clean open-vocab `context_caching_implicit` entry citing live repo examples (`models/deepseek/deepseek-v4.1-flash/model.jsonc`). |
| [examples/good-resource.jsonc](examples/good-resource.jsonc) | `resource` | **PASS** — modeled on [resources/minimax/web-search/resource.jsonc](../../../resources/minimax/web-search/resource.jsonc): price-free bilingual `description` with native `CNY` (`0.03`) and `USD` (`0.01`) inside `quotes`. |
| [examples/good-coverage.jsonc](examples/good-coverage.jsonc) | `coverage` | **PASS** — modeled on [coverage/openai/api-2026-12.jsonc](../../../coverage/openai/api-2026-12.jsonc): retired model marked `retired_historical`; unpriced preview (`GPT-Ada`) tracked explicitly without fake tariffs. |
| [examples/bad.jsonc](examples/bad.jsonc) | `resource` | **FAIL** — reproduces real MiniMax/Zhipu `web-search` price leak (`0.03 元/次`, `CNY (0.03)` -> `DESC_BANNED_PRICE`) + hardcoded `file://` URI (`LINT_NO_HARDCODED_LOCAL_LINKS`). |
| [examples/bad-coverage.jsonc](examples/bad-coverage.jsonc) | `coverage` | **FAIL** — reproduces real retired-model audit bug (`Claude Sonnet 4.5` left `covered` -> `LINT_RETIRED_MODEL_ACTIVE_COVERAGE`) + duplicate landing URL (`https://openai.com/news/` -> `LINT_DUPLICATE_SOURCE_URL`). |

---

## Step 5: Runnable Helper & Formatting Script (`scripts/format-and-check.ts`)

Run the bundled comment-preserving JSONC formatter and schema/hygiene checker on every edited entity file:

```bash
# Check formatting, strict JSONC, file:// links, Zod schema, description hygiene, and coverage lint
bun run .agents/skills/manage-entities/scripts/format-and-check.ts <path/to/entity.jsonc>

# Auto-format in place (2-space indent, single trailing LF, preserves all // and /* */ comments)
bun run .agents/skills/manage-entities/scripts/format-and-check.ts <path/to/entity.jsonc> --write

# Explicitly override entity kind for standalone files outside canonical directories
bun run .agents/skills/manage-entities/scripts/format-and-check.ts <file.jsonc> --kind resource
```

What it verifies: zero `file://` URIs, zero trailing commas / duplicate keys / unsafe numbers (`JSONC_*`), exact 2-space formatting, strict Zod schema (`parseEntityJsonc`), price-free bilingual descriptions (`DESC_*`), and coverage duplicate-URL / retired-model checks.

---

## Step 6: Local Self-Check & Self-Audit Checklist

Run in sequence before opening a PR:

```bash
bun run .agents/skills/manage-entities/scripts/format-and-check.ts <changed-file.jsonc>
bun run registry impact
bun run registry check --changed
bun run icons:check
bun run check
bun run lint
```

Manual diff self-audit:
- [ ] Every new `source` points to a specific primary URL (no duplicated generic landing pages).
- [ ] No live price numbers, superlatives, or availability claims appear in any `description`.
- [ ] Retired entities keep their canonical IDs; `coverage` marks retired models `retired_historical`.
- [ ] Unpriced previews have no fabricated `"0"` tariffs.
- [ ] Zero `file://` links, zero trailing commas, zero unrequested edits outside your scope.

---

## Step 7: Writing & Submitting the PR (提交 PR 规范)

1. **Title & commit convention**: use conventional scopes matching the domain, e.g. `feat(entities): add <ns> org, provider, and resource entries` or `fix(coverage): mark retired models as retired_historical`.
2. **Fill [.github/PULL_REQUEST_TEMPLATE.md](../../../.github/PULL_REQUEST_TEMPLATE.md) completely**:
   - Summarize primary source URLs checked and the ADD / UPDATE / MAY-DELETE rationale.
   - Paste the exact output of `bun run registry impact` and `bun run registry check --changed`.
3. **CI & Trusted-Agent Boundaries**:
   - Automated agents MUST NEVER modify `trust-policy.jsonc`, `.github/workflows/**`, `schemas/**`, or `rules/**` in a data PR (`TRUST_AGENT_GOVERNANCE_FORBIDDEN`, `TRUST_PROTECTED_PATH_FORBIDDEN`).
   - All PRs must pass CI checks (`bun run check`, `bun run lint`) before human maintainer review and merge.

See [references/rules.md](references/rules.md) for the complete error-code reference and remediation table.
