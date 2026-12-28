# 수식 일치와 실제 앱 통과

[설명과 한계](README.md) · [모든 계산식](expressions.json) · [검사 코드](check.py)

실행한 원문에 대해서만 표시 식을 추출했다. 처음 문법 검사에서 제외된 답은 식을 확인할 수 없는 건으로 남긴다. 맨 오른쪽은 별도 재실행에서 명칭의 특수문자를 허용해 추가 확인한 건수다. 앞의 열에 더하지 않았다.

## 입력 2개

| 형식 | 전체 | 원래 실행 | 미확인 | 식 일치 | 앱 통과 | 식만 일치 | 추가 식 일치 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Daero program | 48 | 48 | 0 | 46 | 42 | 4 | 0 |
| OpenUI Lang | 48 | 44 | 4 | 42 | 40 | 2 | 4 |
| json-render | 48 | 35 | 13 | 26 | 26 | 0 | 0 |
| A2UI Lit | 48 | 40 | 8 | 31 | 28 | 3 | 0 |
| Daero outline | 48 | 46 | 2 | 43 | 37 | 6 | 0 |

## 입력 3개

| 형식 | 전체 | 원래 실행 | 미확인 | 식 일치 | 앱 통과 | 식만 일치 | 추가 식 일치 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Daero program | 24 | 24 | 0 | 17 | 17 | 0 | 0 |
| OpenUI Lang | 24 | 22 | 2 | 17 | 13 | 4 | 2 |
| Daero outline | 24 | 18 | 6 | 13 | 11 | 2 | 0 |
| Daero compact | 24 | 22 | 2 | 13 | 12 | 1 | 0 |

## 수식은 맞았으나 앱이 실패한 22건

변수 순서는 실제 화면의 입력 순서다. 원문에서 공백을 제거하고 입력 참조를 순서대로 a, b, c로 표시했다. 수식 일치는 두 식 모두 정의된 범위에서만 의미가 있다.

| 원문 | 형식 | 첫 실패 | 기준 수식 | 복원한 수식 |
| --- | ---: | ---: | ---: | ---: |
| [A16](../../results/comparison/six/qwen.jsonl#L87) | Daero program | 초기값 | `b/a` | `b/a` |
| [A11](../../results/comparison/six/qwen.jsonl#L145) | Daero program | 순서 | `a*b` | `a*b` |
| [A10](../../results/comparison/six/qwen.jsonl#L403) | Daero program | 입력명 | `a*b` | `a*b` |
| [A07](../../results/comparison/six/qwen.jsonl#L453) | Daero program | 입력명 | `a-b` | `a-b` |
| [B04](../../results/comparison/six/qwen.jsonl#L63) | OpenUI Lang | 초기값 | `a+b` | `a+b` |
| [B16](../../results/comparison/six/qwen.jsonl#L297) | OpenUI Lang | 입력명 | `a/b` | `(a/b)` |
| [B01](../../results/comparison/six/qwen.jsonl#L209) | A2UI Lit | 결과명 | `a+b` | `(a+b)` |
| [B16](../../results/comparison/six/qwen.jsonl#L301) | A2UI Lit | 입력명 | `a/b` | `(a/b)` |
| [A07](../../results/comparison/six/qwen.jsonl#L459) | A2UI Lit | 입력명 | `a-b` | `(a-b)` |
| [A01](../../results/comparison/six/qwen.jsonl#L169) | Daero outline | 입력명 | `a+b` | `a+b` |
| [A03](../../results/comparison/six/qwen.jsonl#L285) | Daero outline | 결과명 | `a+b` | `a+b` |
| [B06](../../results/comparison/six/qwen.jsonl#L385) | Daero outline | 결과명 | `b-a` | `b-a` |
| [A10](../../results/comparison/six/qwen.jsonl#L411) | Daero outline | 입력명 | `a*b` | `a*b` |
| [A15](../../results/comparison/six/qwen.jsonl#L427) | Daero outline | 입력명 | `a/b` | `a/b` |
| [A07](../../results/comparison/six/qwen.jsonl#L461) | Daero outline | 입력명 | `a-b` | `a-b` |
| [C09](../../results/comparison/transfer/three.jsonl#L57) | OpenUI Lang | 초기값 | `(a+b)*(1-c/100)` | `(a+b)*(1-c/100)` |
| [C03](../../results/comparison/transfer/three.jsonl#L121) | OpenUI Lang | 명칭 | `(a+b)/c` | `(a+b)/c` |
| [D02](../../results/comparison/transfer/three.jsonl#L139) | OpenUI Lang | 명칭 | `a+b*c` | `a+b*c` |
| [D09](../../results/comparison/transfer/three.jsonl#L159) | OpenUI Lang | 초기값 | `a*b*(1-c/100)` | `(a*b*(1-c/100))` |
| [C10](../../results/comparison/transfer/three.jsonl#L129) | Daero outline | 명칭 | `a*b/60/c*100` | `(a*b/60)/c*100` |
| [D02](../../results/comparison/transfer/three.jsonl#L141) | Daero outline | 명칭 | `a+b*c` | `a+b*c` |
| [D02](../../results/comparison/transfer/three.jsonl#L143) | Daero compact | 명칭 | `a+b*c` | `(a+(b*c))` |
