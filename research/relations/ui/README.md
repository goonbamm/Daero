# Daero 두 HTML의 입력 속도와 화면 비교

저장소 루트에서 Node 24, 저장소의 Playwright, 시스템 Chromium을 사용한다.
Chromium 기본 경로는 `/usr/bin/chromium`이다. 다른 경로는 `CHROMIUM_PATH`로 지정한다.
`DEV`는 고유한 문자열 또는 정수 ID와 요청 원문을 담은 JSON 배열이다.
다른 필드는 평가 화면에 보내지 않는다.

```json
[{"id":"write","text":"점수 기록을 수정하면 합계가 바로 바뀌게 해 줘."}]
```

`CANDIDATE`는 비교할 단독 HTML, `OUT`은 이미 있는 결과 폴더다.
각 명령은 새 출력 경로를 사용한다. 두 기준판의 결과는 따로 읽는다.

```sh
node research/relations/ui/report.test.mjs
node research/relations/ui/probes.mjs dist/Daero-guarded.html "$CANDIDATE" "$OUT/probes.json"
node research/relations/ui/paired.mjs dist/Daero-guarded.html "$CANDIDATE" "$DEV" "$OUT/guarded.jsonl" --types 40
node research/relations/ui/paired.mjs dist/index.html "$CANDIDATE" "$DEV" "$OUT/index.jsonl" --types 40
node research/relations/ui/report.mjs "$OUT/guarded.jsonl" | cmp - "$OUT/guarded.summary.json"
```

## 측정 조건

- 한 문장에 두 판 × 두 입력 방식 × 360×820, 390×844, 1280×880으로 12번 방문한다. `--repeats` 기본값은 1이다. 입력 파일 순서를 유지하며 한 쌍의 두 판을 연달아 실행한다. 같은 폭과 방식에서는 문장별로 ABBA 순으로 첫 실행 판을 바꾸고, 반복마다 순서를 뒤집는다. 폭과 방식의 순서도 순환한다.
- 매번 빈 브라우저 컨텍스트에서 시작한다. 로컬 루프백 서버가 메모리에 올려 둔 HTML 한 건만 허용한다. 다른 요청, 웹소켓, 서비스 워커를 차단하고 입력 전에 오프라인으로 전환한다. GPU를 끄고 한국어, 서울 시간대, 화면 배율 1, 동작 줄이기를 적용한다. 기기 AI와 마이크를 켜지 않는다.
- `load`는 페이지 이동 직전부터 브라우저의 load 이벤트까지의 경과 시간이다. `loadEvent`는 브라우저 내부의 내비게이션 기록이다. Chromium 프로세스와 OS 캐시는 공유한다. 폰트 준비와 두 프레임을 더 기다린 뒤 입력한다.
- `submit`은 전체 문장을 설정하고 같은 작업에서 input 이벤트와 `requestSubmit()`을 차례로 실행한다. `ms`는 input 이벤트 직전, `submitMs`는 제출 직전부터 잰다.
- `typing`은 Playwright의 `keyboard.insertText`로 조합이 끝난 글자 하나씩 입력한다. 글자의 경계는 `Intl.Segmenter`의 `grapheme` 단위를 쓴다. 매번 입력된 문장과 브라우저의 실제 입력 이벤트를 확인한다. 최소 두 프레임과 `--types`로 지정한 시간(기본 70ms)을 모두 기다린다. `intervals`는 실제 시작 간격, `prefixMs`는 마지막 글자 전까지 각각의 반응 시간이다. `ms`는 마지막 input 이벤트의 캡처 시점부터 잰다. 제출하지 않는다. 두 판과 모든 시험에서 같은 간격을 쓴다.
- 두 방식 모두 두 번째 `requestAnimationFrame` 콜백에서 시계를 멈춘 다음 화면과 생성 과정을 읽는다. 표시 기회에 대한 근삿값이다. 실물 휴대전화, 한글 자모 조합, 음성 인식, 사람의 첫 조작 완료 시간은 측정하지 않는다.

## 결과 읽기

- 첫 JSONL 행에 HTML, CSS, 측정 코드, 입력 파일의 SHA-256과 실행 환경을 기록한다. 스타일을 뺀 head, header와 위젯 CSS 블록이 다르면 실행 전에 중단한다. 바깥 화면 CSS만 바뀌면 `cssEqual`을 확인한다. 이 해시만으로 렌더러 코드나 실제 배치가 같은지 보증할 수 없다.
- 이후 한 줄은 한 번의 방문이다. `pair`, `position`, `arm`으로 실행 순서를 복원한다. 요청·화면 원문과 생성된 코드가 남는다. `--screens 새폴더`를 추가하면 첫 반복만 측정 후 뷰포트를 PNG로 저장한다. 파일명 순서는 문장 번호, 폭, 입력 방식, 판이다.
- `response`에서 현재 요청의 `committed`와 `preview`를 구분한다. 이전 앱이 남은 경우(`stale`), 질문, 빈 화면, 프로그램 누락은 `declined`로 표시하고 이전 앱의 코드와 조작을 실적으로 세지 않는다. 동작의 정답 여부는 별도 채점한다.
- `overflow`는 문서, `surfaceOverflow`는 결과 영역의 가로 넘침이다. `control`은 결과 영역에서 가장 먼저 나오는 기본 동작 버튼이며, 없으면 첫 입력란이다. 화면 좌표와 `#surface` 위에서부터의 거리(`panelTop`, `panelBottom`)를 CSS 픽셀로 함께 기록한다. `inPanel`은 결과 영역 안에 온전히 배치됐는지, `firstPanelHeight`는 결과 영역 시작부터 화면 높이 안에 들어오는지, `inViewport`는 실제 화면에 모두 들어왔는지, `unobstructed`는 화면 안의 다섯 지점에서 직접 누를 대상이 맞는지를 나타낸다. 비활성 상태는 따로 센다. 스크롤로 버튼을 드러내지 않는다.
- `*.summary.json`의 `pooled`는 입력 방식별로 세 폭을 합친다. p50은 중앙값, p95는 오름차순 ⌈0.95n⌉번째 값이다. `delta`는 후보와 기준판의 각 분위수 차이이며 `paired`는 같은 쌍 내 시간 차이의 분포다. `timingPassed`는 두 방식 각각 p50 +5ms, p95 +10ms, 로딩 중앙값 +10% 이내여야 한다. `byWidth`는 폭별 참고치다.
- 거절과 오답도 시간 집계에 포함한다. 측정이 없는 값은 `missing`에 남긴다. 누락 또는 브라우저 오류가 있으면 속도 통과를 허용하지 않는다. 실행 오류는 기록을 마친 뒤 종료 코드 1을 반환한다. 속도 기준 미달은 요약에서 확인한다. 중간에 잘린 로그로는 요약을 만들지 않는다.

`probes.mjs`는 공개된 [수정 예시](../../flow/contrast.json)와 [T13](../../flow/targeted.json)을 쓴다.
각 판과 폭에서 편집기 즉시 열기·적용, 연속 수정과 취소, 미리보기에서 4점 추가 후
문장 수정·제출·다른 앱 미리보기·복귀·두 번의 실행 취소를 별도로 검사한다.
점수와 합계, 다른 앱으로의 값 이동 여부를 확인하는 회귀 시험이다.

## 실험판의 최종 실행

`RELEASE`와 `GUARDED`에는 [사전 기록](../PROTOCOL.ko.md)에 나오는 두 ZIP에서 직접 푼 HTML을 지정한다. 이전에 만든 dist 안의 파일은 해시가 다를 수 있다. 최종판은 `--repeats 2`로 폭과 입력 방식별 순서를 반대로 돌린다. 최초 실험판은 [a7a548b](https://github.com/goonbamm/Daero/tree/a7a548b/research/relations)의 별도 체크아웃에서 빌드하면 된다. `isolate.mjs`는 첫 판의 실패를 함께 보여 준다. 최종판 두 장을 나란히 전달해 같은 검사를 할 수도 있다.

```sh
q=research/relations
node "$q/ui/demo.mjs" "$RELEASE" "$CANDIDATE" "$OUT/screens"
node "$q/ui/isolate.mjs" "$CANDIDATE" "$CANDIDATE" "$OUT/isolate.json"
node "$q/ui/probes.mjs" "$GUARDED" "$CANDIDATE" "$OUT/probes.json"
node "$q/ui/paired.mjs" "$RELEASE" "$CANDIDATE" "$DEV" "$OUT/release.jsonl" --types 40 --repeats 2
node "$q/ui/paired.mjs" "$GUARDED" "$CANDIDATE" "$DEV" "$OUT/guarded.jsonl" --types 40 --repeats 2
```

[예시 버튼 검사](demo.mjs)는 여섯 버튼을 순서대로 눌러 값을 입력하고 조작한다. 세 화면 폭에서 실행 화면의 문구, 첫 버튼 위치, 넘침, 생성 과정, 해석 설명, 확대와 취소를 확인하고 화면을 저장한다. [이력 검사](isolate.mjs)는 같은 실행 코드가 나온 다른 주제에 기록이 넘어가는지, 같은 문장 재제출과 음성 중간 수정에서 기록을 유지하는지 확인한다. [행동 재채점](evidence.mjs)은 저장한 프로그램을 별도 실행기에 넣는다. 실제 사용자가 버튼을 이해했는지는 측정하지 않는다.

## 두 번째 표시 기회 이후의 진단

전체 개발 측정이 진행되는 동안 추가한 보조 시험이다. 최초 통과선을 바꾸거나 이 자료로 모델을 고르지 않는다.

- [민감도 검사](stability.mjs)는 8쌍 중 한 쌍씩 빼고 7쌍으로 다시 계산한다. 먼저 실행한 판과 반복 번호도 구분한다. 같은 문장의 여러 방문을 독립적인 사용자 표본으로 해석하지 않는다.
- [조작 시험](action.mjs)은 16개 개발 문장을 세 판에 한 번씩 즉시 제출한다. 크기는 390×844다. 여섯 종류 실행 순서를 순환한다. 한 화면이 두 번의 표시 기회를 갖고 측정기가 현재 상태를 읽은 뒤, 입력 역할에 맞는 값을 채운다. 날짜는 윤일 전날, 시간은 자정을 넘긴 구간, 수치는 경계보다 2 큰 값 또는 7을 쓴다. 스크롤과 Playwright의 입력, 버튼 작동 대기, 네이티브 클릭, 브라우저와의 통신, 결과 검사 비용을 포함한다. 새로고침과 재제출은 하지 않는다. 클릭을 흉내 내는 합성 DOM 이벤트만으로 성공 처리하지 않는다.
- [결과 집계](action-report.mjs)는 첫 표시 결과를 실제 DOM에서 읽고 취소했을 때 결과와 입력이 모두 돌아오는지 확인한다. 이어서 같은 소스가 [전체 대조 시험](../checks/contrast.mjs)을 통과해야 한다. 시간 원점은 원문을 입력하는 이벤트의 캡처 시점이다. 주 시각은 클릭 후 두 번째 표시 기회에서 결과를 읽은 직후다. 취소까지의 확인 시각은 별도다. 실패는 시간 제한 내 성공 수의 분모에 남긴다. 사람의 읽기와 입력 속도는 반영하지 않았다.

```sh
node "$q/ui/stability.mjs" "$OUT/release.jsonl.gz"
node "$q/ui/action.mjs" "$RELEASE" "$GUARDED" "$CANDIDATE" "$OUT/action.jsonl"
node "$q/ui/action-report.mjs" "$OUT/action.jsonl"
```

사전 점검은 별도 경로에서 마지막 인자에 `--smoke`를 붙인다. [측정기 첫 점검](../results/pilot/initial-action/report.json)에서 수정판에 저장과 수정 두 버튼이 함께 있어 클릭을 건너뛰는 사례가 있었다. 전체 실행 전 보이는 활성 버튼이 하나면 그대로 누르고, 여러 개면 등록·저장에 해당하는 버튼이 하나일 때만 누르도록 바꿨다. [이전 코드로 돌아가는 패치](../results/pilot/initial-action/instrument.patch)와 [원본](../results/pilot/initial-action/log.jsonl.gz)을 남겼다. 이 수정은 앱이나 채점 정답을 바꾸지 않는다.
