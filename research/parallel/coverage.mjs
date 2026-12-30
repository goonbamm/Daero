// Post-hoc structural coverage. This cannot change inference or acceptance.
// Compare the dependencies of each projected output, including the write,
// against train and (separately) the texts used for grammar development.
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { make } from '../relations/training/generator.mjs'
import { compose } from '../relations/compose.js'
import { encode } from '../relations/codec.js'
import { unpack, targets, describe } from '../relations/novelty/graph.mjs'
import { propose } from './planner.mjs'
const [data, training, dir] = process.argv.slice(2)
const load = (k) => readFileSync(k, 'utf8').trim().split('\n').map(JSON.parse)
const ids = new Set(load(training).map((x) => x.id))
const train = new Set(),
  dev = new Set(),
  seen = new Set()
const status = (packet) => {
  const rows = unpack(packet)
  return targets(rows).map((t) => describe(rows, t))
}
function add(packet, set) {
  const k = JSON.stringify(packet.rows)
  if (set === train && seen.has(k)) return
  seen.add(k)
  for (const desc of status(packet)) set.add(desc.core)
}
for (const { target } of load(data + '/conservative/examples.jsonl')) {
  if (target.slots) add(encode(target.title, target.slots), train)
}
for (const { text, facts, edges } of make(1536)) {
  const id = createHash('sha256').update(text).digest('hex').slice(0, 20)
  if (ids.has(id)) add(compose(facts, edges), train)
}
for (const { scene, solutions } of load(data + '/dev/cases.jsonl')) {
  for (const sol of solutions) add(encode(scene.title, sol.slots), dev)
}
const capture = JSON.parse(readFileSync(dir + '/capture.json', 'utf8'))
const grades = new Map(load(dir + '/grades.jsonl').map((x) => [x.id, x]))
const report = { trainCores: train.size, devCores: dev.size, rows: [] }
for (const { id, text } of load(dir + '/records.jsonl')) {
  const grade = grades.get(id)
  for (const mode of ['network', 'typed', 'grammar', 'parallel']) {
    const [top] = propose(text, mode, 1)
    if (!top) continue
    assert.equal(top.source, capture.answers[id][mode][0].source)
    const projections = status(encode(top.title, top.slots)).map(({ core, ambiguous }) => ({
      core,
      ambiguous,
      train: train.has(core),
      dev: dev.has(core),
    }))
    const selected = grade[mode].reading?.columns
    const checked = grade[mode].hit
      ? selected
        ? selected.map((i) => projections[i])
        : projections
      : []
    const outside = checked.some((x) => !x.ambiguous && !x.train)
    const outsideBoth = checked.some((x) => !x.ambiguous && !x.train && !x.dev)
    report.rows.push({
      id,
      mode,
      origin: top.origin,
      hit: grade[mode].hit,
      outside,
      outsideBoth,
      projections,
    })
  }
}
writeFileSync(dir + '/coverage.json', JSON.stringify(report, null, 2) + '\n')
for (const mode of ['network', 'typed', 'grammar', 'parallel']) {
  const rows = report.rows.filter((r) => r.mode === mode)
  console.log(
    mode,
    rows.length,
    'novel hits',
    rows.filter((r) => r.outside).map((x) => x.id),
    'outside dev too',
    rows.filter((r) => r.outsideBoth).map((x) => x.id)
  )
}
