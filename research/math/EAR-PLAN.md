# Can we hear the quantities soon enough to use the app?

[Calculator](README.md) · [First study](PLAN.md) · [First results](RESULTS.md) · [DMath MIT notice](DMATH-LICENSE) · [Next questions](../results/math/ear-next.jsonl)

Following the first DMath run we knew the written questions, answers, and the first 40 audio results. The first live system heard the right quantities on 22/40, with a correct editable calculator on 16 by +250 ms and 17 by +2 seconds. We looked at its errors and tried other general speech decoders. These were exploratory tests. The new study tests a targeted intervention on this **arithmetic subset**. It does not establish that an arbitrary spoken goal will produce a working app.

## Two channels, one calculation

- The ordinary streaming Korean Zipformer still transcribes the microphone. A second Korean Zipformer encoder processes only the PCM that has arrived so far. A [small temporal network](ear.py) reads its output. Training with connectionist temporal classification (CTC) does not require word boundaries.
- Mark Korean syllables that encode a written quantity when generating [targets](acoustic-labels.js). The labels for the subject marker 이 and a spoken 2 are different. Preserve common nonnumeric syllables for the downstream relation model. Replace unrecognized spans with … and collapse canonical native or Sino-Korean number sequences to digits. No prompt matching, expected number of fields, reference formula or ID is passed to the model. The cues can drop or invent words and quantities. They are visibly labeled as an interpretation, with the ordinary transcript available separately.
- Use the [existing expression model](weights.bin) without changing it. Where the new head has a usable reading, generate from its cues. Otherwise keep the ordinary streaming text. Update drafts as more speech arrives. A new cue replaces the previous one immediately. Suppress ordinary partial replacements for up to 1.25 seconds after a usable cue. The final review always takes precedence. If it cannot supply a usable cue, return to ordinary words. User edits take priority and a user can choose the other reading. No user intervention earns credit.
- Prefix reviews start after 14 blocks of 80 ms. The numeric arm allows up to 36 scheduled reviews and six pause reviews. The initial schedule follows the ordinary one, with additional opportunities every nine blocks beyond block 134. Drop draft responses older than 12 blocks. Preview after two quiet blocks when possible. When speech resumes an earlier pause cannot finalize the result. Both arms retain the original recognizer endpoint and 20-second recording cap. The ordinary arm keeps its original batch word reviewer and comparison tail. This is a **system** comparison, including the different scheduling and input policies. It does not isolate the head's contribution to live speed.
- The optional local server binds to loopback. The repository contains the 253,180-byte head (264,588 parameters with 8-bit kernels and floating point scales and biases). The two upstream speech models are separate downloads. The standalone HTML has no embedded local ASR and makes no automatic model downloads.

## Development only

Use [the same split](source.js) of the official training file as the first study. Synthesize 800 training questions with Supertonic 2 voices M2, F3, M4, F2, M3, F4, cycling in a fixed hash order, seeds from 31100. Synthesize 225 disjoint development questions with voices F5 and M5 and seeds from 32200. The speaker names refer to synthetic voice presets. No F1 or M1 training clips. One written equation needed spoken operator names so the synthesizer would accept it. The final [manifest](acoustic-data.js) has SHA-256 `b9dfe96a30162ea26e0b7ca42b8ddfba5271cc358c900778a40ce8b4751d65fd`.

Extract 80 log-Mel features and the frozen 512-dimensional batch encoder outputs, stored as float16. Use a 128-channel projection, three residual convolutions with dilations 1, 2 and 4, then a classifier over 396 symbols. Train only the small head for 32 epochs. Seed 19141, dropout 0.16, batch 12, AdamW with initial rate 0.002 and cosine decay. Keep the final epoch. We inspected interim development scores and tried smaller subsets and a timestamp-based word merge. The merge hurt development accuracy. No official test question is used for gradient updates.

The [paired development log](../results/math/ear-development.jsonl) compares ordinary greedy RNN-T and numeric CTC on identical saved encoder frames. The numeric method falls back to the RNN-T text in 15 cases. For this comparison alone both methods use expression weights trained from just the 800 rows. [Recheck](ear-check.js) exact value order, algebraic identity and editable VM behavior for each prediction. These are full-recording development scores, with no browser or timing claims.

| Input on the same 225 questions | All quantities in order | Correct first app | Correct in first three |
| --- | ---: | ---: | ---: |
| Written question | 225 | 168 | 199 |
| Ordinary word decoding | 131 | 93 | 109 |
| Numeric cues with word fallback | 188 | 137 | 163 |

The numeric method gained 48 and lost 4 first-app successes. The uncompressed head got 184 complete lists. Quantization changed eleven cue strings and gave 185 complete lists before fallback. The final head has SHA-256 `1543cae25f21c76e7f4914195ca7aca9969968067d4193d82682fec3e187ca21`.

## Locked before synthesis of the second set

1. Freeze this protocol, [selection](next-speech.js), [runtime](lab.js), [listener](listen.js), [head](ear.npz), [checker](voice-check.js) and both manifests publicly. Preserve the first study. Reuse its full 1,025-row formula weights for all live trials. Chromium receives only audio. All audio is synthetic. Latency is relative to the earlier of buffer duration and the browser end event. Include recognition, planning and two animation frame callbacks. This measures the warm interaction, excluding loading both speech models, page loading and the user's speaking time.
2. **Exposed retest.** Run the numeric arm once on the original 40 exact WAV files, verifying their SHA-256 digests against the original traces. Report beside the prior ordinary arm. This is a historical comparison with known failures.
3. **New audio on previously evaluated text.** Take the next 40 distinct primary questions in the existing hash order under the same 74-character limit. Use the same number frontend and expand ㎠ and ㎝ to their Korean names. The [manifest](../results/math/ear-next.jsonl) has SHA-256 `3543440785fef335940538142d43371565dc92e9e1ba73bf5ed933fc5bb6b271`. Use alternating F1/M1 and seeds 28141 through 28180. Run both methods serially on every waveform in a fresh page, with both servers loaded. Begin with ordinary for items one and two, numeric for three and four, repeating this pattern. Each voice is first under each method ten times. No adjustment based on the first run. If a technical interruption occurs, resume a verified prefix only. Keep failures and check that all corresponding audio digests match.
4. Keep the original [criteria](PLAN.md). Count by end, by +250 ms, by +2 seconds and at the last state. Require a correct final formula, all quantities, displayed result, working controls, exact algebraic identity and successful edits. Only the uninterrupted correct suffix earns time credit. A plausible preview followed by an incorrect app fails. Late results miss their respective thresholds. Report exact paired gains and losses, number recovery, text results and all misses. The targets on each set are **20/40 by +250 ms** and **32/40 by +2 s**. Do not pool these two sets to judge the targets.
5. No additional draw from the same material on failure. Report any later modifications and repeats separately. This study cannot establish robustness to natural voices, room noise, out-of-domain goals or arbitrary computation.

## Reproduce

Use Node 22+, Chromium, the [pinned Zipformer pair](../../examples/voice/README.md#한국어-저지연-실험), and the [synthetic speech environment](../README.md#regenerate-the-synthetic-traces). Set `MODELS` to the directory containing `zip-batch`, `zip-stream` and `supertonic-2`. Keep the pinned DMath `train.json` in `DATA`. Use the Python interpreter containing the required dependencies. The public log check needs Node and the training file only.

```sh
npm ci
npm run math
node research/math/ear-check.js --data="$DATA"
python -m pip install -r research/math/requirements-ear.txt
python research/math/test_ear.py
export PYTHON=python MODELS
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=3 HF_HUB_OFFLINE=1
node research/math/serve.js "$MODELS" --numbers
```

For live measurement use a fresh output directory. Regenerate the first recordings from the [first protocol](PLAN.md) if they are not already in `FIRST`. Require identical hashes for the exposed retest. Keep the generated WAVs private. The stored transcripts and hashes support a replay without a microphone.

```sh
out=$(mktemp -d)
node research/math/next-speech.js "$out/ear-next.jsonl"
"$PYTHON" research/generation/speech.py --models "$MODELS" --field --everyday --study "$out/ear-next.jsonl" --audio "$out/next"
node research/math/listen.js research/results/math/dmath-speech.jsonl "$FIRST" "$out/ear-repeat.jsonl" --numbers
node research/math/listen.js "$out/ear-next.jsonl" "$out/next" "$out/ear-ordinary.jsonl" --pair="$out/ear-numeric.jsonl"
```

To rebuild the head, install PyTorch 2.8.0 CPU in the synthesis environment. Training, synthesis and encoder details can vary across machines. Use the released head to reproduce the stored log. The **original** DMath text model remains separate.

```sh
work=$(mktemp -d)
node research/math/acoustic-data.js "$DATA" "$work"
node research/math/acoustic-labels.js "$work"
"$PYTHON" research/generation/speech.py --models "$MODELS" --field --everyday --study "$work/train-speech.jsonl" --audio "$work/train-wav"
"$PYTHON" research/math/acoustics.py "$MODELS/zip-batch" "$work/train-wav" "$work/train-feats"
"$PYTHON" research/math/fit_ear.py "$work" ear-full --epochs 32 --every 4 --width 128 --cut 5 --dropout .16 --threads 2 --batch 12 --rate .002
PYTHONPATH=research/math "$PYTHON" -c 'from ear import quantized; import sys; quantized(*sys.argv[1:])' "$work/ear-full-32.npz" "$work/ear.npz"
"$PYTHON" research/math/ear_development.py "$work" research/math/ear.npz "$MODELS/zip-batch" "$work/development.jsonl"
node research/math/ear-check.js --data="$DATA" --log="$work/development.jsonl"
```

The DMath questions and derived material carry the [authors' MIT notice](DMATH-LICENSE). Obtain [Supertonic 2](https://huggingface.co/Supertone/supertonic-2) and the two Zipformer models under their own terms. The released head maps speech features to text labels and cannot synthesize speech. These files contain no weights from those three upstream models.
