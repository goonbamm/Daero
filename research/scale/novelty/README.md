# 처음 본 문장에서 처음 본 계산까지 맞혔나?

[English](#english) · [문항별 대조표](TABLES.md) · [일치 횟수 원본](matches.json) · [최초 실행](../local/README.md) · [데모 ZIP](../../../demo/Daero-records-lab.zip?raw=true)

마지막 기록 앱 시험의 새 문장 64개를 학습 자료와 다시 대조했다. **구조와 연산을 비교한 다섯 기준 모두에서 일치한 학습 예시가 없는 요청은 24개**였다. 이 중 기존 Flow가 4개, 위치를 표시한 구절까지 학습한 모델이 11개를 맞혔다. 이 24개는 단위와 숫자를 달리한 **6가지 구조**다.

| 학습과 겹친 기준 | 요청 | 공개 Flow 통과 | 위치 표시 모델 통과 | 구조 수 |
| --- | ---: | ---: | ---: | ---: |
| 없음 | 24 | 4 | 11 | 6 |
| 일부 | 8 | 0 | 1 | 2 |
| 모두 | 32 | 5 | 16 | 16 |
| 전체 | 64 | 9 | 28 | 24 |

**이득이 한 조합에 집중됐다.** 첫 행에서 경계값을 포함해 최댓값을 구하는 16문항은 2→10개, 경계값을 제외하고 건수를 세는 8문항은 2→1개였다. 새 모델이 추가로 맞힌 8개와 놓친 1개를 합쳐 7개 차이다. 여섯 구조 중 한 번 이상 맞힌 수는 2개와 5개였다. 각 구조에서 네 번을 모두 맞힌 모델은 없었다.

## 어떤 계산이 달라졌나

- **[M23 · 감자 자루](../local/goals.json#L663-L673)**에서는 20kg 이상인 기록만 골라 밭별 최댓값과 평균을 함께 구해야 했다. 다섯 기준의 일치 행 수가 모두 0이었다. 위치 표시 모델만 통과했다. [오프라인 데모](../local/README.md#직접-실행하기)의 시험 결과에서 M23을 열면 원본을 조작할 수 있다.
- **[M16 · 카페별 결제](../local/goals.json#L583-L592)**에서는 9,200원을 넘긴 결제의 건수와 합계를 구했다. 위치 표시 모델이 맞혔다. 그래프 연결과 실행 코드 구조는 새로웠으나 실행 코드의 연산 집합만 보면 같은 학습 행이 59개 있었다. 이 때문에 첫 행의 11개에는 포함되지 않는다.
- **[M22 · 여행 가방](../local/goals.json#L652-L660)**은 짐 무게가 19kg을 넘긴 횟수를 물었다. 네 방식 중 공개 Flow만 맞혔다. 다섯 기준을 적용해도 남는, 새 모델이 놓친 사례다.

## 검사 방법

사후 분석이다. [첫 시도 320개](../local/results/first.jsonl)에서 외부 서비스가 필요한 16문항은 제외했다. 나머지 **64개 모두의 정답**으로 먼저 구분했다. 정답은 원래 사용한 [검사 기준](../projection/design.py)에 따라 만들었다. 네 방식이 통과한 68건에 대해서는 **저장된 프로그램 자체**의 첫 판정과 일치 수를 다시 확인했다. 판정을 바꾸거나 모델을 다시 실행하지 않았다.

[공개 Flow 학습 자료](../../flow/reproduce.md) 32,768행을 같은 시드로 복원했다. 거절 1,549행을 제외한 **31,219행**이 모두 컴파일됐다. 이 자료에서 만든 분류기 입력의 해시, 원래 연산 조합별 빈도와 중복 제거 후 그래프 수가 모두 일치했다. 추가 지도에 사용한 구절 342개와 위치를 표시한 구절 336개에는 완성된 앱 그래프가 없다. 30만 행을 쓴 [모델 크기 실험](../width/README.md)과 학습 자료가 다르다.

[기존 비교 코드](../../flow/novelty.mjs)로 다음 다섯 항목을 각각 비교했다. 값과 이름은 지운다. 같은 기준을 만족한 **행 수**를 기록하며, 기준마다 다른 학습 행과 일치해도 겹친 것으로 본다.

1. **그래프 연결**은 슬롯 순서를 지우고 연산, 범위, 입력 간 연결을 비교한다.
2. **그래프 연산 집합**은 연결과 중복을 지우고 연산과 범위의 종류만 비교한다.
3. **실행 코드 구조**는 [컴파일된 식과 동작](../../decomposition/novelty.mjs)을 분석해 상태 읽기와 변경, 출력 간 의존 관계를 비교한다.
4. **실행 코드 연산 집합**은 연결과 중복을 무시하고 출력, 조건, 쓰기 등 역할별 연산만 비교한다.
5. **필수 부분 구조**는 기록 추가와 요청한 통계 **전부**에 필요한 연결과 필터를 남긴다. 학습 앱에서 여러 결과 중 일부만 골라 같은 구조를 만들 수 있는 경우도 일치로 센다. 문항별 구조 수는 이 기준으로 묶었다.

구조가 달라도 계산이 같을 수 있고, 같은 구조에 다른 임곗값을 넣으면 답이 달라진다. 이 비교로 모든 의미상의 중복을 판별할 수 없다. 학습 자료에서 빠진 두 연산 조합은 개발자가 미리 정했다. 앞선 연구에서 같은 조합의 어려움을 확인했고, 개별 연산과 조립 문법도 이미 구현했다. 새로운 사용자 집단, 임의의 앱 또는 새로운 연산의 발명에 대한 근거는 제한적이다.

## 배운 표현은 얼마나 반복됐나

[위치 모델과 같은 방식](../local/positions.js)으로 숫자를 하나의 표식으로 바꾸고 공백과 문장부호를 지웠다. 모든 학습 문장 32,768개와 세 글자 조각의 자카드 유사도를 계산했다. 각 요청에서 가장 비슷한 문장과의 유사도는 중앙값 0.079, 최댓값 0.196이었다. 가장 가까운 L10과 훈련 31,803행은 가마와 오븐에 대해 모두 ‘몇 도까지 올라갔는지’라는 표현을 썼다.

추가 학습한 [336개 구절](../local/local-phrases.json) 중 구절 전체가 들어간 문항은 없었다. 하지만 각 통계에서 대괄호 안의 표현만 찾으면 31문항에는 요청한 모든 통계의 표현이, 14문항에는 일부 표현이 있었다. 나머지 19문항에서도 공개 Flow는 3개, 위치 표시 모델은 9개를 풀었다. 문맥의 의미와 다른 단어 속의 일부 글자도 일치할 수 있다. 이 수치로 암기 여부를 확정할 수 없다.

## 재현

저장소 루트에서 Python 3.12와 Node 24로 실행한다. 첫 명령은 반례, 둘째는 훈련 행 복원과 원본 대조, 마지막은 표 검증이다. 임시 파일 한 개를 사용한 뒤 닫는다. GPU, 가중치 추론, 인터넷 연결이 필요 없다.

```sh
python3 research/scale/novelty/test_overlap.py
python3 research/scale/novelty/inspect_cases.py --check
python3 research/scale/novelty/summarize.py --check
```

## English

Of 64 recording requests, 24 had no training matches on five comparisons of reference graphs, compiled programs and the structure needed for all requested statistics. These represent six distinct structures. The released Flow Transformer solved four of the 24 requests across two structures. The new specialist solved 11 across five. Ten of those 11 used a maximum with an inclusive cutoff. On the eight requests for a count with a strict cutoff and no other statistic, the specialist lost one pass relative to Flow.

This post hoc analysis reconstructs 32,768 supervised rows and compares all 31,219 non-rejected examples. All 68 stored passing programs from the four arms agreed with their references on the required structure and five match counts. The comparison omits names and numeric constants. Structural differences do not prove semantic novelty. The grammar and individual operations were supplied by developers. [Results per task](TABLES.md) · [Archive](matches.json) · [Original study](../local/README.md#english)
