---
name: write-descriptions
description: Author and maintain mandatory original bilingual (zh-CN and en) descriptions for models, families, orgs, providers, and benchmarks following the 7-item editorial checklist and descriptionBasis fingerprint tracking in CCH-HQ/model-registry.
---

# Write Descriptions (`write-descriptions`)

Use this skill to draft, update, or re-review original Simplified Chinese (`zh-CN`) and English (`en`) descriptions backed strictly by structured fields and primary sources.

## Trigger Conditions

Activate this skill whenever you need to:
- Write initial `description["zh-CN"]` and `description.en` for a new formal model, family, org, provider, or benchmark.
- Re-review and update descriptions after `bun run registry impact` reports `descriptionBasis` drift (e.g., `contextWindow`, `maxOutputTokens`, `features`, or `inherits` changed value).
- Add a new optional locale alongside existing `zh-CN` and `en` copy.
- Edit prose for clarity, accuracy, or removal of banned terms.

## Pre-Flight Checklist

1. **Gather structured facts first**: Read the target record's verified `name`, `publisher`, `family`, `positioning`, `inherits`, `specs`, `features`, and primary source links. Never write from memory.
2. **Verify all 7 checklist items**:
   1. Official public name
   2. Publishing lab
   3. Product tier positioning (evidence-backed only: `旗舰`/`flagship`, `主力`/`workhorse`, `快速`/`fast`, `轻量`/`lightweight`)
   4. Predecessor relationship (when one exists; attribute snapshot-specific upgrades to the exact snapshot)
   5. Verified parameters & capabilities (modalities, context window, tools, thinking modes)
   6. Primary strengths & target tasks
   7. Generation-specific highlights
3. **Audit against forbidden content**: Confirm ZERO current prices, discounts, benchmark scores/rankings, current availability/rollout status, marketing hype, or time-sensitive superlatives (`最新`, `最先进`, `最强`, `SOTA`, `latest`, `state-of-the-art`).
4. **Check length targets**: Aim for **120–240 CJK characters** (`zh-CN`) and **70–140 English words** (`en`). Write idiomatic prose independently in each language from the same fact set — never commit unreviewed machine translations.
5. **Confirm CC0 originality**: Descriptions are dedicated under [CC0 1.0](file:///home/ding/github/model-registry/LICENSE-DATA). Write original text; do not copy-paste vendor marketing copy verbatim.

## Step-by-Step Commands

```sh
# 1. Inspect the target entity and check whether structured facts changed
bun run registry find "<model-or-entity-name>"

# 2. Edit description["zh-CN"], description.en, and descriptionBasis in the target JSONC file
#    (keep both languages side-by-side inside the same object; preserve comments & untouched lines)

# 3. Verify descriptionBasis fingerprints and check for spec-value drift
bun run registry impact --base origin/main

# 4. Run bilingual completeness, banned-term, and fact-consistency checks
bun run registry check --changed

# 5. Run full repository verification before opening PR or direct write
bun run check
```

## Field References

- [docs/fields/model.md](file:///home/ding/github/model-registry/docs/fields/model.md) — `description` (`zh-CN` + `en` + optional locales) and `descriptionBasis`
- [docs/fields/family.md](file:///home/ding/github/model-registry/docs/fields/family.md) — Family bilingual summaries
- [docs/fields/org.md](file:///home/ding/github/model-registry/docs/fields/org.md) — Organization bilingual introductions
- [docs/fields/benchmark.md](file:///home/ding/github/model-registry/docs/fields/benchmark.md) — Benchmark bilingual descriptions
- [docs/fields/README.md](file:///home/ding/github/model-registry/docs/fields/README.md) — Full field index

## MUST / SHOULD / MUST NOT

| Level | Rule |
|---|---|
| **MUST** | Submit both `description["zh-CN"]` and `description.en` simultaneously for every formal model entry (hard-fail gate for both PRs and trusted-Agent direct writes). |
| **MUST** | Ground every technical claim in structured fields and primary sources, attributing subjective task positioning to the publishing lab. |
| **MUST** | Maintain `descriptionBasis` (fact paths, revision, and reviewed value fingerprints) and re-review **both** languages whenever a referenced value changes (`T21`). |
| **MUST** | Distinguish `parameters.total`, `parameters.activePerToken`, `contextWindow`, and `thinkingBudget` accurately without conflating them. |
| **MUST** | Attribute snapshot-specific upgrades (e.g., `1214` succeeding `1017`) strictly to that snapshot rather than generalizing to all earlier snapshots. |
| **SHOULD** | Keep `zh-CN` within **120–240 CJK characters** and `en` within **70–140 English words** (non-blocking editorial guidance). |
| **SHOULD** | Adjust narrative order naturally for first-generation models or undisclosed specs, recording the editorial reason in metadata rather than padding prose with `"unknown"`. |
| **SHOULD** | Leave model descriptions untouched when making price-only updates. |
| **MUST NOT** | Include prices, discounts, benchmark scores, rankings, availability/rollout status, marketing slogans, or time-sensitive superlatives (`最新`, `最先进`, `最强`, `SOTA`). |
| **MUST NOT** | Leave either `zh-CN` or `en` missing, blank, copied as placeholder text, or filled with an unreviewed machine translation. |
| **MUST NOT** | Copy copyrighted vendor blurbs verbatim or translate official product names, API IDs, or exact citations unnecessarily. |

## References & Examples

- Detailed checklist, `DeepSeek-V4.1-Flash` §7.2 style reference, warning vs hard-fail matrix: [references/rules.md](file:///home/ding/github/model-registry/.agents/skills/write-descriptions/references/rules.md)
- Valid JSONC example (featuring §7.2 `DeepSeek-V4.1-Flash` bilingual style reference): [examples/good.jsonc](file:///home/ding/github/model-registry/.agents/skills/write-descriptions/examples/good.jsonc)
- Anti-pattern example (annotated hard-fail & warning violations): [examples/bad.jsonc](file:///home/ding/github/model-registry/.agents/skills/write-descriptions/examples/bad.jsonc)

## Missing-Evidence Exit Protocol

When specs or lineage are undisclosed or unverified:
1. **Undisclosed parameters or first-generation model**: Omit the undisclosed detail cleanly from prose (never fill prose with `"未知"` / `"unknown"`) and record why the checklist item does not apply in editorial metadata.
2. **Spec value changed in structured fields (`T21`)**: Do **NOT** bump `descriptionBasis` blindly; re-read both `zh-CN` and `en`, update any stale number/capability, or explicitly confirm unchanged prose only if the change truly does not affect the copy.
3. **Insufficient primary evidence to describe the model accurately**: **STOP** — wait for primary release documentation rather than guessing capabilities from model names or training memory.
