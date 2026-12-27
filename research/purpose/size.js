// Count only the part of each program that a model would produce. The
// title comes from the request in both forms. No generation time inferred.
import { encode as o200k } from 'gpt-tokenizer/encoding/o200k_base'
import { encode as cl100k } from 'gpt-tokenizer/encoding/cl100k_base'
import { writeFileSync, readFileSync } from 'node:fs'
import { compileOutline, plan } from '../../public/index.js'
import { proposalFor } from '../../public/schema.js'
import { development, check } from './diagnose.js'
import assert from 'node:assert/strict'
import { shape } from './structure.js'

const dev = development()
const rows = []
for (const goal of dev) {
  const app = plan(goal.request)
  const design = proposalFor(app)
  if (!design?.outline || !check(goal, design.source).passed) continue
  const [title, ...body] = design.source.split('\n')
  assert.equal(compileOutline(design.outline, title.slice(4)), app[0].source)
  rows.push({
    id: goal.id,
    outline: design.outline + '\n',
    body: body.join('\n') + '\n',
    shape: shape(design.source),
  })
}
function summary(arr) {
  const sorted = [...arr].sort((a, b) => a - b)
  return {
    sum: arr.reduce((s, v) => s + v, 0),
    median: (sorted[Math.floor((arr.length - 1) / 2)] + sorted[Math.floor(arr.length / 2)]) / 2,
    p95: sorted[Math.ceil(arr.length * 0.95) - 1],
  }
}
const result = {
  total: dev.length,
  covered: rows.length,
  structures: new Set(rows.map((r) => r.shape)).size,
  encodings: {},
}
for (const [name, encode] of [
  ['o200k_base', o200k],
  ['cl100k_base', cl100k],
]) {
  const counts = rows.map(({ id, outline, body }) => [
    id,
    encode(outline).length,
    encode(body).length,
  ])
  const brief = summary(counts.map(([, n]) => n))
  const full = summary(counts.map(([, , n]) => n))
  const smaller = counts.filter(([, n, m]) => n < m).length
  result.encodings[name] = { brief, full, smaller, counts }
  console.log(
    name,
    rows.length + '/' + dev.length,
    result.structures + ' structures',
    JSON.stringify({ brief, full, smaller })
  )
}
const file = new URL('../results/purpose/size.json', import.meta.url)
const data = JSON.stringify(result, null, 2) + '\n'
if (process.argv.includes('--check')) assert.equal(readFileSync(file, 'utf8'), data)
else writeFileSync(file, data)
