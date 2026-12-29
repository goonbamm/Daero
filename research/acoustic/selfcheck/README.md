# 내 목소리로 비교하기

[로컬 비교 화면](http://127.0.0.1:8787/check)에서는 한 번 말한 요청을 세 방법으로 처리한다. 화면에는 새 직접 모델이 만든 앱이 열린다. 다른 두 방법은 같은 소리로 어떤 계산을 만들었는지 표에서 비교한다. 한 번에 한 사람이 자기 기기에서 쓰는 **선택 기능**이다.

![가상 마이크로 첫 목표를 수행한 뒤 세 가지 처리 결과와 팀별 점수 합계를 확인하는 화면](preview.png)

## 시작하기

컴퓨터에 [Node.js 22 이상](https://nodejs.org/en/download)과 [uv](https://docs.astral.sh/uv/getting-started/installation/)가 있으면 된다. 마이크를 쓸 컴퓨터에 `research/scale` 브랜치의 [소스 ZIP](https://github.com/goonbamm/Daero/archive/refs/heads/research/scale.zip)을 내려받아 푼다. 이미 이 브랜치를 사용 중이면 그대로 쓴다. 저장소 루트에서 아래 명령을 실행한다.

```sh
uv run research/acoustic/try_voice.py --download
```

처음에는 uv가 Python 3.12와 필요한 패키지를 준비하고 [실행기](../try_voice.py)가 Hugging Face에서 [한국어 Zipformer](https://huggingface.co/k2-fsa/sherpa-onnx-streaming-zipformer-korean-2024-06-16/tree/84fd200583460a3adb7f68b8dd6a740359a775ff) 파일 4개(약 126.3MiB)를 받는다. 모델 파일의 크기와 SHA-256을 확인한 후 서버를 시작한다. GPU, API 키, npm 설치는 필요 없다. 서버를 끄려면 터미널에서 Ctrl+C를 누른다.

## 한 번 말하고 세 결과 보기

1. 서버와 같은 기기의 Chromium에서 [직접 종료](http://127.0.0.1:8787/check) 또는 [무음 1.6초 뒤 종료](http://127.0.0.1:8787/check?end=auto)를 연다. 깃허브 미리보기에서 링크가 열리지 않으면 주소창에 `http://127.0.0.1:8787/check`를 입력한다. 14초 제한이 있다.
2. 제시된 목표를 보고 **마이크 시작**을 눌러 본인 말로 한 번 부탁한다. 예를 들어 첫 목표는 팀 점수를 각 팀 안에서 모두 합산하는 것이다. 단위를 바꾸거나 다른 목표를 말해도 현재 표시된 목표로 채점한다. 말하다가 **취소**하면 집계에 들어가지 않는다.
3. **입력 종료**를 누른다. 새 직접 모델의 프로그램과 세 방법의 판정이 나타난다. 팀 이름과 점수를 입력하고 **추가**를 눌러 현재 앱이 동작하는지 직접 확인할 수 있다. 편집한 초안을 유지한 경우 표는 마지막 제안에 대한 평가다.
4. **다음 목표**로 넘어간다. 지원 목표 8개와 미지원 목표 4개를 합쳐 총 12개다. **집계 저장**은 그때까지 나온 건수만 JSON으로 내려받는다. 새로고침하면 처음부터 시작한다. 자유롭게 말을 해 보고 싶다면 같은 서버의 [일반 실험 화면](http://127.0.0.1:8787/?mode=staged)을 연다.

## 다시 실행하거나 기존 모델 쓰기

- 같은 컴퓨터에서 한 번 설치한 뒤에는 `uv run --offline research/acoustic/try_voice.py`로 실행할 수 있다. 기본 모델 보관 위치는 `~/.cache/daero/` 아래다. `XDG_CACHE_HOME`을 설정했다면 그 폴더를 사용한다.
- 이미 받아 둔 모델은 `uv run research/acoustic/try_voice.py --model-dir ../daero-voice-data/zip-stream`으로 지정한다. `--verify-only`를 덧붙이면 서버를 시작하지 않고 설치와 지문을 확인한다. 기존 파일과 지문이 다르면 덮어쓰지 않는다. 다른 빈 폴더를 `--model-dir`로 지정한 뒤 `--download`를 사용한다.
- 서버가 이미 실행 중이면 `--port 8788`처럼 다른 포트를 지정하고 터미널에 표시된 주소를 연다. uv 없이 실행하려면 [Python 설치 안내](../REPRODUCE.md#microphone)를 따라 `python research/acoustic/serve.py ../daero-voice-data/zip-stream --checkup`을 쓴다.

## 판정과 개인정보

- [새 직접 모델](../incremental/scope/PROTOCOL.ko.md), [직전 직접 모델](../incremental/agreement/README.md), [전사 후 설계기](../runtime.mjs)가 한 번의 [인코더 계산](paired.py)을 공유한다. 음성을 80ms 패킷으로 처리하며, 두 직접 모델은 인코더 특징만 본다. 비교를 위해 세 번째 경로에서만 음성을 전사한다. 발화 종료 때는 각 방식이 원래 사용하는 길이만큼의 특징을 전달한다. 프로그램에 정답 목표나 사전 문구를 보내지 않는다.
- [목표와 집계 코드](check.js)는 브라우저에만 있다. [VM 검사](../grade.mjs)는 빈 상태에서 시작해 11번 추가하고 한 번 되돌린다. 수치, 팀 구분과 경곗값을 확인한다. 지원 목표는 올바른 최종 기록 프로그램만 통과다. 범위 밖 실행은 미지원 요청에서 기록 프로그램을 만든 횟수다. 전사 경로의 다른 종류 제안은 별도로 세고 채점하지 않는다. 세 경로가 함께 계산하므로 처리 시간을 비교하는 용도로 사용할 수 없다.
- 음성은 같은 기기의 `127.0.0.1`로만 보낸다. 서버는 녹음 파일이나 전사 기록을 저장하지 않는다. 전사문 자체를 브라우저에 돌려주지 않지만 만들어진 프로그램에 발화에서 따온 말이 들어갈 수 있다. 세션 종료나 취소 때 설계기 상태를 지운다. 집계에는 이름, 발화, 입력값, 앱 코드, 녹음 또는 기기 식별자를 넣지 않는다. 단순 집계에도 본인의 사용 결과가 포함되므로 공유 여부는 직접 결정한다.
- 사람 목소리, 기기, 말투에 따라 결과가 달라진다. 이것은 개인 점검표다. 설명과 정답이 공개되어 있으며 제품의 전체 성공률이나 독립 평가로 사용할 수 없다.

## 구현 검증

[180개 합성 입력 대조](verification.json)에서 세 경로를 따로 실행한 결과와 비교했다. 11,040개 패킷에서 새 직접 경로의 모든 갱신 2,779개와 세 경로의 최종 프로그램 540개가 일치했다. [Chromium 가상 장치 검사](virtual.json)는 실제 `getUserMedia`와 AudioWorklet으로 합성 예시 한 건을 넣어 결과, 취소와 집계만 저장되는지 확인했다. 나머지 11행은 상태 전환 테스트다. 둘 다 사람 목소리의 정확도 측정에 합산하지 않는다.

[네 번째 시험 재현](../incremental/scope/REPRODUCE.md)에서 만든 `M`과 `T/wav`를 사용한다. 위 서버를 별도 터미널에서 실행한 상태로 Playwright와 Chromium을 준비한다. 시스템 Chromium을 쓸 때는 `CHROMIUM_PATH`로 경로를 지정한다.

```sh
A=research/acoustic
K="$A/incremental/scope"
python "$A/selfcheck/verify.py" "$M" "$T/wav" "$K/results"
python "$A/selfcheck/verify_http.py" "$M"
node "$A/selfcheck/browser.mjs" http://127.0.0.1:8787 "$T/wav/example.wav"
```

**English** · With Node 22+ and uv, run `uv run research/acoustic/try_voice.py --download` from the repository root. The launcher downloads and verifies four pinned model files (126.3 MiB) on first use. Open `http://127.0.0.1:8787/check` in Chromium on the same computer. Describe each of 12 goals once in Korean. Two direct models and one ASR-based planner share a streaming encoder. Only the active program and a scorecard are displayed. Scoring uses local VM actions. Refresh to discard the scores, or save a counts-only JSON file. The server does not store audio or transcripts. These are guided personal checks, with no claim of human-speech accuracy.
