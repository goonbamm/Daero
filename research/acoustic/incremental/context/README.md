# Daero · 말을 다 듣기 전에 여는 기록 앱

> [세 번째 비교](../agreement/README.md)에서는 이 가중치를 유지한 채 두 모델의 동의를 확인하고 종료 처리를 줄였다. [CPU·브라우저 결과](../agreement/RESULTS.ko.md)와 [자유 요청 동작 확인](../agreement/OPEN.ko.md)을 함께 볼 수 있다. 아래는 두 번째 시험 당시의 결과다.

“팀별로 점수를 기록하고 합계를 보여 줘.” 팀 이름이 먼저 들리면 입력란부터 연다. 사용자가 점수를 쓰는 동안 음성에서 계산 방식을 예측한다. 계산이 준비되면 같은 화면에서 점수를 추가하고 합계를 볼 수 있다.

**연구용 로컬 실행판**이다. 한국어 합성 예시에서 입력부터 실제 계산까지 확인했다. 사람이 읽은 일반 문장 64건 중 19건에 기록 앱을 잘못 확정했다. 직접 음성 경로는 실사용 기본 설정으로 권장하지 않는다. 공개 웹 데모는 기존 브라우저 음성 인식을 유지한다.

[두 번째 비교 결과](RESULTS.ko.md) · [180건별 결과](results/CASES.ko.md) · [자유 요청 36건](results/FREE.ko.md) · [개발 실험](DEVELOPMENT.ko.md) · [시험 전 계획](PROTOCOL.ko.md) · [재현](REPRODUCE.md) · [English](#english)

## 설치 없이 실험 결과 살펴보기

**[대화형 기록 내려받기](results/replay.html?raw=true)** · HTML 한 파일을 저장하고 브라우저에서 연다. 합성 음성 180건 중 하나를 선택하고 시간 막대를 움직이면 해당 순간 준비됐던 입력 단서와 계산 방식, 실행 검사 판정을 경로별로 볼 수 있다. 전사 경로에서는 당시 인식한 문장도 나온다. 마이크나 모델이 필요 없고 원음은 포함하지 않았다.

## 내 마이크로 실행하기

[설치 안내](../../REPRODUCE.md#microphone)에 따라 Python 3.12, Node 22 이상과 한국어 Zipformer를 준비한다. 저장소 루트에서 다음과 같이 실행한다. 학습 도구와 음성 합성기는 없어도 된다.

```sh
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1 \
  python research/acoustic/serve.py ../daero-voice-data/zip-stream \
  --head research/acoustic/incremental/context/model
```

1. 같은 컴퓨터의 [단계별 직접 모드](http://127.0.0.1:8787/?mode=staged&denoise=off)에서 **마이크 시작**을 누르고 위 문장을 말한다. 이 주소는 브라우저에 잡음 억제를 끄도록 요청한다. 브라우저 기본값을 쓰려면 [일반 주소](http://127.0.0.1:8787/?mode=staged)를 사용한다.
2. **입력 준비**에서 팀에 ‘청’, 점수에 ‘47’을 넣어 본다. 실행 **초안**에 합계가 보이면 **추가**를 누른다. 입력란만 열린 동안에는 행이 저장되지 않는다.
3. **입력 종료**를 누른다. 말을 다 했는지를 자동 판정하지 않는다. 무음을 포함해 최대 14초까지 받는다. 최종 판단이 달라지면 편집한 초안과 확정 결과를 구분해 보존한다. **취소**로 이번 입력을 폐기할 수 있다.

[개발용 가상 마이크 검사](results/browser.json)에서는 0.80초에 팀, 1.76초에 점수, 2.72초에 실행 초안이 나타났다. 종료 버튼을 누르기 655ms 전에 47점이 합계에 반영됐고 최종 결과에도 남았다. 이 수치는 같은 합성 예시 한 건에서 측정했다. 사람의 마이크 성공률은 아직 모른다.

## 음성에서 동작하는 화면까지

```mermaid
flowchart TD
    A["마이크 · 16 kHz PCM16"] -->|"80 ms씩 보냄"| B["80차원 로그 필터뱅크"]
    B --> C["고정 한국어 Zipformer 인코더"]
    C -->|"8 × 512"| D["특징별 집계 · 97,845개 계수"]
    C -->|"같은 8개 벡터"| E["GRU · 169,467개 계수"]
    D --> F["항목 · 팀 구분 · 집계 · 비교 · 기준값"]
    F -->|"연속 두 번 확인한 단서"| G["편집 가능한 임시 입력"]
    E -->|"지원 여부"| H{"실행 조건을 충족했나"}
    F --> H
    H -->|"예"| I["관계 그래프 → Daero 코드 → VM"]
    H -->|"아직 부족함"| J["다음 음성 대기 또는 보류"]
    G -->|"일치하는 값만 보존"| K["기록 · 표 · 계산 · 되돌리기"]
    I --> K
    C -.->|"전사 비교 경로만"| L["디코더 + 결합기 → 인식문 → 설계기"]
    L -.-> I
```

- [마이크](../../web/pcm.js)에서 1,280개 샘플을 받을 때마다 전송한다. [인코더](../../zipstream.py)는 480ms 시점에 처음 특징을 내고 이후 320ms마다 갱신한다. 이전 상태를 유지해 발화 전체를 다시 실행하지 않는다.
- [특징별 집계](../increment.py)는 순간적으로 강하게 나타난 단서와 전체 평균을 유지한다. [GRU](../models.py)는 시간에 따라 누적된 문맥에서 지원 여부를 판단한다. 두 모델 모두 같은 음향 벡터를 읽는다. 직접 경로에는 음성 인식문이 들어가지 않는다.
- [정책](../policy.py)은 계산 조건과 지원 점수가 충분할 때 초안을 연다. [임시 화면](../../web/stage.js)은 한글 조합 중인 입력이나 자료형이 다른 값을 새 앱으로 옮기지 않는다.
- “팀별로 **10점 이상인 기록만** 평균 내 줘”에서 예측 목표는 `["점수", true, "mean", "ge", 10]`이다. [컴파일러](../../../relations/compose.js)가 입력, 행 추가, 필터, 그룹과 평균을 구성한다. [실행기](../../../../public/program.js)가 정해진 연산을 수행한다. 신경망이 임의의 코드를 실행할 권한은 없다.

## 모델 규모와 표현 범위

| 구성 | 역할 | 규모 |
| --- | --- | ---: |
| [한국어 Zipformer](https://huggingface.co/k2-fsa/sherpa-onnx-streaming-zipformer-korean-2024-06-16/tree/84fd200583460a3adb7f68b8dd6a740359a775ff) | 학습하지 않은 공용 인코더 | int8 파일 126,968,852바이트 |
| [특징별 집계 모델](model/weights.npz) | 다섯 항목 예측 | 97,845개 |
| [GRU 모델](model/extra/weights.npz) | 지원 여부 예측에 사용 | 169,467개 |
| 직접 경로 추가 계수 합계 | 인코더 제외 | **267,312개 · 1,088,252바이트** |
| [첫 단계별 직접 모델](../model/config.json) | 슬롯과 거절 판정 | 189,826개 |
| [초기 직접 모델](../../model/direct.npz) | 누적 어텐션 | 42,897개 |
| [기존 전사 경로](../../../relations/model/README.md) | 인식문과 규칙, 연구용 선택기 | 선택기 99,496개 |
| [같은 자료로 학습한 문자 모델](model/lexical.npz) | 전사 후 문자 1~4개 연속 패턴을 분류 | 294,021개 |

가능한 조합은 **4 × 2 × 3 × 5 = 120가지**다. 점수·시간·무게·금액 하나에 전체 또는 팀별 합계·평균·최댓값을 계산한다. 행마다 적용할 조건은 없음, 10 이상, 10 초과, 20 이상, 20 초과 중 하나다. [훈련 4,976건](results/training.json)과 개발 144건에는 그중 96가지 의미를 사용했다. 남겨 둔 24가지는 기존 연산을 처음 보는 조합으로 묶은 것이다. 새로운 연산이나 임의의 앱 설계를 입증하지는 않는다.

## English

This local CPU study opens editable fields during Korean speech. A frozen streaming Zipformer emits eight 512-dimensional vectors after 480 ms and every 320 ms thereafter. Two learned heads share those vectors. The first predicts five choices for a records app. The second estimates whether the request fits the supported domain. The direct path uses no text decoder. Its 267,312 parameters exclude the 126,968,852-byte encoder. The server can also run transcript-based controls.

[Run the microphone or reproduce the experiment](REPRODUCE.md) · [Download the offline trace viewer](results/replay.html?raw=true) · [Scores](results/summary.json) · [Unrestricted goals](results/free-summary.json) · [Unrelated human read speech](results/fleurs.json)

The 120 combinations share a fixed compiler and VM. The test uses synthetic voices and AI-authored requests. The model falsely opened a records app for 19 of 64 unrelated human read-speech clips. There is no estimate of accuracy on spontaneous human requests. The research profile is opt-in. Neither the public web app nor the server's default model has changed.
On the same 120 supported synthetic utterances the new direct path passed 99 final VM checks, including 95 correct before speech ended. The previous staged model passed 22 final checks and the transcript planner passed 39. For combinations omitted from both fitting and calibration the new model passed 16/24. Wrong previews (25/120), out-of-scope activations (7/60) and explicit-stop p95 (108.87 ms) missed the preregistered targets. None of the 36 independently proposed unrestricted goals fit the fixed output grammar. Abstaining on all 36 solved none of them.
