# 실행 전에 거른 계산기 중 실제로 동작한 앱

[English](#english) · [27건의 원문과 판정](TABLES.md) · [재검사 계획](PLAN.ko.md) · [JSON 두 형식의 관측값](observations.json) · [기존 비교](../six/README.md)

**다섯 형식에서 처음에 제외한 27건 중 5건이 원문 그대로 동작했다.** OpenUI Lang 4건은 표시 명칭의 단위 기호와 물음표, A2UI 1건은 결과 계산에 쓰지 않는 상태값이 원인이었다. 두 실수 모두 비교용 검사기에서 일어났다.

| 형식 | 원래 최종 통과 | 재검사 후 최종 통과 | 30초 통과로 가능한 범위 |
| --- | ---: | ---: | ---: |
| Daero program | 42/48 | 42/48 | 41/48 |
| OpenUI Lang | 40/48 | 44/48 | 40~44/48 |
| json-render | 26/48 | 26/48 | 0/48 |
| A2UI · Lit | 28/48 | 29/48 | 0/48 |
| Daero outline · 보조 | 37/48 | 37/48 | 37/48 |

**사후에 허용 범위를 넓힌 조건에서 가장 많이 통과한 형식은 OpenUI다.** 최초에 거른 답은 첫 조작 시간을 측정하지 못했다. OpenUI 네 답 모두 30초 전에 생성됐지만 그때 조작까지 됐는지는 알 수 없다. 두 JSON 형식은 가장 짧은 생성도 30초를 넘겼다. 이 시간은 원본 입력부터 모델이 전체 답을 쓰는 시간으로, 점진적으로 화면을 그리는 제품에는 같은 조건을 적용할 수 없다.

## 캠핑비 계산기가 빠진 이유

[A16](../../results/comparison/six/qwen.jsonl#L83)은 캠핑 인원과 숙박비 총액에서 한 사람이 낼 비용을 계산하는 요청이다. A2UI 답에는 두 입력 외에 값이 0인 `result` 상태가 하나 더 있었다. [원래 검사기](../score.js)는 숫자 상태가 정확히 두 개일 때만 통과시켰다. 실제 계산은 총 숙박비를 인원으로 나눈다. 이 여분의 키는 한 번도 참조하지 않는다.

검사용 사본에서 참조하지 않는 키만 빼자 원래 검사를 통과했다. 브라우저에는 **키를 그대로 둔 원문**을 보냈다. 인원 9, 총액 4일 때 4/9, 인원 12, 총액 9일 때 0.75를 표시했다. 나머지 계산, 입력 유지와 이름 검사도 모두 통과했다. 생성에만 70.528초가 걸려 30초에는 들어오지 않는다.

## 두 JSON 형식의 나머지 답

1. json-render에서 제외한 13건 중 [A13](../../results/comparison/six/qwen.jsonl#L341)은 JSON을 해석할 수 없었다. 나머지 12건은 렌더러에서 실행했지만 첫 화면의 결과가 틀리거나 수치가 나타나지 않았다. [B17](../../results/comparison/six/qwen.jsonl#L307)의 경우 등록하지 않은 `avg`를 호출했다. 이 호스트는 사칙연산 네 가지만 제공했다.
2. A2UI에서 제외한 8건 중 A16을 제외한 일곱 건은 두 건에서 초기값이 틀렸고 다섯 건은 렌더러에서 오류가 났다. 오류 중 두 건은 등록되지 않은 카탈로그를 가리켰고, 두 건은 연산 인수가 빠졌으며, 한 건은 결과 컴포넌트에 허용되지 않은 속성이 있었다.
3. 이전에 허용한 **75건**도 다시 실행했다. 원본 관측값이 전부 일치했다. 원래의 96건 중 해석할 수 없는 한 건을 제외한 95건을 새 페이지에서 각각 검사했다. 동일한 전체 검사를 두 번 수행해 추가 관측 파일이 바이트 단위로 일치함을 확인했다.

[실행기](inspect.mjs)는 원본 전체와 각 응답의 해시, 기존 렌더러 번들을 대조한다. 검사하는 사본에서만 추가 상태, 수식 또는 카탈로그를 분리해 구조를 검증한다. 렌더러에는 저장된 원본 문자열을 보내므로 수식, 키, 카탈로그, 표시 이름과 상태를 바꾸지 않는다. 부분적으로 깨진 인수를 복구하거나, 함수나 컴포넌트를 추가하지 않았다. 두 객체의 중복 키는 원래 `JSON.parse` 처리대로 마지막 값이 쓰였다.

[OpenUI의 네 건](../six/README.md#문법-검사에-따른-차이)은 앞서 같은 원칙으로 확인했다. Daero program은 거절된 답이 없었고 outline 두 건은 모두 공개 컴파일러가 처리하지 못했다. 이 분석은 [원래 사전 기준](../six/PROTOCOL.ko.md)과 [최초 점수표](../six/TABLES.md)를 바꾸지 않는다. 데모의 시간별 집계와 [수식 일치 검사](../equivalence/README.md)는 각 연구에서 정의한 원자료를 유지한다.

## 재현

저장소 루트에서 Node 24와 Python 3.12로 실행한다. 다음 명령은 원본 해시, 판정과 표를 대조하며 화면을 다시 그리지 않는다.

```sh
j=research/comparison/json-audit
node "$j/test.mjs"
node "$j/inspect.mjs" --check
python3 "$j/tables.py" --check
```

브라우저로 다시 관측하려면 [고정된 패키지와 Chromium 설치](../six/REPRODUCE.md#replay-the-original-apps-and-build-the-viewer)를 마친 뒤 다음 명령으로 비교한다. 원 실험은 Chromium 156.0.8078.79를 썼다. 실행기 버전이 바뀌면 특히 오류 메시지가 달라질 수 있다. 모델과 API가 필요 없다.

```bash
work=$(mktemp -d)
node "$j/inspect.mjs" --browser > "$work/observations.json"
cmp "$j/observations.json" "$work/observations.json"
```

## English

Five of the 27 initially excluded responses passed unchanged. Four OpenUI labels had disallowed characters. One A2UI calculation carried an unused state key. Among the 21 excluded JSON responses, one could not be parsed, 14 failed the initial-value check, five returned renderer errors and the A2UI camping calculator passed. All 75 originally admitted JSON observations matched. Repeating the offline browser replay produced identical diagnostic files.

The post hoc final counts are **OpenUI 44, Daero program 42, A2UI 29, json-render 26** out of 48. The secondary Daero outline scored 37. Added passes lack their original edit timestamps. OpenUI could have had 40 to 44 apps working by 30 seconds. Daero program had 41. The additional A2UI reply took 70.528 seconds to generate, so both JSON integrations still had zero by then. See the [per-reply decisions](TABLES.md) and the [original study](../six/README.md#english).
