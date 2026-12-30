import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
const [dir, train] = process.argv.slice(2)
const load = (name) => readFileSync(name, 'utf8').trim().split('\n').map(JSON.parse)
const open = load(dir + '/free.jsonl')
const records = ['left', 'right'].flatMap((k) => load(dir + '/' + k + '.jsonl'))
const norm = (x) =>
  x
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
    .replace(/\d+/g, '#')
const all = [...open, ...records]
assert.equal(open.length, 24)
assert.equal(records.length, 32)
assert.equal(new Set(all.map((x) => x.id)).size, 56)
assert(all.every((x) => typeof x.text === 'string' && x.text.trim()))
assert(open.every((x) => x.id.startsWith('F') && x.criterion))
for (const r of records) {
  assert(r.id.startsWith('R') && ['list', 'table', 'show'].includes(r.output))
  assert(
    r.rows.length >= 5 &&
      r.rows.length === r.expected.length &&
      r.rows.every((x) => x.length === r.fields.length)
  )
}
const corpus = [
  ...load(train),
  ...load(new URL('../dev.jsonl', import.meta.url)),
  ...load(new URL('../../parallel/results/blind/requests.jsonl', import.meta.url)),
]
const overlap = []
const previous = new Set(corpus.map((r) => norm(r.text)))
for (const { id, text } of all) {
  if (previous.has(norm(text))) overlap.push(id)
  previous.add(norm(text))
}
// A possible collision is reported, never silently removed or replaced.
console.log({ total: all.length, comparison: corpus.length, overlap })
for (const [name, items] of [
  ['records', records],
  ['requests', all.map(({ id, text }) => ({ id, text }))],
]) {
  writeFileSync(
    dir + '/' + name + '.jsonl',
    items.map((x) => JSON.stringify(x)).join('\n') + '\n',
    { flag: 'wx' }
  )
}
