# OpenUI의 조작 시각이 빠진 경우에도 무엇을 알 수 있나

[English](#english) · [모든 형식과 문항별 시간](TABLES.md) · [48문항 원 실험](../six/README.md) · [24문항 추가 실험](../transfer/README.md)

같은 한국어 계산 요청에 대해 **Daero program의 첫 정답 조작까지 걸린 시간이 OpenUI Lang의 답변 생성 시간보다 짧은 경우가 48개 중 33개**였다. 반대 방향은 7~9개다. 이 비교에는 틀린 답도 분모에 남겼다. 각 형식을 차례로 실행했으므로 같은 요청을 건넨 시점부터의 경과 시간을 비교한다.

두 입력에서 최종 통과 수는 명칭 기호를 허용하면 **OpenUI가 44개, Daero가 42개**다. 성공하는 앱이 많더라도 더 일찍 조작할 수 있는 앱의 수는 다를 수 있다. 이번 분석은 기존 답을 본 뒤 추가했다. [사전에 정한 30초 판정](../six/PROTOCOL.ko.md)은 유지한다.

## 조작 시간을 다시 측정하지 않은 이유

공통 실행기는 답변 전체를 받은 뒤에야 앱을 그린다. [첫 생성](../six/run.py#L191-L235)에서 사용자 요청이 들어온 순간부터 생성 완료까지의 시간은 모든 답에 남았다. [브라우저 조작](../six/run.py#L101-L121)은 입력을 바꿔 정확한 결과가 두 프레임 뒤에도 유지된 시점까지 잰다. 이후 이름·순서·초기값과 추가 수정 검사 중 하나라도 실패하면 해당 조작을 인정하지 않는다.

OpenUI 명칭에 있는 일부 기호 때문에 원래 채점기가 [두 입력 4개](../../results/comparison/six/labels.json)와 [세 입력 2개](../../results/comparison/transfer/labels.json)를 브라우저에 보내지 않았다. 명칭 허용 범위를 넓혀 원문을 재실행하자 여섯 개 모두 통과했다. 그때의 조작 시간을 최초 생성 시간에 더하면 다른 실행의 시간을 섞게 된다.

- **시각을 모르는 경우**에는 해당 답의 생성 완료가 가능한 가장 빠른 조작 시각이다. 얼마나 더 늦어질지는 가정하지 않는다. 다른 모든 관측은 원래대로 둔다.
- **먼저 쓸 수 있는 앱**은 한 형식의 통과한 조작 시간이 상대의 생성 완료 시간보다 엄격하게 짧을 때 센다. 반대로 비교할 때도 같은 규칙을 쓴다. 둘 다 조건을 충족하지 못할 수도 있다.
- **공통 성공의 시간 차이**는 두 앱이 모두 통과한 문항에서 OpenUI의 조작 시간에서 Daero의 조작 시간을 뺀 값이다. 미측정 시간을 모두 최솟값에 두고 구한 중앙값이 하한이다. 모두 충분히 늦게 두고 구한 중앙값이 상한이다. 이 구간은 누락으로 생기는 범위를 표시한다. 표본 오차를 추정하려면 다른 자료가 필요하다.

가령 [B15](../../results/comparison/six/qwen.jsonl#L153-L155)에서는 Daero의 조작이 15.923초에 확인됐다. OpenUI의 생성이 끝난 시각은 20.843초여서 조작 시간을 몰라도 선후가 정해진다. 반면 [A12](../../results/comparison/six/qwen.jsonl#L263-L271)에서 Daero 조작은 19.759초, OpenUI 생성은 18.103초다. 여기서는 어느 쪽 조작이 빨랐는지 알 수 없다.

## 두 입력과 세 입력은 별개로 집계했다

| 명칭 기호 허용 후 | 두 입력 · 48문항 | 세 입력 · 24문항 |
| --- | ---: | ---: |
| 최종 통과 · Daero program / OpenUI | 42 / 44 | 17 / 15 |
| Daero의 정답 조작이 OpenUI 생성보다 빠름 | 33 | 15 |
| OpenUI의 정답 조작이 Daero 생성보다 빠름 | 7~9 | 1 |
| 공통 통과 중 Daero 조작이 빠름 | 31~33 / 39 | 11 / 12 |
| 공통 통과에서 시간 차이 중앙값 | 2.448~2.563초 | 5.005~5.651초 |

**전체 문항의 절반이 성공하는 최소 시간**은 두 입력에서 Daero program 17.985초, OpenUI 19.807~20.451초다. 세 입력에서는 각각 24.118초와 28.821~30.691초다. 각 문항에 동일한 시간 한도를 적용해 통과 수가 24개 또는 12개에 처음 도달하는 지점이다. 통과한 문항만의 중앙값과 구별한다.

짧은 Daero outline도 같은 방식으로 비교했다. 두 입력에서 37개의 정답 조작이 program의 생성 완료보다 빨랐다. 반대 방향은 0개였다. 반면 outline의 최종 통과는 37개로 program보다 5개 적었다. [모든 형식의 표](TABLES.md)에 같은 기준을 적용했다.

두 실험 모두 CPU 두 스레드와 예열한 Qwen3-4B-Instruct-2507 Q4_K_M을 썼다. 각 형식에 한 번씩만 요청했다. 형식마다 구문과 지시문이 달랐고, 두 입력 48개 중 38개, 세 입력 24개 중 18개에서 Daero program을 OpenUI보다 먼저 실행했다. [순서별 수치](TABLES.md)를 따로 실었다. 이 결과의 적용 범위는 전체 응답을 기다리는 특정 연결 방식이다. 생성 중 부분 UI를 그리면 비교의 전제가 달라진다.

## 재현

저장소 루트에서 첫 명령은 원자료와 표를 검증한다. 두 번째 명령은 누락된 시각마다 가장 빠른 경우와 매우 늦은 경우를 조합해 두 입력 16가지와 세 입력 4가지를 따로 확인한다. 세 번째 명령은 해당 실험들의 원답·관측값과 상위 결과표까지 검사한다.

```sh
python3 research/comparison/latency/tables.py --check
python3 research/comparison/latency/test_bounds.py
python3 research/verify_benchmarks.py --only comparison
```

두 입력 실험의 [시간별 통과 수 그래프](../../../docs/media/daero-first-edit-ko.svg)는 원래 검사를 통과한 문항의 첫 조작 시각에서만 한 계단씩 올라간다. 회색 선은 아직 통과한 앱이 없는 구간을 가리킨다. 각 형식의 수가 마지막으로 바뀐 뒤에는 100초까지 유지된다. [추가 통과한 OpenUI 네 건과 A2UI 한 건](../json-audit/README.md)은 원래 조작 시각이 없어 곡선에서 뺐다. 보조 비교인 outline도 표시하지 않았다. 그래프 아래에는 사후 최종 통과 수를 따로 적었다.

`python3 research/comparison/latency/curve.py --check`로 두 언어의 SVG를 원자료와 대조한다. `--write`를 쓰면 두 파일을 다시 생성한다.

## English

We compared the elapsed time to a verified first edit with the other format’s time to finish generating a reply for the same request. This works because this harness waits for the entire reply. All failures stay in the denominator. On **33 of 48** two-input requests, Daero program passed all checks and its first edit took less time than OpenUI Lang took to finish generation. The reverse held on **7 to 9** requests. For three inputs the corresponding counts were **15 of 24** and **1 of 24**.

The [two-input curves](../../../docs/media/daero-first-edit-en.svg) step up at each original passing edit. The gray baseline shows zero passes until each format’s first success. We omit the secondary outline format and never assign times to replies recovered during replay. Run `python3 research/comparison/latency/curve.py --check` to compare both SVG files with the original observations or use `--write` to rebuild them.

The original label filter blocked six valid OpenUI replies across the two studies. A replay recovered their verdicts. Their original edit times remain unknown. We bound each by its generation time from below and leave it unbounded above, keeping all other observations fixed. Of the 39 shared two-input passes under that label rule, Daero had the earlier edit in 31 to 33. The paired median difference in its favor ranges from 2.448 to 2.563 seconds. **OpenUI had more final two-input passes** under this rule, 44 versus 42. The [tables](TABLES.md) include individual receipts and execution order. These descriptive bounds address missing times only. They do not change the original 30-second test or establish performance on new users, hardware or streaming implementations.
