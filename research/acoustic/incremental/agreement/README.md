# Daero · 말하는 중에 기록 시작하기

> 이 문서는 세 번째 시험에 관한 기록이다. [네 번째 시험](../scope/README.md)과 [내 목소리로 세 방법 비교하기](../../selfcheck/README.md)도 같은 서버에서 실행할 수 있다.

“팀별로 점수를 기록하고 합계를 보여 줘.”라는 말을 듣고 **팀 이름**, **점수**, **계산이 되는 표** 순으로 화면을 준비한다. 팀 이름을 입력하고 있는 동안 나머지 말을 계속 들을 수 있다.

[시험 결과](RESULTS.ko.md) · [오프라인 대화형 기록](results/replay.html?raw=true) · [180건 전체 판정](results/CASES.ko.md) · [연구 계획](PROTOCOL.ko.md) · [설치와 재현](REPRODUCE.md) · [English](#english)

**합성 음성 180건에서 사전 기준 5/6을 통과했다.** 지원하는 요청 120건 중 98건을 맞혔고 94건은 말끝 전에 정답을 준비했다. 범위 밖 요청에 7/60건을 잘못 실행해 허용한 6건을 넘겼다. 별도 브라우저 검사에서는 지원 요청 12건 중 10건에 값을 넣고 추가했다. [자유 요청 36건의 동작 검사](OPEN.ko.md)도 함께 공개한다.

![‘합계’를 확정하기 전에 청 팀의 점수 47을 입력한 로컬 Daero 화면](preview.png)

## 1. 직접 써 보기

**결과만 확인하려면** [HTML 한 파일](results/replay.html?raw=true)을 내려받아 브라우저에서 연다. 한 문장을 고르고 재생하거나 시간 막대를 움직이면 여섯 경로의 입력 단서, 오답 초안과 확정 시점을 확인할 수 있다. 실제 기록을 재현한 화면이다. 원음이나 마이크, 모델 설치가 필요 없다.

**마이크를 쓰려면** [로컬 설치](../../REPRODUCE.md#microphone)를 따라 Python 3.12, Node 22 이상과 한국어 Zipformer를 준비한 뒤 저장소 루트에서 실행한다.

```sh
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1 \
  python research/acoustic/serve.py ../daero-voice-data/zip-stream --agreement
```

1. 같은 컴퓨터에서 [단계별 직접 모드](http://127.0.0.1:8787/?mode=staged&denoise=off)를 열고 **마이크 시작**을 누른다. 예시처럼 한 문장을 말한다. `denoise=off`는 브라우저에 잡음 억제 해제를 요청한다. [기본 잡음 억제 설정](http://127.0.0.1:8787/?mode=staged)도 사용할 수 있다.
2. **입력 준비**에서 팀과 점수를 쓴다. 아직 저장되지 않는다. **초안**이 열리면 연산과 조건을 확인하고 **추가**를 누른다. 같은 이름과 자료형의 값만 옮긴다.
3. **입력 종료**를 누른다. 무음을 포함해 14초가 되면 자동으로 종료한다. 마이크를 열기 전에 [자동 종료](../../endpoint/README.md)를 선택하면 말한 뒤 조용한 시간이 1.6초 이어질 때 입력을 끝낸다. **취소**를 누르면 이번 입력을 폐기한다.

브라우저에서 `127.0.0.1`의 서버와 마이크를 연결한다. 서버는 녹음과 전사문을 저장하지 않는다. 실험 중 입력한 기록은 새로고침하면 사라진다. 기존 서버의 기본 모델과 GitHub Pages의 [공개판](https://goonbamm.github.io/Daero/)은 변경하지 않았다.

## 2. 파형에서 계산까지

```mermaid
flowchart TD
    A["마이크 · 16 kHz 모노 PCM"] -->|"80 ms마다 전송"| B["로그 필터뱅크 · 80차원"]
    B --> C["고정 한국어 Zipformer 인코더"]
    C -->|"같은 8 × 512 특징"| D["특징별 집계 모델"]
    C -->|"같은 8 × 512 특징"| E["GRU 모델"]
    D --> F["항목 · 팀 · 연산 · 비교 · 값 선택"]
    E --> F
    F -->|"강한 단서가 연속 두 번"| G["입력란부터 준비"]
    F --> H{"다섯 값에 모두 근거가 있나"}
    E -->|"지원할 수 있는 요청인가"| H
    H -->|"조건 충족"| I["관계 그래프 → Daero 코드 → 가상 머신"]
    H -->|"아직 불확실"| J["계속 듣기 또는 보류"]
    G -->|"편집값 확인"| K["추가 · 표 · 계산 · 실행 취소"]
    I --> K
    C -.->|"전사 비교 경로에서만"| L["디코더 + 결합기 → 인식문 → 설계기"]
    L -.-> I
```

1. [브라우저](../../web/pcm.js)가 녹음 중 새 샘플 1,280개를 모아 보낸다. [인코더](../../zipstream.py)는 첫 480ms 뒤 320ms마다 특징 벡터 여덟 개를 낸다. 이미 처리한 소리를 다시 계산하지 않도록 내부 상태를 보관한다.
2. [두 예측기](../increment.py)는 하나의 인코더 출력을 공유한다. 하나는 발화 중 짧지만 강한 신호와 평균을, 다른 하나는 순서에 따른 상태를 기억한다. 다섯 선택지별로 두 모델의 출력 점수인 로짓을 평균한다. GRU는 이 종류의 앱을 만들 수 있을지도 따로 판단한다.
3. [실행 판단](consensus.py)은 두 모델이 **같은 후보**에 준 점수의 기하평균을 항목마다 구하고 다섯 값을 곱한다. 예컨대 각 항목의 값이 0.95이면 곱은 0.774다. 하나만 0.40이고 나머지가 0.95이면 0.326이다. 두 번째 경우는 0.60에 못 미쳐 보류한다. 이 수치는 경험적으로 정한 기준으로, 정답 확률은 아니다. [기존 실행 조건](../policy.py)도 모두 충족해야 한다.
4. 예측이 `["점수", true, "mean", "ge", 10]`이면 [컴파일러](../../../relations/compose.js)가 새 기록을 추가하고 점수가 10 이상인 행만 모아 팀별 평균을 계산하는 프로그램을 만든다. [기존 VM](../../../../public/program.js)이 실행한다. 화면과 입력 보존 규칙은 두 번째 시험과 같다.
5. **종료 버튼**을 누르면 실제 음성을 모두 포함하는 데 필요한 마지막 구간을 계산한다. 이 경로에서만 320ms 길이의 무음으로 입력을 채운다. 녹음을 더 기다리지 않는다. [0~175개 패킷 검사](check_finish.py)에서 기존 방식과 공통된 입력 창을 실제 필터뱅크 값까지 대조했다.

## 3. 무엇을 학습했고 무엇을 고정했나

| 구성 | 역할 | 규모 |
| --- | --- | ---: |
| [한국어 스트리밍 Zipformer](https://huggingface.co/k2-fsa/sherpa-onnx-streaming-zipformer-korean-2024-06-16/tree/84fd200583460a3adb7f68b8dd6a740359a775ff) | 공용 인코더, 고정 | int8 파일 126,968,852바이트 |
| [특징별 집계 모델](../context/model/weights.npz) | 다섯 항목 | 97,845개 |
| [GRU 모델](../context/model/extra/weights.npz) | 다섯 항목과 지원 여부 | 169,467개 |
| 연구용 직접 경로의 학습 계수 합계 | 인코더 별도 | **267,312개 · 1,088,252바이트** |
| [이번 변경](policy.json) | 두 모델을 결합하는 규칙과 종료 처리 | **추가 학습 0개** |

[두 번째 연구](../context/DEVELOPMENT.ko.md)에서 한국어 합성 음성 4,976건으로 학습한 가중치를 그대로 사용한다. 당시의 시험 180건과 일반 낭독 64건은 이번 규칙을 선택하는 데 썼다. [새 비교](RESULTS.ko.md)는 설정을 먼저 고정한 뒤 새로 작성한 다른 180건이다. 이번 훈련에 없었던 24개 조합도 설정을 고르는 과정에서 이미 접했다.

**현재 범위는 120가지 수치 기록 조합**이다. 점수·금액·시간·무게 중 한 가지, 전체 또는 팀별, 합계·평균·최댓값 중 한 가지, 조건 없음 또는 10·20 이상·초과를 조합한다. 임의의 입력 필드, 다른 기준값, 복수 계산이나 새로운 연산은 만들지 못한다. [지원 범위를 알려 주기 전에 작성한 36건](../context/results/FREE.ko.md)은 모두 이 범위를 벗어났다.

## English

[Local setup and reproduction](REPRODUCE.md) · [Offline timeline](results/replay.html?raw=true) · [CPU results](results/summary.json) · [Browser traces](results/live.json)

This opt-in CPU profile streams Korean microphone audio into a frozen Zipformer. Two learned heads share each encoder update and score the same five choices. Their output logits are averaged, with a separate check for joint evidence before a program may run. The 267,312 head parameters were trained in the previous study. This experiment adds no learned weights. The direct path uses no transcript. The browser can present editable inputs while waiting for a complete program. The study used an explicit stop. The local app also offers [optional silence detection](../../endpoint/README.md).

The third trial passed five of six criteria. The model produced a correct final program for 98/120 supported synthetic requests, stable before speech ended for 94/120. It incorrectly committed 7/60 unsupported requests against a limit of six. The CPU stop-to-code p95 was 85.15 ms. In a separate 12-request browser check the stop-to-screen p95 was 106 ms, the maximum of this small sample. The test entered and added a value on all 10 correct final screens.

All 120 supported meanings were seen during policy selection. The evaluation tests new wording within a fixed records grammar. None of the 36 earlier unrestricted goals fit this grammar. Human read speech tests unintended activation only. Accuracy on spontaneous human app requests remains unknown.
