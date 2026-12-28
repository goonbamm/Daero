# First exposure on the offline demo

Baseline [99f8565](https://github.com/goonbamm/realtime-genapp/commit/99f8565d4b49d77ebe8c1006721240934711f269), demo/Daero.zip, HTML SHA-256 `23dbaec2113c92e8ca93848e213a478fcc3e52623b3236a5379053209a44f0e3`.

## Separation

1. All existing questions and measurements, including the earlier 1/40 and 40/40 sets, are development data. Train from separately generated synthetic examples. Freeze the inference code, model weights, HTML, and automatic judges in Git **before** asking fresh AI writers for any new test questions.
2. Writers get no repository, model prompts, examples, traces or chat history. Their only instructions are the evaluation scope, counts and annotation format. Ask for natural Korean with unfamiliar combinations of nouns, word order and goals. Save each set before running either version. Check normalized question overlap with prior prompts. Keep duplicates and malformed or ambiguous items in the denominator and disclose them. No replacements, prompt rewrites, manual retries, choosing among alternatives, or tuning on results.
3. Run the exact same inputs in order on both HTML files in offline Chromium. No external model, microphone or speech recognition. The app sees only the request before the first timing observation. Prior examples may still be open in the tab. Grade what appeared, including stale screens and failures. Keep all attempts. If a harness error invalidates a run, retain and explain the error before re-running both versions. A code change after exposure requires a new cohort for any claim of generalization.

## Tasks

* 40 conditional record questions. Two independent batches of 20, each split evenly between explicit categories, numeric comparisons, implicit attributes and combined conditions. Each annotation specifies a reduction or projection, measurement and one to three predicates. Use the existing strict record rubric. Require an editable app with correct defaults and behavior after adding, editing, filtering and deleting data. Alternate valid wordings of labels may fail.
* 20 grouped analysis goals. Five each with a single key and metric, multiple metrics, multiple grouping keys, and an explicitly requested ranking. Check visible inputs and grouped results on repeated additions, including a different key and conflicting observations. Honor requested order. The two tasks have different scoring rules. Report separately.
* 12 free-form local goals outside these constrained question formats. A separate AI reviewer writes goals and acceptance checks before seeing outputs, then operates both offline demos. Report separately as a qualitative stress test. No claim of exchangeability with human requests.

Report first-run successes, timing from text entry to the second animation frame on **all** inputs, and timing to the first verified effect on passing apps where measured. Use exact same protocol per cohort with the baseline first, candidate next, then reverse the order once for timing variability. Do not rescue any failures with the second run. The first two sets are automated. Time the exploratory set separately only if feasible. Compare familiar developer prompts for regressions. Check identical widget renderer and stylesheet, including mobile overflow, offline exports and accessibility tests. The speed goal on the same hardware is median second-frame latency within 5 ms of baseline for each automated cohort, with p95 also reported. This does not imply an app is correct when it appears, nor does it establish speech latency.

## 한국어

코드와 채점기를 먼저 고정하고, 개발 대화를 공유하지 않은 별도 AI 작성자가 평가 문장을 만듭니다. 기존 공개 문항은 회귀 검사에만 씁니다. 정답을 실행기에 전달하지 않습니다. 첫 시도만 성공률에 반영하며, 화면이 빠르게 떠도 조작 결과가 다르면 실패입니다. 세 묶음을 따로 보고합니다. 기기에서 실행하는 글 입력 실험으로 실제 사용자나 음성 인식의 정확도는 추정할 수 없습니다.

## Frozen candidate

The HTML inside `demo/Daero.zip` has SHA-256 `dfcfa44fb4425acb58906be90459b195ecc157006256f9dcece54d7e40e99413`. The parent commit holds the baseline. The question writers are requested only after this commit.
