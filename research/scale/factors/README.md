# Daero · 기록 목적을 요소별로 읽는 문장 분류기

[English](#english) · [사전 계획](PROTOCOL.ko.md) · [전체 표](TABLES.md) · [80개 문항](goals.json) · [재현](../local/REPRODUCE.md) · [오프라인 비교](../../../demo/Daero-records-lab.zip?raw=true)

[연산을 함께 고르는 실험](../projection/README.md)에서 가장 잦은 실패는 집계를 잘못 선택하는 일이었다. 이번에는 문장을 읽어 단위와 집계, 그룹 구분, 조건을 별도로 예측하는 작은 모델을 만들었다. **지원 범위 64개에서 공개 Flow 13개, 문장 분류기 11개, 짧은 표현까지 학습한 분류기 14개가 통과했다.** 주 비교의 정답은 1개 늘었지만 틀린 앱은 2개 늘어 사전 기준에 미달했다.

| 첫 시도 | 통과 /64 | 오답 /64 | 거절 /64 | 외부 요청 거절 /16 | 중앙값 | p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 공개 Flow 228K | 13 | 30 | 21 | 3 | 2.071 ms | 4.499 ms |
| 같은 Flow, 함께 선택 | 14 | 45 | 5 | 1 | 2.165 ms | 5.833 ms |
| 문장 분류 | 11 | 33 | 20 | 10 | 0.319 ms | 1.436 ms |
| 문장 분류와 표현 추가 | 14 | 32 | 18 | 11 | 0.312 ms | 1.049 ms |

지원 범위 문장은 예열된 Node 24에서 각각 한 번 실행했다. 거절까지 포함해 문장을 받은 시점부터 컴파일 또는 거절까지 쟀다. 화면 렌더링을 제외했으며 10M 학습 한 스레드가 동시에 작동했다. 주 비교에서 이전에 틀리거나 거절한 9개를 맞히고, 정답 8개를 놓쳤다. 양측 정확 McNemar p값은 1이다. [문항별 결과](TABLES.md)에 실패한 첫 검사도 남겼다.

## 학습과 조립

- [학습 자료 추출](examples.py)은 공개 모델과 같은 32,768행에서 레이블을 얻는다. 전체는 기록 요청 여부에, 기록 요청 20,735개는 집계와 그룹 판단에 쓴다. 단일 수치에 해당하는 19,306개가 단위, 한 비교를 포함한 5,266개가 조건 종류의 학습에 기여한다. 완전한 프로그램을 검색하지 않는다.
- [학습기](fit.mjs)는 겹치는 1~4글자 조각으로 희소 선형 분류기를 학습한다. 집계 다섯 가지는 각각 독립적인 이진 로짓을 쓰고, 단위·그룹·조건은 항목별 점수를 비교한다. 여섯 번의 학습 순서와 공개 자료의 업데이트 순서는 두 모델이 같다. 표현 추가 모델은 독립 AI 작성자가 만든 [구절 342개](phrases.json)를 해당 레이블에만 각 회차 16번씩 추가한다. 단일 구절에는 완성된 앱 정답이나 연산 조합이 없다.
- [선택기](reader.js)는 문장의 숫자 하나를 비교 기준으로 복사할 수 있다. 기록 요청 점수 0.65와 집계 선택 점수 0.4를 사용한다. 지원하는 통계를 하나나 둘 골라 정해진 기록 문법의 16개 자리에 배치한다. 문장에 나타난 모든 숫자의 역할을 구분하는 기능은 없다. 예를 들어 연도를 조건 값으로 오해할 수 있다.
- [훈련 기록](model/training.json)에 압축 전 모델 해시와 가중치 수를 남겼다. 양자화 후 0이 아닌 저장 계수는 각각 44,541개와 48,217개다. 압축 파일은 102,236바이트와 110,280바이트다. 준비된 자료에서 두 모델 학습·저장에 CPU로 약 11초가 걸렸다. CPU 비용에는 외부 작성자의 자료 준비 비용이 포함되지 않는다.

## 처음 보는 한국어 요청

[학습과 모델 동결](https://github.com/goonbamm/Daero/commit/8e3939f) 후 독립 AI 작성자 J와 K가 새로 40개씩 만들었다. [문항·검증기·실행 순서 고정](https://github.com/goonbamm/Daero/commit/bbf2edf)을 마치고 첫 결과를 기록했다. [정규화 검사](overlap.json)에서 이전 훈련·검증·시험·구절 자료와 중복이 없었다. 비슷한 뜻은 남을 수 있다. 섞은 문장만 읽은 [별도 AI 판독](reader.json)과 모든 의도가 일치했다. K36은 주문량이 수량인지 건수인지 해석의 여지가 있지만 판매자 계정에서 데이터를 가져와야 하므로 양쪽 모두 외부 연동 사례다.

표현을 추가한 모델은 기존 개발용 요청 32개에서 24개를 통과했지만 새 시험의 64개에서는 14개를 통과했다. 새 시험에는 조건이나 여러 집계가 더 많다. 두 통계를 동시에 원한 32개 중 통과는 1개였다. 두 모델이 문장 앞뒤의 표현을 한 번에 합치면서 한 연산의 근거가 다른 연산에 가려질 수 있다고 보고, [위치별로 따로 학습한 다음 실험](../local/README.md)을 설계했다. 다음 실험은 새 문장과 별도 정답을 사용한다.

## English

We trained sparse classifiers on the same 32,768 requests as the released 228K Transformer. Additional short phrases supervised individual heads. They improved the sentence classifier from 11 to 14 passes on 64 newly authored, supported Korean recording requests. Released Flow passed 13. The extra-phrase model was quicker but emitted more wrong apps than Flow. A separate 16 unsupported requests tested whether the model would abstain. [Inspect all cases](TABLES.md), [reproduce the study](../local/REPRODUCE.md) or compare it with the [subsequent position model](../local/README.md#english) on a separate sample.
