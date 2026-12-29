# Write Descriptions — Rule & Error Code Reference (规则与错误码参考)

Normative error-code catalog enforced by `rules/descriptions.ts` and `scripts/check-description.ts`.

## Description Validation Codes (`rules/descriptions.ts`)

| Code | Severity | Trigger | WHY It Exists | How to Fix |
| --- | --- | --- | --- | --- |
| `DESC_MISSING_LOCALE` | Error | `description` omits `zh-CN` or `en` | Registry is strictly bilingual; missing locales break UI/SDK consumers. | Author both `zh-CN` and `en` independently. |
| `DESC_EMPTY_LOCALE` | Error | Locale value is empty or whitespace | Empty descriptions defeat catalog discoverability. | Provide factual, complete prose in both locales. |
| `DESC_IDENTICAL_BILINGUAL` | Error | `zh-CN` and `en` strings are identical | Catches copy-pasting English into `zh-CN` (or vice versa). | Write natural Chinese in `zh-CN` and natural English in `en`. |
| `DESC_PLACEHOLDER` | Error | Contains `TBD`, `TODO`, `TBA`, `coming soon`, `待补充`, `暂无`, `占位` | Prevents unfinished stub copy from landing in production. | Replace with verified entity facts before opening a PR. |
| `DESC_BANNED_SUPERLATIVE` | Error | Matches `最新`, `最先进`, `最强`, `全球第一`, `SOTA`, `state-of-the-art`, `latest`, `most advanced`, `best-in-class`, `world's best`, `#1` | Time-decaying hype becomes false upon the next release and breaks neutral tone. | Describe architectural role (`flagship`, `fast`, `reasoning`) instead of ranking hype. |
| `DESC_BANNED_PRICE` | Error | Matches `$`, `¥`, `€`, `£`, `元/次`, `CNY (0.03)`, `USD 1.5`, `/M tokens`, `per million tokens`, `限时折扣`, `半价优惠` | **Real MiniMax/Zhipu web-search audit bug**: live prices rot immediately inside text; tariffs belong strictly in `prices/*.jsonc` or `resource.quotes`. | Remove all currency amounts and discount phrases from `description`. |
| `DESC_BANNED_BENCHMARK` | Error | Matches `SWE-bench 92.4%`, `GPQA ...%`, `Elo 1402`, `scored 88%`, `ranked #1`, `排名第一`, `得分 90` | Scores belong in structured `results/**` with harness configs and snapshots. | Describe qualitative domain strengths (`coding`, `math`, `document analysis`) without quoting scores. |
| `DESC_BANNED_AVAILABILITY` | Error | Matches `现已上线`, `目前可用`, `即将上线`, `公测中`, `now available`, `available today`, `rolling out now`, `in open beta` | Rollout status changes continuously and is tracked by `stage` and `events/**`. | Use timeless framing (e.g., `预览阶段模型` / `preview-stage model`) tied to `stage`. |
| `DESC_LENGTH_ADVISORY` | Warning | Formal model `zh-CN` outside `120–240` non-whitespace chars, or `en` outside `70–140` words | Keeps catalog cards dense, scannable, and consistent across all models. | Tighten verbose copy or expand thin copy to hit the 7-point checklist within target bounds. |
| `DESC_BASIS_INCOMPLETE_LOCALES` | Error | `descriptionBasis` provided for only one of `zh-CN` / `en` | Drift detection must protect both locales equally. | Include matching `zh-CN` and `en` entries inside `descriptionBasis`. |
| `DESC_BASIS_PATH_MISSING` | Error | A JSON Pointer in `descriptionBasis.<locale>.factPaths` does not exist on the entity | Stale/typo pointers silently compute `__MISSING__` instead of pinning real specs. | Point every path in `factPaths` to an existing JSON Pointer on the model. |
| `DESC_BASIS_DRIFT` | Error | Stored `factFingerprint` disagrees with `computeFactFingerprint(model, factPaths)` | Alerts reviewers whenever `limits`, `features`, `stage`, or `architecture` changed without updating the prose. | Review and update `description` for the changed facts, then recompute via `scripts/check-description.ts <model.jsonc> --compute-basis`. |

## Fingerprint Computation Note

`computeFactFingerprint(entityData, factPaths)` sorts unique pointers lexicographically, canonicalizes keys recursively, serializes to compact JSON, and hashes with SHA-256 (`sha256:<64-hex>`). Always generate it with `scripts/check-description.ts --compute-basis` instead of hashing by hand.
