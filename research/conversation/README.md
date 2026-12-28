# A question becomes a blank record book

[Try the main demo](../../demo/Daero.zip?raw=true) · [Korean](#한국어) · [SDK](../../docs/sdk.md#record-books) · [Original study](../fields/RESULTS.md)

Unzip **Daero.html** and choose **더 보기 → 상품 조회**. Or type “What is the average depth where coating is amber and diameter is greater than 8?” Daero chooses a numeric depth field, a text coating field, a numeric diameter and two independently editable filters. Enter an amber item at diameter 8 and another at 9. Only the second contributes. Change the threshold to 7. Both now contribute. Use a saved row to edit or remove it.

A local model copies field names and values and chooses a reduction. The same [bounded compiler](../fields/compile.js) provides the row editor, comparisons, list, total, count, mean, min and max. Only data entered in this book is available. The app does not retrieve facts, convert units, run SQL, or write external data. It accepts up to three conditions joined by AND on different fields and at most 100 records. One column may be the result. A chosen book can still encode the wrong interpretation. Inspect **설계 보기** and check the initial filters before use.

## First check on new questions

[The next 40 questions](RESULTS.md) passed in **18/40** written cases and **9/40** standard or **10/40** draft speech cases by two seconds. Earlier text integration scores below use known prompts. The [interactive comparison](../../demo/Daero-records.zip?raw=true) includes both wins and losses.

## What changed

The original Korean parser passed 1/10 conversational prompts. We read all 40 questions and errors. A new [training generator](utterances.js) joins invented words with context, repeated nouns, trailing filters, numbers, counters and requests in either order. We trained a new Korean tagger on 12,000 earlier-style synthetic sentences plus 22,000 such conversations, with 2,000 validation sentences from separate seeds. It has 53,110 bytes of parameters and vocabulary. We compared checkpoints on the exposed requests and kept epoch 22. English still uses the [two original models](../fields/README.md).

[Normalization](infer.js) handles measurements, attached particles, some trailing topic sentences and common Korean colors. For example, “파란 제품 중” contributes a color condition. It can miss other implicit properties. The [main planner](../../public/notebooks.js) checks nearby conditions and avoids displacing custom recipes, explicit commands, or a ranking question without strong evidence. The generated engine is built from source with [esbuild](../../scripts/records.js) and reads the weights on first use in each language. There are no runtime training files, question indexes or network calls.

## Exposed integration tests

**All of the following prompts have been seen.** These are engineering checks, with no independent generalization claim. We retained the original offline desk, weights, [study protocol](../fields/PLAN.md), audio logs and first results.

| Korean requests, 10 per group | Original typed | Revised main demo typed | Old standard transcripts read by revised planner | Old draft transcripts read by revised planner |
| --- | ---: | ---: | ---: | ---: |
| Equality | 9 | 9 | 6 | 7 |
| Threshold | 8 | 10 | 7 | 8 |
| Several conditions | 10 | 10 | 6 | 7 |
| Conversational | 1 | 10 | 6 | 7 |
| **Total / 40** | **28** | **39** | **25** | **29** |

The last two columns use the last **text** seen in existing [standard](../results/fields/test-standard.jsonl) and [draft](../results/fields/test-drafts.jsonl) speech frames, once per question. The first planner had 20 and 23 passes. No microphone, new audio decoding, rendering or latency measurement enters these two columns. The tests permit different spacing **only in Korean field names**. Values must still match. “전 주” fails against “전주”. “승객 이름” still fails against “이름”.

[One offline Chromium page](../results/conversation/retest.jsonl) received all 40 typed questions in order. We measured from inserting full text and firing input and submit events through synchronous execution and through a second animation frame. The first request took 91.0 ms and 96.4 ms. Including all attempts, the nearest-rank p50/p95 were **13.0/23.7 ms** synchronous and **24.0/31.0 ms** through two frames. Page load, typing time, speech, evaluation and subsequent edits are excluded. Browser frames approximate visibility. We also checked 435 visible states after adding rows, testing equality and thresholds, changing conditions, editing and removing rows. [The test](../../tests/record-browser.js) covers cancellation, history, independent requests, a saved offline copy, phone widths and accessibility.

We sent 871 distinct earlier prompts through both the previous quantity-aware catalog and the new one. All 809 previous results and 62 abstentions were identical. This checks for changed outputs and says nothing about correctness of those 809 proposals. This set informed the routing rules.

| English WikiSQL retest | Eligible | Chose a record book | All checks passed | State checks reached |
| --- | ---: | ---: | ---: | ---: |
| Full eligible set | 4,485 | 4,226 | **3,318 (73.98%)** | 36,630 |
| Unseen masked form and at least one unseen field | 350 | 319 | 183 (52.29%) | 2,120 |

Same [inclusion and scoring rules](../fields/PLAN.md). The larger set is 4,485 distinct questions retained from 15,878 test questions. The ordinary planner also considers other tasks. It passed 178 fewer than the original dedicated desk, which scored 3,496. Counting other apps and abstentions as failures keeps the denominator intact. The corresponding development result was 1,786/2,373. With 96 warm-ups, a single Node pass over all 4,485 [attempts](../results/conversation/english.jsonl) took 3.460 ms median and 7.339 ms p95 per planner call, excluding grading and rendering. These times cover the same machine as the original study, with a different execution path and number of passes.

## Local speech experiment

[Run with two local Korean recognizers](../../examples/voice/README.md#기록장-미리보기) or inspect the [follow-up protocol](PLAN.md). The normal standalone file has browser speech if supported. The opt-in record recognizer needs the local server. A provisional form can be edited before recognition finishes. If its schema changes or recognition fails while the user is typing, keep the edited form. A different recognized record book can be opened explicitly. [Browser test](../../tests/record-draft-browser.js).

A separate, **exposed development run** using [the earlier 40 recordings](../results/conversation/dev-drafts.jsonl) in the main demo with draft recognition produced 16, 22, 26 and 26 stable successes by the end, +250 ms, +2 seconds and final. There were 281 checks of actual row and filter edits and initial states. The corresponding latest samples were 17, 23, 26 and 26. The last question briefly passed and then lost its correct interpretation. One stale callback on question 32 sampled a newer transcript twice. The new procedure cancels superseded callbacks. These development logs predate the edited-form protection and the live-source fingerprint. Their `main` field is the standalone HTML digest. The test loaded live sources.

## 한국어

[기본 데모](../../demo/Daero.zip?raw=true)에서 **더 보기 → 상품 조회**를 누르거나 “파란 제품 중 재고가 열 개 미만인 상품의 이름을 보고 싶어”라고 입력하세요. 색상이 파랑인 물잔 8개와 큰 접시 10개를 기록하면 물잔만 나옵니다. **미만 재고**를 11로 바꾸면 두 상품이 모두 보입니다. 원본에서 행을 눌러 수정하거나 삭제할 수 있습니다. **명세 → HTML 저장**은 초기 앱만 저장합니다. 입력한 기록은 파일에 담기지 않습니다.

이미 읽은 한국어 문장 40개를 다시 검사한 결과는 글 입력 28→39개, 기존 추가 인식 방식의 마지막 문장 23→29개입니다. 후자는 저장한 인식 문장을 새 해석기에 넣은 실험입니다. 음성 속도를 새로 잰 결과로 해석할 수 없습니다. 항목 이름과 숫자, 조건이 틀릴 수 있으니 **설계 보기**에서 확인하세요.

[처음 본 40개 질문](RESULTS.md#한국어)에서는 글 입력이 18개, 음성 종료 2초 뒤에는 기본 9개와 초안 10개가 통과했습니다. [비교 화면](../../demo/Daero-records.zip?raw=true)에서 인식 결과와 실제로 통과한 앱을 확인할 수 있습니다.

[음성 실험 실행 방법](../../examples/voice/README.md#기록장-미리보기) · [새 평가 계획](PLAN.md) · 한 문장 모드에서 음성 인식 중 먼저 기록을 입력했다면, 나중에 들은 문장이 다른 기록장을 제안해도 편집하던 앱을 유지합니다. 기록은 탭을 새로고침하면 사라집니다.

## Reproduction

From the root after `npm ci` with Node 22 or later, use the following commands. The Playwright commands accept a system Chromium in `CHROMIUM_PATH`.

```sh
node scripts/records.js --check
node research/conversation/routing.js --check
node --test tests/records.test.js
npm run build
node tests/record-browser.js
node research/conversation/play.js research/fields/goals.jsonl /tmp/daero-retest.jsonl
```

The routing check validates the stored Korean measurements, scores both sets of old final transcripts and verifies previous choices. For English, prepare train, dev and test in `$W` using the [original instructions](../fields/README.md). Run `node research/conversation/english.js test "$W"` to recompute the two groups, check counts against the saved summaries and print new timings. Raw English data stays outside Git.

Optional training used Python 3.12, PyTorch 2.8.0 CPU and NumPy 2.5.5. Use a fresh output directory. Numerical libraries and processors can affect training. The checked-in weights have SHA-256 `6c3a70d034431d3e1d7b6ae7974150229d64f2e47bae2103001f3194626fbb25`.

```sh
work=$(mktemp -d)
node research/conversation/examples.js "$work"
python3 research/fields/train_parser.py "$work" focus --width 48 --depth 6 --epochs 22 --threads 2 --seed 390125
node research/conversation/diagnostic.js research/results/fields "$work/focus-22.bin"
```

The diagnostic bypasses catalog routing and reuses old frame timestamps for development only. The Markdown catalog and the SDK have no dependency on Python.
