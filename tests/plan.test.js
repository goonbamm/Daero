import assert from 'node:assert/strict'
import test from 'node:test'
import { plan } from '../public/plan.js'

const timer = { type: 'timer', seconds: 1500, rest: 300 }
const notes = { type: 'notes' }
const list = { type: 'checklist', items: [] }
const split = { type: 'split', amount: 86000, people: 4 }
const counter = { type: 'counter', goal: 8 }

test('the same committed plan can accept multiple revisions of a partial transcript', () => {
  const previous = Object.freeze([Object.freeze({ ...timer, rest: 180 })])
  assert.equal(plan('10', previous), null)
  assert.deepEqual(plan('10분', previous), [{ ...timer, seconds: 600, rest: 180 }])
  assert.deepEqual(plan('10분으로 바꿔 줘', previous), [{ ...timer, seconds: 600, rest: 180 }])
  assert.deepEqual(plan('휴식만 1분으로 바꿔', previous), [{ ...timer, rest: 60 }])
  assert.deepEqual(plan('메모장', previous), [notes])
  assert.deepEqual(previous, [{ ...timer, rest: 180 }])
})

test('timers parse grouped durations, focus and break, and spoken numerals', () => {
  assert.deepEqual(plan('25분 집중하고 5분 쉬는 타이머 만들어 줘'), [timer])
  assert.deepEqual(plan('삼십 분 집중하고 이 분 쉬는 타이머'), [
    { ...timer, seconds: 1800, rest: 120 },
  ])
  assert.deepEqual(plan('한 시간 2분 5초 타이머'), [{ ...timer, seconds: 3725 }])
  assert.deepEqual(plan('10-minute timer, 2 minute break'), [{ ...timer, seconds: 600, rest: 120 }])
  assert.deepEqual(plan('countdown 90 sec'), [{ ...timer, seconds: 90 }])
})

test('app order is stable during edits, additions and removals', () => {
  const mixed = plan('메모장과 25분 타이머')
  assert.deepEqual(mixed, [notes, timer])
  assert.deepEqual(plan('체크리스트도 추가해 줘', mixed), [notes, timer, list])
  assert.deepEqual(plan('메모장 빼 줘', mixed), [timer])
  assert.deepEqual(plan('remove timer', [timer]), [])
  assert.deepEqual(plan('add notes', mixed), mixed)
  assert.deepEqual(plan('카운터와 타이머 같이 만들어 줘'), [{ type: 'counter', goal: 10 }, timer])
  assert.deepEqual(plan('타이머와 체크리스트 같이 만들어 줘'), [timer, list])
  assert.deepEqual(plan('타이머, 메모장, 체크리스트'), [timer, notes, list])
})

test('checklist accepts explicit labels and deduplicates updates without mutating old items', () => {
  const groceries = plan('장보기 체크리스트에 우유, 달걀, 빵 넣어 줘')
  assert.deepEqual(groceries, [{ ...list, items: ['우유', '달걀', '빵'] }])
  assert.deepEqual(plan('체크리스트에 빵, 배 추가', groceries), [
    { ...list, items: ['우유', '달걀', '빵', '배'] },
  ])
  assert.deepEqual(plan('체크리스트에서 우유 빼줘', groceries), [
    { ...list, items: ['달걀', '빵'] },
  ])
  assert.deepEqual(plan('할 일 목록: 물 마시기, 운동하기'), [
    { ...list, items: ['물 마시기', '운동하기'] },
  ])
  assert.deepEqual(plan('할 일 체크리스트:도서관, 운동'), [{ ...list, items: ['도서관', '운동'] }])
  assert.deepEqual(plan('add milk to checklist', [list]), [{ ...list, items: ['milk'] }])
  assert.deepEqual(plan('timer and checklist: Design, Ship'), [
    timer,
    { ...list, items: ['Design', 'Ship'] },
  ])
})

test('amounts and party sizes can be corrected independently', () => {
  assert.deepEqual(plan('86,000원 4명이서 더치페이'), [split])
  assert.deepEqual(plan('8만 6천 원 네 명이서 나눠줘'), [split])
  assert.deepEqual(plan('십이만원 3인 정산'), [{ ...split, amount: 120000, people: 3 }])
  assert.deepEqual(plan('split 86000 between 4 people'), [split])
  assert.deepEqual(plan('두 명으로 변경', [notes, split]), [notes, { ...split, people: 2 }])
  assert.deepEqual(plan('5만원으로 바꿔', [split]), [{ ...split, amount: 50000 }])
})

test('counter and expense tracker presets', () => {
  assert.deepEqual(plan('물 8잔 마시기 카운터'), [counter])
  assert.deepEqual(plan('카운터 만들어 줘'), [{ type: 'counter', goal: 10 }])
  assert.deepEqual(plan('물 여덟 잔'), [counter])
  assert.deepEqual(plan('counter goal 8'), [counter])
  const tracker = {
    type: 'tracker',
    title: '지출 기록',
    fields: [
      { label: '항목', kind: 'text' },
      { label: '금액', kind: 'number', unit: '원' },
    ],
  }
  for (const name of ['가계부', '지출 기록', 'expense tracker'])
    assert.deepEqual(plan(name), [tracker])
})

test('partial, unknown, excessive and invalid requests stay uncommitted', () => {
  for (const prompt of [
    null,
    {},
    '',
    '   ',
    '체크리',
    '날씨 알려줘',
    '0초 타이머',
    '200분 타이머',
    '카운터 5000개',
    '더치페이 0명',
    '할 일: ' + 'a'.repeat(81),
    '1'.repeat(2000),
    '삼'.repeat(2000),
  ]) {
    assert.equal(plan(prompt), null, String(prompt).slice(0, 40))
  }
})

test('custom tracker fields take priority over names of other controls', () => {
  assert.deepEqual(plan('운동 기록표에 날짜, 운동명, 무게(kg), 횟수(회)'), [
    {
      type: 'tracker',
      title: '운동 기록표',
      fields: [
        { label: '날짜', kind: 'date' },
        { label: '운동명', kind: 'text' },
        { label: '무게', kind: 'number', unit: 'kg' },
        { label: '횟수', kind: 'number', unit: '회' },
      ],
    },
  ])
  assert.equal(plan('운동 기록표: 날짜, 무게, 무게'), null)
  assert.equal(plan('판매 장부: A, B, C, D, E'), null)
  assert.equal(plan('판매 장부: 수량, , 매출'), null)
})

test('spoken numbers, mid-sentence corrections and negative requests', () => {
  assert.deepEqual(plan('twenty five minute timer with a five minute break'), [timer])
  assert.deepEqual(plan('split eighty six thousand won between four people'), [split])
  assert.deepEqual(plan('십 분 아니 이십 분 타이머'), [{ ...timer, seconds: 1200 }])
  assert.deepEqual(plan('A five minute no make that a ten minute timer'), [
    { ...timer, seconds: 600 },
  ])
  assert.deepEqual(plan('체크리스트 와 [20] 분'), [list])
  assert.deepEqual(plan('checklist and a twenty'), [list])
  assert.deepEqual(plan('체크리스트: 와플, 우유'), [{ ...list, items: ['와플', '우유'] }])
  assert.deepEqual(plan('체크리스트: one, two'), [{ ...list, items: ['one', 'two'] }])
  for (const request of [
    '타이머 만들지 마',
    'Do not create a timer',
    '10분 거리 식당 알려 줘',
    'find a cafe five minutes away',
  ]) {
    assert.equal(plan(request, [timer]), null)
  }
})

test('manual calculator prompts compete with neither quantity nor tracker keywords', () => {
  const formula = '단가 4500원 × 수량 12개 - 쿠폰 500원'
  assert.deepEqual(plan('주문 계산기: ' + formula), [
    { type: 'calculator', title: '주문 계산기', formula },
  ])
  assert.equal(plan('주문 계산기: 단가 4500원 * '), null)
})

test('a bill split can read a tracker total without copying user data', () => {
  const table = plan('여행 장부: 항목, 금액(원)')
  const joined = plan('금액 합계를 3명이서 나눠 줘', table)
  assert.deepEqual(joined, [...table, { type: 'split', amount: { sum: '금액' }, people: 3 }])
  assert.deepEqual(plan('5명으로 바꿔', joined)[1], {
    type: 'split',
    amount: { sum: '금액' },
    people: 5,
  })
  assert.deepEqual(plan('여행 가계부')[1], { type: 'split', amount: { sum: '금액' }, people: 4 })
  assert.equal(plan('합계 2명 정산', plan('구매 장부: 세금(원), 매출(원)')), null)
})

test('spoken numbers reject malformed groups and unresolved party sizes', () => {
  assert.equal(plan('change the number two five people', [split]), null)
  assert.equal(plan('split twenty thousand one among for friends'), null)
  assert.equal(plan('split ten thousand between'), null)
  assert.equal(plan('counter for five seven reps'), null)
  assert.equal(plan('timer for three point five minutes'), null)
  assert.equal(plan('timer for two hundred hundred seconds'), null)
  assert.equal(plan('timer for one hundred and thirty-five seconds')[0].seconds, 135)
  assert.equal(
    plan('split two hundred and fifty thousand won between five people')[0].amount,
    250000
  )
  assert.equal(plan('counter for twenty-one reps')[0].goal, 21)
  assert.equal(plan('타이머 열다섯 분')[0].seconds, 900)
  assert.equal(plan('서른 두 명 정산')[0].people, 32)
  assert.equal(plan('스무 개 카운터')[0].goal, 20)
})

test('preset numeric arguments customize a safe app and leave its defaults unchanged', async () => {
  const { createSession, compileRecipes } = await import('../public/index.js')
  for (const text of ['열다섯 분 독서', '15분 독서', 'Read for fifteen minutes.', '[15] 분 독서']) {
    const event = createSession().begin().preview(text)
    assert.equal(event.phase, 'preview')
    assert.deepEqual(event.visible, [{ ...timer, seconds: 900 }, notes])
  }
  assert.equal(plan('독서 모드')[0].seconds, 1200)
  assert.equal(plan('여섯 명 여행 가계부')[1].people, 6)
  assert.equal(plan('travel budget for five people')[1].people, 5)
  assert.deepEqual(plan('여행 가계부')[1].amount, { sum: '금액' })
  assert.equal(plan('read for 100 minutes'), null)
  assert.equal(plan('0명 여행 가계부'), null)
  const recipes = compileRecipes(
    '## sprint {minutes} and {break}\n```genlet\n["timer",600,300]\n["counter",8]\n```'
  )
  assert.deepEqual(plan('sprint 35 and 7', [], recipes), [
    { ...timer, seconds: 2100, rest: 420 },
    counter,
  ])
  assert.equal(plan('sprint 40 and 0', [], recipes), null)
})
