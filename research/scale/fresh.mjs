// Run the real browser decoder and VM, without the planner fallback.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { makePredictor } from '../../public/flow.js'
import { compileSlots } from '../../public/flow-ops.js'
import { createMachine } from '../../public/program.js'

const bytes = (name) => readFileSync(new URL('./cpu/' + name + '.json', import.meta.url))
const read = (name) => JSON.parse(bytes(name))
const hash = (data) => createHash('sha256').update(data).digest('hex')
const tasks = read('fresh')
assert.equal(tasks.length, 64)
assert.equal(hash(bytes('fresh')), read('fresh-audit').fresh_sha256)

// Independently tabulated for A: 9,5 then 1 and B: 3,13 then 17.
// The last two observations change every overall statistic.
const all = { sum: [30, 48], mean: [7.5, 8], min: [3, 1], max: [13, 17] }
const groups = {
  sum: [
    [14, 16],
    [15, 33],
  ],
  mean: [
    [7, 8],
    [5, 11],
  ],
  min: [
    [5, 3],
    [1, 3],
  ],
  max: [
    [9, 13],
    [9, 17],
  ],
}
const values = [9, 3, 5, 13, 1, 17]
const metrics = new Set(['sum', 'mean', 'min', 'max', 'count'])
function score(prediction, { unit, op, scope }) {
  if (!prediction) return { result: 'declined' }
  const { nodes, source } = prediction
  const metric = nodes.find((n) => metrics.has(n.op))
  const got = [nodes[0].unit, metric?.op ?? null, metric?.scope ?? null]
  const grouped = scope === 'group'
  const action = nodes[15].op
  if (
    nodes[0].op !== 'input' ||
    got[0] !== unit ||
    got[1] !== op ||
    got[2] !== scope ||
    !['insert', 'append'].includes(action) ||
    (action === 'insert' && nodes.filter((n) => n.op === 'key').length !== Number(grouped))
  )
    return { result: 'intent', got }
  try {
    const vm = createMachine(source)
    const key = action === 'append' ? '분류' : '이름'
    for (const [i, value] of values.entries()) {
      if (grouped) assert(vm.set(key, i % 2 ? '나' : '가'))
      assert(vm.set(unit, value))
      assert(vm.press('추가'))
      if (i !== 3 && i !== 5) continue
      const t = i === 3 ? 0 : 1
      const view = vm.view.find((v) => v.kind === (grouped ? 'table' : 'show'))
      if (grouped) {
        const [a, b] = groups[op][t]
        assert.deepEqual(view.value, [
          ['가', a],
          ['나', b],
        ])
      } else assert.equal(view.value, all[op][t])
    }
    return { result: 'pass', got }
  } catch {
    return { result: 'execution', got }
  }
}

const folder = process.argv[2]
if (folder === '--oracle') {
  const graphs = JSON.parse(readFileSync(0, 'utf8'))
  assert.equal(graphs.length, tasks.length)
  for (const [i, nodes] of graphs.entries()) {
    const prediction = { nodes, source: compileSlots(nodes) }
    assert.equal(score(prediction, tasks[i]).result, 'pass', JSON.stringify(tasks[i]))
    assert.equal(score({ ...prediction, source: null }, tasks[i]).result, 'execution')
    assert.equal(score(prediction, { ...tasks[i], op: 'count' }).result, 'intent')
  }
  console.log('64 known graphs passed. Wrong metrics and broken programs failed.')
} else {
  const reports = {}
  function evaluate(name, file) {
    const buf = readFileSync(file)
    const sha = hash(buf)
    if (name !== 'original') assert.equal(sha, read(name + '/int8').browser_weights_sha256)
    const infer = makePredictor(JSON.parse(buf.toString().replace(/^export default /, '')))
    const rows = tasks.map((task) => score(infer(task.text), task))
    const summary = Object.fromEntries(
      ['pass', 'declined', 'intent', 'execution'].map((k) => [
        k,
        rows.filter((r) => r.result === k).length,
      ])
    )
    reports[name] = { sha, summary, rows }
    console.error(name, summary)
  }
  assert(folder, 'Supply the directory containing js-*/candidate.js')
  evaluate('original', new URL('../../public/flow-weights.js', import.meta.url))
  for (const seed of [403, 404, 405])
    for (const kind of ['228k-32768', '228k-300000', 'tune-repeat', 'tune-plain', 'tune-natural']) {
      const name = kind + '-' + seed
      evaluate(name, join(folder, 'js-' + name, 'candidate.js'))
    }
  console.log(JSON.stringify({ fresh_sha256: hash(bytes('fresh')), reports }, null, 2))
}
