# Reproduce both records studies

Use a checkout of [research/scale](https://github.com/goonbamm/Daero/tree/research/scale). Commands assume Bash at the repository root, Node 24.2 or later in the 24 series and Python 3.12 with assertions enabled. Keep the directory from `mktemp` for all steps. Neither live model requires PyTorch, a GPU, a token or a remote service.

[Sentence study](../factors/README.md#english) · [Position study](README.md#english) · [Interaction measurement](INTERACTION.md) · [Record lab ZIP](../../../demo/Daero-records-lab.zip?raw=true)

## Inspect the frozen attempts

```bash
set -euo pipefail
f=research/scale/factors
l=research/scale/local
work=$(mktemp -d)
python3 "$f/prepare.py"
python3 "$l/study.py"
python3 "$f/prepare.py" --oracle | node "$f/trial.mjs" --controls | cmp - "$f/controls.json"
python3 "$l/study.py" --oracle | node "$l/trial.mjs" --controls | cmp - "$l/controls.json"
node "$f/trial.mjs" --check "$f/results/first.jsonl"
node "$l/trial.mjs" --check "$l/results/first.jsonl"
python3 "$f/analyze.py" --check
python3 "$l/report.py" --check
python3 "$l/test_audit.py"
python3 "$l/audit.py"
python3 "$l/view/build.py" --check
```

Each `first.jsonl` contains 320 attempts plus a header and a footer. The two studies have distinct data and predictions. Reference graphs are constructed from the supplied intent fields by the earlier [Python generator](../../flow/data.py), without the new classifiers. The [JS judge](../projection/judge.mjs) validates each stored program, enters eight records and checks its outputs at two stages. The Python audit rechecks the browser readings, the two independent reader files and the paired timing tables. The original VM results are compared at full precision. The display check rounds a repeating decimal mean to the public renderer’s eight-place display limit. For example, the four-entry mean on L07 is displayed as 57.66666667.

The locks pin the protocol, model code, source data references, test matrix and order. Verification checks repository consistency. It cannot certify that no similar wording exists outside the archived corpus. To review all three recording studies at once, including the [earlier projection](../projection/README.md#english), run `python3 research/verify_benchmarks.py --only records`.

The [training overlap audit](../novelty/README.md#english) reconstructs the 32,768 supervised rows and compares 64 reference graphs and 68 stored passing programs. It also checks literal overlap with the 336 additional marked phrases. Run `python3 research/scale/novelty/inspect_cases.py --check` to regenerate these comparisons. This check is included in `--only records`.

## Try the planner locally

```bash
node "$l/record.mjs" --help
printf '%s\n' '볼링 모임에서 지금껏 나온 점수 중에 최고 기록이 몇 점이야?' \
  '독서 모임 회원별로 한 번 책을 펴면 평균 몇 분씩 읽는지 알려 주세요.' | node "$l/record.mjs"
node "$l/test-cli.mjs"
node "$f/test-reader.mjs"
node "$l/test.mjs"
```

The CLI accepts one request as arguments or a sequence of UTF-8 lines on standard input. It returns JSON with status `draft` or `declined`. A draft includes `intent` and `specs`. Treat the result as unverified. The browser app uses the same predictor and can export its empty starting state as a standalone HTML app. The `FACTOR_DEV=1` environment variable enables extra development examples in the two model tests.

## Refit from scratch

```bash
mkdir "$work/base" "$work/local"
python3 "$f/examples.py" > "$work/inputs.json"
node "$f/fit.mjs" "$work/inputs.json" "$work/base"
node "$l/fit.mjs" "$work/inputs.json" "$work/local"
cmp "$f/model/training.json" "$work/base/training.json"
cmp "$l/model/training.json" "$work/local/training.json"
for arm in corpus plus; do
  gzip -dc "$f/model/$arm.json.gz" | cmp - <(gzip -dc "$work/base/$arm.json.gz")
done
for arm in pooled aligned; do
  gzip -dc "$l/model/$arm.json.gz" | cmp - <(gzip -dc "$work/local/$arm.json.gz")
done
```

The targets come from the released training stream with the original seeds. `fit.mjs` uses deterministic permutations for the six epochs. Within each pair, an update from the additional phrases is applied only in the second arm. We compare decompressed bytes because gzip implementations may differ. Node version, floating-point libraries and architecture can affect refits. If bytes differ, preserve both versions and identify the change before comparing predictions.

## Rebuild thresholds and input-overlap evidence

This optional part uses a copy of the 300K corpus for the overlap check and the validation split for threshold selection. Refit above uses the public 32,768-row stream. Generate files as in the [scale data instructions](../README.md#재현) and the [wording variants](../cpu/README.md#재현). With `base` pointing to uncompressed `train.jsonl` and `valid.jsonl` plus the `extra` subdirectory, run the following commands.

```bash
node "$l/calibrate.mjs" "$base/valid.jsonl" | cmp - "$l/model/calibration.json"
python3 "$f/prepare.py" --overlap --data "$base" --extra "$base/extra"
python3 "$l/study.py" --overlap --data "$base" --extra "$base/extra"
```

The threshold grid is a development choice. Both position models use a common cutoff for each task. We averaged exact metric-set or scope accuracy equally across two models and two development sources, 32 public examples and 654 structurally eligible synthetic rows. No sealed questions enter this selection. The release files store the shared base model including 24,809 coefficients for superseded heads. Only 23,408 of its 48,217 nonzero coefficients affect the local model’s decisions. Add the position model’s 36,478 nonzero coefficients and six intercepts to obtain 59,892.

## Optional new replication

```bash
node "$f/trial.mjs" --replicate "$work/sentence.jsonl"
python3 "$f/analyze.py" --replicate "$work/sentence.jsonl" > "$work/sentence.json"
node "$l/trial.mjs" --replicate "$work/position.jsonl"
python3 "$l/report.py" --replicate "$work/position.jsonl" > "$work/position.json"
```

New timings may vary. The replication flag is recorded in the file. Collection of the original attempts was time-limited. The first-attempt verifier rejects files marked as replications.

## Build the HTML and rerun the browser checks

Install the pinned dependencies with `npm ci` and Chromium with `npx playwright install chromium`, or set `CHROMIUM_PATH` to a local executable. The test runs offline. `ARCHIVE_ONLY=1` opens the archive directly and skips the live examples.

```bash
python3 "$l/view/build.py" --output "$work"
html="$work/Daero-records-lab.html"
ARCHIVE_ONLY=1 OBSERVED="$work/observations.json" node "$l/view/test.mjs" "$html"
python3 "$l/audit.py" --browser "$work/observations.json"
node "$l/view/test.mjs" "$html"
node "$l/view/interaction.mjs" "$html" "$work/interaction.json"
```

The archive replay checks all 640 decisions, source strings, trial filters, both languages, the standalone HTML export and other input values for 120 passing runs. The full test also covers direct typing, the four selected examples, sample clearing, switching languages and rejection. The final command records timings on these four working demos. Read the [timing scope](view/INTERACTION.ko.md) before comparing runs.
