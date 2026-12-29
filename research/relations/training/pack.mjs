import { gzipSync, gunzipSync } from 'node:zlib'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { roles } from '../compose.js'
import { scan, readContract, normalize } from '../scan.js'
import { dictionary } from './align.mjs'
import { make } from './generator.mjs'
import { letters, visit, bags, relations, offsets, targets } from '../features.js'

const [dir, N, output = dir] = process.argv.slice(2)
const aligned = process.argv.includes('--align')
const path = join(dir, 'proof-' + N)
const input = gunzipSync(readFileSync(path + '.jsonl.gz'))
const manifest = JSON.parse(readFileSync(path + '.json'))
assert.equal(createHash('sha256').update(input).digest('hex'), manifest.sha256)
const rows = input
  .toString()
  .trimEnd()
  .split('\n')
  .map((l) => JSON.parse(l))
assert.equal(rows.filter((r) => r.split === 'train').length, Number(N))
const counts = new Map()
for (const row of rows) {
  if (row.split !== 'train') continue
  const s = letters(normalize(row.text).s)
  const words = new Set()
  visit(s, 0, (w) => words.add(w))
  for (const word of words) counts.set(word, (counts.get(word) || 0) + 1)
}
const compare = (a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)
let vocab = [...counts]
  .filter(([, n]) => n >= 2)
  .sort(compare)
  .slice(0, 3072)
  .map(([word]) => word)
let mask = null
if (aligned) {
  const annotated = make(Number(N), false, true)
  const raw = annotated.map(({ spans, ...item }) => item)
  assert.equal(
    createHash('sha256').update(JSON.stringify(raw)).digest('hex'),
    manifest.cohorts.train.sha256
  )
  const filtered = dictionary(annotated)
  mask = filtered.mask
  vocab = filtered.vocab
}
const dict = new Map(vocab.map((w, i) => [w, i]))
const data = {
  vocab,
  relations,
  offsets,
  targets,
  widths: relations.map((k) => roles[k].length),
  proof: manifest.sha256,
  train: [],
  validation: [],
}
for (const row of rows) {
  const { text, role, edges, alt, split } = row
  const analysis = (aligned ? readContract(text) : scan(text)) ?? {
    normalized: normalize(text).s,
    choices: [],
  }
  const edge = analysis.choices.find((c) => c.role === role)
  const positions = bags(analysis, edge ?? { anchor: 0, role }, dict, mask)
  const index = relations.indexOf(role)
  const choices = roles[role]
  const prior = choices.map((k) => (edge && k === edge.pick ? edge.strength : 0))
  const entry = [
    index,
    choices.indexOf(edges[role]),
    choices.indexOf(alt[role]),
    prior,
    ...positions,
  ]
  data[split === 'train' ? 'train' : 'validation'].push(entry)
}
if (mask) data.mask = mask
const raw = JSON.stringify(data)
writeFileSync(join(output, 'features-' + N + '.json.gz'), gzipSync(raw), { flag: 'wx' })
console.log({
  examples: data.train.length,
  features: vocab.length,
  sha256: createHash('sha256').update(raw).digest('hex'),
})
