import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { build } from '../compact/compiler.mjs'
const read = (f) => JSON.parse(readFileSync(f + '.json'))
const cases = [...read('generated'), ...read('control/generated')]
const rows = [...read('base').rows, ...read('control/base').rows]
const review = read('review')
const tests = {
  33: [
    [12, 20, false],
    [13, 21, true],
  ],
  35: [
    [7, 6],
    [4, -3],
  ],
  36: [
    [10, 5, true],
    [12, 6, false],
  ],
  38: [
    [2, 2],
    [14, 5],
  ],
  39: [
    [9, 27, false],
    [10, 30, true],
  ],
}
const failures = {
  31: '버튼이 없고 한 계산식에서 두 연산을 모두 적용합니다.',
  32: '곱한 값에서 6을 빼지 않습니다.',
  34: '두 버튼이 서로 다른 상태를 바꿉니다.',
  37: '실행 가능한 출력이 없습니다.',
  40: '두 증감 버튼을 만들지 못했습니다.',
}
const graded = cases.map((item, i) => {
  const { id, text, src } = item
  assert.equal(rows[i].id, id)
  assert.equal(rows[i].text, text)
  if (id <= 30) {
    const r = review.find((x) => x.id === id)
    assert.ok(r.copygraph && r.public && r.dynamics)
    return {
      ...item,
      passed: r.copygraph === 'PASS',
      note: (id <= 20 ? '복합 자유 요청' : '수치·상태 보조 시험') + ' · ' + r.copygraph,
    }
  }
  if (tests[id]) {
    const { machine: m } = build(src)
    const fields = m.view.filter((x) => x.kind === 'num')
    assert.equal(fields.length, 1)
    for (const [x, y, alert] of tests[id]) {
      assert.ok(m.set(fields[0].label, x))
      assert.equal(m.view.filter((v) => v.kind === 'show').at(-1).value, y)
      if (alert != null) assert.equal(m.view.find((v) => v.kind === 'alert').enabled, alert)
    }
  }
  assert.ok(tests[id] || failures[id])
  return {
    ...item,
    passed: !!tests[id],
    note:
      '추가 진단 · 짧은 문장 (본시험 제외) · ' +
      (failures[id] || read('control')[i - 30].checks.join(' / ')),
  }
})
writeFileSync('graded.json', JSON.stringify(graded, null, 2) + '\n')
const result = {}
for (const [label, start, end] of [
  ['free', 0, 20],
  ['focused', 20, 30],
  ['diagnostic', 30, 40],
]) {
  const summary = (result[label] = {})
  for (const k of ['public', 'dynamics', 'copygraph']) {
    const batch = rows.slice(start, end)
    const ms = batch.flatMap((r) => r[k].ms).sort((a, b) => a - b)
    const passed = batch.filter((r) =>
      r.id <= 30
        ? review.find((x) => x.id === r.id)[k] === 'PASS'
        : k === 'copygraph' && tests[r.id]
    )
    summary[k] = {
      n: batch.length,
      ready: batch.filter((r) => r[k].status === 'program').length,
      passed: passed.map((x) => x.id),
      median: (ms[ms.length / 2 - 1] + ms[ms.length / 2]) / 2,
      p95: ms[Math.ceil(ms.length * 0.95) - 1],
    }
  }
}
console.log(result)
writeFileSync('summary.json', JSON.stringify(result, null, 2) + '\n')
