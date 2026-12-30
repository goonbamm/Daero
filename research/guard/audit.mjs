import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { shadow } from './shadow.mjs'
import { createParallel } from '../parallel/planner.mjs'
import { createSession } from '../../public/session.js'
const [dest, training, parallelTraining, dev] = process.argv.slice(2)
const source = (name) => new URL(name, import.meta.url)
const file = (path) => readFileSync(path, 'utf8')
const rows = (path) => file(path).trim().split('\n').map(JSON.parse)
const normalize = (x) =>
  x
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\d]/gu, '')
const known = [
  training,
  source('../execute/dev.jsonl'),
  resolve(dev, 'requests.jsonl'),
  ...['parallel', 'execute'].map((k) => source('../' + k + '/results/blind/requests.jsonl')),
].flatMap(rows)
const texts = new Set(known.map(({ text }) => normalize(text)))
const parallel = new Set(rows(parallelTraining).map((x) => x.id))
const planner = createParallel()
const tool = shadow(planner)
assert.equal(tool.planner, planner)
const decisions = []
for (const [set, n] of [
  ['free', 32],
  ['records', 16],
]) {
  const path = (name) => source('results/' + set + '/' + name)
  const { answers } = JSON.parse(file(path('capture.json')))
  const checks = rows(path('grades.jsonl'))
  assert.equal(checks.length, n)
  const groups = {}
  for (const { id, text, guard, unchecked } of checks) {
    const hash = createHash('sha256').update(text).digest('hex').slice(0, 20)
    assert(!parallel.has(hash) && !texts.has(normalize(text)), id)
    texts.add(normalize(text))
    const v = createSession({ planner: tool.planner }).begin().commit(text).visible
    assert.deepEqual(v, answers[id].parallel)
    const { proposed, ...decision } = await tool.audit(text)
    const expected = answers[id].guard
    if (proposed) assert.deepEqual(proposed, expected)
    else assert.equal(expected.length, 0)
    const g = (groups[decision.path] ??= { count: 0, offered: 0, hits: 0, changed: 0 })
    g.count++
    g.offered += +guard.offered
    g.hits += +guard.hit
    g.changed += +(guard.key !== unchecked.key)
    decisions.push({ id, ...decision })
  }
  console.log(set, groups)
}
console.log(
  '0 normalized overlaps against',
  known.length,
  'known examples; 0 exact overlaps against',
  parallel.size,
  'parallel training IDs. All 48 first applications matched both archives.'
)
writeFileSync(dest, decisions.map((d) => JSON.stringify(d)).join('\n') + '\n')
