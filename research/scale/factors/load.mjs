// Node loader. Browser bundles import the JSON directly at build time.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { scale, sizes, width, makeReader } from './reader.js'

export const digest = (b) => createHash('sha256').update(b).digest('hex')
const training = JSON.parse(readFileSync(new URL('model/training.json', import.meta.url)))

export function model(name) {
  assert(['plus', 'corpus'].includes(name))
  const bytes = gunzipSync(readFileSync(new URL('model/' + name + '.json.gz', import.meta.url)), {
    maxOutputLength: 2000000,
  })
  assert.equal(digest(bytes), training[name].sha256)
  const raw = JSON.parse(bytes)
  for (const [k, n] of Object.entries(sizes))
    if (k !== 'record') assert.equal(new Set(raw.labels[k]).size, n)
  assert.equal(raw.scale, scale)
  assert.equal(Object.keys(raw.rows).length, training[name].terms)
  let stored = 0
  for (const [key, pack] of Object.entries(raw.rows)) {
    assert(/^[a-z가-힣#]{0,4}$/.test(key))
    assert(pack.length % 2 === 0 && pack.length > 0)
    let prev = -1
    for (let i = 0; i < pack.length; i += 2) {
      const index = pack[i],
        q = pack[i + 1]
      assert(Number.isInteger(index) && prev < index && index < width)
      prev = index
      assert(Number.isInteger(q) && Math.abs(q) >= 2 && Math.abs(q) <= 127)
      stored++
    }
  }
  assert.equal(stored, training[name].stored)
  return raw
}
export function reader(name) {
  return makeReader(model(name))
}
