# Contributing to CCH-HQ Model Registry / 贡献指南

Welcome! `CCH-HQ/model-registry` is an open-source, community-maintained registry of AI model metadata, capabilities, native-currency pricing, benchmarks, lifecycle events, and brand-compliant SVG icons. Both human contributors and authorized AI Agents follow the **same** quality gates and evidence standards.

欢迎参与 `CCH-HQ/model-registry`！本仓库面向社区开放维护 AI 模型事实、能力、官方原币定价、评测、生命周期与合规 SVG 图标。人类贡献者与受信 Agent 遵循**完全一致**的质量门禁与证据标准。

For concise normative rules and the task-skill index, also read [AGENTS.md](file:///home/ding/github/model-registry/AGENTS.md).

---

## 1. Licensing & Legal Separation / 许可与版权边界

This repository strictly separates code, self-authored data, and third-party brand assets:

| Asset Category | License | Applies To |
|---|---|---|
| **Tooling, schemas, rules & tests** | [MIT License](file:///home/ding/github/model-registry/LICENSE) | `schemas/`, `rules/`, `tools/`, `compat/`, `tests/` |
| **Self-authored structured facts & original descriptions** | [CC0 1.0 Universal](file:///home/ding/github/model-registry/LICENSE-DATA) | Original JSONC metadata and original `zh-CN`/`en` copy written by contributors |
| **Third-party logos, trademarks, weights, external cards & quotes** | **Excluded from MIT & CC0** | See [TRADEMARKS.md](file:///home/ding/github/model-registry/TRADEMARKS.md) and per-asset rights metadata |

**Contributor declaration:**
- Only submit descriptions you wrote originally from verified public facts (do not copy-paste marketing paragraphs or copyrighted model cards verbatim as your description).
- Clearly distinguish primary-source URLs and brief factual citations from self-authored prose.
- Never commit third-party SVG files unless their redistribution rights are explicitly verified (`allowed` or `originalOnly`). When rights are `linkOnly` or `pending`, commit metadata only — never the `.svg` file.

---

## 2. Two Write Paths, One Quality Standard / 两种写入路径，一套质量标准

Access control is declared in [governance/trust-policy.jsonc](file:///home/ding/github/model-registry/governance/trust-policy.jsonc):

1. **Community Pull Requests (`role: "community"`)**
   - Fork or branch, make focused JSONC edits, run `bun run check && bun run lint`, and open a Pull Request using the PR template.
   - CI validates schemas, cross-file rules, bilingual copy, icon rights, CCHP compatibility baseline, and posts an impact report in the PR summary.
   - Maintainers verify primary sources and merge.
2. **Maintainer & Scoped Trusted-Agent Direct Writes (`role: "maintainer"` / `role: "trusted_agent"`)**
   - Trusted Agents are explicitly listed in `governance/trust-policy.jsonc` and restricted to **data paths only** (`org/`, `families/`, `models/`, `providers/`, `resources/`, `calendars/`, `benchmarks/`, `results/`, `sources/`, `vocab/`, `history/`, `coverage/`).
   - Trusted Agents are strictly blocked by CI and `CODEOWNERS` from modifying `schemas/`, `rules/`, `tools/`, `compat/`, `governance/`, `.github/`, `package.json`, `bun.lock`, `tsconfig.json`, or license files.
   - Direct writes must run the exact same `impact`, `check`, and `lint` checks against the current `main` head; if `main` moved, recompute impact before landing.

---

## 3. Quick Setup & Quality Gates / 环境准备与质量门禁

Prerequisites: [Bun](https://bun.sh/) (v1.3+ / latest).

```sh
# Install locked dependencies without running untrusted postinstall scripts
bun install --frozen-lockfile --ignore-scripts

# Full verification suite (must pass before PR or direct write)
bun run check

# Code formatting & lint check (required when touching TS code)
bun run lint
```

What `bun run check` verifies:
1. `bun run typecheck` — Strict TypeScript checking (`tsc --noEmit`).
2. `bun run schema:check` — Generated `editor/*.schema.json` matches Zod 4 schemas (`io: "input"`).
3. `bun run fields:check` — Generated `docs/fields/*.md` matches Zod field metadata with complete ZH+EN docs and examples.
4. `bun run icons:check` — Deterministic SVG build, XML security sanitization, asset-prefixed IDs, brand rights, and light/dark visibility.
5. `bun run registry check` — Strict JSONC syntax (no trailing commas, no duplicate keys, no unsafe integers/floats), cross-file references, JSON Pointer source authority, inheritance consistency, native-currency pricing & holiday schedules, bilingual `zh-CN`+`en` completeness, bitemporal history replay, and trust-policy scope.
6. `bun run compat:cchp` — Independent CCHP CPT compatibility audit (reports downstream gaps without blocking valid new public source concepts).
7. `bun test` — Unit and T01–T28 acceptance test suites.

---

## 4. Extending the Registry Without Editing Central Enums / 零枚举修改扩展

You **do not** need to edit TypeScript code, schemas, or central lists to add new entities, vocab terms, or icon variants:

- **New Lab / Org / Provider / Family / Model / Benchmark:**
  1. Run `bun run registry find <name>` to confirm it does not already exist under an alias or different namespace.
  2. Run `bun run registry new <kind>` to generate a minimal valid JSONC file in the right directory (`org/<ns>/<id>/org.jsonc`, `families/<ns>/<id>/family.jsonc`, `models/<ns>/<id>/model.jsonc`, etc.).
  3. Fill verified primary sources and bilingual `zh-CN` + `en` fields.
  4. Tooling discovers the new file automatically by path.
- **New Open Vocabulary Term (unit, modality, task, format, feature, protocol, trigger, charge key, metric):**
  - Add a single file under `vocab/<domain>/<ns>/<key>.jsonc` with `domain`, `key`, exact canonical `code`, bilingual `name` & `definition`, `examples`, and optional `parent`/`dimension`/`denominator`/`sources`.
  - No static enum edit is required. (If CCHP CPT v1 does not yet map the new unit/key, `bun run compat:cchp` logs a non-blocking delta rather than rejecting your contribution.)
- **New Icon Variant (e.g., `dark`, `wordmark`, `high-contrast`):**
  - Add `<entity>/icons/<variant>.jsonc` (and the `.svg` if redistribution allows, or a `recipe` if modification allows).
  - Run `bun run icons:build && bun run icons:check`. The pipeline discovers any variant filename automatically.

> Only when introducing a **brand-new schema field** or **new pricing/rule operator** should you open a code PR modifying `schemas/` and `rules/`, run `bun run schema && bun run fields:gen`, add positive/negative tests, and request maintainer review.

---

## 5. Minimal-Diff & Bilingual Checklist / 最小改动与双语要求

- **Touch only what changed:** Updating a CNY price must leave USD quotes, unrelated keys, and existing comments byte-for-byte intact.
- **Decimal strings only for money & multipliers:** Write `"0.3"` or `"1.25"`, never `0.3` or `1e-3`.
- **Both `zh-CN` and `en` are mandatory** for formal model descriptions (120–240 CJK chars / 70–140 EN words recommended). Follow the 7-item checklist in [.agents/skills/write-descriptions/SKILL.md](file:///home/ding/github/model-registry/.agents/skills/write-descriptions/SKILL.md). No prices, scores, availability, or hype words (`最新`/`SOTA`).
- **Never edit generated files by hand:** Do not manually edit `editor/*.schema.json`, `docs/fields/*.md`, or `generated/icons/**`.

---

## 6. Handling Missing or Conflicting Evidence / 缺失或冲突证据处理

**Never guess, extrapolate, or fill placeholders to make a check pass.**

| Situation | Required Action |
|---|---|
| Official release date not yet in press release/blog | Use the highest available primary source down to verified `official_social`; if none exists, mark pending / stop. Never guess from snapshot dates or third-party listings. |
| Feature not mentioned in new launch post | Omit the key so predecessor inheritance applies (or set `"unknown"` if contradictory). Never write `false` without explicit removal evidence. |
| Currency or regional tier has no public price (contact-sales only) | Record the model/offer and mark price undisclosed/contact-sales; **never** enter `"0"` or convert from another currency using FX rates. |
| Two primary sources conflict (e.g., old tariff vs new undated observation) | Scope the conflict narrowly, preserve both sources, mark the affected field disputed/pending, and open an issue or PR for maintainer adjudication. |
| Brand logo permissions are unclear | Record `redistribution: "pending"` and `modification: "pending"` in `<variant>.jsonc` **without** committing any `.svg` file. |
| Requested change crosses your authorization boundary | Do not direct-write; submit a Pull Request with full source citations and `bun run registry impact` output. |

---

## 7. Task-Specific Guides / 分任务指南

For step-by-step workflows, exact field pointers, and good/bad JSONC examples, use the 6 Agent Skills under `.agents/skills/`:

1. [manage-entities](file:///home/ding/github/model-registry/.agents/skills/manage-entities/SKILL.md) — Orgs, labs, providers, families, benchmarks, open vocabularies
2. [record-model](file:///home/ding/github/model-registry/.agents/skills/record-model/SKILL.md) — Models, snapshots, inheritance, capabilities, community derivatives
3. [maintain-offers](file:///home/ding/github/model-registry/.agents/skills/maintain-offers/SKILL.md) — Services, 5-axis channels, call-ID bindings, native multi-currency tariffs, schedules
4. [verify-events-and-results](file:///home/ding/github/model-registry/.agents/skills/verify-events-and-results/SKILL.md) — Lifecycle events & 3-tier benchmarks/leaderboards
5. [write-descriptions](file:///home/ding/github/model-registry/.agents/skills/write-descriptions/SKILL.md) — Original bilingual `zh-CN` + `en` descriptions & `descriptionBasis`
6. [manage-icons](file:///home/ding/github/model-registry/.agents/skills/manage-icons/SKILL.md) — SVG rights verification, manual originals, recipes, deterministic builds
