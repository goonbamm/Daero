# 다음 비교에서 실행 순서와 시간을 어떻게 통제할까?

[배정과 시간 계산](plan.py) · [검사 코드](test_plan.py) · [기존 실행 순서별 결과](../six/TABLES.md#실행-순서별-차이) · [미측정 조작 시간 분석](../latency/README.md)

원래 비교에서는 첫 자리가 순환하더라도 Daero program이 OpenUI Lang보다 먼저 실행된 경우가 48개 중 38개였다. 같은 모델을 연이어 호출할 때 앞선 작업이나 시간대별 CPU 부하가 영향을 줄 수 있다. **다음 실험용**으로 같은 수의 형식과 요청을 양방향에 같은 횟수로 배정했다. 원본 실행기, 점수와 기록은 그대로 뒀다.

| 구분 | 기존에 program과 OpenUI가 먼저 나온 횟수 | 새 배정에서 두 방향의 횟수 | 형식별 각 자리 출현 횟수 | 순서가 있는 이웃 쌍별 횟수 |
| --- | ---: | ---: | ---: | ---: |
| 두 입력 48문항 · 5형식 | 38 / 10 | 24 / 24 | 8~10 | 9~10 |
| 세 입력 24문항 · 4형식 | 18 / 6 | 12 / 12 | 6 | 6 |

## 배정 만들기

저장소 루트에서 Python 3.12로 실행한다. 아래 명령은 순서만 계산한다. 모델이나 렌더러를 호출하지 않는다.

```sh
python3 research/comparison/replication/test_plan.py
python3 research/comparison/replication/plan.py two --summary
python3 research/comparison/replication/plan.py three --summary
```

새 자료에는 `--tasks goals.json`을 추가한다. JSON 배열의 각 행에 서로 다른 문자열 `id`, 작성자 `author`와 문제 분류를 둔다. `two`에는 `category`, `three`에는 `operations`를 쓴다. 작성자와 분류 조합마다 네 행이 필요하다. 기존 시험에서처럼 작성자를 생략하면 ID의 첫 문자를 쓴다. 표는 기존 문항 수와 기본 시드 73에 대한 결과다. `--summary`를 빼면 모든 배정을 출력한다. `genlet`은 원본 로그에서 Daero program을 가리킨다.

1. 작성자와 분류가 같은 두 요청을 묶고 서로 반대인 순서로 형식을 배정한다. 두 요청을 모두 끝낼 때마다 모든 형식 쌍의 선후 횟수가 같다. 모든 형식을 한 요청에 한 번씩 사용한다.
2. Williams 설계의 행을 순환시켜 특정 이웃만 자주 이어지는 문제도 줄였다. 네 형식은 위치와 이웃 빈도가 모두 같다. 다섯 형식에서 48문항은 완전한 10행 단위로 나누어떨어지지 않아 조금씩 다르다.
3. 새 문항을 열기 전에 시드와 원칙을 정하고, 첫 추론 전에 배정을 저장해 고정한다. 기존의 두 입력·세 입력 실행기와 검증기는 각각 원래 배정을 요구한다. 후속 연구용 별도 실행기와 검증기 모두 새 배정의 `schedule`을 사용해야 한다. 이 파일로 저장된 기존 시각이나 결과를 재배열해 새 성능을 주장할 수 없다.

## 남은 시간 계산

[기존 수집 코드](../six/run.py#L311-L365)의 `elif index == count`는 형식을 바꿀 때도 참이어서 묶음을 시작한 시각이 지워졌다. [원래 실험 기록](../../results/comparison/six/progress.json)에서 48개 묶음의 시작 시각으로 다시 계산했다. 실제 적용된 250초 규칙과 아래 이동 평균 규칙 모두 모든 묶음을 시작할 수 있었다. 가장 좁은 여유는 각각 8,590.9초와 8,676.0초였다. 응답별 시간은 별도 시계 구간을 썼다.

후속 수집기에서 `GroupBudget`의 `begin`과 `end`는 **한 요청의 모든 형식**을 처리할 때 한 번씩만 호출한다. 두 인수에 같은 단조 시계의 초 단위를 사용한다. 다음이 연결 예시다.

```python
from time import monotonic
from plan import GroupBudget


def collect(schedule, deadline, attempt):
    budget = GroupBudget(history=8, initial=240, margin=10)
    for group in schedule:
        if not budget.begin(monotonic(), deadline):
            break
        complete = False
        try:
            for arm in group["order"]:
                if monotonic() >= deadline:
                    return
                attempt(group["id"], arm, deadline)
            complete = True
        finally:
            budget.end(monotonic(), complete=complete)
```

시작할 때 최근 8개의 완료된 묶음 시간 평균에 10초를 더한다. 기록이 없을 때는 250초를 요구한다. 예외가 나거나 기한이 지나 덜 끝난 묶음은 평균에서 뺀다. 오답이 나온 완료 묶음은 포함한다. 예상 시간은 개별 요청을 강제로 중단하지 않는다. 실제 모델 호출에서 기한도 별도로 적용해야 한다.

## English

This next-run planner balances the order of every pair of formats within each author and problem stratum. The 48-request design assigns 24 runs to each direction versus the observed 38 and 10. For 24 three-input requests the split becomes 12 and 12. These are scheduling checks only. The timer was tested against all archived starts. No timing observations were moved or replaced and no new model calls were made.
