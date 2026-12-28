# Can a browser learn an editable calculator from a Korean word problem?

[Source and license](DMATH-LICENSE) · [Behavior checker](check.js) · [Training filter](source.js) · [Other goals](../purpose/RESULTS.md)

The experiment asks a narrower question than general app generation. Given a short story containing quantities, can a small learner produce the correct computation on the first try, and run it as an app whose inputs can be changed? Nobody specifies control names or event handlers. Some word problems explicitly name arithmetic operations. This benchmark cannot measure open-ended UI quality or generalization to everyday goals.

## Commitments before opening the test file

1. Use the published Korean questions from [Jiwoo Kim and collaborators, DMath](https://github.com/JiwooKimAR/dmath/tree/149a7403619ac1bd6ed10f50694ad82699d5cc03), [EMNLP 2023](https://aclanthology.org/2023.emnlp-main.927/). Their repository describes 43 human authors. Pin the Git blobs for both splits. Train on the official training file only. Never import, evaluate or run solution code from either file.
2. Qualify a row with [admit](source.js). A Korean story of at most 155 UTF-16 units must contain two to six distinct positive integers, each written with one to five ASCII digits and no leading zero. Exclude signs, percentages and adjacent decimal or comma-separated digits as specified in the code. The provided Korean postfix solution must use each of those literals exactly once, contain only binary addition, subtraction, multiplication and division, and agree exactly with the decimal answer using rational arithmetic. All categories are eligible. Report both the original size and the admitted size. This tests a read-once arithmetic subset.
3. For the primary external result, remove any test question whose lowercase NFC text, retaining letters and replacing digit sequences with a single marker, matches **any** training question. Keep only the first occurrence of each such key in test file order. Publish counts, all eligible outcomes including duplicates, and separate results for familiar and unseen algebraic structures. The structural key expands rational polynomials over input positions. Different object names alone do not make a new structure.
4. Freeze model bytes, decoder, demo, comparison and checks in a public Git revision before retrieving the test file. The inference code sees only the current request and the fixed model. No task ID, answer, category, other test examples or preferred output reaches the solver. Keep every failure. Label any later runs on these questions as retests.
5. Compare three first choices on the same text. The regular Daero planner receives the unmodified goal. The retrieval control uses the closest training question of the same arity by cosine similarity of character trigram counts on the masked text, with first training occurrence breaking ties. It transfers only that expression's positions. The learned model scores joins of quantity pairs, then searches over trees. The latter two use the same compiler. No generative service or retry. Report top-three coverage separately. It gives no credit to the automatically selected app.
6. [Grade](check.js) an actual machine. It must expose exactly the correct editable numbers and one numeric result, initially and after two separate changes per input plus two joint edits. Values identify the controls, independent of order. Require error at most `1e-8 × max(1, |expected|)`. The reference chooses the first finite edit in a fixed sequence before inspecting a prediction. For emitted expressions, verify algebraic identity separately by cross-multiplying sparse polynomials. The primary learned accuracy requires both behavior and identity. Report a common behavior-only comparison for all approaches. The model's target is at least 70% of distinct novel questions and a warm p95 below 50 ms for local generation, compilation and machine creation. Measure 5 passes in alternating order after a warm pass, include misses, use nearest-rank percentiles. Report device and runtime. Keep model loading and rendering separate.
7. For a separate speech probe, take up to 40 primary questions of at most 74 UTF-16 units in ascending SHA-256 order of `daero-voice-v1:` followed by the test ID. A shortage reduces the denominator. Use alternating Supertonic 2 voices F1 and M1 and seeds starting at 28101. Expand written numbers to Korean for synthesis without reading solutions. Run the same fixed solver in Chromium on an offline, real-time stream. Include speech recognition and rendering. Track usable by audio end, +250 ms and +2 s as well as the final state. Late and incorrect predictions count as misses. The targets are 50% by +250 ms and 80% by +2 s. Compare with typed input on the identical subset and report recognition errors. This is a synthetic test distinct from the [purpose study](../purpose/VALIDATION.md). A rounded number spoken by a synthesizer, a pause or a recognition error remains part of the measured path.

## Development evidence

The repository was developed using only the official training file (SHA-256 `8c18e591d4e81072107887c1297dcc5971757e548b7d79069e28f01ac85703d8`). 1,025 of 7,943 rows passed the filter. Hashing a masked sentence puts related numeric variants on the same side. This gave 800 training examples and 225 development examples. The training target is the operation joining two quantities, following the [monotonic expression trees of Roy and Roth, EMNLP 2015](https://aclanthology.org/D15-1202/).

During development, character features alone reconstructed the reference pair labels on 142/225. A soft penalty for nonpositive or fractional intermediate values improved that to 147. The training split contains only 15 fractional and five negative final answers out of 800. We added case markers and verb inflections as features and examined failures. We varied frequency cutoffs and 8-bit pruning thresholds on the same development items. The selected compressed model reconstructs the relations in 168/225 first choices and 199/225 top threes. These figures are for model selection. A correct relation is only one part of the external app test.

For the frozen model, refit once on all 1,025 qualified training rows. It holds 5,838 sparse feature rows and occupies 58,392 bytes (SHA-256 `9c75f8cd5dc0dfff8f62f3a503702e301ff6c46e4b94c03fc52d885d3dc3527e`). Positive-integer preferences affect the initial choice only. User edits can produce valid zero, fractional and negative results. A zero divisor makes the generated result unavailable until the divisor is corrected.

## Training

Use Node 22 or newer. Put the pinned repository's `dataset/train.json` in a local directory and pass that directory as the argument. Training and checking need no GPU or ML dependency.

```sh
node research/math/train.js "$DATA" --dev
node research/math/train.js "$DATA" --check
```

To regenerate the weights use `--write` instead of `--check`. [The original MIT notice](DMATH-LICENSE) accompanies the model and any redistributed examples. The rest of the project uses the [Daero license](../../LICENSE).

## Execution details fixed before the external run

- In the first arm, keep the first planner response. Require one app. A legacy calculator is eligible through its actual formula parser. A standalone bill splitter uses the same bounded, whole-won rule as the built-in control. A list or a counter cannot pass a multi-operand arithmetic problem.
- In the second arm the search index uses masked training texts, assigned numeric positions and their arithmetic expressions. All three arms run in the same Node process. Rotate arm order, and reverse row order on alternating passes. Build the learned candidates and their machines as in the demo. Use the first for credit even if a later one works. The primary time pools all five latency observations for every primary question. The optional cue split is a lexical diagnostic defined in [selection.js](selection.js). It does not classify the writer's intent or determine correctness.
- For a separate UI check, open the released HTML offline in Chromium, warm it once on an unrelated example and enter every primary request in order. Record the time to an initialized app and two animation frame callbacks. Capture the exposed values, program and answer. On both text and speech runs, exercise the DOM with two changes per input and two joint edits. Undefined reference points do not count toward the display checks. The independent VM checks still require the full set of well-defined probes.
- Synthesize the 40 sampled prompts using the public [TTS frontend](speech.js) with the [existing generator](../generation/speech.py). The same module has a separate, fallible routine for numbers spelled out by a recognizer. In a development check it recovered the values from 218/225 directly spelled strings. Speech can lose entire quantities. The local browser launcher uses streaming and batch Korean Zipformer with early and tail proposals. It never asks a remote service for text or the next equation.
- Align time zero with the earlier of the decoded audio buffer's duration and its browser end event, measured from the start of audio playback. Keep only the uninterrupted suffix of the correct terminal source with working controls and correct initial display. Every successful spoken trial must also pass the live edits and independent arithmetic checks. In case of an infrastructure interruption, only a verified prefix of complete recorded speech trials can be resumed. Preserve recognizer failures. No cherry-picking across repetitions.
- Store the original question, arithmetic tokens, categories and the output of each method on all qualifying rows under the original [MIT notice](DMATH-LICENSE). The official split remains on the authors' repository. Default replays verify the submitted controls and the local model. With a local copy of both pinned files, repeat the original filtering, assignment, planner and retrieval checks as well.

## Run the comparison

Start from the study revision. Install dependencies with `npm ci` and provide both pinned files in `DATA`. Use a fresh output directory. Chromium, Korean ASR, FFmpeg and Supertonic are needed for the browser and voice parts. See the [model setup](../README.md#regenerate-the-synthetic-traces) and [microphone launcher](README.md). The folder named by `MODELS` contains `zip-stream`, `zip-batch` and `supertonic-2`. Set `PYTHON` to the interpreter with those packages. For a development-only comparison, replace `--test` with `--dev` and use only the typed report. This refits the development model.

```sh
out=$(mktemp -d)
export PYTHON MODELS
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=3 HF_HUB_OFFLINE=1
npm run math
node research/math/train.js "$DATA" --check
node research/math/measure.js "$DATA" --test "$out/dmath"
node research/math/report.js --typed --data="$DATA" --prefix="$out/dmath"
node research/math/screen.js "$out/dmath-typed.jsonl" "$out/dmath-screen.jsonl"
"$PYTHON" research/generation/speech.py --models "$MODELS" --field --everyday --study "$out/dmath-speech.jsonl" --audio "$out/wav"
node research/math/listen.js "$out/dmath-speech.jsonl" "$out/wav" "$out/dmath-voice.jsonl"
git rev-parse HEAD > "$out/math.rev"
node research/math/report.js --prefix="$out/dmath" --data="$DATA" --rev="$out/math.rev"
```
