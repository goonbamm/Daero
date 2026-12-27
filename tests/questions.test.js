import assert from 'node:assert/strict'
import test from 'node:test'
import { createMachine, createSession, designGoal, isProgram, plan } from '../public/index.js'
import { question, questionReady } from '../public/questions.js'
import {
  preferCalculation,
  questionFragment,
  directionOnly,
  fieldNames,
  preferReview,
  preferWords,
} from '../public/question-review.js'
import { jsonl } from '../research/generation/score.js'
import { verify, fromVM } from '../research/questions/probe.js'

const table = (m) => m.view.find((v) => v.kind === 'table')
const open = (s) => createMachine(plan(s)[0].source)

test('the adjective after a closed measurement never becomes a second observation', () => {
  for (const adjective of ['긴지 궁금해', '클까?', '큰지 알려 줘', '높을까?']) {
    const text = '어느 학교의 평균 거리가 제일 ' + adjective
    const d = designGoal(text)
    assert.deepEqual(d.features, ['groupBy', 'key:학교', 'mean:거리', 'high'])
    assert.deepEqual(d.examples, ['거리'])
  }
  const ambiguous = '어느 학교의 평균 거리가 가장 길고 가장 짧아?'
  assert.ok(!designGoal(ambiguous)?.features.includes('groupBy'))
})

test('Korean rescoring is limited to a measurement name or a clipped superlative', () => {
  const choose = (a, b) => preferWords(a, b, designGoal(a), designGoal(b))
  const complete = '어느 매장의 평균 집세가 가장 낮을까?'
  assert.equal(choose('가장 낮을까?', complete), true)
  assert.equal(choose('가장 높을까?', complete), false)
  assert.equal(choose('어느 매장의 평균 월세가 가장 낮을까?', complete), true)
  const first = '어느 서점의 평균 채값이 가장 낮을까?'
  assert.equal(choose(first, '어느 서점의 평균 색깔이 가장 낮을까?'), false)
  assert.equal(choose(first, '어느 서점의 평균 책값이 가장 낮을까?'), true)
  assert.equal(
    choose('어느 숙소의 평균 재료 기간이 가장 짧아?', '어느 숙소의 평균 체류 기간이 가장 짧아?'),
    true
  )
  for (const other of [
    complete,
    '어느 매장의 평균 집세가 가장 높을까?',
    '어느 매장의 합계 집세가 가장 낮을까?',
    '어느 동네의 평균 집세가 가장 낮을까?',
    '하루에 12잔을 마시고 싶어',
    '식사비 5만원을 기록하고 싶어',
  ])
    assert.equal(choose(other, complete), false)
})

test('a speculative ending may choose a direction but cannot change a write schema', () => {
  const question = '어느 카페의 평균 대기 시간이 가장'
  const before = designGoal(question)
  const low = designGoal(question + ' 짧을까?')
  const high = designGoal(question + ' 길까?')
  assert.equal(directionOnly(before, low), true)
  assert.equal(directionOnly(before, high), true)
  assert.equal(directionOnly(before, before), false)
  assert.equal(directionOnly(low, high), false)
  assert.equal(directionOnly(null, low), false)
  assert.equal(directionOnly(before, null), false)
  for (const next of [
    '어느 카페의 평균 대기시간이 가장 짧을까?',
    '어느 카페의 평균 배달 시간이 가장 짧을까?',
    '어느 카페의 합계 대기 시간이 가장 짧을까?',
    '어느 지점의 평균 대기 시간이 가장 짧을까?',
  ]) {
    const other = designGoal(next)
    assert.ok(other)
    assert.equal(directionOnly(before, other), false)
  }
  const altered = { ...low, source: low.source.replace('len(_records)<100', 'len(_records)<10') }
  assert.equal(directionOnly(before, altered), false)
})

test('a directional question can collect data before its last adjective', () => {
  const turn = createSession().begin()
  const prefix = '어느 구역의 평균 온도가'
  const p = turn.preview(prefix)
  assert.equal(p.phase, 'preview')
  assert.equal(p.design.features.at(-1), 'both')
  const m = createMachine(p.design.source)
  const leaders = (m) => m.view.filter((v) => v.kind === 'show').map((v) => v.value)
  for (const [k, n] of [
    ['A', 12],
    ['B', 15],
    ['A', 20],
  ]) {
    m.set('구역', k)
    m.set('온도', n)
    m.press('기록')
  }
  assert.deepEqual(leaders(m), [['B'], ['A']])
  const clipped = designGoal(prefix + ' 가장')
  assert.deepEqual(leaders(m.fork(clipped.source, { sameTurn: true })), [['B'], ['A']])
  for (const [ending, key, mean] of [
    [' 높을까?', 'A', 16],
    [' 낮을까?', 'B', 15],
  ]) {
    const q = turn.preview(prefix + ' 가장' + ending).design
    assert.equal(preferReview(clipped, q, new Set()), true)
    const final = m.fork(q.source, { sameTurn: true })
    assert.deepEqual(leaders(final), [[key], mean])
    assert.equal(final.undo(), true)
    assert.equal(table(final).value.find((r) => r[0] === 'A')[2], 12)
  }
  const other = designGoal('어느 구역의 평균 습도가 가장 낮을까?')
  assert.equal(preferReview(clipped, other, new Set()), false)
  assert.equal(turn.preview('어느 구역의 평균 온도').phase, 'waiting')
  assert.equal(designGoal(prefix)?.features.includes('both') ?? false, false)
})

test('table column invariants include later actions and roll back atomically', () => {
  const pg = 'app Columns\nstate xs = [["A",1]]\ntable Ratings = ["Lab","Count"], xs'
  const m = createMachine(pg + '\nbutton Misalign => xs = append(xs,["B"])')
  assert.deepEqual(table(m).headers, ['Lab', 'Count'])
  assert.ok(Object.isFrozen(table(m).headers))
  assert.throws(() => m.press('Misalign'))
  assert.deepEqual(table(m).value, [['A', 1]])
  assert.equal(m.canUndo, false)
  for (const suffix of [
    '[],[]',
    '["Name"],[1]',
    '["A","B"],[[1]]',
    '["A"],[[[1]]]',
    '[""],[]',
    '[1],[]',
    '["A"],1',
    '["A"],[] => xs=[]',
    '["A"],[["b","c"]]',
    '["A"],[[]]',
    '["' + 'x'.repeat(49) + '"],[]',
  ])
    assert.equal(isProgram('app A\ntable Output = ' + suffix), false, suffix)
})
test('tuple groups are stable with mixed types and embedded delimiters', () => {
  const groups = [
    ['a/b', 'c', 4],
    ['a', 'b/c', -1],
    ['a/b', 'c', 9],
    [1, true, 1],
    ['1', true, 2],
  ]
  const m = createMachine(
    'app X\nstate a = ' +
      JSON.stringify(groups) +
      '\nshow Buckets = groupBy(a,2)\nshow Sorted = orderBy(a,2,true)'
  )
  assert.deepEqual(m.view[0].value, [[groups[0], groups[2]], [groups[1]], [groups[3]], [groups[4]]])
  assert.deepEqual(
    m.view[1].value.map((r) => r[2]),
    [9, 4, 2, 1, -1]
  )
  assert.deepEqual(m.read('a'), groups)
  for (const expr of [
    'groupBy([[1]],2)',
    'groupBy([],0)',
    'groupBy([],9)',
    'groupBy([[[1]]],1)',
    'orderBy([["a"]],0,true)',
    'orderBy([1,2],0,false)',
    'orderBy([[1]],1,true)',
    'orderBy([[1]],0,1)',
    'orderBy([[1]],0.5,false)',
    'orderBy([[1]],-1,false)',
  ])
    assert.equal(isProgram('app A\nshow X = ' + expr), false, expr)
})

test('a question is enough for a ranking with ties, removal, and correction', () => {
  const m = open('어느 엘리베이터가 평균 대기 시간이 가장 짧을까?')
  const top = () => m.view.filter((v) => v.kind === 'show').map((v) => v.value)
  function add(who, value) {
    m.set('엘리베이터', who)
    m.set('대기_시간', value)
    return m.press('기록')
  }
  assert.equal(add('     ', 99), false)
  assert.equal(add('상'.repeat(41), 0), false)
  assert.equal(add('A', 0), true)
  assert.equal(add('B', 13), true)
  assert.deepEqual(top(), [['A'], 0])
  assert.ok(add('  A  ', 38))
  assert.deepEqual(top(), [['B'], 13])
  assert.ok(add('B', 25))
  assert.deepEqual(top(), [['A', 'B'], 19])
  assert.deepEqual(table(m).value, [
    ['A', 2, 19],
    ['B', 2, 19],
  ])
  assert.ok(m.press(m.view.find((v) => v.kind === 'list').id, 0))
  assert.deepEqual(top(), [['B'], 19])
  assert.ok(m.undo())
  assert.deepEqual(top(), [['A', 'B'], 19])
})
test('multiple simultaneous measurements on two user-defined grouping axes', () => {
  const request = 'Compare average density, total cost and minimum volume by bin and cycle'
  const q = designGoal(request)
  assert.ok(q?.features.includes('groupBy'))
  const m = createMachine(q.source)
  assert.deepEqual(q.examples, ['Density', 'Cost', 'Volume'])
  assert.ok(
    verify(
      {
        request,
        keys: ['bin', 'cycle'],
        measures: [
          ['mean', 'density'],
          ['sum', 'cost'],
          ['min', 'volume'],
        ],
      },
      fromVM(m)
    )
  )
})
test('a shared measurement is entered once and silent numerical assumptions are not data', () => {
  const q = designGoal('계곡별 최저 수온과 최고 수온이 궁금해.')
  assert.deepEqual(q.examples, ['수온'])
  const m = createMachine(q.source)
  assert.deepEqual(table(m).value, [])
  for (const n of [4, -5, 9, 0]) {
    m.set('계곡', 'A')
    m.set('수온', n)
    assert.ok(m.press('기록'))
  }
  assert.deepEqual(table(m).value, [['A', 4, -5, 9]])
})
test('grade development questions by outcomes without using a language model', async () => {
  for (const row of await jsonl(new URL('../research/questions/pilot.jsonl', import.meta.url))) {
    assert.ok(verify(row, fromVM(open(row.request))), row.request)
  }
})
test('no grouping guess for external data, excluded conditions or unrelated requests', () => {
  for (const q of [
    '주문별로 실시간 배송 상태를 조회해 줘',
    '월별 평균 금액 2000원 이상만 보여 줘',
    'How much does the average suitcase weigh?',
    'Which laptop should I buy?',
    'Which size sack of gravel would give us the best value?',
    'What is the forecast by city?',
    'Give me the median by day',
    'I want total profit by store except branch B',
    'Did I transfer money?',
    '무작위로 하나씩 골라 줘',
    'Which car costs less than $52 per day?',
    '환율이 가장 높은 나라를 알아봐 줘',
    'Which shop is closest to me?',
    'Compute the probability of winning a prize by buying tickets',
    '목표 금액 100만 원을 팀별로 나눠 줘',
  ]) {
    assert.equal(question(q), null, q)
  }
})
test('an implied aggregation can change without losing the observations', () => {
  const m = open('테라스마다 바질 수확량이 얼마나 다른지 궁금해.')
  m.set('테라스', '서쪽')
  for (const n of [6, 24]) {
    m.set('바질_수확량', n)
    assert.ok(m.press('기록'))
  }
  for (const [choice, value] of [
    ['합계', 30],
    ['평균', 15],
    ['최소', 6],
    ['최대', 24],
  ]) {
    m.set('집계', choice)
    assert.deepEqual(table(m).value, [['서쪽', 2, value]])
  }
})
test('three independent labels and three measurements can be recorded up to the limit', () => {
  const m = open('Compare average density, total cost and minimum volume by bin, cycle and lab')
  for (const field of ['Bin', 'Cycle', 'Lab']) m.set(field, 'A')
  for (let i = 0; i < 100; i++) {
    m.set('Bin', 'B' + i)
    assert.ok(m.press('Record'))
  }
  assert.equal(m.press('Record'), false)
  assert.equal(table(m).value.length, 100)
  assert.ok(m.view.find((v) => v.kind === 'alert').enabled)
  assert.ok(m.press(m.view.find((v) => v.kind === 'list').id, 0))
  assert.ok(m.press('Record'))
})
test('a measurement suffix can continue in the next speech fragment', () => {
  const q = designGoal('노선별 평균 길이')
  assert.ok(q.features.includes('mean:길이'))
  assert.equal(questionReady('노선별 평균 길이', q.features), false)
  assert.equal(questionReady('노선별 평균 길이가 궁금해', q.features), true)
  assert.equal(questionReady('평균 수입을', ['amount']), true)
})
test('speech review may change one observed field but cannot change a measure or ranking', () => {
  const a = designGoal('노선별 평균 길이가 궁금해')
  const b = designGoal('노선별 평균 높이가 궁금해')
  const c = designGoal('노선별 최대 길이가 궁금해')
  const d = designGoal('어느 노선의 평균 길이가 가장 짧을까?')
  const e = designGoal('지점별 평균 높이가 궁금해')
  const seen = new Set([b, c, d, e].map(fieldNames))
  assert.equal(preferReview(a, b, seen), true)
  for (const other of [c, d, e, null]) assert.equal(preferReview(a, other, seen), false)
  assert.equal(preferReview(a, b, new Set()), false)
  seen.add(fieldNames(a))
  assert.equal(preferReview(a, b, seen), false)
})
test('unregistered field names compose with the same arithmetic', () => {
  for (const [k1, k2, v1, v2] of [
    ['wur', 'qux', 'dax', 'zif'],
    ['worg', 'qux', 'bina', 'zifo'],
  ]) {
    const request = 'Compare average ' + v1 + ' and total ' + v2 + ' by ' + k1 + ' and ' + k2
    assert.ok(
      verify(
        {
          keys: [k1, k2],
          measures: [
            ['mean', v1],
            ['sum', v2],
          ],
        },
        fromVM(open(request))
      )
    )
  }
})

test('a calculation can reclaim an omitted prefix but never alter an observed number or override a correction', () => {
  const short = '얼마 만에 만날까?'
  const whole = '두 사람이 마주 보고 달리면 ' + short
  const b = designGoal(whole)
  const a = designGoal(short)
  assert.ok(b)
  assert.equal(preferCalculation(short, whole, a, b), true)
  assert.equal(preferCalculation('몇 분 뒤에 만날까?', whole, a, b), false)
  assert.equal(preferCalculation(short, '2km를 ' + whole, a, b), false)
  assert.equal(preferCalculation(short, whole, b, b), false)
  assert.equal(questionFragment('얼마 만에', b), true)
  assert.equal(questionFragment('얼마 말고', b), false)
  assert.equal(questionFragment('몇 명이야, 취소', b), false)
  assert.equal(questionFragment('10분', b), false)
})
