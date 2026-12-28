# When familiar fields are phrased differently

[한국어](#한국어) · [Plan](PLAN.md) · [All 40 questions](goals.jsonl) · [Observed screens](browser.jsonl) · [Demo](../../demo/Daero.zip?raw=true)

**One of 40 new Korean requests produced the intended editable app.** The goal was 32. Every question was retained. This is a test of a local model rephrasing developer-written briefs. It combines failures of the question writer and the app. It cannot estimate accuracy on human requests. The earlier 40 questions were available during development and passed 40/40 on replay.

| New wording | SDK default | SDK with inference | Shipped browser with inference |
| --- | ---: | ---: | ---: |
| Literal | 0/10 | 0/10 | 0/10 |
| Numeric | 0/10 | 1/10 | 1/10 |
| Modifier | 0/10 | 0/10 | 0/10 |
| Combined | 0/10 | 0/10 | 0/10 |
| **Total** | **0/40** | **1/40** | **1/40** |

One SDK gain and zero losses. In the browser 18 screens lacked the required controls, 14 did not match a record book, five selected the wrong result field and two had incorrect filters. Only read-13 completed all 10 of its checks. Across all references there were 442 possible checks. Incorrect designs do not get partial credit.

| Elapsed from complete text input, all 40 | Median | p95 |
| --- | ---: | ---: |
| Synchronous input and submit | 15.3 ms | 36.9 ms |
| Through the second animation frame | 27.0 ms | 52.8 ms |

The first prompt included cold planning in an already loaded tab. A fast frame can show a wrong app. These numbers include failures and say nothing about dictation time. The model generating the questions was finished before timing. Chromium 156.0.8078.79 ran offline on an Intel Xeon Platinum 8573C.

- **read-13** asks for a count with a diameter at most 20 cm. The generated filter includes the boundary and survives edits.
- **read-09** asks for mean waiting time for Tuesday dentist visits. Daero picked the correct measure but used “appointment = dentist” and omitted Tuesday.
- **read-25** asks for mean cycling speed on snowy days. This everyday wording produced no matching book.
- The writer omitted the requested sum for **read-06** and **read-23**. Eight outputs lack the requested final question mark. Some ramble or stop mid-sentence. We did not relabel, regenerate or exclude any of them.

## 한국어

**더 보기 → 비 오는 날**에서 “비 오는 날에 내가 평균 몇 걸음이나 걸었을까?”를 시험할 수 있습니다. ‘날씨 = 비’와 ‘걸음 수’라는 가정을 보여 주고, 입력한 기록에서 평균을 계산합니다. 조건을 바꾸면 결과가 다시 계산됩니다. ‘처음 해석한 조건’은 최초 제안을 보여 줍니다. 휴대폰에 저장된 걸음 수나 실제 기상 기록에 접근하지 않습니다.

기존 질문 40개에서 실패한 문장을 보고 규칙을 작성했습니다. 같은 질문으로 재검사하면 18개에서 40개로 늘었고, 오프라인 HTML에서 실제 조작 450개가 통과했습니다. 이전 합성 음성의 **마지막 인식문만** 다시 넣으면 일반 모드가 9→19개, 초안 모드가 10→20개였습니다. 이 숫자로 음성 지연 시간을 계산할 수는 없습니다. [처음 측정한 음성 80회](../conversation/RESULTS.md#한국어)에서는 말이 끝나고 250ms 안에 각각 2개와 6개가 성공했습니다.

아래의 새 시험에서는 개발자가 먼저 정한 40개의 뜻을 Qwen이 질문으로 바꿨습니다. 문장은 공개용 코드를 확정하고 나서 확인했습니다. 실제 사용자나 임의의 앱을 대표하지 않습니다. 질문 작성 모델이 조건을 바꿔도 원래 기준을 그대로 적용했습니다. 성공에는 항목명, 측정값, 비교 기호, 계산 방식과 실제 입력·수정 후 결과가 모두 맞아야 합니다. 화면 표시 시간에는 실패한 시도도 포함됩니다.

**새 문장에서는 40개 중 1개만 통과해 목표 32개에 미달했습니다.** SDK 기본 설정은 0개였습니다. 지름 20cm 이하의 화분 개수를 묻는 13번은 경계값과 기록 수정 등 10개 검사를 통과했습니다. 9번은 화요일에 치과에서 기다린 평균 시간을 물었는데 ‘요일 = 화요일’을 놓치고 ‘예약 = 치과’를 적용했습니다. 25번은 눈 온 날 자전거 평균 속도를 묻는 문장을 이해하지 못했습니다. 6번과 23번에서는 질문 생성기가 합계 요청을 빠뜨렸고 전체 8개가 물음표로 끝나지 않았습니다. 문장 생성과 앱 해석의 오류가 함께 들어 있는 결과입니다.

글을 입력한 뒤 두 번째 화면 갱신까지 중앙값 27ms, p95 52.8ms였습니다. 잘못된 앱도 빠르게 표시될 수 있으므로 이 수치를 사용 가능한 앱이 만들어지는 시간으로 해석하면 안 됩니다.

## Reproduce

The [frozen plan and implementation](https://github.com/goonbamm/realtime-genapp/tree/fd4d03427d35a2e2bbf7ef69c565d705610261c2/research/meaning) were pushed before the phrasing was reviewed. [write.py](write.py) documents the independent wording step, with llama-cpp-python 0.3.38. For the original comparison use the committed [questions](goals.jsonl) and [browser observations](browser.jsonl). Regenerating text with the same seed on a different CPU or library build may change the wording. The writer runs outside the product and is never used for scoring.

From the project root with Node 22+ and Python 3, install dependencies and check the metadata, saved screen results and both SDK planners. The last command repeats the browser trial into a fresh file, using the normal offline build. Install Playwright Chromium or set `CHROMIUM_PATH` to a local Chromium executable first.

```sh
npm ci
python3 research/meaning/write.py --output research/meaning/goals.jsonl --check
node research/meaning/report.js --verbose
npm run build
node research/conversation/play.js research/meaning/goals.jsonl /tmp/daero-retest.jsonl --infer
```

The original [development questions](../conversation/goals.jsonl) were available while the rules were written. On that set the baseline and extended SDK passed 18 and 40 respectively. All 450 edit checks also passed on the extended browser build. Replaying the last text of previously recorded speech changed 9 to 19 and 10 to 20. Those replays have no timing information. For the measured speech comparison use the [prior study](../conversation/RESULTS.md).

This is a bounded record keeper. The rules in [phrases.js](../../public/phrases.js) rewrite some expressions, then the local parser has to bind the proposed fields. The runtime recompiles the query and the UI displays its assumptions. The SDK enables this with [`{ infer: true }`](../../docs/sdk.md#record-books). It starts empty, cannot fetch personal data or live values, and does not convert measurement units.
