import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { predictor } from './network.mjs'
for (const name of ['single', 'family']) {
  const data = readFileSync(new URL('results/' + name + '-dev.jsonl.gz', import.meta.url))
  const classify = predictor(JSON.parse(readFileSync(new URL(name + '.json', import.meta.url))))
  const rows = gunzipSync(data).toString().trim().split('\n').map(JSON.parse)
  for (const r of rows) assert.deepEqual(classify(r.text).indices, r.labels, r.text)
  console.log(
    name,
    rows.length,
    'requests,',
    rows.length * rows[0].labels.length,
    'axes match PyTorch'
  )
}
