// Check every graph with Flow's original compiler and holdout fingerprinting.
// Independently calculate expected values on a reproducible sample of actions.
// This tests graph semantics and literal binding, not Korean intent alignment.
import assert from 'node:assert/strict'
import { createReadStream } from 'node:fs'
import { createInterface } from 'node:readline'
import { createGunzip } from 'node:zlib'
import { compileSlots } from '../../public/flow-ops.js'
import { createMachine } from '../../public/program.js'
import { compare } from '../flow/novelty.mjs'

const arithmetic = {
  add: (a, b) => a + b,
  sub: (a, b) => a - b,
  mul: (a, b) => a * b,
  div: (a, b) => a / b,
  floorDiv: (a, b) => Math.floor(a / b),
  discount: (a, b) => (a * (100 - b)) / 100,
  markup: (a, b) => (a * (100 + b)) / 100,
  lo: Math.min,
  hi: Math.max,
  clamp: (a, b, c) => Math.max(b, Math.min(a, c)),
}
const predicates = {
  ge: (a, b) => a >= b,
  le: (a, b) => a <= b,
  gt: (a, b) => a > b,
  lt: (a, b) => a < b,
}
const total = (xs) => xs.reduce((s, x) => s + x, 0)
const reductions = {
  sum: total,
  mean: (xs) => total(xs) / xs.length,
  count: (xs) => xs.length,
  max: (xs) => Math.max(...xs),
  min: (xs) => Math.min(...xs),
}

function checkNumber(actual, expected) {
  assert(Number.isFinite(expected) && Number.isFinite(actual))
  assert(Math.abs(actual - expected) < 1e-7, 'expected ' + expected + ', got ' + actual)
}
const get = (vm, label) => vm.view.find((v) => v.label === label).value
const shows = (vm) => vm.view.filter((v) => v.kind === 'show').map((v) => v.value)

function checkCounter(g, vm) {
  const goal = g[0].op !== 'none'
  const variable = g[1].op === 'input'
  const step = variable ? 3 : 1
  if (goal) assert(vm.set(g[0].unit, 2 * step))
  if (variable) {
    assert(vm.set(g[1].unit, 0))
    assert(!vm.press('늘리기'))
    assert(vm.set(g[1].unit, step))
  }
  const down = g[14].op === 'decrease'
  if (down) assert(!vm.press('줄이기'))
  assert(vm.press('늘리기'))
  assert.equal(get(vm, '현재 값'), step)
  if (goal) assert.equal(get(vm, '남은 양'), step)
  assert(vm.press('늘리기'))
  if (goal) {
    assert(!vm.press('늘리기'))
    assert.equal(get(vm, '상태'), '목표 달성')
  }
  assert.equal(get(vm, '현재 값'), 2 * step)
  assert(down ? vm.press('줄이기') : vm.undo())
  assert.equal(get(vm, '현재 값'), step)
  if (g[13].op === 'clear') {
    assert(vm.press('다시 시작'))
    assert.equal(get(vm, '현재 값'), 0)
  }
}

// Aggregate independent rows using the projection, comparisons and key tuple
// selected by the slots. Use values on either side of the filter and at equality.
function checkLedger(g, vm) {
  const keys = ['이름', '분류'].slice(0, g.filter((n) => n.op === 'key').length)
  const reducers = [g[10], g[12]].filter((n) => n.op !== 'none')
  const hasLeaders = g[11].op === 'leaders'
  const limit = g[5].value ?? 9
  const rows = []
  function check() {
    const groups = new Map()
    if (!keys.length) groups.set('', { key: [], xs: [] })
    for (const { key, x } of rows) {
      if (g[8].op !== 'none' && !predicates[g[8].op](x, limit)) continue
      const id = key.join('/')
      if (!groups.has(id)) groups.set(id, { key, xs: [] })
      groups.get(id).xs.push(g[7].op === 'none' ? x : arithmetic[g[7].op](x, limit))
    }
    const result = [...groups.values()].map(({ key, xs }) => [
      ...key,
      ...reducers.map((n) => (xs.length ? reductions[n.op](xs) : 0)),
    ])
    if (keys.length) assert.deepEqual(get(vm, '그룹별 결과'), result)
    else assert.deepEqual(shows(vm).slice(0, reducers.length), result[0])
    if (hasLeaders) {
      const best = Math.max(...result.map((row) => row[keys.length]))
      assert.deepEqual(
        get(vm, '공동 선두 포함'),
        result.filter((row) => row[keys.length] === best)
      )
    }
  }
  function enter(key, a, b) {
    key = key.slice(0, keys.length)
    keys.forEach((k, i) => assert(vm.set(k, key[i])))
    assert(vm.set(g[0].unit, a))
    if (g[1].op === 'input') assert(vm.set(g[1].unit, b))
    return { key, x: g[6].op === 'none' ? a : arithmetic[g[6].op](a, b) }
  }
  if (keys.length) assert(!vm.press('추가'))
  const neutral = g[6].op === 'mul' ? 1 : 0
  for (const [key, x, b] of [
    [['가', '봄'], limit, neutral],
    [['나', '봄'], limit + 3, neutral],
    [['가', '겨울'], limit - 1, neutral],
    [['가', '봄'], limit + 1, 2],
  ]) {
    rows.push(enter(key, x, b))
    assert(vm.press('추가'))
    check()
  }
  if (g[14].op === 'replace') {
    assert(vm.press('누르면 수정할 기록 선택', 0))
    rows[0] = enter(['나', '봄'], limit + 9, neutral)
    assert(vm.press('수정'))
    check()
  }
  assert(vm.press('누르면 삭제', 1))
  const [deleted] = rows.splice(1, 1)
  check()
  assert(vm.undo())
  rows.splice(1, 0, deleted)
  check()
}

function checkToggle(g, vm) {
  const grouped = g.some((n) => n.scope === 'group')
  for (const k of ['가', '나', '가']) {
    if (grouped) assert(vm.set('분류', k))
    assert(vm.press('추가'))
  }
  for (const [i, first, second] of [
    [0, 1, 0],
    [1, 1, 1],
    [2, 2, 1],
    [0, 1, 1],
  ]) {
    assert(vm.press('완료 전환', i))
    if (grouped)
      assert.deepEqual(get(vm, '분류별 집계'), [
        ['가', 2, first],
        ['나', 1, second],
      ])
    else assert.deepEqual(shows(vm), [3, first + second])
  }
}

// Wiring calculators and ledgers can have derived columns, row filters,
// grouped reductions or an arithmetic expression after reduction.
function checkFormulas(g, vm) {
  const append = g[15].op === 'append'
  const by = g.filter((n) => n.scope === 'group')
  const used = new Set(g.flatMap((n) => n.args))
  const rows = []
  const reduce = (n, records) =>
    records.length ? reductions[n.op](records.map((r) => r[n.args[0]])) : 0
  for (const [j, a] of (append ? [1, 9, 17, 20133] : [13013, 15431]).entries()) {
    const row = []
    const outputs = []
    const key = j === 1 ? '나' : '가'
    let include = true
    for (const [i, n] of g.entries()) {
      const args = n.args.map((k) => row[k])
      if (['input', 'fixed', 'param'].includes(n.op)) {
        const x = n.value ?? (i === 0 ? a : 3)
        assert(vm.set(n.unit, x))
        row[i] = x
      } else if (Object.hasOwn(predicates, n.op)) {
        include &&= predicates[n.op](...args)
      } else if (Object.hasOwn(reductions, n.op)) {
        if (n.scope === 'group') continue
        row[i] = reduce(n, include ? [...rows, row] : rows)
        outputs.push(row[i])
      } else if (Object.hasOwn(arithmetic, n.op)) {
        row[i] = arithmetic[n.op](...args)
        if (['discount', 'markup'].includes(n.op)) row[i] = Number(row[i].toFixed(8))
        if (n.scope === 'scalar' && (!used.has(i) || n.op === 'floorDiv')) outputs.push(row[i])
      } else assert(['append', 'calculate', 'none'].includes(n.op), n.op)
    }
    if (append) {
      if (by.length) assert(vm.set('분류', key))
      assert(vm.press('추가'))
      row.key = key
      if (include) rows.push(row)
    }
    const values = shows(vm)
    assert(outputs.length || by.length)
    assert.equal(values.length, outputs.length)
    values.forEach((value, i) => checkNumber(value, outputs[i]))
    if (by.length) {
      const groups = Map.groupBy(rows, (r) => r.key)
      const result = get(vm, '분류별 집계')
      assert.equal(result.length, groups.size)
      for (const [i, [name, rs]] of [...groups].entries()) {
        assert.equal(result[i][0], name)
        by.forEach((n, k) => checkNumber(result[i][k + 1], reduce(n, rs)))
      }
    }
  }
}
const inspect = {
  insert: checkLedger,
  increase: checkCounter,
  toggle: checkToggle,
  calculate: checkFormulas,
  append: checkFormulas,
}
function checkGraph({ graph: g, text }) {
  assert.equal(g.length, 16)
  const words =
    text
      .normalize('NFC')
      .toLowerCase()
      .replace(/(?<=\d),(?=\d)/g, '')
      .match(/[가-힣a-z]+|[0-9]+(?:\.[0-9]+)?/g) ?? []
  assert(words.length && words.length <= 48)
  for (const [i, n] of g.entries()) {
    assert(
      n.args.length <= 3 &&
        n.args.every((j) => Number.isInteger(j) && j >= 0 && j < i && g[j].op !== 'none')
    )
    if (n.op === 'fixed') {
      assert(Number.isInteger(n.at))
      assert.equal(words[n.at], String(n.value))
    }
  }
  if (g[15].op === 'reject') {
    assert(g.slice(0, 15).every((n) => n.op === 'none'))
    assert.equal(compileSlots(g), null)
  } else {
    assert(!g.some((n) => n.op === 'reject'))
    assert(Object.hasOwn(inspect, g[15].op))
  }
}

const sample = [],
  first = new Map(),
  samples = {},
  failures = []
let seed = 403,
  lineNumber = 0,
  nonReject = 0
async function* read(path) {
  const input = createReadStream(path).pipe(createGunzip())
  for await (const line of createInterface({ input, crlfDelay: Infinity })) {
    lineNumber++
    const item = JSON.parse(line)
    try {
      checkGraph(item)
    } catch (e) {
      throw Error('row ' + lineNumber + ': ' + e.message)
    }
    const graph = item.graph
    const op = graph[15].op
    if (op !== 'reject') {
      // Uniform reservoir over executable rows plus the first of every action.
      nonReject++
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
      const slot = nonReject <= 1500 ? nonReject - 1 : Math.floor((seed * nonReject) / 2 ** 32)
      const data = { graph, lineNumber, op }
      if (slot < 1500) sample[slot] = data
      if (!first.has(op)) first.set(op, data)
    }
    yield graph
  }
}
const { training } = await compare(read(process.argv[2]), [])
for (const { graph, lineNumber, op } of new Set([...sample, ...first.values()])) {
  samples[op] = (samples[op] ?? 0) + 1
  try {
    const vm = createMachine(compileSlots(graph))
    for (const n of graph) if (n.op === 'fixed') assert.equal(vm.read(n.unit), n.value)
    inspect[op](graph, vm)
  } catch (e) {
    if (failures.length < 4) console.error(lineNumber, op, e)
    failures.push(lineNumber)
  }
}
const passed =
  training.failures === 0 && training.withheld.every((x) => x.both === 0) && !failures.length
console.log(
  JSON.stringify({ passed, training, replay: { samples, failedRows: failures } }, null, 2)
)
if (!passed) process.exitCode = 1
