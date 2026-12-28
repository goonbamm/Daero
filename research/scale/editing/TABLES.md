# 저장한 기록 앱의 상태 변경 검사

[방법과 해석](README.md) · [실행 코드](replay.mjs) · [독립 계산](report.py)

## 모델 크기 실험을 후속 검사기로 다시 채점

각 행은 64문항이다. 추가와 탈락은 후속 기준을 적용했을 때 판정이 달라지는 모든 문항이다. 문항 옆 영문은 후속 검사기가 가장 먼저 발견한 차이다.

| 모델 | 최초 통과 | 후속 통과 | 추가 | 탈락 |
| --- | ---: | ---: | ---: | ---: |
| 228k | 5 | 2 | — | F03 · fields, F09 · condition, F27 · metric |
| 2m | 11 | 6 | — | F03 · fields, F07 · fields, F11 · metric, F26 · fields, F29 · metric |
| published | 18 | 18 | — | — |
| natural403 | 15 | 15 | — | — |

## 원래 통과한 모든 프로그램에 추가 조작

최초 평가를 통과한 프로그램 245건에 대해 상태 3,430개와 집계 결과 5,604개를 대조했다. 프로그램 245건이 모든 검사를 통과했다. 같은 목적과 프로그램이 여러 번 포함될 수 있다.

| 실험 | 방식 | 원래 통과 | 추가 검사 통과 | 확인한 상태 |
| --- | ---: | ---: | ---: | ---: |
| factors | corpus | 11 | 11 | 154 |
| factors | plus | 14 | 14 | 196 |
| factors | projected | 14 | 14 | 196 |
| factors | published | 13 | 13 | 182 |
| local | aligned | 28 | 28 | 392 |
| local | plus | 13 | 13 | 182 |
| local | pooled | 18 | 18 | 252 |
| local | published | 9 | 9 | 126 |
| projection | 228k · original | 4 | 4 | 56 |
| projection | 228k · projected | 5 | 5 | 70 |
| projection | 2m · original | 12 | 12 | 168 |
| projection | 2m · projected | 17 | 17 | 238 |
| projection | published · original | 18 | 18 | 252 |
| projection | published · projected | 20 | 20 | 280 |
| width | 228k | 5 | 5 | 70 |
| width | 2m | 11 | 11 | 154 |
| width | natural403 | 15 | 15 | 210 |
| width | published | 18 | 18 | 252 |
