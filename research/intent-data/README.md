# Daero · 한국어 앱 설계 데이터

**한 문장을 들은 뒤 어떤 입력란을 열고, 언제 더 물어보고, 언제 계산을 확정할 수 있을까?** Daero의 기존 실행기에서 한국어 요청, 입력 이력과 실제 동작을 대조할 수 있는 연구용 자료다. 첫 버전의 이름은 `daero-intent-1`이다.

[제작 결과와 한계](REPORT.ko.md) · [파일 형식](FORMAT.ko.md) · [CPU 재현](REPRODUCE.ko.md) · [검수 안내](GUIDE.ko.md) · [English](#english)

> **현재 상태**　AI가 작성하고 별도 AI 세션과 코드로 검증했다. 사람 검수와 재배포 결정이 남았다. 사용자 녹음·사용 이력은 없다. 이 자료로 새 모델을 훈련하지 않았다.

## 같은 기록으로 다른 계산 가르치기

직원 ‘단’이 출장 중 택시비 8천 원과 6천 원을 적었다. 다른 직원의 영수증도 한 장 섞여 있다. 한도는 1만 원이다.

| 요청 | 단의 환급액 | 결정적인 차이 |
| --- | ---: | --- |
| “택시비를 한 번 탈 때마다 만 원까지만 돌려주면 직원마다 얼마씩 받게 돼?” | 14,000원 | 각 영수증에 한도를 적용하고 더한다. |
| “택시비를 직원마다 전부 더하고 한 사람당 만 원까지만 돌려주면 각각 얼마씩 받게 돼?” | 10,000원 | 먼저 직원별로 더하고 한도를 적용한다. |

두 해석은 같은 칸을 쓴다. 세 번째 입력에서 처음 답이 달라진다. `D05`의 첫 화면에서 입력 순서를 움직여 차이를 확인할 수 있다. 조건이 모호하면 한도가 건별인지 사람별인지 물을 수 있다.

## 어떻게 쓰나

| 원하는 작업 | 생성한 폴더에서 열 파일 |
| --- | --- |
| 설치 없이 직접 조작 | `Daero-Intent-Lab.ko.html` |
| 첫 실험에 쓸 선별본 | `conservative/examples.jsonl`의 **640건**과 `conservative/load_data.py` |
| 질문에 답하는 도중 말이 바뀌는 상황 | `conservative/updates.jsonl`의 1,040개 관측 상태 |
| 다른 앱의 내용을 직접 읽어 올지 사람이 옮겨 적을지 구분 | `conservative/boundary/boundary.jsonl`의 80쌍 |
| 다섯 묶음에서 처음 등장하는 연산과 연결 | `routing/coverage.jsonl`의 160개 기준 동작 |
| 원문과 파생 앱의 차이 확인 | `ideas.jsonl` 및 `original/`의 원래 요청·후속 기대·참고 앱 |
| 실행 프로그램과 계산 근거 조사 | `train/cases.jsonl`, `dev/cases.jsonl`, `fresh.jsonl` |
| 보류 이유와 AI 재검토 확인 | `routing/ratings.jsonl` 및 `routing/report.json` |

학습 후보 원본은 **128개 상황, 256개 동작, 첫 요청 1,024건**이다. 계산 중복과 해석 차이를 검토해 48개 상황의 모든 파생 행을 선별본에서 뺐다. 이후 실험에서는 80개 상황을 나눈 다섯 묶음 중 하나를 검증에 쓴다. 분할 번호와 정답은 모델의 입력에서 제외한다. 개발용 96건과 여기서 나온 음성·정정 사례는 새 시험에 재사용할 수 없다.

## 바로 재현하기

저장소 루트에서 Node.js 24, Python 3.12, Bash와 gzip을 사용한다. 첫 명령은 네트워크, 모델 다운로드, 브라우저 패키지 없이 저장된 추론 기록과 실행 증거를 검증한다. 두 번째 명령은 원문을 출력하지 않고 선별본과 분할을 확인한다. 결과 경로는 매번 새 폴더여야 한다.

```sh
DAERO_NO_HTML=1 PYTHON=python3 bash research/intent-data/reproduce.sh ../intent-run
python3 ../intent-run/conservative/load_data.py --holdout 0
```

개발 의존성을 설치한 환경에서는 `DAERO_NO_HTML=1`을 생략하면 검수용 HTML도 만들어진다. [재현 안내](REPRODUCE.ko.md)에 실제 브라우저 검사, 예전 30만 행과의 중복 비교, 합성 음성 재측정 조건을 구분했다.

## 검증 결과 읽기

```text
첫 요청 ──┬── 기존 설계기 ── 후보와 첫 제안 ─────────────────┐
          └── 필요한 동작 ── 정답 프로그램 ── Daero 실행기 ──┼─ 같은 값과 조작으로 비교
                            별도 Python 계산 ── 예상 결과 ──┘

합성 음성 ── 80ms 패킷 ── Zipformer ──┬── 중간 전사 ── 공개판 또는 연구판
                                     └── 음향 특징 ── 기존 직접 경로
```

기준 앱 320개는 20,486개 시점에서 별도 계산과 일치했다. 이 검사는 준비한 답을 확인한다. 개발용 실행 요청 64개에서 기존 관계 설계기의 최대 네 후보 중 동작이 맞는 후보가 나온 요청은 **7개**였다. 첫 선택도 7개였다. [미리 정한 기준](PROTOCOL.ko.md) 48개에 미달해 후보 순위 학습과 GPU 확대를 보류했다. 여기서 일반화나 외부 프로젝트 대비 우위를 판정할 수 없다.

## 연구 기록

[전체 순서](PLAN.ko.md) · [분할 기준](SPLIT.ko.md) · [첫마디 보존](original/PLAN.ko.md) · [문장만 보는 추가 검토](routing/PLAN.ko.md) · [확인 대화](routing/DRAFTS.ko.md) · [외부 연결](routing/BOUNDARY.ko.md) · [음성](speech/PLAN.ko.md) · [종료 신호](speech/LATENCY.ko.md) · [화면 측정](speech/SURFACE.ko.md)

## English

This Korean development corpus pairs goals with editable Daero programs, independent Python reference calculations and executable counterexamples. Start with the 640 first requests in `conservative/`. Its five folds group related requests, follow-ups, revisions and matching computation signatures. All material is synthetic. Human review and data redistribution decisions are pending. The 96 development requests influenced analysis and must stay out of future blind tests. Existing candidate coverage was 7/64. No new model was trained.
