# 모델이 커지면 처음 본 기록 요청을 더 잘 풀까?

[English](#english) · [전체 표](TABLES.md) · [64문항별 결과](CASES.md) · [첫 예측 원문](predictions) · [재현 명령](REPRODUCE.md) · [사전 계획](PROTOCOL.ko.md)

같은 30만 행을 학습할 때 228K에서 2M으로 키우자 **통과 수가 5개에서 11개**로 늘었다. 동시에 잘못된 앱이 10개에서 18개로 늘었고, 합성 검증 자료에서 정답 그래프와 일치한 비율은 95.58%에서 90.80%로 낮아졌다. 같은 문항에서 학습 방식이 다른 기존 공개 Flow는 18개를 맞혔다. 배포 모델은 유지했다.

## 결과

| 모델 | 파라미터 | 폭 / 헤드 | CPU 학습 | 구조 일치 | 새 요청 통과 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 228K | 228,428 | 32 / 2 | 4.24분 | 3,915/4,096 | 5/64 |
| 2M | 1,989,772 | 264 / 4 | 26.97분 | 3,719/4,096 | 11/64 |
| 10M | 10,050,892 | 624 / 8 | — | — | — |

학습 시간은 4,688회 갱신을 완료한 두 모델에 대해 검증과 저장을 빼고 계산했다. 구조 일치는 마스킹하지 않은 16자리의 연산·범위·단위·문자 위치·연결이 전부 맞은 검증 행 수다. 새 요청은 한 문장에 앱 하나를 만들고 동작까지 검사했다. —는 측정하지 않은 항목이다.

**10M은 CPU 시간 한도에서 중단됐다.** 2026년 12월 28일 23:50 UTC를 넘기지 않도록 8,610초로 제한했다. [마지막으로 기록한 갱신](10m/training.jsonl)은 4,500/4,688회, 누적 288,000행이었다. 매 250회와 마지막 갱신에 기록하므로 실제로 마친 갱신 수는 더 많을 수 있다. 프로세스는 [시간 제한으로 종료](10m/attempt.json)됐고 완료 보고서와 사용 가능한 가중치는 없다. 로그의 마지막 배치 손실로 정확도를 추정하지 않았다. 재시도는 없었다.

새 앱 생성은 같은 날 23:12:35 UTC에 마감했다. 그때 학습 중이던 10M은 개발 문항과 새 64문항 모두 평가하지 않았다. [Kaggle에서 검증한 20회 예비 실행](../gpu/README.md)은 별개다.

## 어떤 답이 달라졌나

- 2M은 **9건을 새로 맞히고 3건을 놓쳤다.** 총점 차이 6건은 모두 전체 통계에서 생겼다. 이름별 통계는 각각 1/32개로 같지만 서로 다른 문항을 맞혔다. 모델을 키워도 두 경우 모두 기록을 묶는 요청 대부분을 풀지 못했다.
- [E31 · 오븐의 최고 온도](goals.json#L213-L217)에서 228K는 온도와 최댓값을 맞혔지만, 요청하지 않은 ‘0도 이하’ 필터를 넣어 첫 결과가 0이 됐다. 2M은 네 번과 여덟 번 입력한 뒤 각각 14와 25를 표시해 통과했다. [E05 · 장미 한 단의 최저가](goals.json#L31-L35)에서는 2M이 같은 종류의 오류를 범했다.
- 228K는 49개, 2M은 35개를 거절했다. [거절 과정을 추적](CASES.md)하면 마지막 행동의 점수가 0.65에 못 미친 경우는 16건에서 6건으로 줄었다. 반면 점수 기준은 넘겼지만 그래프를 만들거나 컴파일하지 못한 경우는 30건과 29건으로 비슷했다. 이 관찰을 바탕으로 별도의 [연산 조립 실험](../projection/README.md)을 진행했다.
- 원래 검사는 대표 집계가 맞으면 추가 입력이나 통계가 있어도 허용했다. 예를 들어 [F07 · 양궁 최고 점수](goals.json#L269-L273)에서 2M은 점수 입력을 두 개 만들고 잔액까지 표시했다. [후속 검사기로 전수 재채점](../editing/README.md)하면 228K 2/64개, 2M 6/64개, 공개 Flow 18/64개였다. 이는 판정 민감도 분석이다.

## 학습과 검증

[학습기](../train_scale.py)에 Transformer 인코더와 디코더가 한 층씩 있다. 입력은 최대 48토큰이고 16개 자리를 한 번에 예측한다. [훈련 행 300,000개와 검증 행 4,096개](../README.md), 배치 64, 시드 403, FP32와 학습률 일정을 고정했다. 폭·피드포워드 차원·헤드 수를 함께 바꿨다. [228K](../cpu/228k-300000-403/report.json)는 같은 설정의 기존 실행을 재사용했다. [2M](2m/report.json)과 10M은 각각 CPU 한 스레드에서 시작했다. 학습 구간이 일부 겹쳤고, 하드웨어 부하가 달랐다. 한 시드로 크기 자체의 효과를 단정할 수 없다.

- **출제**에는 기존 학습·평가 파일을 열지 않은 AI 작성자 둘이 참여했다. 기록 항목 8개, 집계 4개, 전체·이름별 범위 2개의 조합마다 한 문장을 작성했다. [정규화 대조](overlap.json)는 중복 노출을 포함한 376,172행과 예제 파일 132개에서 같은 요청을 발견하지 못했다. [첫 추론 전 고정](https://github.com/goonbamm/Daero/commit/3af20bb)했다. 같은 연산, 그래프 또는 비슷한 의미의 문장이 학습에 있었을 수 있다.
- **모델 출력**은 텐서별 int8 가중치를 FP32로 복원한 CPU 예측이다. 공개 Flow와 일상 표현을 보강한 228K는 학습 절차가 다른 참고군이다. 같은 [JavaScript 선택기](../../../public/flow.js)가 같은 방식으로 복원한 모델의 점수로 그래프와 실행할 코드를 골랐다. 거절·오답·실행 실패도 분모에 넣었다.
- **동작**은 [실제 실행기](../../../public/program.js)에서 확인했다. 가·나 두 이름을 번갈아 10, 6, 14, 12, 2, 3, 25, 22를 추가하고 두 번 결과를 확인했다. 처음 4건과 전체 8건에 대해 합계와 평균, 최솟값과 최댓값이 모두 바뀐다. 원래 검사는 [정답 64건과 오답·실행 실패·거절 대조 192건](controls.json)을 먼저 확인했다.

## 모델 계산 비용

길이 24의 합성 텐서 한 건에서 CPU 순전파의 중앙값은 **228K 0.942ms · 2M 2.264ms**였다. 당시 학습과 브라우저 검사를 모두 끝낸 뒤 INTEL(R) XEON(R) PLATINUM 8573C의 한 스레드로 쟀다. 입력 길이 8·24·48에 대해 조건별 12회 준비 후 120회 측정했다. [전체 표](TABLES.md#cpu-순전파)에 p95도 실었다. 모델은 연산 점수만 출력한다. 가중치 적재, 문장 부호화, 그래프 선택, 화면 렌더링과 조작은 제외했다.

[CPU 측정 조건](FORWARD.ko.md) · [모든 소요 시간](timing.json) · [저장된 2M 가중치](weights/2m.json.gz)

## 직접 확인하기

저장소 루트에서 Python 3.12와 Node 24로 실행한다. 두 번째 명령은 E31의 정답, 모델별 원래 프로그램과 숫자 결과를 보여준다. 모델을 다시 학습하거나 내려받지 않는다.

```bash
python3 research/verify_benchmarks.py --only scale
python3 research/scale/width/cases.py --case E31
```

새 문장에 직접 적용하려면 [CPU 추론 예시](REPRODUCE.md#use-the-trained-predictors)를 참고한다. 개발 중 “기록한 시간의 합계를 보고 싶어”를 2M에 주었을 때 최솟값을 고르는 오답도 나왔다. 위 64문항과 별개로 확인한 예시다. 새로운 실험에는 [중간 저장 실행기](../RESUME.ko.md)를 별도로 사용할 수 있다.

## English

Increasing the model from 228,428 to 1,989,772 parameters on the same 300,000 examples raised first-attempt passes from **5 to 11 out of 64**. Wrong apps also rose from 10 to 18. Full structural accuracy fell from 95.58% to 90.80%. The released 228K model, trained differently, passed 18. Only one grouped request passed per retrained model. A [later check for extraneous fields, filters and statistics](../editing/README.md#english) retained 2 and 6 passes respectively. These are Korean recording goals built from known operations, with one training seed. The release is unchanged.

The 10,050,892-parameter CPU run reached its wall-time limit. The last logged update was 4,500 of 4,688 (288,000 rows). The log only establishes a lower bound on completed updates. No checkpoint or validation result was available. Dashes indicate unmeasured results. On a synthetic 24-token input, median CPU forward times were 0.942 ms for 228K and 2.264 ms for 2M. The measurements exclude encoding, app selection, rendering and interaction. [All results](TABLES.md) · [Individual outcomes](CASES.md) · [Reproduction](REPRODUCE.md)
