---
name: record-model
description: Register new public AI models, internal weight/date snapshots, pinned predecessor capability inheritance, explicit feature overrides, and traceable community derivative models in CCH-HQ/model-registry.
---

# Record Model (`record-model`)

Use this skill to create or update public model entries (`models/<ns>/<id>/model.jsonc`) and internal snapshots (`models/<ns>/<id>/snapshots/<key>.jsonc`) with verified release evidence, honest capability inheritance, and mandatory bilingual descriptions.

## Trigger Conditions

Activate this skill whenever you need to:
- Add a newly announced public AI model (LLM, multimodal, reasoning, image, video, audio, ASR, TTS, embedding, rerank, OCR, music, moderation, search, 3D, etc.).
- Add a fixed-date or weight-revision snapshot belonging to an existing public model.
- Update capability flags, parameter behavior (`effective`/`ignored`/`rejected`/`remapped`), token/media limits, or predecessor inheritance after checking official API docs.
- Record a community derivative model (quantization, fine-tune, merge, distillation) with an independent publisher and model card.

## Pre-Flight Checklist

1. **Public model vs. snapshot check**: Run `bun run registry find <model-name>`. If the vendor only updated weights or released a fixed date revision of an existing product (e.g., `1214` succeeding `1017`), create a **snapshot** under the existing model — **NEVER** create a duplicate public model.
2. **Confirm primary family & publisher**: Ensure `org:<ns>/<id>` and `family:<ns>/<id>` already exist (otherwise use `manage-entities` first).
3. **Verify release evidence tier**: Rank available primary sources strictly by the 5-level hierarchy: `press_release > official_blog > api_changelog > model_card > official_social`.
4. **Check predecessor revision**: If the model has an explicit predecessor, pin `inherits: { from: "model:<ns>/<id>", revision: "<rev>" }`. Never guess a predecessor purely from string similarity.
5. **Prepare bilingual copy**: New formal models **MUST** ship with both `description["zh-CN"]` and `description.en` (see `write-descriptions` skill).

## Step-by-Step Commands

```sh
# 1. Deduplicate existing models, snapshots, and aliases
bun run registry find "<model-name>"

# 2. Scaffold a new public model OR snapshot
bun run registry new model --ns <ns> --id <id>
# or for a fixed snapshot under an existing model:
bun run registry new snapshot --model model:<ns>/<id> --key <snapshot-key>

# 3. Edit ONLY the target JSONC file:
#    - Fill official public name, single primary family, release date + evidence
#    - Pin predecessor `inherits: { from, revision }` if applicable
#    - Omit unmentioned inherited features; use explicit `false` ONLY with removal proof
#    - Add original zh-CN + en descriptions and `descriptionBasis`

# 4. Preview inheritance expansion, family pointer shifts, descriptionBasis drift, and history
bun run registry impact --base origin/main

# 5. Validate changed files and cross-file references
bun run registry check --changed

# 6. Run full verification suite
bun run check
```

## Field References

- [docs/fields/model.md](file:///home/ding/github/model-registry/docs/fields/model.md) — Public model specs, `inherits`, `features`, `derivedFrom`, `description`, `descriptionBasis`
- [docs/fields/snapshot.md](file:///home/ding/github/model-registry/docs/fields/snapshot.md) — Internal fixed-date/weight snapshots
- [docs/fields/source.md](file:///home/ding/github/model-registry/docs/fields/source.md) — Reusable primary sources & evidence locators
- [docs/fields/README.md](file:///home/ding/github/model-registry/docs/fields/README.md) — Full field index

## MUST / SHOULD / MUST NOT

| Level | Rule |
|---|---|
| **MUST** | Create exactly one `model.jsonc` per official public product model; attach fixed revisions as `snapshots/<key>.jsonc`. |
| **MUST** | Pin predecessor inheritance with an explicit immutable `revision` (`inherits: { from, revision }`). |
| **MUST** | Preserve original release-date precision (`YYYY-MM-DD` or ISO-8601 with offset) from the highest-priority primary source. |
| **MUST** | Record `derivedFrom[]`, independent author, model card URL, weights link, and license for community derivative models. |
| **MUST** | Submit complete original `zh-CN` and `en` descriptions simultaneously for every formal model record. |
| **SHOULD** | Verify press-release capability assumptions against official API docs and promote `inherited` items to `direct` once confirmed. |
| **SHOULD** | Record non-text models (embedding, image, video, audio) using task-appropriate spec groups (dimensions, resolution, duration, FPS) rather than text token limits. |
| **MUST NOT** | Turn capabilities unmentioned in a launch announcement into `false` (omit to inherit, or set `"unknown"` if contradictory). |
| **MUST NOT** | Derive `contextWindow`, `maxInputTokens`, and `maxOutputTokens` from one another by arithmetic. |
| **MUST NOT** | Copy a cloud reseller's slug as `model.name`, infer release dates from snapshot suffixes, or mark `ignored` parameters as `rejected`. |
| **MUST NOT** | Admit a community derivative as verified when it lacks a model card or traceable base model (T25). |

## References & Examples

- Detailed rules & inheritance matrix: [references/rules.md](file:///home/ding/github/model-registry/.agents/skills/record-model/references/rules.md)
- Valid JSONC example: [examples/good.jsonc](file:///home/ding/github/model-registry/.agents/skills/record-model/examples/good.jsonc)
- Anti-pattern example (annotated failures): [examples/bad.jsonc](file:///home/ding/github/model-registry/.agents/skills/record-model/examples/bad.jsonc)

## Missing-Evidence Exit Protocol

When official specs or release evidence are incomplete:
1. **Unmentioned feature in launch post**: Omit the key so pinned predecessor inheritance applies (tooling automatically emits a doc-review task). Never write `false` without explicit removal proof.
2. **Contradictory feature claims**: Set the feature explicitly to `"unknown"` with a comment and source pointer explaining the conflict.
3. **Undisclosed numeric spec** (e.g., parameter count, `maxInputTokens`, `knowledgeCutoff`): Omit or mark undisclosed — **NEVER** enter `0`, copy from another model, or infer `maxInputTokens = contextWindow - maxOutputTokens`.
4. **No primary release source at all** (not even verified `official_social`), or **community derivative missing model card / traceable base**: **STOP** and record in pending coverage/PR notes instead of committing unverified formal records.
