// Developer-authored compositional probes. Do not pool with the blind requests.
// --gold exercises the VM oracle only and never imports the network.
import assert from 'node:assert/strict'
import { createMachine } from '../../public/program.js'
import { compileIR } from '../../public/transformer-compiler.js'

const f = (name, kind = 'num') => ({ name, kind })
const token = (op, index, value) => ({
  op,
  ...(index === undefined ? {} : { index }),
  ...(value === undefined ? {} : { value }),
})
const pair = (a, b) => [token(a, 0), token(b, 0)]
const view = (vm, kind = 'show') => vm.view.filter((v) => v.kind === kind).map((v) => v.value)
function enter(vm, fields, values) {
  assert.equal(values.length, fields.length)
  fields.forEach(({ name }, i) => assert.ok(vm.set(name, values[i])))
}
const cases = []
function probe(text, held, fields, ops, exercise, mode = 'LOG') {
  cases.push({
    id: 'pair-' + String(cases.length + 1).padStart(2, '0'),
    text,
    pair: held.split('+'),
    expected: { mode, fields, ops },
    exercise,
  })
}
function numeric(first, second) {
  return (vm, add) => {
    add(6)
    add(2)
    assert.deepEqual(view(vm), first)
    add(7)
    assert.deepEqual(view(vm), second)
  }
}
probe(
  '강수량 기록해서 합계와 최댓값 보고 싶어',
  'SUM+MAX',
  [f('강수량')],
  pair('SUM', 'MAX'),
  numeric([8, 6], [15, 7])
)
probe(
  '염도 측정해서 평균과 최솟값 알려줘',
  'MEAN+MIN',
  [f('염도')],
  pair('MEAN', 'MIN'),
  numeric([4, 2], [5, 2])
)
probe(
  '항구별로 어획량 기록해서 17 이상인 것만 합계 보고 싶어',
  'GROUP+GE',
  [f('항구', 'text'), f('어획량')],
  [token('GROUP', 0), token('GE', 1, 17), token('SUM', 1)],
  (vm, add) => {
    add('동', 17)
    add('동', 4)
    add('서', 25)
    assert.deepEqual(view(vm, 'table')[0], [
      ['동', 17],
      ['서', 25],
    ])
    assert.ok(vm.set('어획량_하한', 4))
    assert.deepEqual(view(vm, 'table')[0], [
      ['동', 21],
      ['서', 25],
    ])
  }
)
probe(
  '심부름 적고 중복 없이 완료 체크하고 싶어',
  'UNIQUE+DONE',
  [f('심부름', 'text')],
  [token('UNIQUE', 0), token('DONE')],
  (vm, add) => {
    add('가')
    add('나')
    assert.ok(vm.set('심부름', '가'))
    assert.equal(vm.press('추가'), false)
    assert.ok(vm.press('완료 전환', 1))
    assert.deepEqual(view(vm, 'list')[0], [
      ['○', '가'],
      ['✓', '나'],
    ])
    assert.ok(vm.press('완료 전환', 1))
    assert.equal(view(vm, 'list')[0][1][0], '○')
  }
)
probe(
  '유속 측정해서 평균과 직전과 차이 보고 싶어',
  'DELTA+MEAN',
  [f('유속')],
  pair('MEAN', 'DELTA'),
  numeric([4, -4], [5, 5])
)
probe(
  '별명 모아서 서로 다른 개수 보고 무작위로 하나 골라줘',
  'DISTINCT+PICK',
  [f('별명', 'text')],
  [token('DISTINCT', 0), token('PICK')],
  (vm, add) => {
    assert.equal(vm.press('추첨'), false)
    add('수')
    add('수')
    assert.ok(vm.press('추첨'))
    assert.deepEqual(view(vm), [['수'], 1])
    add('진')
    assert.ok(vm.press('추첨'))
    const [winner, n] = view(vm)
    assert.equal(n, 2)
    assert.ok(['수', '진'].includes(winner[0]))
  }
)
const dates = [
  ['가', '2028-03-15'],
  ['나', '2028-02-09'],
]
probe(
  '강좌와 개강일 적고 중복 없이 빠른 순으로 보고 싶어',
  'ASC+UNIQUE',
  [f('강좌', 'text'), f('개강일', 'date')],
  [token('UNIQUE', 0), token('ASC', 1)],
  (vm, add, enter) => {
    dates.forEach((row) => add(...row))
    enter('가', '2028-01-02')
    assert.equal(vm.press('추가'), false)
    assert.deepEqual(view(vm, 'table')[0], [dates[1], dates[0]])
  }
)
probe(
  '진폭 기록하고 최솟값과 개수 보여줘',
  'COUNT+MIN',
  [f('진폭')],
  [token('MIN', 0), token('COUNT')],
  numeric([2, 2], [2, 3])
)
probe(
  '생산량 기록해서 평균이랑 목표 30까지 남은 양도 보고 싶어',
  'TARGET+MEAN',
  [f('생산량')],
  [token('MEAN', 0), token('TARGET', 0, 30)],
  (vm, add) => {
    add(3)
    add(9)
    assert.deepEqual(view(vm), [6, 18])
    assert.deepEqual(view(vm, 'meter'), [0.4])
    add(12)
    assert.deepEqual(view(vm), [8, 6])
    assert.deepEqual(view(vm, 'meter'), [0.8])
  }
)
probe(
  '의뢰와 접수일 기록하고 최근 순으로 완료 체크하고 싶어',
  'DESC+DONE',
  [f('의뢰', 'text'), f('접수일', 'date')],
  [token('DESC', 1), token('DONE')],
  (vm, add) => {
    add(...dates[1])
    add(...dates[0])
    assert.ok(vm.press('완료 전환', 0))
    assert.deepEqual(view(vm, 'list')[0], [
      ['✓', ...dates[0]],
      ['○', ...dates[1]],
    ])
    assert.ok(vm.press('완료 전환', 0))
    assert.equal(view(vm, 'list')[0][0][0], '○')
  }
)
probe(
  '탁도 기록해서 23 이하인 것만 최댓값 알고 싶어',
  'LE+MAX',
  [f('탁도')],
  [token('LE', 0, 23), token('MAX', 0)],
  (vm, add) => {
    add(14)
    add(23)
    add(42)
    assert.deepEqual(view(vm), [23])
    assert.ok(vm.set('탁도_상한', 20))
    assert.deepEqual(view(vm), [14])
  }
)
probe(
  '시급과 근무량 곱한 값 올림해서 바로 계산해줘',
  'MUL+CEIL',
  [f('시급'), f('근무량')],
  [token('REF', 0), token('REF', 1), token('MUL'), token('CEIL'), token('SHOW')],
  (vm, add, enter) => {
    enter(11, 1.2)
    assert.deepEqual(view(vm), [14])
    enter(17, 2.25)
    assert.deepEqual(view(vm), [39])
  },
  'CALC'
)

const gold = process.argv.includes('--gold')
const infer = gold ? null : (await import('../../public/transformer.js')).infer
const results = cases.map(({ id, text, pair, expected, exercise }) => {
  let result = null,
    reason = null
  try {
    result = gold ? { ir: expected, source: compileIR(expected) } : infer(text)
    assert.ok(result, 'No valid program')
    assert.deepEqual(result.ir, expected, 'Different fields, bindings, literals or operators')
    const vm = createMachine(result.source)
    const fill = (...values) => enter(vm, expected.fields, values)
    exercise(
      vm,
      (...values) => {
        fill(...values)
        assert.ok(vm.press('추가'))
      },
      fill
    )
  } catch (error) {
    reason = error.message
  }
  return {
    id,
    text,
    pair,
    expected,
    gold,
    passed: reason === null,
    reason,
    ir: result?.ir ?? null,
    tokens: result?.tokens ?? null,
    source: result?.source ?? null,
  }
})
console.log(JSON.stringify(results, null, 2))
