# 한국어 음성 실험 기록

[측정 기준과 해석](README.md) · [문항별 전후 결과](RESULTS.md) · [실패 분석](ITERATIONS.md)

## 판본별 비교

조작 시각은 최종 인식 뒤까지 유지된 모든 성공에 대한 중앙값입니다. 음수는 조기 성공입니다. 타임아웃과 실패는 성공률 분모에 포함합니다. 중간 실패는 조작 검사 실패 횟수이고, 손실은 한 번 성공한 결과가 도중에 사라진 횟수입니다. 둘 다 문항 수를 넘을 수 있습니다.

| 단계 | 250ms 안에 성공 | 최종 성공 | 기존 6건 | 계산 응용 | 새 수식 | 조작 시점 중앙값(ms) | 중간 실패 / 손실 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [before](../results/sprint/before.json) | 4/16 | 7/16 | 4/6 | 0/4 | 0/4 | -173.2 | 19 / 4 |
| [pilot](../results/sprint/pilot.json) | 10/16 | 14/16 | 3/6 | 3/4 | 2/4 | -526.3 | 8 / 4 |
| [run2](../results/sprint/run2.json) | 14/16 | 15/16 | 5/6 | 4/4 | 3/4 | -868.9 | 7 / 5 |
| [run3](../results/sprint/run3.json) | 15/16 | 15/16 | 6/6 | 4/4 | 3/4 | -837.2 | 8 / 2 |
| [after](../results/sprint/after.json) | 15/16 | 15/16 | 6/6 | 4/4 | 3/4 | -940.5 | 8 / 4 |
| [retired-before](../results/sprint/retired-before.json) | 0/8 | 0/8 | — | 0/4 | 0/4 | — | 70 / 0 |
| [retired-run2](../results/sprint/retired-run2.json) | 1/8 | 1/8 | — | 1/4 | 0/4 | -177.1 | 60 / 0 |
| [second-before](../results/sprint/second-before.json) | 1/8 | 2/8 | — | 1/4 | 0/4 | -425.3 | 21 / 1 |
| [second-run3](../results/sprint/second-run3.json) | 0/8 | 2/8 | — | 0/4 | 0/4 | 1340.0 | 31 / 4 |
| [third-before](../results/sprint/third-before.json) | 1/8 | 1/8 | — | 1/4 | 0/4 | -289.8 | 4 / 0 |
| [third-run4](../results/sprint/third-run4.json) | 3/8 | 3/8 | — | 2/4 | 1/4 | -993.3 | 9 / 2 |
| [fourth-before](../results/sprint/fourth-before.json) | 1/8 | 1/8 | — | 0/4 | 1/4 | -5693.1 | 27 / 0 |
| [fourth-run5](../results/sprint/fourth-run5.json) | 0/8 | 1/8 | — | 0/4 | 0/4 | 562.6 | 29 / 2 |
| [fifth-before](../results/sprint/fifth-before.json) | 0/8 | 0/8 | — | 0/4 | 0/4 | — | 52 / 0 |
| [fifth-mixed](../results/sprint/fifth-mixed.json) | 1/8 | 1/8 | — | 1/4 | 0/4 | -50.5 | 59 / 3 |
| [fifth-run6b](../results/sprint/fifth-run6b.json) | 1/8 | 1/8 | — | 1/4 | 0/4 | -282.2 | 60 / 1 |
| [sixth-before](../results/sprint/sixth-before.json) | 0/8 | 0/8 | — | 0/4 | 0/4 | — | 24 / 0 |
| [sixth-run7](../results/sprint/sixth-run7.json) | 0/8 | 0/8 | — | 0/4 | 0/4 | — | 30 / 0 |
| [seventh-before](../results/sprint/seventh-before.json) | 0/8 | 0/8 | — | 0/4 | 0/4 | — | 20 / 0 |
| [seventh-run8](../results/sprint/seventh-run8.json) | 0/8 | 0/8 | — | 0/4 | 0/4 | — | 27 / 0 |
| [eighth-before](../results/sprint/eighth-before.json) | 1/8 | 1/8 | — | 1/4 | 0/4 | -2422.8 | 41 / 0 |
| [eighth-run9](../results/sprint/eighth-run9.json) | 1/8 | 2/8 | — | 1/4 | 0/4 | -382.1 | 38 / 1 |
| [ninth-before](../results/sprint/ninth-before.json) | 0/8 | 0/8 | — | 0/4 | 0/4 | — | 48 / 0 |
| [ninth-run10](../results/sprint/ninth-run10.json) | 0/8 | 0/8 | — | 0/4 | 0/4 | — | 55 / 0 |
| [tenth-before](../results/sprint/tenth-before.json) | 1/8 | 1/8 | — | 1/4 | 0/4 | -134.3 | 30 / 1 |
| [tenth-run11](../results/sprint/tenth-run11.json) | 1/8 | 1/8 | — | 0/4 | 1/4 | -818.6 | 62 / 1 |
| [eleventh-before](../results/sprint/eleventh-before.json) | 0/8 | 0/8 | — | 0/4 | 0/4 | — | 18 / 0 |
| [eleventh-run12](../results/sprint/eleventh-run12.json) | 1/8 | 2/8 | — | 0/4 | 1/4 | -873.2 | 40 / 1 |
| [blind-before](../results/sprint/blind-before.json) | 0/8 | 1/8 | — | 0/4 | 0/4 | 11484.9 | 21 / 1 |
| [blind-after](../results/sprint/blind-after.json) | 5/8 | 7/8 | — | 2/4 | 3/4 | -380.7 | 25 / 0 |

누적 첫 시도 성공률은 13/96입니다. 계산 응용은 7/48, 새 수식은 6/48였습니다. 각 버전이 처음 접한 독립 세트를 합친 값입니다. 버전마다 문항과 구현이 달라 최종판의 예상 성공률로 해석할 수 없습니다.

처음 8개 혼합 세트는 6/64, 이후 분야별 세트는 7/32입니다. 다섯 번째 세트의 버전 혼합 가능성이 있는 기록은 별도 표시하고 누계에서 제외했습니다. 여덟 번째의 팁 계산은 퍼센트 단위 표시가 모호해 엄격한 단위 검토에서는 제외합니다.

## 인식 중 계산량

동기 처리 시간에는 브라우저의 인식 이벤트 처리와 화면 갱신이 포함됩니다. 음성 모델의 연산과 외부 채점 시간은 빠집니다. 최종 인식 시각은 음성 끝을 0으로 계산했습니다.

| 단계 | 인식 이벤트 수 | 이벤트당 처리 중앙값(ms) | 동기 처리 합계(ms) | 최종 인식 중앙값(ms) |
| --- | ---: | ---: | ---: | ---: |
| before | 195 | 3.5 | 1048.0 | 2217.8 |
| pilot | 182 | 7.2 | 2209.8 | 2076.0 |
| run2 | 191 | 7.0 | 1700.4 | 1928.8 |
| run3 | 194 | 7.6 | 1928.3 | 1911.9 |
| after | 200 | 8.1 | 2215.7 | 1899.5 |
| retired-before | 147 | 5.5 | 956.4 | 2748.5 |
| retired-run2 | 162 | 7.4 | 1523.9 | 3061.0 |
| second-before | 102 | 6.0 | 768.7 | 2376.9 |
| second-run3 | 107 | 6.2 | 1164.2 | 1862.2 |
| third-before | 92 | 3.9 | 528.8 | 9988.9 |
| third-run4 | 98 | 4.4 | 596.3 | 2254.0 |
| fourth-before | 111 | 6.4 | 1012.3 | 2651.6 |
| fourth-run5 | 124 | 4.5 | 845.6 | 2390.2 |
| fifth-before | 136 | 3.8 | 677.0 | 2112.0 |
| fifth-mixed | 138 | 4.3 | 758.5 | 2146.7 |
| fifth-run6b | 139 | 4.2 | 780.2 | 2049.9 |
| sixth-before | 115 | 3.2 | 479.5 | 2054.5 |
| sixth-run7 | 94 | 4.8 | 540.7 | 2073.8 |
| seventh-before | 129 | 3.6 | 573.9 | 2750.7 |
| seventh-run8 | 135 | 4.2 | 874.8 | 2133.4 |
| eighth-before | 128 | 5.3 | 983.8 | 2722.2 |
| eighth-run9 | 114 | 6.2 | 962.7 | 2186.8 |
| ninth-before | 101 | 11.2 | 1712.2 | 2252.6 |
| ninth-run10 | 97 | 11.1 | 1349.8 | 2086.4 |
| tenth-before | 135 | 9.7 | 1744.0 | 3942.8 |
| tenth-run11 | 147 | 9.1 | 1952.5 | 3019.8 |
| eleventh-before | 130 | 9.3 | 1521.5 | 2858.7 |
| eleventh-run12 | 134 | 11.8 | 2083.0 | 2432.4 |
| blind-before | 130 | 5.8 | 1064.6 | 6304.8 |
| blind-after | 130 | 5.8 | 1330.0 | 2455.5 |

## 마지막 독립 세트

| 새 요청 | 유형 | 기준판(ms) | 개선판(ms) |
| --- | --- | ---: | ---: |
| 직각삼각형 모양인 돛의 빗변은 몇 미터야? | 응용 | 실패 | 11069.4 |
| 직육면체 모양으로 땅을 파려면 흙을 몇 세제곱미터 걷어 내야 해? | 응용 | 실패 | -380.7 |
| 사다리꼴 유리창을 딱 덮으려면 시트지가 몇 제곱미터 필요해? | 응용 | 11484.9 | -2307.4 |
| 안지름을 미터로 재 둔 원기둥 모양 물탱크에 물이 몇 세제곱미터나 들어갈까? | 응용 | 실패 | 8026.5 |
| 분당 몇 미터씩 걷는지 알면 직사각형 운동장 가장자리를 따라 한 바퀴 도는 데 몇 분 걸려? | 새 수식 | 실패 | -1885.3 |
| 정육면체 전시물 겉면을 전부 칠할 건데 페인트가 리터당 몇 제곱미터 칠해지는지 알면 몇 리터 필요해? | 새 수식 | 실패 | -1582.9 |
| 밑면이 정사각형인 직육면체 기둥을 만들 때 세제곱미터당 단가로 보면 콘크리트값이 총 얼마야? | 새 수식 | 실패 | -61.4 |
| 삼각형 모양의 행사장인데 한 사람당 몇 제곱미터씩 필요한지 알면 최대 몇 명까지 받을 수 있어? | 새 수식 | 실패 | 실패 |
