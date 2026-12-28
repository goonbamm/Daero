// Verify captured program attribution, counts and the predeclared speed gate.
// This verifies the archived decisions, not the human meaning of the prompts.
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { inferGraph } from '../../public/graph.js'

const url = (file) => new URL(file, import.meta.url)
const path = (file) => fileURLToPath(url(file))
const bytes = (file) => readFileSync(url(file))
const json = (file) => JSON.parse(bytes(file))
const digest = (file) => createHash('sha256').update(bytes(file)).digest('hex')
const predictions = new Map(json('predictions.json').map((r) => [r.id, r]))
const signatures = new Map(json('novelty.json').map((r) => [r.id, r]))
const sourceHashes = [
  '0bc96d0e85b3bf6c96e2a221b461ff9c203668babdaa4c8ce9f864fdb846830a',
  '70afc7daa12c128c30735da493de1f7874b9ab8e24f8505873368d712b5b71cf',
  '805f22cca37fea1030b3c8ede56428273b1a585e050bf1b92091ed9fa64dc556',
]
assert.equal(
  digest('../../public/graph-weights.js'),
  'd5fecda279b39286d1a313f48e657b8bd1a2e239cdac4b4766727f9c4bac11c9'
)
const captures = []
const css = new Set()
for (const set of ['open', 'held']) {
  const [meta, ...runs] = bytes(set + '-runs.jsonl')
    .toString()
    .trim()
    .split('\n')
    .map(JSON.parse)
  const goals = json(set + '.json')
  const summary = json(set + '-summary.json')
  assert.deepEqual(
    summary,
    JSON.parse(
      execFileSync(process.execPath, [
        path('summary.mjs'),
        path(set + '-runs.jsonl'),
        path(set + '.json'),
      ])
    )
  )
  assert.deepEqual(meta.html, sourceHashes)
  meta.css.forEach((v) => css.add(v))
  assert.equal(meta.goals, digest(set + '.json'))
  const graded = json(set + '-actions.json')
  const grades =
    set === 'held'
      ? graded.results
      : graded.result.flatMap(({ id, programs }) => programs.map((p) => ({ ...p, id })))
  assert.equal(grades.length, 3 * goals.length)
  const result = []
  for (const [idArm, arm] of meta.arms.entries()) {
    const score = { arm, passes: [], modelRoutes: [], novelModelOutputs: [], novelPasses: [] }
    for (const { id, text } of goals) {
      const r = runs.find((v) => v.id === id && v.arm === idArm && v.j < 3)
      const grade = grades.find((g) => g.arm === arm && g.id === id)
      assert.equal(typeof grade.pass, 'boolean')
      if (grade.pass) {
        assert.ok(!r.declined)
        score.passes.push(id)
      }
      if (idArm === 1 && r.route.includes('Transformer')) score.modelRoutes.push(id)
      if (idArm !== 2) continue
      const p = predictions.get(id)
      assert.deepEqual(p, { id, text, ...inferGraph(text) })
      const sig = signatures.get(id)
      assert.equal(sig.novel, sig.structureMatches === 0 && sig.logicMatches === 0)
      if (!r.route.includes('Graph Transformer')) continue
      assert.ok(p.source)
      assert.equal(p.source, r.source)
      score.modelRoutes.push(id)
      if (sig.novel) score.novelModelOutputs.push(id)
      if (sig.novel && grade.pass) score.novelPasses.push(id)
    }
    result.push(score)
  }
  const latency = summary.deltas.find((d) => d.reference === 'baseline' && d.compared === 'graph')
  const layout = runs.every((r) => r.errors.length === 0 && !r.overflow && !r.wideOverflow)
  captures.push({
    set,
    visits: runs.length,
    layout,
    latency,
    withinMargins: latency.medianMs <= 5 && latency.p95Ms <= 10,
    result,
  })
}
assert.equal(css.size, 1)
console.log(JSON.stringify({ css: [...css][0], captures }, null, 2))
