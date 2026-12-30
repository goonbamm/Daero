// Replace only the old predictor with manually supplied, normalized nodes.
// This diagnostic checks the final numeric output and alarm bit, not labels.
import { lower } from '../copygraph/browser.mjs'
import { build } from '../compact/compiler.mjs'
import { cases } from './cases.mjs'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const rows = []
function check(id, spec, buttons = {}) {
  const idCase = id
  const nodes = spec.map((x, id) => {
    if (typeof x === 'string') return { op: 'field', id, value: x, inputs: [] }
    if (typeof x === 'number') return { op: 'num', id, value: String(x), inputs: [] }
    const [op, ...inputs] = x
    return {
      op,
      id,
      value: op === 'start' ? Object.keys(cases.find((c) => c.id === idCase).plan.memory)[0] : '',
      inputs,
    }
  })
  const { machine: m } = build(lower(nodes))
  const log = []
  for (const step of cases.find((c) => c.id === id).steps) {
    if (typeof step === 'string') {
      const actual = m.press(buttons[step.replace(/^-/, '')])
      log.push({ step, actual, expected: !step.startsWith('-') })
    } else
      for (const [key, value] of Object.entries(step)) {
        if (key[0] === '=' || key[0] === '!') {
          const actual =
            key[0] === '!'
              ? m.view.find((v) => v.kind === 'alert')?.enabled
              : m.view.filter((v) => v.kind === 'show').at(-1)?.value
          log.push({ step: key, expected: value, actual })
        } else assert.ok(m.set(key, value))
      }
  }
  rows.push({ id, nodes, log, pass: log.every((x) => x.expected === x.actual) })
}
check(21, ['흙값', '소성비', ['add', 0, 1], '작품수', ['mul', 2, 3], 80000, ['gt', 4, 5]])
check(22, [13, ['start', 0], ['inc', 1], ['dec', 1], 18, ['ge', 1, 4]], {
  합류: '참가자추가',
  귀가: '참가자차감',
})
check(23, ['수확량', '탈락량', '시식용', '상자당', ['sub', 0, 1], ['sub', 4, 2], ['div', 5, 3]])
check(24, [27, ['start', 0], ['dec', 1], ['inc', 1], 4, ['le', 1, 4]], {
  대여: '패들차감',
  반납: '패들추가',
})
check(25, [
  '롤당',
  '롤수',
  ['mul', 0, 1],
  '택배비',
  ['add', 2, 3],
  '쿠폰',
  ['sub', 4, 5],
  '인원',
  ['div', 6, 7],
])
check(26, [
  '일반권',
  '청소년권',
  12000,
  7500,
  ['mul', 0, 2],
  ['mul', 1, 3],
  ['add', 4, 5],
  150000,
  ['ge', 6, 7],
])
check(27, [46, ['start', 0], 5, ['inc', 1, 2], 100, ['ge', 1, 4], ['reset', 1]], {
  추가: '땀추가',
  처음으로: '땀초기화',
})
check(28, [
  '현재',
  '비상용',
  ['sub', 0, 1],
  '화분',
  '급수량',
  ['mul', 3, 4],
  ['div', 2, 5],
  2,
  ['lt', 6, 7],
])
check(29, [8, ['start', 0], ['inc', 1], ['dec', 1], ['reset', 1]], {
  접수: '대기추가',
  전달: '대기차감',
  마감: '대기초기화',
})
check(30, [
  '예약',
  '무료',
  ['sub', 0, 1],
  '시간당',
  ['mul', 2, 3],
  '장비비',
  ['add', 4, 5],
  95000,
  ['gt', 6, 7],
])
console.log('Old decoder, normalized oracle', rows.filter((r) => r.pass).length)
assert.deepEqual(
  rows.filter((r) => !r.pass).map((r) => r.id),
  [23, 29]
)
fs.writeFileSync('isolation.json', JSON.stringify(rows, null, 2) + '\n')
