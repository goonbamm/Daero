# Reproducing the Daero relations experiment

[한국어 개요](README.md) · [Frozen tasks and gates](PROTOCOL.ko.md) · [Model card](model/README.md) · [Field protocol](field/PROTOCOL.ko.md)

Run commands at the repository root. Keep the original release and all evidence in place. Use a fresh temporary directory for each new run. No account, API key or GPU is involved. The recorded environment used Linux x86-64, Node 24.22.3, Python 3.12.14, Playwright 1.56.1 and system Chromium 156.0.8078.79. Timing and floating point results can change across machines. Use the lockfile for Node dependencies.

## Try one request

```sh
q=research/relations
node "$q/cli.mjs" '이름과 점수를 받아서 이름별 합계와 최고 점수를 동점까지 보여 줘.'
node "$q/cli.mjs" --json '약속 이름과 날짜를 적어 두고 기준일 당일까지인 것만 보여 줘.'
node "$q/cli.mjs" --rule '약속 이름과 날짜를 적어 두고 기준일 당일까지인 것만 보여 줘.'
```

This interface runs the isolated planner. It writes the program or its full decision record to standard output. Exit code 2 means no direct proposal. The browser can also use an older planning route. The `--rule` option removes the learned score while retaining the parser and candidate set.

## Verify existing evidence

```sh
npm ci
python3 -B "$q/verify.py"
python3 -B "$q/verify.py" --full
```

The verifier uses temporary files. It checks three archived HTML files, 24 model fingerprints, reported CPU time, reference behavior, error detectors, comparison tables, screen evidence, speech and field results. It reads captured responses for the field trial. It never submits those prompts to a planner. No browser process or PyTorch installation is needed to score saved evidence. The Node project dependencies are needed for browser helper imports.

The optional full pass also regenerates training examples, verifies positive and negative actions, reconstructs input features, compares the int8 JavaScript scores to [saved PyTorch validation scores](results/reference.json.gz) and checks that the optimized planner agrees with the original. Timing is not rerun. A failed research gate is a valid experimental result. Verification fails if the data or a replay differs.

## Build the separate browser demo

```sh
out=$(mktemp -d)
python3 -B "$q/verify.py" --extract "$out"
python3 -B "$q/build.py" --pack
cmp "$out/Daero-relations-lab.html" dist/Daero-relations-lab.html
```

Open the extracted `Daero-relations-lab.html` directly. The ZIP has one member. The HTML digest is `cbd7669dfccdb882053aa0bb02c10db5f40e5159f9728da4b68e008f186bf09b`. Compression may vary with zlib. The build uses a disposable copy of the public assets, the guarded editor patch and the relations planner. It does not change the default page or the release archive. The six example buttons are development demonstrations. Text input and local execution work offline. Browser speech recognition may require a service and microphone permission. Keep those disabled for the tests below.

## Repeat development measurements

```sh
export CHROMIUM_PATH=/usr/bin/chromium
export CHROMIUM="$CHROMIUM_PATH"
RELEASE="$out/release.html"
GUARDED="$out/guarded.html"
CANDIDATE="$out/Daero-relations-lab.html"
DEV="$out/dev.json"
OUT="$out"
node "$q/regression/check.mjs" --browser
node "$q/checks/latency.mjs" > "$out/lexical.json"
node "$q/checks/latency.mjs" --defer > "$out/defer.json"
node "$q/ui/demo.mjs" "$RELEASE" "$CANDIDATE" "$out/screens"
node "$q/ui/probes.mjs" "$GUARDED" "$CANDIDATE" "$out/probes.json"
node "$q/ui/isolate.mjs" "$CANDIDATE" "$CANDIDATE" "$out/state.json"
for arm in guarded release
do
  node "$q/speech/replay.mjs" "$out/$arm.html" "$CANDIDATE" "$out/$arm-voice.jsonl"
  node "$q/speech/score.mjs" "$out/$arm-voice.jsonl" > "$out/$arm-voice.json"
done
for arm in release guarded
do
  node "$q/ui/paired.mjs" "$out/$arm.html" "$CANDIDATE" "$DEV" "$out/$arm.jsonl" --types 40 --repeats 2
  gzip -9nc "$out/$arm.jsonl" > "$out/$arm.jsonl.gz"
  node "$q/ui/evidence.mjs" "$out/$arm.jsonl.gz" > "$out/$arm.evidence.json"
done
```

Use the exact HTMLs extracted from the three archives. A previous local dist build can refer to a different version. Run timed jobs one at a time. See [screen and input measurements](ui/README.md), [synthetic speech](speech/README.md) and [the first pilot](results/pilot/README.md). The historical state check uses the first pilot as its negative control. Passing the final candidate twice tests the current behavior at all widths. The voice scorer can also verify the original WAV files if supplied. These files and the synthesis models are not bundled.

## Optional CPU retraining

Use a fresh virtual environment with torch 2.8.0+cpu and numpy 2.5.5 for the original training workflow. The following commands create two separate experiments starting from scratch. Reuse the original JSON files for normal verification. A rerun costs CPU time and will not reproduce the elapsed times.

```sh
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1
run=$(mktemp -d)
mkdir "$run/data" "$run/initial" "$run/aligned"
for n in 1024 8192
do
  node "$q/training/verify.mjs" "$run/data" "$n"
  node "$q/training/pack.mjs" "$run/data" "$n" "$run/initial"
  node "$q/training/pack.mjs" "$run/data" "$n" "$run/aligned" --align
  time python3 -B "$q/training/fit.py" "$run/initial" "$run/initial" "$n" --budget 300
  time python3 -B "$q/training/fit.py" "$run/aligned" "$run/aligned" "$n" --budget 300
  node "$q/checks/trial.mjs" "$run/initial" "$n" --original > "$run/first-$n.json"
  node "$q/checks/trial.mjs" "$run/initial" "$n" --minimal > "$run/strict-$n.json"
  node "$q/checks/trial.mjs" "$run/aligned" "$n" --minimal --typed > "$run/aligned-$n.json"
done
node "$q/novelty/exposure.mjs" "$run/data/proof-8192.jsonl.gz"
python3 -B "$q/training/reference.py" "$run/initial" "$run/aligned" "$run/ref.json.gz"
```

Each fit produces six models. The small pilot has to pass before the corresponding 8,192-row job. The budget option applies within a single fit process. Count user and system time across all attempts, including failed jobs, against the 1,800 CPU-second cap. Inspect each pilot and remaining budget before continuing. The archived figures come from the [original sequence](training/INITIAL.ko.md), the [scoring audit](training/AUDIT.ko.md), [revised selection](training/ALIGNED.ko.md) and the [fixed-model extension](training/EXTENSION.ko.md). Repeating the commands with the final code is useful to cross-check them. It does not recreate the chronology of a blind development process.

## New goals

The [first-pass results](field/RESULTS.ko.md) include a [per-goal table](field/TABLES.md). Rebuild it with `node research/relations/field/report.mjs | cmp - research/relations/field/TABLES.md`. The verifier also checks separate [post-score diagnostics](diagnosis/README.md). The optional full run tries tens of thousands of state and date cases. Changing timezone rules or a different ICU database may change the forward-looking New York time checks. Browser replays are optional and are documented next to each result.

For the registered evaluation, verify the saved trace. The execution interface and the check-only command are in [CAPTURE.md](field/CAPTURE.md). A new system needs a separate, newly authored evaluation to make a claim about previously unseen goals. Once released, these cases are regression material.

## Test a saved or a replacement program

The [interactive comparison](diagnosis/compare/README.md) and [command-line replay](diagnosis/REPLAY.ko.md) cover 36 post-score references, 32 original answers and 80 original candidate programs. Some of the candidates were also chosen as answers. These are public regression cases. The runner never sends a goal to the planner.

```sh
m=research/relations/diagnosis
node "$m/replay.mjs" list
node "$m/replay.mjs" show H5a
node "$m/replay.mjs" source H5a | node "$m/replay.mjs" test H5a -
node "$m/replay.mjs" source H5a first
node "$m/replay.mjs" source H5a 3
node --test "$m/replay.test.mjs" "$m/fragments.test.mjs"
```

Use `test ID path.daero [labels.json]` to check a different Daero program. Only one-to-one renaming of inputs, actions and output labels within each category is supported. Both the original and additional command sequences must pass. Exit status 1 indicates a failed check and 2 indicates a usage error. A pass covers just those inputs on the interpreter. Use the separate UI evidence for screen behavior.

The [fragment audit](diagnosis/FRAGMENTS.ko.md) measures what pieces are present in the 8,192 training targets. The [single-argument audit](diagnosis/EDGE.ko.md) masks one reference at a time while providing the rest of a known correct graph. Its first run stopped at an unexpected type error. The full verifier checks the frozen errors and compares all 2,797 substitutions before and after applying [a scope check](diagnosis/scope.patch) in a temporary directory. The frozen compiler and scores stay intact. Neither audit measures accuracy on new language.
