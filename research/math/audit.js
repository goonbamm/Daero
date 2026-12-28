import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { split, readData, hash, skeleton } from './source.js'
import { unpack, pack } from './codec.js'
import { fit, events } from './fit.js'
import { select, manifest, listenSubset } from './selection.js'
import { guard, solvers, assess } from './compare.js'
import { screenCheck, voiceCheck } from './voice-check.js'
import { probes } from './check.js'
import { quantities } from './features.js'

const load = (name) => readFileSync(name, 'utf8')
const parse = (name) => load(name).trim().split('\n').map(JSON.parse)
export const saved = fileURLToPath(new URL('../results/math/dmath', import.meta.url))
export const names = ['planner', 'nearest', 'learned']
export const pass = (r, name = 'learned') =>
  !r.check[name].reason && (name !== 'learned' || r.check[name].identity)

export function audit(prefix = saved, directory, typedOnly = false) {
  const [info, ...rows] = parse(prefix + '-typed.jsonl')
  const actual = info.kind === 'external'
  assert.ok(actual || info.kind === 'development')
  if (prefix === saved) assert.ok(actual)
  const training = directory ? split(directory, actual) : null
  if (!actual && !training)
    throw Error('Development replays need --data=... for the original split')
  const data = actual
    ? readFileSync(new URL('weights.bin', import.meta.url))
    : pack(fit(events(training.train, 8)))
  assert.equal(hash(data), info.weights)
  if (actual)
    assert.equal(info.weights, '9c75f8cd5dc0dfff8f62f3a503702e301ff6c46e4b94c03fc52d885d3dc3527e')
  const weights = unpack(data)
  const runs = solvers(training?.train ?? [], weights)
  assert.equal(info.qualified, rows.length)
  assert.equal(info.passes, 5)
  assert.equal(info.trainSize, actual ? 1025 : 800)
  assert.equal(info.trainDigest, '8c18e591d4e81072107887c1297dcc5971757e548b7d79069e28f01ac85703d8')
  assert.equal(new Set(rows.map((r) => r.id)).size, rows.length)
  if (training) {
    const raw = actual
      ? readData(directory, 'test')
      : { size: training.dev.length, digest: training.digest, rows: training.dev }
    assert.equal(raw.size, info.total)
    assert.equal(raw.digest, info.corpus)
    const known = actual ? training.known : new Set(training.train.map((r) => r.mask))
    const selected = select(training.train, known, raw.rows)
    assert.deepEqual(
      rows.map(({ check, arms, ms, ...q }) => q),
      selected
    )
  }
  const masks = new Set()
  for (const row of rows) {
    const { id, request, values, group, check, arms, ms } = row
    const mask = skeleton(request)
    assert.match(id, /^[a-z0-9-]+$/i)
    assert.deepEqual(quantities(request)?.values, values)
    assert.equal(new Set(values).size, values.length)
    assert.equal(probes(row).length, 2 * values.length + 3)
    assert.equal(typeof row.seen, 'boolean')
    assert.equal(typeof row.cue, 'boolean')
    if (group !== 'train') {
      assert.equal(group, masks.has(mask) ? 'duplicate' : 'primary')
      masks.add(mask)
    }
    for (const name of names) {
      assert.equal(ms[name].length, info.passes)
      assert.ok(ms[name].every((t) => Number.isFinite(t) && t >= 0))
      if (training || name === 'learned')
        assert.deepEqual(
          guard(() => runs[name](request)),
          arms[name],
          id + ' ' + name
        )
    }
    assert.deepEqual(assess(row, arms), check, 'wrong behavior ' + id)
    assert.equal(pass(row), check.rank === 1)
    assert.ok(check.rank >= 0 && check.rank <= 3)
  }
  const primary = rows.filter((r) => r.group === 'primary')
  const subset = listenSubset(rows)
  const questionList = manifest(rows)
  assert.deepEqual(parse(prefix + '-speech.jsonl'), questionList)
  const bundle = { info, rows, primary, subset }
  if (typedOnly) return bundle
  assert.ok(actual)
  const [screen, ...displays] = parse(prefix + '-screen.jsonl')
  const [voice, ...recordings] = parse(prefix + '-voice.jsonl')
  assert.equal(screen.kind, 'screen')
  assert.equal(voice.kind, 'speech')
  assert.equal(screen.input, 'external')
  assert.equal(screen.samples, primary.length)
  assert.equal(voice.samples, subset.length)
  assert.ok(voice.synthetic)
  assert.deepEqual(voice.models, ['zip-stream', 'zip-batch'])
  assert.match(screen.artifact, /^[0-9a-f]{64}$/)
  assert.equal(voice.artifact, screen.artifact)
  assert.deepEqual(
    displays.map((x) => x.id),
    primary.map((r) => r.id)
  )
  assert.deepEqual(
    recordings.map((x) => x.id),
    subset.map((r) => r.id)
  )
  const ui = displays.map((record, i) => {
    const row = primary[i]
    const result = screenCheck(row, record, weights)
    return { id: row.id, ready: record.ready, compute: record.compute, ...result }
  })
  const spoken = recordings.map((record, i) => {
    const row = subset[i]
    assert.equal(questionList[i].speaker, record.speaker)
    const result = voiceCheck(row, record, weights)
    return { id: row.id, request: row.request, values: row.values, typed: pass(row), ...result }
  })
  return { ...bundle, screen, voice, spoken, ui }
}
