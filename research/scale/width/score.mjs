// Active recording tasks. The predictor receives text only, then a separate VM
// checks the stored graph, the field identity and two successive aggregates.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { makePredictor } from '../../../public/flow.js'
import { compileSlots } from '../../../public/flow-ops.js'
import { createMachine } from '../../../public/program.js'

const read = () => JSON.parse(readFileSync(0, 'utf8'))
const goals = JSON.parse(readFileSync(new URL('goals.json', import.meta.url), 'utf8'))
const edits = [10, 6, 14, 12, 2, 3, 25, 22]
const overall = { sum: [42, 94], mean: [10.5, 11.75], min: [6, 2], max: [14, 25] }
const grouped = {
  sum: [
    [24, 18],
    [51, 43],
  ],
  mean: [
    [12, 9],
    [12.75, 10.75],
  ],
  min: [
    [10, 6],
    [2, 3],
  ],
  max: [
    [14, 12],
    [25, 22],
  ],
}
const metrics = new Set(['sum', 'mean', 'min', 'max', 'count'])

function check(prediction, { unit, op, scope }) {
  if (!prediction) return { result: 'declined' }
  const { nodes, source } = prediction
  const metric = nodes.find((n) => metrics.has(n.op))
  const action = nodes[15].op
  const byName = scope === 'group'
  const got = [nodes[0].unit, metric?.op ?? null, metric?.scope ?? null]
  if (
    nodes[0].op !== 'input' ||
    got[0] !== unit ||
    got[1] !== op ||
    got[2] !== scope ||
    !['append', 'insert'].includes(action) ||
    (action === 'insert' && nodes.filter((n) => n.op === 'key').length !== Number(byName))
  )
    return { result: 'intent', got }
  const readings = []
  try {
    const vm = createMachine(source)
    const key = action === 'append' ? '분류' : '이름'
    for (const [i, value] of edits.entries()) {
      if (byName) assert(vm.set(key, i % 2 ? '나' : '가'))
      assert(vm.set(unit, value))
      assert(vm.press('추가'))
      if (i !== 3 && i !== 7) continue
      const j = Number(i === 7)
      const view = vm.view.find((v) => v.kind === (byName ? 'table' : 'show'))
      readings.push(structuredClone(view.value))
      if (byName) {
        const [a, b] = grouped[op][j]
        assert.deepEqual(view.value, [
          ['가', a],
          ['나', b],
        ])
      } else assert.equal(view.value, overall[op][j])
    }
    return { result: 'pass', got, readings }
  } catch {
    return { result: 'execution', got, readings }
  }
}
function judge(predictions) {
  assert.equal(predictions.length, goals.length)
  const rows = goals.map((g, i) => {
    const prediction = predictions[i]
    if (prediction) {
      assert.equal(prediction.nodes.length, 16)
      assert.equal(compileSlots(prediction.nodes), prediction.source)
    }
    return { id: g.id, prediction, ...check(prediction, g) }
  })
  const counts = Object.fromEntries(
    ['pass', 'intent', 'execution', 'declined'].map((k) => [
      k,
      rows.filter((r) => r.result === k).length,
    ])
  )
  return { counts, rows }
}
function oracle() {
  const keys = read()
  assert.equal(goals.length, 64)
  assert.equal(keys.length, 64)
  const predicted = keys.map((nodes) => ({ nodes, source: compileSlots(nodes) }))
  const outcomes = judge(predicted)
  assert.equal(outcomes.counts.pass, 64)
  for (const [i, p] of predicted.entries()) {
    const g = goals[i]
    assert.equal(check(p, { ...g, op: 'count' }).result, 'intent')
    assert.equal(check({ ...p, source: null }, g).result, 'execution')
    assert.equal(check(null, g).result, 'declined')
  }
  return { pass: 64, wrongIntent: 64, broken: 64, declined: 64 }
}
function predict(single) {
  const model = read()
  const infer = makePredictor(model)
  if (single) {
    assert.equal(model.cases.length, 1)
    return infer(model.cases[0].text)
  }
  assert.deepEqual(
    model.cases.map((c) => c.text),
    goals.map((g) => g.text)
  )
  return judge(goals.map((g) => infer(g.text)))
}
function replay(file) {
  const bytes = readFileSync(file)
  const original = JSON.parse(file.endsWith('.gz') ? gunzipSync(bytes) : bytes)
  const result = judge(original.rows.map((row) => row.prediction))
  assert.deepEqual(result.rows, original.rows)
  assert.deepEqual(result.counts, original.counts)
  return { model: original.model, counts: result.counts, checked: result.rows.length }
}
const [command, ...options] = process.argv.slice(2)
if (command === '--oracle') console.log(JSON.stringify(oracle(), null, 2))
else if (command === '--score' || command === '--ask')
  console.log(JSON.stringify(predict(command === '--ask')))
else if (command === '--replay' && options.length)
  for (const path of options) console.log(JSON.stringify(replay(path)))
else throw Error('Specify --oracle, --score, --ask or --replay with files')
