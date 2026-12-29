# Daero · 목소리로 만드는 기록 앱

말하는 중에 팀 이름과 숫자를 입력하고, 조건이나 계산이 정해지면 그 값을 이어서 쓴다. 한국어 음성을 직접 듣는 로컬 CPU 실험이다. “10점부터 팀별 평균을 보고 싶어” 같은 요청을 처리한다.

[실행 결과](RESULTS.ko.md) · [가상 마이크 72회](SCREEN.ko.md) · [전체 판정 180건](results/CASES.ko.md) · [자유 목표 36건](results/FREE.ko.md) · [내 목소리로 비교](../../selfcheck/README.md) · [재현](REPRODUCE.md) · [English](#english)

**말끝 전 정답 89/120건, 미지원 오답 9/60건, 자유 목표 해결 0/36건.** 네 번째 합성 음성 시험에서 지원 요청 95건을 최종 처리했다. 같은 음성을 전사한 뒤 기존 설계기로 처리하면 36건이었다. 지원하지 않는 조건을 놓쳐 여섯 기준 중 다섯 개만 통과했다. 기존 기본 모델을 유지한다.

[같은 자유 목표에 전사문과 원문을 각각 줘 본 결과](open/README.md)에서는 두 텍스트 설계기 모두 원문으로 여행비 정산과 도서 대여를 처리했다. 인식문에서는 정산만 확인했다. 특정 화분의 급수 날짜는 별도 판정했다.

![한 번의 합성 음성으로 세 방법을 비교하는 개인 점검 화면](../../selfcheck/preview.png)

위 [개인 점검](../../selfcheck/README.md)에서는 한 번 말하면 세 방법의 결과를 함께 볼 수 있다. Node 22 이상과 uv가 있다면 저장소에서 `uv run research/acoustic/try_voice.py --download`를 실행하고 `http://127.0.0.1:8787/check`에서 시작한다. 아래 수동 설치는 직접 모델만 시험할 때 쓴다.

## 직접 써 보기

- **기록 재생** · [HTML 파일 받기](results/replay.html?raw=true)를 눌러 저장하고 브라우저에서 연다. 180개 문장 중 하나를 선택해 시간 막대를 움직이면 어느 순간 입력란과 실행할 코드가 준비됐는지 비교할 수 있다. 저장된 실험 기록을 재생하므로 마이크와 모델은 필요 없다.
- **마이크** · [설치 안내](../../REPRODUCE.md#microphone)를 따라 Python 3.12, Node 22 이상, 고정한 한국어 Zipformer를 준비한다. GPU나 PyTorch 없이 실행한다. 설치 이후에는 음성을 외부에 보내지 않는다.

```sh
export OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1 OMP_NUM_THREADS=1
python research/acoustic/serve.py ../daero-voice-data/zip-stream --scope
```

1. 같은 기기의 Chromium으로 [단계별 직접 모드](http://127.0.0.1:8787/?mode=staged&denoise=off)를 연다. **마이크 시작**을 누르고 “팀별로 점수를 기록하고 합계를 보여 줘”라고 말한다.
2. **입력 준비**에서 팀에 ‘청’, 점수에 ‘47’을 써 본다. **초안**에서 조건과 계산을 확인한 뒤 **추가**를 누른다. 입력란을 옮길 수 없으면 편집하던 초안과 최종 앱을 구분해 보여 준다.
3. **입력 종료**를 누르거나 [자동 종료](http://127.0.0.1:8787/?mode=staged&denoise=off&end=auto)를 미리 선택한다. 자동 종료는 발화 뒤 약 1.6초의 무음을 기다린다. 한 번에 최대 14초이며 **취소**도 가능하다. 새로고침하면 입력한 내용은 사라진다.

[일반 설정](http://127.0.0.1:8787/?mode=staged)은 브라우저의 잡음 억제 기본값을 따른다. 위 주소의 `denoise=off`는 브라우저에 해제를 요청한다. 연구용 서버가 제공하는 입력 방식이며, [공개 웹 데모](https://goonbamm.github.io/Daero/)는 브라우저의 음성 인식 결과를 읽는다.

## 말하는 동안 어떤 계산을 하나

```mermaid
flowchart TD
  A["마이크 · 16 kHz 모노"] -->|"80 ms 패킷"| B["로그 필터뱅크 · 80차원"]
  B --> C["고정 Zipformer 인코더"]
  C -->|"매번 8 × 512"| D["채널별 집계"]
  C --> E["GRU"]
  C --> F["새 감지기 · 최근 600 ms의 단서"]
  D --> G["수치 항목 · 팀 구분 · 집계 · 비교 · 경곗값"]
  E --> G
  G -->|"안정된 일부 단서"| H["편집 가능한 입력란"]
  G --> I{"이 계산으로 요청을 처리할 수 있나"}
  F -->|"추가 조건을 놓칠 위험"| I
  E -->|"지원 여부"| I
  I -->|"근거 충분"| J["관계 그래프 → Daero 코드 → VM"]
  I -->|"근거 부족"| K["더 듣기 또는 보류"]
  H -->|"호환되는 값 이어 쓰기"| L["추가 · 표 · 계산 · 실행 취소"]
  J --> L
  C -.->|"전사 비교 경로"| M["디코더와 결합기 → 문장 → 설계기"]
  M -.-> J
```

[인코더](../../zipstream.py)는 첫 480ms 뒤부터 320ms마다 이전 상태를 이어 계산한다. [두 예측기](../agreement/consensus.py)는 같은 특징에서 다섯 값을 고른다. 점수 10 이상인 행만 모아 팀별 평균을 내는 의도라면 `["점수", true, "mean", "ge", 10]`이다. [컴파일러](../../../relations/compose.js)와 [실행기](../../../../public/program.js)가 이 값으로 편집 가능한 프로그램을 만든다.

[이번 감지기](local.py)는 40ms 간격 특징을 36차원으로 줄인다. 현재와 앞선 다섯 시점에서 추가 조건의 단서를 찾는다. 발화 중 가장 높은 거절 점수가 4를 넘으면 실행을 보류한다. [실행 정책](scope_model.py)은 두 모델의 동의 점수가 0.60 이상인 초안을 허용한다. 거절 점수가 0 이하인 경우에만 종료 시 동의 하한을 0.40으로 내린다. 기존의 다른 조건도 만족해야 한다. 점수는 확률로 보정되지 않았다.

| 구성 | 처리 내용 | 학습 계수 또는 크기 |
| --- | --- | ---: |
| [Zipformer](https://huggingface.co/k2-fsa/sherpa-onnx-streaming-zipformer-korean-2024-06-16/tree/84fd200583460a3adb7f68b8dd6a740359a775ff) | 동결한 한국어 음향 인코더 | int8 파일 126,968,852바이트 |
| [채널별 집계](../context/model/weights.npz) | 발화 중 강한 신호와 평균 | 97,845개 |
| [GRU](../context/model/extra/weights.npz) | 발화 순서와 지원 여부 | 169,467개 |
| [새 감지기](model/scope.npz) | 지원하지 않는 추가 조건 | 29,005개 |
| **직접 경로 세 모델 합산** | 공용 인코더 별도 | **296,317개 · 1,210,900바이트** |

[학습 과정](DESIGN.ko.md) · [선택한 설정](model/config.json) · [개발 설정 48개](results/GRID.ko.md) · [시험 기준](PROTOCOL.ko.md) · [브라우저 검사 계획](MIC.ko.md)

## 범위

점수·시간·무게·금액 중 한 가지를 전체 또는 팀별로 집계한다. 합계·평균·최댓값 중 하나를 고르고, 조건은 없거나 10·20의 이상·초과 중 하나다. 이 120가지 조합으로 새 앱을 실행할 수 있다. 여러 계산을 연결하거나 새 연산을 만들어 내는 범용 모델은 아직 구현하지 못했다. ‘이상’과 ‘초과’도 혼동할 수 있어 계산을 확인해야 한다.

## English

Daero listens to Korean microphone audio and opens editable fields while you speak. Run [the local setup](REPRODUCE.md#try-a-microphone) with `--scope` for the fourth experiment. To compare three methods on your own voice, use [`--checkup`](../../selfcheck/README.md). The direct models consume encoder features. Only the transcript baseline invokes speech recognition. The personal scorecard runs on the same machine, and the optional export contains counts only.

The fourth study used 296,317 trained parameters above a frozen Korean streaming Zipformer. On 120 new synthetic requests with assigned record semantics, the proposed method passed 95 VM tests. On 89, the correct program was ready before speech ended and stayed correct. Warm p95 from manual stop to code was 76.57 ms. The previous acoustic method solved 93, the ASR-plus-planner baseline solved 36, and the acoustic-text combination solved 97. The proposed method still committed 9 incorrect apps on 60 unsupported requests. The predeclared limit was 6.

All 36 new unassigned goals exceeded this one-field, one-aggregate grammar. **Zero were solved.** Although 24 of 120 record combinations were excluded from weight fitting, all were known during policy selection. No positive human requests were measured. [Full results in Korean](RESULTS.ko.md) · [Replay the six paths offline](results/replay.html?raw=true) · [Methods and commands in English](REPRODUCE.md).
