# 기록을 지우고 취소해도 통계가 맞을까?

[실험별 결과](TABLES.md) · [명칭·수치 읽기](replay.mjs) · [기대값 계산](report.py) · [검사기 대조](test_report.py)

기존 네 실험에서 처음 통과했던 기록 앱을 다시 열었다. **245건 모두** 기록을 추가하고 지우고 되돌린 뒤에도 요청한 수치가 맞았다. 그런데 당시에 숫자가 맞았어도 입력란이 하나 더 생기거나 필요 없는 필터가 붙은 앱이 있었다. 두 문제를 따로 검사했다.

## 계산이 맞아도 불필요한 입력이 생긴다

예를 들어 [F07](../width/goals.json#L269-L273)은 양궁 연습에서 가장 높은 점수를 묻는다. 2M 모델은 가장 높은 점수를 계산했지만, 점수 입력을 두 개 만들고 0보다 큰 기록만 고른 뒤 예산과 잔액까지 보여줬다. [F26](../width/goals.json#L402-L406)은 동작별 운동 횟수를 묻는다. 합계는 맞았지만 원가도 입력하게 만들었다.

- [모델 크기 실험](../width/PROTOCOL.ko.md)의 원래 검사기는 첫 수치 항목과 대표 집계·계산 범위가 맞는지, 기록을 넣었을 때 요구한 값이 나오는지 확인했다. 추가 필드와 추가 통계를 전부 배제하지 않았다.
- [후속 실험의 검사기](../projection/judge.mjs)를 기존 64문항의 네 모델 답 256개에 그대로 적용했다. 기록 입력 한 개, 요청한 집계 집합, 그룹 범위와 비교 조건을 확인한다. 집계 이름으로 표시값을 찾고 다른 수열을 입력한다. 불필요한 모든 화면 요소를 찾아내는 검사는 아니다.
- 같은 30만 행을 학습한 **228K는 5개 중 2개, 2M은 11개 중 6개**가 남았다. 기존 공개 Flow 18개와 표현 보강 403의 15개는 그대로였다. 조건이 달라진 여덟 건은 모두 입력란, 집계 집합 또는 필터에서 먼저 걸렸다. 이전에 실패했던 답이 새로 통과한 경우는 없다. 이는 사후 검사다. 최초 판정은 유지한다.

## 동작을 바꾸어 다시 계산하기

대상은 [모델 크기](../width/predictions) 49건, [연산 조립](../projection/results) 76건, [문장 분류](../factors/results/first.jsonl) 52건, [위치 학습](../local/results/first.jsonl) 68건이다. 한 요청을 여러 모델이 맞히거나 같은 프로그램이 반복될 수 있다. 245는 **최초 통과한 모델과 문항 쌍**의 수다. 앞의 검사에서 제외된 여덟 건도 포함했다.

1. 기존 프로그램 원문을 [실행기](../../../public/program.js)에 넣고 8건을 추가한다. 조건 없는 앱에 0, 4, 0, 9, 3, 1, 12, 2를 차례로 넣는다. 기준이 있는 앱은 기준에서 0, +2, −1, +1, 0, −2, +3, +4만큼 떨어진 값을 넣는다. 이름별 집계에는 ‘봄’, ‘봄날’, ‘별’을 써서 비슷한 이름과 반복되는 이름을 구별하는지 확인한다.
2. 일곱 번째와 세 번째 기록을 차례로 삭제한다. ‘별’ 그룹은 이 두 행에만 있다. 실행 취소를 두 번 누르고 초기화한 뒤 새로 한 건을 추가한다.
3. 14번의 변경 직후 각각 목록 길이와 그룹별로 요청한 집계를 읽는다. Python에서 별도 목록으로 정답을 계산하고, 평균은 분수로 유지한다. 그룹의 표시 순서는 무시한다. 중복 그룹, 빠진 값, 잘못된 상태나 절대 오차가 0.0000001을 넘는 값은 실패다. 텅 빈 전체 집계에는 실행기의 관례대로 0을 기대한다.

총 3,430개 상태와 5,604개 집계 수치를 확인했다. 초기화 뒤 새 항목을 입력할 수 있는지도 포함한다. 이 검사는 **실행기에서 보이는 값**에 한정된다. 앱을 닫았다 다시 열었을 때의 영구 저장, 실제 화면과 사용성, 임의의 연산이나 다른 숫자에 대한 정확도는 다루지 않는다.

## 재현

저장소 루트에서 Python 3.12와 Node 24로 실행한다. 모델, 네트워크와 브라우저가 필요 없다. 최초 자료에서 다시 계산한 표를 저장소와 대조한다.

```sh
python3 research/scale/editing/test_report.py
python3 research/scale/editing/report.py --check
```

## English

All 245 previously passing model–request pairs across four recording studies survived 14 state changes, including deleting two records, undoing both deletions, resetting and adding another entry. An independent Python implementation verified the record counts and 5,604 aggregate readings. These are stored program executions. The test covers neither persistence after closing the page nor real user interaction.

There is a separate issue with extra fields and filters. Applying the later, stricter judge to **all 256 archived outputs** in the 64-goal width study retained 2 of the original 5 passes for the 228K retrain and 6 of 11 for the 2M retrain. Released Flow kept all 18, and the wording variant kept all 15. This retrospective check leaves the original results intact.
