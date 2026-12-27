# 선택 기능 · 자연어로 프로그램 생성하기

기본 데모에서 브라우저는 입력 규칙이나 예시를 프로그램으로 컴파일합니다. “자전거 수리점에서 온 순서대로 이름을 기록하고 다음 손님을 부르는 화면”처럼 동작을 일상어로만 설명하려면 서버에 모델을 연결할 수 있습니다. 조건, 순서, 숫자가 틀릴 수 있습니다. [실제 모델 평가](../research/generation/README.md)를 참고하세요.

## 내 컴퓨터에서 GGUF 실행

Node 22 이상, Python 3.11 이상, `llama-cpp-python`에서 지원하는 C++ 빌드 환경 또는 호환 휠을 사용합니다. [측정 환경](../research/generation/README.md)에는 검증한 가중치의 출처와 해시가 있습니다. 모델 라이선스와 메모리 요구량을 확인하고 신뢰할 수 있는 GGUF를 저장소 밖에 준비하세요. 이 경로는 Qwen 계열 ChatML 토큰을 사용합니다.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r examples/model/requirements.txt
export GENLET_MODEL_PATH=/absolute/path/Qwen3-4B-Instruct-2507-Q4_K_M.gguf
export GENLET_PYTHON="$(command -v python)"
export GENLET_THREADS=2
npm start
```

서버에 `Local model ready`가 뜨면 [데모](http://127.0.0.1:3000)를 엽니다. 브라우저가 자체 처리하지 못한 문장을 제출하거나 음성 입력을 확정하면 현재 서버의 모델이 시도합니다. **AI로 생성**으로 다시 요청할 수도 있습니다. 입력 중인 문장은 매번 전송하지 않습니다. CPU에서는 첫 로딩과 첫 생성에 수십 초 이상 걸릴 수 있습니다. **생성 취소**나 Esc로 돌아갈 수 있습니다.

서버 한 개당 워커 한 개를 사용합니다. 요청마다 공통 지시문을 처리한 상태를 복원합니다. 동시에 한 요청만 처리하며 중단 시 이전 요청이 계속 자원을 쓰지 않도록 워커를 종료할 수 있습니다. 다음 요청은 다시 초기화해야 할 수 있습니다. 모델 파일, 파이썬 패키지, API 키는 독립 HTML에 포함되지 않습니다.

기본 설정은 [짧은 지시문](../examples/model/compact.txt)과 [GBNF 문법](../examples/model/program.gbnf)으로 출력 형식을 제한합니다. 2,048 토큰 문맥에 지시문, 요청, 이전 정의와 출력용 320토큰이 모두 들어가야 합니다. `GENLET_GUIDED=0`을 사용하면 4,096 토큰 문맥과 원래 지시문으로 비교합니다. 실험용 `GENLET_BRIEF=1`은 형식을 더 줄여 `hours = 4`만 적어도 입력칸이 생깁니다. 이 설정은 문법 제한을 켜며, 초기 배열도 목록으로 노출합니다. 짧은 출력도 틀릴 수 있으니 [실험 기록](../research/generation/README.md)을 확인하세요.

### 음성 입력을 먼저 계산하기

GGUF 서버에 연결한 뒤 **음성 앞부분 미리 보내기**를 직접 선택하면, 연속된 두 인식 문장에서 네 단어 이상 같은 부분을 한 번 먼저 보냅니다. 12~256자에 해당하고 이미 로컬에서 처리 가능한 문장이 아니어야 합니다. 워커는 최대 80토큰을 미리 계산합니다. 취소하거나 브라우저가 결국 직접 처리한 요청이라도 앞부분은 전송됐을 수 있습니다.

모델은 최종 요청이 올 때 출력을 시작합니다. 20초 이내 다음 요청에서 이미 보낸 토큰이 그대로 일치해야 재사용합니다. 입력이 정정됐거나 현재 앱을 수정하는 요청이면 원래 공통 지시문으로 돌아갑니다. 시간이 충분하지 않으면 오히려 느릴 수 있습니다. 외부 API용으로 이 기능을 켤 수 없습니다.

### 같은 서버에서 음성 인식도 사용하기

선택 사항입니다. 음성을 개인 서버로 보내려면 [음성 모델 준비](../examples/voice/README.md)를 먼저 마치세요. 위 모델과 함께 쓰려면 같은 Python 환경을 사용합니다. `GENLET_MODEL_PATH` 없이 음성만 연결해도 됩니다.

```sh
python -m pip install -r examples/voice/requirements-refine.txt
export GENLET_PYTHON="$(command -v python)"
export GENLET_VOSK_PATH=/absolute/path/vosk-model-small-ko-0.22
export GENLET_LANGUAGE=ko
export GENLET_REFINE_PATH=/absolute/path/faster-whisper-small
npm start
```

음성 메뉴에서 **서버 한국어 · 음성 전송**을 고르고 마이크를 누릅니다. 서버에서 첫 번째 인식 결과를 보내고, 브라우저가 동작을 찾지 못하면 서버가 한 번 더 인식합니다. `GENLET_REFINE_PATH`를 생략하면 Vosk만 사용합니다. 영어는 영어 Vosk 경로와 `GENLET_LANGUAGE=en`을 함께 지정합니다. 요청마다 인식 언어를 바꿀 수 있는 기본 브라우저 음성과 구분하세요. HTTPS 프록시를 사용할 경우 같은 출처의 `/speech` 웹소켓 연결도 전달해야 합니다.

기본 주소는 127.0.0.1입니다. 개인 전용 인증 프록시 뒤에 둘 때만 `GENLET_ORIGIN`에 정확한 HTTPS 출처를 지정하고 필요하면 `HOST`를 설정하세요. 포트가 필요하면 출처에 포함합니다. 경로와 끝의 슬래시는 제외합니다. 프록시가 Host와 Origin을 보존해야 합니다. 출처 검사는 사용자 인증을 제공하지 않습니다. 익명 공개 서비스용 서버가 아닙니다.

## Chat Completions 호환 서버

`GENLET_MODEL_PATH`를 해제한 뒤 다음 환경 변수를 사용합니다. 이 모드에서는 서버가 루프백에만 바인딩됩니다. API 키가 브라우저로 전달되지 않습니다.

| 변수 | 기본값 | 용도 |
| --- | --- | --- |
| `GENAPP_API_KEY` | 없음 | 설정하면 **AI로 생성**을 활성화 |
| `GENAPP_BASE_URL` | `https://api.openai.com/v1` | Chat Completions API 기본 주소 |
| `GENAPP_MODEL` | `gpt-4.1-mini` | 스트리밍이 가능한 모델 |
| `GENAPP_FORMAT` | `json` | 기존 카탈로그 모드의 전송 형식, `compact`도 지원 |

```bash
unset GENLET_MODEL_PATH
read -rsp 'API key> ' GENAPP_API_KEY
echo
export GENAPP_API_KEY
npm start
```

**AI로 생성**을 누르면 현재 요청이 해당 공급자에게 전송되고 사용료가 발생할 수 있습니다. **AI로 현재 앱 수정**을 선택한 경우에만 이전 프로그램의 정의도 전송합니다. 초기 이름, 값, 목록은 정의의 일부입니다. 실행 중 입력한 값, 미리 입력한 값, 다른 도구의 메모는 보내지 않습니다. 개인 키를 저장소나 공개 서버에 넣지 마세요. 실험 후 중지하고 `unset GENAPP_API_KEY`를 실행하세요.

로컬 호환 서버는 `GENAPP_BASE_URL=http://127.0.0.1:11434/v1`처럼 지정할 수 있습니다. 인증이 필요 없는 경우에도 버튼을 켜기 위해 `GENAPP_API_KEY=local`처럼 임시 문자열을 사용합니다. 키는 설정된 서버로 보내므로 주소를 바꿀 때 함께 바꾸세요. 외부 주소에는 HTTPS가 필요하고 리디렉션은 거절합니다.

## 스트림과 오류 처리

1. [브라우저](../public/app.js)가 `POST /generate`로 `{"mode":"program","text":"…","previous":[]}`를 보냅니다. 입력은 2,000자, 본문은 32KiB까지 받습니다.
2. [모델 지시문](../program-model.js)은 하나의 [Genlet 프로그램](program.md)을 요구합니다. 입력칸이나 완성된 동작이 먼저 오면 전체를 기다리지 않고 보여 줍니다.
3. 서버는 완성된 줄까지만 검사합니다. 보내는 각 레코드에는 검사를 통과한 **누적 소스**가 들어 있습니다. 브라우저도 이전 소스가 그대로 이어지는지 다시 확인합니다.

```jsonl
{"spec":{"type":"program","source":"app Dye\nnum red = 4"}}
{"spec":{"type":"program","source":"app Dye\nnum red = 4\nbutton Mix => red -= 1"}}
{"done":true}
```

4. 선언이 같으면 다음 줄이 도착해도 이미 입력한 값이 유지됩니다. 완료 신호가 없거나 전체 소스에 오류가 있으면 직전 앱으로 돌아갑니다. 검증된 앞부분은 **미완성 초안 검토**에서 확인한 뒤 수동으로 적용할 수 있습니다.
5. 새로 완성한 단독 프로그램은 탭 안에서 최대 20개까지 최근 요청과 연결됩니다. 같은 문장으로 다시 열 때 모델을 건너뜁니다. 이전 프로그램을 수정한 응답은 단독 요청으로 저장하지 않습니다. 새로고침하면 사라집니다.

`mode: "catalog"` 또는 모드를 생략한 기존 호환 API는 Chat Completions 경로에서 계속 쓸 수 있습니다. 이때만 `GENAPP_FORMAT`으로 객체와 짧은 튜플을 비교합니다. [과거 카탈로그 실험](../research/model/README.md)과 프로그램 생성 실험의 과제와 점수는 다릅니다.

## 키 없이 확인하기

```sh
node --test tests/model.test.js tests/program.test.js tests/server.test.js
npm run report:program -- --detail
```

API 통신 테스트는 모의 스트림을 사용합니다. 별도 연구 기록은 실제 공개 모델을 이 환경의 CPU에서 실행한 결과입니다. 외부 유료 모델의 속도나 정확도를 측정한 결과는 없습니다.
