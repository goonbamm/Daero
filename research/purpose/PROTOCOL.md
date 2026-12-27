# Daero v0.7 · Spoken goals

Pre-implementation plan. The product baseline is `ba62183`. Run the browser planner without an optional text generation server in both conditions. Keep the existing everyday set separate.

## What this can measure

Can a Korean speaker state an intended outcome and immediately operate a local app that carries it out? Known capabilities include records, time, arithmetic, comparison and allocation. A new combination or utterance need not imply an entirely new operation. This is a controlled generalization test within a published range of tasks. It is not a sample of arbitrary users, a test of native speech in noise, or evidence for arbitrary software synthesis.

The implementer wrote the task families and the behavioral tests. [81 possible briefs](briefs.json) occupy 40 strata. The two tests share strata, never a selected brief. [Sampling](draw.py) takes two distinct variants from each stratum and separately shuffles the test order. In each set the distribution is 6 calculations, 7 journals, 7 schedules, 7 management tasks, 7 comparisons and 6 decisions. The second 40 cannot replace the first 40. In particular, no substitution for failed prompts, ASR errors or a low-scoring field.

The selected variants, order, synthesis voices, seeds and final wording are withheld from development. An independent local language model with no access to Daero, its training data or its outputs supplies the spoken utterances. It receives only a generic brief and style guidance. Run the writer and commit to the corpus before changing production or training code. This is blind wording and assignment within known tasks, not an external human study. A second independent wording is reserved for replication. If the primary test is opened and used for development, later results on that set must be identified as retests and the second set run once after any changes are frozen. Always retain the first runs intact.

| Frozen file | SHA-256 |
| --- | --- |
| briefs.json | `e10a79c31b40c245deee14c96bc8d9d8334a242c9f03be12de17ae934af8e34e` |
| first.briefs | `c20d2633a62b30e1e5af389d0c8623f2199f942e70bc279acb882130f64bb421` |
| second.briefs | `9ceb3931d9e58a648655e9341c1c1cb09c34e269604ee465cc14fc16b43191a6` |
| seed | `ddccf5a888538f16cfa34d273fae76ef31f5f327ac72bfdb280b7a2d53d3febf` |

## Behaviors

Use only visible, enabled controls in the live surface. Require results with the right semantic roles. Report hand-review exclusions separately from the mechanical result. A bad question remains in the denominator. No beneficial manual corrections to automatic failures. Do not pass a displayed title, empty form, static example, confirmation or chat response.

- Calculations must use independent inputs with appropriate labels, units, rounding and the same output across three changed sets of values. Tolerance is the larger of 0.006 and 0.2% of the expected magnitude.
- Journal entries must survive subsequent additions. Verify values associated with their dates where dates matter. Test any requested aggregate after further edits. Check a sequence where mean, sum, extrema and last change differ.
- For schedules, insert events out of order and verify the ordering or requested relationship. Check conflicts with separate events on the same day and on a different day. For a countdown, change dates across a month boundary. Verify attributes of assigned or attended events together.
- Management requires observable changes to the relevant state. Examples include independent balances on two items, resolving one of two unrelated tasks, preventing a duplicate without blocking the next day, and changing a participant's net balance. Verify the association of possibly confusable roles.
- Comparisons must identify the correct winner after multiple entries. For grouped measures a new observation changes the answer. For quantity-normalized prices, price alone gives the wrong answer.
- Decisions must implement the requested rule. Exercise votes with a lead change, a full rotation, participant draws, two rounds of disjoint pairings, or a constrained choice in which a naive rank gets the wrong answer. For thresholds place values on both sides of the cutoff.
- Verify the original 16 through the unmodified v0.6 behavioral and numeric role tests.

## Timing and gates

Supertonic 2 at 1.05×, six steps, 16 kHz mono WAVs, trailing samples below the existing reference threshold trimmed. Use all four voices F3, M3, F5 and M5 ten times each per set. Both builds receive identical bytes in real time in Chromium through Web Audio and the microphone path, Korean streaming Zipformer, batch review, early, tail, words and local Whisper fallback. No preloaded transcript, completion hint, goal id, WAV duration or expected answer supplied to program generation. A fresh page for each utterance, in file order. Record the browser version, speech settings, utterance hashes, stream, attempts and final surface. Use fixed code snapshots. Record timeouts and errors as failures. Also report typed controls for diagnosis, separately from the audio scores.

After two animation frames, time the completion of **all** required scripted edits. Measure relative to the earlier of trimmed WAV duration and playback end callback. Negative means a fulfilled action before the end of speech. Preserve the result and inputs across later ASR revisions. Losing them invalidates the time and requires a fresh success. A false start cannot make a later correction fast. This measures scripted operation, not human reaction time.

1. At least **20/40** successes at or before +250 ms from speech end.
2. At least **32/40** successes at or before +2,000 ms, including the earlier successes.
3. At least **15/16** on the existing everyday set at or before +250 ms.
4. No lookup, training or code keyed to a held-out example. Check coverage by reviewing program composition, training/data boundaries, and independent perturbations.
5. Preserve the v0.6 SDK. Run the unchanged regression suite, verify the public entry points and type declarations and install from the package tarball.

Report failures and residual limitations even on a passing run. Keep pre-inspection and post-inspection results separate. Scope and thresholds are fixed across attempts.

## Wording policy, before the first test

The local writer is [write_cases.py](write_cases.py) using llama-cpp-python 0.3.38 and unsloth/Qwen3-4B-Instruct-2507-GGUF, Q4_K_M, SHA-256 `3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597`. It writes one Korean request per brief. During pilot authoring it sometimes dropped a critical word (e.g. an average became a total), added arbitrary prices or produced a solution instead of a question. The script therefore restricts form, checks a short list of semantic contrasts against the original brief and allows up to four attempts under the same brief. These constraints bias the language distribution and are published. No filtering by recognition quality or application behavior. Keep the full writing trail and count unresolved wording errors in the denominator. The replication uses the same local writer in new contexts. All evaluation uses the literal files committed by hash, independent of any variation in local model output when regenerating the study.

## Additional open-ended check

To probe the limitation of knowing the strata, [open.py](open.py) supplies just 12 everyday settings to the local writer. It never receives briefs, scorer roles, expected operations, planner code or examples. Keep every first output. Freeze the script before development and leave the outputs unopened through initial implementation. With the frozen candidate, record every text plan **before** assessing it. Manually specify observable actions for each request and run the checks against the original plan. Require at least two input states and a meaningful change in the requested result. Count a vague, ill-formed, unsupported, unsafe or external service request as a miss. Label this as exploratory, with post-hoc human judgment by the implementer, unpaired with the controlled timings. This set cannot affect the 40-request gate.

## Structural and compatibility diagnostics

- [Structure comparison](structure.js) strips labels, variable spellings, titles and scalar literals. Preserve data types, index positions, control flow, expression functions and operator order. Compare terminal programs that passed the behavior test to the same candidate's outputs on all [development utterances](development.jsonl). This is a conservative wording check in some cases and can count implementation differences as different structures in others. It is not a measure of semantic originality.
- [Package comparison](compatibility.js) packs the checkout, extracts it into a temporary consumer and checks that the old TypeScript client still compiles. Both current module declarations must be assignable to the previous entry points. Check legacy records from the v0.6 Git tree and compare execution outcomes including undo, reset and rejected operations. For programs calling random functions only check their initial views. A passing finite suite does not cover all possible consumers.
- The first baseline self-comparison returned 3 export paths, 19 JavaScript exports, 1,032 distinct serialized records, 1,014 prior programs and 7,518 machine observations. Direct language recognition is deliberately allowed to improve. No guarantee that every old natural-language sentence generates identical source.

## Development diagnostics

Before implementation, v0.6 produced a passing headless program on 22/81 developer-authored texts. On the corresponding [simulated development streams](../results/purpose/development.jsonl), 20/81 passed with the final streaming transcript and 19/81 with batch recognition. Even choosing the better of those transcripts with knowledge of the correct answer would only yield 21/81. A measured speech latency cannot be derived from these files. They use a tight CPU loop, no real-time playback, no browser, no edit migration and no recognition arbitration. Development used separate voices F1, M1, F4 and M4.

| Domain | Requests | Written | Stream final | Batch final | Either final |
| --- | ---: | ---: | ---: | ---: | ---: |
| Arithmetic | 13 | 8 | 6 | 7 | 7 |
| Journal | 14 | 1 | 1 | 1 | 1 |
| Schedule | 14 | 0 | 0 | 0 | 0 |
| Management | 14 | 5 | 5 | 5 | 5 |
| Comparison | 14 | 1 | 1 | 1 | 1 |
| Decision | 12 | 7 | 7 | 5 | 7 |

The command at commit `b268ace` is `node research/purpose/replay.js <path-to-development-transcripts>`. The command with the candidate implementation uses the same observations.

### Primary corpus sealed

The first 40 utterances were completed by the local model without access to development or scoring output. The SHA-256 of `first.jsonl` is `bf6bd328072dcddd1c2c8f1b73ebeca82f9cbd142e77b856ab0b7bdd49f4bd55`. The unedited model output trail `first.attempts` has SHA-256 `8c20455ae071799fc7d06c2f3c5b4c7242b17164577c08e3f9842e1487900c8d`. Neither set of sentences was inspected at this point. Reveal the literal files only after testing the frozen candidate.

### Open requests sealed

The 12 unconstrained requests in `open.jsonl` have SHA-256 `8c1d3c91da6c2a6e6594929677d87f8f0cfde196c9bb7327b8cdd1c01f181796`. The generator took the first completion in each setting with one CPU thread. No quality screen. Inspect only after the candidate's text plans are recorded.

The [open capture](open-plans.js) was run on production code identical to v0.6 before development. The complete output has SHA-256 `855de48664a219252ce706afab72e8ab0db66096f2466117e57fea534dbf24eb` and remains sealed alongside the exploratory prompts.

## Controlled recombination check

The public developer probe [combinations.js](combinations.js) crosses four observed quantities with sum or mean and the lowest or highest rank. All 16 requests also require that the same key on the same day cannot count twice. Repeated visits on different dates and other keys on the same day must still be accepted. The test uses 10 and 8 for one participant or place and 14 for another so changing the aggregate reverses the correct rank. v0.6 passed 0/16 in the headless interpreter. These are intentionally constructed tests available during development. They do not change the primary outcome or establish generalization to arbitrary prompts.

### Replication corpus sealed

The second 40 utterances have SHA-256 `1f952a464782ad85734978bfbe28fb83e7fc892bd58ac291107a193a44b36f7c`. The raw `second.attempts` file has SHA-256 `ba9213a249bbe90a9f3d5a1dea2e25e403497682d4c2643a2a149573e9318f56`. Before changing the planner, training or virtual machine, [verification](verify_seal.py) confirmed 57 and 54 completions respectively and both frozen draws. The automatic [auditor](audit.js) confirmed 80 distinct normalized wordings and 80 different brief variants. The sentences remain unopened. The [complete commitments](commitments.json) also include the independent open requests.

## First frozen candidate

The primary test uses `ded3d135c310dbb109242c7f48074ca8da41d88f`. Before exposing any test text, save the terminal development sources in development file order as an array in `design-v1.json` (SHA-256 `47b241b9e0555f6ea4eb077cb036e7ae5a464081442fa6faf0bb093c63ef615a`). The output over 12 unconstrained requests in `open-after.json` has SHA-256 `c5e9307c9d07ef9cf41c966d4699030b42c9c7fe27f2788b2390b5dc01017bd2`. The app and the local speech adapter in this commit are the first scored implementation. The compatibility probe passed all three entry points and 7,518 observations.

## Notebook transfer probe

The first exploratory study produced many requests requiring sensors or other information. A *separate* experiment asks the writer to imagine having only its own data and a paper notebook. This changes the distribution deliberately. Keep the first 12 results in full. [paper.py](paper.py) takes the first completion in 24 additional settings without providing tasks, roles, outputs, programs or examples. It runs with the same GGUF and two threads. Do not screen any completion by intent, language quality, data availability or model performance. Score requests as written. Use these as a secondary study on written Korean, without speech timing or a minimum score.

Freeze the application snapshot and the text before looking at the requests. Then publish a per-item behavioral rubric before looking at or generating test outputs. Require at least two input states, a meaningful change and correct association of roles. An open-ended request requiring data or expertise the application does not have is a miss. If the request requires more than a list, storing values alone cannot pass. Compare against v0.6 and keep any optional model experiments separate. The author of the rubric is also the developer. These exploratory observations cannot replace either 40-item study or estimate generalization to outside users.

The local writer completed all 24 notebook requests without retries. The prereveal SHA-256 for `paper.jsonl` is `cd97e956172d3c60e66522746055cfbc60b69ae379477f175a78d8aaa6d56c56`. No operation or task label was supplied. Keep its content unopened until the transfer candidate is frozen.

## Frozen replication and notebook candidate

Use `82fbfe665a81c224e39d917413c192bb62657606` for the first-set retest, independent replication, everyday regression and notebook probe. The same 81 terminal developer outputs in design-v2.json have SHA-256 `47b241b9e0555f6ea4eb077cb036e7ae5a464081442fa6faf0bb093c63ef615a`. At this point neither the 40 replication requests nor the 24 notebook requests have been read. The primary and first open study did influence these subsequent changes and both original results are retained. The same compatibility probe passed. The notebook rubric will be written after seeing those 24 requests and before executing either planner on them. Baseline replication artifacts remain unopened through completion of both runs.
