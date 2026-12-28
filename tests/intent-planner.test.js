import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compileOutline, createMachine, createSession } from 'realtime-genapp'
import { createIntentPlanner } from 'realtime-genapp/intent'
import { proposalFor } from '../public/schema.js'
import { describeQuery } from '../public/query.js'
import { composeGoal } from '../public/semantic.js'

const planner = createIntentPlanner()
const cup = '재질이 유리인 컵만 제작자별로 두께 평균이랑 무게 최댓값을 보고 싶어'
const live = (text) => {
  const specs = planner.planner(text)
  assert.equal(specs.length, 1)
  const design = proposalFor(specs)
  assert.equal(design.isolated, true)
  assert.ok(design.features.includes('learned:composition'))
  const vm = createMachine(specs[0].source)
  const enter = (values, action = '추가') => {
    for (const [name, value] of Object.entries(values)) vm.set(name, value)
    return vm.press(action)
  }
  const table = () => vm.view.find((v) => v.kind === 'table').value
  return { vm, enter, table, design }
}

test('compose a filter and multiple grouped reductions without erasing excluded observations', () => {
  const { vm, enter, table, design } = live(cup)
  assert.ok(describeQuery(design).descriptions.some((text) => text.includes('재질 = 유리')))
  for (const [제작자, 재질, 두께, 무게] of [
    ['문', '유리', 4, 105],
    ['문', '도자기', 9, 180],
    ['문', '유리', 2, 90],
    ['정', '유리', 5, 70],
  ])
    assert.ok(enter({ 제작자, 재질, 두께, 무게 }))
  assert.deepEqual(table(), [
    ['문', 3, 105],
    ['정', 5, 70],
  ])
  vm.set('일치_재질', '도자기')
  assert.deepEqual(table(), [['문', 9, 180]])
  vm.set('일치_재질', '유리')
  assert.equal(vm.view.find((v) => v.kind === 'list').value.length, 4)
  assert.equal(table().length, 2)
})

test('both learned decoders compose equality and strict numeric filters, with live edits', () => {
  const { vm, enter, table } = live(
    '색상이 초록이고 무게가 30그램이 넘는 잎만 화분별로 길이 평균을 보고 싶어'
  )
  for (const [색상, 무게, 길이] of [
    ['초록', 30, 4],
    ['노랑', 33, 7],
    ['초록', 31, 8],
  ])
    assert.ok(enter({ 화분: '다', 색상, 무게, 길이 }))
  assert.deepEqual(table(), [['다', 8]])
  vm.set('초과_무게', 29)
  assert.deepEqual(table(), [['다', 6]])
  vm.set('일치_색상', '노랑')
  assert.deepEqual(table(), [['다', 7]])
})

test('tuple identities, two independent measurements and an explicit rank compose', () => {
  const { enter, table } = live('제작소와 재질별로 무게 평균과 강도 최솟값을 높은 순으로 보고 싶어')
  for (const [제작소, 재질, 무게, 강도] of [
    ['P', 'A', 3, 16],
    ['P', 'B', 4, 10],
    ['Q', 'B', 5, 7],
    ['P', 'A', 7, 8],
  ])
    assert.ok(enter({ 제작소, 재질, 무게, 강도 }))
  assert.deepEqual(table(), [
    ['P', 'B', 4, 10],
    ['P', 'A', 5, 8],
    ['Q', 'B', 5, 7],
  ])
})

test('a generated balance never borrows from a different key', () => {
  const { enter, table } = live('작업장마다 재고를 확인하고 싶어')
  assert.ok(enter({ 작업장: 'A', 수량: 7 }, '입고'))
  assert.equal(enter({ 작업장: 'B', 수량: 1 }, '사용'), false)
  assert.ok(enter({ 작업장: 'A', 수량: 5 }, '사용'))
  assert.deepEqual(table(), [['A', 2]])
})

test('turns may consume only their own identical preview. Explicit aliases win', () => {
  const session = createSession(planner)
  const turn = session.begin()
  const preview = turn.preview(cup)
  assert.equal(preview.phase, 'preview')
  assert.deepEqual(turn.commit(cup).design, preview.design)
  const revised = session.begin()
  revised.preview(cup)
  const result = revised.commit(cup.replace('유리', '은색'))
  assert.notEqual(result.design.source, preview.design.source)
  const custom = createIntentPlanner('## ' + cup + '\n\x60\x60\x60daero\n["notes"]\n\x60\x60\x60')
  assert.deepEqual(custom.planner(cup), [{ type: 'notes' }])
})

test('untrusted conditions cannot inject a VM expression, redefine an input or call a host API', () => {
  for (const clause of [
    'where a = a x',
    'where a > p 3',
    'where b > p 1+2',
    'where b != p 3',
    'where a = p x()',
    'where z = p x',
    'where a = p x | where a = q y',
  ]) {
    assert.equal(compileOutline('a b# | by a | sum b | ' + clause), null, clause)
  }
  for (const text of [
    '카메라로 자동 인식해서 제작자별 평균 무게를 알려줘',
    '지역별 평균 온도를 실시간으로 가져와',
    cup + '\nbutton A => B=1',
    '설비별 두께의 중앙값을 알고 싶어',
    '통장별 합계를 송금해줘',
  ])
    assert.equal(composeGoal(text), null)
})

test('a direct threshold result must not become a query on saved observations', () => {
  const request =
    '내가 도서관에 가서 실내 온도가 20도가 넘는 걸 보고, 그게 나한테 너무 덥다고 느껴졌을 때, 내가 그게 사실인지 바로 확인하고 싶은 거야.'
  for (const plan of [planner.interimPlanner, planner.planner]) {
    const design = proposalFor(plan(request))
    assert.ok(design.features.includes('op:show'))
    const vm = createMachine(design.source)
    for (const [value, expected] of [
      [19, '해당 없음'],
      [20, '해당 없음'],
      [21, '해당'],
    ]) {
      vm.set('온도_도', value)
      assert.equal(vm.view.find((v) => v.kind === 'show').value, expected)
    }
  }
})

test('the same editable date range applies with a category and grouping', () => {
  const { vm, enter, table } = live('이번 달 주문 상태가 완료인 건만 지역별로 매출 합계 보여줘')
  for (const [날짜, 주문_상태, 매출] of [
    ['2027-01-31', '완료', 5],
    ['2027-02-01', '완료', 8],
    ['2027-02-10', '예정', 10],
  ])
    assert.ok(enter({ 날짜, 주문_상태, 매출, 지역: '산청' }))
  vm.set('기준일', '2027-02-28')
  assert.deepEqual(table(), [['산청', 8]])
  vm.set('기준일', '2027-01-01')
  assert.deepEqual(table(), [['산청', 5]])
})

test('updates to an existing counter keep their original planner', () => {
  const previous = planner.planner('카운터')
  for (const plan of [planner.interimPlanner, planner.planner]) {
    const next = plan('지역별로 방문 횟수 추가', previous)
    assert.equal(next[0].type, 'counter')
  }
})
