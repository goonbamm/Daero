import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import model from './network.json' with { type: 'json' }
import { label } from './tag.mjs'
import { gunzipSync } from 'node:zlib'
assert.equal(
  createHash('sha256').update(Buffer.from(model.payload, 'base64')).digest('hex'),
  model.sha256
)
const bytes = readFileSync(
  process.argv[2] || new URL('results/predictions.jsonl.gz', import.meta.url)
)
const rows = (bytes[0] === 31 ? gunzipSync(bytes) : bytes)
  .toString()
  .trim()
  .split('\n')
  .map(JSON.parse)
let total = 0
const timing = []
for (const { text, tags } of rows) {
  const t = performance.now()
  const result = label(text)
  timing.push(performance.now() - t)
  assert.deepEqual(result.ids, tags, text)
  total += tags.length
}
console.log({
  requests: rows.length,
  characters: total,
  p95: timing.sort((a, b) => a - b)[Math.ceil(0.95 * timing.length) - 1],
})
