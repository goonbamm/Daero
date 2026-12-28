import assert from 'node:assert/strict'
import { readFileSync, openSync, writeSync, closeSync } from 'node:fs'
import { arch, cpus, platform } from 'node:os'
import { inferFlow } from '../../../public/flow.js'
import { compileSlots } from '../../../public/flow-ops.js'
import { score, values, reference } from '../projection/judge.mjs'
import { model, digest } from '../factors/load.mjs'
import { makeReader } from '../factors/reader.js'
import { local } from './load.mjs'
import { makeLocal } from './positions.js'

const bytes = (p) => readFileSync(new URL(p, import.meta.url))
const goals = JSON.parse(bytes('goals.json'))
const [mode, file] = process.argv.slice(2)

function verdict(g, app) {
  if (!g.external) return score(g, app)
  if (app) assert.equal(compileSlots(app.nodes), app.source)
  return { verdict: app ? 'emitted' : 'declined', reason: 'external' }
}

function controls() {
  const refs = JSON.parse(readFileSync(0, 'utf8'))
  const counts = {
    correct: 0,
    declined: 0,
    unit: 0,
    metric: 0,
    scope: 0,
    condition: 0,
    threshold: 0,
    external: 0,
  }
  assert.equal(refs.length, 64)
  for (const g of goals) {
    const item = g.external ? refs[0] : refs[counts.correct]
    const app = { nodes: item.nodes, source: compileSlots(item.nodes) }
    assert.equal(verdict(g, null).verdict, 'declined')
    if (g.external) {
      assert.equal(verdict(g, app).verdict, 'emitted')
      counts.external++
      continue
    }
    assert.equal(item.id, g.id)
    assert.deepEqual(item.values, values(g))
    assert.deepEqual(item.expected, reference(g))
    assert.deepEqual(verdict(g, app), { verdict: 'pass', reason: 'pass', readings: item.expected })
    counts.correct++
    counts.declined++
    const edits = {
      unit: '값',
      scope: g.scope === 'group' ? 'all' : 'group',
      metrics: ['sum', 'mean', 'max'],
    }
    if (g.condition)
      Object.assign(edits, {
        condition: g.condition === 'gt' ? 'ge' : 'gt',
        threshold: g.threshold + 1,
      })
    for (const [field, test] of Object.entries(edits)) {
      const fail = verdict({ ...g, [field]: test }, app)
      assert.equal(fail.verdict, 'wrong')
      assert.equal(fail.reason, field === 'metrics' ? 'metric' : field)
      counts[fail.reason]++
    }
  }
  console.log(JSON.stringify(counts, null, 2))
}

function run() {
  assert(['--collect', '--check', '--replicate'].includes(mode) && file)
  const raw = bytes('lock.json'),
    lock = JSON.parse(raw)
  for (const [path, expected] of Object.entries(lock.files))
    assert.equal(digest(bytes('../../../' + path)), expected, path)
  const tasks = new Map(goals.map((g) => [g.id, g]))
  assert.equal(tasks.size, 80)
  assert.deepEqual([...tasks.keys()].sort(), lock.schedule.map((x) => x[0]).sort())
  const base = model('plus')
  const methods = {
    published: inferFlow,
    plus: makeReader(base),
    pooled: makeLocal(base, local('pooled')),
    aligned: makeLocal(base, local('aligned')),
  }
  assert.deepEqual(Object.keys(methods), lock.arms)
  const header = {
    arms: lock.arms,
    lock: digest(raw),
    replicate: mode === '--replicate',
    unit: 'ns',
  }
  if (mode === '--check') {
    const rows = readFileSync(file, 'utf8')
      .trim()
      .split('\n')
      .map((row) => JSON.parse(row))
    const { environment, started, ...meta } = rows.shift()
    assert.deepEqual(meta, header)
    assert(environment.node && Date.parse(started))
    const end = rows.pop()
    assert(
      end.event === 'end' && end.count === 320 && Date.parse(end.finished) >= Date.parse(started)
    )
    for (const [id, order] of lock.schedule)
      for (const arm of order) {
        const r = rows.shift()
        assert.equal(r.id, id)
        assert.equal(r.arm, arm)
        assert(Number.isSafeInteger(r.ns) && r.ns > 0)
        assert.deepEqual(r.score, verdict(tasks.get(id), r.prediction))
      }
    assert.equal(rows.length, 0)
    console.log('Replayed 320 stored graphs and declines. No inference.')
    return
  }
  const end = Date.parse('2026-12-28T23:12:35.000Z')
  const stop = () => {
    if (!header.replicate && Date.now() >= end) throw Error('Initial window closed')
  }
  stop()
  const fd = openSync(file, 'wx')
  try {
    const put = (r) => writeSync(fd, JSON.stringify(r) + '\n')
    const now = () => new Date().toISOString()
    const environment = {
      node: process.version,
      cpu: cpus()[0].model,
      platform: platform(),
      arch: arch(),
    }
    for (const [i, g] of JSON.parse(bytes('../../flow/reading.json')).entries())
      for (let j = 0; j < 4; j++) methods[lock.arms[(i + j) % 4]](g.text)
    put({ ...header, environment, started: now() })
    const clock = process.hrtime.bigint
    let count = 0
    for (const [id, order] of lock.schedule) {
      const g = tasks.get(id)
      const attempts = []
      for (const arm of order) {
        stop()
        const text = g.text,
          predict = methods[arm]
        const before = clock()
        const prediction = predict(text)
        const ns = Number(clock() - before)
        attempts.push({ id, arm, ns, prediction })
      }
      for (const attempt of attempts) {
        put({ ...attempt, score: verdict(g, attempt.prediction) })
        count++
      }
    }
    put({ event: 'end', count, finished: now() })
    console.log('Recorded', count, 'first attempts.')
  } finally {
    closeSync(fd)
  }
}
if (mode === '--controls') controls()
else run()
