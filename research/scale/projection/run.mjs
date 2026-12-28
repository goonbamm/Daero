// First attempts only. Use --check to inspect saved observations without
// another forward pass. The prompt is the only per-request predictor input.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, openSync, writeSync, closeSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { cpus, arch, platform } from 'node:os'
import weights from '../../../public/flow-weights.js'
import { goals, score } from './judge.mjs'
import { pair } from './pair.mjs'

const [mode, name, path, cache] = process.argv.slice(2)
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const bytes = (name) => readFileSync(new URL(name, import.meta.url))
const dev = JSON.parse(bytes('../../flow/reading.json'))
const archived = mode === '--check'
const smoke = mode === '--development'
const live = name === 'published'
assert(['--check', '--collect', '--development'].includes(mode))
assert(['published', '228k', '2m'].includes(name))
assert(path)
assert.equal(live, !cache)
const lock = smoke ? null : JSON.parse(bytes('lock.json'))
const expected = smoke ? null : hash(bytes('lock.json'))
if (lock) {
  for (const [key, v] of Object.entries(lock.files)) {
    assert.equal(hash(bytes('../../../' + key)), v, key)
  }
}
const schedule = smoke
  ? dev.map((_, i) => ['dev' + i, i % 2 ? 'projected' : 'original'])
  : lock.schedule
const tasks = smoke
  ? dev.map((g, i) => ({
      id: 'dev' + i,
      text: g.text,
      unit: g.unit,
      metrics: [g.op],
      scope: g.scope,
      condition: null,
      threshold: null,
    }))
  : goals
const byId = new Map(tasks.map((g) => [g.id, g]))
assert.deepEqual([...byId.keys()].sort(), schedule.map((x) => x[0]).sort())

const buf = live ? null : gunzipSync(readFileSync(cache), { maxOutputLength: 10000000 })
const model = live ? weights : JSON.parse(buf)
const digest = live ? hash(bytes('../../../public/flow-weights.js')) : model.weights
if (lock) assert.equal(digest, lock.weights[name])
if (!live) {
  assert.deepEqual(
    model.cases.map((r) => r.text),
    tasks.map((g) => g.text)
  )
  assert(process.execArgv.some((x) => x.endsWith('/replay.mjs')))
} else assert(!process.execArgv.some((x) => x.endsWith('/replay.mjs')))
const header = {
  model: name,
  lock: expected,
  weights: digest,
  scores: buf ? hash(buf) : null,
  threeHundredK: !live,
  timed: live,
  unit: live ? 'ns' : null,
  development: smoke,
}
function arms(first) {
  assert(first === 'original' || first === 'projected')
  return first === 'original' ? ['original', 'projected'] : ['projected', 'original']
}

function verify() {
  const data = readFileSync(path, 'utf8')
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s))
  const { environment, started, ...info } = data.shift()
  assert(environment.node && Date.parse(started))
  assert.deepEqual(info, header)
  const end = data.pop()
  assert(end.event === 'end' && end.count === 2 * tasks.length)
  assert(Date.parse(end.finished) >= Date.parse(started))
  assert.equal(data.length, 2 * tasks.length)
  const decoders = live ? null : pair(model)
  for (const [id, first] of schedule) {
    const g = byId.get(id)
    for (const arm of arms(first)) {
      const row = data.shift()
      assert.equal(row.id, id)
      assert.equal(row.arm, arm)
      assert(live ? Number.isSafeInteger(row.ns) && row.ns > 0 : row.ns === null)
      if (decoders) assert.deepEqual(decoders[arm](g.text), row.prediction, id + ' ' + arm)
      assert.deepEqual(score(g, row.prediction), row.score)
    }
  }
  assert.equal(data.length, 0)
  console.log(name, end.count, 'archived graphs and results verified')
}

function collect() {
  const fd = openSync(path, 'wx')
  const put = (x) => writeSync(fd, JSON.stringify(x) + '\n')
  const clock = () => process.hrtime.bigint()
  const environment = {
    node: process.version,
    platform: platform(),
    arch: arch(),
    cpu: cpus()[0].model,
    torch: live ? null : model.torch,
  }
  const decoders = pair(model)
  const counts = { original: 0, projected: 0 }
  // Two rounds of the same 32 published development prompts. No new
  // question is used to warm a model or to calibrate a timing threshold.
  if (live)
    for (let r = 0; r < 2; r++)
      for (const { text } of dev)
        for (const arm of arms(r === 0 ? 'original' : 'projected')) decoders[arm](text)
  put({ ...header, environment, started: new Date().toISOString() })
  let count = 0
  for (const [id, first] of schedule) {
    const g = byId.get(id)
    // Complete both calls before any app interaction or outcome checks.
    const answers = []
    for (const arm of arms(first)) {
      const infer = decoders[arm]
      const start = live ? clock() : null
      const prediction = infer(g.text)
      const ns = live ? Number(clock() - start) : null
      answers.push({ id, arm, ns, prediction })
    }
    for (const row of answers) {
      const result = score(g, row.prediction)
      put({ ...row, score: result })
      if (result.verdict === 'pass') counts[row.arm]++
      count++
    }
  }
  put({ event: 'end', count, finished: new Date().toISOString() })
  closeSync(fd)
  console.log(name, count, counts)
}

if (archived) verify()
else collect()
