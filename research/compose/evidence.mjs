// A second reading of explicit clauses. No trained weights, model spans,
// parser outputs or candidate program are consulted to locate the evidence.
// A missing contradiction is not a certificate of semantic completeness.
const reductions = {
  mean: /평균(?!보다|이상|이하|을넘)|회당보통/,
  high: /최댓값|최대치|최고(?:점|가|기록|수치|온도|값)|(?:가장|제일)(?:높|많|크|큰|긴|길|멀|무거|오래|비싼)/,
  low: /최솟값|최소치|최저(?:점|가|기록|수치|온도|값)|(?:가장|제일)(?:낮|적|작|짧|가벼|빠른|저렴|싼)/,
  count: /몇번(?!째)|몇건|몇회|몇명(?:인지|이나|일까|이야)|건수를?세|횟수를?세|개수만세|총며칠/,
  sum: /합계(?!가?[-\d])|합산|총(?:액|합|점|거리|비용|시간)|모두더해|전부더해|누적금액/,
}
const external =
  /카메라|마이크|녹음|바코드|동기화|자동전송|공유해|실시간공유|함께접속|다른기기|사진을|파일을|엑셀파일|소리로알려|알림을보내|메시지를보내|위치정보/
const advanced =
  /이동평균|가중평균|중앙값|누적순위|내림차순|오름차순|정렬해|상위\d+|최근(?:\d+|한|두|세|네|다섯|사흘)(?:일|번|건|회|주|시간|동안|의)|연속(?:으로|일|한)|최장연속|초과분|반올림|올림해|올림하|일마다초기화|매일초기화|날짜별|요일별|시각을기록|자정을넘|공휴일|지난주|이번달|지난달|이번주|다시열어도|영구저장|서로다른날|같은날은|합계(?:가|는)?\d+[^.]{0,5}(?:이상|이하|초과|미만)/
const negative =
  /(?:하지|되지|하지는|오지|내지|받지|보지|쓰지|하지도)않|안(?:한|했|된|낸|온|받은|본)|하지못|아직(?:미|안)|(?:완료|참석|출석|결석|취소|승인|제출|납부|결제|반납|입금|재택근무)(?:한|인|된|했던)?(?:사람|것|건|날|일|경우|항목)?(?:을|를|은|는)?(?:빼고|제외)|미(?:제출|납부|반납|완료|결제|입금)(?:자|인|한|만|건)/
const positive =
  /(?:완료|출석|참석|승인|제출|결제|반납|입금|납부|성공)(?:한|된)(?:사람|것|건|날|경우|항목)?만/
const operation = {
  mul: /곱(?:한|하|해)|단가(?:와|랑|에|곱하기)수량|개당가격(?:과|에)개수|가로와세로의넓이/,
  sub: /에서[^.!?]{1,12}(?:을|를)(?:빼|뺀|차감)|순수익|순이익/,
  div: /(?:을|를)[^.?!]{1,10}(?:으로|로)나(?:눈|눠|누어)/,
}
const comparison =
  /(-?\d+(?:,\d{3})*(?:\.\d+)?)(천|만|백)?(?:킬로그램|밀리미터|센티미터|시간|원|번|개|명|도|점|건|분|초|장|일|회|리터|미터|[a-z℃°]{1,4})?(이상|초과|미만|이하|이내|(?:을|를)?넘지않|(?:을|를)?넘(?:어|은|는|으|겨|긴)|보다(?:더)?(?:많|적|높|낮|크|작))/gi

function amount(n, unit) {
  return Number(n.replaceAll(',', '')) * ({ 만: 10000, 천: 1000, 백: 100 }[unit] ?? 1)
}

export function evidence(text, c) {
  const issues = []
  const offsets = []
  const s = text.replace(/\s+|\S+/g, (chunk, index) => {
    if (/^\s/.test(chunk)) return ''
    for (let i = 0; i < chunk.length; i++) offsets.push(index + i)
    return chunk
  })
  function check(ok, code, m, want) {
    if (ok || !m) return
    const span = text.slice(offsets[m.index], offsets[m.index + m[0].length - 1] + 1)
    issues.push({ code, span, want })
  }
  check(false, 'external', s.match(external), 'external capability')
  check(false, 'unsupported', s.match(advanced), 'additional operation')
  const list = ['distinct', 'raw'].includes(c.reduce)
  const groups = text.matchAll(/(?:^|[\s,])([가-힣a-zA-Z]{1,9}?)\s*(?:별(?=로|\s|$)|마다|단위로)/g)
  for (const group of groups) {
    if (
      /(?:때|할)$|^(?:한번|건|번|판|날|회|매|초|분|시간|기록|입력|주문|거래|일|달|주|마다)$/.test(
        group[1]
      )
    )
      continue
    const name = group[1].replace(/^각(?=..)/, '')
    const cue = group[0].trim()
    if (!list && (!c.group || !c.key)) issues.push({ code: 'group', span: cue, want: name })
    if (c.groupName && c.group && !c.groupName.includes(name) && !name.includes(c.groupName))
      issues.push({ code: 'group-key', span: cue, want: name })
  }
  check(
    c.key,
    'field:key',
    s.match(
      /(?:이름|명칭|제목|닉네임|코드|품목)(?:을|를|과|와|랑|이랑|,|도)(?:[^.!?]{0,18})(?:적|입력|저장|기록|남겨|등록)/
    ),
    'text'
  )
  check(
    c.numbers > 0,
    'field:number',
    s.match(
      /(?:거리|시간|길이|온도|점수|횟수|금액|무게|수량|가격|키|몸무게|비용|수치)(?:을|를|도)?(?:적|입력|저장|기록|남겨|등록)/
    ),
    'number'
  )
  check(
    c.numbers >= 2,
    'field:pair',
    s.match(
      /(?:가로와세로|수입과지출|입고량과출고량|금액과수량|단가와수량|무게와길이|온도와습도|가격과개수)/
    ),
    'two numbers'
  )
  const flags = [...s.matchAll(/여부/g)]
  check(!!c.flag, 'field:flag', flags[0], 'checkbox')
  check(false, 'unsupported', flags[1], 'second checkbox')
  if (c.flag) {
    const neg = s.match(negative)
    if (neg) check(c.polarity === 'no', 'polarity', neg, 'no')
    else check(c.polarity === 'yes', 'polarity', s.match(positive), 'yes')
  }
  check(
    c.write === 'upsert',
    'write',
    s.match(
      /덮어쓰|마지막(?:에입력한|으로적은|으로입력한|기록|값|상태)만|최신(?:답변|값|기록|정보|상태)만/
    ),
    'upsert'
  )
  check(
    c.reduce === 'distinct',
    'reduce',
    list && s.match(/중복없이|한번씩만|중복을제거|겹치지않게/),
    'distinct'
  )
  for (const [want, re] of Object.entries(reductions)) {
    check(c.reduce === want || (c.fixed != null && want === 'sum'), 'reduce', s.match(re), want)
  }
  for (const [want, re] of Object.entries(operation)) {
    check(
      c.map === want ||
        (want === 'sub' && c.map === 'positiveDiff') ||
        (want === 'mul' && c.fixed != null),
      'map',
      s.match(re),
      want
    )
  }
  const terms = [...s.matchAll(comparison)]
  for (const m of terms) {
    const n = amount(m[1], m[2])
    const op =
      m[3] === '이상'
        ? 'ge'
        : /이하|이내|넘지않/.test(m[3])
          ? 'le'
          : /미만|낮|작|적/.test(m[3])
            ? 'lt'
            : 'gt'
    check(
      c.bound.some((b) => b.n === n && b.op === op),
      'bound',
      m,
      op + ' ' + n
    )
  }
  if (terms.length > 1) {
    const join = s.match(/이거나|거나|또는|혹은/)
    const want = join ? 'or' : 'and'
    check(c.logic === want, 'logic', join || terms[1], want)
  }
  const per = s.match(
    /(?:당|마다|씩|한번에|한개에|한잔에)(\d+(?:,\d{3})*(?:\.\d+)?)(만|천|백)?(?:원|점|개)(?!이상|이하|초과|미만|넘)/
  )
  if (per) {
    const n = amount(per[1], per[2])
    check(c.fixed === n, 'fixed', per, String(n))
  }
  return issues
}
