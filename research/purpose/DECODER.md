# Local generation of the outline

The compact path in this experiment makes the model **choose** the fields, operators and expressions. The request goes directly to the resident model. The browser planner and the demonstrations in the user interface are absent from both model arms. All examples sent to the model live in the [fixed instruction](../../examples/model/outline.txt). This path is optional and separate from all 40-utterance speech gates.

## Comparison plan

Use the existing [two](../generation/prompts.jsonl) [files](../generation/holdout.jsonl) of 20 free program requests, same order and [original tests](../generation/probe.js). These are developer-visible and frequently specify the logic explicitly. Retain every outcome, including game-like logic outside this language. The historical 41.3 s figure used older instructions, software and load. Do not divide one machine's median by the historical median and attribute the difference to the new language.

Also try the [eight additional requests](extra.jsonl) below. These are written by the developer after composing the first new model instruction and before inspecting either the model or planner on these sentences. They deliberately explore unfamiliar objects and a mixture of relationships. They are not held out from the researcher, not a random sample and cannot replace the main study. Start fresh each time. Hand-verify the following checks on the actual terminal programs. An unavailable, invalid or wrongly labeled program fails. Answering only one of two test inputs fails.

| ID | Required behavior |
| --- | --- |
| x01 | Yeast A with foam heights 11, 3 and B with 9 displays maxima A 11 and B 9. Appending B 17 must update B to 17. |
| x02 | Log repotting dates for two trees and add a later record for the first. Both latest tree-date associations must be visible. A full history suffices if the dates are explicit. |
| x03 | Record one bird sighting on runway A and two on B. Identify B as most frequent. Two more sightings on A change the leader. |
| x04 | Per-card ink consumption must be 0.5 mL for 4 mL over 8 cards and 0.25 mL for 6 mL over 24. A solution taking before and after volumes is also valid. |
| x05 | Aligned whole tiles on a 10 by 7 board with side 4 give 2, and 20 by 11 with side 3 give 18. Rounding total areas is incorrect. |
| x06 | At feeders F and G record wren at both and jay only at F. Identify wren as common. Recording jay at G must now show both as common. No counting repeated observations at F as another feeder. |
| x07 | Add two film rolls as pending and resolve just one. The other one must still be visible as pending. |
| x08 | Scale an area of 12 by a linear factor of 2 and 0.5 to get 48 and 3 respectively. A design taking sides 3 and 4 and computing area from the new sides also qualifies. |

For each request, use the same loaded local model, fixed-temperature decoding, grammar and VM validation. A full program and a compact attempt use different instructions and grammars. Alternate which mode goes first within each set. The compact arm goes to the full designer after an invalid outline or an explicit request for a more expressive language. An unsupported response stops. This is the same behavior as the optional server configuration. Include both attempts in the elapsed time. A terminal program must be successfully returned, including the end marker. Also record time to first control separately. Exclude startup, browser rendering, network, speech recognition and the time to run checks. Keep both medians and behavior counts, count missing results and report paired timing on mutually successful cases. Compare against what the browser planner can do on these texts with no model, using only functional outcomes. Do not collapse the two sets into one rate.

## Reproduction

The [first paired results](DECODER-RESULTS.md) show how often a short answer caused another generation. On the original 20 tasks only one draft finished on the first attempt. Both routes passed the same 13 tasks. Median elapsed time increased from 12.84 to 20.10 seconds. For the eight additional goals the corresponding figures were 1/8 and 21.79 to 32.72 seconds. We kept the failures and tried [binding names where they are used](IMPLICIT.md) in a separate experiment.

The collector needs Node 22 or newer and [a local inference environment](../../docs/model.md). Use your own local GGUF file matching the filename and digest in the raw header. The replay checks work without a model.

```sh
export GENLET_PYTHON=/path/to/venv/bin/python
export GENLET_THREADS=3 GENLET_GREEDY_CHECK=1
export OMP_NUM_THREADS=3 OPENBLAS_NUM_THREADS=1
unset GENLET_GPU_LAYERS GENLET_PREFIX_CACHE
# For full-attention Qwen3 CPU only, optionally prime a private prefix cache.
# export GENLET_PREFIX_CACHE="$HOME/.cache/daero-benchmark"
export GENLET_OUTLINE=implicit
out=$(mktemp -d)
for group in classic extra; do
  node research/purpose/decoder.js "$MODEL" "$out/study-$group.jsonl" "$group"
done
node research/purpose/decoder-report.js "$out/study"
```

Use `GENLET_OUTLINE=1` for the initial declared-field outline, `implicit` for fields declared at their first use, or `adaptive` for an actual run of the optional selector. Older arms used the generation sources from the revisions documented with the results. Use a separate output prefix for each combination of model and mode. A new run at the current revision can differ. After an interruption keep the same output and set `GENLET_RESUME=1` to continue with the first unrecorded pair. Reuse requires identical collector settings and complete paired rows.

The first JSONL record contains the model hash, request hash, source hashes, environment, inference settings and startup measurements. Each subsequent record preserves both raw streams and their terminal outcomes. A restart is attached to the first pair of the new session. The auditor regenerates each prefix from the recorded output, compares its digest, instantiates the final program and runs the original interaction test. The browser-planner column uses the spec saved at experiment time.

To audit an already published pair without a GGUF, use e.g.

```sh
node research/purpose/decoder-report.js research/results/purpose/bind4 --check
```
