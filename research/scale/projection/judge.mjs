// Verify the complete program, then actually add records. The grouping columns
// and requested metrics are inspected by name, never by a favorable order.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual as same } from 'node:util'
import { compileSlots } from '../../../public/flow-ops.js'
import { createMachine } from '../../../public/program.js'

const labels = { sum: '합계', mean: '평균', max: '최댓값', min: '최솟값', count: '건수' }
const legacy = { ...labels, max: '최대', min: '최소' }

export const goals = JSON.parse(readFileSync(new URL('goals.json', import.meta.url)))
export function values(g) {
  const t = g.threshold
  if (t === null) return [5, 4, 16, 11, 1, 2, 23, 21]
  return g.condition === 'ge'
    ? [t - 2, t - 1, t - 3, t - 2, t, t + 3, t - 1, t + 2]
    : [t - 3, t, t, t - 2, t + 2, t + 3, t, t + 2]
}
export function reference(g) {
  const xs = values(g)
  const sum = (vs) => vs.reduce((x, y) => x + y, 0)
  const calc = {
    sum,
    mean: (vs) => sum(vs) / vs.length,
    min: (vs) => Math.min(...vs),
    max: (vs) => Math.max(...vs),
    count: (vs) => vs.length,
  }
  return [4, 8].map((n) => {
    const out = new Map()
    const group = g.scope === 'group'
    const keys = ['가', '나']
    xs.slice(0, n).forEach((x, i) => {
      if ((g.condition === 'gt' && x <= g.threshold) || (g.condition === 'ge' && x < g.threshold))
        return
      const key = group ? keys[i % 2] : 0
      if (!out.has(key)) out.set(key, [])
      out.get(key).push(x)
    })
    const result = (key) => g.metrics.map((m) => (out.has(key) ? calc[m](out.get(key)) : 0))
    return group ? keys.filter((k) => out.has(k)).map((k) => [k, ...result(k)]) : result(0)
  })
}

function intent(g, nodes) {
  const act = nodes[15].op
  if (!['append', 'insert'].includes(act)) return 'action'
  if (nodes[0].op !== 'input' || nodes.filter((n) => n.op === 'input').length !== 1) return 'fields'
  if (nodes[0].unit !== g.unit) return 'unit'
  const metrics = nodes.filter((n) => Object.hasOwn(labels, n.op))
  if (!same(metrics.map((n) => n.op).sort(), [...g.metrics].sort())) return 'metric'
  if (metrics.some((n) => n.scope !== g.scope)) return 'scope'
  if (
    act === 'insert' &&
    nodes.filter((n) => n.op === 'key').length !== Number(g.scope === 'group')
  )
    return 'scope'
  const filters = nodes.filter((n) => ['gt', 'ge', 'le', 'lt'].includes(n.op))
  if (g.condition) {
    if (filters.length !== 1 || filters[0].op !== g.condition) return 'condition'
    const [x, y] = filters[0].args
    if (x !== 0 || nodes[y]?.op !== 'fixed' || nodes[y].value !== g.threshold) return 'threshold'
  } else if (filters.length > 0) return 'condition'
  return null
}

function inspect(view, g, insert) {
  const names = g.metrics.map((m) => (insert ? labels : legacy)[m])
  if (g.scope === 'all') {
    return names.map((label) => {
      const hits = view.filter((v) => v.kind === 'show' && v.label === label)
      if (hits.length !== 1 || !Number.isFinite(hits[0].value)) throw Error('Missing aggregate')
      return hits[0].value
    })
  }
  const t = view.find(
    (v) => v.kind === 'table' && v.label === (insert ? '그룹별 결과' : '분류별 집계')
  )
  if (!t || t.headers.length !== names.length + 1) throw Error('Incorrect table width')
  const indices = names.map((n) => t.headers.indexOf(n))
  if (indices.some((i) => i < 1)) throw Error('Missing table heading')
  return t.value
    .map((r) => [r[0], ...indices.map((i) => r[i])])
    .sort((a, b) => (String(a[0]) < String(b[0]) ? -1 : 1))
}

export function score(g, prediction) {
  if (!prediction) return { verdict: 'declined', reason: 'declined' }
  const { source, nodes } = prediction
  assert.equal(nodes.length, 16)
  assert(source && compileSlots(nodes) === source)
  const reason = intent(g, nodes)
  if (reason) return { verdict: 'wrong', reason }
  const readings = []
  const insert = nodes[15].op === 'insert'
  const name = insert ? '이름' : '분류'
  try {
    const vm = createMachine(source)
    for (const [i, x] of values(g).entries()) {
      if (g.scope === 'group' && !vm.set(name, i % 2 ? '나' : '가'))
        throw Error('Name not accepted')
      if (!vm.set(g.unit, x) || !vm.press('추가')) throw Error('Value not accepted')
      if (i === 3 || i === 7) readings.push(structuredClone(inspect(vm.view, g, insert)))
    }
  } catch {
    return { verdict: 'wrong', reason: 'execution', readings }
  }
  if (!same(readings, reference(g))) return { verdict: 'wrong', reason: 'numeric', readings }
  return { verdict: 'pass', reason: 'pass', readings }
}

function controls(rows) {
  assert.equal(goals.length, 64)
  assert.equal(rows.length, 64)
  const checked = {
    correct: 0,
    declined: 0,
    unit: 0,
    metric: 0,
    scope: 0,
    condition: 0,
    threshold: 0,
  }
  for (const [i, g] of goals.entries()) {
    const a = rows[i]
    assert.equal(a.id, g.id)
    assert.deepEqual(a.values, values(g))
    assert.deepEqual(a.expected, reference(g))
    const prediction = { nodes: a.nodes, source: compileSlots(a.nodes) }
    assert.deepEqual(score(g, prediction), {
      verdict: 'pass',
      reason: 'pass',
      readings: a.expected,
    })
    checked.correct++
    assert.equal(score(g, null).verdict, 'declined')
    checked.declined++
    const changes = {
      unit: '값',
      metrics: ['count', 'min', 'max'],
      scope: g.scope === 'group' ? 'all' : 'group',
    }
    if (g.condition) {
      changes.condition = g.condition === 'ge' ? 'gt' : 'ge'
      changes.threshold = g.threshold + 1
    }
    for (const [k, v] of Object.entries(changes)) {
      const failure = score({ ...g, [k]: v }, prediction)
      assert.equal(failure.verdict, 'wrong')
      assert.equal(failure.reason, k === 'metrics' ? 'metric' : k)
      checked[failure.reason]++
    }
  }
  return checked
}

if (fileURLToPath(import.meta.url) === process.argv[1]) {
  assert.equal(process.argv[2], '--controls')
  console.log(JSON.stringify(controls(JSON.parse(readFileSync(0, 'utf8'))), null, 2))
}
