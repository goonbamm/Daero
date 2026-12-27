# Daero로 바뀐 것과 그대로 쓸 수 있는 것

**Daero(대로)**는 ‘말하는 대로’에서 따온 이름입니다. 하고 싶은 일을 말하거나 쓰면 앱의 입력 항목과 동작을 추론하고, 말이 끝나기 전부터 가능한 조작을 열어 두는 브라우저 런타임입니다. 이전 이름은 Genlet입니다.

## 바로 써 보기

[실행 데모](../demo/Daero.zip?raw=true)를 풀고 `Daero.html`을 여세요. “어느 카페의 평균 대기 시간이 가장 짧을까?”를 입력한 다음 느티 12분, 파도 15분, 느티 20분을 기록해 보세요. 느티 평균이 16분이 되면 파도가 첫 번째로 올라옵니다. 마지막 기록을 삭제하면 느티가 다시 첫 번째가 됩니다.

글로 실행하는 데는 API 키가 필요 없습니다. 브라우저가 로컬 파일에서 마이크 사용을 제한하면 저장소 루트에서 Node.js 22 이상으로 `npm start`를 실행하고 표시된 주소로 접속하세요. 음성 인식 방식에 따라 소리가 외부 서비스로 전송될 수 있습니다. [설정과 개인정보](../SECURITY.md)를 먼저 확인하세요.

## 기존 프로젝트에서 쓰기

| 항목 | 사용 방법 |
| --- | --- |
| 저장소와 설치 | [goonbamm/realtime-genapp](https://github.com/goonbamm/realtime-genapp)에서 `npm install github:goonbamm/realtime-genapp`으로 설치합니다. |
| SDK | 기존 `realtime-genapp`, `realtime-genapp/browser`, `realtime-genapp/widgets.css` 경로를 유지합니다. |
| 설정과 레시피 | `GENLET_*` 환경 변수와 마크다운의 `genlet` 코드 블록을 그대로 사용합니다. |
| 저장해 둔 앱 | 기존 단일 HTML은 그 파일에 들어 있는 실행기로 열립니다. 새로 내보내는 파일의 기본 이름은 `daero-app.html`입니다. |
| 실험 기록 | [비교표](comparison.md)의 Daero (Genlet)은 하나의 구현입니다. 측정 당시의 명령문, 원본 식별자, 녹화 영상과 결과를 보존했습니다. |

아래 예시는 이 저장소 루트나 패키지를 설치한 프로젝트에서 실행할 수 있습니다. [SDK의 실제 함수](sdk.md)를 사용합니다.

```js
import { designGoal, createMachine } from 'realtime-genapp'

const goal = designGoal('90일 안에 자전거 살 돈 45만 원을 모으고 싶어.')
if (goal) {
  const app = createMachine(goal.source)
  console.log(app.view)
}
```

## v0.6에서 계산 앱 써 보기

[오프라인 데모](../demo/Daero.zip?raw=true)를 열고 **공동 주문**을 누르세요. 또는 아래처럼 목적을 입력하세요.

> 단가와 수량에 배송비도 포함해서 똑같이 나누면 얼마야?

개당 가격을 1,200원, 수량을 9개, 배송비를 3,000원, 인원을 4명으로 바꾸면 한 명당 3,450원입니다. 인원을 3명으로 바꾸면 4,600원으로 바뀝니다. 인원을 0으로 바꾸면 계산할 수 없다는 경고가 나옵니다. 배송비는 주문 전체에 한 번만 더합니다.

같은 앱에서 “직사각형 화면의 대각선을 센티미터로 알고 싶어”처럼 다른 목적도 입력해 보세요. 가로 24cm, 세로 7cm라면 대각선은 25cm입니다. 앱에서 제안한 단위와 가정을 읽고 **설계 보기**에서 식을 검토할 수 있습니다.

## 말끝에서 측정하는 시간

인식이 끝나기 전에 입력할 수 있도록 브라우저가 중간 발화에서 비용, 수량, 속도와 측정 단위의 관계를 찾습니다. 후보가 바뀌면 호환되는 입력과 기록만 이어받습니다. [비교 화면](../demo/Daero-sprint.zip?raw=true)에서 요청을 누르면 인식한 문장, 입력값, 조작을 마친 시간, 최종 인식 후에도 값이 남아 있었는지 확인할 수 있습니다.

[실험 결과와 실패 사례](../research/sprint/README.md) · [추론 과정](../research/sprint/METHOD.md) · [재현하기](../research/sprint/REPRODUCE.md)

공개 GitHub의 기본 브랜치와 로컬 개발판의 기능은 다를 수 있습니다. v0.6을 확인하려면 이 소스의 루트에서 `npm ci` 후 `npm run demo`를 실행하거나 함께 제공한 오프라인 파일을 사용하세요. 음성 인식 모델은 HTML에 포함하지 않았습니다.
