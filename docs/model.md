# 선택 기능 · 자연어로 프로그램 생성하기

브라우저는 한국어와 영어로 말한 목적을 읽고 입력칸과 동작을 함께 설계합니다. 순서를 정하거나 변화를 보고 싶은 경우처럼 바로 처리하는 예는 [목적만 말하기](goals.md)를 참고하세요. 이 문서는 브라우저가 해석하지 못한 요청을 위해 서버에 생성 모델을 붙이는 방법을 설명합니다. 오해와 계산 오류가 생길 수 있으므로 [실제 실험 기록](../research/goals/README.md)도 함께 확인하세요.

## 브라우저에 설치된 모델

[Daero.zip](../demo/Daero.zip?raw=true)의 HTML 하나로도 브라우저가 제공하는 모델을 쓸 수 있습니다. 실험 기능이며 기본값은 꺼짐입니다. `LanguageModel` API가 노출되고 서버 제공자가 없는 경우에만 **기기 AI로 보완**이 보입니다. 브라우저 버전, 하드웨어와 파일을 연 위치에 따라 지원 여부가 달라집니다.

1. **기기 AI로 보완**을 켭니다. 브라우저가 영어 모델을 이미 사용할 수 있다고 알려줄 때만 세션을 엽니다. 이 화면은 모델을 설치하지 않습니다. **기기 AI 연결** 표시가 나타나면 준비가 끝납니다.
2. 원하는 일을 말하거나 적습니다. 빠른 해석기가 해결하지 못한 요청을 확정하면 모델이 입력칸과 동작을 만듭니다. **AI로 생성**을 누르면 같은 요청을 다시 설계합니다. 한 줄, 200자 이내로 입력하세요. 한국어는 기기에 설치된 한국어 → 영어 번역 기능이 필요합니다. 이름이나 안내가 영어로 나올 수 있습니다.
3. 모델은 요청마다 새 대화에서 한 개의 프로그램을 작성합니다. 이전 앱, 입력값과 기록은 포함하지 않습니다. 위조된 동작이나 잘못된 계산을 모두 검출할 수는 없습니다. 입력을 바꿔 결과를 확인하고, 필요하면 규칙을 직접 열어 보세요.
4. 취소하거나 유효하지 않은 프로그램을 받으면 이전 앱으로 돌아갑니다. 체크를 해제하면 기기 세션도 닫힙니다. 외부 API로 자동 전환하지 않습니다. 마이크의 음성 인식 경로는 별개입니다. 브라우저 음성 인식은 외부 서비스를 사용할 수 있습니다.

기기 AI와 같은 컴퓨터의 GGUF 서버에서는 **인식 확정 전 생성**을 별도로 선택할 수 있습니다. 말이 끝나기 전에 모델 요청을 최대 한 번 시작하고 마지막 문장이 정확히 일치할 때만 결과를 이어받습니다. [이전 120건에서의 기회 분석](../research/purpose/AHEAD.md)으로는 실제 지연 개선을 확인하지 못했습니다.

[통합 검사](../tests/resident-browser.js)는 네트워크를 끈 Chromium에서 모의 모델과 실제 배포 HTML을 사용합니다. 실제 브라우저 모델의 생성 품질이나 속도는 측정하지 않았습니다. 모델 설치가 필요한 경우에는 [별도 실험판](https://github.com/goonbamm/realtime-genapp/tree/experiments/open-fields/examples/open-fields)에서 지원 여부와 개별 다운로드 선택지를 검토할 수 있습니다.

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

서버 한 개당 워커 한 개를 사용합니다. 한 번에 한 요청만 처리합니다. 취소하면 워커가 가능한 다음 토큰에서 멈추고, 서버가 남은 응답을 버린 뒤 같은 모델을 재사용합니다. 10초 안에 멈추지 못한 워커는 종료할 수 있습니다. 모델 파일, Python 패키지, API 키는 독립 HTML에 포함되지 않습니다.

### 기본 생성 경로

- 단일 계산으로 보이면 [수식 지시문](../examples/model/expression.txt)과 [수식 문법](../examples/model/expression.gbnf)으로 최대 48토큰을 요청합니다. 변수 이름에서 입력칸을 만들고, 단위와 계산을 확인할 수 있도록 식을 노출합니다. 숫자가 사라지거나 형식 검사를 통과하지 못하면 전체 프로그램을 다시 생성합니다. 이 경우 대기 시간이 길어집니다.
- 다른 요청과 **AI로 생성**은 [설계 지시문](../examples/model/designer.txt)과 [GBNF 문법](../examples/model/program.gbnf)을 사용합니다. 일부 순환 할당에서 이전 값을 보존하고, 버튼으로 바뀌는 값이 숨겨져 있을 때 출력란을 덧붙인 뒤 VM에서 검사합니다. 2,048토큰 문맥에 지시문과 요청, 이전 정의, 출력용 320토큰이 모두 들어가야 합니다. 생성 경로에서 검사를 통과해도 수식이나 의도는 틀릴 수 있습니다.
- 새로 생성할 때 `54만 3천 원` 같은 단위를 서로 같은 값으로 읽을 수 있으면 서버의 로컬 모델에 `543000원`으로 보냅니다. 브라우저는 읽어 낸 양의 금액이 생성된 식의 숫자에 포함되는지도 확인합니다. 누락되면 기존 화면을 유지하고 검토용 초안을 제공합니다. 단위 환산으로 같은 금액을 표현해도 보류할 수 있고, 금액을 엉뚱한 곳에 사용한 오류는 통과할 수 있습니다. 기존 앱을 수정할 때는 이 검사를 생략합니다.
- `GENLET_FORMULAS=0`은 전체 프로그램 경로만 사용합니다. `GENLET_DESIGNER=0`은 v0.3의 [짧은 지시문](../examples/model/compact.txt)을 사용합니다. `GENLET_BRIEF=1`은 선언을 줄여 입력과 목록을 추론하는 별도 실험입니다. `GENLET_GUIDED=0`과 기본 brief 설정은 문법 제한 없이 4,096토큰 문맥을 사용합니다.
- GPU를 지원하는 llama-cpp-python 빌드에서는 `GENLET_GPU_LAYERS=-1`로 모든 층의 GPU 배치를 요청할 수 있습니다. GPU 속도는 측정하지 않았습니다. 장치 메모리와 빌드를 확인하세요.

### 모델이 입력 항목과 동작을 한 줄로 설계하게 하기

GGUF 실행 전에 `export GENLET_OUTLINE=1`을 추가합니다. 기본값은 꺼짐입니다. 이 모드는 위의 수식 단축 경로를 대체합니다. `GENLET_GUIDED=0`, `GENLET_DESIGNER=0`, `GENLET_BRIEF=1`과는 함께 쓸 수 없습니다. 브라우저의 로컬 설계기가 처리하지 못한 새 요청을 제출할 때 작동합니다. 기존 앱 수정과 **AI로 생성**은 전체 프로그램을 요청합니다.

모델은 [지시문](../examples/model/outline.txt)과 [문법](../examples/model/outline.gbnf)에 따라 입력 항목, 연산, 순서를 최대 96토큰의 [한 줄 명세](outline.md)로 작성합니다. 예를 들어 `모종 키# | by 모종 | mean 키 | desc 키`는 모종별 평균 키가 큰 순서로 표를 만듭니다. 서버는 한 줄을 모두 받은 뒤 수치가 빠졌는지 확인하고 이름과 연산을 컴파일합니다. 중간 조각은 실행하지 않습니다. 문법에 맞는 프로그램도 단위나 수식이 틀릴 수 있습니다.

모델이 `?`를 내거나 명세가 불완전하거나 검사를 통과하지 못하면 전체 프로그램 생성을 한 번 시도합니다. 이때는 두 번 기다리게 됩니다. 요청에 지원하지 않는 외부 기능이 필요하다고 판정하거나 모델이 `UNSUPPORTED`를 내면 중단합니다. 사용자가 취소해도 재시도하지 않습니다. 아래의 **음성 앞부분 미리 보내기**를 켜면 먼저 받은 토큰은 짧은 경로에만 재사용합니다. [두 생성 방식의 실험 계획](../research/purpose/DECODER.md)을 함께 확인하세요.

### 필드 이름을 한 번씩만 쓰는 실험

`export GENLET_OUTLINE=implicit`으로 바꾸면 [별도 지시문](../examples/model/implicit.txt)과 [문법](../examples/model/implicit.gbnf)을 사용합니다. 모델이 `by 포도밭 | mean 당도 | desc`를 내면 [어댑터](../implicit-model.js)가 포도밭은 문자, 당도는 숫자로 정하고 당도의 평균을 구해 내림차순으로 정렬합니다. `by 교실 | latest 점검일`은 실제 점검 순서가 뒤섞여도 교실별 가장 늦은 날짜를 표시합니다. `=Mass/Volume`과 같이 시작한 식에서는 두 변수가 숫자 입력칸이 됩니다.

이 방법은 입력 항목과 집계 방법을 한꺼번에 적어 같은 이름이 여러 번 필요할 때 발생하는 오류를 줄이려는 실험입니다. 기호를 줄여 표현하지 못하는 조건도 있습니다. 기존 한 줄 방식과 마찬가지로 명세가 잘못되면 전체 프로그램으로 한 번 재시도합니다. 브라우저가 설계한 앱을 이 방식으로 바꾸거나 이전 앱의 입력을 모델로 보내지 않습니다. [재시험 계획과 한계](../research/purpose/IMPLICIT.md)를 참고하세요.

### 요청별 생성 방식 선택

`export GENLET_OUTLINE=adaptive`로 설정하면 [선택기](../decode-policy.js)가 모델이 쓸 형식을 먼저 결정합니다. 한 가지 수식이나 기록에 대한 질문은 입력을 연산에 묶은 짧은 형식으로 시도합니다. 사용자가 버튼 동작이나 조건부 상태 변화를 요청하면 바로 전체 프로그램을 생성합니다. 모델 호출을 추가하지 않으며, 편집과 전체 생성 강제 요청은 항상 전체 형식으로 처리합니다. 인식 중 미리 읽은 문장과 확정 문장의 선택이 달라지면 이전 문맥을 재사용하지 않습니다.

이 기능은 기본적으로 꺼져 있습니다. 선택기가 요청의 의도를 잘못 읽을 수 있습니다. 짧은 명세가 문법을 통과해도 계산이 틀릴 수 있어, 변수를 바꿔 결과를 확인하세요. [실험 방법과 한계](../research/purpose/IMPLICIT.md)를 함께 공개합니다.

### 필요한 답의 종류로 문법 좁히기

`export GENLET_OUTLINE=focused`는 요청별 선택 기능에 [문법 선택기](../focus.js)를 추가합니다. 예를 들어 “수조마다 마지막으로 점검한 날짜가 언제였지?”라면 날짜를 비교하는 형식으로 한 줄 생성을 제한합니다. 항목 이름과 날짜 열, 그룹을 나눌지와 어느 날짜를 찾을지는 모델이 결정합니다. 계산, 날짜, 미완료 목록, 그룹 비교라는 단서가 약하면 한 줄 문법 전체를 열어 둡니다.

모델은 네 가지 제한 문법에서 모두 답을 거절하거나 전체 형식을 요청할 수 있습니다. 질문을 잘못 분류하면 필요한 식을 쓸 수 없게 됩니다. 이 옵션은 기본으로 꺼져 있고 로컬 모델과 문법 검사가 필요합니다. [두 방식의 비교 방법](../research/purpose/FOCUS.md)을 참고하세요.

[84쌍의 측정 결과](../research/purpose/FOCUS-RESULTS.md)에서 0.8B 모델은 추가 목표 8개 중 2초 안에 동작한 앱이 2개에서 4개로 늘었습니다. 4B 모델은 5개에서 6개로 늘었고 모두 2초가 넘었습니다. 2B 모델은 두 방식 모두 8개 전부 실패했습니다. 기존 요청 20개에서는 모델마다 두 건에만 제한 문법이 적용됐습니다. 개발 중 본 요청이라 처음 듣는 요구에서 같은 성능을 기대하기 어렵습니다.

### 첫 후보 문법 검사

CPU에서 문법을 제한하고 `llama-cpp-python==0.3.38`을 쓰는 경우, 시작 전에 `export GENLET_GREEDY_CHECK=1`을 추가할 수 있습니다. 기본값은 꺼짐입니다. GPU 레이어나 `GENLET_GUIDED=0`과 함께 켤 수 없습니다. 이 실험은 고정된 버전의 내부 샘플러 인터페이스에 의존합니다.

매 토큰에서 반복 페널티를 먼저 적용하고 점수가 가장 높은 후보의 문법을 확인합니다. 허용되는 후보라면 다른 토큰의 문법 검사를 건너뜁니다. 허용되지 않으면 전체 후보에 원래의 문법 제약을 적용합니다. 선택된 토큰 한 개만 생성 기록과 문법 상태에 반영합니다. 브라우저와 서버의 프로그램 검증은 그대로 실행합니다.

선택 시간이 줄어도 모델의 다음 토큰 계산이 오래 걸릴 수 있습니다. [순서를 바꾼 실험과 원본](../research/goals/README.md#checking-the-greedy-winner-first)을 참고하세요. 모델이 만든 계산식과 필드 이름은 직접 확인하세요.

### 공통 지시문 저장

기본값은 프로세스 메모리 안에서만 지시문을 재사용합니다. POSIX의 CPU Qwen3 환경에서는 아래처럼 **신뢰하는 전용 폴더**를 지정할 수 있습니다. 선택 기능입니다.

```sh
export GENLET_PREFIX_CACHE="$HOME/.cache/genlet/prefix-v1"
mkdir -p -m 700 "$GENLET_PREFIX_CACHE"
npm start
```

최초 실행에서 GGUF 내용을 해시하고 고정된 지시문의 KV 상태만 저장합니다. 요청, 녹음, 사용자 토큰, 출력은 쓰지 않습니다. 재실행 시 파일 식별자·크기·수정 시각과 상태 변경 시각이 모두 일치하면 이전 모델 해시를 재사용합니다. 토큰, 문맥 크기, 스레드 수, 엔진 버전 등에 따라 저장 항목이 달라집니다. 같은 CPU 환경과 신뢰하는 불변 모델 파일에서만 재사용하세요. 빌드나 하드웨어를 바꾸면 새 디렉터리를 사용하세요. 체크섬은 우발적 손상을 감지하며 외부 파일의 신뢰성을 보증하지 않습니다. 캐시를 공유하거나 내려받지 마세요. GPU 모드와 함께 사용할 수 없습니다.


### 음성 입력을 먼저 계산하기

GGUF 서버에 연결한 뒤 **음성 앞부분 미리 보내기**를 직접 선택하면, 연속된 두 인식 문장에서 네 단어 이상 같은 부분을 한 번 먼저 보냅니다. 12~256자에 해당하고 이미 로컬에서 처리 가능한 문장이 아니어야 합니다. 워커는 최대 80토큰을 미리 계산합니다. 취소하거나 브라우저가 결국 직접 처리한 요청이라도 앞부분은 전송됐을 수 있습니다.

모델은 최종 요청이 올 때 출력을 시작합니다. 20초 이내 다음 요청에서 이미 보낸 토큰이 그대로 일치해야 재사용합니다. 입력이 정정됐거나 현재 앱을 수정하는 요청이면 원래 공통 지시문으로 돌아갑니다. 시간이 충분하지 않으면 오히려 느릴 수 있습니다. 외부 API용으로 이 기능을 켤 수 없습니다.

### 인식 확정 전 생성

기기 AI를 켜거나 같은 기기에서 실행하는 GGUF 서버의 `http://127.0.0.1` 또는 `http://localhost` 화면에서 실험할 수 있습니다. **인식 확정 전 생성**은 기본적으로 꺼져 있습니다. 선택하면 한 번의 발화에서 끝맺음이 있는 10~256자 인식문 하나를 최대 한 번 전송해 앱 생성을 시작합니다. 같은 문장이 380ms 동안 유지되고 브라우저가 해결하지 못할 때 시도합니다. 녹음을 취소해도 그 전에 문장이 전달됐을 수 있습니다. CPU와 전력을 추가로 사용합니다.

음성을 확정할 때까지 응답을 화면에 표시하지 않습니다. 앞뒤 공백과 유니코드 조합을 정리한 뒤 텍스트 전체가 맞아야 합니다. 띄어쓰기, 숫자, 낱말 또는 문장 부호가 달라지면 요청을 취소하고 최종 입력을 새로 처리합니다. 현재 앱 수정과 여러 문장 듣기, 추가 질문 응답에는 적용하지 않습니다. 화면의 입력값은 전송하지 않습니다. 서버의 추측 요청보다 새로 확정된 요청이 우선합니다.

[이전 음성 기록 재생](../research/purpose/AHEAD.md)에서 재사용 조건을 만족한 요청은 없었습니다. 이 기능으로 말이 끝나기 전에 모델이 동작을 완성한다고 보장할 수는 없습니다. 기기와 인식기의 영향을 보려는 실험입니다.

### 같은 서버에서 음성 인식도 사용하기

선택 사항입니다. 음성을 개인 서버로 보내려면 [음성 모델 준비](../examples/voice/README.md)를 먼저 마치세요. 위 모델과 함께 쓰려면 같은 Python 환경을 사용합니다. `GENLET_MODEL_PATH` 없이 음성만 연결해도 됩니다.

실험에 쓴 한국어 설정입니다. [음성 모델 다운로드](../examples/voice/README.md#한국어-저지연-실험)를 먼저 진행하세요.

```sh
python -m pip install -r examples/voice/requirements-zipformer.txt
export GENLET_PYTHON="$(command -v python)"
export GENLET_ZIPFORMER_PATH="$(cd ../models/zip-stream && pwd)"
export GENLET_REVIEW_PATH="$(cd ../models/zip-batch && pwd)"
export GENLET_EARLY=1
# 한국어 비교 질문에서 끝소리 미리 읽기를 실험할 때만 추가
python -m pip install -r examples/voice/requirements-tail.txt
export GENLET_TAIL_PREVIEW=1
# 두 한국어 인식기가 내놓은 문장의 자연스러움을 비교할 때만 추가
python -m pip install -r examples/voice/requirements-korean.txt
export GENLET_KOREAN_WORDS=1
export GENLET_LANGUAGE=ko
# 마지막 음성 재검사에서는 아래 두 줄도 사용했습니다.
python -m pip install -r examples/voice/requirements-refine.txt
export GENLET_REFINE_PATH=/absolute/path/faster-whisper-small
npm start
```

**서버 한국어 · 음성 전송**을 직접 선택한 뒤에 마이크를 누르세요. 브라우저 기본 음성은 브라우저의 서비스로 전송될 수 있습니다. 두 번째 인식기의 임시 후보는 미리보기에만 사용합니다. `GENLET_REVIEW_PATH`는 문장 단위 검토를 켭니다. 앞부분 재인식은 두 인식기가 모두 있을 때만 켤 수 있습니다.

`GENLET_TAIL_PREVIEW=1`은 [지정한 한국어 Zipformer](../examples/voice/README.md#한국어-끝소리-미리-읽기)의 마지막 음절을 임시로 확인합니다. 표의 항목이 정해지면 발화가 끝나기 전에도 순위를 제안할 수 있습니다. 별도 CPU와 메모리가 필요하며 기본값은 꺼짐입니다.

`GENLET_RECORD_PREVIEW=1`은 한국어 Zipformer 두 모델과 끝소리 미리 읽기 의존성을 사용합니다. 앞부분과 끝소리 인식, 짧은 쉼에서의 재인식, 집계 어휘 가중치를 함께 켭니다. [기록장 미리보기](../examples/voice/README.md#기록장-미리보기)에서 두 가지 실행 방법과 초안 보존 범위를 확인하세요. 기본값은 꺼짐입니다.

`GENLET_KOREAN_WORDS=1`은 두 Zipformer 인식 문장을 서버에 설치한 Kiwi로 비교합니다. [측정값 이름 검토](../examples/voice/README.md#한국어-비교-질문의-문장-검토)는 사용자가 편집한 미리보기에는 적용하지 않습니다. 음성 인식과 별도로 문장을 외부에 전송하지 않습니다. 기본값은 꺼짐입니다.

아래는 별도 환경에서 실행하는 Vosk와 Whisper 설정입니다. 앞에서 설정한 한국어 전용 변수를 해제하세요.

```sh
unset GENLET_ZIPFORMER_PATH GENLET_REVIEW_PATH GENLET_EARLY
unset GENLET_TAIL_PREVIEW GENLET_KOREAN_WORDS GENLET_RECORD_PREVIEW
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
2. [모델 지시문](../program-model.js)은 하나의 [Daero 프로그램](program.md)을 요구합니다. 입력칸이나 완성된 동작이 먼저 오면 전체를 기다리지 않고 보여 줍니다.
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
node --test tests/model.test.js tests/program.test.js tests/server.test.js tests/local-model.test.js tests/equation-model.test.js
python3 examples/model/test_prefix.py
npm run report:goals
npm run report:program -- --detail
```

API 통신 테스트는 모의 스트림을 사용합니다. 별도 연구 기록은 실제 공개 모델을 이 환경의 CPU에서 실행한 결과입니다. 외부 유료 모델의 속도나 정확도를 측정한 결과는 없습니다.
