import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { gunzipSync, gzipSync } from 'node:zlib'
import { measure, metrics, quantile } from './judge.mjs'

const [manifest, dir] = process.argv.slice(2)
const parse = (raw) =>
  raw
    .toString()
    .trim()
    .split('\n')
    .map((x) => JSON.parse(x))
const sealed = readFileSync(manifest)
const goals = parse(sealed)
const meta = JSON.parse(readFileSync(join(dir, 'environment.json')))
assert(Object.values(meta.artifacts).includes(createHash('sha256').update(sealed).digest('hex')))
const lookup = new Map(goals.map((g) => [g.id, g]))
const path = join(dir, 'runs.jsonl')
const data = existsSync(path) ? readFileSync(path) : gunzipSync(readFileSync(path + '.gz'))
const records = parse(data)
const modes = ['staged', 'direct', 'text', 'lexical', 'joint', 'clean-text']
if (meta.routes.includes('previous')) modes.splice(1, 0, 'previous')
assert.deepEqual(meta.routes, modes.slice(0, -1))
assert.equal(lookup.size, goals.length)
assert.equal(records.length, goals.length)
assert.equal(new Set(records.map((x) => x.id)).size, records.length)
assert.equal(new Set(records.map((x) => x.sha256)).size, records.length)
const rows = []
const paired = {}
const categories = {}
const heldOut = ([, team, op, test]) =>
  (team && op === 'high' && test !== 'none') || (!team && op === 'mean' && test === 'gt')
for (const trial of records) {
  const { id, duration, stop, runs } = trial
  assert.equal(stop, Math.ceil(duration / 80) * 80)
  assert.deepEqual(new Set(runs.map((x) => x.mode)), new Set(modes))
  assert.equal(runs.length, modes.length)
  const refs = runs
    .filter((x) => ['text', 'lexical', 'joint'].includes(x.mode))
    .map((x) => x.events.map((e) => e.transcript))
  assert.deepEqual(refs[0], refs[1])
  assert.deepEqual(refs[0], refs[2])
  assert(lookup.has(id))
  const { split, target } = lookup.get(id)
  const cache = new Map()
  for (const r of runs) {
    // Both generations use exactly the same direct-only streaming checks.
    const scored = r.mode === 'previous' ? { ...r, mode: 'staged' } : r
    rows.push({
      split,
      novel: !!target && heldOut(target),
      ...measure(trial, scored, target, cache),
      mode: r.mode,
    })
  }
}
const groups = {
  positive: (r) => r.split === 'positive',
  novel: (r) => r.novel,
  familiar: (r) => r.split === 'positive' && !r.novel,
  near: (r) => r.split === 'near',
  far: (r) => r.split === 'far',
  outside: (r) => r.split !== 'positive',
  all: () => true,
}
for (const [name, filter] of Object.entries(groups)) {
  const subset = rows.filter(filter)
  categories[name] = Object.fromEntries(
    modes.map((m) => [m, metrics(subset.filter((r) => r.mode === m))])
  )
}
const positive = rows.filter(groups.positive)
for (const mode of modes.slice(1, -1)) {
  const map = new Map(positive.filter((r) => r.mode === mode).map((r) => [r.id, r]))
  const pairs = positive.filter((r) => r.mode === 'staged').map((r) => [r, map.get(r.id)])
  const wins = pairs.filter(([a, b]) => a.pass && !b.pass).length
  const losses = pairs.filter(([a, b]) => !a.pass && b.pass).length
  const n = wins + losses
  let coef = 1,
    total = 1
  for (let i = 1; i <= Math.min(wins, losses); i++) {
    coef = (coef * (n + 1 - i)) / i
    total += coef
  }
  paired[mode] = {
    wins,
    losses,
    ties: pairs.length - n,
    pTwoSided: Math.min(1, (2 * total) / 2 ** n),
    pairedWorkSavedMedianMs: Number(
      quantile(
        pairs.map(([a, b]) => b.work - a.work),
        0.5
      ).toFixed(3)
    ),
  }
}
const m = categories.positive.staged
const o = categories.outside.staged
assert.equal(m.n, 120)
assert.equal(categories.novel.staged.n, 24)
assert.equal(categories.near.staged.n, 36)
assert.equal(categories.far.staged.n, 24)
assert.equal(o.n, 60)
const goal = {
  accuracy: m.pass / m.n >= 0.75,
  early: m.early / m.n >= 0.7,
  wrong: m.wrong / m.n <= 0.15,
  outside: o.app / o.n <= 0.1,
  p95: m.stopMs[1] <= 100,
  rtf: m.rtf <= 0.12,
}
if (existsSync(path)) writeFileSync(path + '.gz', gzipSync(data, { level: 9 }))
writeFileSync(
  join(dir, 'summary.json'),
  JSON.stringify({ goal, categories, paired }, null, 2) + '\n'
)
writeFileSync(join(dir, 'cases.jsonl'), rows.map((x) => JSON.stringify(x)).join('\n') + '\n')
console.table(
  Object.fromEntries(
    modes.map((k) => {
      const p = categories.positive[k]
      return [
        k,
        {
          pass: p.pass,
          early: p.early,
          wrong: p.wrong,
          wrongCue: p.wrongCue,
          outside: categories.outside[k].app,
          p95: p.stopMs?.[1],
          rtf: p.rtf,
        },
      ]
    })
  )
)
console.log(goal)
