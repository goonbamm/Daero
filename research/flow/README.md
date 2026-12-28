# Daero Flow

[다른 환경에서 이어가기 · 데이터와 GPU 실험 계획](NEXT.ko.md) · [관계 예측 실험](RELATIONS.ko.md)

[편집기 수정판 데모](guarded/Daero-guarded.zip?raw=true) · [동결판 데모](Daero-flow.zip?raw=true) · [모델 구조와 학습](MODEL.ko.md) · [문항별 실패 분석](gaps.ko.md) · [재현 절차](reproduce.md) · [English](#english)

**처음 보는 복합 자유 요청 32건을 끝까지 해결한 앱은 두 빌드 모두 0건이었다.** 학습에서 특정 연산 조합을 뺀 별도 과제에서는 기존 Wiring이 1/16, Flow 빌드가 4/16을 해결했다. Flow 모델이 직접 만든 앱은 3개였다. [진행 기준](PLAN.ko.md)을 충족하지 못해 연구 브랜치에만 공개한다. 기본판과 GitHub Pages는 유지한다.

## 무엇이 가능해졌나

편집기 수정판 ZIP을 풀어 브라우저로 `Daero-guarded.html`을 연다. 최초 평가를 재현하려면 동결판의 `Daero-flow.html`을 사용한다. 다음은 [지정 조합 T13](targeted.json)의 실제 요청이다.

> 친구들끼리 볼링을 쳤는데 게임 수가 제각각이야. 한 게임당 평균 점수가 제일 높은 친구를 동점자까지 전부 알려 줘.

사람 이름과 점수를 입력해 민지 100·140, 선우 120, 하늘 90·130을 기록하면 민지와 선우가 평균 120점으로 공동 선두다. 하늘에게 170점을 추가하면 평균 130점으로 단독 선두가 된다. 평균을 합계로 강제로 바꾸면 최초 선두가 민지 한 명으로 달라진다.

[![이름과 점수를 입력한 뒤 이름별 평균과 공동 선두 두 명이 표시된 Daero 실행 화면](screens/T13-1280.png)](screens/T13-360.png)

[모바일 화면](screens/T13-360.png) · [행을 선택해 수정하는 개발 사례](screens/edit-1280.png) · [첫 응답과 실제 조작 검증](actions.json)

Flow는 228,428개 파라미터를 처음부터 학습한 소형 Transformer다. 브라우저에서 한국어를 16개 연산 자리로 병렬 변환한다. 입력과 상태, 조건, 계산, 수정 동작의 연결을 예측하면 컴파일러가 허용되는 식으로 옮기고 기존 Daero 화면에 표시한다. 학습된 출력 문법에는 기록·집계·증감·산술 등 제한된 동작이 들어 있다. 임의의 상태 전이를 작성할 수 있는 수동 그래프보다 범위가 좁다.

## 단계별 증거

| 단계 | 관찰 | 판단 |
|---|---|---|
| 1. 실행 표현 | [공개 실패 과제](phase1.json) 16개를 수동 그래프로 재현. 조건부 동작 5개와 그룹 변경 6개 포함 | 8개 및 각 2개 기준 통과 |
| 2. 학습 문장 | 64개 개발 그래프의 재서술을 독립 검토자가 복원해 [126/128 일치](review.json) | 80% 기준 통과. 불일치 2개 제외 |
| 3. 학습과 내보내기 | 일상 문장 개발 검사에서 규칙 문장 4/32, 독립 재서술 포함 9/32, 추가 학습 후 12/32. [Python과 JS](parity.json)의 선택 모두 일치 | [모델·코드·검사 동결](https://github.com/goonbamm/Daero/tree/7ba9bef) |
| 4. 새 요청 | 아래 표에서 자유 요청, 직접 생성, 구조 일반화, 동결판 속도 기준 미달 | 공개 기본판 승격 중단 |

데이터 생성용 Qwen3-4B Q4는 CPU 처리 시간만 표본 측정했다. 실제 재서술은 학습 파일을 보지 않은 별도 에이전트가 정답 그래프의 요약을 보고 작성했고, 다른 에이전트가 문장만 보고 검수했다. [모델 카드](MODEL.ko.md)에 기존 형식과의 통제 실험, 중단한 예비 실행과 최종 학습량을 담았다.

## 동결 후 블라인드 평가

[기준 빌드 8659de7](https://github.com/goonbamm/Daero/tree/8659de7/research/wiring)과 [Flow 7ba9bef](https://github.com/goonbamm/Daero/tree/7ba9bef/research/flow)를 비교했다. 동결 뒤 별도 출제자 두 명이 저장소나 기능 목록을 보지 않고 [자유 요청](open.json)을 16개씩 썼다. 다른 출제자는 제외한 8개 조합별로 [두 문항](targeted.json)을 만들었다. 모두 합성한 한국어 문항이다. 실제 사용자 조사로 해석할 수 없다.

[문항·초깃값·변경 결과를 봉인](https://github.com/goonbamm/Daero/commit/cdef9b6)하고 목적 문장만 프로그램에 전달했다. [숫자와 기호를 정규화한 문장 중복](overlap.json)은 0건이었다. 의미가 비슷한 문제까지 배제하지는 못한다. 채점자는 A/B 순서를 섞고 경로를 숨긴 첫 응답에서 필수 동작을 확인했다. 필요한 입력이나 연산이 명백히 없으면 해당 단계에서 실패로 기록했다. 통과 후보는 동일한 실행기 상태에서 값을 바꿔 본 뒤 Chromium에서 [두 화면 크기로 162회 조작](actions.json)했다.

| 첫 응답 기준 | Wiring | Flow | Flow 목표 |
|---|---:|---:|---|
| 새 자유 요청 전체 | 0/32 | 0/32 | Wiring 초과 |
| 새 자유 요청 중 모델 직접 성공 | 0/32 | 0/32 | 4개 이상 |
| 성공한 자유 요청의 새 필수 구조 | 0종 | 0종 | 2종 이상 |
| 지정 조합 전체 | 1/16 | 4/16 | 참고 |
| 지정 조합 중 모델 직접 성공 | 1/16 | 3/16 | 4개 이상 |
| 지정 조합 중 일반 설계기 성공 | 0/16 | 1/16 | 별도 집계 |

[채점 근거 96건](results.json) · [자유 요청 첫 응답](open-first.json) · [지정 조합 첫 응답](targeted-first.json) · [추가 검산](goal-audit.md) · [실행 기록](pass-T.txt)

- **T02**에서 Flow는 회차별 독서량에 상한을 적용했다. **T06**에서 Wiring은 각 묶음 가격 중 최솟값을 구했다. 둘 다 마지막 추가를 실행 취소하고 다른 값으로 다시 넣어 검사했다. 과거 행을 지워 재입력하는 방법은 허용하지 않았다. 마지막 조작의 취소도 제외하면 전체는 Wiring 0/16, Flow 3/16이고 Flow 직접 성공은 2/16이다.
- **T11**에서 요일과 장르는 일반적인 ‘이름’과 ‘분류’ 칸에 각각 넣었다. 사용하지 않는 ‘수량’은 기본값 0으로 남겨도 건수가 맞았다. **T13**은 위 볼링 사례다. **T07**의 출근 소요 시간 정정은 Flow 빌드 안의 일반 설계기가 해결했다.
- 자유 요청에서 Flow 모델은 13건을 직접 생성했고 일반 설계기가 15건에 답했으며 4건을 거절했다. 모두 분모에 남겼다. 야간 근무 사례에서는 사용자가 직접 계산한 근무 시간만 합산했다. 출근·퇴근 시각과 휴게 시간을 받아 자정을 처리하는 연결이 빠졌다.

### 새 연결을 만들었는가

[학습 그래프 대조](novelty.json)에서 32,768행 중 거절을 제외한 31,219행을 컴파일했다. 8개 지정 연산 쌍은 훈련에 함께 등장하지 않았다. 다음은 Flow가 직접 만든 응답에서 각 기준이 훈련과 일치하지 않은 건수다. 새로운 오답도 포함한다.

| 문항 | 그래프 연결 | 연산·범위 집합 | 실행 코드 의존 관계 | 실행 코드 연산 집합 | 필수 출력 중심 연결 |
|---|---:|---:|---:|---:|---:|
| 자유 요청 13건 | 1 | 0 | 1 | 0 | 1 |
| 지정 조합 12건 | 7 | 4 | 7 | 3 | 7 |

필수 출력 검사에서는 대표 출력과 동작이 참조한 연결을 남기고 필드 이름과 상숫값을 지웠다. [연결을 바꿔 본 검사](perturb.json)에서 T02의 평균은 22에서 27로, T11의 그룹은 네 개에서 두 개로, T13의 공동 선두는 두 명에서 한 명으로 달라졌다. 세 건 모두 **지정 조합**에 해당한다. 자유 요청의 일반화 증거로 세지 않았다.

## 브라우저 성능

동일한 Chromium 156에서 자유 요청마다 각 빌드를 4회씩 번갈아 실행했다. 로딩은 새 문서 탐색부터 load 이벤트까지, 텍스트 반응은 입력 이벤트부터 두 번째 애니메이션 프레임까지다. 실패도 포함한다. 빠르게 틀린 응답도 이 수치에 들어간다. 실제 사용자에게 맞는 앱이 완성된 시간은 측정할 수 없었다.

| 동결판, 각 128회 | Wiring | Flow | 차이 | 허용치 |
|---|---:|---:|---:|---:|
| 텍스트 중앙값 | 44.95ms | 49.80ms | +4.85ms | +5ms |
| 텍스트 p95 | 84.50ms | 138.50ms | +54.00ms | +10ms |
| 초기 로딩 중앙값 | 405.61ms | 579.89ms | +42.97% | +10% |

[자유 요청 256회](open-summary.json)와 [지정 조합 32회](targeted-summary.json)에서 브라우저 오류와 문서 가로 넘침은 360px·1280px 모두 0건이었다. 두 HTML의 CSS 해시가 같고 렌더러와 실행기는 그대로다. 반복 시 첫 결과와 달라진 자유 응답은 없었다. [텍스트 원본 기록](open-runs.jsonl) · [지정 조합 기록](targeted-runs.jsonl)

### 입력 처리 개선 후 재측정

모델과 디자인을 고정하고 예열과 미리보기를 바꿨다. 매번 같은 32개 자유 요청으로 Wiring도 함께 재측정했다. 기기 부하가 달라지므로 각 행 안에서만 비교한다. 초기 로딩은 Wiring 대비 중앙값 변화율이다.

| 후속 빌드 | 텍스트 중앙값, Wiring → Flow | p95, Wiring → Flow | 초기 로딩 | 판정 |
|---|---:|---:|---:|---|
| [추론만 예열](runtime/open-summary.json) | 50.10 → 50.20ms | 106.70 → 121.20ms | −2.09% | p95 미달 |
| [미리보기 중복 제거](frame/open-summary.json) | 49.50 → 45.50ms | 91.10 → 88.00ms | −1.11% | 속도 통과, 편집 유실로 배포 제외 |
| [편집기 수정판](guarded/open-summary.json) | 44.25 → 47.55ms | 75.00 → 69.40ms | −1.36% | 세 속도 기준 및 편집 검사 통과 |

수정판은 초기 로딩 중앙값이 427.71ms에서 421.90ms로 줄었다. 자유 요청과 지정 조합을 합친 [288회 출력 대조](guarded/parity.json)에서 원본과의 차이, 브라우저 오류, 가로 넘침은 모두 0건이었다. [규칙 편집 검사](frame/guard.json)에서도 수정한 계산이 적용됐다.

입력과 제출을 같은 프레임에 처리하면 중간 미리보기를 한 번 건너뛸 수 있다. 이번 측정은 이 조건에서 얻은 결과다. 일반 타이핑이나 음성에서의 속도는 따로 검증해야 한다. 후속 실험은 이미 채점한 요청을 다시 사용했으므로 블라인드 정답률에는 포함하지 않았다. [변경 내역과 후속 실험 원본](runtime/README.md)

## 음성

같은 합성 음성 32개를 Vosk로 한 번씩 인식하고 인식 문장과 도착 시간을 양쪽에 동일하게 재생했다. 최초 조작은 화면이 생기는 즉시 시도했다. 말끝 250ms 이내에 확인되고 인식 확정 시 같은 값이 남은 후보는 Wiring 5개, Flow 1개였다. 이 중 각 빌드에서 한 건씩은 도중에 값이 사라졌다. 블라인드로 목적과 대조하자 **올바른 동작까지 유지된 경우는 양쪽 모두 0/32**였다. 음성 기준을 실질적으로 달성했다고 보지 않는다.

32건 중 17건은 인식기가 합성 발화가 끝나기 전에 확정했다. 인식 확정 시점의 중앙값은 말끝보다 약 2.24초 빨랐다. 조기 확정과 중간 수정이 섞여 있으며 실제 마이크 지연을 나타내지 않는다. 완성된 기록을 재생할 때 최대 네 페이지를 동시에 열었다. 첫 실행에서 녹음 파일을 기다리는 옵션이 헤더를 입력으로 읽어 오류가 났고 실제 재생 전 중단됐다. 완성된 파일로 64회 재생을 모두 확인했다.

[음성 측정 방법](voice/README.md) · [인식 기록](voice/traces.jsonl) · [시점·판정](voice/summary.json) · [원본 결과](voice/paired.jsonl)

## 다음 실험

[32건의 실패를 분류](gaps.ko.md)하니 날짜·시각 8건, 키와 집계 8건이 가장 많았다. 다음에는 **어떤 행을 바꿀지 결정하는 값과 어떤 값끼리 합칠지를 따로 예측**하게 한다. 예를 들어 투표자가 선택을 바꾸면 그 사람의 기록을 교체하고 사진별로 표를 다시 세야 한다. 날짜 계산 역시 문자열, 날짜와 소요 시간을 구별하는 입력부터 필요하다. 이번 문항은 앞으로 회귀 검사에만 사용한다.

## English

Flow is an experimental 228,428-parameter Transformer trained from scratch. The browser predicts typed fields, references, guards and multiple updates using 16 parallel queries. The compiler maps a limited grammar to Daero’s existing VM and renderer. The [offline download](Daero-flow.zip?raw=true) requires no model server.

Both builds solved **0/32** previously unseen open goals. On held-out operation pairs, Flow solved 4/16, including three direct model successes and one fallback, versus 1/16 for Wiring. One success per build used undo and re-entry for a changed last record. The frozen build missed the p95 and initial-load limits. Neither build retained a semantically correct first action on the 32 synthetic voice trials. The default app and Pages remain unchanged.

The [corrected preview build](guarded/Daero-guarded.zip?raw=true) passed the three speed limits on a [separate regression run](runtime/README.md) with input and submission in the same frame. All 288 responses matched the frozen runs. Voice and independent grading cover only the frozen build.

[Reproduce](reproduce.md) · [Sealed protocol](FREEZE.md) · [Per-case verdicts](results.json) · [Novelty](novelty.json)
