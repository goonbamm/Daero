# Daero Flow · 기록 앱의 연산을 함께 고르면 나을까

[English](#english) · [64개 요청](goals.json) · [전체 결과](TABLES.md) · [사전 계획](PROTOCOL.ko.md) · [재현](REPRODUCE.md) · [오프라인 데모](../../../demo/Daero-flow-lab.zip?raw=true)

**기존 모델을 그대로 쓰고, 모델이 고른 연산을 조립하는 과정만 바꿨다.** 공개 Flow의 정답이 18개에서 20개로 늘었다. 새로 답한 10개 중 8개는 틀렸다. 기존 정답은 유지했지만 채택 조건인 4개 이상 개선과 오답 수 유지에 실패했다. 배포판은 그대로 뒀다.

| 같은 64개 요청 | 통과 | 틀린 앱 | 거절 | 중앙값 | p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 공개 Flow | 18 | 32 | 14 | 2.354 ms | 4.042 ms |
| 공개 Flow, 함께 선택 | 20 | 40 | 4 | 2.214 ms | 4.739 ms |
| 30만 행, 228K | 4 | 21 | 39 | — | — |
| 30만 행, 228K, 함께 선택 | 5 | 35 | 24 | — | — |
| 30만 행, 2M | 12 | 18 | 34 | — | — |
| 30만 행, 2M, 함께 선택 | 17 | 34 | 13 | — | — |

공개 Flow는 228,428개 파라미터의 Transformer다. 시간은 Node 24에서 준비된 모델이 한국어 문장 한 개를 받아 프로그램을 컴파일하거나 거절할 때까지다. 순서를 반반 바꾸고 첫 시도만 쟀다. 화면을 그리거나 조작하는 시간, 음성 인식은 제외했다. CPU 한 스레드에서 별도 모델 학습이 진행 중이었다. 지연 예산을 지켰으나 이 정도 중앙값 차이로 더 빨라졌다고 판단하기 어렵다. 아래 네 줄은 [폭 실험](../width/PROTOCOL.ko.md)의 CPU 모델에서 저장한 같은 점수 배열을 두 선택기에 넣었다. 완전한 JS 생성 경로의 시간은 없다.

## 직접 확인하기

[ZIP](../../../demo/Daero-flow-lab.zip?raw=true)을 풀어 **Daero-flow-lab.html**을 연다. 서버와 API 키 없이 동작한다. 첫 화면의 G08은 이전에 거절했던 요청이다.

> 식당에서 계산한 금액을 원으로 남길 때 식당별로 15000원을 초과한 결제가 몇 건인지 세어 보고 싶어.

1. **예시 8건 입력**을 누른다. 두 식당을 번갈아 입력하면 ‘가’는 1건, ‘나’는 2건이다. 15,000원과 같은 값은 세지 않는다.
2. 기준을 15,002로 바꾼다. 남는 행은 15,003원을 기록한 ‘나’ 한 건이다.
3. **늘어난 오류**에서 잘못 만든 앱과 생성 코드를 확인한다. **직접 입력** 탭에서는 공개 가중치로 새로운 한국어 문장을 처리한다. 두 방식이 같은 코드를 만들 수도 있다. 저장한 시험 결과와 직접 입력을 구분한다.

## 모델이 한 일을 따라가기

1. [Flow](../../../public/flow.js)는 문장을 한 번 읽고 16개 위치에 올 연산, 단위, 계산 범위, 연결과 상수의 점수를 낸다. 기존 선택기는 위치별 최고점에서 시작하고 컴파일이 실패하면 단일 변경을 최대 세 번 검사한다.
2. [새 선택기](project.js)는 기존 확신도 기준 0.65를 통과하고 마지막 행동이 기록 추가일 때만 개입한다. 이름 열과 그룹 집계, 숫자 기준과 필터처럼 함께 써야 하는 선택지의 결합을 검사한다. 다른 동작의 선택과 입력 제한, [컴파일러](../../../public/flow-ops.js)와 UI를 유지한다. 모델 재호출이나 앱 검색은 없다.
3. [채점기](judge.mjs)는 단위와 집계 집합, 범위, 경계 연산과 숫자를 검사하고 실제로 기록을 8번 추가한다. 네 번째와 여덟 번째에 독립적으로 계산한 값과 결과가 일치해야 통과한다. 거절도 실패다. 오답은 처음 실패한 항목에 집계한다.

선택기 변경으로 얻은 정답은 G01과 G08 두 개다. 양측 정확 McNemar p값은 0.5다. 기존 오답 32개가 정답으로 바뀐 경우는 없었다. 단일 집계는 11→12/32, 두 가지 동시 집계는 0→0/16이었다. 학습에서 제외한 ‘이상과 최대’ 또는 ‘초과와 건수’가 있는 16개는 7→8개가 통과했다. 두 연산은 따로 학습했고 문법은 설계자가 제공했다.

## 이 결과가 포괄하는 범위

- [예측기 동결](https://github.com/goonbamm/Daero/commit/00af8b2) 뒤 별도 AI 작성자 두 명이 문장 32개씩을 만들었다. [문항과 정답 동결](https://github.com/goonbamm/Daero/commit/1a2f546) 뒤 한 번만 생성했다. [정규화 검사](overlap.json)에서 보유 자료와 일치한 문장은 없었다. 비슷한 의미는 남을 수 있다. 문장만 본 [별도 판독](reader.json)과 64개 의도가 일치했다.
- [브라우저 사후 검사](TABLES.md)에서는 통과한 실행 76개에 다른 값 608건을 입력하고, 조건 앱에서는 기준도 바꿨다. 화면 251개에 표시된 숫자 347개가 독립 계산과 일치했다. 76개는 같은 문항과 같은 코드가 포함된 실행 수다.
- 요청에 없던 수정 기능이 6개 실행에, 선두 표가 3개 실행에 붙었다. 모든 앱에 삭제 동작이 있다. 이 판정은 필수 동작을 확인하며 화면에 불필요한 요소가 전혀 없음을 보장하지 않는다. 시험 전체가 기록 요청이라 범위 밖 입력에 대한 거절 성능도 알 수 없다. [후속 연구](../factors/README.md)에는 외부 연동이 필수인 요청을 추가했다.

## English

The public 228K Transformer stayed fixed. Joint selection of compatible record operations added two passes on 64 newly authored Korean goals, while eight more previously declined requests produced incorrect apps. No previously incorrect answer became correct. We retained the released selector. Times include declines and compilation on a warm Node process, with a CPU training job running separately. They exclude rendering and speech.

[Open the offline lab](../../../demo/Daero-flow-lab.zip?raw=true) and switch to English. The archive replays first attempts. Try your own Korean text with the released weights or add the sample records to a passing app. The research implementation does not send your text anywhere. See the [full tables](TABLES.md) for paired IDs, the independent browser check and extra controls in passing apps.
