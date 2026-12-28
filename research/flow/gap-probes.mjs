// Post-freeze arithmetic probes only. No learner, scoring or benchmark writes.
// Run node research/flow/gap-probes.mjs from the repository root.
import assert from 'node:assert/strict'
import { compileSlots } from '../../public/flow-ops.js'
import { createMachine } from '../../public/program.js'

const f = (op, ...args) => ({ op, args, unit: '값', scope: 'scalar' })
const r = (op, ...args) => ({ ...f(op, ...args), scope: 'row' })
const i = (unit) => ({ ...f('input'), unit })
const input = (unit) => ({ ...r('input'), unit })
const p = (unit, value) => ({ ...f(value ? 'fixed' : 'param'), unit, value })
const s = (j) => ({ ...f('sum', j), scope: 'all' })
const probes = []
function run(id, nodes, op = 'append') {
  const probe = { id, slots: nodes, steps: [] }
  probes.push(probe)
  while (nodes.length < 15) nodes.push(f('none'))
  nodes.push(f(op))
  const source = compileSlots(nodes)
  if (!source) throw Error('bad')
  const m = createMachine(source)
  return (params, rows = []) => {
    for (const [k, v] of Object.entries(params)) m.set(k, v)
    for (const row of rows) {
      for (const [k, v] of Object.entries(row)) m.set(k, v)
      m.press('추가')
    }
    const outputs = m.view
      .filter((v) => v.kind === 'show' || v.kind === 'table')
      .map((v) => [v.label, v.value])
    probe.steps.push({ params, rows, outputs })
    return Object.fromEntries(outputs)
  }
}
const pic = run(
  'R05',
  [
    i('거리'),
    i('거리'),
    i('거리'),
    i('거리'),
    f('floorDiv', 0, 2),
    f('floorDiv', 1, 3),
    f('floorDiv', 0, 3),
    f('floorDiv', 1, 2),
    f('mul', 4, 5),
    f('mul', 6, 7),
    f('sub', 8, 9),
    f('mul', 4, 5),
    f('mul', 6, 7),
  ],
  'calculate'
)
const a = pic({ 거리: 30, 거리2: 20, 거리3: 9, 거리4: 6 })
const b = pic({ 거리: 27, 거리2: 18 })
const milk = run('R08', [
  input('수량'),
  p('보유량'),
  p('보유량'),
  p('소요량', 40),
  p('소요량', 180),
  s(0),
  f('mul', 5, 3),
  f('mul', 5, 4),
  f('sub', 1, 6),
  f('sub', 2, 7),
  f('floorDiv', 8, 3),
  f('floorDiv', 9, 4),
  f('lo', 10, 11),
  f('sub', 1, 6),
  f('sub', 2, 7),
])
const c = milk({ 보유량: 500, 보유량2: 1800 }, [{ 수량: 3 }])
const d = milk({}, [{ 수량: 4 }])
const ribbon = run('S10', [
  input('거리'),
  p('소요량'),
  r('floorDiv', 0, 1),
  r('mul', 2, 1),
  r('sub', 0, 3),
  s(2),
])
const e = ribbon({ 소요량: 32 }, [{ 거리: 95 }, { 거리: 63 }, { 거리: 31 }])
const g = ribbon({ 소요량: 31 })
const cookies = run('S16', [
  input('무게'),
  input('보유량'),
  p('개수'),
  p('목표'),
  p('하한'),
  f('div', 3, 2),
  r('mul', 0, 5),
  r('sub', 6, 1),
  r('gt', 7, 4),
])
const h = cookies({ 개수: 12, 목표: 18 }, [
  { 항목: '밀가루', 무게: 180, 보유량: 200 },
  { 항목: '버터', 무게: 90, 보유량: 135 },
  { 항목: '설탕', 무게: 60, 보유량: 80 },
])
const j = cookies({ 목표: 16 })
assert.deepEqual(
  [a, b].map((v) => [v['곱한 값'], v['곱한 값2'], v.차이]),
  [
    [9, 10, -1],
    [9, 8, 1],
  ]
)
assert.deepEqual(
  [c, d].map((v) => [v.잔량, v.잔량2, v['상한 적용']]),
  [
    [380, 1260, 7],
    [220, 540, 3],
  ]
)
assert.deepEqual(
  [e, g].map((v) => [v.합계, v['선택한 기록'].map((row) => row.at(-1))]),
  [
    [3, [31, 31, 31]],
    [6, [2, 1, 0]],
  ]
)
assert.deepEqual(
  [h, j].map((v) => v['선택한 기록'].map(([name, , , need, gap]) => [name, need, gap])),
  [
    [
      ['밀가루', 270, 70],
      ['설탕', 90, 10],
    ],
    [['밀가루', 240, 40]],
  ]
)
console.log(JSON.stringify({ kind: 'post-freeze hand-built numeric checks only', probes }, null, 2))
