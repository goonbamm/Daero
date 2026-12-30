import { test } from 'node:test'
import assert from 'node:assert/strict'
import { probe } from './verify.mjs'
import { createMachine } from '../../public/program.js'

const record = {
  mode: 'record',
  key: 'no',
  flag: 'no',
  write: 'append',
  map: 'x',
  where: 'any',
  reduce: 'sum',
  group: 'no',
  window: 'all',
}
const offer = (source) => [{ type: 'program', source: 'app 독립 검산\n' + source }]
function expect(source, plan, mutations) {
  const out = probe(offer(source), plan)
  assert.equal(out.ok, true, JSON.stringify(out))
  assert.ok(out.steps >= 7)
  for (const [before, after] of mutations) {
    const changed = source.replace(before, after)
    assert.notEqual(source, changed)
    const check = probe(offer(changed), plan)
    assert.equal(check.ok, false, changed)
    assert.notEqual(check.reason, 'vm', changed)
    assert.ok(check.steps > 0)
  }
}

const counter = `state 수 = 0
button 올림 => 수+=1
button 내림 if 수>0 => 수-=1
show 현재 = 수*2
meter 진척 = min(1,수*2/5)`
test('visible step, decrement, saturated goal, undo, replay, and no state leak', () => {
  const app = createMachine(offer(counter)[0].source)
  app.press('올림')
  expect(counter, { mode: 'step', step: 2, goal: 5 }, [
    ['수*2\n', '수*3\n'],
    ['수-=1', '수+=1'],
    [' if 수>0', ''],
    ['2/5', '2/4'],
  ])
  assert.equal(app.read('수'), 1)
  app.undo()
  assert.equal(app.read('수'), 0)
})
test('a button that appears to succeed without state change fails', () => {
  const res = probe(offer(counter.replace('수+=1', '수+=0')), { mode: 'step', step: 2 })
  assert.deepEqual(
    { reason: res.reason, expected: res.expected, actual: res.actual },
    { reason: 'value', expected: 2, actual: 0 }
  )
})
test('predicate boundary and polarity use independent opposite cases', () => {
  const source = `num 값 = 0
check 취소 = false
state 건수 = 0
button 추가 => 건수 += (!취소 && 값>=10 ? 1 : 0)
show 결과 = 건수`
  expect(source, { ...record, where: 'ge', limit: 10, reduce: 'count', flag: 'negative' }, [
    ['>=10', '>10'],
    ['>=10', '>=11'],
    ['!취소', '취소'],
    ['!취소', 'true'],
    ['&&', '||'],
    ['값>=10', 'true'],
  ])
})
test('fractional comparison thresholds after addition', () => {
  expect(
    `num 첫째 = 0
num 둘째 = 0
state 건수 = 0
button 저장 => 건수 += (첫째+둘째<12.25 ? 1 : 0)
show 합 = 건수`,
    { ...record, map: 'add', where: 'lt', limit: 12.25, reduce: 'count' },
    [
      ['<12.25', '<=12.25'],
      ['+둘째', '-둘째'],
    ]
  )
})
test('a grouped product includes only eligible observations', () => {
  expect(
    `text 이름 = ""
num 값 = 0
num 수량 = 0
check 확정 = false
state 기록 = []
button 추가 => 기록=append(기록,[이름,값*수량,확정])
let 대상 = filter(기록,it[2])
table 결과 = ["이름","합계"],sumBy(map(대상,it[1]),map(대상,it[0]))`,
    { ...record, key: 'yes', map: 'mul', flag: 'yes', group: 'yes' },
    [
      ['값*수량', '값+수량'],
      ['it[2]', 'true'],
      ['map(대상,it[0])', 'map(대상,"하나")'],
    ]
  )
})
test('upsert changes an earlier record without moving a key', () => {
  expect(
    `text 이름 = ""
num 금액 = 0
state 기록 = []
let 위치 = index(map(기록,it[0]),이름)
button 추가 => 기록=위치<0?append(기록,[이름,금액]):set(기록,위치,[이름,금액])
list 목록 = map(filter(기록,it[1]>=5),it[0])`,
    { ...record, key: 'yes', where: 'ge', limit: 5, reduce: 'raw', write: 'upsert' },
    [
      ['위치<0', 'true'],
      ['it[1]>=5', 'true'],
    ]
  )
})
test('raw and distinct preserve order', () => {
  const source = `text 이름 = ""
state 기록 = []
button 추가 => 기록 = append(기록,이름)
list 목록 = unique(기록)`
  expect(source, { ...record, key: 'yes', reduce: 'distinct' }, [['unique(기록)', '기록']])
  expect(source.replace('unique(기록)', '기록'), { ...record, key: 'yes', reduce: 'raw' }, [
    ['목록 = 기록', '목록 = unique(기록)'],
  ])
})
test('recent input count, flag before aggregation, and explicit operand order', () => {
  expect(
    `num 처음 = 0
num 비교 = 0
check 제외 = false
state 값들 = []
button 추가 => 값들=append(값들,[처음-비교,제외])
let 요약 = filter(slice(값들,-3),!it[1])
show 평균 = mean(map(요약,it[0]))`,
    { ...record, map: 'sub', flag: 'negative', window: 'last', n: 3, reduce: 'mean' },
    [
      ['-3', '-2'],
      ['-3', '-4'],
      ['처음-비교', '비교-처음'],
      ['mean(', 'sum('],
      ['filter(slice(값들,-3),!it[1])', 'slice(filter(값들,!it[1]),-3)'],
    ]
  )
})
test('shape mismatches, nondeterminism, unknown plans and invalid code cannot pass', () => {
  assert.equal(probe([], record).reason, 'program')
  assert.equal(probe(offer('button 추가 => 금액 = 1'), record).reason, 'vm')
  assert.equal(probe(offer(counter), record).reason, 'inputs')
  assert.equal(
    probe(offer(counter.replace('수+=1', '수+=random()')), { mode: 'step', step: 2 }).reason,
    'nondeterministic'
  )
  assert.equal(probe(offer(counter), { ...record, window: 'last', n: 300 }).reason, 'unsupported')
  assert.equal(probe(offer(counter), { ...record, map: 'bad' }).reason, 'unsupported')
})

test('a full six-observation window must actually evict the oldest input', () => {
  expect(
    `num 값 = 0
state 내역 = []
button 저장 => 내역=append(내역,값)
show 총합 = sum(slice(내역,-6))`,
    { ...record, window: 'last', n: 6 },
    [
      ['-6', '-5'],
      ['-6', '-7'],
      ['slice(내역,-6)', '내역'],
    ]
  )
})
test('nonzero denominator, ordered division and extrema', () => {
  const text = `num 첫째 = 0
num 둘째 = 0
state 이력 = []
button 추가 if 둘째!=0 => 이력=append(이력,첫째/둘째)
show 최대 = len(이력)?max(이력):0`
  expect(text, { ...record, map: 'div', reduce: 'high' }, [
    ['첫째/둘째', '둘째/첫째'],
    ['max(이력)', 'min(이력)'],
    ['max(이력)', '이력[0]'],
  ])
  expect(text.replace('max(이력)', 'min(이력)'), { ...record, map: 'div', reduce: 'low' }, [
    ['min(이력)', 'max(이력)'],
  ])
})
test('unsupported output shape and omitted goal cannot be certified', () => {
  assert.equal(
    probe(offer(counter.split('\nmeter')[0]), { mode: 'step', step: 2, goal: 10 }).reason,
    'goal'
  )
  assert.equal(
    probe(offer(counter.replace('show 현재', 'let 현재')), { mode: 'step', step: 2 }).reason,
    'output'
  )
})
test('signed thresholds on multiplied values detect inclusive vs strict bounds', () => {
  const source = `num 가 = 0
num 나 = 0
state 건수 = 0
button 기록 => 건수+=(가*나<=-3?1:0)
show 결과 = 건수`
  const plan = { ...record, map: 'mul', where: 'le', limit: -3, reduce: 'count' }
  expect(source, plan, [
    ['<=-3', '<-3'],
    ['가*나', '가'],
  ])
  expect(source.replace('<=-3', '>-3'), { ...plan, where: 'gt' }, [
    ['>-3', '>=-3'],
    ['가*나', '가'],
  ])
})
