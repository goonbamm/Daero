# 실행 전 검사에서 빠진 답 27개

[읽는 법](README.md) · [원래 표](../six/TABLES.md) · [계산 코드](tables.py)

## 한 번씩 생성한 48개 문항

각 행의 분모는 48이다. 마지막 열은 새로 통과한 답의 조작 시각이 생성 종료보다 빠를 수 없다는 조건만 적용했다. 원래 시간 기록을 유지한다.

| 형식 | 실행 전 거절 | 기존 통과 | 추가 통과 | 사후 최종 | 사후 30초 가능 범위 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Daero program | 0 | 42 | 0 | 42 | 41 |
| OpenUI Lang | 4 | 40 | 4 | 44 | 40~44 |
| json-render | 13 | 26 | 0 | 26 | 0 |
| A2UI · Lit | 8 | 28 | 1 | 29 | 0 |
| Daero outline | 2 | 37 | 0 | 37 | 37 |

## 원문과 추가 판정

문항 링크는 해당 응답으로 연결된다. 분류는 확인한 차이 중 하나다. 중복 키는 같은 JSON 객체 안에 반복된 속성명이다. 생성 시간은 원래 시계로 잰 초 단위다. 초기값 오류에는 유한한 수치가 표시되지 않은 경우도 포함한다.

| 문항 | 형식 | 분류 | 중복 키 | 생성 시간 | 추가 판정 |
| --- | ---: | ---: | ---: | ---: | ---: |
| [B15](../../results/comparison/six/qwen.jsonl#L155) | OpenUI Lang | 표시 명칭 | — | 20.843 | 통과 |
| [A12](../../results/comparison/six/qwen.jsonl#L263) | OpenUI Lang | 표시 명칭 | — | 18.103 | 통과 |
| [B17](../../results/comparison/six/qwen.jsonl#L305) | OpenUI Lang | 표시 명칭 | — | 23.686 | 통과 |
| [A23](../../results/comparison/six/qwen.jsonl#L447) | OpenUI Lang | 표시 명칭 | — | 19.807 | 통과 |
| [B24](../../results/comparison/six/qwen.jsonl#L15) | json-render | 계산식·결과 속성 | — | 57.906 | 초기값 오류 |
| [A22](../../results/comparison/six/qwen.jsonl#L107) | json-render | 계산식·결과 속성 | args | 48.432 | 초기값 오류 |
| [B23](../../results/comparison/six/qwen.jsonl#L123) | json-render | 계산식·결과 속성 | — | 45.123 | 초기값 오류 |
| [A18](../../results/comparison/six/qwen.jsonl#L173) | json-render | 계산식·결과 속성 | — | 51.807 | 초기값 오류 |
| [B18](../../results/comparison/six/qwen.jsonl#L199) | json-render | 계산식·결과 속성 | — | 43.616 | 초기값 오류 |
| [A24](../../results/comparison/six/qwen.jsonl#L223) | json-render | 계산식·결과 속성 | — | 57.210 | 초기값 오류 |
| [B21](../../results/comparison/six/qwen.jsonl#L257) | json-render | 계산식·결과 속성 | — | 46.674 | 초기값 오류 |
| [B17](../../results/comparison/six/qwen.jsonl#L307) | json-render | 계산식·결과 속성 | — | 45.075 | 초기값 오류 |
| [A13](../../results/comparison/six/qwen.jsonl#L341) | json-render | JSON 해석 실패 | — | 41.798 | 실행 불가 |
| [A21](../../results/comparison/six/qwen.jsonl#L357) | json-render | 계산식·결과 속성 | — | 58.987 | 초기값 오류 |
| [B22](../../results/comparison/six/qwen.jsonl#L399) | json-render | 계산식·결과 속성 | — | 55.783 | 초기값 오류 |
| [A17](../../results/comparison/six/qwen.jsonl#L415) | json-render | 계산식·결과 속성 | — | 38.699 | 초기값 오류 |
| [A23](../../results/comparison/six/qwen.jsonl#L449) | json-render | 계산식·결과 속성 | — | 48.046 | 초기값 오류 |
| [A16](../../results/comparison/six/qwen.jsonl#L83) | A2UI · Lit | 미사용 상태 | — | 70.528 | 통과 |
| [A22](../../results/comparison/six/qwen.jsonl#L109) | A2UI · Lit | 계산식·결과 속성 | — | 66.330 | 초기값 오류 |
| [B18](../../results/comparison/six/qwen.jsonl#L201) | A2UI · Lit | 계산식·결과 속성 | — | 83.242 | 렌더러 오류 |
| [A24](../../results/comparison/six/qwen.jsonl#L225) | A2UI · Lit | 계산식·결과 속성 | — | 69.561 | 렌더러 오류 |
| [A06](../../results/comparison/six/qwen.jsonl#L233) | A2UI · Lit | 등록되지 않은 카탈로그 | — | 62.414 | 렌더러 오류 |
| [B21](../../results/comparison/six/qwen.jsonl#L259) | A2UI · Lit | 등록되지 않은 카탈로그 | @call, args | 80.358 | 렌더러 오류 |
| [B22](../../results/comparison/six/qwen.jsonl#L401) | A2UI · Lit | 계산식·결과 속성 | — | 62.590 | 초기값 오류 |
| [A23](../../results/comparison/six/qwen.jsonl#L451) | A2UI · Lit | 계산식·결과 속성 | — | 75.673 | 렌더러 오류 |
| [A09](../../results/comparison/six/qwen.jsonl#L43) | Daero outline | 명세 컴파일 실패 | — | 12.356 | 실행 불가 |
| [A23](../../results/comparison/six/qwen.jsonl#L443) | Daero outline | 명세 컴파일 실패 | — | 11.549 | 실행 불가 |
