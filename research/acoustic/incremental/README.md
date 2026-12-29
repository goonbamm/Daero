# Daero · 말하면서 시작하는 기록 앱

> **후속 연구** · [일상 표현을 늘려 학습한 두 번째 모델](context/README.md)과 [두 모델의 동의를 확인한 세 번째 비교](agreement/RESULTS.ko.md)를 공개했다. [자유 요청 36건](agreement/OPEN.ko.md)에서 실제 화면과 동작도 확인했다. 아래는 첫 시험의 모델과 결과다. [첫 시험의 대화형 기록](results/replay.html?raw=true)을 내려받아 브라우저로 볼 수 있다.

**“팀별로 점수를 기록하고 합계를 보여 줘.”** 말하는 도중에 팀 이름을 넣고 점수를 쓸 수 있다. 음성에서 계산 방식을 알아내면 같은 자리에 실행 가능한 기록 앱이 나타난다. 이미 입력한 값은 이름과 자료형이 일치할 때만 옮긴다.

[측정 결과와 한계](RESULTS.ko.md) · [180건 모두 보기](results/CASES.ko.md) · [개발 실험](DEVELOPMENT.ko.md) · [시험 전 계획](PROTOCOL.ko.md) · [실행과 재현](REPRODUCE.md) · [English](#english)

![팀과 점수 입력란이 먼저 열린 Daero의 로컬 마이크 실험 화면](demo.png)

## 지금 실행하기

[로컬 설치](../REPRODUCE.md#microphone)를 따라 Python 3.12, Node 22 이상과 한국어 Zipformer를 준비한 뒤 저장소 루트에서 실행한다. 추론에는 PyTorch나 합성기가 필요 없다. GitHub Pages의 공개판은 브라우저 음성 인식을 사용한다. 아래 실험은 별도 로컬 서버에서 동작한다.

```sh
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 python research/acoustic/serve.py ../daero-voice-data/zip-stream
```

1. 같은 컴퓨터에서 [단계별 직접 모드](http://127.0.0.1:8787/?mode=staged)를 연다. **마이크 시작**을 누르고 첫 문장을 말한다.
2. **입력 준비**가 보이면 팀에 ‘청’, 점수에 ‘47’을 넣는다. 이때는 아직 표에 저장되지 않는다. 실제 결과가 나오는 **초안**에서 계산 방식을 확인하고 **추가**를 누른다.
3. **입력 종료**로 확정한다. 최종 앱의 저장 구조가 바뀌면 편집한 초안과 최종 앱을 따로 볼 수 있다. **취소**는 이번 입력을 폐기한다.
4. 같은 음성으로 비교하려면 [합성 예시를 붙여 실행](REPRODUCE.md#check-the-stream-and-the-browser)한 뒤 **예시 듣기**를 쓴다. **기존 직접**은 첫 모델, **텍스트 경유**는 음성 인식문과 기존 연구판 설계기를 사용한다. 기본 경로 `/`는 첫 모델을 유지한다.

[Chromium 가상 마이크 한 건](results/browser.json)에서는 0.80초 분량을 받았을 때 팀, 1.76초에 점수, 2.72초에 합계 앱이 나타났다. 종료 신호보다 674ms 먼저 추가한 47점이 최종 표에도 남았다. 이 시연은 개발 중 회귀 검사에 사용했다. 새로운 시험 사례로 집계하지 않았다.

## 음성을 글자로 바꾸지 않고 어떻게 만드나

```mermaid
flowchart TD
    A["마이크 · 16 kHz 모노 PCM16"] -->|"80 ms마다 1,280개 샘플"| B["80차원 로그 필터뱅크"]
    B --> C["고정 한국어 Zipformer · 이전 상태 재사용"]
    C -->|"8 × 512"| D["슬롯 여섯 개가 새 음성 특징을 나눠 읽음"]
    C -->|"같은 프레임"| E["지원하기 어려운 요청의 단서 감지"]
    D --> F["항목 · 팀 · 집계 · 비교 · 경계값 · 지원 여부"]
    F -->|"일부만 확실함"| H["편집 가능한 임시 입력란"]
    E --> G{"실행 가능한 선택인가"}
    F --> G
    G -->|"예"| I["관계 그래프 → Daero 실행 코드 → 기존 VM"]
    G -->|"아직 모름"| J["추가 음성 대기 또는 보류"]
    H -->|"이름과 자료형 확인"| I
    I --> K["추가 · 표 · 계산 · 되돌리기"]
    C -.->|"전사 비교 경로"| L["디코더와 결합기 → 인식문 → 설계기"]
    L -.-> I
```

- **수신** · [AudioWorklet](../web/pcm.js)은 음성을 80ms 단위로 보낸다. [인코더](../zipstream.py)는 첫 480ms 이후 320ms마다 8개 벡터를 낸다. 스스로 말을 마쳤는지 판단하지 않는다. 종료 버튼 또는 14초 제한에서 남은 샘플을 보내고 마지막 계산을 한다.
- **의미 예측** · [슬롯 모델](models.py)은 512차원을 96차원으로 줄이고 네 프레임씩 묶는다. 직전 묶음과 지금 묶음을 함께 사용한다. 각 묶음에서 여섯 슬롯에 가중치를 배정한 다음 슬롯마다 지금까지 관측한 시간에 걸쳐 정규화한다. [스트리밍 구현](increment.py)은 과거 음성을 다시 읽지 않고 가중합과 분모만 갱신한다.
- **보류 판단** · [두 번째 모델](guard.py)은 프레임 둘씩 평균 내고 직전 80ms와 240ms의 특징을 함께 본다. 전체 평균과 국소 단서의 최댓값으로 거절 점수를 낸다. 훈련 중에만 [약한 라벨](guard_train.py)을 만든다. 두 모델은 인코더 한 번을 공유한다. 확률은 임계값 선택용 신경망 출력이며 정답일 확률로 보정하지 않았다.
- **단계별 화면** · [준비 표시](live.py)는 두 번 연속 같은 단서가 강할 때 연다. 예를 들어 팀 이름이 먼저 들리면 팀 입력란만 일찍 열 수 있다. [화면 전환](../web/stage.js)은 한글 조합 중인 문자열, 잘못 입력된 숫자 또는 다른 항목을 억지로 옮기지 않는다. 기록 동작은 실행 코드가 검증된 뒤 사용자가 직접 누를 때만 일어난다.
- **실행** · 예측이 `["점수",true,"mean","ge",10]`이면 [컴파일러](../../relations/compose.js)가 점수와 팀 입력, 행 저장, 각 행의 점수 ≥ 10 필터와 팀별 평균을 연결한다. [기존 실행기](../../../public/program.js)에서 정해진 연산만 실행한다. 앱의 상태와 행동은 이 컴파일러가 구성한다.

## 무엇을 학습했나

| 구성 | 직접 경로의 역할 | 학습 계수 또는 파일 크기 |
| --- | --- | ---: |
| [한국어 스트리밍 Zipformer](https://huggingface.co/k2-fsa/sherpa-onnx-streaming-zipformer-korean-2024-06-16/tree/84fd200583460a3adb7f68b8dd6a740359a775ff) | 음향 특징 추출, 가중치 고정 | int8 인코더 126,968,852바이트 |
| [음향 슬롯](model/weights.npz) | 입력 항목과 연산을 예측 | 117,957개 |
| [거절 판정](model/guard.npz) | 실행하기 어려운 조건을 감지 | 71,869개 |
| 새 직접 경로 합계 | 위 두 파일, 인코더 별도 | **189,826개 · 777,426바이트** |
| [이전 직접 모델](../model/direct.npz) | 이전 누적 어텐션 기준선 | 42,897개 |
| [기존 텍스트 선택기](../../relations/model/README.md) | 인식문과 후보 규칙, 공개판 대체 경로 | 선택기 99,496개 |
| [문자 분류기](model/lexical.npz) | 같은 자료로 학습한 전사 대조군 | 294,021개 |

기존 녹음 648건과 새 합성 녹음 4,328건으로 학습했다. 개발용 120건은 훈련과 분리했다. [훈련 기록](results/training.json), [선택 이력](results/selection.json), [스트리밍 일치 검사](results/streams.json)에서 계수와 점수를 확인할 수 있다. 직접 모드 추론은 음성 인식 디코더·결합기·인식문을 쓰지 않는다. 모드 전환이 가능한 서버는 이들을 미리 열어 두며, [직접 전용 실행](check_incremental.py)은 세 구성 요소를 로드하지 않는다.

**표현할 수 있는 범위**는 수치 항목 한 개(점수·금액·시간·무게), 전체 또는 팀별, 합계·평균·최댓값 한 가지, 필터 없음 또는 10·20 이상·초과다. 120가지 중 양성 훈련에는 96가지가 들어갔다. “개별 점수가 10 이상인 행만 더하기”와 “합계가 10 이상인 팀만 표시하기”는 다르다. 후자는 아직 지원하지 않는다. 임의의 새 입력명, 다른 숫자, 여러 연산이나 새 알고리즘의 생성을 검증한 실험도 아니다.

## 참고한 연구

- [Zipformer, Yao 외](https://arxiv.org/abs/2310.11230)와 [고정 체크포인트의 프레임 검증](../ZIPSTREAM.md). 이 프로젝트에서 학습한 부분은 인코더 뒤의 예측기다.
- [Slot Attention, Locatello 외](https://arxiv.org/abs/2006.15055). 슬롯 사이에서 특징의 가중치를 경쟁시키는 원리를 참고했다. 여기서는 슬롯의 의미를 미리 정하고 새 특징을 한 번만 배정한다. 원 논문의 반복적인 슬롯 갱신은 사용하지 않았다.
- [ALiBi, Press 외](https://arxiv.org/abs/2108.12409). 비교한 단일 인과 Transformer는 네 개의 거리 기울기를 사용했다.
- [FLEURS, Conneau 외](https://arxiv.org/abs/2205.12446)와 [한국어 시험 자료, CC BY 4.0](https://huggingface.co/datasets/google/fleurs/tree/70bb2e84b976b7e960aa89f1c648e09c59f894dd/data/ko_kr). 64개 파일을 선택해 PCM16으로 변환한 뒤 잘못된 실행만 집계했다. [변환과 출처](REPRODUCE.md#natural-read-speech-control)를 참고할 수 있다.

## English

[Set up the local microphone](REPRODUCE.md#microphone) · [Regrade the saved traces](REPRODUCE.md#regrade-without-models-or-audio) · [Model selection](results/selection.json) · [Blind results](results/summary.json)

Select **단계별 직접** on the local server. A frozen Korean streaming Zipformer feeds a 117,957-parameter slot model and a 71,869-parameter rejection model in parallel. They read the same frames without an ASR transcript. When a cue is consistent across two updates, an editable provisional field can appear. Once the operation is clear, Daero compiles a validated records program and transfers compatible inputs. The user explicitly stops the stream. A turn lasts up to 14 seconds.

All accuracy trials used synthetic speech. The 120 positive requests each express one of 120 supported meanings. The 60 negative requests cover similar but unsupported operations and unrelated tasks. Three independent AI sessions wrote the Korean utterances after the model freeze. The separate FLEURS test uses human read speech only to check unintended activation. This study leaves actual spoken app requests from people, arbitrary new schemas and multiple computations open.

In this round, the staged model passed 61/120 final execution checks and stayed correct before the end on 57/120. The original direct model passed 63 and 60 respectively. Wrong executable previews fell from 73 to 9, and out-of-scope final records apps fell from 38/60 to 3/60. The ASR path with the original planner passed 43 final and 27 early checks. End-of-input p95 was 84.65 ms for the staged model, with one warmed CPU thread and explicit stop. The accuracy and early-readiness goals remain open.
