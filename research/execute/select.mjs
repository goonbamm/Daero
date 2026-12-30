import { createDesign } from './planner.mjs'
import { grades } from './traces.mjs'
import { labels } from './compile.mjs'
import { readFileSync, writeFileSync } from 'node:fs'
import { createSession } from '../../public/session.js'
import assert from 'node:assert/strict'
const d = process.argv[2]
const rows = readFileSync(d + '/heldout.jsonl', 'utf8')
  .trim()
  .split('\n')
  .map(JSON.parse)
const scores = {},
  detail = []
for (const name of ['legacy', 'grammar', 'A', 'B', 'C']) {
  const planner = createDesign(
    name === 'legacy'
      ? 'legacy'
      : name === 'grammar'
        ? null
        : JSON.parse(readFileSync(d + '/' + name + '.json'))
  )
  let hit = 0
  const pair = new Map()
  for (const row of rows) {
    const specs = createSession({ planner }).begin().commit(row.text).visible
    const { path, y } = planner.inspect(row.text)
    const grade =
      specs.length === 1 && specs[0].type === 'program'
        ? grades(specs[0].source, row)
        : { hit: false, reason: 'no-program' }
    const truth = labels(row)
    const errors = Object.keys(truth)
      .filter((k) => truth[k] !== y?.[k])
      .map((k) => k + '=' + y?.[k] + '→' + truth[k])
    if (grade.hit) hit++
    pair.set(row.pair, (pair.get(row.pair) ?? true) && grade.hit)
    detail.push({ name, id: row.id, path, errors, grade })
  }
  scores[name] = { hit, n: rows.length, pairs: [...pair.values()].filter(Boolean).length }
}
const selected = ['C', 'B', 'A'].sort(
  (a, b) => scores[b].hit - scores[a].hit || scores[b].pairs - scores[a].pairs
)[0]
assert(selected)
console.log({ scores, selected })
writeFileSync(d + '/selection.json', JSON.stringify({ scores, selected }, null, 2) + '\n')
writeFileSync(d + '/development.jsonl', detail.map((x) => JSON.stringify(x)).join('\n') + '\n')
writeFileSync(d + '/weights.json', readFileSync(d + '/' + selected + '.json'))
