# Local speech in the playground

[한국어 안내](#한국어-설정) · [Reproduce a browser trial](../../research/README.md) · [Data boundaries](../../SECURITY.md)

The default Node playground uses the browser's built-in speech service when you press the microphone. This optional Python server loads a Vosk model on your computer. The microphone button then sends PCM to a recognizer on **127.0.0.1 only**. This version disables the hosted model button. There is no fallback to a remote voice service. Neither server stores microphone audio.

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
