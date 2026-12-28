# Goal decomposition experiment

Freeze training, weights, browser program, thresholds and harness in Git before asking any author for a test goal. Use the same original HTML from Daero ef913a2, the pointer Transformer from aa69497, and the new graph planner. No deployment to main or Pages. Keep failures.

## Two separate blind sets

* Open. Two separate AI authors with no history, repository, examples, categories or knowledge of this project each write 12 Korean goals for a small interactive phone app. Users express a compound real-life need with interdependent requirements. Use manual input only, no service or device dependencies. One or two sentences, no UI or programming instructions. Authors supply independent criteria and changed-value tests. Keep all 24.
* Composition. Another independent author writes 12 Korean goals under the same restrictions except that each must call for a prescribed pair of capabilities in a realistic situation. The author gets plain-language constraints only. Do not show sample inputs or the actual grammar. These are **targeted** tests, separate from open generalization. Exclude the following pairs everywhere in both training and development generators, also inside larger graphs.

| ID | Withheld pair |
| --- | --- |
| H01 | unique + pending |
| H02 | draw + count |
| H03 | groupBy + upper |
| H04 | product + balance |
| H05 | lower + mean |
| H06 | groupBy + done |
| H07 | period + balance |
| H08 | leadTwo + turn |
| H09 | nonnegative + history |
| H10 | phase + progress |
| H11 | discount + share |
| H12 | markup + capacity |

Commit prompts and tests before opening the builds to those inputs. Never retune on these sets. Check normalized overlap against the training corpus and the tracked text at the freeze. This study uses synthetic requests and is not representative of all people or tasks.

## Scoring

Only send the goal text. Score first submissions. Require changed-data interaction in the browser or bounded VM for all essential behaviors. Reject incomplete, ambiguous or unverified results. A chosen graph counts toward neural success only if the actual program matches the network's compiled output. No credit for fallback. Inspect successful graphs against *all* generated training targets. Both the structure (state and event/guard/data dependencies) and a coarser logic signature (operations, conditions and effects) must be unseen. Ignore names, constants, display order, purely cosmetic variation and implicit defaults. Check generated code as well as target labels to catch aliases. Report partial and unsupported effects. Known primitives can combine in new ways. This does not measure invention of new primitives.

## Latency and layout

Use the previous same-browser protocol for all arms, 2 visits per request per arm, fresh document, rotate and reverse. Include incorrect responses, report page setup separately, elapsed time from input to second animation frame and synchronous time. Primary time gate on the open set versus ef913a2 is no more than +5 ms at the median and +10 ms at nearest-rank p95. Require identical inline CSS, no page errors and no document overflow at 360 or 1280 px. Report supplementary timings separately. No inference about microphone latency or subjective visual quality.

### Frozen integration

Graph HTML SHA-256 `805f22cca37fea1030b3c8ede56428273b1a585e050bf1b92091ed9fa64dc556`, weight module `d5fecda279b39286d1a313f48e657b8bd1a2e239cdac4b4766727f9c4bac11c9`. The planner uses a minimum of 0.72 for both base state and main action, 0.5 for other features and 0.55 for literal binding. Conflicting slots compete within a type. Guarded or unrecognized inputs fall back to the existing planner. Initialization makes three network calls and exercises the fallback on a development goal. No prediction is retained from those calls. The graph model has no access to any request corpus at runtime.
