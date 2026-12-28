# Daero · parallel wiring experiment

## Question

Can an encoder and parallel decoder trained from scratch choose operation occurrences, data dependencies, numeric locations, scopes, field roles and actions for a local interactive program? Keep the existing bounded VM, style sheet and renderer. This is an opt-in research build on its own branch. Do not update the production demo, Pages or package.

## Comparisons and prior commitments

Compare the unmodified archived baseline (ef913a2), decomposition build (209e6fa) and wiring build on the same new prompts. The previous 24 open and 12 held questions are public development material only. Compare products including fallback and also credit the new model separately, only for direct network outputs identical to the compiled proposals. Record changes to the proposed design and actual parameter count. Training, model, compiler and fallback differ, so this cannot isolate a causal effect of one layer.

Freeze weights, integration, decoding policy, test harness and training code before independent AI authors write any new question or criteria. They see neither repository nor model predictions. Commit prompts before replay and do not retune. Compare full normalized prompt overlap with generated training and development corpora and pre-freeze text. Use only goal text as input.

* Open set. Two independent authors write 8 original everyday compound Korean goals each, no skill list. One or two sentences of intent per goal with at least two interdependent requirements, manual input, no external service. No UI and programming instructions. Include expected behavior with changed inputs separately. Keep every goal including unsupported requests.
* Targeted set. An independent writer gets the following eight requirements without vocabulary or training examples. One fresh Korean goal per requirement. This measures controlled composition separately from unprompted coverage.

| ID | Withheld together in every training and development graph |
|---|---|
| T01 | per-entry maximum credit (lo) and arithmetic mean |
| T02 | inclusive lower cutoff (ge) and maximum |
| T03 | multiplication and minimum across records |
| T04 | percent discount and equal division |
| T05 | per-entry guaranteed minimum (hi) and grouping |
| T06 | subtraction and arithmetic mean |
| T07 | strict lower cutoff (gt) and count |
| T08 | percentage increase and whole-number capacity (floorDiv) |

For each pair, check both primitives occur individually, reject co-occurrence anywhere in the same target. Audit activated neural programs against canonical connected graphs including data edges and against operation/scope sets ignoring slot numbers, input names and literals. Check compiled behavior signatures including VM lowering aliases where feasible. Treat novelty as a property of the submitted app, never as evidence that it was correct. Use an argument-perturbation control on development data to check whether pointers matter.

## Outcomes

Primary quality outcome is first-response full behavior on the open set. Report the targeted result separately. A new correct app needs all essential behaviors including a changed-value interaction in the VM or UI, along with evidence of new structure and logic for a novelty claim. Retain rejections, ambiguous or unverified cases as failures. Audit using recorded first outputs. No author test expectations in selection. Include cases passed by fallback or lost relative to earlier systems. Go to wider testing only if open successes improve, there is direct new-structure success and speed and layout gates hold. Small artificial samples cannot establish general performance.

Use paired two-visit browser timing, rotating and reversing the three arms. Report cold setup, synchronous submit, input to second frame including failures, median and nearest-rank p95. Gate the new open result against the decomposition build in the same run at +5 ms median and +10 ms p95. Require identical CSS, no browser errors and no document overflow at 360 and 1280 px. Do not infer speech latency or perceived design quality. Use CPU only and bound training to development trials before the freeze.
