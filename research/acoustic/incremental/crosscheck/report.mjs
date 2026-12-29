// Audit the candidate on the same inputs as the fourth, now retired, trial.
// Only the cost of this procedure is timed. It is not a new language evaluation.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import { measure, metrics } from '../judge.mjs'

const [folder] = process.argv.slice(2)
const read = (name) => readFileSync(new URL(name, import.meta.url))
const digest = (buf) => createHash('sha256').update(buf).digest('hex')
const lines = (data) =>
  data
    .toString()
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s))
const evidence = JSON.parse(read('results/assessment.json'))
const env = JSON.parse(readFileSync(join(folder, 'environment.json')))
const selected = evidence.selected
assert(selected && env.variant === selected && evidence.eligibleForTiming[selected])
for (const [name, signature] of Object.entries(env.inputs)) {
  assert(!name.includes('..') && /^[a-z0-9/_\.-]+$/.test(name))
  assert.equal(digest(read('../../' + name)), signature)
}
const truth = new Map(lines(read('../scope/data/holdout.jsonl')).map((r) => [r.id, r.target]))
const previous = read('../scope/results/runs.jsonl.gz')
assert.equal(env.sourceOrderHash, digest(previous))
const order = lines(gunzipSync(previous))
const raw = join(folder, 'runs.jsonl')
const buffer = existsSync(raw) ? readFileSync(raw) : gunzipSync(readFileSync(raw + '.gz'))
const trials = lines(buffer)
assert.equal(trials.length, 180)
const positive = [],
  outside = []
for (const [i, row] of trials.entries()) {
  const reference = order[i]
  for (const key of ['id', 'duration', 'stop', 'sha256']) assert.equal(row[key], reference[key])
  const target = truth.get(row.id)
  const [run] = row.runs
  assert.equal(run.mode, 'check' + selected)
  assert.equal(run.decode > 0, selected === 'B')
  const direct = reference.runs.find((r) => r.mode === 'previous')
  assert.equal(run.events.length, direct.events.length)
  for (const [j, e] of run.events.entries()) {
    assert.equal(e.transcript, null)
    assert.equal(!!e.source, !!e.prediction)
    if (!e.final) {
      assert.deepEqual(e.prediction, direct.events[j].prediction)
      assert.deepEqual(e.partial, direct.events[j].partial)
      assert.equal(e.source, direct.events[j].source)
    }
  }
  const metric = measure(row, run, target, new Map())
  assert.equal(metric.pass, JSON.stringify(run.events.at(-1).prediction) === JSON.stringify(target))
  ;(target ? positive : outside).push(metric)
}
const pos = metrics(positive),
  out = metrics(outside)
const expected = evidence.counts.fourth[selected]
assert.equal(pos.pass, expected.final)
assert.equal(pos.wrong, expected.wrong)
assert.equal(out.app, expected.false)
const goal = {
  accuracy: pos.pass >= 90,
  early: pos.early >= 84,
  wrong: pos.wrong <= 18,
  outside: out.app <= 6,
  p95: pos.stopMs[1] <= 100,
  rtf: pos.rtf <= 0.12,
}
const summary = { developmentOnly: true, selected, positive: pos, outside: out, goal }
if (existsSync(raw)) writeFileSync(raw + '.gz', gzipSync(buffer, { level: 9 }))
console.log(JSON.stringify(summary, null, 2))
