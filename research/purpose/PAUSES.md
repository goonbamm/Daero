# Detecting the end of a request

The previous streaming gate counted ten consecutive quiet 80 ms blocks, with a second path after 16 consecutive endpoint flags. The existing changing-energy check can defer that cap to at most 96 flags. An explicit stop and the independent 20 s recording limit are unchanged.

We examined audio from the first three published studies, before opening the fourth. The recognition model and frame trace for each placement are fixed while comparing gate decisions. At each step [the actual gate](../../examples/voice/zipformer.py) can see only the blocks so far. The scorer subtracts the trimmed WAV end sample from the sample where capture would stop. Negative offsets count as early cuts. No wall time, app response or recognition accuracy is inferred.

## Five alignments of 120 clips

Add 0, 16, 32, 48 or 64 ms before each file. All offset values in the [data](../results/purpose/pauses.json) are signed sample counts at 16 kHz. Rows consist of the clip, leading silence in ms and one offset per tested setting. “Changed gates” counts offsets that differ from the first column. Median and nearest-rank p95 include early cuts.

| Quiet blocks | Cuts before end | Changed gates | Median ms | p95 ms | Largest extra wait on previously uncut ms |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 10 | 3 | 0 | 1619.7 | 1990.4 | 0 |
| 11 | 0 | 24 | 1619.7 | 1990.4 | 240 |
| 12 | 0 | 24 | 1619.7 | 1990.4 | 320 |
| 13 | 0 | 25 | 1619.7 | 1990.4 | 400 |
| 14 | 0 | 26 | 1619.7 | 1990.4 | 480 |
| 15 | 0 | 33 | 1619.7 | 1990.4 | 560 |
| 16 | 0 | 51 | 1619.7 | 1990.4 | 560 |

## A finer check for four previous cutoffs

For [four known difficult clips](../results/purpose/pause-fine.json) repeat the check from 0 through 640 ms, every 8 ms. These include the five alignments above. Keep the denominators separate. The inputs were chosen after their failure modes were known.

| Quiet blocks | Cuts before end | Changed gates | Median ms | p95 ms | Largest extra wait on previously uncut ms |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 10 | 28 | 0 | 1686.6 | 2148.1 | 0 |
| 11 | 0 | 32 | 1705.2 | 2156.1 | 80 |
| 12 | 0 | 32 | 1705.2 | 2156.1 | 160 |
| 13 | 0 | 32 | 1705.2 | 2156.1 | 240 |
| 14 | 0 | 32 | 1705.2 | 2156.1 | 320 |
| 15 | 0 | 32 | 1705.2 | 2156.1 | 400 |
| 16 | 0 | 36 | 1705.2 | 2156.1 | 400 |

Use eleven quiet blocks (880 ms) in the speech candidate. This is the smallest tested setting without an early cut in both sweeps. Among the 597 previously uncut placements in the first test, 21 stopped later, with a worst extra wait of 240 ms. In the finer check, 28 early cuts disappeared and p95 increased by 8 ms. The full stream tests include a false endpoint after ten quiet blocks followed by renewed speech, an ordinary release and the existing upper bound under steady noise.

This is a controlled diagnostic on exposed recordings. Capture can be later in a noisy room. It does not predict the number of usable apps or the probability of an early cutoff on a new voice. A usable preview can predate the last spoken syllable.

## Reproduction

Use the [speech study setup](README.md) with audio directories for the first, second and third sets. The reporting command uses only the saved JSON.

```sh
python3 research/purpose/pauses.py --stream "$MODELS/zip-stream" --audio "$FIRST" "$SECOND" "$THIRD" > pauses.json
python3 research/purpose/pauses.py --stream "$MODELS/zip-stream" --audio "$FIRST" "$SECOND" "$THIRD" --fine > pause-fine.json
node research/purpose/pause-report.js
```
