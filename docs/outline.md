# One sentence, one editable program

[한국어](#한국어) · [VM reference](program.md) · [SDK](sdk.md)

An **outline** describes data and operations. Field names and formulas belong to the generated app. The compiler produces an ordinary, inspectable Daero program. A host can generate an outline from speech, ask another model to write one, or supply its own. The person making the request does not need this syntax.

```js
import { compileOutline, createMachine } from 'realtime-genapp'

const source = compileOutline(
  'Bed SampleDay@ Yield# Size# | require Size>0 | let Density=Yield/Size | unique Bed SampleDay | by Bed | mean Density | desc Density',
  'Garden plots'
)
if (!source) throw new Error('The outline is not valid')
const garden = createMachine(source)
garden.set('Bed', 'A')
garden.set('SampleDay', '2030-06-02')
garden.set('Yield', 18)
garden.set('Size', 4)
garden.press(garden.view.find((p) => p.kind === 'button').id)
console.log(garden.view.find((p) => p.kind === 'table').value)
```

Each row has a bed, date, harvest and area. The example disallows two observations for one bed on one date. A different bed can have an observation on the same date. The reported quantity is the mean of the per-observation densities. Pooling all harvests before dividing by total area would answer a different question.

A data outline has a field list followed by zero or more single-pipe clauses. Bare names are required text. Append `?` for optional text, `#` for a number (optionally followed by a decimal initial value), `@` for a calendar date and `~` for a time. A timestamp marked `@?` or `~?` may be empty. It cannot be a sort, group or uniqueness key. The compiler adds controls, guards, row storage, edits, aggregation and ordering as needed. It supplies Korean action labels even when identifiers are English. To localize the result, keep the identifiers and customize the display labels in the compiled program.

| Operation | Meaning |
| --- | --- |
| `Body*`, `done Chosen` | Require a multiline text entry, or label the reversible per-item action. Adding a record clears its paragraph editor. Undo restores it. |
| `Flag!`, `only Flag1 Flag2` | Capture a checkbox and require every named flag to be true when selecting records. All writes stay in history. |
| `where Mass >= Threshold 5` | Filter before grouping on a raw numeric field with an editable default. Supports `=`, `<`, `<=`, `>`, `>=`. Text supports equality, e.g. `where Material = Selected glass`. Use up to three distinct fields with separate parameter names. All conditions must hold. Changing the filter preserves history. |
| `during Date week Reference` | Select a day, Monday-based week, calendar month or year before aggregating. The separate reference date is editable. |
| `require test`, `let name=expr` | Check a predicate of input fields, or derive a numeric column from the fields and earlier derived columns. |
| `show name=expr` | Calculate immediately, without appending records. Can use guards, calculations and notes. |
| `unique a b`, `by a b` | Prevent duplicate keys on insertion, or group rows by a tuple for reductions. |
| `sum x`, `mean x`, `min x`, `max x`, `delta x`, `count` | Reduce all rows or each group. Delta uses the last two entries in insertion order. |
| `repeats` | Requires `by`. Count entries after the first in each group. Use `desc repeats` to find repeated observations. This preserves duplicates. |
| `by x \| cover y` | Count the distinct required text values of y in each group x. Indicates whether all recorded participants share the value. With fewer than two participants, it shows a pending comparison. No other metric is allowed alongside this one. |
| `earliest Day`, `latest Day` | Take the first or last calendar date from a required date field in each group or the full journal. Sorting uses calendar order. |
| `asc a b`, `desc x` | Order rows by number, date or time, or order groups by an unambiguous metric. |
| `le x Cap=500`, `gt x Floor=1` | Filter the result by an editable numeric threshold. Also supports `lt` and `ge`. |
| `remain Budget=70` | Show an editable budget less a single ungrouped sum. |
| `done`, `signed Amount` | Add reversible completion to unaggregated records, or record additions and withdrawals with a quantity guard. |
| `roster Person`, `center` | Include non-payers and compute integral equal shares. Requires grouping by that person and summing a single payment field. |
| `note text` | Display a short explanation of an assumption. |

Maximums include 2,048 UTF-16 units on one line, 24 pipe-separated parts, ten inputs, twelve columns including derived values, eight grouping keys, four sort keys in a single direction, 48 units per note and 256 rows. The compiled program must also fit the [VM limits](program.md). A valid program can still fail at run time on an invalid operation, exhausted work budget or incompatible value. All state writes in one action are atomic. The compiler rejects unknown names, leading underscores, ambiguous aggregate sorts and incompatible operations. Inspect the meaning independently of validity.

## 한국어

입력창이 몇 개 필요한지, 어느 항목이 중복을 가르는지, 어떤 값을 계산할지를 생성기가 정한다. 짧은 명세인 `outline`은 모델과 실행기 사이에서만 사용한다. 아래 첫 줄은 식품의 기한을 관리하고, 둘째 줄은 같은 연산을 다른 이름의 데이터에 적용한다.

```text
식품 소비기한@ | asc 소비기한 | done
장비 점검일@ 관리자 | asc 점검일 | done
```

첫 칸은 항목을 선언하고 이후의 `|`는 연산을 구분한다. 한 줄에서 쓸 이름은 중복 없이 지정한다. 한글을 쓸 수 있고 밑줄은 화면에서 띄어쓰기로 나타난다. 아래 기호는 앱의 이름이나 업종을 지정하지 않는다.

| 쓰는 방법 | 역할 |
| --- | --- |
| `이름`, `메모?` | 필수 문자열과 선택 문자열 |
| `무게#`, `높이#12` | 숫자와 예시 초깃값 |
| `시행일@`, `시작~` | 달력 날짜와 시각. 저장 형식은 `YYYY-MM-DD`, `HH:mm` |
| `기록일@?`, `관찰시각~?` | 비워 둘 수 있는 날짜와 시각. 정렬, 그룹, 중복 키로는 쓸 수 없다. |
| `require 너비>0` | 저장이나 계산 전에 확인할 조건 |
| `let 면적=너비*높이` | 한 행에서 계산하는 파생값 |
| `show 면적=너비*높이` | 행을 쌓지 않는 실시간 계산 |
| `combine 효율=거리/연료` | 그룹 안에서 집계한 두 값의 계산. 한 번에 연산자 하나를 쓰며 `+`, `-`, `*`, `/`를 허용한다. 나눗셈에는 백분율 표시용 `*100`을 붙일 수 있다. |
| `meanRatio 효율=거리/연료` | 두 열을 각각 합산한 결과 옆에 기록별 비율의 산술평균을 함께 표시한다. |
| `unique 장소 시행일` | 두 값이 모두 같은 기록의 중복 방지 |
| `by 지점 상품` | 지정한 값들의 조합이 같은 행을 묶기 |
| `sum 양`, `mean 길이`, `min 시간`, `max 점수`, `count` | 전체 또는 그룹 단위 집계 |
| `repeats` | `by`로 묶은 그룹별로 첫 기록을 제외한 반복 횟수. `desc repeats`로 정렬할 수 있으며 중복된 행도 남깁니다. |
| `by 날짜 \| cover 이름` | 날짜별로 서로 다른 사람 수를 세고 등록 인원 전체가 가능한 날 표시 |
| `delta 시도값` | 직전 값과의 차이 |
| `asc 기한`, `desc 점수` | 오름차순과 내림차순 |
| `le 비용 예산=50000`, `lt 재고 기준=3` | 바꿀 수 있는 상한 이하, 기준 미만의 행을 선별 |
| `remain 한도=45000` | 전체 합계를 뺀 잔액 표시 |
| `note 같은 날짜는 한 번만 입력하세요.` | 가정이나 사용 방법 표시 |
| `done` | 정렬된 행을 개별 완료하고 다시 복원 |
| `본문*`, `done 선택` | 줄바꿈을 유지하는 입력칸과 상태를 나타내는 동작 이름. 한 번에 최대 512 UTF-16 단위 |
| `가능!`, `only 가능 확정` | 체크한 사실을 저장하고 표시된 조건을 전부 만족하는 행만 계산 |
| `where 무게 >= 기준 5` | 집계 전에 원본 행을 거릅니다. 숫자는 `=`, `<`, `<=`, `>`, `>=`로 비교하며 문자는 `where 재질 = 선택 유리`처럼 일치 여부를 확인합니다. 서로 다른 열에 조건을 세 개까지 지정할 수 있습니다. 모든 조건을 만족한 행만 계산하며 기준을 바꿔도 기록은 남습니다. |
| `during 날짜 week 기준일` | 기준일과 같은 달력 기간의 행을 고른 뒤 집계. `day`, `week`(월요일부터), `month`, `year` 지원 |
| `signed 양` | 같은 수량을 입고와 사용에 연결 |
| `roster 사람`, `center` | 별도 참여자를 포함하고 균등 분담액과 낸 금액의 차이를 계산 |

입력 날짜는 사용자가 고른 달력 날짜다. `dayNumber`는 연속된 달력 일수, `minuteNumber`는 자정부터의 분 수를 계산한다. 예를 들어 `clockText(minuteNumber(시작)+소요_분)`은 자정을 지나도 올바른 시각을 돌려준다. `floor((minuteNumber(시작)+소요_분)/1440)`으로 날짜가 며칠 바뀌는지 구한다. 빈 날짜나 시각을 계산하는 식은 미리 조건을 확인해야 한다. 타임존, 백그라운드 시계, 휴대전화 알람에는 접근하지 않는다.

### 기록을 쌓고 상태를 나누기

```text
작성일@? 본문* | let 글자수=len(trim(본문)) | sum 글자수
회원 | done 납부
```

문단을 추가하면 본문 칸만 비우고 나머지 항목은 유지한다. 글자 수는 양 끝의 공백을 제외한 UTF-16 단위로 세며 이모지 하나가 두 단위 이상일 수 있다. `done` 뒤에는 이 상태로 바꿀 동작 이름을 한 단어로 붙일 수 있다. 완료된 항목도 명단에 남아 다시 누르면 진행 중으로 돌아간다. 표시는 사용자가 입력한 사실이며 외부에 돈을 보내거나 다른 기기로 상태를 보내지 않는다.

### 기준일에 따라 기록을 골라 보기

```text
날짜@ 내역? 비용# | during 날짜 week 기준일 | sum 비용
점검일@ 설비 가동가능! 검수완료! 수량# | only 가동가능 검수완료 | during 점검일 month 기준일 | by 설비 | sum 수량 | desc 수량
```

기준일의 **오늘**을 누르면 이번 주 또는 이번 달을 볼 수 있다. 날짜를 고르기 전에는 기간을 추정하지 않는다. 조건을 만족하지 않는 기록도 아래의 원본 목록에 보존한다. 같은 날 두 번 입력할 수 없다는 제약은 보이지 않는 행에도 적용된다. `only`와 `during`은 완료 처리, 입출고, 잔액과 정산에는 함께 쓰지 않는다.

### 같은 연산으로 다른 문제 풀기

아래 두 앱은 하나의 연산을 서로 다른 열에 적용한다. 장소와 품목을 비교할 수도 있고 참여자와 시각을 비교할 수도 있다.

```text
공방 도구 | unique 공방 도구 | by 도구 | cover 공방 | desc 공방
이름 날짜@ 시각~ | unique 이름 날짜 시각 | by 날짜 시각 | cover 이름 | desc 이름
```

공통 여부를 따질 때는 **한 번이라도 기록에 등장한 사람이나 장소만** 센다. 새 참여자를 더하거나 한 사람의 마지막 기록을 지우면 비교 대상 자체가 바뀐다. 대상이 하나뿐이면 비교를 보류한다. 날짜와 시각은 정확히 같을 때 묶인다. 시작 시각이 다른 두 구간의 겹치는 길이는 구하지 않는다.

### 문장에서 계산을 이어 붙이기

“현장별로 매출과 후원금을 더하고 경비를 뺀 뒤 참여자 수로 나눈 값의 합계가 가장 큰 곳은?”이라고 물어보자. 먼저 한 기록의 값을 계산하고, 그 결과를 현장별로 합산한다.

```text
현장 매출# 후원금# 경비# 참여자수# | require 참여자수>0 | let 계산값=((매출+후원금)-경비)/참여자수 | by 현장 | sum 계산값 | desc 계산값
```

여기서 “합계”를 “평균”으로 바꾸면 `mean 계산값`이 된다. 여러 기록의 분모를 합산한 뒤 나누면 다른 결과가 나올 수 있다. ‘평균이 24 미만’처럼 **집계한 값에** 상한을 두면 `lt 계산값 상한=24`를 추가한다. 상한을 바꿔도 숨겨진 행은 사라지지 않는다.

[한국어 해석기](../public/columns.js)는 조사와 동사를 보고 식의 피연산자와 순서를 찾는다. 짧은 이름과 순서가 분명한 계산 최대 네 단계를 지원한다. ‘대비’는 뒤의 값을 앞의 값으로 나누고 ‘차이’는 절댓값을 구한다. ‘총합의 비율’, 복잡한 수식 또는 필터를 적용하는 단계가 모호한 요청은 잘못 해석하거나 거절할 수 있다. [동작 검사](../tests/derived.test.js)에서 중복, 동점, 기준 변경과 빈 결과를 확인할 수 있다.

### 합친 뒤 나눌지, 나눈 뒤 평균을 낼지

“노선별로 연료 합계 대비 거리 합계가 가장 긴 곳은?”이라고 물으면 두 합계를 구한 뒤 나눈다.

```text
노선 연료# 거리# | by 노선 | sum 연료 | sum 거리 | combine 단위당_값=거리/연료 | desc 단위당_값
```

| 노선 | 기록한 연료와 거리 | 총거리 ÷ 총연료 | 운행별 비율의 평균 |
| --- | --- | ---: | ---: |
| 북쪽 | 1과 20, 9와 18 | 3.8 | 11 |
| 남쪽 | 2와 12 | 6 | 6 |

처음에는 남쪽이 위에 있다. “기록별 비율의 평균을 보여 줘”라고 하면 `combine`이 `meanRatio`로 바뀌고 북쪽이 위로 올라온다. “합계끼리 나눠 줘”로 돌아갈 수 있다. 두 계산 모두 기존 기록을 보존한다. 합계의 분모가 0인 그룹은 첫 계산에서 빠진다. 두 번째 계산의 평균에서는 분모가 0인 기록만 빠진다. 이때 원래의 두 합계와 입력 기록은 그대로 표시하고 화면에 제외 안내를 띄운다. 모든 분모가 0이면 그 그룹의 평균은 표시하지 않는다.

“온실별로 심은 씨앗 중 싹이 난 비율이 가장 높은 곳은?”처럼 대상과 그중 관찰한 결과만 말해도 된다. 이 경우 전체 수는 양의 정수, 해당하는 수는 0부터 전체 수까지의 정수로 제한한다. 전체 10개 중 3개에 해당하면 30%로 계산한다.

두 연산 모두 `by`가 필요하고, 하나의 명세에서 둘 중 하나를 한 번 쓸 수 있다. `combine`이 참조하는 이름은 각각 한 가지 수치 집계를 가리켜야 한다. 예를 들어 한 열에 합계와 평균을 동시에 구했다면 그 열 이름만으로 값을 고를 수 없다. `meanRatio`는 두 열에 각각 `sum`이 있어야 한다. 결과로 만든 열은 다른 열처럼 정렬과 한도 적용에 사용할 수 있다.

### 같은 측정값을 여러 방식으로 비교하기

“온실별로 습도가 가장 일정한 곳을 찾고 싶어”에 대한 해석이다.

```text
온실 습도# | by 온실 | count | min 습도 | max 습도 | combine 변동폭=max:습도-min:습도 | ge count 최소_기록수=2 | asc 변동폭
```

습도가 45, 49인 온실의 변동폭은 4이고 62, 62인 온실은 0이다. 한 번만 관측하면 차이가 늘 0이 되므로 기본적으로 두 번부터 비교한다. 최소 기록수를 바꾸거나 기록을 추가하면 순위를 다시 계산한다. 같은 값은 처음 기록한 순서를 유지한다. 여기서 일정함은 측정 범위로 해석한다. 극단값에 민감하므로 이 가정을 화면에 표시한다.

“측정반마다 염도의 최저와 최고, 평균을 비교하고 싶어” 뒤에 “평균이 높은 순으로 보여 줘”라고 말할 수도 있다.

```text
측정반 염도# | by 측정반 | min 염도 | max 염도 | mean 염도 | desc mean:염도
```

한 열의 집계 결과가 여럿이면 `집계:열`로 하나를 지목한다. 이미 구한 결과만 `combine`, 정렬, 필터에서 참조할 수 있다. 예를 들어 `ge min:염도 하한=2`는 최저 염도만 검사한다. 이때 `desc 염도`는 모호하므로 거절한다. `meanRatio`에는 개별 기록에서 읽을 원래의 두 열 이름을 쓴다.

With more than one reduction on a column, address an output by its reducer and column name. For example, `site reading# | by site | min reading | max reading | combine span=max:reading-min:reading | asc span` ranks grouped ranges. Both operands must resolve to distinct numeric summaries. Sorts and thresholds also accept qualified references. A follow-up that names one reducer requires a unique match in the existing table.

### 두 곳에 같은 단위가 나오는 경우

“3분에 8루미를 만들면 2시간 동안 몇 루미일까?”에서는 ‘루미’의 사전적 의미를 알 필요가 없다. [단위 해석기](../public/observed-rates.js)는 처음 제시된 양과 묻는 양에서 ‘루미’가 반복되는지 확인한다. 조사 ‘에’로 기준 시간을 구별하고 1시간을 60분으로 바꾼다.

```text
기준_수량_루미#8 기준_시간_분#3 작업_시간_h#2 | require 기준_수량_루미>=0&&작업_시간_h>=0&&기준_시간_분>0 | show 총량_루미=기준_수량_루미*작업_시간_h*60/기준_시간_분 | note 같은 단위로 일정한 속도를 가정해요. 소수 부분도 포함해요.
```

처음에는 320이고 기준 시간을 4분으로 고치면 240이다. 기준 시간이 0이면 계산하지 않는다. “시속 50km로 2시간 30분”은 시간과 분을 따로 고칠 수 있다. “3분에 7장씩”처럼 완성한 개수를 구할 때에는 마지막에 한 번만 버린다. 모르는 단위의 수량은 소수까지 표시한다. 측정 속도가 달라지거나 휴식 시간이 끼어 있으면 이 계산을 사용하지 않는다. 말에 없는 단위 변환을 추측하지 않는다.

## 안전성과 범위

- `compileOutline(text, title?)`은 실행 가능한 전체 소스나 `null`을 반환한다. 정해진 입력 타입과 맞지 않는 정렬, 알 수 없는 변수, 중복 선언, 길이 초과처럼 성립하지 않는 조합은 거절한다.
- 결과는 기존의 [제한된 표현식 실행기](program.md)에서 작동한다. 직접 만든 식도 같은 연산 횟수, 문자열, 배열 크기와 중첩 제한을 받는다. 네트워크, HTML, 외부 함수를 호출할 수 없다.
- 저장하는 것은 이 화면에서 조작하는 상태다. 다른 사람의 기기와 동기화하지 않는다. 가족이 함께 쓰려면 같은 화면에서 확인해야 한다. 식품의 안전성이나 의료상의 복용 여부를 판단하지 않는다.
- 알 수 없는 앱을 무조건 생성할 수는 없다. 익숙하지 않은 요청에 대한 추론, 동작을 조합하는 언어, 수동으로 작성한 명세의 실행은 각각 다른 능력이다. [실험 계획](../research/purpose/PROTOCOL.md)은 이를 나누어 측정한다.
