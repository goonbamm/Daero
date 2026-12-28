# 문장에서 바로 쓰는 계산기

[데모 ZIP](../../demo/Daero-math.zip?raw=true) · [평가 계획](PLAN.md) · [학습 코드](train.js) · [독립 채점기](check.js) · [Daero](../../README.ko.md)

1. ZIP을 풀어 `Daero-math.html`을 연다. 입력한 내용과 모델이 만든 계산기는 브라우저 안에만 남는다.
2. **음성 예시 재생**을 누른다. “모임에서 사과 24개를 6명이 똑같이 나누면 한 명이 몇 개씩 먹을 수 있을까요?”라는 음성과 실제 받아쓰기 기록이 차례로 나온다. 모델이 24와 6을 찾으면 입력란과 결과가 생긴다. 마지막 문장이 오기 전에 24를 36으로 바꿔도 한 사람 몫은 6으로 유지된다.
3. 직접 쓴 질문도 바로 계산한다. 1부터 99,999까지의 정수를 숫자로 2~6개 쓰고, 숫자 안의 쉼표는 뺀다. 같은 크기의 수량도 위치가 다르면 따로 편집할 수 있다.
4. 잘못 해석했으면 **다른 식 보기**에서 제안된 식들을 확인한다. 셋 다 틀릴 수 있다. **코드 보기 → 계산기 HTML 저장**은 선택한 프로그램과 처음 숫자를 별도 파일에 넣는다. 질문 전문이나 나중에 바꾼 값, 음성, 학습 모델은 저장 파일에 들어가지 않는다.

## 기본 앱에서 쓰려면

[기본 앱](../../demo/Daero.zip?raw=true)을 풀어 실행하고 “컵 8개씩 여섯 상자 중 5개가 깨졌다면 몇 개?”라고 입력한다. 처음 제안한 식은 `(A × B) − C`다. 상자 수 B를 6에서 7로 바꾸면 결과가 43에서 51이 된다. 식을 바꿔도 입력한 값은 유지된다. 다음 질문을 새로 시작하면 그 문장에 나온 수를 사용한다. 같은 발화에서 인식이 달라지면 일치하는 필드의 편집값을 유지한다. 새로운 계산 질문을 취소하면 이전 요청의 기록으로 돌아간다.

수량 외에 타이머나 사용자가 등록한 레시피가 있으면 기본 해석기를 먼저 적용한다. 개수를 세거나 순위를 매기는 도구와 수량 질문이 충돌하면 수를 구하는 표현과 단위를 비교한다. 묶음의 수를 구할 때 ‘전체를 담는 데 필요한 수’는 올림, ‘완전히 채울 수 있는 수’는 버림으로 계산하는 별도 규칙도 있다. 공식 문장 평가의 학습 모델만으로 얻은 기능과 구분한다. 코드에서는 [선택 모듈](../../docs/sdk.md#optional-korean-word-problems)을 불러 쓴다.

**통합 후 재시험**에서 이미 공개한 254문항이 모두 기본 앱에서 열렸다. [실행기 검사](routing.js)에서 기존 199건의 성공과 55건의 실패가 유지됐다. [Chromium](../../tests/quantity-browser.js)에서도 같은 탭에 차례대로 입력해 첫 식이 맞았던 앱에서 입력 540개를 추가로 바꿔 확인했다. 앞선 다섯 연구 폴더의 서로 다른 요청 617개를 글로 다시 넣었을 때, 기본 해석기와 확장 해석기의 응답은 미지원 62개를 포함해 모두 같았다. 이 결과로 과거 요청의 정답 여부를 판단하지 않았다.

```sh
npm run build
node research/math/routing.js --check
node tests/quantity-browser.js
```

## 외부 평가 결과

[결과 뷰어 ZIP](../../demo/Daero-math-results.zip?raw=true)을 풀고 HTML을 연다. 문장 속 숫자를 바꾸면 정답, 검색 결과, 모델의 첫 식이 함께 다시 계산된다. **학습에 없던 식 구조**를 고르면 처음 본 연산 조합 15문항만 볼 수 있다. **글만 성공**에서 발화 종료 기준 슬라이더를 움직이면 말하는 중에 어느 수가 인식됐는지 확인할 수 있다. 이 뷰어에는 음성 파일 대신 인식 시점과 화면 기록이 들어 있다.

[외부 평가](RESULTS.md)에서 한국어 DMath 2,079문항 중 산술 조건과 중복 검사를 통과한 254문항을 비교했습니다. 입력값을 바꿔도 맞는 첫 식은 유사 문항 검색이 **104개**, 수량 관계 모델이 **199개**였습니다. 학습에 없던 식 구조는 **5/15**였습니다. 합성 음성 40건 중 말끝까지 **14건**, 250ms 안에 **16건**, 2초 안에 **17건**을 쓸 수 있었습니다. 이 40건을 글로 입력하면 36건이 맞았습니다. 음성에서 마지막 화면의 수량이 모두 맞은 경우는 22건이었습니다.

숫자를 입력 순서의 변수로 치환하고 식을 전개해서 비교했습니다. 학습에서 보지 못한 15문항에는 서로 다른 구조가 13개 있었습니다. 이 중 4개 구조에서 한 번 이상 성공했습니다. 연산 단어가 없는 문항만 따로 보면 110개 중 80개가 맞았습니다. 이 분류로 계산기 밖의 일상적 요청을 얼마나 풀 수 있는지는 알 수 없습니다.

준비된 Node.js에서 실행기를 만들기까지는 중앙값 **0.68ms**, 95백분위 **3.16ms**였습니다. 별도로 측정한 Chromium에서 입력을 받고 두 번의 화면 갱신 콜백까지는 중앙값 **24.5ms**, 95백분위 **28.8ms**였습니다. 브라우저에서도 199개가 통과했고 이때 실제 입력을 1,478회 바꿨습니다. 두 측정 모두 음성 인식 시간은 포함하지 않습니다.

저장소 루트에서 `npm run report:math`를 실행하면 저장한 답변과 화면, 음성 기록을 다시 채점합니다. 공식 학습·시험 파일이 있으면 `npm run report:math -- --data="$DATA"`로 대상 선정과 비교 방식까지 검증할 수 있습니다.

## 무엇을 배웠나

[한국어 DMath](https://github.com/JiwooKimAR/dmath/tree/149a7403619ac1bd6ed10f50694ad82699d5cc03)의 학습 자료 7,943문항에서 정수 두 개 이상을 각각 한 번씩 사용하는 사칙연산 1,025문항을 추렸다. 여기서 얻은 수량 3,219쌍에 정답 식을 이용해 연산 관계를 표시했다. 두 수가 처음 만나는 곳이 덧셈, 뺄셈, 곱셈, 나눗셈 중 무엇이고 어느 쪽이 먼저인지가 목표다. 이 방법은 [Roy와 Roth의 식 트리 연구](https://aclanthology.org/D15-1202/)를 참고했다.

학습한 가중치 58,392바이트와 문장 속 글자 조합, 조사, 동사, 단위, 수의 상대적 위치를 사용한다. [탐색기](search.js)는 주어진 수들을 부분집합으로 나누며 같은 관계를 중복해서 세지 않는다. 가능한 해석을 단계마다 최대 8개씩 남긴다. 학습 자료 특성을 따라 양의 정수 답을 조금 더 선호한다. 한 번 식을 고르면 값을 바꿔도 식은 고정된다.

예를 들어 컵 8개씩 6상자 중 5개가 깨졌다면, 첫 후보는 `(8 × 6) − 5`다. Daero 컴파일러가 각 수량에 대응하는 입력란, 재계산, 0으로 나누는 경우의 처리까지 만든다. 생성한 프로그램은 [제한된 실행기](../../docs/program.md)에서 동작한다. 원문을 코드로 실행하지 않는다.

## 어디까지 믿을 수 있나

개발 중 학습 자료 안에서만 800문항으로 학습하고 나머지 225문항으로 여러 설정을 비교했다. 이때 최종 설정은 225개 모두 실행됐지만, 첫 식이 맞고 값을 바꿔도 동작한 앱은 **168개**였다. 세 후보 중 정답과 같은 연산 관계가 있던 경우는 **199개**였다. 이 수치는 설정을 직접 조정하며 본 문항에 해당한다. 데모는 그 뒤 1,025문항 전체로 다시 학습했다.

- 질문이 어떤 계산을 뜻하는지 잘못 읽을 수 있다. 1,200원짜리 공책 4권을 사고 10,000원을 냈을 때 첫 후보는 9,700원이었다. 1,200을 4로 나눴기 때문이다. 두 번째 식이 곱셈을 써서 5,200원이 됐다.
- “여섯 상자”가 “여상자”로 들리면 수량 하나가 사라진다. 위의 컵 예시에서도 타이핑하면 43개, 실제 합성 음성 개발 실험에서는 40개가 나왔다. 중요한 계산은 숫자와 식을 모두 확인한다.
- 문장에 없는 상수, 같은 수의 반복 사용, 필요 없는 수의 제거, 단위 변환이나 시간 계산 전반을 해결하지 않는다. 일상 목적의 다른 종류 앱은 [기본 데모](../../demo/Daero.zip?raw=true)에서 시험할 수 있다.
- ‘식 생성’은 현재 브라우저에서 문장을 받아 후보와 실행기를 준비하는 데 쓴 시간이다. 음성 인식과 화면 표시는 포함하지 않는다.

## 직접 말하기

**말하기**는 설치된 기기 내 한국어 인식기를 지원하는 브라우저에서만 사용한다. 외부 음성 서비스로 자동 전환하지 않는다. 지원하지 않는 환경에서는 운영체제의 받아쓰기를 사용하거나 로컬 인식기를 실행한다. ‘음성 예시 재생’은 마이크를 쓰지 않는다.

저장소 루트에서 `npm ci` 후 `npm run math`로 HTML을 만든다. 로컬 마이크를 쓰려면 [한국어 음성 모델 설치 방법](../../examples/voice/README.md)에 따라 `zip-stream`, `zip-batch`를 모델 디렉터리에 준비한다. [목적 평가 환경](../purpose/README.md)과 같은 CPU 인식기다.

```sh
npm run math
PYTHON=python3 node research/math/serve.js "$MODELS"
```

출력된 `http://127.0.0.1` 주소를 같은 컴퓨터에서 연다. 서버는 로컬 연결만 받는다. 음성을 택하면 기기의 마이크 신호를 이 프로세스가 인식한다. 계산기 생성은 브라우저가 맡는다. 종료는 Ctrl+C다.

## 한국어 숫자 인식 실험

[처음 합성한 40건](EAR-RESULTS.md)에서는 250ms 안에 동작하는 앱이 **16개에서 31개**, 2초 안에는 **20개에서 33개**로 늘었다. 수량 37건이 맞았지만 그중 4건은 식을 잘못 골랐다. 글로는 35건이 맞았다. 미리 본 녹음 40개는 별도로 재시험했다. [뷰어](../../demo/Daero-math-results.zip?raw=true)에서 **음성 비교 → 새로 성공**을 선택하고 같은 순간의 두 화면을 살펴볼 수 있다. `npm run report:ear`로 총 160회 녹음 재생 기록을 다시 채점한다.

일반 받아쓰기와 계산에 쓰는 단서를 분리했다. 위의 두 Zipformer 모델을 둔 뒤 다음 명령으로 **숫자 인식 실험**을 켠다. 인식된 단서에서 `…`는 빠진 말이다. **일반 받아쓰기 보기**로 인식 원문을 확인하고 **이 문장으로 계산**을 선택할 수 있다. 기본 실행에는 이 실험이 꺼져 있다. [실험 설계와 재현](EAR-PLAN.md)

```sh
python3 -m pip install -r research/math/requirements-ear.txt
npm run math
PYTHON=python3 node research/math/serve.js "$MODELS" --numbers
```

별도 253,180바이트 파일에는 숫자와 단서의 구별을 학습한 층만 들어 있다. 음성을 처리하려면 두 Zipformer 모델이 모두 필요하다. 개발용 합성 음성 225개에서 첫 계산기 성공은 93개에서 137개로 늘었다. 48개가 새로 맞고 4개가 틀렸다. 전체 녹음으로 확인한 개발 수치다.

## Reproduce the learner

The [protocol](PLAN.md) specifies the official split, exact filter, deduplication, primary metric and provenance. From the repository root, run `node --test tests/math.test.js` for expression, compiler, input and grading checks. Run `npm run math` followed by `node tests/math-browser.js` to test the artifact in Playwright Chromium. Set `CHROMIUM_PATH` for a system Chromium. The demo and tests do not need the training dataset or a speech model. Training from a pinned local copy uses only Node.js.

The 58 KB figure is the weight file. The HTML also carries the runtime, UI, licenses and a short audio example. [sample.mp3](sample.mp3) is synthetic speech from [Supertonic 2](https://huggingface.co/Supertone/supertonic-2/tree/75e6727618a02f323c720cba9478152d4bc16ca4) with voice M1, seed 27102, six steps and speed 1.05. [sample.json](sample.json) contains the recognizer's timed text for the corresponding 16 kHz waveform. The replay computes the program locally. Its recorded timing is a demonstration. The live benchmark uses new microphone streams and fresh recognition. DMath is distributed under [its MIT license](DMATH-LICENSE).
