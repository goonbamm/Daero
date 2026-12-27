# Daero programs

[한국어 실험 노트](generation.md) · [JavaScript SDK](sdk.md) · [Model adapters](model.md)

Daero still reads the original `genlet` code blocks. A program describes its own state, view and transitions. The runtime has no registry of app names. Each event runs a short list of assignments. All displayed values and guards are derived from the resulting state. A program works in a tab, in a standalone HTML file or headlessly in Node.

## Start with a sentence

In the playground, try one line at a time. Press Enter to commit, Shift+Enter for a line break, or Escape to cancel. Each row below starts a separate app.

| Request | What to try |
| --- | --- |
| `Windmill: Start with 42 wind and zero grain. Press Grind to spend 3 wind and add 2 to grain. Show Yield = grain * 8` | Press Grind twice. Yield should be 32. |
| `풍경 만들기: 방울 18개로 시작하고 조립 버튼을 누르면 방울이 4 이상일 때만 방울을 4개 쓰고 작품이 1 늘어. 비용은 작품 곱하기 1350. 방울이 3 이하면 바닥 표시` | 조립을 네 번 눌러 보세요. 방울 2개가 남고 버튼이 꺼집니다. |
| `높이 2, 관측 버튼을 누르면 높이를 기록에 추가하고 기록을 그래프로 보여 줘` | Change the height and record it. Tap a row to remove that observation. |
| `4행 6열 격자에서 같은 행과 열을 3씩 증가해 줘` | One click adds 27. The intersection is counted once. |
| `5 by 5 grid. Toggle diagonals on click` | The center turns on nine cells. |
| `Drop: Enter base and mist. Show gap as the difference of base and mist` | Both numbers update one result. |
| `조명: 크기 3부터 40까지 슬라이더. 중앙에 반지름 크기인 보라색 원을 그려.` | 슬라이더에 따라 원이 커집니다. |
| `Click the canvas to set ax and ay. Draw a red circle at ax ay with radius 6. Draw a blue circle at 100-ax ay with radius 3` | Tap the canvas. Two points reflect across the center line. |
| `이끼 20, 달팽이 3. 밤 버튼을 누르면 이끼가 달팽이의 두 배만큼 줄고 달팽이가 1 늘어.` | 두 번 누르면 이끼가 6, 달팽이가 5입니다. |
| `Press Pulse to change spark from 1 to 3, 3 to 7, 7 to 15` | Past the given examples, the next prediction is 31. |
| `Press Hop to change east and north from 2 and 3 to 3 and 5 to 5 and 8 to 8 and 13 to 13 and 21` | Change the inputs to 7 and 19. Press Hop. The next state is 19 and 26. |
| `폭 2와 높이 3이면 비용 11, 폭 4와 높이 5이면 비용 25, 폭 6과 높이 1이면 비용 11, 폭 2와 높이 7이면 비용 19` | Change the dimensions. The candidate rule is the product plus five. |
| `소리: 울림 버튼을 누르면 모드가 고요에서 잔향, 잔향에서 메아리, 메아리에서 고요로 바뀌어. 멈춤 버튼을 누르면 모드가 잔향에서 고요, 메아리에서 고요로 바뀌어.` | Stop works only from the two specified states. |

The local parser recognizes a limited set of Korean and English sentence forms. It can give a preview from a complete clause while another clause is incomplete. It declines a recognized multi-clause rule with an unconsumed clause at commit. Ambiguous natural language can still be misread. Always inspect the rule and try a boundary case. A [model](model.md) can attempt a more open-ended request.

Edits that name a button can add or replace it. For example, after the bell request say `회수 버튼을 누르면 방울이 4 늘고 작품이 1 줄어`. Try `회수 버튼 지워` to remove it. Give a fresh request a title followed by a colon to signal a new program. Matching titles and identical declarations permit state reuse.

`Enter base and mist` starts each number at 1. A sentence can refer to their sum, product, absolute difference or average. Phrase a Korean calculation as `합산은 재료 곱하기 단가` or `비교는 재료와 재고의 차이`. For drawing, name the two coordinates that a tap should set. Use the names anywhere in subsequent formulas. For example, after the canvas request add `Draw a green line from ax ay to 50 50`. The same coordinates now drive three live marks. The grammar recognizes a subset of each language. Try one sentence at a time.

## Generate a schema and operations

A request such as `냉장고에 있는 음식들이 자꾸 상해서 버리게 돼.` can imply a date, a sort and a reversible completion action. **설계 보기** shows assumptions and the compact [outline](outline.md) when one was generated. **규칙** shows the ordinary executable source. A host can supply an outline programmatically or work directly with the program language below.

## Write the behavior directly

Choose **규칙** to see the source, test it in an isolated preview, and choose **앱에 적용**. A syntax error keeps the last working preview. The preview's test inputs are private to that preview. You can also paste a short multiline program into the main request field.

```genlet
app Test bench
text batch = ""
num pressure = 20
slider limitKpa = 12, 1, 40
state readings = []
button Save if batch != "" => readings = append(readings,[batch,pressure]); batch = ""
let values = map(readings,it[1])
show Mean = mean(values)
show High = count(values,it > limitKpa)
chart History = values
list Remove = map(readings,it[0]+" · "+it[1]) => readings = remove(readings,i)
alert len(values) > 0 && mean(values) > limitKpa => "Inspect this batch"
```

This program creates its own nested records and a live relationship between the threshold, chart, list and warning. No record type needs to be registered with the host.

### Input and state

Write one statement per line. Start with `app Title`. Labels can contain spaces. Variable names have 1–32 Unicode letters, digits or underscores and cannot start with a digit. Reserved names include `it`, `i`, `acc`, `row`, `col`, `px`, `py`, `true`, `false`, `pi`, `if`, `constructor`, `prototype` and `__proto__`. Declare a name once before reading it. There are no comments.

| Statement | Behavior |
| --- | --- |
| `num amount = 3` | Editable number |
| `text sample = ""` | Editable text |
| `paragraph entry = ""` | A multiline field. Like text, up to 512 UTF-16 code units. The SDK exposes `kind: "text"` and `multiline: true`. |
| `date due = ""` | A calendar date in `YYYY-MM-DD` format or empty |
| `time start = "09:30"` | A 24-hour time in `HH:mm` format or empty |
| `check rush = false` | Boolean checkbox |
| `choice size = ["S","M","L"]` | Select one of up to 32 strings, initially the first |
| `slider n = 2, 0, 5, 0.5` | Initial value, lower bound, upper bound and optional UI step |
| `state logbook = []` | Hidden mutable variable, including arrays of records |
| `let total = amount * n` | Read-only derived expression. Recomputed on demand after a write. |

Inputs and state have initialization expressions. A numeric declaration derived from another number gets its initial value once. Use `let` or `show` for a live relationship.

### Views and events

| Statement | Behavior |
| --- | --- |
| `section Heading` | A heading between groups |
| `show Difference = abs(a-b)` | A live result |
| `meter Filled = filled / capacity` | A progress bar. Use values between 0 and 1. |
| `alert a < 0 => "Below zero"` | Visible only when the guard is true |
| `button Trade if a >= 5 => a -= 5; b += 2` | Optional guard and a sequence of writes |
| `list Names = names => names = remove(names,i)` | Tapping a row uses its zero-based `i` and value `it` |
| `table Results = ["Shop","Count"], rows` | A read-only table. Provide 1–12 nonblank header strings as a JSON array, each at most 48 UTF-16 units. Every row needs exactly that many scalar cells. |
| `grid Switches = 4, bits => bits = set(bits,i,1-it)` | Row-major cells with 1–16 columns. Events also receive `row` and `col`. |
| `chart Pressure = values` | Bars scaled by absolute value. Inspect the signed cell label for negative values. |
| `draw Paper = marks => marks = append(marks,["dot",px,py,3,"teal"])` | A 100 by 100 drawing surface with coordinates `px` and `py` |

List, grid and drawing handlers are optional. Button labels must be unique. Each handler can assign to declared mutable names with `=`, `+=`, `-=`, `*=` or `/=`. Statements run left to right. Later expressions see preceding updates. A failed assignment or invalid resulting view rolls back the entire event. A disabled action returns false. Undo stores up to 30 previous successful states. The reset button restores the initial values.

```genlet
app Echo map
state marks = []
slider radius = 4, 1, 9
choice color = ["teal","purple","gold"]
draw Place = marks => marks = append(marks,["dot",px,py,radius,color])
show Points = len(marks)
button Keep newest if len(marks)>0 => marks = [marks[-1]]
button Clear => marks = []
```

The drawing renderer accepts up to 160 shapes in an array. A shape is `["dot",x,y,r,color]`, `["box",x,y,width,height,color]`, `["line",x1,y1,x2,y2,color]` or `["text",x,y,caption,color]`. Use `#RRGGBB` or blue, teal, red, gold, pink, green, purple, gray, white, black, orange. Negative radii and dimensions display as zero. Keyboard activation places a point in the center. Programs cannot set DOM attributes, URLs, fonts or CSS.

### From a question to a table

Try `Which cafe has the shortest average wait time?` in the playground. The planner proposes fields, actions, ranking, ties and a removable history. The smaller program below illustrates the calculations. Record two waits at one cafe and one at another. The first column groups visits and the second sorts averages from low to high.

```text
app Cafe visits
text Cafe = ""
num Minutes = 1
state visits = []
button Record if len(trim(Cafe))>0 && len(visits)<100 => visits = append(visits,[trim(Cafe),Minutes])
let groups = groupBy(visits,1)
let averages = map(groups,[it[0][0],mean(map(it,it[1]))])
table Results = ["Cafe","Average minutes"], orderBy(averages,1,false)
```

`groupBy(rows,width)` returns groups in order of first occurrence. It compares the first 1–8 scalar cells as a tuple, preserving types and input order. `orderBy(rows,column,descending)` returns a stable sorted copy. The column is a zero-based integer and must contain numbers. `descending` must be a boolean. The interpreter checks the shape of every table after each edit or action and rolls back a change that would produce invalid rows.

### Expressions

- Values are finite numbers, strings, booleans and arrays. Use double quotes for strings. `a[i]` indexes an array or string. Negative positions count from the end. A missing read returns an empty string. Writes through `set` and `remove` require an in-range index.
- Operators include `+ - * / % **`, `== != < <= > >=`, `! && ||`, and `test ? yes : no`. Exponentiation associates to the right. Unary signs bind more tightly than exponentiation. Use parentheses for clarity. Conditions short-circuit. Addition can concatenate two arrays or join a string with a scalar.
- Math includes `pi`, `abs`, `min`, `max`, `round(x,digits)`, `floor`, `ceil`, `sqrt`, `pow`, `log`, `exp`, `sin`, `cos`, `tan`, `clamp(x,lo,hi)`. Angles are radians. `fixed(x,digits)` returns text. Rounding accepts 0–8 decimal places. Numeric calculations use JavaScript floating point.
- `dateText(dayNumber("2028-02-28") + 1)` is `"2028-02-29"`. The inverse accepts ordinal integers from 1 through 3,652,059, including years before 0100. Use `floor((dayNumber(날짜)-1)/7)` to group a Monday-based week across calendar years.
- `dayNumber("0001-01-01")` is one. Subtract two day numbers for calendar distance through year and leap-day boundaries. `minuteNumber("09:05")` is 545. They accept valid Gregorian dates between 0001 and 9999 and hours between 00 and 23 respectively. Guard empty fields before computing. Neither function reads the wall clock. Only pressing **오늘** in the browser sends the current local date as an edit.
- `clockText(n)` renders an integer minute offset modulo 1,440 as `HH:mm`. For example `clockText(-1)` gives `23:59` and `clockText(1440)` gives `00:00`. Use `floor(n/1440)` separately for the signed day offset. It rejects fractions.
- Text and sequences include `len`, `str`, `number`, `upper`, `lower`, `trim`, `split(s,separator)`, `join(array,separator)`, `slice(sequence,from,to)`, `includes(sequence,value)` and `index(array,value)`.
- `sumBy(values, labels)` accepts equally sized arrays of numbers and strings. It returns pairs in first-seen order, summing amounts with the same key. For example, `sumBy([2,7,3],["ink","paper","ink"])` gives `[["ink",5],["paper",7]]`. It uses the ordinary array and operation limits.
- Arrays support `range(n)`, `repeat(value,n)`, `append`, `concat`, `remove`, `set`, `sort`, `reverse`, `unique`, `sum` and `mean`. They produce new values. `mean([])` is zero. Guard `min` and `max` on empty arrays.
- `map(xs,expr)`, `filter(xs,test)`, `count(xs,test)`, `find(xs,test)` and `reduce(xs,initial,expr)` bind `it` and `i` at each step. `find` returns an index or −1. `reduce` adds the accumulator `acc`. Nested loops shadow `it` and `i` while `row` and `col` still refer to the clicked cell.
- `random()`, `pick(xs)` and `shuffle(xs)` are available only inside actions. No clocks, network requests, arbitrary loops, external effects or dynamically resolved function calls are available.

### Inference and limits

`inferRule(names, rows)` receives one to three distinct input names and rows containing inputs followed by their output. Supply at least `number of inputs + 2` distinct examples, at most 16. Numeric evidence is bounded to ±1,000,000. Repeated input vectors, conflicting data and an unsupported relationship can yield `null`. Candidate arithmetic terms use up to two binary operations with rational scale and offset. Fallback hypotheses include weighted sums, a one-variable quadratic and a plateau at an observed extreme. The emitted expression is checked against every sample in the interpreter, within floating-point tolerance. The search cannot identify unseen exceptions. Test the prediction on a value you withheld.

Text transitions compile to a finite lookup table. The first source state is initial. An action is disabled at states without a supplied edge. There can be up to eight actions and eighteen supplied transitions in one request. An edit can replace an action table. No policy for missing states is learned.

### Teaching several values together

Describe five consecutive states for two quantities or six for three. Give up to 17 complete states. Daero fits a distinct weighted sum and offset for each next value. It needs at least one more distinct transition than unknown coefficients and independent variation of each coordinate. Every expression is checked on all observations. A temporary array holds the new values before any input changes. This makes the update simultaneous in a language with sequential assignments. Ordinary buttons still run left to right.

Try `Press Rise to change seed and stem from 1 and 1 to 2 and 2 to 3 and 3 to 4 and 4 to 5 and 5`. Both values always agree, so the app asks what happens at 1 and 0. Reply `2 and 1` to add one to each, or `1 and 2` to exchange them and add one. Use the main text field or microphone. An answer appends an explicit independent example such as `; case 1 0 => 2 1` to your request. Up to four additional pairs are supported. Escape cancels the turn. New instructions can replace the question.

The solver only distinguishes hypotheses expressible with the allowed rational coefficients and offsets. A hidden threshold or state outside the observations can still break a prediction. Inspection, undo and manual editing remain available.

The request field accepts 2,000 UTF-16 units. The source editor and program API accept 6,144 units, 80 lines, 1,024 units per statement and labels up to 48 units. An expression permits 192 tokens with a parser depth bound of 24. Each action allows 16 assignments. Values have limits of 512 string units, 256 array elements, four nested arrays and numeric magnitude 10¹². Expression evaluation uses a 40,000-unit work budget per action and per view evaluation. These are limits on the interpreter. They do not bound the behavior of an external model provider. See [Security](../SECURITY.md).
