# Four voices, 40 new questions, 80 attempts

[Open the offline comparison](../../demo/Daero-records.zip?raw=true) · [한국어](#한국어) · [Protocol](PLAN.md) · [Frozen code and questions](https://github.com/goonbamm/realtime-genapp/tree/2be09e9abe53f45689d37f1b5814afc18afa0382/research/conversation)

**The experiment missed its targets.** Broadening early speech review raised stable successes by 250 ms from 2 to 6. At two seconds the difference was a single request. Even exact written questions passed on only 18/40. A correct transcription alone cannot resolve the remaining 22 failures with this planner.

| First run on the same 40 questions | At speech end | By +250 ms | By +2 s | Final | Visible state checks passed |
| --- | ---: | ---: | ---: | ---: | ---: |
| Standard | 2 | 2 | 9 | 9 | 99 |
| Drafts | 6 | 6 | 10 | 10 | 114 |
| Drafts only / standard only | 5 / 1 | 5 / 1 | 2 / 1 | 2 / 1 | |
| Both / neither | 1 / 33 | 1 / 33 | 8 / 29 | 8 / 29 | |
| Complete text | | | | 18 | 209 |

Only the relative +250 ms condition passed. We needed 20 with drafts by then, 32 by two seconds and 32 with text. No more than 18 were successful on text, compared with 39 on the [previously inspected questions](README.md). Those sets have different prompts, speakers and difficulty. They do not measure a change in the same population. These new prompts were written by the developer and fixed before any inference. All 40 were retained.

| Group, 10 each | Typed | Standard at end / +250 ms / +2 s / final | Drafts at end / +250 ms / +2 s / final |
| --- | ---: | ---: | ---: |
| Context | 9 | 1 / 1 / 5 / 5 | 3 / 3 / 5 / 5 |
| Measurements | 2 | 1 / 1 / 2 / 2 | 1 / 1 / 1 / 1 |
| Multiple conditions | 7 | 0 / 0 / 2 / 2 | 2 / 2 / 4 / 4 |
| Implicit properties | 0 | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 |

## What the timing means

The standard and draft arms used the same 180.692 seconds of synthetic Korean, played in real time. The browser saw only audio. Startup was excluded. The [protocol](PLAN.md) defines the end clock and the four cuts. A successful frame needs a matching result, field names and types, conditions, initial values and enabled controls. Every subsequent sampled frame must still pass. We also require the final source and the answers and row counts after real DOM edits. The 520 standard and 507 draft screen samples come from 524 and 509 transcript events. Faster replacements can skip samples. Input dispatch and the second animation frame approximate browser readiness. The test cannot establish the physical display time.

| Timing in ms, nearest-rank median / p95 | Standard | Drafts |
| --- | ---: | ---: |
| Final observed screen, all 40 | 1,840.2 / 2,113.7 | 1,785.9 / 2,003.0 |
| Stable screen, successes only | 392.3 / 602.0 (9) | −39.6 / 1,742.6 (10) |
| Latest sample matched at each cut, even if later lost | 5 / 2 / 9 / 9 | 7 / 8 / 10 / 10 |

A negative time means before speech ended. The conditional times describe different small subsets. They do not imply a subsecond app for the average request. On questions 26 and 27 standard once displayed a match and lost it. Drafts lost one on 28. Drafts on question 04 reached the prescribed manual stop at +2.4 s of the browser's playback-end event. That trial still passed because an earlier sample stayed correct. No recognizer finished before the utterance or failed with a transport error.

The standalone text build received the 40 questions in one offline page. Across **all attempts**, including the first and failures, synchronous input and submit took 12.7 / 31.8 ms, and time through the second frame was 25.1 / 40.6 ms. There is no microphone or recognition in this measurement. The renderer can keep an older app visible when the current question is unrecognized. That does not solve the new request.

## Inspect the disagreements

- **07** concerned the total spent on marathon entry fees. Drafts first held the right book 171.2 ms before speech end. Standard reached it 281.1 ms after the end.
- **18** concerned restaurants with at least eight people waiting. Standard worked. Drafts received a much shorter primary transcript about ten people. Its final reviewer also produced the full sentence with eight people. The client refused a conflicting number and the trial failed.
- **25** asked for the minimum interval on a circular bus route in the clockwise direction. A single literal, 시개 instead of 시계, failed standard. Drafts kept both conditions and passed.
- **38** asked for average steps on rainy days. Both recognizers delivered the same words as the prompt. The planner did not supply the missing weather field, rain value and step measure. All three attempts failed.

Of the 18 questions that worked in text, eight succeeded in both speech arms, three in one arm and seven in neither. No successful speech trial rescued a failed text question. A post-hoc check finds an exact text interpretation among the two final review candidates for just two standard failures and three draft failures. These possibilities get no credit. The two policies differ in several settings, so this test cannot identify the effect of any one of them. There is one pair per item with four synthetic voices and no human speakers. The timing and transcription can vary by run.

## 한국어

[압축 파일](../../demo/Daero-records.zip?raw=true)을 풀고 **Daero-records.html**을 여세요. 07번은 초안 방식이 먼저 통과하고 18번은 기본 방식만 통과합니다. 시점을 움직여 보고 아래에서 통과한 기록장에 값을 넣어 보세요. 38번은 두 방식 모두 문장을 정확히 들었지만 ‘비 오는 날’을 검색 조건으로 만들지 못했습니다. 이때 열 수 있는 정답 예시는 따로 준비한 채점용 프로그램입니다. 녹음은 포함하지 않았습니다.

같은 음성 40개에서 말끝 250ms 뒤의 성공은 2개에서 6개, 2초 뒤에는 9개에서 10개로 늘었습니다. 글 입력도 18개만 통과해 사전에 정한 네 목표 가운데 하나만 달성했습니다. 정답인 화면이 잠깐 보였다가 바뀐 경우는 통과에서 제외했습니다. 특정 종류의 새 기록장에 대한 시험으로, 모든 앱이나 실제 사용자 환경의 성공률을 뜻하지 않습니다.

## Verification

[Typed](../results/conversation/first-typed.jsonl) · [Standard](../results/conversation/first-standard.jsonl) · [Drafts](../results/conversation/first-drafts.jsonl) · [Full report with hashes, speaker counts and per-item timing](../results/conversation/first-report.json)

Node 24.22.3, Chromium 156.0.8078.79, Intel Xeon Platinum 8573C. The [frozen script](https://github.com/goonbamm/realtime-genapp/blob/2be09e9abe53f45689d37f1b5814afc18afa0382/research/conversation/listen.js) hashes the live sources and both recognizers. The offline artifact has its own digest. Use the frozen commit for a new measurement following [the procedure](PLAN.md). To verify and explore the published first result on this revision after `npm ci`, run the following.

```sh
npm run report:records
node research/conversation/diagnose.js --all
node research/conversation/viewer.js
node tests/conversation-browser.js
```

`npm run report:records -- --audio=/path/to/wav` additionally checks the original audio hashes. Speech generation may vary across environments. The [viewer test](../../tests/conversation-browser.js) checks 320 cut decisions, opens all 37 successful apps across the three conditions and 40 reference programs, and edits each reference. It also checks isolation from the network, filters, seeking, four viewport widths and automated accessibility rules.
