# 예시 숫자에서만 우연히 맞은 계산식이 있었나

[English](#english) · [형식별 결과와 실패 원문](TABLES.md) · [식 305개](expressions.json) · [검사 코드](check.py) · [두 입력 실험](../six/README.md) · [세 입력 실험](../transfer/README.md)

**처음 통과한 226건에서 그런 반례를 찾지 못했다.** 두 실험의 Qwen 응답 336개 중 처음 문법 검사를 통과해 실행한 299개와 명칭 문자 제한을 넓혀 원문 그대로 실행한 OpenUI 6개를 사후에 분석했다. 나머지 31개는 미확인이다. 새로 생성한 답은 없으며 최초 점수와 측정 시간은 그대로다.

| 시험 | 비교 대상 | 처음 통과 | 명칭 기호 허용 후 통과 | 같은 조건에서 식 일치 |
| --- | --- | ---: | ---: | ---: |
| 입력 두 개 | Daero program | 42/48 | 42/48 | 46/48 |
| 입력 두 개 | OpenUI Lang | 40/48 | 44/48 | 46/48 |
| 입력 세 개 | Daero program | 17/24 | 17/24 | 17/24 |
| 입력 세 개 | OpenUI Lang | 13/24 | 15/24 | 19/24 |

기호 허용은 OpenUI에서 표시 이름에 들어간 단위와 문장부호 6건에만 해당한다. 두 형식의 수식 일치 건수가 같은 첫 시험에서도 실제로 쓸 수 있는 앱의 수는 다르다. [전체 형식 표](TABLES.md)에는 다른 세 형식과 미확인 수를 함께 적었다.

- **232건**이 실제 앱 검사와 수식 일치를 모두 만족했다. 두 입력 173건, 세 입력 53건에 별도 재실행 6건을 포함한 수다.
- **22건**은 수식이 맞고 앱 검사에서 탈락했다. 19건은 이름 또는 순서에서, 3건은 초기값에서 처음 실패했다. [A16 원문](../../results/comparison/six/qwen.jsonl#L87)에서 Daero는 인원수로 숙박비를 나누는 올바른 식을 썼으나 숙박비 초기값으로 100만을 넣었다. 첫 입력을 9로 바꾼 뒤에도 `1/9` 대신 `1000000/9`가 나왔다. [개별 원문 링크](TABLES.md#수식은-맞았으나-앱이-실패한-22건)로 확인할 수 있다.
- **51건**은 식 자체가 달랐다. 예를 들어 [세 입력 실험의 C04](../../results/comparison/transfer/three.jsonl#L59)에서 `(a-b)*c`와 `a-b*c`는 모든 입력에서 같은 결과를 내지 않는다.

## 무엇을 검증했나

1. 원문과 파일 해시를 대조하고 [실험 당시의 형식별 검사기와 컴파일러](lower.mjs)를 사용한다. 원래 거절된 답은 별도 브라우저 관측이 있는 여섯 건만 대상으로 삼는다.
2. 표시 순서대로 입력을 a, b, c라고 부른다. 이름을 보고 순서를 고쳐 주지 않는다. Daero는 컴파일된 출력 식, OpenUI는 Field와 Result의 참조, json-render와 A2UI는 화면 자식 순서와 상태 경로, 연산 트리를 읽는다.
3. 복원한 식의 수치를 각 실행기의 관측값과 대조한다. 초기 결과, 첫 변경 직후와 두 프레임 뒤, 네 입력 조합, 마지막 값 유지, 개별 입력 변경을 포함한다. 입력 두 개면 10개, 세 개면 11개로 **3,138개** 모두 원래 절대 오차 허용치 0.001 이내다. 첫 변경은 실제로 남아 있던 다른 칸의 값을 유지한다.
4. [독립 산술 검사](rational.py)에서 소수를 정확한 분수로 읽고 각 식을 두 다항식의 비로 펼친다. 두 식 `P/Q`와 `R/S`에 대해 `P×S`와 `R×Q`의 항별 계수가 모두 같은지 확인한다. [대조 시험](test_identity.py)에는 기존 입력 지점에서만 맞고 다른 값에서는 틀리는 식도 포함했다.

이 검사는 **두 식이 모두 정의된 수학적 범위**에서 사칙연산의 일치를 본다. 예를 들어 `a/(a/b)`는 공통 범위에서는 `b`와 같지만 0을 넣었을 때 동작은 달라질 수 있다. 모든 입력에서 브라우저의 반올림, 오버플로, 영분모나 오류 처리까지 같다는 뜻은 아니다. 문장의 해석, 라벨의 품질, 모델의 학습 자료 노출 여부도 검증하지 않는다.

## English

The post hoc audit covered 299 originally rendered replies and six OpenUI replies rendered unchanged after widening the caption alphabet. It excludes the 31 other replies with no runtime observation. We recovered expressions in displayed field order, checked 3,138 stored numbers to within 0.001 and compared rational functions by exact polynomial cross-multiplication. The test uses only the declared arithmetic subset, with no evaluation of model code.

All 226 original passes and six supplemental passes agreed with the answer function wherever both expressions are defined. Another 22 had equivalent arithmetic and failed on labels, order or initial values. The remaining 51 analyzed replies had a different equation. Including the caption replays, program and OpenUI each had 46 equivalent expressions out of 48 on two-input tasks. On the three-input tasks the counts were 17/24 and 19/24 respectively. Equation identity on the common domain cannot certify every floating-point result, undefined input, display label or interpretation of a request. These checks leave the original scores and timings intact.

From the root, use Python 3.12 with assertions enabled and Node 24. No model weights, third-party packages or browser are required.

```bash
python3 research/comparison/equivalence/test_identity.py
python3 research/comparison/equivalence/tables.py --check
```

Run `python3 research/comparison/equivalence/check.py` to emit the entire archive as JSON. [Review the tables](TABLES.md) or [verify both complete experiments](../six/REPRODUCE.md).
