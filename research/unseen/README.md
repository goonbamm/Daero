# Does Daero understand a new request?

[한국어](#한국어) · [Try Daero](../../demo/Daero.zip?raw=true) · [Download the generated fee calculator](Daero-k19.zip?raw=true)

The final build passed **11 of 40** new conditional record questions, **1 of 20** grouped analyses and **0 of 12** open-ended goals. The previous demo passed none of those same prompts. The median time to the second frame stayed within the predeclared 5 ms margin on both automatic tasks. The slower end of the distribution got worse. This is progress on constrained Korean questions. Generating arbitrary apps from goals remains unsolved.

| Final cohort | Baseline → final, first try | Median frame time, ms | p95, ms | First correct effect on passing apps, median / p95, ms |
| --- | ---: | ---: | ---: | ---: |
| [Conditional records](cases3/records.jsonl) | 0 → 11 of 40 | 29.4 → 29.6 | 55.4 → 65.8 | 45.3 / 109.9 |
| [Groups](cases3/groups.jsonl) | 0 → 1 of 20 | 28.4 → 28.8 | 43.7 → 49.5 | 39.8 / 39.8 (one app) |
| [Open goals](cases3/free.jsonl) | 0 → 0 of 12 | — | — | — |

The 12 passing automatic cases had a verified effect within 250 ms. The other 48 failed. All automatic pass/fail outcomes were stable on repeat. No first-effect distribution exists for a build with zero successes. Small samples, correlated AI phrasing and strict field matching limit what these differences predict for human users.

| Final breakdown | Correct |
| --- | ---: |
| Explicit categories / numeric comparisons / implicit attributes / combined conditions | 4/10 · 4/10 · 0/10 · 3/10 |
| Single metric / multiple metrics / multiple keys / ranking | 1/5 · 0/5 · 0/5 · 0/5 |

**Where it broke.** In 15 group failures the generated controls did not match the requested names or types. Four lacked a usable group table. In records, 13 failed the control check, six opened an unrelated app, three were stale and seven missed a condition, operator or target. A blank or previous screen received zero credit. The [free review](results3/review.jsonl) shows failures beyond record keeping, including a welcome sign and reverse compass bearing.

### A passing request from the test

> 영상 편집 외주로 작업비를 건당 평균 얼마씩 받았나 궁금해요. 의뢰처가 봄기획이면서 수정 횟수가 2회 이하인 건만요.

For k19 the planner selected the fee as the measure, matched the client and set an inclusive revision limit. In this [post-test demonstration](example.js), four entries yield two matching fees, 240,000 and 320,000 won. Their average is 280,000. Raising the limit includes a third matching fee. The [standalone export](Daero-k19.zip?raw=true) starts empty. This replay adds no credit.

![The generated fee app with editable client and revision filters, four rows and a 280,000 won average](k19.png)

### Earlier experiments, retained in full

| Cohort | Family | Baseline → candidate | Median frame time, ms | p95, ms | Candidate effect median / p95, ms |
| --- | --- | ---: | ---: | ---: | ---: |
| First | Records | 6 → 13 of 40 | 29.1 → 29.2 | 60.1 → 52.1 | 44.3 / 68.6 |
| First | Groups | 0 → 6 of 20 | 27.2 → 24.1 | 53.0 → 72.5 | 36.5 / 51.3 |
| First | Open | 0 → 0 of 12 | — | — | — |
| Second | Records | 6 → 12 of 40 | 29.7 → 28.6 | 51.3 → 59.3 | 45.2 / 141.6 |
| Second | Groups | 0 → 0 of 20 | 27.8 → 26.7 | 46.5 → 45.2 | — |
| Second | Open | 0 → 0 of 12 | — | — | — |

On [previously exposed prompts](regression), the final build passed 40/40 from [conversation](../conversation/goals.jsonl) and 20/40 from [meaning](../meaning/goals.jsonl). The latter set was once [1/40](../meaning/README.md). Both now count only as development checks.

## What changed

The demo runs [two new local predictors](../../public/intent-planner.js) in the browser. Both are averaged perceptrons trained on synthetic Korean. There is no request to a model service, copy of the evaluation answers or per-request code download.

* [Record roles](../../scripts/intent-records.js) learns from 18,000 generated sequences. The [decoder](../../public/intent-records.js) uses transitions between labels, word endings and local context to recover predicates, values and the requested field. A constrained search and Korean rules recover spans. The query compiler supplies editable fields, calculations and history.
* [Composition roles](../../scripts/semantic.js) learns from 10,200 synthetic sentences with generated noun phrases. The [planner](../../public/semantic.js) copies names, binds fields to operations and assembles a [typed outline](../../docs/outline.md). The compiler can now filter raw observations with editable parameters before grouping and computing multiple results. It checks types, names and program limits. Recognizing a new noun still depends on recognizing the surrounding grammar.
* One request can reuse an identical preview once. Query revisions can reuse their own observations. Independent apps with matching fields have distinct state. The same stylesheet and responsive controls render generated code. See the [interaction test](../../scripts/intent-capture.js) and [example](../../docs/media/composition.png). This example was used in development and earns no evaluation credit.

## What counts as new

Separate AI authors received the task family and annotation schema without the project, examples or development conversation. Two authors each wrote 20 record questions, one wrote 20 group questions and one wrote the free requests and their acceptance checks. Different author sessions were used for each cohort. Topics included ordinary work, leisure, and outdoor activities. We froze the code, weights, judges and demo before requesting each cohort, then archived the complete requests and reference outcomes before running either build. See the [plan](PLAN.md), [second freeze](SECOND.md) and [final freeze](FINAL.md).

| Experiment | Implementation | Registered inputs | Raw files | Korean text files scanned |
| --- | --- | --- | --- | ---: |
| First | [6128a01](https://github.com/goonbamm/realtime-genapp/commit/6128a0157c5468fc11f7a5b476aec412d48cd3aa) | [9f64a24](https://github.com/goonbamm/realtime-genapp/commit/9f64a24b476829706ee2b27864711fa151230640) | [goals](cases) · [runs](results) | 652 |
| Second | [d58cf00](https://github.com/goonbamm/realtime-genapp/commit/d58cf00e0a405128ddd2512bf29686f2ee1fc9c5) | [e54e981](https://github.com/goonbamm/realtime-genapp/commit/e54e981bb9786325633d8b63343753d03e713311) | [goals](cases2) · [runs](results2) | 656 |
| Final | [f094632](https://github.com/goonbamm/realtime-genapp/commit/f0946329c34a3cfcbd69a0fe72f2673994715f5e) | [b93e18f](https://github.com/goonbamm/realtime-genapp/commit/b93e18fb4aa374ccdcf96b32284f956d63b3abd1) | [goals](cases3) · [runs](results3) | 660 |

[99f8565](https://github.com/goonbamm/realtime-genapp/commit/99f8565d4b49d77ebe8c1006721240934711f269) is the baseline throughout. Each candidate has different questions. Only compare the two builds within a row. We did not select a winning version based on scores. The second freeze addressed an immediate temperature check from a prior development suite. The final freeze addressed calendar scopes, counter edits and preserving data on reordering. The learned weights and automatic judges stayed fixed.

All 216 prompts are distinct after normalization. [The overlap scan](overlap.py) found no normalized question as a substring in the scanned files of the corresponding freeze. It checks text in the repository, including earlier cohorts. It cannot exclude training overlap in the authors' underlying AI model or similarities in intent and sentence structure. Independent authors sometimes chose similar situations, e.g. tool lending in f07 and x07. The tests cover new sentences and combinations in specified task families. They do not establish open-world generalization.

## Measurement

The [driver](driver.js) ran in offline Chromium 156.0.8078.79 on an Intel Xeon Platinum 8573C at a 1280 × 720 viewport. Each pass started a new demo tab and ran its questions in file order. Only the request went to the app before the timed observation. A stale prior result counts as failure. The evaluator then inspected visible controls, operated them with synthetic observations and compared each result. It did not select a different interpretation or retry a failed input.

* [Record checks](records.js) require the expected operation, field, editable conditions, initial values and results through changes to the rows and filters. Existing alias alignment is allowed. The first cohort includes a08, whose reference starts a name with a digit and fails validation on both builds.
* [Group checks](group-check.js) match normalized input labels and types. Verify each requested statistic, the grouping keys and any explicit ordering over nine or more additions. A correct calculation under an unexpected label can fail. An extra field or behavior that does not affect any probe can escape detection. For example, h01 returned “산지 이름” and “시간 초” and failed input matching. h03 proposed an incomplete measure.
* Each free goal used a fresh page per side. The AI author inspected the interface and exercised plausible results with the build labels hidden. These grades involve judgment. The review files preserve partial matches. The blank origin used for the first two reviews prevented reliable verification of refresh persistence on f07 and x07. Both failed under the full rubric. The demo documents tab-only storage. The final author was explicitly asked for tasks achievable within one tab without reloading.

Timing starts immediately before the input event and synchronous submit. Frame time ends at the second animation-frame callback, even when the app is wrong. Each comparison ran baseline, candidate, candidate, baseline. Accuracy and first-effect times use only each build's first pass. Frame percentiles pool both passes for each build. First effect is the first verified addition on a fully passing app, including test-driver overhead. A frame callback cannot establish that the app works. These are typed-input measurements on one machine. They exclude startup, speech recognition and human response time.

## Reproduce

Use Node.js 22 or newer from the project root. The saved runs can be checked without loading a browser. The overlap checks and original demos require a Git checkout containing each freeze.

```sh
npm ci
npm run report:unseen
for cohort in first second final; do
  python3 research/unseen/overlap.py "$cohort"
done
npx playwright install chromium
work=$(mktemp -d)
for rev in 99f8565 6128a01 d58cf00 f094632; do
  git show "$rev:demo/Daero.zip" > "$work/$rev.zip"
  unzip -p "$work/$rev.zip" Daero.html > "$work/$rev.html"
done
node research/unseen/replay.js "$work/99f8565.html" "$work/6128a01.html" "$work/first" first
node research/unseen/replay.js "$work/99f8565.html" "$work/d58cf00.html" "$work/second" second
node research/unseen/replay.js "$work/99f8565.html" "$work/f094632.html" "$work/final" final
node research/unseen/open-review.mjs "$work/99f8565.html" "$work/f094632.html" "$work/open.jsonl"
npm run build
node research/unseen/example.js
```

Set `CHROMIUM_PATH` for a local executable. The replay script checks both HTML hashes and requires a new output directory. Its numbered logs are the four runs in execution order. The [verification script](verify.js) regrades all automatic receipts, verifies the summary files and checks the qualitative evidence for completeness. A replay after publication is a regression test. Timings will vary.

The free reviewers saw left and right files. Baseline was left for the [first](results/review.jsonl) and [final](results3/review.jsonl) reviews and right for the [second](results2/review.jsonl). See the captured interface and actions for the [first](results/free-observations.jsonl), [second](results2/free-observations.jsonl) and [final](results3/free-observations.jsonl) reviews. For the first set, [the reviewer script](open-first.mjs) takes a scratch directory containing a copy of `cases/free.jsonl`, the baseline as `left.html` and candidate as `right.html`. It writes its own observation file in that directory. The second review stores the individual actions and results with the snapshots as text. The open replay command above follows the [final action sequence](results3/steps.jsonl). It does not replace the judgments.

## 한국어

코드와 학습 가중치, 채점기를 공개 커밋으로 고정한 뒤, 개발 대화나 코드를 보지 않은 별도 AI 작성자들에게 새 한국어 질문과 정답 기준을 받았습니다. 첫 실험 중 기존 온도 판정이 기록장으로 바뀌는 문제를 발견했습니다. 이후 코드 검토에서 날짜 조건과 정렬 후 기록 유지, 기존 카운터 편집 문제도 발견했습니다. 수정할 때마다 72개씩 새 문항을 받았습니다. 총 216문항의 정규화된 문장은 모두 달랐습니다. 비슷한 의도나 문장 구조는 다시 나올 수 있습니다.

| 최종본에서 처음 본 요청 | 이전 버전 | 최종본 | 화면 갱신 중앙값 | p95 |
| --- | ---: | ---: | ---: | ---: |
| [조건부 기록](cases3/records.jsonl) | 0/40 | 11/40 | 29.4 → 29.6ms | 55.4 → 65.8ms |
| [그룹별 분석](cases3/groups.jsonl) | 0/20 | 1/20 | 28.4 → 28.8ms | 43.7 → 49.5ms |
| [자유 요청](cases3/free.jsonl) | 0/12 | 0/12 | 미측정 | 미측정 |

기록 문항에서 명시한 분류 조건은 4/10, 숫자 조건은 4/10, 생략한 속성은 0/10, 여러 조건은 3/10이었습니다. 그룹별 분석은 가마별 최고 내부 온도를 구한 한 건만 통과했습니다. 여러 측정값, 복수 기준, 순위 요청은 통과하지 못했습니다. 이름이나 자료형이 일치하지 않아 입력 단계에서 실패한 그룹 문항이 15개였습니다. 자유 요청도 [실제 조작과 판정 근거](results3/review.jsonl)를 남겼습니다.

새 두 모델이 요청에서 항목 이름을 복사하고 조건, 묶는 기준, 계산 대상의 역할을 추정합니다. 설계기가 연산을 연결하고 컴파일러가 실행 전에 검사합니다. 예를 들어 k19는 의뢰처가 봄기획이고 수정이 2회 이하인 작업의 평균 작업비를 구했습니다. [생성 화면](k19.png) · [빈 앱 내려받기](Daero-k19.zip?raw=true) · [첫 평가](results) · [두 번째 평가](results2) · [최종 평가](results3)

글 입력부터 두 번째 화면 갱신까지의 시간은 실패도 포함합니다. 이전 버전, 새 버전, 새 버전, 이전 버전 순으로 측정하고 성공률에는 첫 실행만 반영했습니다. 두 과제 모두 미리 정한 중앙값 증가 5ms 이내 조건을 만족했지만 p95는 늘었습니다. 통과한 12개 앱에서는 250ms 안에 첫 조작 결과까지 확인했습니다. 한 대의 컴퓨터에서 글로 입력한 결과입니다. 실제로 말을 끝낸 뒤의 지연이나 일반 사용자 요청의 성공률은 이 실험으로 알 수 없습니다.

이전 질문은 개발 검사용으로 분리했습니다. 과거 1/40이었던 묶음이 20/40으로 늘었어도 처음 본 질문에 대한 근거로 사용하지 않습니다. 향후 검증에는 또 다른 새 문항이 필요합니다.
