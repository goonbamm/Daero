# Daero 일회 평가를 읽는 법

[결과와 한계](RESULTS.ko.md) · [원문 64개와 판정](TABLES.md) · [세 작성자와 중복 점검](CREATION.ko.md) · [사후 원인 분석](../diagnosis/README.md)

[채점 원칙](PROTOCOL.ko.md) · [실행 순서와 봉인](CAPTURE.md) · [실험 재현](../REPRODUCE.md)

## 역할과 입력

- **독립 작성 A와 B**는 대화 이력을 받지 않고 서로 다른 목적 16개씩을 쓴다. 분야나 앱 종류, 계산 방식, 로컬 지원 범위의 힌트를 주지 않는다. 실제 사람이 폰에 말할 법한 한국어로 목적만 적는다. 단계별 조작 지시는 본문에 넣지 않는다. 빈칸을 채우게 하는 형식도 요청하지 않는다. 별도의 정답표에는 성공에 꼭 필요한 조건과 허용할 다른 해석, 구체적인 입력 행동과 확인할 결과를 쓴다.
- **지정 작성 HX**에는 [학습에서 뺀 연결 8개](../PROTOCOL.ko.md)만 알려 준다. 결합당 서로 다른 맥락 두 개씩을 쓰고 경계, 중복, 동점, 수정과 순서 차이를 검사하는 조작을 만든다. 별도의 지원 밖 16개는 실제 연동이 필수다. 분야와 문구는 작성자가 정한다.
- **두 검토자**는 각자 한 번의 제출물에 대해 제작자와 순위를 모른 채 가능한지 판단한다. 원래 목표와 다른 일을 대신하는 앱은 필수 동작 중 어떤 것이 없는지 짚는다. 실행할 가치가 있는 것을 모두 모아 화면과 코드의 조작 대상을 대응시킨다. 두 검토자는 다른 검토 결과를 받지 않는다.
- **집계**는 실행 가능한 앱, 선택되지 않은 후보, 구체적인 실패를 구분한다. 표본은 에이전트 작성 자료다. 실제 사용자 만족도나 모든 한국어 발화의 정확도로 환산하지 않는다.

## 파일과 역할

| 파일 | 포함 정보 | 확인 방법 |
| --- | --- | --- |
| `frozen.json` | 앱과 기준판의 SHA-256, 학습·개발 검사, 추론·채점·측정 코드 | `python3 -B research/relations/field/freeze.py` |
| `data/{A,B,HX}.json`, `data/goals.json` | 원본과 합친 정답표 | [작성 파일 지문](seal.mjs) 및 [별도 검사](audit.py) |
| `data/requests.json`, `data/intent.json` | 앱에 줄 ID·문장과, 분리한 필수 결과·연결·조작 기준 | ID는 수집과 대응용이며 모델에는 원문만 전달 |
| `data/overlap.json` | 학습과 개발 문장 일치, 가장 가까운 문자 조각 | 동일 문장도 제외하지 않음 |
| `data/order.json`, `data/trace.jsonl.gz` | 세 HTML의 순서와 제출 192회 원본 | [재실행 없는 검증](capture.mjs) |
| `data/controls.json.gz` | 같은 후보의 패킷·소스와 세 진단의 선택 | [순위 대조](controls.mjs) |
| `data/width.json.gz`, `data/legacy-overlap.json` | 두 Transformer의 프로그램, 기존 말뭉치 일치 점검 | [기존 모델의 첫 답](width.py)과 [옛 자료 검사](../../comparison/six/overlap.py) |
| `data/review.jsonl.gz`, `data/key.json.gz` | 중복 제거한 심사 자료, 분리한 대응표 | [중립 ID 생성](mask.mjs) |
| `data/review1.json`, `data/review2.json` | 독립 판단과 사유 | [누락·중복·합의 검사](grade.mjs) |
| `data/bindings.json`, `data/render.json` | 실행기·화면 조작과 결과, 적용할 수 없는 이유 | [실행기](action.mjs)와 [브라우저](render.mjs) |
| `data/score.json` | 개별 판정 근거, 쌍 비교, 시간, 수치, 구조, 통과 여부 | [자동 집계](grade.mjs)와 [독립 재계산](audit.py) |

### 원본 로그에서 결과 검증하기

저장소 루트에서 `npm ci` 후 [전체 검증기](../verify.py)를 실행하면 위 절차를 한 번에 점검한다. 개별 확인은 다음과 같다.

```sh
q=research/relations
f="$q/field"
v="$f/data"
out=$(mktemp -d)
python3 -B "$q/verify.py" --extract "$out"
python3 -B "$f/freeze.py"
gzip -cd "$v/trace.jsonl.gz" > "$out/trace.jsonl"
node "$f/capture.mjs" --verify "$out/release.html" "$out/guarded.html" "$out/Daero-relations-lab.html" "$v/requests.json" "$v/order.json" "$(cat "$v/order.sha256")" "$out/trace.jsonl" "$(cat "$v/trace.sha256")"
node "$f/grade.mjs" "$v" | cmp - "$v/score.json"
python3 -B "$f/audit.py" "$v"
```

제출을 다시 하지 않고도 저장한 결과에서 심사 자료를 다시 만들 수 있다.

```sh
node "$f/mask.mjs" "$v/goals.json" "$v/trace.jsonl.gz" "$v/controls.json.gz" "$out"
gzip -cd "$v/review.jsonl.gz" | cmp - "$out/review.jsonl"
gzip -cd "$v/key.json.gz" | cmp - "$out/key.json"
```

선택된 프로그램의 화면 조작 재생은 Chromium이 필요하다. 새 모델 답을 구하지 않는다. `coverage`의 각 배열은 원래 조작 한 단계와 대응하는 `ui` 검사 번호들이다. 목록과 표의 필수 결과는 `focus`에서 지정하며 `column`은 화면에 보이는 열을 0부터 센 번호다. 판정의 `target.column`은 그 열의 원래 연산 슬롯 번호다.

```sh
node "$f/render.mjs" "$v/review.jsonl.gz" "$v/bindings.json" "$out/again.json"
```

`grade.mjs`는 저장된 앱 코드로 실행기 시험과 연결 변경을 다시 수행하고 브라우저 조작 시점에는 보관한 화면 검사 결과를 읽는다. `audit.py`는 다른 언어로 순서와 ID를 복원하여 두 판단, 화면 및 실행기 증거에서 제품별 합계를 대조한다. 두 도구는 동일하게 수집한 증거를 쓴다. 독립적인 두 차례 제품 시험으로 세지 않는다.
