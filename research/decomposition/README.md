# Daero · 목적을 실행 규칙으로 분해하는 Transformer

[실험판 다운로드](Daero-graph.zip?raw=true) · [평가 계획](PLAN.md) · [재현 방법](reproduce.md) · [English](#english)

**화면을 띄우는 시간은 줄었지만, 처음 듣는 복합 목적을 끝까지 해결하는 능력은 입증하지 못했습니다.** 제약 없이 작성된 요청 24개에서는 세 버전 모두 실패했습니다. 학습 데이터에서 특정 기능 조합을 제외하고 그 조합을 요구한 별도 평가에서는 새 모델이 12개 중 3개를 해결했습니다. 세 프로그램 모두 학습 데이터에 같은 구조나 연산 조합이 없었습니다.

## 동일한 질문으로 비교한 결과

| 측정 항목 | 기존 [Daero](https://github.com/goonbamm/Daero/commit/ef913a2) | [이전 Transformer](../transformer/README.md) | 이번 Transformer |
| --- | ---: | ---: | ---: |
| [새 복합 자유 요청](open.json) 필수 동작 통과 | 0/24 | 0/24 | 0/24 |
| 자유 요청의 화면 응답 중앙값 | 65.20 ms | 68.40 ms | **34.65 ms** |
| 자유 요청의 화면 응답 95백분위 | 141.9 ms | 203.5 ms | **73.8 ms** |
| 초기 페이지 로딩 중앙값 | 399.46 ms | 468.82 ms | 443.17 ms |
| [학습에서 제외한 조합을 요구한 요청](held.json) 통과 | 1/12 | 1/12 | **3/12** |
| 조합 평가의 화면 응답 중앙값 | 66.90 ms | 74.10 ms | 35.00 ms |
| 조합 평가의 화면 응답 95백분위 | 106.6 ms | 292.6 ms | 62.0 ms |

**시간의 의미** — 로컬 Chromium에서 입력 이벤트를 보내고 즉시 제출한 뒤 두 번째 화면 갱신 콜백까지 측정했습니다. 틀린 앱과 거절도 포함합니다. 음성 인식 시간이나 쓸 수 있는 앱이 완성될 때까지의 시간은 이 실험으로 알 수 없습니다. 새 모델의 초기 로딩에는 예열이 포함되어 기존판보다 약 44 ms 더 걸렸습니다. 자유 요청의 응답 중앙값과 95백분위는 모두 [사전 기준](PLAN.md) 이내였습니다. 질문과 실행 순서를 맞춘 차이의 중앙값은 −24.75 ms였습니다.

**디자인** — 세 빌드는 동일한 스타일시트와 Daero 실행기를 사용합니다. 216회 모두 페이지 오류와 360px 및 1280px 너비의 문서 넘침이 없었습니다. 기존 예시 28개도 5개 너비에서 검사했습니다. 이 확인만으로 사용성이나 항목명의 적절성을 평가할 수는 없습니다.

[자유 요청 시간](open-summary.json) · [조합 평가 시간](held-summary.json) · [출력과 모델 대조](audit.json) · [브라우저 측정 절차](timing.md)

## 사용자가 말한 목적은 어떻게 앱이 되나

> 마트에서 장을 보면서 물건마다 한 개 가격과 담은 개수로 얼마어치인지 계산하고, 장보기 예산이 얼마나 남았는지 알고 싶어.

위 문장은 모델을 고정한 뒤 받은 조합 평가 H04입니다. [ZIP](Daero-graph.zip?raw=true)을 풀어 HTML을 열고 이 문장을 입력해 보세요. **생성 과정**에서 실제 코드를 볼 수 있습니다.

![동일한 Daero 화면에서 사과 네 개와 우유 두 통을 담은 뒤 잔액 9천 원이 표시되는 모습](screens/H04-1280.png)

1. **문장을 읽습니다.** 단어 안의 글자와 인접한 두세 글자를 묶어 표현합니다. 숫자는 값 대신 위치와 주변 표현을 이용해 예산, 목표, 교대 간격 등의 역할에 연결합니다.
2. **실행에 필요한 요소를 동시에 예측합니다.** 모델은 상태·조건·계산·행동에 속하는 65가지 요소별 점수를 냅니다. H04에서는 목록과 분류, 수량을 기억하고 행을 추가하며 곱셈과 잔액 계산을 하도록 예측했습니다. 이 요청에서는 별도 입력 제한을 선택하지 않았습니다.
3. **제한된 프로그램으로 바꿉니다.** 컴파일러는 필요한 필드를 보충하고 연산과 상태 변경을 연결합니다. H04에서는 곱셈에 필요한 숫자 입력을 보충했습니다. 기존 가상 머신이 프로그램을 검증하고 같은 화면 구성 요소로 표시합니다. 사용자 문장을 자바스크립트로 실행하지 않습니다.
4. **사용자가 값을 바꾸면 다시 계산합니다.** 예산 20,000원에서 사과 1,500원 × 4개를 담으면 14,000원, 우유 2,500원 × 2통을 더 담으면 9,000원이 남습니다. 이 앱에서는 단가와 상품명이 각각 ‘값’과 ‘분류’로 표시됩니다. 분류별 ‘개수’는 기록 건수입니다. 구매 수량과 혼동할 수 있습니다.

[실제 예측](predictions.json) · [모델 연결](../../public/graph.js) · [기록 처리](../../public/graph-rows.js) · [상태 변화](../../public/graph-events.js) · [금액 계산](../../public/graph-formula.js)

## 어디까지 일반화했나

모델은 상태와 주요 행동의 점수가 각각 0.72 이상일 때 해당 프로그램 계열을 선택합니다. 나머지 요소는 0.5, 숫자 연결은 0.55를 기준으로 삼았습니다. 이 값은 실제 성공 확률로 보정되지 않았습니다. 일부 수정, 개인 레시피, 모델이 처리하지 못한 입력은 기존 방식으로 넘깁니다.

**자유 요청** — [24건의 화면과 코드](open-runs.jsonl) 중 이번 모델이 만든 앱은 22건입니다. 구조와 연산 조합이 모두 새로운 앱은 9건이었지만, 9건 모두 요청을 충족하지 못했습니다. 나머지 두 건의 기존 방식도 실패했습니다. 이전 Transformer 빌드에서는 24건 모두 기존 방식이 선택됐습니다. 따라서 이 표는 앱 전체를 비교합니다. 학습 데이터와 결과 선택 방식이 서로 다릅니다.

- A07에서는 월세와 관리비를 정확히 더했으나 보증금과 도보 시간 제한을 함께 적용하지 못해 56만 원 대신 47만 원짜리 집을 골랐습니다.
- B12에서는 뜨개질 주기마다 다음 늘림까지 남은 단 수를 셌지만, 세 번 늘린 뒤 끝내야 하는 조건을 빠뜨렸습니다. 13단에서 또 3단 뒤에 늘리라고 표시했습니다.

[필수 동작별 실패 근거와 실행 반례](open-actions.json)

**조합 평가** — 별도 출제자에게 원하는 기능 두 가지씩을 알려주고 상황과 표현, 통과 조건은 직접 작성하게 했습니다. 세 빌드에서 판정이 달랐던 사례와 경계 조건을 아래에 정리했습니다.

| 항목 | 기존판 | 이전 Transformer | 이번 Transformer | 확인한 동작 |
| --- | --- | --- | --- | --- |
| H01 여행 준비 | 실패 | 실패 | 통과 | 중복 등록 차단, 챙긴 물건 숨김과 복원 |
| H02 발표자 추첨 | 실패 | 실패 | 통과 | 중복 당첨 방지, 남은 인원 2 → 1 → 0 |
| H04 장보기 | 실패 | 실패 | 통과 | 단가 × 수량, 품목별 금액과 예산 잔액 갱신 |
| H08 배구 | 실패 | 실패 | 실패 | 기본 시나리오는 맞았으나 11대 11에서 서브 차례 오류 |
| H09 재고 | 통과 | 통과 | 실패 | 기존 방식은 재고보다 많은 판매를 거절하고 내역을 보존 |

H08에서 두 점 차 승리와 교대가 함께 나오면 듀스에서 한 점마다 교대하도록 컴파일러가 가정했습니다. 사용자가 요구한 세 점마다 교대하는 규칙과 달라 실패로 판정했습니다. H09는 기존 방식으로 해결할 수 있는 요청을 새 모델이 잘못 가로챈 사례입니다. 다른 7건도 세 버전 모두 실패했습니다. H03의 상한 적용과 H10의 자동 시간 측정처럼 허용된 연산만으로 정확히 표현하기 어려운 경우도 있었습니다.

[12건의 실제 실행 기록](held-runs.jsonl) · [입력과 판정 근거](held-actions.json) · [모바일과 데스크톱 조작 검증](ui.json) · [화면 6장](screens/)

## 모델과 학습

| 항목 | 이번 실험 |
| --- | --- |
| 초기값 | 사전 학습 모델 없이 무작위 초기화, 시드 752 |
| 모델 크기 | 파라미터 274,765개, 이전 모델은 246,355개 |
| 구조 | 인코더 1층, 너비 32, 어텐션 헤드 2개, 피드포워드 너비 64 |
| 출력 | 상태 19개, 조건 10개, 계산 24개, 행동 12개에 대한 이진 예측과 숫자 역할 12개의 위치 예측 |
| 학습 목표 | 기능별 이진 교차 엔트로피와 숫자 위치 교차 엔트로피의 가중합 |
| 학습량 | [기본 문장](corpus.py) 46,080개와 [문맥 보강](context.py) 23,040개, AdamW로 3,840회와 1,440회 업데이트 |
| 학습 시간 | CPU 스레드 3개, [1단계](stage1.txt) 86.65초와 [2단계](stage2.txt) 32.55초 |
| 배포 | 텐서별 대칭 int8 압축, 메타데이터 포함 [가중치 파일](../../public/graph-weights.js) 368,699바이트, 단일 HTML 4,086,703바이트 |
| 실행 확인 | [96개 입력](parity.txt)에서 PyTorch와 JavaScript의 숫자 선택이 같았고 점수 최대 절대 오차는 0.000001 미만 |

[학습 코드](train.py) · [브라우저 추론 코드](../../public/graph-net.js) · [데이터 통계](corpus.json)

### 처음 보는 요청을 어떻게 검증했나

- [실험 계획](https://github.com/goonbamm/Daero/commit/d6273de)을 먼저 등록하고 [가중치·코드·판정 방식](https://github.com/goonbamm/Daero/commit/191df47)을 고정했습니다. 개발 과정과 예시를 보지 않은 AI 두 명이 각각 자유 요청 12개씩, 다른 한 명이 지정된 기능 조합 12개를 작성했습니다. [전 문장과 통과 조건](https://github.com/goonbamm/Daero/commit/d179ffd)을 저장한 뒤 첫 실행을 시작했습니다.
- [중복 검사](overlap.json)에서 한글·영문·숫자만 남긴 36개 요청은 서로 달랐습니다. 학습 문장 68,087개와 동결 시점의 텍스트 파일 1,083개에서도 전체 문장이 일치하지 않았습니다. 비슷한 주제나 부분 표현까지 새롭다는 뜻은 아닙니다.
- 지정한 기능 쌍 12개는 더 큰 조합 안에서도 학습에 쓰이지 않게 했습니다. 학습용 정답 중 실행 대상 60,845건을 6,199개 그래프로 묶고 모두 컴파일했습니다. 이름과 숫자, 표시 순서를 제외한 상태와 동작의 연결 구조, 더 단순한 조건과 연산 종류를 [각각 대조](novelty.json)했습니다. 두 기준 모두 일치 항목이 없고 실제 동작까지 확인한 경우만 새로운 조합의 성공으로 집계했습니다.
- 합성 요청 표본이 작고 세 프로그램 계열과 고정된 연산에 한정됩니다. 점수가 높은 잘못된 제안이 기존 방식을 밀어낼 수 있어 기본 배포판과 Pages는 유지했습니다.

## English

This research branch trains a 274,765-parameter Transformer encoder from scratch. It predicts state, guards, derived computations and actions in parallel, plus pointers to numbers in a Korean request. A typed compiler builds programs for Daero's existing renderer and bounded VM. The available operations and three program families are specified by the developers.

| Test | Original | Previous pointer Transformer | Graph Transformer |
| --- | ---: | ---: | ---: |
| Open compound goals | 0/24 | 0/24 | 0/24 |
| Second-frame median / p95 | 65.20 / 141.9 ms | 68.40 / 203.5 ms | 34.65 / 73.8 ms |
| Separate targeted compositions | 1/12 | 1/12 | 3/12 |

The graph build met the predeclared response and layout thresholds. Initial page load was about 44 ms slower than the original. Timing includes incorrect outputs and excludes speech recognition. Nine open predictions were novel on both program signatures and none solved its full task. On the targeted set, all three working graph programs had unseen structure and logic. These results show limited recombination of known primitives. They do not establish open-ended generation. The original inventory solution also regressed. The experiment remains opt-in.

[Download the offline build](Daero-graph.zip?raw=true) · [Reproduce](reproduce.md) · [Protocol](PLAN.md) · [Captured outputs and attribution](audit.json)
