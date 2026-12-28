# 생성 종료와 첫 정답 조작

[표 읽는 법과 한계](README.md) · [원래 두 입력 결과](../six/TABLES.md) · [원래 세 입력 결과](../transfer/TABLES.md)

첫 표는 한쪽의 정답 조작이 같은 요청에 대한 상대의 생성 완료보다 빨랐는지 센다. 처음 세 열은 원래 판정이다. 마지막 열과 이후 표에서는 OpenUI 명칭 재검사로 추가 통과한 답도 포함한다. 시간은 초 단위다. 구간은 관측하지 못한 조작 시간의 가능한 범위에 따른 것이다. —는 해당 기준 미달이다. 공통 통과의 차이는 OpenUI 조작 시간에서 program 조작 시간을 뺀 값이다.

## 입력 두 개 · 48문항

| 상대 | program 먼저 | 상대 먼저 | 어느 쪽도 충족 안 함 | 명칭 완화 후 상대 먼저 |
| --- | ---: | ---: | ---: | ---: |
| OpenUI Lang | 33 | 7 | 8 | 7–9 |
| json-render | 42 | 0 | 6 | 0 |
| A2UI · Lit | 42 | 0 | 6 | 0 |
| Daero outline | 0 | 37 | 11 | 37 |

| 형식 | 최종 통과 | 24개 성공까지 (초) | 36개 성공까지 (초) |
| --- | ---: | ---: | ---: |
| Daero program | 42 | 17.985 | 21.178 |
| OpenUI Lang | 44 | 19.807–20.451 | 23.427–24.205 |
| json-render | 26 | 47.843 | — |
| A2UI · Lit | 28 | 65.442 | — |
| Daero outline | 37 | 12.956 | 17.365 |

| 구분 | 문항 | program 먼저 | OpenUI 먼저 | 공통 통과 | 공통 중 program이 빠름 | 차이 중앙값 (초) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 전체 | 48 | 33 | 7–9 | 39 | 31–33 | 2.448–2.563 |
| 작성자 A | 24 | 13 | 5–7 | 18 | 12–14 | 0.856–1.738 |
| 작성자 B | 24 | 20 | 2 | 21 | 19 | 3.341 |
| Daero program 선실행 | 38 | 26 | 5–6 | 30 | 25–26 | 2.466–2.523 |
| OpenUI Lang 선실행 | 10 | 7 | 2–3 | 9 | 6–7 | 2.081–2.629 |

| 요청 | program 생성 | program 조작 | OpenUI 생성 | OpenUI 조작 | 상대 생성보다 먼저 |
| --- | ---: | ---: | ---: | ---: | ---: |
| [A01](../../results/comparison/six/qwen.jsonl#L163-L171) | 14.531 | 14.604 | 23.338 | 23.427 | program |
| [A02](../../results/comparison/six/qwen.jsonl#L363-L371) | 17.339 | 17.426 | 15.293 | 15.383 | OpenUI |
| [A03](../../results/comparison/six/qwen.jsonl#L287-L289) | 20.224 | 20.312 | 19.708 | 19.793 | OpenUI |
| [A04](../../results/comparison/six/qwen.jsonl#L29-L31) | 16.385 | 16.470 | 17.296 | 17.401 | program |
| [A05](../../results/comparison/six/qwen.jsonl#L313-L321) | 30.423 | 30.484 | 15.787 | 15.892 | OpenUI |
| [A06](../../results/comparison/six/qwen.jsonl#L237-L239) | 15.194 | — | 16.225 | 16.309 | — |
| [A07](../../results/comparison/six/qwen.jsonl#L453-L455) | 16.674 | — | 18.393 | 18.492 | — |
| [A08](../../results/comparison/six/qwen.jsonl#L79-L81) | 16.228 | 16.300 | 17.564 | 17.696 | program |
| [A09](../../results/comparison/six/qwen.jsonl#L45-L47) | 21.053 | 21.178 | 21.421 | 21.516 | program |
| [A10](../../results/comparison/six/qwen.jsonl#L403-L405) | 12.673 | — | 17.043 | 17.166 | — |
| [A11](../../results/comparison/six/qwen.jsonl#L145-L147) | 22.503 | — | 17.395 | 17.503 | OpenUI |
| [A12](../../results/comparison/six/qwen.jsonl#L263-L271) | 19.671 | 19.759 | 18.103 | 미측정 | OpenUI 가능 |
| [A13](../../results/comparison/six/qwen.jsonl#L337-L339) | 18.657 | 18.734 | 17.215 | 17.309 | OpenUI |
| [A14](../../results/comparison/six/qwen.jsonl#L187-L189) | 14.303 | 14.391 | 16.868 | 16.954 | program |
| [A15](../../results/comparison/six/qwen.jsonl#L429-L431) | 15.705 | 15.766 | 16.025 | 16.130 | program |
| [A16](../../results/comparison/six/qwen.jsonl#L87-L89) | 18.550 | — | 20.900 | 21.001 | — |
| [A17](../../results/comparison/six/qwen.jsonl#L413-L421) | 15.010 | 15.092 | 16.999 | 17.173 | program |
| [A18](../../results/comparison/six/qwen.jsonl#L179-L181) | 18.711 | 18.790 | 19.448 | 19.571 | program |
| [A19](../../results/comparison/six/qwen.jsonl#L279-L281) | 19.491 | 19.574 | 23.656 | 23.773 | program |
| [A20](../../results/comparison/six/qwen.jsonl#L53-L55) | 21.060 | 21.165 | 27.474 | 27.565 | program |
| [A21](../../results/comparison/six/qwen.jsonl#L353-L355) | 21.623 | 21.787 | 26.206 | 26.310 | program |
| [A22](../../results/comparison/six/qwen.jsonl#L103-L105) | 14.741 | 14.802 | 16.847 | — | program |
| [A23](../../results/comparison/six/qwen.jsonl#L445-L447) | 20.706 | 20.773 | 19.807 | 미측정 | OpenUI 가능 |
| [A24](../../results/comparison/six/qwen.jsonl#L229-L231) | 19.694 | 19.819 | 24.291 | 24.408 | program |
| [B01](../../results/comparison/six/qwen.jsonl#L203-L205) | 24.622 | 24.729 | 23.117 | 23.234 | OpenUI |
| [B02](../../results/comparison/six/qwen.jsonl#L329-L331) | 14.872 | 14.941 | 14.907 | 15.002 | — |
| [B03](../../results/comparison/six/qwen.jsonl#L437-L439) | 15.305 | 15.374 | 24.105 | 24.205 | program |
| [B04](../../results/comparison/six/qwen.jsonl#L63-L71) | 14.943 | 15.014 | 21.197 | — | program |
| [B05](../../results/comparison/six/qwen.jsonl#L137-L139) | 13.022 | 13.092 | 15.495 | 15.575 | program |
| [B06](../../results/comparison/six/qwen.jsonl#L387-L389) | 19.277 | 19.359 | 22.601 | 22.701 | program |
| [B07](../../results/comparison/six/qwen.jsonl#L37-L39) | 16.070 | 16.182 | 17.983 | 18.083 | program |
| [B08](../../results/comparison/six/qwen.jsonl#L245-L247) | 17.378 | 17.461 | 17.907 | 18.060 | program |
| [B09](../../results/comparison/six/qwen.jsonl#L213-L221) | 12.018 | 12.101 | 23.030 | 23.129 | program |
| [B10](../../results/comparison/six/qwen.jsonl#L95-L97) | 16.954 | 17.030 | 20.487 | 20.577 | program |
| [B11](../../results/comparison/six/qwen.jsonl#L463-L471) | 16.371 | 16.435 | 17.963 | 18.067 | program |
| [B12](../../results/comparison/six/qwen.jsonl#L345-L347) | 10.797 | 10.862 | 20.345 | 20.451 | program |
| [B13](../../results/comparison/six/qwen.jsonl#L3-L5) | 16.128 | 16.196 | 18.545 | 18.644 | program |
| [B14](../../results/comparison/six/qwen.jsonl#L379-L381) | 14.128 | 14.220 | 18.336 | 18.435 | program |
| [B15](../../results/comparison/six/qwen.jsonl#L153-L155) | 15.854 | 15.923 | 20.843 | 미측정 | program |
| [B16](../../results/comparison/six/qwen.jsonl#L295-L297) | 22.821 | 22.903 | 23.574 | — | program |
| [B17](../../results/comparison/six/qwen.jsonl#L303-L305) | 17.843 | 17.985 | 23.686 | 미측정 | program |
| [B18](../../results/comparison/six/qwen.jsonl#L195-L197) | 15.350 | 15.420 | 15.729 | 15.869 | program |
| [B19](../../results/comparison/six/qwen.jsonl#L479-L481) | 18.658 | — | 25.502 | — | — |
| [B20](../../results/comparison/six/qwen.jsonl#L113-L121) | 21.414 | 21.487 | 23.994 | 24.116 | program |
| [B21](../../results/comparison/six/qwen.jsonl#L253-L255) | 14.018 | 14.079 | 22.632 | 22.710 | program |
| [B22](../../results/comparison/six/qwen.jsonl#L395-L397) | 20.461 | 20.570 | 19.960 | 20.074 | OpenUI |
| [B23](../../results/comparison/six/qwen.jsonl#L129-L131) | 19.307 | 19.381 | 23.270 | 23.356 | program |
| [B24](../../results/comparison/six/qwen.jsonl#L13-L21) | 21.160 | 21.233 | 28.532 | 28.624 | program |

## 입력 세 개 · 24문항

| 상대 | program 먼저 | 상대 먼저 | 어느 쪽도 충족 안 함 | 명칭 완화 후 상대 먼저 |
| --- | ---: | ---: | ---: | ---: |
| OpenUI Lang | 15 | 1 | 8 | 1 |
| Daero outline | 1 | 11 | 12 | 11 |
| Daero compact | 0 | 12 | 12 | 12 |

| 형식 | 최종 통과 | 12개 성공까지 (초) | 18개 성공까지 (초) |
| --- | ---: | ---: | ---: |
| Daero program | 17 | 24.118 | — |
| OpenUI Lang | 15 | 28.821–30.691 | — |
| Daero outline | 11 | — | — |
| Daero compact | 12 | 22.447 | — |

| 구분 | 문항 | program 먼저 | OpenUI 먼저 | 공통 통과 | 공통 중 program이 빠름 | 차이 중앙값 (초) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 전체 | 24 | 15 | 1 | 12 | 11 | 5.005–5.651 |
| 작성자 C | 12 | 6 | 1 | 6 | 5 | 4.157 |
| 작성자 D | 12 | 9 | 0 | 6 | 6 | 5.651–7.559 |
| Daero program 선실행 | 18 | 10 | 1 | 8 | 7 | 5.651 |
| OpenUI Lang 선실행 | 6 | 5 | 0 | 4 | 4 | 3.439–4.970 |

| 요청 | program 생성 | program 조작 | OpenUI 생성 | OpenUI 조작 | 상대 생성보다 먼저 |
| --- | ---: | ---: | ---: | ---: | ---: |
| [C01](../../results/comparison/transfer/three.jsonl#L163-L165) | 21.997 | 22.058 | 26.609 | 26.685 | program |
| [C02](../../results/comparison/transfer/three.jsonl#L43-L49) | 22.121 | 22.258 | 25.816 | 25.945 | program |
| [C03](../../results/comparison/transfer/three.jsonl#L119-L121) | 20.358 | 20.441 | 23.242 | — | program |
| [C04](../../results/comparison/transfer/three.jsonl#L61-L63) | 24.006 | 24.118 | 23.528 | 23.620 | OpenUI |
| [C05](../../results/comparison/transfer/three.jsonl#L183-L185) | 19.927 | 19.998 | 23.562 | 23.647 | program |
| [C06](../../results/comparison/transfer/three.jsonl#L99-L101) | 19.635 | — | 21.260 | 21.346 | — |
| [C07](../../results/comparison/transfer/three.jsonl#L67-L69) | 19.509 | — | 24.919 | 25.020 | — |
| [C08](../../results/comparison/transfer/three.jsonl#L11-L17) | 22.464 | 22.568 | 28.568 | 28.821 | program |
| [C09](../../results/comparison/transfer/three.jsonl#L55-L57) | 30.396 | 30.458 | 29.672 | — | — |
| [C10](../../results/comparison/transfer/three.jsonl#L125-L127) | 19.745 | 19.818 | 25.820 | 25.902 | program |
| [C11](../../results/comparison/transfer/three.jsonl#L171-L177) | 22.199 | — | 29.862 | — | — |
| [C12](../../results/comparison/transfer/three.jsonl#L29-L31) | 25.267 | — | 28.958 | 29.071 | — |
| [D01](../../results/comparison/transfer/three.jsonl#L189-L191) | 19.076 | 19.143 | 24.436 | 24.526 | program |
| [D02](../../results/comparison/transfer/three.jsonl#L139-L145) | 18.235 | 18.315 | 20.151 | — | program |
| [D03](../../results/comparison/transfer/three.jsonl#L35-L37) | 19.614 | 19.696 | 25.532 | 25.616 | program |
| [D04](../../results/comparison/transfer/three.jsonl#L87-L89) | 31.341 | 31.418 | 40.509 | 40.618 | program |
| [D05](../../results/comparison/transfer/three.jsonl#L75-L81) | 22.828 | 22.897 | 25.409 | 미측정 | program |
| [D06](../../results/comparison/transfer/three.jsonl#L151-L153) | 21.652 | — | 25.456 | — | — |
| [D07](../../results/comparison/transfer/three.jsonl#L107-L113) | 27.424 | 27.500 | 30.570 | 30.691 | program |
| [D08](../../results/comparison/transfer/three.jsonl#L23-L25) | 22.466 | — | 31.415 | — | — |
| [D09](../../results/comparison/transfer/three.jsonl#L157-L159) | 24.589 | 24.672 | 24.833 | — | program |
| [D10](../../results/comparison/transfer/three.jsonl#L93-L95) | 21.098 | 21.173 | 28.247 | 미측정 | program |
| [D11](../../results/comparison/transfer/three.jsonl#L131-L133) | 17.060 | — | 22.824 | — | — |
| [D12](../../results/comparison/transfer/three.jsonl#L3-L5) | 24.032 | 24.130 | 36.139 | — | program |
