# 세 판의 최초 응답 기록

저장소 루트에서 Node 24와 [기존 브라우저 측정 환경](../ui/README.md)을 쓴다.
`LAB`은 실험판 단독 HTML, `OUT`은 새 결과 폴더다. `REQUESTS`는 문자열
`id`와 `text`만 담은 JSON 객체 배열이다. ID는 고유해야 한다. 정답과 채점 자료는 따로 보관한다.

먼저 실행 순서와 요청 파일, 세 스크립트, 세 HTML의 SHA-256을 고정한다.
ID의 UTF-8 SHA-256 오름차순으로 문장을 배치한다. R은 release, G는 guarded,
L은 lab이다. 첫 문장부터 RGL, GLR, LRG, RLG, LGR, GRL 순으로 반복한다.
실행 전에 `order.sha256`을 독립된 기록에도 남긴다.

```sh
runner=research/relations/field/capture.mjs
set -- "$RELEASE" "$GUARDED" "$LAB" "$REQUESTS" "$OUT/order.json"
seal=$(node "$runner" --plan "$@") && printf '%s\n' "$seal" > "$OUT/order.sha256"
```

`RELEASE`와 `GUARDED`는 [사전 기록](../PROTOCOL.ko.md)에 고정한 두 ZIP 안의 HTML이다.
아래 실행은 한 번만 한다. 문장과 판마다 새 390×844 화면에서 요청을 한 번 제출한다.
브라우저에는 원문만 입력한다. 결과 폴더의 `.capture-*.used`가 중복 실행을 막는다.

```sh
seal=$(cat "$OUT/order.sha256")
receipt=$(node "$runner" --run "$@" "$seal" "$OUT/trace.jsonl") &&
  printf '%s\n' "$receipt" > "$OUT/trace.sha256"
```

채점 전에는 다음 명령만 실행한다. 새 체크아웃에서도 위의 `runner`와 `set --`을 다시 설정한 뒤 원본과 보관한 해시를 사용한다. 브라우저나 사용 표시 파일은 필요 없다.

```sh
node "$runner" --verify "$@" "$(cat "$OUT/order.sha256")" "$OUT/trace.jsonl" "$(cat "$OUT/trace.sha256")"
```

첫 줄은 환경과 해시, 이후 한 줄은 한 번의 시도다. 검증은 파일과 행의 해시, 순서, 누락·중복, 정상 행의 제출 횟수를 확인한다. `failed`는 실행 오류, `declined`는 거절 또는 현재 요청의 결과 부재를 뜻한다. 오류 행도 남긴다. 재시도하지 않는다.
