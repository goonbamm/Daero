import test from 'node:test'
import assert from 'node:assert/strict'
import { compileOutline, createMachine, designGoal, plan, isProgram } from '../public/index.js'
import { missingCapability } from '../public/capabilities.js'

function surface(source) {
  const machine = createMachine(source)
  const of = (kind) => machine.view.find((v) => v.kind === kind)
  const fill = (fields) =>
    Object.entries(fields).forEach(([name, value]) => machine.set(name, value))
  return {
    machine,
    of,
    fill,
    insert(fields) {
      fill(fields)
      return machine.press(of('button').id)
    },
    values: () => machine.view.filter((v) => v.kind === 'show').map((v) => v.value),
    rows: () => of('table').value,
  }
}
function infer(t) {
  const x = plan(t)?.[0]
  assert.equal(x?.type, 'program', t)
  return surface(x.source)
}

test('coverage across participants changes after insertion, deletion and undo', () => {
  const { machine, of, insert, rows, values } = infer('도예 모임 일정을 맞추기가 어려워')
  const day = '2031-01-02',
    other = '2031-01-03'
  const add = (person, date) => insert({ 참여자: person, 가능한_날짜: date })
  assert.deepEqual(rows(), [])
  assert.ok(add('A', day))
  assert.deepEqual(rows(), [[day, 1, '비교 대기']])
  assert.equal(add(' A ', day), false)
  assert.ok(add('B', other))
  assert.deepEqual(values(), [2])
  assert.ok(rows().every((r) => r[2] === '일부'))
  assert.ok(add('B', day))
  assert.deepEqual(rows(), [
    [day, 2, '모두 해당'],
    [other, 1, '일부'],
  ])
  assert.ok(add('C', other))
  assert.ok(rows().every((r) => r[2] === '일부'))
  assert.deepEqual(values(), [3])
  machine.press(of('list').id, 3)
  assert.equal(rows()[0][2], '모두 해당')
  machine.undo()
  assert.ok(rows().every((r) => r[2] === '일부'))
  assert.deepEqual(values(), [3])
})

test('the same relation applies to unseen pairs of column names', () => {
  for (const [t, k, v] of [
    ['각 농장에 공통으로 있는 작물을 비교하고 싶어', '농장', '작물'],
    ['여러 수조에 모두 있는 물고기를 알고 싶어', '수조', '물고기'],
    ['모든 지점에 공통으로 있는 메뉴를 알고 싶어', '지점', '메뉴'],
  ]) {
    const { insert, rows } = infer(t)
    for (const [key, value] of [
      ['x', 'a'],
      ['x', 'b'],
      ['y', 'b'],
    ])
      assert.ok(insert({ [k]: key, [v]: value }))
    assert.deepEqual(rows(), [
      ['b', 2, '모두 해당'],
      ['a', 1, '일부'],
    ])
  }
})
test('a repeated observation is never an extra participant, including composite keys', () => {
  const { insert, rows, values } = surface(
    compileOutline('person day@ hour~ | by day hour | cover person | desc person')
  )
  const day = '2029-03-11'
  for (const [person, hour] of [
    ['A', '19:30'],
    ['B', '20:00'],
    ['B', '20:00'],
    ['A', '20:00'],
  ])
    assert.ok(insert({ person, hour, day }))
  assert.deepEqual(values(), [2])
  assert.deepEqual(rows(), [
    [day, '20:00', 2, '모두 해당'],
    [day, '19:30', 1, '일부'],
  ])
  for (const code of [
    'name place | cover place',
    'name place | by place | cover place',
    'name place | by name | cover',
    'name place | by name | cover place | count',
    'name place | by name | cover stranger',
    'name place# | by name | cover place',
    'name place? | by name | cover place',
    'name place | by name | cover place | cover place',
  ])
    assert.equal(compileOutline(code), null, code)
})

test('editable offsets cross midnight in both directions without assuming a date', () => {
  const end = infer('공연이 끝나는 시간을 알고 싶어')
  assert.deepEqual(end.values(), ['—', '—'])
  end.fill({ 시작_시각: '23:55', 소요_분: 5 })
  assert.deepEqual(end.values(), ['00:00', 1])
  end.fill({ 소요_분: 1454 })
  assert.deepEqual(end.values(), ['00:09', 2])
  for (const v of [-2, 0.5]) {
    end.fill({ 소요_분: v })
    assert.deepEqual(end.values(), ['—', '—'])
  }
  const start = infer('배달에 75분이 걸리면 몇 시에 출발해?')
  start.fill({ 종료_시각: '01:14' })
  assert.deepEqual(start.values(), ['23:59', -1])
  start.fill({ 종료_시각: '03:01', 소요_분: 0 })
  assert.deepEqual(start.values(), ['03:01', 0])
  for (const v of ['1.5', '"12"'])
    assert.equal(isProgram('app Bad\nshow bad = clockText(' + v + ')'), false)
})

test('an unavailable source should not be replaced by a misleading local tool', () => {
  for (const t of [
    '옆 방에 있는 박스가 몇 개인지 사진을 보고 자동으로 세어 줘',
    '스마트워치가 실시간으로 심박수를 측정하면 좋겠어',
    '오늘 날씨를 확인하고 달리기를 해도 되는지 알려줘',
    '자동이체 날짜에 계좌로 대신 송금해',
    '지난주에 만든 빵을 먹어도 괜찮은지 궁금해',
    '혈압이 갑자기 이상해지면 감지해 줘',
  ]) {
    assert.ok(missingCapability(t), t)
    assert.equal(designGoal(t), null, t)
    assert.equal(plan(t), null, t)
  }
  for (const t of [
    '내가 직접 측정한 체중을 날짜별로 기록하고 싶어',
    '작년에 찍은 사진 수를 달마다 적을래',
    '식당에 직접 매긴 점수를 비교해서 얼마나 맛있는지 보고 싶어',
    '공연 시간을 입력해서 끝나는 시간이 몇 시인지 알고 싶어',
    '우리 강아지가 약을 먹었는지 가족끼리 자꾸 헷갈려.',
  ])
    assert.equal(missingCapability(t), null, t)
})

test('timestamps on observations can be omitted, without guessing a calendar day', () => {
  const code = compileOutline('dateOf@? timeOf~? value# | mean value')
  const app = surface(code)
  assert.ok(app.insert({ value: 2 }))
  assert.ok(app.insert({ dateOf: '2030-06-07', timeOf: '23:59', value: 6 }))
  assert.deepEqual(app.values(), [4])
  assert.deepEqual(app.of('list').value, [
    ['', '', 2],
    ['2030-06-07', '23:59', 6],
  ])
  app.machine.undo()
  assert.deepEqual(app.values(), [2])
  for (const s of [
    'k d@? | asc d',
    'k t~? | desc t',
    'd@? | unique d',
    'k d@? | by d | count',
    's#?',
    'd@1',
    'd@@?',
  ])
    assert.equal(compileOutline(s), null, s)
  const explicit = infer('매일 회의에 쓰는 시간을 기록해 평균을 알고 싶어')
  assert.equal(explicit.of('button').enabled, false)
  const journal = infer('달리기 시간을 기록해 평균이 궁금해')
  const slot = journal.machine.view.find((p) => p.format === 'date')
  assert.ok(slot)
  assert.equal(slot.value, '')
  assert.ok(journal.insert({}))
})

test('a neutral participle is not a request for a group intersection', () => {
  for (const goal of [
    '다음 달에 있는 일정을 날짜 순서대로 보고 싶어',
    '새해 행사가 있는 날까지 며칠이 남았지?',
    '나중에 있을 학회까지 며칠 남았지?',
    '다음 주에 있는 수업의 시작 시각이 궁금해',
  ])
    assert.ok(!designGoal(goal)?.outline?.includes('cover '), goal)
})
