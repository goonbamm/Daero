# Daero 음성 실험실

> **처음이라면** [한 번 말하고 세 방법 비교하기](selfcheck/README.md)를 권합니다. [네 번째 실험](incremental/scope/README.md)에서 마이크 입력부터 프로그램이 만들어지는 과정, [배정한 기록 요청 180건과 자유 목표 36건의 결과](incremental/scope/RESULTS.ko.md)를 볼 수 있습니다.

> **후속 실험** · [말하는 중에 입력란 열기](incremental/README.md), [일상 표현을 늘린 두 번째 실험](incremental/context/README.md), [두 예측기의 동의를 확인하는 세 번째 실험](incremental/agreement/README.md)을 같은 로컬 서버에서 실행할 수 있습니다. [브라우저와 CPU 결과](incremental/agreement/RESULTS.ko.md)와 [자유 요청에서 실제로 작동한 기능](incremental/agreement/OPEN.ko.md)을 공개했습니다. 아래는 초기 직접 모델의 설명과 당시의 결과입니다.

**말하는 도중에 기록 앱을 열어 값을 넣을 수 있습니다.** 이 연구판은 마이크로 들어오는 한국어 음성에서 입력란과 집계 조건을 직접 예측합니다. 같은 컴퓨터에서 음성을 문자로 바꾼 뒤 기존 설계기로 보내는 경로도 선택할 수 있습니다.

**새 한국어 요청 24건 중 직접 경로 12건, 기존 전사 경로 8건이 실행 검사를 통과했습니다.** 지원 범위 밖 요청 12건 중 10건에도 기록 앱이 나왔습니다. 합성 음성에 한정된 결과입니다.

[CPU 비교 결과](RESULTS.ko.md) · [설치와 재현](REPRODUCE.md) · [평가 계획](PROTOCOL.ko.md) · [인코더 검증](ZIPSTREAM.md) · [English](#english)

![마이크 입력으로 팀별 점수 합계 앱을 만든 후 청팀에 47점을 추가한 화면](demo.png)

## 직접 해 보기

[설치 안내](REPRODUCE.md#microphone)에 따라 Python 3.12, Node 22 이상과 한국어 Zipformer를 준비합니다. 마이크에는 합성기와 PyTorch가 필요 없습니다. 저장소 루트에서 다음 명령을 실행합니다.

```sh
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 python research/acoustic/serve.py ../daero-voice-data/zip-stream
```

1. 같은 컴퓨터에서 `http://127.0.0.1:8787/`을 엽니다. **기존 직접**을 선택하고 **마이크 시작**을 누릅니다.
2. “팀별로 점수를 기록하고 합계를 보여 줘.”라고 말합니다. 초안에 팀과 점수 입력란이 나타나면 **청팀**, **47**을 입력하고 **추가**를 누릅니다.
3. **입력 종료**를 누릅니다. 최종 설계와 저장 방식이 같으면 입력을 유지합니다. 달라지면 편집한 초안과 최종안을 나누어 보여 줍니다. **설계와 실행 코드**를 열어 집계와 저장 동작을 확인할 수 있습니다.
4. **텍스트 경유**로 바꾸면 음성 인식문도 보입니다. 같은 음성을 쓰려면 [합성 예시](REPRODUCE.md#synthetic-example-and-live-browser-test)로 서버를 실행하고 **예시 듣기**를 선택합니다.

한 번에 한 사람, 요청 하나, 최대 14초입니다. 기본은 수동 종료입니다. 마이크를 열기 전에 [자동 종료](endpoint/README.md)를 선택하면 말한 뒤 약 1.6초간 조용할 때 종료를 요청합니다. 서버는 루프백에만 열리고 음성·인식문을 파일로 남기지 않습니다. 마이크 실험은 GitHub Pages의 기본 동작과 분리했습니다.

## 음성에서 앱까지

```mermaid
flowchart TD
    A["마이크 → AudioWorklet · 16 kHz PCM16"] -->|"80 ms / 1,280 샘플"| B["로컬 WebSocket · 80차원 음향 특징"]
    B --> C["고정 Zipformer 인코더 · 캐시 유지"]
    C -->|"8 × 512"| D["80차원 투영 · ReLU · 누적 어텐션 6개"]
    D --> E["항목 · 팀 구분 · 집계 · 비교 · 경계값 · 지원 여부"]
    E --> F["Daero 관계 그래프 → 실행 코드"]
    C --> G["기존 디코더와 결합기 → 인식문"]
    G --> H["기존 텍스트 설계기"]
    H --> F
    F --> I["같은 VM과 화면 · 편집 가능한 초안 → 확정"]
```

[마이크 처리기](web/pcm.js)는 녹음 파일이 완성되기를 기다리지 않습니다. 80ms마다 PCM을 보내고 종료 직전 남은 샘플도 패딩해 보냅니다. [서버](serve.py)가 [인코더](zipstream.py)에 전달하면 480ms에 첫 묶음이 나오고 약 320ms마다 갱신됩니다. **80ms는 전송 주기**입니다. 첫 초안은 최소 세 묶음에 해당하는 1.12초부터 가능하며, 단서가 약하면 더 기다립니다.

[직접 경로](stream.py)는 합성곱과 어텐션을 거친 인코더의 최종 투영 벡터를 읽습니다. 디코더, 결합기, 문자 인식 결과는 이 경로의 입력에 없습니다. 한 발화 안에서 [예측기](head.py)는 질문 여섯 개에 대응하는 가중합, 정규화 분모, 최댓값을 누적합니다. 새 프레임이 들어오면 기존 합의 기준을 새 최댓값으로 맞춘 뒤 더합니다. 음성 전체를 다시 계산할 필요가 없습니다. 시간 순서 정보는 인코더에 의존합니다.

예를 들어 “팀별로 점수 10점 이상만 평균 내 줘”에 필요한 선택은 `["점수", true, "mean", "ge", 10]`입니다. [컴파일러](../relations/compose.js)가 팀과 점수 입력, 추가·수정·삭제, `점수 ≥ 10` 필터, 팀별 평균과 표를 연결합니다. 임의의 코드를 모델이 작성하거나 실행하지 않습니다. 예측 결과가 달라지면 [같은 렌더러](../../public/widgets.js)가 화면을 갱신합니다.

| 구성 | 크기와 역할 |
| --- | --- |
| 한국어 스트리밍 Zipformer | 고정 int8 인코더 파일 126,968,852바이트. 벡터당 512차원 |
| 직접 예측기 | 42,897개 학습 계수. 512→80 투영 41,040개, 쿼리 480개, 출력 1,377개. [가중치](model/direct.npz) 180,012바이트 |
| 텍스트 경로의 음성 인식 | 같은 인코더에 디코더 2,844,692바이트와 결합기 2,581,421바이트, 토큰 표 추가 |
| 기존 연구판 텍스트 설계기 | [99,496개 계수의 선택기](../relations/model/README.md), 후보 생성 규칙, 공개판 대체 경로 |

비교 서버는 두 모드를 전환할 수 있게 관련 가중치를 함께 엽니다. Python에서 `Engine(model_dir, direct_only=True)`를 사용하면 음성 디코더와 결합기를 로드하지 않습니다. 두 경로 모두 모델 로딩은 지연 측정에서 제외합니다.

## 학습과 한계

[훈련 코드](train.py)는 고정 음성 인코더의 출력으로 648개 합성 음성을 학습했습니다. 양성 576개와 범위 밖 72개를 쓰고 짧은 접두부 일부는 보류하도록 학습했습니다. [기록](model/training.json)상 인코더 특징을 준비한 뒤 예측기만 학습한 시간은 CPU 43.1초입니다. 40에포크 중 25번째를 별도 개발 집합에서 골랐습니다. 32개 중 24개의 모든 항목이 맞았습니다. 중간 출력은 지원 확률 0.50과 각 선택의 최소 확률 0.55를 요구합니다. 종료 시에는 지원 확률만 확인하므로 불확실한 앱을 확정할 수 있습니다.

**표현 가능한 출력은 120가지입니다.** 점수·금액·시간·무게 중 하나, 전체 또는 팀별, 합계·평균·최댓값, 필터 없음 또는 10·20 이상·초과의 조합입니다. 이 중 24가지는 학습에서 제외했습니다. 새 입력 이름, 임의 숫자, 새로운 행동이나 여러 계산을 설계하는 능력은 검증되지 않았습니다. [결과와 실패 사례](RESULTS.ko.md)를 확인하세요.

## 연구 배경

- [Yao 외, Zipformer](https://arxiv.org/abs/2310.11230)의 여러 시간 해상도를 쓰는 인코더를 공개 한국어 체크포인트로 사용했습니다. [실제 프레임과 전사 대조](ZIPSTREAM.md)는 이 체크포인트에 한정됩니다.
- [Lugosch 외, Speech Model Pre-training for End-to-End Spoken Language Understanding](https://arxiv.org/abs/1904.03670)의 음성에서 여러 의미 항목을 예측하는 발상을 기록 앱의 연산 선택에 적용했습니다.
- [Cao 외, Sequential End-to-End Intent and Slot Label Classification and Localization](https://arxiv.org/abs/2106.04660)은 발화 안에서 의미가 드러나는 시점을 다룹니다. 이번에는 누적 어텐션을 사용하고, 실제로 조작 가능한 정답 초안이 끝까지 유지됐는지를 측정했습니다.
- [Arora 외, Rethinking End-to-End Evaluation of Decomposable Tasks](https://arxiv.org/abs/2106.15065)를 참고해 음색, 표현, 연산 조합을 나누었습니다. 합성 음색 분리는 실제 화자 검증을 대신할 수 없습니다.

## English

[Try a three-way local voice check](selfcheck/README.md) · [Fourth streaming study](incremental/scope/README.md#english) · [First staged microphone experiment](incremental/README.md#english). The results below refer to the original direct model.

[Run the local microphone demo](REPRODUCE.md#microphone) · [CPU protocol in Korean](PROTOCOL.ko.md) · [Replay the published traces](REPRODUCE.md#regrade-the-published-outputs) · [Case by case](CASES.ko.md)

The browser streams 80 ms PCM16 blocks over a loopback WebSocket. A frozen Korean streaming Zipformer produces its first encoder frames at 480 ms and updates every 320 ms. A trained 42,897-parameter head pools these frames online and predicts the field, grouping, aggregation, predicate, threshold and support flag. The direct path never decodes speech to text. Both paths use the existing Daero renderer. You can enter data before pressing stop. An edited draft is kept separate if the final app has incompatible storage.

| New synthetic Korean requests | Final VM pass | Correct before speech ended and stayed correct | Wrong draft shown | Median stop to final code |
| --- | ---: | ---: | ---: | ---: |
| Direct | 12/24 | 12/24 | 15/24 | 56.1 ms |
| ASR and research planner | 8/24 | 6/24 | 11/24 | 60.5 ms |
| ASR and public planner | 1/24 | 1/24 | 20/24 | 63.2 ms |
| ASR and domain rules | 8/24 | 7/24 | 9/24 | 58.4 ms |

These are warm CPU measurements with simulated block arrivals. A separate [live browser check](results/browser.json) used a synthetic microphone and retained a row entered during speech. This trial used explicit stopping. The [optional silence detector](endpoint/README.md) was added in a later study. Human app requests and hardware microphone latency remain unverified.

A separate AI author wrote the prompts after the model was frozen. Direct prediction passed 24/24 held-out combinations in a controlled wording, but only 2 of the 4 free-form requests with held-out combinations. It emitted a records app for 10/12 out-of-domain requests. Only 6/24 new in-domain utterances got a stable early answer without a preceding wrong draft. The paired result against the research planner was inconclusive (6 wins, 2 losses, two-sided exact p = 0.289). The output domain is limited to 120 combinations. This experiment leaves the public demo unchanged.
