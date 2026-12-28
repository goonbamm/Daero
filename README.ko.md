# Daero

[English](README.md) · [데모 내려받기](https://github.com/goonbamm/realtime-genapp/raw/refs/heads/feat/daero-0.7/demo/Daero.zip) · [SDK](https://github.com/goonbamm/realtime-genapp/blob/feat/daero-0.7/docs/sdk.md) · [실험과 예제](https://github.com/goonbamm/realtime-genapp/blob/feat/daero-0.7/docs/research-guide.ko.md) · [MIT](LICENSE)

**한국어나 영어로 하고 싶은 일을 말하거나 쓰면 Daero가 브라우저에서 앱을 만듭니다.** 문장이 끝나기 전부터 입력란과 계산식, 버튼을 제안합니다. 이름은 ‘말하는 대로’에서 따왔습니다.

이 안내와 데모는 [v0.7 개발 브랜치](https://github.com/goonbamm/realtime-genapp/tree/feat/daero-0.7) 기준입니다. `main`의 실행 코드는 [v0.5.3](https://github.com/goonbamm/realtime-genapp/blob/f3a9efbe1938a1b4b21c2de23b6e03c40b22260a/README.ko.md)입니다.

[![Daero로 만든 여행비 정산 앱과 기록장](https://raw.githubusercontent.com/goonbamm/realtime-genapp/refs/heads/feat/daero-0.7/docs/media/daero-apps.png)](https://github.com/goonbamm/realtime-genapp/raw/refs/heads/feat/daero-0.7/demo/Daero.zip)

## 설치 없이 써 보기

[Daero.zip](https://github.com/goonbamm/realtime-genapp/raw/refs/heads/feat/daero-0.7/demo/Daero.zip)의 압축을 풀고 `Daero.html`을 여세요. 글로 입력할 때는 인터넷 연결이나 계정, API 키가 필요 없습니다.

> 비 오는 날에 내가 평균 몇 걸음이나 걸었을까?

1. 위 문장을 입력하고 **Enter**를 누르거나 **더 보기 → 비 오는 날**을 선택하세요. ‘날씨 = 비’와 ‘걸음 수’가 설정된 빈 기록장이 열립니다.
2. 비가 온 날 8,400걸음과 눈이 온 날 6,000걸음을 각각 기록하세요. 비가 온 날만 계산해 평균은 **8,400**입니다.
3. 검색 조건의 날씨를 ‘눈’으로 바꾸면 평균이 **6,000**으로 바뀝니다.

**여행비 정산**을 눌러 친구들과 쓴 돈을 나눠 보세요. **예시 듣기**에서는 합성 음성과 미리 기록한 음성 인식 결과를 재생합니다. **규칙**에서 앱의 동작을 확인하고 **명세 → HTML 저장**으로 초기값이 담긴 앱을 내보낼 수 있습니다. 사용 중 입력한 기록은 탭에만 남고 새로고침하면 사라집니다.

## 앱을 만드는 방법

브라우저에서 작은 모델과 규칙으로 필요한 항목과 연산을 추론합니다. [컴파일러](https://github.com/goonbamm/realtime-genapp/blob/feat/daero-0.7/docs/outline.md)가 이 설계를 [실행 프로그램](https://github.com/goonbamm/realtime-genapp/blob/feat/daero-0.7/docs/program.md)으로 바꾸고, 화면에 입력란과 버튼이 나타납니다. 프로그램은 자체 데이터를 바꿀 수 있지만 임의의 자바스크립트를 실행하거나 기기에서 개인 기록을 가져올 수 없습니다. 추정한 조건과 계산식이 맞는지 확인하세요.

**더 보기 → 유리 공예**에서 “재질이 유리인 컵만 제작자별로 두께 평균이랑 무게 최댓값을 보고 싶어”를 골라 보세요. Daero가 문장에서 입력 항목을 찾아 조건과 두 계산식을 연결합니다. 재질을 바꾸면 원본은 그대로 두고 집계표를 다시 계산합니다. [실제 생성 화면](https://github.com/goonbamm/realtime-genapp/raw/refs/heads/feat/daero-0.7/docs/media/composition.png)

마이크를 사용하면 브라우저가 외부 음성 인식 서비스로 음성을 보낼 수 있습니다. [기기 내 음성 인식](https://github.com/goonbamm/realtime-genapp/blob/feat/daero-0.7/examples/voice/README.md#한국어-저지연-실험) · [추가 모델 설정](https://github.com/goonbamm/realtime-genapp/blob/feat/daero-0.7/docs/model.md) · [데이터 처리](https://github.com/goonbamm/realtime-genapp/blob/feat/daero-0.7/SECURITY.md)

## 지금 어디까지 되나요?

**새 질문으로 검증한 결과** · 코드를 고정한 뒤 독립적인 AI 작성자가 만든 72문항을 같은 조건에서 비교했습니다. 조건부 기록은 **0/40 → 11/40**, 그룹별 분석은 **0/20 → 1/20**이었습니다. 종류를 정하지 않은 자유 요청은 두 버전 모두 **0/12**였습니다. 예를 들어 의뢰처와 수정 횟수에 따른 평균 작업비는 계산했지만, 말로 설명한 임의의 앱을 만드는 수준에는 이르지 못했습니다.

글 입력 후 두 번째 화면 갱신까지의 중앙값은 기록 **29.4 → 29.6ms**, 그룹별 분석 **28.4 → 28.8ms**였습니다. 오답도 포함했습니다. p95는 각각 10.4ms, 5.8ms 늘었습니다. [성공·실패 사례와 전체 측정 기록](https://github.com/goonbamm/realtime-genapp/blob/feat/daero-0.7/research/unseen/README.md#한국어) · [외주 작업비 앱 내려받기](https://github.com/goonbamm/realtime-genapp/raw/refs/heads/feat/daero-0.7/research/unseen/Daero-k19.zip)

[이전 기록장 실험](https://github.com/goonbamm/realtime-genapp/blob/feat/daero-0.7/research/meaning/README.md#한국어)에서 개발에 사용한 질문은 **40개 모두**, 로컬 모델이 새로 쓴 질문은 **40개 중 1개**가 통과했습니다. 불완전한 질문도 모두 포함했습니다. 새 질문을 입력한 뒤 두 번째 화면 갱신까지 걸린 시간의 중앙값은 **27ms**였습니다. 잘못된 앱이 표시된 경우도 이 시간에 포함됩니다.

[별도의 합성 음성 실험](https://github.com/goonbamm/realtime-genapp/blob/feat/daero-0.7/research/conversation/RESULTS.md#한국어)에서는 말이 끝난 뒤 250ms 안에 앱을 제대로 쓸 수 있는지 확인했습니다. 음성 인식 초안을 활용하면 **40개 중 6개**, 기본 인식으로는 **40개 중 2개**가 통과했습니다. [전체 시도 재생하기](https://github.com/goonbamm/realtime-genapp/raw/refs/heads/feat/daero-0.7/demo/Daero-records.zip)

## 다른 오픈소스와 비교하면?

로컬 Qwen3 4B 모델에 한국어 계산 질문 5개를 주고, 각 질문마다 5가지 형식으로 앱을 만들게 했습니다. 브라우저의 설계 기능을 끄고 결과 25개를 각 프로젝트의 실행 환경에서 조작했습니다. 표의 시간은 **모델이 응답을 생성하는 데 걸린 시간**입니다.

| 출력 형식 | 순서 고정 | 라벨 기준 | 초기값·단독 변경도 통과 | 첫 출력 중앙값 | 완료 중앙값 | 토큰 중앙값 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Daero 한 줄 명세 | 3/5 | 4/5 | 4/5 | 3.32초 | 16.97초 | 25 |
| Daero 전체 문법 | 4/5 | 5/5 | 5/5 | 3.65초 | 21.75초 | 41 |
| OpenUI Lang | 4/5 | 5/5 | 5/5 | 3.35초 | 23.41초 | 48 |
| json-render | 2/5 | 3/5 | 3/5 | 3.04초 | 60.40초 | 124 |
| A2UI · Lit | 3/5 | 4/5 | 4/5 | 4.21초 | 92.31초 | 166 |

요청한 입력 순서를 지켰는지, 순서가 달라도 이름대로 입력하면 맞는지, 초기값과 한 칸씩 바꾼 결과도 맞는지 따로 확인했습니다. 컴퓨터 한 대에서 진행한 소규모 실험입니다. [실험 설계와 원문](https://github.com/goonbamm/realtime-genapp/blob/feat/daero-0.7/research/comparison/FIVE.md) · [화면 표시와 조작 시간](https://github.com/goonbamm/realtime-genapp/blob/feat/daero-0.7/docs/comparison.md)

<details>
<summary>이전 비교 · v0.5.3의 네 가지 형식</summary>

계산 문제 4개를 각 형식으로 생성해 조작했습니다. 위 실험과 문항 수와 지시문이 다릅니다. [측정 방법](docs/comparison.md)

| 출력 형식 | 순서 고정 | 라벨 기준 | 초기값·단독 변경도 통과 | 첫 출력 중앙값 | 완료 중앙값 | 토큰 중앙값 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Daero | 3/4 | 4/4 | 4/4 | 2.41초 | 22.79초 | 42 |
| OpenUI Lang | 3/4 | 4/4 | 4/4 | 2.52초 | 25.79초 | 46.5 |
| json-render | 2/4 | 3/4 | 3/4 | 2.85초 | 77.72초 | 123 |
| A2UI · Lit | 2/4 | 3/4 | 3/4 | 3.54초 | 89.72초 | 166.5 |

</details>

## 소스에서 실행하기

v0.7 개발 브랜치는 Node.js 22 이상에서 실행합니다.

```sh
git clone --branch feat/daero-0.7 https://github.com/goonbamm/realtime-genapp.git
cd realtime-genapp
npm start
```

[로컬 데모](http://127.0.0.1:3000)를 여세요. 전체 검증은 Python 3가 있는 환경에서 `npm ci`, `npx playwright install chromium`, `npm run check` 순서로 실행합니다.

## 내 프로젝트에 Daero 넣기

[기존 프로젝트와의 호환성](https://github.com/goonbamm/realtime-genapp/blob/feat/daero-0.7/docs/daero.md)을 위해 저장소와 패키지 이름은 `realtime-genapp`으로 유지합니다. ES 모듈과 CSS 가져오기를 지원하는 프로젝트에서 개발 브랜치를 설치하세요.

```sh
npm install "github:goonbamm/realtime-genapp#feat/daero-0.7"
```

페이지에 `<div id="app"></div>`를 두고 데모와 같은 설계기를 연결합니다.

```js
import { mount } from 'realtime-genapp/browser'
import { createIntentPlanner } from 'realtime-genapp/intent'
import 'realtime-genapp/widgets.css'

const planner = createIntentPlanner()
const app = mount(document.querySelector('#app'), { ...planner, language: 'ko' })
const goal = '비 오는 날에 내가 평균 몇 걸음이나 걸었을까?'
app.session.begin().commit(goal)
```

화면을 제거할 때는 `app.destroy()`를 호출하세요. [SDK 안내](https://github.com/goonbamm/realtime-genapp/blob/feat/daero-0.7/docs/sdk.md) · [예시와 규칙](https://github.com/goonbamm/realtime-genapp/blob/feat/daero-0.7/docs/research-guide.ko.md#예시와-규칙) · [기여하기](https://github.com/goonbamm/realtime-genapp/blob/feat/daero-0.7/CONTRIBUTING.md)
