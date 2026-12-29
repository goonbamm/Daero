# 확장 전 16문장의 속도와 동작

두 번째 예비판 [6d4a354](https://github.com/goonbamm/Daero/tree/6d4a354/research/relations)에서 개발 8쌍을 대조군마다 방식·화면 폭별 한 번씩 측정했다. 최종 확장판의 재측정과 구별한다. 호출 한 번마다 새 브라우저 컨텍스트를 사용했다.

| 비교 | 제출 중앙값 차이 | 입력 중앙값 차이 | 기준판 조작 통과 | 두 번째 예비판 통과 |
| --- | ---: | ---: | ---: | ---: |
| [공개판](release.summary.json) | −39.55ms | −1.95ms | [2/16](release.evidence.json) | 13/16 |
| [Flow 수정판](guarded.summary.json) | −9.85ms | −8.45ms | [0/16](guarded.evidence.json) | 13/16 |

개발 문장별 조작은 [같은 엄격한 검사](../../../checks/contrast.mjs)에 포착한 실행 코드를 넣었다. 정해진 입력과 출력을 읽는 자동 검사이므로 같은 일을 하는 다른 인터페이스를 놓칠 수 있다. [공개판 원본](release.jsonl.gz)과 [수정판 원본](guarded.jsonl.gz)에 실패와 빈 응답을 포함한 384회 기록을 보관한다. 후보 방문 192번에서 기본 버튼이 모두 첫 화면에 있었다.
