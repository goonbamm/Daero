# Paired Korean voice replay

Use the 32 open goals only after freezing both builds and the assessment procedure.
The [project voice criterion](../../../docs/comparison.md) requires both a correct
action by 250 ms after speech end and its survival through final recognition.
`retained250` is a **mechanical screening result**. A wrong app can retain an edit.

## Reproduce

From the repository root, use Node 22+, the installed Playwright dependency,
Chromium, Python 3.12, FFmpeg and [the pinned Python packages](../../voice/requirements.txt).
Place `supertonic-2` and `vosk-model-small-ko-0.22` in one local directory
following [the model setup](../../README.md#regenerate-the-synthetic-traces).
Set `CHROMIUM_PATH` for a system Chromium installation. Run once per cohort
with a fresh output directory outside the checkout.

```sh
export CHROMIUM_PATH=/usr/bin/chromium
out=/tmp/flow-voice/run
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 python -B research/flow/voice/capture.py \
  open.json ../models "$out" --jobs 2
node research/flow/voice/replay.mjs dist/Daero-wiring.html dist/Daero-flow.html \
  "$out/traces.jsonl" "$out/paired.jsonl" --jobs 4
node research/flow/voice/verify.mjs open.json "$out/traces.jsonl" "$out/paired.jsonl" "$out"
```

For a smoke test, substitute `research/wiring/open.json` for `open.json`,
add `--smoke` to capture only its first item and supply the Wiring HTML twice.
Use a completed trace file. In the frozen version, `--follow` reads the header as a trial when started on a header-only file. This stopped our first launch before any trial ran. All 64 scored replays ran on the completed file without that option.
Record concurrent workloads. For an exact repeat of the scheduled input, reuse the
saved traces directly with a fresh paired output filename. The last verifier
argument is optional when the local WAVs are unavailable.

## What is measured

* Each item uses one synthetic Korean voice alternating F2 and M2 by file order,
  seed 4300 plus the zero-based index, 3 synthesis steps, speed 1.05. Only
  `text` is spoken. Each WAV is mono 16 kHz signed 16-bit PCM trimmed through the
  last sample of magnitude at least 164. Its duration is the speech-end reference.
* One Vosk pass processes 80 ms blocks, ending at the first endpoint or a flush
  after 1,280 ms of appended silence. An early endpoint remains early. The
  scheduled time after each block is the later of its audio end and the
  preceding block's completion, plus measured wall time for the decode call
  and transcript extraction. Only changed partial hypotheses and the final
  result are dispatched. Decoder cost and OS scheduling vary across captures.
* Each pair shares one trace, including these timestamps. A fresh, offline
  Chromium page loads the original HTML from memory. Only the timed replacement
  hypotheses enter the app's Web Speech interface at real-time speed. This
  simulates streaming playback. Microphone, driver, networking, setup and page
  load costs are excluded. The browser inspector and frame waits contribute
  overhead. The harness records actual callback times separately.
* After each callback the public inspector identifies the displayed proposal
  and excludes stale starter apps. The first proposal, the one acted upon,
  and the final proposal have independent source, route and screen evidence.
  After two animation frames with the same proposal, edit the first enabled
  visible field once, or press the first available primary action if no field
  exists. An edit must change the value, a click must change the visible screen,
  and a program must enable undo. Check again two frames later. Never retry a
  failed action. Unsupported controls can produce no action.
* After the last hypothesis and frame waits, verify that the edited field's
  label, type and value still appear together exactly once, or that the
  clicked screen and controls are unchanged. Programs must still allow undo.
  `interrupted` records transient loss separately. A refreshed caption or
  ticking clock can make a click fail this conservative comparison.

## Evidence and scoring

Both JSONL files start with metadata. The WAV, goal file, model folders, HTML
and individual trace lines have SHA-256 fingerprints. Pair rows by `id` and
numeric `arm`, never completion order. Absolute event, arrival and nested
action times are milliseconds from audio start. Top-level `*Ms` values
are relative to speech end and may be negative. Compare scheduled
`asrFinalMs`, delivered `finalMs`, proposal DOM `firstSurfaceMs`, two-frame
estimate `firstPaintMs`, `firstActionMs`, `actionConfirmedMs` and
`retentionCheckMs`. Missing observations or browser errors cannot pass.

For each retained candidate hide arm, route, hashes and timing from the
assessor. Check the action's relevance and the displayed programs against
the sealed goal, changed inputs and required behavior. Count only verified
correct retained actions within 250 ms. Report direct model successes using
the recorded route after grading. Include errors, refusals, late, missing,
unsupported and incorrect results in each build's denominator of 32.
