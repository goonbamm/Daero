# 어떤 형식이 먼저 쓸 수 있는 계산 앱을 만드는가?

[English](#english) · [전체 표](TABLES.md) · [문항과 정답](goals.json) · [원문과 브라우저 관측](../../results/comparison/six) · [재현](REPRODUCE.md) · [오프라인 비교 도구](../../../demo/Daero-calculator-benchmark.zip?raw=true)

한국어 계산 요청 48개를 같은 모델에 한 번씩 제시했다. **30초 안에 첫 조작이 확인되고 모든 검사를 통과한 앱**은 Daero program 41개, OpenUI Lang 40개, json-render와 A2UI Lit 각 0개였다. 기다리는 시간을 늘리면 고정 채점에서 각각 42개, 40개, 26개, 28개가 통과했다. [거절된 답을 재검사](../json-audit/README.md)하자 **OpenUI는 44개, A2UI Lit은 29개**로 올라갔다.

[실행 전에 정한 기준](PROTOCOL.ko.md)을 충족한 비교 대상은 **json-render와 A2UI Lit 두 개**다. OpenUI Lang과의 차이는 한 문항이다. 이 결과로 사용자가 말하는 즉시 임의의 앱을 만들 수 있다고 결론 내릴 수 없다. 1초 안에 올바른 앱을 만든 형식은 없었다.

## 같은 요청에 같은 모델을 썼다

| 형식 | 30초 안에 통과 | 최종 통과 | 모든 답의 생성 시간 중앙값 | 응답 토큰 중앙값 |
| --- | ---: | ---: | ---: | ---: |
| **Daero program** | **41/48** | **42/48** | 17.15초 | 44 |
| OpenUI Lang | 40/48 | 40/48 | 19.76초 | 51 |
| json-render | 0/48 | 26/48 | 43.52초 | 129 |
| A2UI · Lit | 0/48 | 28/48 | 59.34초 | 179.5 |
| Daero outline · 보조 비교 | 37/48 | 37/48 | 11.98초 | 25 |

![30초까지 Daero 41개와 OpenUI 40개가 통과했고 json-render와 A2UI는 30초 이후에 처음 통과했다.](../../../docs/media/daero-first-edit-ko.svg)

**모델**은 Qwen3-4B-Instruct-2507 Q4_K_M이다. 앱에 기본으로 들어가는 [브라우저 설계기](../../../README.ko.md#어떤-모델을-쓰나요)는 껐다. 각 형식에 숫자 입력 두 개, 초기값 1, 결과 한 개를 지시하고 같은 종류의 합산 예제를 한 개씩 줬다. 모델은 사용자의 한국어 요청에서 이름과 계산식을 추론했다. 정답, 문항별 추가 힌트, 생성 중 문법 제약, 자동 수정, 재시도는 없었다. [형식별 지시문](../pilot7.json)과 [실행 순서](lock.json)를 공개한다.

**실행기**는 Daero 0.7.0, OpenUI React Lang 1.4.2, json-render Core와 React 0.24.0, A2UI Lit 0.17.3과 Web Core 0.19.1이다. 공통 기능에 필요한 호스트 컴포넌트와 연산을 제공했다. [연결 방식과 상위 프로젝트](../README.md#scope), [정확한 의존성](../package-lock.json), [허용한 문법](../score.js)을 확인할 수 있다. 이 결과는 각 라이브러리의 기본 설정이나 모든 기능을 평가한 순위로 일반화할 수 없다.

**시간**은 준비된 CPU 두 스레드에서 사용자 요청을 토큰화하기 직전에 시작했다. 모델이 답을 마치면 오프라인 Chromium에서 실행하고 입력 하나를 바꿨다. 바뀐 결과가 두 프레임 뒤에도 유지된 것을 확인한 시각을 썼다. 이후 검사에서 하나라도 실패하면 그 답은 어떤 시간 기준에서도 실패다. 생성 시간에는 오답도 포함한다. 합산 예열 90.63초와 모델 적재 8.62초는 한 번의 준비 비용이다. 형식마다 복원한 접두어의 시간도 따로 측정했다. 복원 시간을 포함해도 30초 통과 수는 같았다. 음성 인식과 생성 중 화면을 먼저 보여 주는 방식은 측정하지 않았다.

**채점**은 두 입력의 표시 순서와 이름, 결과 이름, 초기 상태, 첫 조작, 네 입력 조합, 값 유지, 한 칸씩 바꾼 뒤의 계산을 검사했다. 오차 허용 범위는 0.001이다. 단위 표시 자체와 시각적 완성도는 점수에 포함하지 않았다. 모든 시도를 분모에 남겼다. [대조 실행](controls.json)에서 정답 앱 240개와 의도적으로 바꾼 대조 20개를 먼저 확인했다.

## 무엇이 차이를 만들었나

- **생성 시간이 길다.** 첫 텍스트까지 중앙값이 3.66~4.11초, 정답에서 생성 종료부터 첫 조작 확인까지는 78~134ms였다. json-render와 A2UI의 가장 빠른 생성도 각각 34.77초와 47.50초가 걸렸다. 두 형식은 문법 검사를 전부 면제해도 이 환경에서 완성된 답을 30초 내에 제공할 수 없었다. 출력 길이와 시간이 함께 늘었지만 프롬프트와 구문도 달라 길이만의 효과로 분리할 수 없다.
- **Daero는 이름과 순서에서 자주 실패했다.** 최종 실패 여섯 개 중 첫 실패 이유는 명칭·순서 네 개, 초기 상태 두 개였다. 이름을 검사하지 않고 초기값과 모든 숫자 동작을 요구하면 45개가 맞았다. 짧게 쓰는 outline은 10초 안에 7개를 통과했지만 최종 통과가 program보다 다섯 개 적었다.
- **OpenUI와의 우열은 불확실하다.** 30초에 Daero만 성공한 7개와 OpenUI만 성공한 6개, 공통 성공 34개와 공통 실패 1개였다. 두 형식이 최종 통과한 35개 중 29개에서 Daero가 빨랐다. 문항별 첫 조작 시간 차이 중앙값은 2.45초였다. 실행 순서를 한 칸씩 돌렸지만 Daero를 먼저 실행한 경우 38개, 나중에 실행한 경우 10개로 균형이 맞지 않았다. 작성자 A의 24개에서는 18 대 21, B에서는 23 대 19였다.

### 문법 검사에 따른 차이

[고정 검사기](../score.js)는 OpenUI의 따옴표 안에도 문자 제한을 적용했다. 단위나 물음표가 있는 답 네 개를 렌더러에 보내기 전에 거절했다. 이를 라이브러리 자체의 오류로 분류할 수 없다. [추가 검사](labels.mjs)는 글자 제한을 넓힌 경우에도 표시용 이름 밖의 문법을 그대로 확인한 뒤, 모델이 쓴 바이트를 그대로 렌더러에 보낸다.

**[재검사에서 네 건 모두 통과](../../results/comparison/six/labels.json)했다.** B15의 cm³, A12의 ㎡, B17의 μm, A23의 물음표가 원인이었다. 나머지 44개의 관측값도 기존 기록과 같았다. 명칭의 문자 허용 범위만 바꾸면 최종 통과는 OpenUI 44개, Daero program 42개다. 추가 통과 답변 모두 30초 전에 생성됐으나 원래 첫 조작 시간은 없다. 따라서 30초 통과 수는 40~44개 사이로만 한정할 수 있다. 다른 실행에서 잰 시간을 합치지 않았다.

[두 JSON 형식에서 거절한 21건을 재검사](../json-audit/README.md)했다. json-render는 26개를 유지했다. A2UI는 계산에서 읽지 않는 상태값을 한 개 더 둔 A16이 통과해 29개였다. 이 답은 생성에만 70.528초가 걸렸다. 이전에 허용한 75건도 같은 결과를 냈다.

json-render와 A2UI에서 문법 검사로 거절한 13개와 8개가 각각 전부 맞았다고 가정해도 다른 판정을 유지한 최종 통과 상한은 39개와 36개다. 이 가정에서도 30초 통과 수는 바뀌지 않는다.

별도 [수식 검사](../equivalence/README.md)에서는 **두 입력의 식 일치가 Daero program과 OpenUI 모두 46/48**이었다. 명칭 기호를 허용한 관측을 포함했다. 두 식이 모두 정의되는 범위에서 같은 계산을 해도 표시 이름이나 순서, 초기값 때문에 앱 검사를 통과하지 못할 수 있다.

[미측정 조작 시간의 범위](../latency/README.md)도 따로 계산했다. 단위 기호 등을 허용하면 두 형식이 함께 통과하는 문항은 39개다. 이 중 Daero program에서 첫 정답 조작이 더 빠른 문항은 31~33개다. 나머지 관측은 유지하고 빠진 네 조작에 생성 완료 시각을 하한으로 적용했다. 원래 30초 판정은 유지한다.

### 답변에서 직접 확인하기

| 문항 | 원문에서 드러난 차이 |
| --- | --- |
| [A22 · 리본](../../results/comparison/six/qwen.jsonl#L103-L105) | 상자 둘레에 10을 더해야 한다. Daero는 10을 더했고 OpenUI는 20을 더했다. |
| [A11 · 토끼 건초](../../results/comparison/six/qwen.jsonl#L145-L147) | 모델이 Daero에서 토끼 수를 먼저 배치했다. 곱은 맞아도 요청 순서가 바뀌어 실패했다. OpenUI는 두 조건을 모두 지켰다. |
| [B19 · 반납기](../../results/comparison/six/qwen.jsonl#L479-L481) | 9권이 4분 동안 들어오면 시간당 135권이다. 두 형식 모두 60을 곱하는 단위 변환을 놓쳐 2.25를 표시했다. |
| [A05 · 빌린 책](../../results/comparison/six/qwen.jsonl#L321) | Daero가 모든 동작을 맞혔지만 첫 조작 확인이 30.484초여서 30초 판정에서 빠졌다. |

[오프라인 비교 도구](../../../demo/Daero-calculator-benchmark.zip?raw=true)를 풀고 HTML을 열면 시간 제한을 바꾸고 문항별 정답, 모델 원문과 당시 측정값을 확인할 수 있다. Daero 계산 앱에서는 직접 숫자를 바꿔 볼 수 있다. **계산기 HTML 저장**을 누르면 그 앱만 따로 저장한다. 입력값은 1부터 시작한다. 새로운 요청에서 앱을 생성하려면 [별도 로컬 모델](REPRODUCE.md#collect-a-fresh-run)이 필요하다.

<details>
<summary>B13 · 독서 모임 대관료를 나누는 실제 화면</summary>

![B13의 한국어 요청, 실행 가능한 계산기와 형식별 첫 조작 시간](../../../docs/media/daero-calculator-benchmark.png)

</details>

## 우위 판정과 신뢰 범위

[사전 계획](../SIX-HOUR.ko.md)과 [첫 생성 전 커밋](https://github.com/goonbamm/Daero/commit/4e0ca04e0b415a841f60fb46517acbb662bbaf45)에서 주 형식을 program으로 정했다. 48문항 모두 시도하고, 상대보다 30초 성공이 최소 5개 많고, 최종 통과 수도 뒤지지 않아야 한다. 추가로 문항별 양측 정확 McNemar 검정의 세 비교 Holm 보정 p가 0.05 미만이며, 수식군별 성공률 차이 평균이 양수여야 한다. 이 검정의 대상은 30초 성공이다. 최종 정확도와 생성 시간의 검정으로 해석하면 안 된다.

| 상대 | 30초 통과 수 차이 | 최종 통과 수 차이 | Holm 보정 p | 판정 |
| --- | ---: | ---: | ---: | --- |
| OpenUI Lang | +1 | +2 | 1 | 보류 |
| json-render | +41 | +16 | 2.73 × 10⁻¹² | 충족 |
| A2UI · Lit | +41 | +14 | 2.73 × 10⁻¹² | 충족 |

- **무엇이 새로웠나.** 다른 답이나 자료를 보지 않은 AI 작성자 둘이 각각 24개를 만들었다. 모든 문항에 [이전 자료 376,099행과 예제 파일 132개 대조](overlap.json)를 실시했다. 중복 노출을 포함한 행 수다. 공백과 숫자 등을 정규화한 일치는 없었다. 유사한 문장, 같은 연산과 Qwen 사전 학습 중 노출은 배제하지 못한다. 실사용자 분포를 대표하는 무작위 표본도 아니다.
- **비슷한 문제를 많이 낸 영향.** 공통 11개 입력쌍의 출력으로 묶은 수식군은 20개다. 같은 군의 요청은 독립적이지 않을 수 있다. 군을 하나씩 빼면 30초 성공 차이가 OpenUI에 대해 −1~+4개, 나머지 두 형식에 대해 +33~+41개다. [군별 민감도와 실행 순서](TABLES.md)를 함께 제시했다.
- **이름 판정의 한계.** 사후에 형식·속도·점수를 숨기고 AI 평가자 둘에게 [152개 요청과 명칭 조합](REVIEW.ko.md)을 제시했다. 145개에서 판단이 같았고 각각 대조 12개를 맞혔다. [A10](../../results/comparison/six/qwen.jsonl#L403)의 ‘요금’은 고정 채점기가 거절했으나 둘 다 인정했다. [A20](../../results/comparison/six/qwen.jsonl#L53)의 ‘냉동실유량’은 반대였다. 실제 사용자에게 검토를 받은 결과와는 구분한다.
- **숫자의 부호.** 원래 조합에서는 둘째 수가 첫째 수보다 크지 않았다. 음수 출력을 명시한 다섯 요청의 원문 25개에 영점과 양·음수의 [추가 입력 검사](../../results/comparison/six/signs.json)를 적용했다. 원래 통과한 17개는 모두 다시 통과했다.
- **실행 중 발견한 차이.** 고정 실행기에서 형식을 바꿀 때 묶음 타이머가 초기화됐다. 새 묶음을 시작할 때 최근 여덟 묶음의 평균 대신 기본값 250초를 사용했다. 별도 [진행 기록](../../results/comparison/six/progress.json)으로 여유 시간을 확인했다. 각 묶음의 실제 시작 시각으로 [두 규칙을 다시 계산](report.py)하니 모든 묶음에서 두 기준 모두 143분 이상의 여유가 있었다. 응답별 단조 시계와 절대 마감은 독립적이었다. 18:41:09~20:47:53 UTC 사이 240건을 누락 없이 한 번씩 수집했다. 반복 생성에 따른 시간 변동은 측정하지 않았다.

## 전용 모델 결과와 다음 실험

같은 48문항을 [공개 Flow와 표현 보강 시드 403](../../scale/cpu/README.md)에 직접 입력했다. 둘 다 228,428개 파라미터이며 올바른 계산 앱은 **각각 0/48**이었다. 이름, 초기값, 첫 동작을 빼고 후속 계산만 확인해도 0개였다. 공개 모델은 25개, 보강 모델은 24개를 거절했다. 이 경로는 Qwen용 지시문이나 대체 설계기를 쓰지 않는다. 거절까지 합친 검사 중앙값은 2.28ms와 2.31ms였다. 빠른 거절은 사용 가능한 앱이 아니다.

[Qwen 240건](../../results/comparison/six/qwen-audit.json)과 [직접 예측 96건](../../results/comparison/six/small-audit.json)을 브라우저에서 다시 확인했다. 원문, 관측값과 점수는 336건 모두 일치했다.

[세 입력 실험](../transfer/README.md)에서는 새 문항 24개로 명칭을 한 번만 쓰고 수식에서 위치로 참조하는 방식을 시험했다. compact는 program 대비 생성 시간 중앙값이 22.06초에서 13.60초로 줄었고 최종 통과도 17개에서 12개로 줄었다. 같은 compact 답을 네 실행기에 넣자 12개씩 같은 문항을 맞혔다. 이 결과는 위 비교 점수에 합치지 않는다.

## English

A single warm Qwen3-4B-Instruct-2507 Q4_K_M on two CPU threads generated five formats once each for 48 new Korean two-input calculators. We timed the first stable browser edit and counted it only if the app also passed every later numeric and label check. Failures stay in the denominator. Daero program passed 41/48 by 30 seconds, OpenUI Lang 40/48, json-render 0/48 and A2UI Lit 0/48. Final pass counts were 42, 40, 26 and 28. Daero outline was a secondary arm with 37 passes.

![41 Daero and 40 OpenUI calculators passed by 30 seconds. The first json-render and A2UI passes came later.](../../../docs/media/daero-first-edit-en.svg)

The [prespecified decision](PROTOCOL.ko.md) supports an advantage against the two JSON integrations **for these prompts and this deadline**. OpenUI remained inconclusive. All four replies originally rejected for characters in OpenUI labels passed unchanged under a wider display alphabet. This [post hoc replay](../../results/comparison/six/labels.json) gives 44 final OpenUI passes to Daero's 42. Those four have no original edit timestamps. The adjusted 30-second OpenUI count could be anywhere from 40 to 44. The deployed and wording-tuned 228K Flow models scored zero direct calculator passes each. The 240 Qwen trials and 96 direct predictions matched their offline replays. A batch timer reset affected progress estimation only. All groups finished well before the deadline. This test excludes speech, cold start, streaming UI, full app builders and product-wide claims.

An [audit of all 27 exclusions](../json-audit/README.md#english) also recovered one A2UI reply with an unused numeric state key. That raised its final count to 29. It took 70.528 seconds to generate and could not have met the 30-second deadline. The json-render count remained 26.

The [24-goal three-input experiment](../transfer/README.md#english) tested a shorter notation. Median generation fell 38.35% and final passes fell from 17 to 12. The offline report lets you edit both sets of calculators and save a working Daero example as a standalone HTML file.

[Reproduce the results](REPRODUCE.md) · [English summary table](../../../README.md#open-source-comparison) · [Browse the logs](../../results/comparison/six) · [Download the interactive report](../../../demo/Daero-calculator-benchmark.zip?raw=true)
