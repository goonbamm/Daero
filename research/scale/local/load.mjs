import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { digest, model } from '../factors/load.mjs'
import { makeLocal, names, scale } from './positions.js'
export function local(name, dir = new URL('model/', import.meta.url)) {
  assert(['pooled', 'aligned'].includes(name))
  const info = JSON.parse(readFileSync(new URL('training.json', dir)))
  assert.deepEqual(info.names, names)
  assert.equal(info.phrases, digest(readFileSync(new URL('local-phrases.json', import.meta.url))))
  assert.equal(
    info.inputs,
    JSON.parse(readFileSync(new URL('../factors/model/training.json', import.meta.url))).inputs
  )
  const raw = gunzipSync(readFileSync(new URL(name + '.json.gz', dir)), {
    maxOutputLength: 3000000,
  })
  assert.equal(info[name].sha256, digest(raw))
  const m = JSON.parse(raw)
  assert.equal(m.scale, scale)
  assert(m.bias.length === names.length && m.bias.every(Number.isInteger))
  assert.equal(Object.keys(m.grams).length, info[name].terms)
  let count = 0
  for (const [gram, values] of Object.entries(m.grams)) {
    assert(/^[0-3][a-z가-힣#]{1,4}$/.test(gram) && Number(gram[0]) < gram.length - 1)
    assert(values.length > 0 && values.length % 2 === 0)
    let prev = -1
    for (let j = 0; j < values.length; j += 2) {
      const i = values[j],
        x = values[j + 1]
      assert(Number.isInteger(i) && prev < i && i < names.length)
      assert(Number.isInteger(x) && Math.abs(x) >= 2 && Math.abs(x) <= 127)
      prev = i
      count++
    }
  }
  assert.equal(count, info[name].stored)
  return m
}
export function reader(name) {
  return makeLocal(model('plus'), local(name))
}
