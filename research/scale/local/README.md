# Daero Records · 기록 앱을 만드는 한국어 모델

[English](#english) · [오프라인 데모](../../../demo/Daero-records-lab.zip?raw=true) · [80개 요청](goals.json) · [성공과 실패 전수표](TABLES.md) · [브라우저 시간](INTERACTION.md) · [재현](REPRODUCE.md) · [사전 계획](PROTOCOL.ko.md)

> 독서 모임에서 책 읽은 시간을 적고, 20분 이상 읽은 기록만 회원별로 평균 시간과 최장 시간을 알고 싶어.

이 한 문장에서 필요한 값과 조건, 계산, 동작을 골라 바로 기록할 수 있는 앱을 만든다. 한국어 기록 요청에 특화한 실험이다. **한 종류의 수치, 이름 한 칸, 조건 한 개, 통계 최대 두 개**를 다룬다. 연결 방식과 실행 가능한 연산은 개발자가 정의했다.

[![한국어 독서 시간 요청과 두 사람의 최댓값, 평균이 실시간으로 계산되는 기록 앱](../../../docs/media/daero-records-lab.png)](../../../demo/Daero-records-lab.zip?raw=true)

## 직접 실행하기

1. [ZIP](../../../demo/Daero-records-lab.zip?raw=true)을 풀고 **Daero-records-lab.html**을 연다. 모델과 실행기가 들어 있다. 브라우저 안에서 동작하며 입력을 전송하지 않는다.
2. 처음 들어 있는 여섯 건에서 민서의 평균은 31분, 지호의 평균은 27분이다. 기준을 20에서 25로 올리면 각각 42분과 30분으로 바뀐다. **빈 앱으로 시작**하면 직접 기록할 수 있다. **HTML 저장**은 입력 기록을 제외한 독립 앱을 만든다.
3. 목적을 다른 한국어 문장으로 바꾼다. **모델이 읽은 뜻**에서 단위와 집계, 조건을 확인한다. 글자 밑줄은 선택한 연산의 위치별 점수가 가장 높았던 곳이다. 한 글자에 그 선택의 원인이 전부 담긴다는 뜻은 아니다.
4. **시험 결과 비교**에서 M23을 연다. 20kg 이상인 자루만 골라 밭별 최대 무게와 평균 무게를 요청했다. 같은 문항에서 이 모델만 둘 다 계산했다. **놓친 정답**과 **외부 연동**을 고르면 실패도 볼 수 있다. 시험 탭은 첫 실행 당시의 프로그램을 재생한다.

앱을 닫으면 입력은 사라진다. 사용 중인 기록을 보존해야 한다면 다른 곳에 저장한다. 숫자를 잘못된 기준으로 읽거나 통계를 빠뜨릴 수 있다. 외부 계정이나 데이터베이스에 접근할 수 없다. 실제 사용자 정보는 입력하지 않는 편이 좋다.

## 무엇을 직접 학습했나

[공개 Flow](../../flow/README.md)는 228,428개 파라미터의 Transformer다. 이번 모델은 별도로 학습한 **희소 선형 분류기 두 개**를 결합한다. 브라우저에서 외부 언어 모델을 호출하지 않는다. [계산 앱 형식 비교](../../comparison/six/README.md)에 사용한 Qwen과 과제, 모델, 평가 방법이 다르다.

| 단계 | 독서 모임 예시에 적용한 결과 | 담당 |
| --- | --- | --- |
| 목적과 수치 | 시간 기록, 기준 20, 비교 ≥ | [문장 분류기](../factors/reader.js)와 숫자 읽기 |
| 범위와 통계 | 이름별, 최댓값과 평균 | [위치별 점수](positions.js) |
| 상태와 행동 | 이름·시간 입력, 기록 배열에 추가, 행 삭제 | [그래프 조립](../factors/reader.js) |
| 계산과 화면 | 조건을 통과한 기록을 묶고 결과 표를 다시 계산 | [컴파일러](../../../public/flow-ops.js)와 [기존 UI](../../../public/program-view.js) |

[문장 분류 실험](../factors/README.md)에서 집계 둘을 동시에 맞히기 어려웠다. 이번에는 글자마다 그 위치를 포함하는 1~4글자 조각을 본다. 정규화한 문장의 각 위치에 대해 합계·평균·최소·최대·건수·그룹 구분의 점수를 낸다. 같은 조각과 중심 위치에는 문장 어디에서나 같은 가중치를 쓴다. 통계마다 근거를 독립적으로 모으므로 둘 이상이 선택될 수 있다.

위치 점수가 `z[i]`일 때 해당 연산의 전체 점수는 `sum(exp(z[i])) / (1 + sum(exp(z[i])))`이다. 정답 연산만 알 때는 모든 위치를 합쳐 학습한다. 구절에 핵심 표현이 표시된 경우에는 그 가운데 글자에 높은 점수를 주도록 학습한다. 이 점수는 실제 정답 확률을 보장하지 않는다. 두 모델 공통 선택 기준은 [개발용 문장 32개와 합성 검증 654개](model/calibration.json)로 정했다.

- **학습 자료**는 기존 공개 Flow의 32,768행이다. 이 중 기록 요청 20,735행과 기존 짧은 구절 중 126개가 위치 학습에 쓰였다. 최종 모델에는 별도 작성자가 핵심 구간에 대괄호를 표시한 [336개 구절](local-phrases.json)을 추가했다. 같은 문장에 여러 구절을 끼워 맞춘 앱 정답을 만들지 않았다.
- **크기**는 [문장 모델](../factors/model/plus.json.gz) 110,280바이트와 [위치 모델](model/aligned.json.gz) 93,583바이트다. 두 압축 파일에는 각각 48,217개와 36,478개의 0이 아닌 양자화 계수, 위치 모델의 절편 6개와 어휘·메타데이터가 있다. 문장 모델에서 교체한 집계·범위 출력을 제외하면 실제 선택에 쓰이는 계수와 절편은 **59,892개**다. 희소 가중치 수와 Transformer의 전체 파라미터 수는 계산 방식이 다르다.
- [훈련기](fit.mjs)는 고정 순서로 여섯 차례 확률적 경사 하강을 실행한다. 준비된 입력에서 위치 모델 둘의 학습과 저장은 CPU에서 합계 약 17초였다. 앞서 만든 문장 모델 두 개의 학습·저장은 약 11초였다. 자료를 생성하거나 검수한 시간은 별도다. GPU와 외부 추론 API를 쓰지 않았다.

## 처음 보는 요청에서 얻은 결과

[모델과 평가 코드 고정](https://github.com/goonbamm/Daero/commit/55c2f03) 후 두 AI 작성자가 40개씩 만들었다. [첫 실행 전 고정](https://github.com/goonbamm/Daero/commit/bd67644)한 80개 문장을 네 방식에 한 번씩 전달했다. 64개는 지원 범위의 기록 요청, 16개는 실제 외부 서비스가 필요한 별도 요청이다.

| 방식 | 통과 /64 | 오답 /64 | 거절 /64 | 외부 요청 거절 /16 | 중앙값 | p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 공개 Flow | 9 | 35 | 20 | 3 | 2.995 ms | 6.960 ms |
| 문장 분류와 짧은 표현 | 13 | 31 | 20 | 11 | 0.262 ms | 2.013 ms |
| 위치별 분류 | 18 | 22 | 24 | 14 | 0.728 ms | 3.127 ms |
| **위치 표시 학습** | **28** | **18** | **18** | **12** | **0.866 ms** | **3.626 ms** |

정답은 9개에서 28개로 늘었다. 새로 맞힌 21개와 놓친 2개가 있다. **두 통계를 동시에 요청한 32개** 중 공개 Flow는 0개, 문장 모델은 2개, 위치 학습 모델은 13개를 통과했다. 요청은 원하는 결과를 명시했고 사용자가 버튼이나 코드를 지시하지 않았다. 가장 빠른 방식은 문장 분류였다. 위치 모델은 더 많은 정답을 얻는 대신 그보다 느렸다.

- [사전 기준](PROTOCOL.ko.md) 다섯 개를 모두 충족했다. 주 비교의 양측 정확 McNemar p값은 0.000066이다. 8개 단위 중 하나씩 빼면 정답 차이는 56개 중 +15~+19개다. 두 모델이 함께 맞힌 7개에서 위치 모델이 모두 빨랐다. 지연 차이 중앙값은 −1.39ms였다. 주제와 표현을 공유하는 작은 표본이며, 여러 선행 실험을 본 뒤 설계해 p값은 탐색용이다.
- [학습에서 제외했던 두 조합](../projection/overlap.json)을 포함한 32개에서 4→12개가 통과했다. ‘이상과 최대’는 2→10/16, ‘초과와 건수’는 **2→2/16**이다. 조건과 두 집계가 모두 있는 16개 중 6개를 맞혔다. 개별 연산의 의미와 조합 문법은 이미 주어졌다. 보지 못한 연산 자체를 발명한 결과로 해석할 수 없다.
- 정규화 대조에서 [기존 자료와 일치한 문장](overlap.json)은 없었다. 문장만 섞어서 본 [독립 AI 판독](reader.json)과 80개 정답이 일치했다. L22의 ‘각자’는 참가자마다 따로 보는 해석 외에 전원 조건으로도 읽힐 수 있다. 어느 방식도 이 요청을 통과하지 못했다. 기존 채점을 유지했다.
- 여전히 오답 18개 중 15개에서 집계 집합이 틀렸다. 외부 연동 요청 16개 중 4개에는 수행 불가능한 앱을 내놨다. 또 공개 Flow가 거절했던 11건에는 오답을 냈다. 따라서 이 구현은 연구용으로만 제공한다. 기존 기본 앱의 예측 경로와 디자인은 유지했다.

## 문장만 새로웠나

[학습 구조와 사후 대조](../novelty/README.md)에서 이름과 숫자를 지우고도 다섯 가지 기준 모두 기존 프로그램과 겹치지 않은 요청은 24개였다. 공개 Flow는 **4/24**, 위치 표시 모델은 **11/24**를 통과했다. 같은 종류를 합치면 **6개 구조**다. 그중 한 번이라도 맞힌 구조는 각각 2개와 5개다. 위치 표시 모델이 맞힌 11개 중 10개는 ‘이상과 최대’ 조합에 집중됐다.

## 속도는 어디까지 측정했나

표의 시간은 예열된 Node 24에서 한국어 입력부터 컴파일 또는 거절까지다. 각 방식의 실행 순서를 고르게 분배했다. 별도 CPU 한 스레드에서 10M 훈련이 진행 중이었다. [화면 측정](INTERACTION.md)은 별개다. **이미 동작이 확인된 예시 네 개**를 Chromium에서 80번 조작했을 때 입력란 배치 확인까지 중앙값 33.40ms, 첫 행을 자동으로 추가하고 표시값을 읽기까지 67.15ms였다. 화면 크기 390 × 844에서는 40번 모두 스크롤이 필요했다. 음성, 실제 손동작, 물리적인 픽셀 표시, 초기 모델 적재는 포함하지 않는다.

두 연구에서 성공한 프로그램 120개를 모두 다시 열어 별도 입력 960건과 조건 변경 57건을 실행했다. [브라우저 원자료](results/observations.json)에 표시된 숫자 685개가 화면의 소수점 8자리 표시 규칙에서 Python 계산과 일치했다. 채점에 쓰인 원래 JS 실행기의 숫자 비교는 그대로 유지했다.

후속 [상태 변경 검사](../editing/README.md)에서 이 네 방식이 통과한 68개 앱에 기록 삭제, 실행 취소, 초기화와 재입력을 적용했다. 68개 모두 14번의 상태 변경 후에도 건수와 요청한 통계가 맞았다. 같은 목적이 여러 방식에서 통과할 수 있다.

## Node에서 쓰기

Node 24.2 이상에서 설치 단계 없이 쓸 수 있다. 인자를 생략하면 표준 입력 한 줄마다 JSON 하나를 돌려주고 가중치를 메모리에 유지한다. 아래 명령은 저장소 루트에서 실행한다.

```bash
node research/scale/local/record.mjs '볼링 모임에서 지금껏 나온 점수 중에 최고 기록이 몇 점이야?'
```

```js
import { createRecordPlanner } from './research/scale/local/record.mjs'

const plan = createRecordPlanner()
const answer = plan('독서 모임 회원별로 한 번 책을 펴면 평균 몇 분씩 읽는지 알려 주세요.')
if (answer.status === 'draft') {
  console.log(answer.intent, answer.specs[0].source)
}
```

`draft`는 검증 전 결과다. `declined`이면 이전 앱을 새 요청의 결과로 표시하지 않도록 비운다. [재현 문서](REPRODUCE.md)에 CLI 회귀 검사, 브라우저 조작, 가중치 학습과 비교 명령이 있다.

## English

[Download Daero Records](../../../demo/Daero-records-lab.zip?raw=true), open the HTML and choose English. Type in Korean. The demo includes an on-device experimental model, its decisions, editable records, a standalone app export and two separate archives of first attempts. No server or account is required.

On 64 independently authored Korean recording tasks, a specialist using learned character-position signals passed **28/64** against **9/64** for the released 228K Flow Transformer. Warm median time from text to a program or decline was **0.866 ms** against **2.995 ms**, excluding rendering. The specialist still emitted 18 wrong apps and declined 18 supported requests. It also emitted apps for four of 16 unsupported external-service requests. It runs a fixed grammar for one quantity, one optional group and cutoff, and up to two aggregates.

The two sparse weight files total 203,863 bytes compressed. Their classification tasks and counts of active coefficients differ from the Transformer’s. The model comparison uses fresh questions. [Browser interaction timings](INTERACTION.md) use four selected development demos. These are separate from the [open-source calculator comparison](../../comparison/six/README.md#english). See [all successes and failures](TABLES.md) and [reproduction instructions](REPRODUCE.md).

A [post hoc analysis](../novelty/README.md#english) found 24 requests across six structures with no matches on any of five training comparisons. The specialist passed 11 of those requests and Flow passed four. Ten of the specialist’s 11 passes used the same combination of an inclusive cutoff and maximum.
