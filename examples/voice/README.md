# Local speech recognition for Daero

[한국어 안내](#한국어-설정) · [Reproduce a browser trial](../../research/README.md) · [Data boundaries](../../SECURITY.md)

The default Node playground uses the browser's built-in speech service when you press the microphone. This optional Python server loads Vosk or [Korean Zipformer](#한국어-저지연-실험) on your computer. The microphone button then sends PCM to a recognizer on **127.0.0.1 only**. This version disables the hosted model button. There is no fallback to a remote voice service. Neither server stores microphone audio.

For the combined Node demo with speech and program generation on a single server, see [server speech](../../docs/model.md#같은-서버에서-음성-인식도-사용하기). That separate configuration adds an explicit choice in the voice menu. Selecting it and pressing the mic sends audio to the app server, which can be remote.

## Run

Use Python 3.11+ with a supported Vosk wheel, a modern browser with AudioWorklet and one extracted [Vosk model](https://alphacephei.com/vosk/models). Keep models outside the checkout. The application and license of each speech model are separate from this project's MIT license.

From the repository root, run these commands. Replace the model path with the unzipped folder. No Node.js process is needed for this option.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r examples/voice/requirements.txt
python examples/voice/test_server.py
python examples/voice/server.py --model ../models/vosk-model-small-ko-0.22 --port 3001
```

Open [http://127.0.0.1:3001](http://127.0.0.1:3001). Check that the header says **기기 내 음성**. Press the microphone, grant access and wait until the message says **듣고 있어요**. Say “이십오 분 집중하고 오 분 쉬는 타이머 만들어 줘”. You can use a partial preview while you finish. For English, restart with `--model ../models/vosk-model-small-en-us-0.15` and try “I need a counter for eight glasses of water”. The surrounding playground labels remain Korean.

The server preloads one acoustic model and accepts one active session. A new WebSocket handles one utterance. The browser captures a mono 16 kHz stream and sends signed little-endian 16-bit samples in 80 ms blocks. The server sends only changed partials and a final result. The first recognition endpoint, a second press of the mic button or 20 seconds of audio ends the turn. Escape discards the preview and stops capture. A blocked microphone or an unsupported sample rate may require text input.

Use a trusted machine and a trusted model. This is a development server with host and origin checks. It does not authenticate other processes on the computer. It binds to 127.0.0.1 and does not support a reverse proxy. Do not publish this server or use recordings from other people without their permission.

## 한국어 설정

브라우저 음성 서비스 대신 이 컴퓨터의 CPU로 인식하려면 위 명령을 사용하세요. [한국어 소형 모델](https://alphacephei.com/vosk/models/vosk-model-small-ko-0.22.zip)을 내려받아 압축을 풀고, `--model` 뒤에 실제 폴더를 지정합니다. 모델과 의존성을 설치한 뒤에는 인터넷 없이 실행할 수 있습니다. 주소는 반드시 표시된 `127.0.0.1`을 사용하세요.

1. 상단의 **기기 내 음성** 표시를 확인하고 마이크 버튼을 누릅니다.
2. 권한을 허용하고 “듣고 있어요”가 보이면 말합니다. “체크리스트와 이십 분 타이머가 필요해”처럼 두 도구를 이어 말해 보세요.
3. 마이크를 다시 누르면 인식을 마칩니다. Esc로 취소하고 직전 구성으로 돌아갈 수도 있습니다. 최대 20초까지 받습니다.
4. 종료하려면 서버에서 Ctrl+C를 누릅니다. 개인 정보가 들어갈 수 있는 음성이나 전사문을 저장소에 올리지 마세요.

숫자와 부정어에 특히 주의하세요. 잘못 들은 결과가 그대로 표시될 수 있습니다. 음성으로 장부를 요청해도 서버는 실행 화면에서 입력한 금액이나 메모를 읽지 않습니다.

## 여러 문장과 선택적 재인식

**여러 문장 듣기**를 켜면 첫 문장 뒤의 짧은 쉼에서 녹음이 끝나지 않습니다. 마이크를 다시 누르면 종료합니다. 전체 제한은 20초입니다. 짧은 문장은 기본 설정으로 듣는 편이 빠릅니다.

Vosk 결과로 현재 앱을 만들 수 없을 때 로컬 Whisper로 다시 읽을 수도 있습니다. Python 3.12에서 아래 의존성과 신뢰할 수 있는 CTranslate2 가중치를 사용하세요. 모델 폴더에 `config.json`, `model.bin`, `tokenizer.json`, `vocabulary.txt`가 있어야 합니다. 가중치는 [Systran/faster-whisper-small](https://huggingface.co/Systran/faster-whisper-small)에서 별도로 준비합니다.

```sh
python -m pip install -r examples/voice/requirements-refine.txt
python examples/voice/server.py --model ../models/vosk-model-small-ko-0.22 \
  --refine ../models/faster-whisper-small --language ko --port 3001
```

영어는 영어 Vosk 폴더와 `--language en`을 함께 지정합니다. 재인식 기능을 켜면 이번 발화만 메모리에 담아 둡니다. 첫 전사로 브라우저가 요청을 이해하면 별도 추론을 생략합니다. 실패할 때만 마이크를 끈 뒤 추가로 인식합니다. 인식기가 틀린 단어를 맞는 말처럼 전달한 경우 재시도하지 않을 수 있습니다. [합성 음성 실험](../../research/generation/README.md)에서 실제 오인식 예를 확인할 수 있습니다.

With **여러 문장 듣기** enabled the client keeps intermediate endpoints until you press the mic again or the 20-second budget expires. Optional `--refine` runs a local CPU Whisper model once if the browser planner declines the first candidate. Use a matching Vosk folder and `--language en` for English. This retains the current audio in memory and can add seconds. A valid but incorrect first transcript can still pass. The adapter does not use a remote fallback.

## 한국어 저지연 실험

Python 3.12에서 [스트리밍 모델](https://huggingface.co/k2-fsa/sherpa-onnx-streaming-zipformer-korean-2024-06-16)과 [문장 단위 모델](https://huggingface.co/k2-fsa/sherpa-onnx-zipformer-korean-2024-06-24)을 따로 준비합니다. 각 폴더에는 `tokens.txt`와 encoder, decoder, joiner의 int8 ONNX 파일이 하나씩 필요합니다. 두 모델의 이용 조건과 출처를 확인하세요. 두 Zipformer 모델의 가중치는 별도로 설치합니다. [문장 계산기의 선택 실험](../../research/math/README.md#한국어-숫자-인식-실험)에 쓰는 숫자 분류기만 저장소에 포함됩니다.

```sh
python -m pip install -r examples/voice/requirements-zipformer.txt
python -m pip install huggingface_hub
hf download k2-fsa/sherpa-onnx-streaming-zipformer-korean-2024-06-16 \
  --revision 84fd200583460a3adb7f68b8dd6a740359a775ff \
  --include '*.int8.onnx' 'tokens.txt' --local-dir ../models/zip-stream
hf download k2-fsa/sherpa-onnx-zipformer-korean-2024-06-24 \
  --revision 4eecf29bd7799383116985ee57ec79239dbab8b4 \
  --include '*.int8.onnx' 'tokens.txt' --local-dir ../models/zip-batch
python examples/voice/server.py --model ../models/zip-stream --zipformer \
  --review ../models/zip-batch --early --port 3001
```

[127.0.0.1:3001](http://127.0.0.1:3001)에서 **기기 내 음성**을 확인합니다. 이 명령은 음성과 브라우저 설계만 실행합니다. 생성 모델까지 연결하려면 위 서버를 끄고 [Node 실행 방법](../../docs/model.md)을 따르세요. 서버로 전송하는 설정에서는 마이크를 누르기 전에 선택한 음성의 위치를 확인하세요.

- `--zipformer` 하나만 쓰면 스트리밍 인식기가 문장을 갱신합니다. 인식기가 종료 신호를 보내면 최근 800ms의 무음을 확인합니다. 그 사이에 소리가 들렸다면 신호가 계속 유지되는 동안 최대 1.2초 더 확인합니다. 직접 중지는 기다리지 않습니다.
- `--review`를 더하면 짧은 쉼이나 문장 끝에서 다른 모델로 이번 발화를 다시 읽습니다. 첫 문장으로 앱을 만들지 못했거나 인식한 수치가 다를 때 두 번째 해석을 시도합니다. 쉼 뒤에 음성이 들어오면 처음 시도한 짧은 녹음은 확정에 쓰지 않습니다.
- 스트리밍 모델이 종료 신호를 보낼 때 최근 880ms가 조용하면 녹음을 끝냅니다. 보통 종료 신호가 16회 연속이면 잡음이 있어도 종료합니다. 신호가 계속되는데도 충분히 큰 소리가 여러 번 나고 강약이 바뀌면 무음 기준을 최대 1,040ms까지 늘리고 연속 신호를 최대 96회까지 기다립니다. 음악처럼 강약이 있는 배경음도 녹음 시간을 늘릴 수 있습니다. 마이크를 다시 누르면 즉시 녹음을 멈추며 전체 상한은 20초입니다.
- `--early`는 앞의 두 옵션이 모두 필요합니다. 한 문장 모드에서 최대 22회, 1.12초부터 4.64초까지 320ms 간격으로, 이후 10.72초까지 480ms 간격으로 앞부분 인식을 시도합니다. 끝부분 예측에 쓸 수 있는 횟수나 시간이 다 되면 앞부분 인식을 다시 허용합니다. 뒤늦게 도착한 후보를 버리고 일부 미리보기만 앞당깁니다. 최종 문장을 결정할 권한은 없습니다. CPU 사용량이 늘고 틀린 화면이 잠시 보일 수 있습니다.
- **여러 문장 듣기**에서는 앞부분 재인식을 건너뜁니다. 모든 모드에서 입력 수치와 단위를 확인하세요. 무음, 주변 소음, 끊어 말하기에 따라 끝을 놓칠 수 있습니다.

```sh
python examples/voice/test_server.py
```

The low-latency Korean configuration uses two separate transducers from k2-fsa. Only the streaming one is required. `--review` adds full-utterance verification. `--early` allows bounded, speculative prefixes for single utterances. Audio stays in memory on the selected server for the turn. See [measurements and limitations](../../research/goals/README.md).

### 인식 도중 계산식 유지

먼저 계산기가 떴을 때 인식기가 단어를 더하면서 이름을 적는 목록으로 해석이 바뀌기도 합니다. 처음 문장과 수식의 근거가 모두 남고 새 수량이나 수정 지시가 없다면, 기존 계산기를 마지막으로 표시한 지 3초 이내의 중간 결과에 한해 그 화면을 유지합니다. 확정 문장은 항상 별도로 해석합니다.

두 번째 인식기가 같은 앞부분과 어미를 읽고 초기값을 포함한 실행식 전체가 앞서 보인 계산기와 같으면, 그 인식 문장을 통째로 채택하고 선택 사실을 화면에 표시합니다. 한 문장 입력에서만 사용합니다. 문장 조각이나 값을 합치지 않습니다. 두 인식기가 함께 오인할 수도 있어요. [판정 코드](../../public/outline-review.js)와 [입력 보존 검사](../../tests/speech-meter.js)를 확인하세요.

### 한국어 끝소리 미리 읽기

“어느 교실의 평균 습도가 가장 낮아?”에서 ‘낮’을 일찍 알아보려는 선택 기능입니다. 위에 명시한 스트리밍 Zipformer의 39프레임 입력과 32프레임 이동에 맞췄습니다. 메모리에 ONNX 세션을 추가해 CPU 사용량이 늘어납니다.

```sh
python -m pip install -r examples/voice/requirements-tail.txt
python examples/voice/test_tail.py
python examples/voice/server.py --model ../models/zip-stream --zipformer \
  --review ../models/zip-batch --early --tail --port 3001
```

한 문장을 듣다가 비교 질문 단서가 나오면 1.12초부터 6.4초까지 최대 32회, 별도 인식기에서 끝부분에 임시 무음을 붙입니다. 이때 전체 문장을 매번 다시 계산하지 않도록 실제 소리로 채워진 구간까지만 인식 상태를 보관합니다. 무음을 붙인 분기의 상태는 폐기합니다. 동시에 `--early`의 앞부분 재인식은 쉽니다. 원래 음성, 실제 말끝 시각과 마지막 문장 검토는 그대로입니다.

이미 양쪽 결과가 나온 표에서 항목 이름, 연산, 기록 조건이 모두 그대로일 때만 임시 순위를 붙입니다. 틀릴 수 있고 최종 문장에 따라 정정될 수 있습니다. 원본 인식기가 내용을 바꾸면 조작한 기록을 잃을 수도 있습니다. [두 가지 음성 실험](../../research/questions/README.md#can-we-hear-the-order-sooner)을 참고하세요.

### 한국어 비교 질문의 문장 검토

두 Zipformer 모델을 쓰는 경우에만 선택할 수 있습니다. [Kiwi](https://github.com/bab2min/kiwipiepy)가 같은 발화에서 나온 두 문장의 자연스러움을 서버 안에서 평가합니다. 별도 라이브러리와 한국어 모델을 설치하고 미리 불러오므로 메모리와 시작 시간이 더 필요합니다. 설치 패키지는 자체 라이선스를 따릅니다.

```sh
python -m pip install -r examples/voice/requirements-korean.txt
python examples/voice/test_korean.py
python examples/voice/server.py --model ../models/zip-stream --zipformer \
  --review ../models/zip-batch --early --words --port 3001
```

`--words`는 `--tail`과 독립적으로 켤 수 있습니다. Node 서버에서는 `GENLET_KOREAN_WORDS=1`을 사용합니다. 한 문장 모드에서 이번 미리보기를 조작하지 않았을 때만 이 점수로 다른 문장을 고릅니다. 비교 기준과 계산 방식, 순위 방향이 일치하고 측정값 하나의 이름만 바뀌어야 합니다. 그 이름의 마지막 음절도 같아야 합니다. 예외로, 첫 인식기에 “가장 낮을까?”처럼 끝부분만 남고 두 번째 문장이 정확히 그 말로 끝나면 전체 문장을 채택할 수 있습니다.

점수가 높아도 사용자가 한 말과 다를 수 있습니다. [실험 기록](../../research/questions/README.md#choosing-between-complete-transcripts)에서 변경된 문장과 실패한 사례를 볼 수 있습니다.

## 실제 말끝 추정

서버 인식이나 기기 내 음성으로 입력한 뒤 **실행 화면 옆 ms 표시**를 누르면 최근 측정 결과를 볼 수 있습니다. 소리가 감지되고 입력란이나 버튼이 있는 단일 프로그램을 완성했을 때 표시합니다. 처음 화면을 조작할 수 있던 시점, 최종 규칙이 유지되기 시작한 시점, 음성 인식을 확정한 시점을 비교합니다. 마지막으로 큰 소리가 감지된 시점이 기준입니다. 소음과 기기 지연에 영향을 받으며, 동작이 맞는지는 직접 확인하세요. [자세한 측정 방법](../../docs/goals.md#내-목소리로-확인하기)

## 기록장 미리보기

[기본 앱](../../research/conversation/README.md#한국어)에서 기록장에 관한 질문을 끝까지 듣기 전에 초안을 열어 볼 수 있습니다. 위의 한국어 스트리밍과 문장 단위 모델, `requirements-tail.txt`가 필요합니다. 프로젝트 루트에서 사용할 Python 환경을 활성화한 다음 실행합니다.

```sh
python -m pip install -r examples/voice/requirements-tail.txt
python examples/voice/server.py --model ../models/zip-stream --zipformer \
  --review ../models/zip-batch --early --tail --drafts --operators --port 3001
```

[로컬 화면](http://127.0.0.1:3001)에서 **기기 내 음성**을 확인하고 “색상이 파랑인 상품의 이름을 알려 줘”라고 말해 보세요. 색상과 이름을 기록하는 빈 양식이 생깁니다. 기록을 추가하고 검색 조건을 바꿔 보세요. 새로고침하면 데이터가 사라집니다. 외부 데이터를 검색하지 않습니다.

Node 서버에서 같은 방식을 쓰려면 다음과 같이 실행한 뒤 [기본 앱](http://127.0.0.1:3000)에서 **서버 한국어 · 음성 전송**을 직접 선택합니다. 주소를 확인한 뒤 마이크를 누르세요. 이 설정에서 음성은 선택한 서버에 전달됩니다. 인터넷에 서버를 공개할 필요가 없습니다.

```sh
GENLET_PYTHON="$(command -v python)" \
GENLET_ZIPFORMER_PATH=../models/zip-stream \
GENLET_REVIEW_PATH=../models/zip-batch \
GENLET_RECORD_PREVIEW=1 npm start
```

- 한 문장 모드에서 6.4초까지 문장 끝을 예측합니다. 짧은 쉼에 한 번 더 읽습니다. 문장 단위 모델은 [질문과 집계에 쓰는 단어](operators.txt)에 가중치를 둡니다. 다른 종류의 질문에도 영향을 줄 수 있고 CPU 사용량이 늘어납니다. 기본값은 꺼짐입니다.
- 인식 중 만든 기록장에 직접 값을 넣었다면, 인식이 끊기거나 마지막 문장이 바뀌더라도 편집하던 앱을 유지합니다. 다른 기록장으로 해석된 경우 **새 기록장 열기**로 바꿀 수 있습니다. 처음 앱은 같은 탭의 최근 요청에서 다시 열 수 있습니다. 여러 문장 모드, 탭을 닫거나 새로고침하는 경우에는 이 보존 동작을 기대하지 마세요.
- 인식기가 비슷한 발음의 다른 항목을 고를 수 있습니다. 설계 보기에서 이름과 조건을 확인하세요. 첫 [평가 계획](../../research/conversation/PLAN.md)은 마지막까지 유효한 초안과 잠시 나타났던 화면을 따로 셉니다.
