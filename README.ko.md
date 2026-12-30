# Daero

**말하거나 입력한 목표를 브라우저에서 바로 쓸 수 있는 작은 앱으로 만듭니다.** 숫자를 바꾸거나 기록을 추가하면 같은 화면에서 결과가 다시 계산됩니다.

[**데모 열기 ↗**](https://goonbamm.github.io/Daero/) · [생성 과정 보기](https://goonbamm.github.io/Daero/#process) · [음성 예시](https://goonbamm.github.io/Daero/#listen) · [오프라인 ZIP](demo/Daero.zip?raw=true) · [SDK](docs/sdk.md) · [English](README.md)

[문장에서 앱까지](#한-문장이-앱이-되는-과정) · [최신 실험](#같은-입력-다른-계산) · [음성 인식](#음성을-어떻게-인식하나요) · [오픈소스 비교 48문항](#다른-오픈소스와의-비교)

[![Daero에서 90일 안에 자전거 살 돈 45만 원을 모으겠다고 입력한 뒤 9만 원을 저축한 화면. 남은 금액은 36만 원이고 달성률은 20%입니다.](docs/media/daero.png)](https://goonbamm.github.io/Daero/)

## 첫 앱 써 보기

[데모](https://goonbamm.github.io/Daero/)를 열면 “**90일 안에 자전거 살 돈 45만 원을 모으고 싶어**”라는 요청으로 만든 저축 앱이 나옵니다. Daero가 목표액과 기간을 읽고, 매일 얼마씩 모아야 하는지 계산합니다.

1. **금액**을 `90000`으로 바꾸고 **저축**을 누르세요. 달성률이 20%가 되고, 하루 필요량은 5,000원에서 **4,000원**으로 줄어듭니다.
2. **생성 과정**에서 입력 항목과 계산식을 확인한 뒤 **실행 화면**으로 돌아오세요. 저축 기록이 그대로 남아 있습니다.
3. **명세 → HTML 저장**으로 앱을 가져가세요. 저장한 파일에는 실행 코드와 초기값이 들어갑니다. 직접 입력한 기록은 현재 탭에만 남으며 새로고침하면 사라집니다.

이름은 ‘말하는 대로’에서 따왔습니다. 한국어와 일부 영어 요청을 지원합니다. 글로 입력할 때는 계정이나 API 키가 필요 없습니다. [오프라인 버전](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/demo/README.md)에서도 같은 설계기를 씁니다.

## 한 문장이 앱이 되는 과정

[유리 공예 예시의 생성 과정](https://goonbamm.github.io/Daero/#process)을 열어 보세요. “**재질이 유리인 컵만 제작자별로 두께 평균이랑 무게 최댓값을 보고 싶어**”라는 문장이 어떻게 동작으로 바뀌는지 보여 줍니다.

| 문장에서 읽은 단서 | 앱에서 하는 일 |
| --- | --- |
| 재질이 유리인 컵만 | 각 컵의 재질을 기록합니다. 집계할 때는 ‘유리’인 기록만 고릅니다. |
| 제작자별로 | 같은 제작자가 만든 컵을 한 그룹으로 묶습니다. |
| 두께 평균이랑 무게 최댓값 | 두께와 무게를 숫자로 입력받습니다. 그룹마다 두께 평균과 무게 최댓값을 표에 표시합니다. |

```mermaid
flowchart LR
  A["요청 문장"] -->|항목과 연산 추론| B["한 줄 명세"]
  B -->|컴파일| C["실행 프로그램"]
  C -->|결과 표시| D["입력란과 표"]
  D -->|기록 추가 · 조건 변경| C
```

<details>
<summary>중간 문장, 실제 생성 코드와 입력 예시 보기</summary>

### 말이 끝나기 전에 준비하는 일

[세션](public/session.js)은 문장이 바뀔 때마다 지금까지의 전체 문장을 받습니다. 음성 인식기가 앞부분을 정정할 수 있어서입니다. [설계기](public/intent-planner.js)는 브라우저 안의 작은 학습 모델과 규칙으로 항목 이름과 역할, 필요한 연산을 찾습니다. 해석할 수 있는 중간 문장이 들어오면 화면을 먼저 보여 주고, 마지막 문장으로 설계를 확정합니다.

**“두께 평균”까지 입력한 시점**에 만든 [한 줄 명세](docs/outline.md)는 다음과 같습니다. `#`이 붙은 항목은 숫자입니다.

```text
제작자 두께# 재질 | by 제작자 | mean 두께 | where 재질 = 일치_재질 유리
```

**“이랑 무게 최댓값을 보고 싶어”까지 입력**하면 숫자 입력란 `무게#`와 연산 `max 무게`가 추가됩니다.

```text
제작자 두께# 무게# 재질 | by 제작자 | mean 두께 | max 무게 | where 재질 = 일치_재질 유리
```

### 입력값이 바뀌면 계산하는 일

[컴파일러](public/outline.js)는 명세를 읽고 입력값 검사, 기록 추가, 필터링, 그룹별 계산을 수행하는 [프로그램](docs/program.md)을 만듭니다. [실행기](public/program.js)는 허용된 명령만 처리하고 [화면 렌더러](public/program-view.js)는 그 결과에 맞춰 입력란, 버튼, 표를 배치합니다. **생성 과정 → 동작과 계산 → 실행 코드 보기**에서 실제 코드를 읽을 수 있습니다.

[실행 화면](https://goonbamm.github.io/Daero/#glass)에 아래 세 건을 **추가**해 보세요.

| 제작자 | 두께 | 무게 | 재질 |
| --- | ---: | ---: | --- |
| 하린 | 3 | 240 | 유리 |
| 도윤 | 6 | 280 | 도자기 |
| 하린 | 2 | 215 | 유리 |

처음에는 하린의 평균 두께 **2.5**, 최대 무게 **240**이 보입니다. **일치 재질**을 ‘도자기’로 바꾸면 도윤의 **6**, **280**이 보입니다. 같은 프로그램이 기존 기록을 다시 계산하므로 문장을 다시 해석하거나 모델 응답을 기다릴 필요가 없습니다.

</details>

## 같은 입력, 다른 계산

택시비를 **한 번 탈 때마다** 만 원까지 돌려줄 때와 **한 사람당** 만 원까지 돌려줄 때, 입력란은 같아도 계산 순서가 달라집니다. 아래 두 금액은 기준 앱의 정답입니다. 기존 관계 설계기는 두 요청 모두 놓쳤습니다.

[![건별 한도라면 14,000원, 인당 한도라면 10,000원입니다. 기존 관계 설계기는 두 요청 모두 실패했습니다.](docs/media/intent-ko.svg)](docs/media/intent-ko.svg)

**왜 후보를 더 잘 고르는 것만으로는 부족할까요?** 한국어 개발 요청 64건 중 33건에서는 후보가 없었고, 19건은 필수 입력이 맞지 않았습니다. 5건은 계산 등이 틀렸습니다. 최대 네 후보를 전부 검사해도 첫 선택과 똑같이 **7건**만 통과했습니다. 다음 과제는 요청에서 입력과 계산 순서를 직접 구성하는 것입니다.

| 기존 설계 경로 | 원문 64건 | 합성 발화 128건 | 수동 종료 후 코드 준비 p95 |
| --- | ---: | ---: | ---: |
| 공개판 설계기 | 4 | 4 | 94.6ms |
| 기존 경로도 쓰는 통합 연구판 | 9 | 8 | 94.3ms |
| Zipformer 음향 특징으로 직접 예측 | 해당 없음 | 0 | 71.3ms |

32개 상황에서 두 목표씩 만들고 각각 두 음색으로 합성했습니다. 표의 건수는 입력과 조작을 바꿔도 기대한 결과가 나온 경우입니다. 음성 실험에서는 동일한 로컬 인식기를 사용했습니다. 시간은 예열된 CPU에서 패킷별 처리 시간과 대기를 합산했고, 오답과 제안이 없는 경우도 포함합니다.

**말끝부터 화면까지는 얼마나 걸릴까요?** 자동 종료는 128개 중 13개를 끝까지 받지 못했습니다. 나머지 115개에서 연구판의 음성 파일 끝부터 화면 갱신 기회까지는 p95 **1.75초**로 추정했습니다. 이 값에는 무음 대기가 들어갑니다. 실제 휴대폰에서의 지연은 아직 측정하지 않았습니다.

**데이터 제작 현황** · AI가 작성한 첫 요청 1,024건 중 계산 중복이나 해석 이견이 있는 상황을 제외해 640건을 남겼습니다. 학습·개발용 기준 앱 320개의 실행 결과를 독립 계산과 20,486개 시점에서 대조했습니다. 위 점수는 기존 모델의 개발 진단입니다. 사람 검수와 새 모델 학습은 남아 있습니다.

[실험 기준 코드](https://github.com/goonbamm/Daero/tree/929a3619be30b7f57f6331cbde125787cfa09033) · [관계 설계기](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/research/relations/README.md) · [음성 경로](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/research/acoustic/incremental/scope/README.md)

## 음성을 어떻게 인식하나요?

**공개 데모의 앱 설계기는 인식된 문장을 읽습니다.** 음성 파형을 처리하는 일은 음성 인식기가 맡습니다. [마이크 처리 코드](public/app.js)는 브라우저의 Web Speech API에서 중간 인식문과 최종 인식문을 받습니다. 브라우저가 앞 단어를 정정할 수 있어, [세션](public/session.js)에 매번 최신 문장 전체를 전달합니다. 키보드로 입력하면 음성 인식을 건너뜁니다.

[![브라우저 또는 선택한 음성 인식기가 마이크 소리를 글로 바꿉니다. 공개판과 연구판은 각각 텍스트를 해석해 팀별 점수를 합산하는 앱을 만듭니다.](docs/media/daero-voice-ko.svg)](docs/media/daero-voice-ko.svg)

- **기본 마이크**는 브라우저의 `SpeechRecognition` 또는 `webkitSpeechRecognition`을 씁니다. 브라우저가 음성 인식 엔진을 선택하며 외부 서비스에 소리를 보낼 수 있습니다. Daero에는 이 엔진의 내부 인코더나 가중치가 제공되지 않습니다. [개인정보와 보안](SECURITY.md)
- **[선택형 로컬 서버](examples/voice/README.md#한국어-설정)**는 16kHz 모노 음성(PCM)을 80ms씩 받아 Vosk 또는 [Zipformer](examples/voice/zipformer.py)로 인식합니다. Zipformer의 음성 인코더가 소리를 처리하고, 결합기(joiner)가 그 결과와 디코더가 읽은 이전 토큰 정보를 합쳐 다음 토큰을 예측합니다. 이 인식기는 별도로 설치합니다.
- **[한국어 스트리밍 음성 실험](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/research/acoustic/incremental/scope/README.md)**은 로컬에서 마이크 소리를 80ms씩 받아 말하는 중에 입력란을 엽니다. 고정 Zipformer와 296,317개의 학습 계수를 사용합니다. [네 번째 CPU 시험](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/research/acoustic/incremental/scope/RESULTS.ko.md)에서 합성 음성으로 요청한 기록 앱 120건 중 95건이 실행 검사를 통과했고 89건은 말끝 전에 준비됐습니다. 미지원 요청 60건에 9번 잘못 답했고, [별도 자유 목표 36건](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/research/acoustic/incremental/scope/results/FREE.ko.md)은 하나도 해결하지 못했습니다. [내 목소리로 세 방법 비교하기](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/research/acoustic/selfcheck/README.md) · [여섯 경로 재생 파일](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/research/acoustic/incremental/scope/results/replay.html?raw=true) · [세 번째 시험](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/research/acoustic/incremental/agreement/README.md)

그림의 왼쪽과 오른쪽은 같은 요청을 두 버전으로 처리한 예입니다. **공개 데모**에서는 아래의 기본 설계기가 동작합니다. [연구판](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/research/relations/README.md)은 문자 조각을 32차원 벡터로 바꿔 규칙이 만든 후보의 순위를 매깁니다. 99,496개는 이 선택기의 계수 수입니다.

**내 목소리로 비교하려면** Node 22 이상과 [uv](https://docs.astral.sh/uv/getting-started/installation/)를 설치한 컴퓨터에서 아래 명령을 실행한 뒤, 같은 컴퓨터의 Chromium에서 `http://127.0.0.1:8787/check`를 여세요. [첫 실행](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/research/acoustic/selfcheck/README.md) 때 약 126.3MiB의 한국어 모델과 Python 패키지를 받습니다. 이 비교 화면은 음성을 로컬에서만 처리합니다.

```sh
git clone --branch research/scale --single-branch https://github.com/goonbamm/Daero.git Daero-lab
cd Daero-lab
uv run research/acoustic/try_voice.py --download
```

## 어떤 모델을 쓰나요?

기본 모드는 브라우저에서 과제별 예측 모델과 규칙을 조합합니다. **사전 학습한 기반 언어 모델은 없습니다.** 릿지 회귀와 평균 퍼셉트론으로 문장의 단서를 찾고, 수량 분류기와 합성곱 신경망으로 계산과 기록 요청을 해석합니다. 컴파일러가 해석 결과를 실행 코드로 바꿉니다.

| 측정 대상 | 크기 |
| --- | ---: |
| 모델 11개의 저장 계수 합계 | 320,701개 |
| 모델 데이터 파일 합계 | 1,201,977바이트 (약 1.15 MiB) |
| 코드·그림·예시 음성을 포함한 데모 HTML | 3,693,310바이트 (약 3.52 MiB) |

계수 수는 서로 다른 모델에서 저장한 가중치와 편향의 합입니다. 파일 용량은 압축 전 기준이며 음성 인식기와 선택형 생성 모델은 제외했습니다. [모델별 크기와 학습 방식](docs/models.md)을 확인하거나 저장소에서 `npm run size:models`로 재현하세요.

## 소스에서 실행하기

Node.js 22 이상에서 실행하세요. 데모 서버와 [위 예제](examples/trace.mjs)는 별도 의존성 설치 없이 동작합니다.

```sh
git clone https://github.com/goonbamm/Daero.git
cd Daero
node examples/trace.mjs
npm start
```

터미널에 중간 명세와 최종 명세, 두 계산 결과가 출력됩니다. [로컬 데모](http://127.0.0.1:3000)를 열어 직접 바꿔 보세요. [테스트와 기여 방법](CONTRIBUTING.md) · [GitHub Pages 배포](docs/pages.md) · [선택 사항인 추가 모델](docs/model.md)

## 내 페이지에 넣기

ES 모듈과 CSS를 불러올 수 있는 프로젝트에서 `npm install github:goonbamm/Daero`을 실행하고 `<div id="app"></div>`를 추가하세요. 아래 코드는 데모와 같은 설계기로 다음 질문을 처리합니다.

> 비 오는 날에 내가 평균 몇 걸음이나 걸었을까?

```js
import { mount } from 'realtime-genapp/browser'
import { createIntentPlanner } from 'realtime-genapp/intent'
import 'realtime-genapp/widgets.css'

const planner = createIntentPlanner()
const app = mount(document.querySelector('#app'), { ...planner, language: 'ko' })
const goal = '비 오는 날에 내가 평균 몇 걸음이나 걸었을까?'
app.session.begin().commit(goal)
```

비가 온 날 8,400걸음, 눈이 온 날 6,000걸음을 기록하면 평균은 **8,400**입니다. 검색 조건을 ‘눈’으로 바꾸면 **6,000**이 됩니다. 화면을 제거할 때는 `app.destroy()`를 호출하세요. 저장소 이름은 `Daero`입니다. npm 패키지 이름은 기존 프로젝트와의 [호환성](docs/daero.md#기존-프로젝트에서-쓰기)을 위해 `realtime-genapp`을 유지합니다.

## 어디까지 되나요?

Daero는 기록장, 계산기, 목표 추적기 같은 작은 앱을 연구하는 프로젝트입니다. 화면이 빨리 떠도 조건을 잘못 읽거나 필요한 연산을 놓칠 수 있습니다. 임의의 앱을 안정적으로 생성하거나 외부 서비스의 데이터를 가져오는 기능은 지원하지 않습니다.

<details>
<summary>이전 72문항 평가와 음성 40건 결과</summary>

[처음 보는 한국어 요청 72개로 진행한 실험](research/unseen/README.md#한국어)에서는 구현을 고정한 뒤 독립적인 AI 작성자가 문제를 만들었습니다. 베이스라인은 기존 Daero [99f8565](https://github.com/goonbamm/Daero/commit/99f8565d4b49d77ebe8c1006721240934711f269), 비교 대상은 [f094632](https://github.com/goonbamm/Daero/commit/f0946329c34a3cfcbd69a0fe72f2673994715f5e)입니다. 같은 요청에 대한 두 버전의 첫 시도 통과 수를 비교했습니다. 화면 시간은 오답을 포함해 글 입력부터 두 번째 화면 갱신까지 측정했습니다.

| 요청 종류 | 이전 버전 → 실험 버전 통과 | 화면 시간 중앙값 | 화면 시간 p95 |
| --- | ---: | ---: | ---: |
| 조건부 기록 | 0/40 → 11/40 | 29.4 → 29.6 ms | 55.4 → 65.8 ms |
| 그룹별 분석 | 0/20 → 1/20 | 28.4 → 28.8 ms | 43.7 → 49.5 ms |
| 자유 요청 | 0/12 → 0/12 | 측정 안 함 | 측정 안 함 |

[음성 실험](research/conversation/RESULTS.md#한국어)에서는 발화 종료 후 250 ms 안에 첫 동작까지 맞는지 따로 확인했습니다. 같은 Zipformer 음성 인식기로 합성 음성 40개를 처리했을 때 기본 정책은 2개, 짧은 쉼에서 초안을 만들고 인식 후보를 더 탐색하는 정책은 6개가 통과했습니다. [두 정책의 차이](research/conversation/PLAN.md)

</details>

### 다른 오픈소스와의 비교

한국어로 계산 앱을 요청했을 때 **30초 안에 값을 바꿔 올바른 결과를 볼 수 있는가**를 비교했습니다. 독립 출제한 48개 요청을 로컬 Qwen3-4B-Instruct-2507 Q4_K_M에 형식마다 한 번씩 제시했습니다. 두 입력과 한 결과를 지시하고 이름과 수식은 모델이 정했습니다. 준비된 CPU 두 스레드를 썼고 기본 브라우저 설계기는 껐습니다.

입력 순서와 이름, 초기값, 여러 차례의 수정과 결과 유지까지 통과해야 첫 조작 시간을 인정했습니다. 생성 시간은 오답도 포함합니다.

| 출력 형식 | 10초 내 | 30초 내 | 60초 내 | 최종 통과 | 생성 p50 | 생성 p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Daero program | 0/48 | 41/48 | 42/48 | 42/48 | 17.15초 | 22.82초 |
| OpenUI Lang | 0/48 | 40/48 | 40/48 | 40/48 | 19.76초 | 26.21초 |
| json-render | 0/48 | 0/48 | 26/48 | 26/48 | 43.52초 | 57.91초 |
| A2UI · Lit | 0/48 | 0/48 | 20/48 | 28/48 | 59.34초 | 83.24초 |
| Daero outline | 7/48 | 37/48 | 37/48 | 37/48 | 11.98초 | 16.28초 |

**비교용 검사기가 유효한 답 5개를 걸렀습니다.** [실행 전에 거절된 27건을 재검사](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/research/comparison/json-audit/README.md)하자 OpenUI 4개와 A2UI 1개가 원문 그대로 통과했습니다. 이때 최종 통과는 **OpenUI 44개, Daero program 42개, A2UI 29개, json-render 26개**입니다. 원래 조작 시각이 없어 OpenUI의 30초 통과는 40~44개로만 추정할 수 있습니다. 추가로 통과한 A2UI 답은 생성에만 70.53초가 걸렸습니다.

<details>
<summary>0~100초에 걸쳐 실제로 조작할 수 있었던 계산 앱 수 보기</summary>

![30초까지 Daero 41개와 OpenUI 40개가 통과했고 json-render와 A2UI는 30초 이후에 처음 통과했다.](docs/media/daero-first-edit-ko.svg)

</details>

이번 조건에서 **Daero program은 json-render와 A2UI Lit을 상대로 사전 기준을 충족**했습니다. OpenUI Lang과의 차이는 한 건으로 판단을 보류했습니다. outline은 보조 비교입니다. 결과는 이 계산 과제와 실행기 연결 방식에 한정됩니다.

**48개 중 33개**에서 Daero program의 첫 정답 조작까지 걸린 시간이 OpenUI의 생성 시간보다 짧았습니다. 반대 방향은 **7~9개**입니다. [이 사후 분석](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/research/comparison/latency/README.md)은 전체 답을 받은 뒤 그리는 방식에 한정됩니다. 명칭 기호를 허용하고 [계산식만 대조](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/research/comparison/equivalence/README.md)하면 두 형식 모두 **46/48**이 정답 식과 일치합니다.

Qwen 없이 공개 Flow와 한국어 표현을 보강한 Flow 228K를 직접 사용했을 때는 각각 **0/48**이 통과했습니다. 1초 안에 성공한 방식은 없었습니다.

[세 입력 계산기 24개](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/research/comparison/transfer/README.md)에서는 이름을 한 번만 쓰는 compact 형식이 program보다 생성 시간 중앙값을 22.06초에서 13.60초로 줄였습니다. 대신 최종 통과가 17개에서 12개로 줄어 기본 형식은 유지했습니다.

[전체 결과와 실패 사례](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/research/comparison/six/README.md) · [측정 방법](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/research/comparison/six/PROTOCOL.ko.md) · [원문과 재채점](https://github.com/goonbamm/Daero/tree/929a3619be30b7f57f6331cbde125787cfa09033/research/results/comparison/six) · [재현 명령](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/research/comparison/six/REPRODUCE.md)

`research/scale` 브랜치의 루트에서 `python3 research/verify_benchmarks.py --only comparison`을 실행하면 공개한 원문과 표, 오프라인 비교 도구의 데이터를 대조합니다. Python 3.12와 Node 24가 있으면 모델을 내려받을 필요가 없습니다.

<details>
<summary>이전 5문항 실험 보기</summary>

이전 표의 ‘전체 문법’은 Daero program, ‘한 줄 명세’는 Daero outline입니다.

로컬 **Qwen3-4B-Instruct-2507 (Q4_K_M)** 모델에 같은 한국어 계산 요청 5개를 주고 5가지 형식으로 생성한 결과 25개를 각 프로젝트의 실행 환경에서 조작했습니다. 이 실험에서는 브라우저 설계기를 껐습니다. 시간 열은 **모델이 출력을 생성하는 데 걸린 시간**입니다.

| 출력 형식 | 순서 고정 | 라벨 기준 | 초기값·단독 변경도 통과 | 첫 출력 중앙값 | 완료 중앙값 | 토큰 중앙값 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Daero 한 줄 명세 | 3/5 | 4/5 | 4/5 | 3.32초 | 16.97초 | 25 |
| Daero 전체 문법 | 4/5 | 5/5 | 5/5 | 3.65초 | 21.75초 | 41 |
| OpenUI Lang | 4/5 | 5/5 | 5/5 | 3.35초 | 23.41초 | 48 |
| json-render | 2/5 | 3/5 | 3/5 | 3.04초 | 60.40초 | 124 |
| A2UI · Lit | 3/5 | 4/5 | 4/5 | 4.21초 | 92.31초 | 166 |

입력 순서를 지켰는지, 순서가 달라도 이름대로 입력하면 맞는지, 초기값과 한 칸씩 바꾼 결과도 맞는지 따로 확인했습니다. 컴퓨터 한 대에서 실행한 소규모 비교입니다. [실험 설계와 원문](research/comparison/FIVE.md) · [화면 표시와 조작 시간](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/docs/comparison.md) · [전체 실험 안내](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/docs/research-guide.ko.md)

</details>

### 전용 모델 연구

**[관계 설계기 실험판](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/research/relations/README.md)**은 한국어 목적에서 최대 네 개의 설계를 만들고 99,496개 계수의 작은 모델로 고릅니다. [독립 작성한 자유 요청 32개](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/research/relations/field/RESULTS.ko.md)에서 2개가 맞았고 두 계산 모두 학습에 있었습니다. 23개에는 직접 만든 후보가 없었습니다. [문장별 비교](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/research/relations/field/TABLES.md)에서 오답과 보류도 확인할 수 있습니다. 아래 기록 앱 시험과는 요청 범위가 다릅니다.

**[기록 앱 데모](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/demo/Daero-records-lab.zip?raw=true)**를 풀고 HTML을 여세요. 처음 나오는 독서 기록에서 기준을 20분에서 25분으로 올리면 민서와 지호의 평균 시간이 달라집니다. 직접 한국어로 목적을 적고 앱을 HTML로 저장할 수 있습니다. **시험 결과 비교** 탭에서는 오답을 포함한 첫 실행 기록을 확인할 수 있습니다.

새로운 한국어 기록 요청 64개에서 [통계 표현의 위치를 학습한 모델](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/research/scale/local/README.md)은 **28개**, 공개 228K Flow Transformer는 **9개**를 통과했습니다. 두 모델이 예열된 상태에서 문장을 읽고 프로그램을 만들거나 거절하기까지 중앙값은 각각 **0.866ms와 2.995ms**입니다. 새 모델은 틀린 앱 18개를 만들고 지원하는 요청 18개를 거절했습니다. 외부 연동이 필요한 16개 중 4개에도 앱을 내놨습니다. 기록 전용 문법을 쓰는 연구용 모델입니다. [화면 조작 시간](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/research/scale/local/INTERACTION.md)은 동작을 확인한 예시 4개에서 따로 쟀습니다. 앞의 계산 앱 비교는 별도 과제와 모델을 사용합니다.

[학습 자료와 구조를 대조한 사후 분석](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/research/scale/novelty/README.md)에서 다섯 기준 모두 겹치지 않은 24문항은 공개 Flow가 4개, 새 모델이 11개를 맞혔습니다. 24문항에 들어 있는 구조는 6가지입니다. 새 모델이 맞힌 11개 중 10개는 ‘이상’ 조건과 최댓값을 함께 요청했습니다.

[80개 전체 판정](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/research/scale/local/TABLES.md) · [재현](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/research/scale/local/REPRODUCE.md) · [문장 분류](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/research/scale/factors/README.md) · [Flow 그래프 선택](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/research/scale/projection/README.md)

[별도 64문항에서 모델 크기를 비교](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/research/scale/width/README.md)했습니다. 같은 30만 행을 학습한 228K와 2M Transformer는 각각 5개와 11개를 맞혔습니다. 학습 방식이 다른 공개 Flow는 18개를 맞혔습니다.

[**Flow 실험** · 228,428개 파라미터, 블라인드 결과와 오프라인 데모](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/research/flow/README.md) · [Wiring](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/research/wiring/README.md) · [분해 모델](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/research/decomposition/README.md) · [이전 Transformer](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/research/transformer/README.md#한국어) · [GRU](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/research/tiny/README.md#한국어)

[30만 행 데이터와 CPU 실험](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/research/scale/README.md) · [Kaggle GPU 검증](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/research/scale/gpu/README.md) · [다른 환경에서 이어가기 · 데이터와 GPU 실험 계획](https://github.com/goonbamm/Daero/blob/929a3619be30b7f57f6331cbde125787cfa09033/research/flow/NEXT.ko.md)

## 기여하기

잘못 만든 앱을 발견하면 [이슈](https://github.com/goonbamm/Daero/issues)에 요청 문장, 누른 버튼, 기대한 결과와 실제 결과를 남겨 주세요. 개인정보는 지워 주세요. [기여 안내](CONTRIBUTING.md) · [MIT 라이선스](LICENSE)
