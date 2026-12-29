import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { loadSelector } from '../score.js'
import { capture, questions, read, report, typed } from './evaluate.mjs'
import { calibrate, examples } from './calibrate.mjs'
import { make } from '../training/generator.mjs'
import { normalize, scan } from '../scan.js'
const [dir, n] = process.argv.slice(2)
const contract = process.argv.includes('--typed')
const options = contract ? typed : {}
if (contract) assert(process.argv.includes('--minimal'))
const calibration = contract ? examples() : null
const file = (p) => readFileSync(join(dir, p))
const fit = JSON.parse(file('fit-' + n + '.json'))
const samples = make(256, true)
const val = samples.map(({ text, role }) => {
  const a = (options.parse ?? scan)(text) ?? { normalized: normalize(text).s, choices: [] }
  const edge = a.choices.find((e) => e.role === role) ?? { role, anchor: 0 }
  return { ...a, choices: [edge] }
})
const cases = questions([...read('first'), ...read('more')]).map((q) => capture(q, options))
const negative = read('out')
const fixed = report(cases, negative, null, 1, false, options)
const results = []
for (const run of fit.runs) {
  const { kind, seed, modelSha256 } = run
  const stem = [kind, n, seed].join('-')
  const raw = file(stem + '.json')
  assert.equal(createHash('sha256').update(raw).digest('hex'), modelSha256)
  const model = JSON.parse(raw)
  const scorer = loadSelector(model)
  const calibrated = contract ? calibrate(calibration, scorer) : null
  const weight = calibrated?.weight ?? model.weight
  const python = JSON.parse(file(stem + '.test.json'))
  const clean = loadSelector(model, { reuse: false })
  let maxError = 0,
    parity = 0
  const argmax = (v) => v.indexOf(Math.max(...v))
  for (const [i, a] of val.entries()) {
    const out = scorer(a)[0]
    assert.deepEqual(out, clean(a)[0])
    assert.equal(argmax(out), argmax(python[i]))
    assert.equal(out.length, python[i].length)
    for (const [j, v] of out.entries()) maxError = Math.max(maxError, Math.abs(v - python[i][j]))
    parity++
  }
  assert(maxError < 0.0002)
  for (const { analysis: a } of cases) if (a) assert.deepEqual(scorer(a), clean(a))
  const scored = report(cases, negative, scorer, weight, false, options)
  const unassisted = report(
    cases.map((c) => ({ ...c, pool: c.pool.map((p) => ({ ...p, prior: 0 })) })),
    negative,
    scorer,
    1,
    false,
    options
  )
  const changed = scored.rows.filter((r, i) => r.success !== fixed.rows[i].success)
  const gain = changed.filter((r) => r.success).map((r) => r.id),
    loss = changed.filter((r) => !r.success).map((r) => r.id)
  results.push({
    kind,
    seed,
    weight,
    modelSha256,
    parity,
    maxError,
    ...(calibrated ? { calibration: calibrated.stats } : {}),
    unassisted: unassisted.summary,
    ...scored,
    gain,
    loss,
  })
}
const gate = {}
for (const kind of ['cp', 'linear']) {
  const runs = results.filter((x) => x.kind === kind)
  const scores = runs.map((x) => x.summary.pairs).sort((a, b) => a - b)
  assert.equal(scores.length, 3)
  const median = scores[1]
  const chosen = runs.filter((x) => x.summary.pairs === median).sort((a, b) => a.seed - b.seed)[0]
  const improvement = median - fixed.summary.pairs
  const wins = scores.filter((x) => x > fixed.summary.pairs).length
  const harms = runs.filter(
    (r) => r.summary.wrong > fixed.summary.wrong || r.summary.falseApps > fixed.summary.falseApps
  ).length
  gate[kind] = {
    scores,
    median,
    improvement,
    chosenSeed: chosen.seed,
    wins,
    harms,
    passed: median >= 16 && improvement >= 3 && wins >= 2 && harms === 0,
  }
}
console.log(JSON.stringify({ n: Number(n), rules: fixed.summary, gate, results }, null, 2))
