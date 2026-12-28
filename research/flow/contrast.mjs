// Development probes only. Each pair changes one phrase and replays the
// same numeric inputs on two machines. Expectations are independent of the VM.
import assert from 'node:assert/strict'
import { compileSlots } from '../../public/flow-ops.js'
import { createMachine } from '../../public/program.js'

const node = (op, args = [], scope = 'scalar', unit = '값') => ({ op, args, scope, unit })
const input = (unit, scope) => node('input', [], scope, unit)
const param = (unit, value) => ({ ...node('param', [], 'scalar', unit), value })
const sum = (i) => node('sum', [i], 'all')
const slots = (bindings) => Array.from({ length: 16 }, (_, i) => bindings[i] ?? node('none'))
const records = {
  0: input('점수', 'row'),
  4: node('rows'),
  9: node('space', [4]),
  10: sum(0),
  15: node('insert', [4, 9]),
}

const probes = []
function probe(pair, variant, text, graph, expression, run) {
  const source = compileSlots(graph)
  assert.ok(source, text)
  const vm = createMachine(source)
  const cases = []
  function step(actions, expected) {
    for (const [op, ...args] of actions) assert.ok(vm[op](...args), text)
    const actual = {}
    for (const label of Object.keys(expected)) {
      const output = vm.view.find((v) => ['show', 'list'].includes(v.kind) && v.label === label)
      assert.ok(output, label)
      actual[label] = output.value
    }
    assert.deepEqual(actual, expected, text)
    cases.push({ actions, expected, actual })
  }
  run(step)
  probes.push({ pair, variant, text, graph, expression, cases })
}

const add = (x) => [
  ['set', '점수', x],
  ['press', '추가'],
]
for (const each of [true, false]) {
  const variant = each ? '건당' : '총합'
  // Only the legacy row compiler supports arithmetic after a reduction.
  probe(
    'cap',
    variant,
    `점수를 기록하고 ${variant} 10점까지만 인정해서 최종 합계를 보여 줘.`,
    each
      ? slots({ ...records, 5: param('상한', 10), 7: node('lo', [0, 5], 'row'), 10: sum(7) })
      : slots({
          0: input('점수', 'row'),
          3: param('상한', 10),
          11: sum(0),
          13: node('lo', [11, 3]),
          15: node('append'),
        }),
    each ? 'sum(min(x, 10) for x in rows)' : 'min(sum(rows), 10)',
    (step) => {
      step(add(9), each ? { 합계: 9 } : { 합계: 9, '상한 적용': 9 })
      step(add(10), each ? { 합계: 19 } : { 합계: 19, '상한 적용': 10 })
      step(add(11), each ? { 합계: 29 } : { 합계: 30, '상한 적용': 10 })
    }
  )
}

for (const inclusive of [true, false]) {
  const variant = inclusive ? '이상' : '미만'
  probe(
    'condition',
    variant,
    `점수를 기록하고 10점 ${variant}인 기록만 합산해 줘.`,
    slots({
      ...records,
      5: param('기준', 10),
      8: node(inclusive ? 'ge' : 'lt', [0, 5], 'row'),
    }),
    inclusive ? 'sum(x for x in rows if x >= 10)' : 'sum(x for x in rows if x < 10)',
    (step) => {
      step(add(9), { 합계: inclusive ? 0 : 9 })
      step(add(10), { 합계: inclusive ? 10 : 9 })
      step(add(11), { 합계: inclusive ? 21 : 9 })
    }
  )
}

for (const edit of [false, true]) {
  const variant = edit ? '수정' : '추가'
  const writes = edit ? { 13: node('select', [4]), 14: node('replace', [4, 13, 9]) } : {}
  probe(
    'write',
    variant,
    `점수 기록을 ${variant}하면 합계가 바로 바뀌게 해 줘.`,
    slots({ ...records, ...writes }),
    edit ? 'rows[index] = x' : 'rows.append(x)',
    (step) => {
      step(add(4), { 합계: 4 })
      step(add(6), { 합계: 10 })
      if (edit) {
        step([['press', '누르면 수정할 기록 선택', 0]], { '수정할 행': 1, 합계: 10 })
        step(
          [
            ['set', '점수', 7],
            ['press', '수정'],
          ],
          {
            합계: 13,
            '누르면 삭제': [[7], [6]],
            '수정할 행': '선택 전',
          }
        )
      } else step(add(7), { 합계: 17, '누르면 삭제': [[4], [6], [7]] })
    }
  )
}

for (const cost of [false, true]) {
  const variant = cost ? '총비용' : '최대 수량'
  probe(
    'purchase',
    variant,
    `예산 10000원으로 최대한 많이 살 때 단가를 넣으면 ${variant}을 알려 줘.`,
    slots({
      0: input('단가'),
      5: param('예산', 10000),
      13: node('floorDiv', [5, 0]),
      14: cost ? node('mul', [13, 0]) : node('none'),
      15: node('calculate'),
    }),
    cost ? 'floor(10000 / price) * price' : 'floor(10000 / price)',
    (step) => {
      for (const [price, quantity, total] of [
        [4999, 2, 9998],
        [5000, 2, 10000],
        [5001, 1, 5001],
      ]) {
        step([['set', '단가', price]], {
          '최대 수량': quantity,
          ...(cost ? { '곱한 값': total } : {}),
        })
      }
    }
  )
}

console.log(JSON.stringify(probes, null, 2))
