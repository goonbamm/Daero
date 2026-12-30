// Run before capture. Keep acceptance criteria separate from text.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { make } from '../../relations/training/generator.mjs'
const load = (path) => readFileSync(path, 'utf8').trim().split('\n').map(JSON.parse)
const [base, dir] = process.argv.slice(2)
const training = [
  ...load(base + '/conservative/examples.jsonl').map((x) => x.input),
  ...load(new URL('../short/short.jsonl', import.meta.url)).map((x) => x.text),
  ...make(1536).map((x) => x.text),
]
const dev = load(base + '/dev/requests.jsonl').map((x) => x.text)
const norm = (x) =>
  x
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
    .replace(/\d+/g, '#')
const previous = new Set([...training, ...dev].map(norm))
const free = load(dir + '/free.jsonl'),
  records = load(dir + '/records.jsonl')
assert(free.length >= 24 && records.length >= 16)
const ids = new Set()
const textOnly = []
for (const x of [...free, ...records]) {
  assert(!ids.has(x.id) && !previous.has(norm(x.text)), x.id)
  assert(x.id.startsWith(free.includes(x) ? 'F' : 'R'))
  previous.add(norm(x.text))
  ids.add(x.id)
  textOnly.push({ id: x.id, text: x.text })
}
writeFileSync(dir + '/requests.jsonl', textOnly.map((x) => JSON.stringify(x)).join('\n') + '\n', {
  flag: 'wx',
})
console.log({
  free: free.length,
  records: records.length,
  overlap: 0,
  comparedTo: training.length + dev.length,
})
