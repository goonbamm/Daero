# 세 입력 계산기에서 출력 길이와 정확도 비교

[English](#english) · [결과표](TABLES.md) · [사전 계획](PROTOCOL.ko.md) · [문항](goals.json) · [모델 원문과 재실행](../../results/comparison/transfer) · [재현](REPRODUCE.md) · [편집기 다운로드](../../../demo/Daero-calculator-benchmark.zip?raw=true)

**답을 짧게 쓰면 빨라졌지만 계산 오류가 늘었다.** 같은 Qwen이 Daero program 대신 compact를 쓰자 생성 시간 중앙값이 22.06초에서 13.60초로 38.35% 줄었다. 최종 통과 수는 17개에서 12개로 감소했다. [계획](PROTOCOL.ko.md)에서 정한 두 조건 중 20% 단축은 충족했고 정답 수 유지는 충족하지 못했다. 기본 형식과 제품 코드는 그대로 유지한다.

## 무슨 차이인가

“단가와 수량을 넣으면 배송비까지 얼마를 내야 할까?”라는 요청에 대해 모델이 입력의 의미와 총액 계산식을 추론한다고 가정하자. program은 식에서 입력 이름을 반복한다.

```text
app 결제액
num 단가 = 1
num 수량 = 1
num 배송비 = 1
show 결제액 = 단가 * 수량 + 배송비
```

[compact](compact.js)는 한 번 쓴 입력 이름을 왼쪽부터 a, b, c로 참조한다. 아래는 직접 만든 예시다.

```text
단가|수량|배송비|결제액|a*b+c
```

변환기는 식을 사칙연산과 숫자, 참조로 분해하고, 사용하지 않았거나 없는 입력을 거절한다. 기본값 1에서 유한한 식인지도 확인한다. 그 뒤 Daero, OpenUI Lang, json-render 또는 A2UI용 명세로 바꾼다. 수식 원문을 JavaScript로 실행하지 않는다. **수식이 문법에 맞더라도 요청에 맞는지는 별도 문제다.**

## 같은 모델로 직접 생성한 결과

| 형식 | 10초 내 | 15초 내 | 30초 내 | 최종 통과 | 생성 p50 | 생성 p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Daero program | 0/24 | 0/24 | 15/24 | 17/24 | 22.06초 | 30.40초 |
| OpenUI Lang | 0/24 | 0/24 | 11/24 | 13/24 | 25.67초 | 36.14초 |
| Daero outline | 0/24 | 6/24 | 11/24 | 11/24 | 14.80초 | 25.25초 |
| Daero compact | 0/24 | 8/24 | 12/24 | 12/24 | 13.60초 | 19.94초 |

[두 입력 주 실험](../six/README.md)의 처음 세 묶음을 확인한 뒤 [추가 질문과 생성 형식](https://github.com/goonbamm/Daero/commit/5221963)을 정했다. 새 AI 작성자 두 명이 한국어 계산 요청을 12개씩 만들었다. 입력은 세 개, 결과는 하나이며, 연산 횟수 2·3·4회가 각각 8개다. 공통 지점에서 계산 결과가 같은 식을 묶으면 23개 수식군이다. [이전 자료 및 예제 376,148행과 파일 132개](overlap.json)를 대조해 정규화한 문장이 같은 경우가 없음을 확인했다. 같은 의미와 모델의 사전 학습 자료까지 배제한 것은 아니다.

[출제·실행 코드와 정답 고정](https://github.com/goonbamm/Daero/commit/3af20bb8a1d752a7f0b6a91a6d8a05f28ea43098) 후 예열된 CPU 두 스레드에서 Qwen3-4B-Instruct-2507 Q4_K_M, 온도 0, 시드 23, 형식별 예시 한 개, 최대 320토큰·240초, 요청당 한 번의 조건을 유지했다. [전체 지시문](formats.json)에는 형식과 입력 수, 기본값 조건이 있다. 모델은 사용자 요청만 보고 수식을 정한다. 첫 입력 변경의 결과가 두 프레임 유지된 시각을 기록한 뒤, 초기값, 표시 이름과 순서, 네 입력 조합, 마지막 값 유지, 한 칸씩 세 번의 변경까지 검사한다. 시간 안에 성공하려면 이 조건을 전부 통과해야 한다. 생성 완료 시간에는 실패도 포함한다.

- 24문항 중 compact만 맞힌 요청은 2개, program만 맞힌 요청은 7개였다. 10개는 둘 다 맞혔고 5개는 둘 다 틀렸다. 생성 토큰 중앙값은 61.5에서 29로 줄었다. 응답 순서를 회전했지만 compact를 program보다 먼저 실행한 경우가 18개였다. [순서별 결과](TABLES.md)에서 두 순서 모두 생성 시간 차이 중앙값이 음수였다.
- 15초 안에 성공한 수는 compact 8개, program 0개다. 30초에서는 각각 12개와 15개로 순서가 바뀐다. **네 번 연산하는 요청**에서는 compact 1/8, program 5/8이었다. 소규모 부가 지표다. OpenUI와의 우위나 모든 앱에서의 속도를 검정하는 실험은 아니다.
- 따옴표 안의 **²** 때문에 [OpenUI 원문 두 개](../../results/comparison/transfer/labels.json)가 실행 전에 걸러졌다. 이름에 단위 기호를 허용한 별도 재실행에서 D05와 D10이 둘 다 통과해 OpenUI의 최종 성공은 15/24가 됐다. 원래 조작 시각이 없는 두 건은 시간별 통과 수에 포함하지 않았다.
- 총 96개 응답의 원문과 조작 결과를 오프라인 브라우저로 재확인했다. 원래 통과 여부와 관측값이 모두 일치했다. 응답 재생성은 없었다.

[누락된 조작 시각의 범위](../latency/README.md)도 확인했다. 명칭 기호를 허용하면 Daero program과 OpenUI가 함께 맞힌 문항이 12개다. 재검사로 추가된 두 답은 OpenUI 생성이 끝나기까지 걸린 시간이 이미 program의 첫 정답 조작 시간보다 길었다. 공통 통과 12개 중 program의 조작이 빠른 문항은 11개다.

## 실패를 어떻게 해석해야 하나

[수식 대조](../equivalence/README.md)에서 입력 순서대로 맞는 계산을 한 답은 program 17/24, OpenUI 19/24, outline 13/24, compact 13/24였다. 명칭에 단위 기호를 허용한 OpenUI 2개가 포함돼 있다. 실행하지 못한 답은 식 일치 건수에 넣지 않았다. 식이 같아도 명칭이나 초기값이 다르면 앱 동작 검사에 실패한다.

compact 실패 12건 중 첫 오류는 초기 상태 8건, 후속 계산 1건, 명칭 1건, 허용 문법 밖 2건이었다. 숫자 초기값은 변환기가 1로 채운다. 초기 상태 오류는 이 값에서 결과가 이미 틀렸다는 뜻이다. 컴파일 오류만 모두 없애도 정답 부족을 설명할 수 없다.

| 요청 | 원문에서 확인한 동작 |
| --- | --- |
| [C04 · 견과류 값](../../results/comparison/transfer/three.jsonl#L59-L61) | 전체에서 빈 용기 무게를 뺀 뒤 단가를 곱해야 한다. compact는 `a-b*c`로 썼다. 전체 9, 빈 용기 4, 단가 2를 넣으면 정답 10 대신 1이 나온다. program은 `(a-b)*c`를 썼다. |
| [C07 · 운동장 걷기](../../results/comparison/transfer/three.jsonl#L67-L73) | compact의 `2*(a+b)*c`는 맞았다. program은 세로에만 바퀴 수를 곱해 한 바퀴에서는 보이지 않던 오류가 드러났다. |
| [C10 · 러닝머신](../../results/comparison/transfer/three.jsonl#L123-L125) | 속도는 시속이고 입력 시간은 분이다. compact는 60 대신 100으로 나눴다. |
| [D09 · 불량률](../../results/comparison/transfer/three.jsonl#L155-L157) | 두 형식 모두 생산량, 가동 시간과 불량률로 양품 수를 계산했다. 첫 조작은 compact가 13.76초, program이 24.67초였다. |

## 한 번 생성한 식을 네 실행기에서 쓰기

compact 응답 24개 중 22개를 명세로 바꿀 수 있었다. 같은 원문을 OpenUI, json-render, A2UI로 변환한 뒤 실제 입력을 편집하면 **각각 12/22개**, 실패를 포함한 전체에서는 **각각 12/24개**가 통과했다. Daero와 통과 여부가 달라진 문항은 없었다. 모델이 세 형식을 직접 쓴 경우의 점수와 구분한다. 준비한 [정답 앱 168개](controls.json)와 [입력 1~6칸을 포함한 수작업 예제 32개](check-ports.mjs)도 별도 검증했다.

[오프라인 편집기](../../../demo/Daero-calculator-benchmark.zip?raw=true)를 열고 **한 줄 계산기**에서 C04를 선택한다. 마지막 식을 `(a-b)*c`로 직접 고쳐 볼 수 있다. 아래 목록에서 변환할 형식을 바꿔도 같은 식을 사용한다. 편집한 예시는 측정 점수에 반영하지 않는다.

저장소에서 다음 코드로 변환할 수도 있다. 컴파일러는 일반적인 산술 계산에 필요한 숫자 입력 1~6개, 결과 1개를 지원한다. 외부 상태, 부작용, 조건 분기와 임의 코드는 지원하지 않는다.

```js
import { compileCalculator } from './research/comparison/transfer/compact.js'

const line = '단가|수량|배송비|결제액|a*b+c'
for (const target of ['daero', 'openui', 'jsonRender', 'a2ui']) {
  const source = compileCalculator(line, target)
  if (source !== null) console.log(target, source)
}
```

다음 검증에서는 **단위와 연산 순서를 명시하는 짧은 중간 표현**을 시험할 가치가 있다. 모델이 분을 시간으로 변환했는지, 어느 결과에 바퀴 수를 곱했는지 브라우저에 보여 주기 전에 검사할 수 있어야 한다. 새 출제와 균형 잡힌 실행 순서가 필요하다. 여기서 발견한 반례는 이후 공개 회귀 테스트에만 쓴다.

## English

On 24 new three-input calculators, compact reduced median generation time from 22.06 to 13.60 seconds and final passes fell from 17 to 12. The combined target failed. The 15-second pass counts favored compact, 8 to 0, while the 30-second counts favored program, 15 to 12. Four-operation requests were particularly difficult for compact. OpenUI had 13 direct passes and 15 after separately admitting unit symbols in two labels. The original edit times for those two are unknown.

Of 24 compact replies, 22 compiled and the same 12 passed in Daero, OpenUI Lang, json-render and A2UI Lit. The four renderers agreed on each verdict, including failures. These are portability results from the same generated expressions. They do not measure direct generation in those formats. [Reproduction instructions](REPRODUCE.md) · [Offline editor](../../../demo/Daero-calculator-benchmark.zip?raw=true)
