import { clean, close, insist } from './exercise.js'

const money =
  /가격|금액|비용|원|상품가|물건값|정가|지출|수입|요금|대금|단가|번돈|수익|단위가|판매가/
const quantity = /수량|개수|묶음|총량|사용량|생산량|분량|측정값|건수|만든양|수치|횟수/
const duration = /시간|소요|경과|분|초|기간/
const score = /점수|평점|득점|성적|평가|점$/
const distance = /거리|킬로|km|미터/
const total = /총|합계|누적|금액|비용|지불|결제|소득|입금|모두|받을돈|급여|월급|일당|수입|번돈/
const each = /개당|하나당|한개|단가|낱개|개별|한명당|일인당|한사람당|인당|몫|각자|나눈/
const per = /한|당|개별|단위|한번|기준|하나|정원/
const ceil = (a, b) => Math.ceil(a / b)
const floor = (a, b) => Math.floor(a / b)
const calculations = {
  delivered: [[each, quantity, /배송|배달|택배|운송/], total, (a, b, c) => a * b + c],
  hourly: [[/시급|시간당|단가/, /시간|근무|근로|일한/], total, (a, b) => a * b],
  perHead: [
    [/합계|총액|원|지출|돈|금액|가격|비용|비용합계/, /인원|사람|명|인수|참여/],
    each,
    (a, b) => a / b,
  ],
  discount: [
    [/정가|원래|기존|전가격|가격|원가|정상가/, /할인|퍼센트|%/],
    /할인후|세일가|최종|결제|지불|판매가|할인가|적용가|실제/,
    (a, b) => a * (1 - b / 100),
  ],
  raise: [
    [/가격|기존|현재|원가|원래|정가|기본/, /인상|비율|퍼센트|%|증가/],
    /인상후|변경|새가격|가격|금액|최종|증가후/,
    (a, b) => a * (1 + b / 100),
  ],
  boxes: [
    [/총|전체|개수|물건|수량|제품/, /상자|박스|당|용량|한번|정원|씩/],
    /상자|박스|묶음|필요|횟수|최소/,
    ceil,
  ],
  trips: [
    [/전체|인원|탑승|승객|사람|총|이동/, /한|회당|정원|탑승|명씩|최대/],
    /횟수|운행|최소|필요|회|번/,
    ceil,
  ],
  budgetUnits: [
    [/예산|총액|보유|현금|돈|금액/, /가격|단가|개당|한개/],
    /최대|수량|개수|구입|구매|가능/,
    floor,
  ],
  servings: [[/전체|남은|총|재료|보유|사용가능|재고/, per], /인분|가능|최대|생산|수량|제작/, floor],
  travel: [[distance, /속/], /시간/, (a, b) => a / b],
  pace: [[/속/, /시간/], distance, (a, b) => a * b],
  savingMonths: [[/목표|필요|가격|모을|총액/, /매달|월|달마다|한달/], /개월|달|기간|월수/, ceil],
  readingDays: [
    [/전체|총|분량|책|페이지|쪽수/, /하루|매일|일당|하루치/],
    /일수|며칠|기간|일$|일간/,
    ceil,
  ],
}
function* bind(labels, rules, ids = []) {
  if (ids.length === rules.length) yield ids
  else
    for (const [i, label] of labels.entries())
      if (label != null && !ids.includes(i) && rules[ids.length].test(clean(label)))
        yield* bind(labels, rules, [...ids, i])
}

export function calculation(task, d) {
  const [inputs, answer, calc] = calculations[task]
  const fields = d.view().fields.map(([name, kind]) => (kind === 'number' ? name : null))
  insist(fields.filter(Boolean).length === inputs.length, 'Wrong arity')
  const vectors =
    task === 'perHead'
      ? [
          [67200, 3],
          [92000, 4],
          [45000, 5],
        ]
      : ['discount', 'raise'].includes(task)
        ? [
            [11300, 20],
            [42100, 5],
            [87000, 13],
          ]
        : ['hourly', 'delivered'].includes(task)
          ? [
              [9500, 6, 2500],
              [13400, 3, 1250],
              [7460, 12, 1800],
            ]
          : [
              [95, 4],
              [42, 6],
              [127, 13],
            ]
  for (const ids of bind(fields, inputs)) {
    let labels = d.outputs(answer).map(([key]) => key)
    if (!labels.length) break
    for (const values of vectors) {
      ids.forEach((id, i) => d.set(id, values[i]))
      const expected = calc(...values)
      labels = labels.filter((name) =>
        d
          .view()
          .outputs.some(
            ([k, v]) => k === name && v.trim() && close(Number(v.replaceAll(',', '')), expected)
          )
      )
      if (!labels.length) break
    }
    if (labels.length) return
  }
  insist(false, 'No three matching readings of one labeled output')
}

const days = ['2028-09-13', '2028-09-18', '2028-10-03']
const date = /날짜|일자|기록일|시작일|사용일|날$|작성일|방문일|측정일|입력일|등록일/
const aggregate = {
  sumMoney: [money, /합계|총|누적/, (xs) => xs.reduce((a, b) => a + b, 0)],
  sumIncome: [money, /합계|총|누적/, (xs) => xs.reduce((a, b) => a + b, 0)],
  sumTime: [duration, /합계|총|누적/, (xs) => xs.reduce((a, b) => a + b, 0)],
  sumDistance: [distance, /합계|총|누적/, (xs) => xs.reduce((a, b) => a + b, 0)],
  avgScore: [score, /평균/, (xs) => xs.reduce((a, b) => a + b, 0) / xs.length, true],
  avgTime: [duration, /평균/, (xs) => xs.reduce((a, b) => a + b, 0) / xs.length, true],
  dailyAmount: [quantity, null, null, true],
  dailyMoney: [money, null, null, true],
  memo: [null, null, null, true],
  incident: [null, null, null, true],
  deltaScore: [score, /차이|직전|증감|변화|이전|변동/, (xs) => xs.at(-1) - xs.at(-2)],
  deltaTime: [duration, /차이|직전|증감|변화|이전|변동/, (xs) => xs.at(-1) - xs.at(-2)],
  maxScore: [score, /최대|최고|베스트|가장높/, (xs) => Math.max(...xs)],
  minTime: [duration, /최소|최단|가장짧|최고기록/, (xs) => Math.min(...xs)],
}
export function journal(task, d) {
  const [role, metric, expected, dated] = aggregate[task]
  const values = role ? [37, 13, 22] : ['철새 관찰', '솔잎 수집', '이끼 발견']
  const main = role
    ? d.field('number', role)
    : d.field('text', /메모|내용|기록|사건|활동|사항|일기|생각|느낌/, true)
  const stamp = dated || d.fields('date').length ? d.field('date|text', date, true, [main]) : null
  const extra = d.fields('text').filter((f) => f !== main && f !== stamp)
  for (const [i, value] of values.entries()) {
    if (stamp != null) d.set(stamp, days[i])
    for (const f of extra) d.set(f, ['봄', '여름', '겨울'][i])
    d.set(main, value)
    d.save()
    if (i > 0 && expected) {
      const n = expected(values.slice(0, i + 1))
      insist(
        d.has(metric, n) || (task === 'deltaTime' && d.has(/단축|빨라/, -n)),
        'Wrong running metric'
      )
    }
    for (let j = 0; j <= i; j++) {
      insist(dated ? d.row(days[j], values[j]) : d.row(values[j]), 'Lost entry or date')
    }
  }
}

const ranking = {
  minMoney: [money, [41, 8, 33], [8, 8]],
  minTime: [duration, [41, 8, 33], [8, 8]],
  maxScore: [score, [9, 37, 21], [37, 37]],
  maxDistance: [distance, [9, 37, 21], [37, 37]],
  minAvgTime: [duration, [17, 12, 38], [12, 17]],
  minAvgMoney: [money, [17, 12, 38], [12, 17]],
  maxAvgScore: [score, [21, 35, 3], [35, 21]],
  maxAvgAmount: [quantity, [21, 35, 3], [35, 21]],
  maxSumTime: [duration, [15, 24, 18], [24, 33]],
  maxSumMoney: [money, [15, 24, 18], [24, 33]],
}
const lead =
  /선두|추천|선택|순위|위$|가장|최|우승|승자|유리|저렴|적은|싼|높은|낮은|많은|짧은|빠른|자주|결과/
const names = ['초록', '자홍', '보라']
export function comparison(task, d) {
  const name = d.field('text', /이름|항목|사람|장소|대상|후보|옵션|상품|제품/, true)
  const enter = (i, values) => {
    d.set(name, names[i])
    for (const [field, value] of values) d.set(field, value)
    d.save()
  }
  const leadOf = (i, n) =>
    d.winner(
      names[i],
      names.slice(0, n).filter((v) => v !== names[i]),
      n,
      lead
    )
  if (task === 'frequency' || task === 'visits') {
    const submit = (i) => enter(i, [])
    for (const i of [0, 0, 1]) submit(i)
    leadOf(0, 2)
    for (const i of [1, 1]) submit(i)
    d.winner(names[1], [names[0]], 3, lead)
    return
  }
  if (task === 'unitCost' || task === 'perWeight') {
    const cost = d.field('number', money)
    const amount = d.field(
      'number',
      task === 'perWeight' ? /무게|그램|중량|용량|g$/i : quantity,
      false,
      [cost]
    )
    for (const [i, [p, n]] of [
      [1200, 20],
      [1000, 10],
      [1800, 40],
    ].entries()) {
      enter(i, [
        [cost, p],
        [amount, n],
      ])
      if (i === 1) d.winner(names[0], [names[1]], 60, lead)
    }
    d.winner(names[2], names.slice(0, 2), 45, lead)
    return
  }
  const [role, values, [first, last]] = ranking[task]
  const measure = d.field('number', role)
  const index = task.includes('Avg') ? 1 : task.includes('Sum') ? 0 : 2
  for (const [j, i] of [0, 1, index].entries()) {
    enter(i, [[measure, values[j]]])
    if (j === 1) d.winner(names[1], [names[0]], first, lead)
  }
  if (index === 2) {
    d.winner(names[1], [names[0], names[2]], last, lead)
    insist(d.row(names[0], values[0]) && d.row(names[2], values[2]), 'Missing alternative')
  } else {
    d.winner(names[0], [names[1]], last, lead)
    const other = index === 1 ? (values[1] + values[2]) / 2 : values[1]
    insist(d.row(names[1], other), 'Wrong comparison group')
  }
}
