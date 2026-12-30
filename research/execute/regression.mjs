// Descriptive only. Called after selection and freeze; never imported by the planner.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { createSession } from '../../public/session.js'
import { createSelected, createControl } from './selected.mjs'
import { grades } from './traces.mjs'
const load = (k) => readFileSync(new URL('../parallel/results/blind/' + k, import.meta.url), 'utf8')
const rows = (k) =>
  load(k + '.jsonl')
    .trim()
    .split('\n')
    .map(JSON.parse)
const old = JSON.parse(load('capture.json')).answers
const keys = rows('grades')
const lookup = new Map(rows('records').map((r) => [r.id, r]))
const plans = { selected: createSelected(), grammar: createControl() }
const results = []
for (const { id, text } of rows('requests')) {
  const r = lookup.get(id)
  const previous = keys.find((x) => x.id === id).parallel
  const record = { id, oldHit: previous.hit }
  for (const [k, planner] of Object.entries(plans)) {
    const specs = createSession({ planner }).begin().commit(text).visible
    const same = JSON.stringify(specs) === JSON.stringify(old[id].parallel)
    record[k] = { offered: !!specs.length, same, specs }
    if (r) {
      const hit =
        specs.length === 1 && specs[0].type === 'program' && grades(specs[0].source, r).hit
      record[k].hit = hit
      if (same) assert.equal(hit, previous.hit)
    }
  }
  results.push(record)
}
const records = results.filter((r) => r.id.startsWith('R'))
for (const k of Object.keys(plans)) {
  const hit = records.filter((r) => r[k].hit)
  const lost = records.filter((r) => r.oldHit && !r[k].hit)
  console.log(k, {
    hits: hit.map((r) => r.id),
    lost: lost.map((r) => r.id),
    freeOutputsChanged: results.filter((r) => !r[k].same && r.id.startsWith('F')).length,
  })
}
writeFileSync(process.argv[2], results.map((r) => JSON.stringify(r)).join('\n') + '\n')
