// One call per method and request. The archive mode intentionally skips
// prediction. The original graph is recompiled and run by the same JS VM.
import assert from 'node:assert/strict'
import { readFileSync, openSync, closeSync, writeSync } from 'node:fs'
import { cpus, arch, platform } from 'node:os'
import weights from '../../../public/flow-weights.js'
import { compileSlots } from '../../../public/flow-ops.js'
import { reference, values, score } from '../projection/judge.mjs'
import { pair } from '../projection/pair.mjs'
import { digest, reader, model } from './load.mjs'

const [mode, file] = process.argv.slice(2)
const raw = (path) => readFileSync(new URL(path, import.meta.url))
const read = (path) => JSON.parse(raw(path))
const goals = read('goals.json')
const tasks = new Map(goals.map((g) => [g.id, g]))
assert.equal(tasks.size, 80)
const dev = read('../../flow/reading.json')
const end = Date.parse('2026-12-28T23:12:35.000Z')

function judge(g, prediction) {
  if (!g.external) return score(g, prediction)
  if (prediction) assert(prediction.source && compileSlots(prediction.nodes) === prediction.source)
  return { verdict: prediction ? 'emitted' : 'declined', reason: 'external' }
}

function controls(input) {
  const report = {
    correct: 0,
    declined: 0,
    unit: 0,
    metric: 0,
    scope: 0,
    condition: 0,
    threshold: 0,
    external: 0,
  }
  const eligible = goals.filter((g) => !g.external)
  assert.equal(eligible.length, 64)
  assert.equal(input.length, eligible.length)
  for (const [i, g] of eligible.entries()) {
    const { id, nodes, values: xs, expected } = input[i]
    assert.equal(id, g.id)
    assert.deepEqual(xs, values(g))
    assert.deepEqual(expected, reference(g))
    const prediction = { nodes, source: compileSlots(nodes) }
    assert.deepEqual(judge(g, prediction), { verdict: 'pass', reason: 'pass', readings: expected })
    report.correct++
    assert.equal(judge(g, null).verdict, 'declined')
    report.declined++
    const errors = {
      unit: '값',
      metrics: ['max', 'min', 'mean'],
      scope: g.scope === 'all' ? 'group' : 'all',
    }
    if (g.condition) {
      errors.condition = g.condition === 'ge' ? 'gt' : 'ge'
      errors.threshold = g.threshold + 1
    }
    for (const [k, x] of Object.entries(errors)) {
      const result = judge({ ...g, [k]: x }, prediction)
      const reason = k === 'metrics' ? 'metric' : k
      assert.equal(result.verdict, 'wrong')
      assert.equal(result.reason, reason)
      report[reason]++
    }
  }
  const nodes = input[0].nodes
  for (const g of goals.filter((x) => x.external)) {
    assert.equal(judge(g, null).verdict, 'declined')
    assert.equal(judge(g, { nodes, source: compileSlots(nodes) }).verdict, 'emitted')
    report.external++
  }
  return report
}

function main() {
  assert(['--check', '--collect', '--replicate'].includes(mode))
  assert(file)
  const lock = read('lock.json')
  for (const [path, hash] of Object.entries(lock.files))
    assert.equal(digest(raw('../../../' + path)), hash, path)
  const header = {
    lock: digest(raw('lock.json')),
    arms: lock.arms,
    unit: 'ns',
    replicate: mode === '--replicate',
  }
  const { schedule } = lock
  assert.deepEqual([...tasks.keys()].sort(), schedule.map((x) => x[0]).sort())
  if (mode === '--check') {
    model('corpus')
    model('plus')
    const rows = readFileSync(file, 'utf8')
      .trim()
      .split('\n')
      .map((row) => JSON.parse(row))
    const { started, environment, ...head } = rows.shift()
    assert(environment.node && Date.parse(started))
    assert.deepEqual(head, header)
    const footer = rows.pop()
    assert.equal(footer.count, 320)
    assert.equal(footer.event, 'end')
    for (const [id, order] of schedule)
      for (const arm of order) {
        const trial = rows.shift()
        assert.equal(trial.id, id)
        assert.equal(trial.arm, arm)
        assert(Number.isSafeInteger(trial.ns) && trial.ns > 0)
        assert.deepEqual(judge(tasks.get(id), trial.prediction), trial.score)
      }
    assert.equal(rows.length, 0)
    console.log('Replayed all 320 frozen decisions without new inference.')
    return
  }
  const guard = () => {
    if (mode === '--collect' && Date.now() >= end)
      throw Error('First-exposure collection window closed')
  }
  guard()
  const { original: published, projected } = pair(weights)
  const methods = { published, projected, corpus: reader('corpus'), plus: reader('plus') }
  assert.deepEqual(Object.keys(methods), lock.arms)
  const environment = {
    node: process.version,
    cpu: cpus()[0].model,
    platform: platform(),
    arch: arch(),
  }
  const fd = openSync(file, 'wx')
  const put = (row) => writeSync(fd, JSON.stringify(row) + '\n')
  const now = () => new Date().toISOString()
  try {
    for (const [i, { text }] of dev.entries()) {
      for (let j = 0; j < 4; j++) methods[lock.arms[(i + j) % 4]](text)
    }
    const clock = process.hrtime.bigint
    let count = 0
    put({ ...header, started: now(), environment })
    for (const [id, order] of schedule) {
      const g = tasks.get(id)
      const answers = []
      for (const arm of order) {
        guard()
        const infer = methods[arm],
          text = g.text
        const start = clock()
        const prediction = infer(text)
        const ns = Number(clock() - start)
        answers.push({ arm, id, prediction, ns })
      }
      // Keep action checks outside every measured call.
      for (const row of answers) {
        put({ ...row, score: judge(g, row.prediction) })
        count++
      }
    }
    put({ event: 'end', count, finished: now() })
    console.log('Stored', count, 'attempts.')
  } finally {
    closeSync(fd)
  }
}

if (mode === '--controls')
  console.log(JSON.stringify(controls(JSON.parse(readFileSync(0, 'utf8'))), null, 2))
else main()
