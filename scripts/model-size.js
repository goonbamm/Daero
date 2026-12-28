// Inspect the serialized data used by the default browser planner.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { unpack as arithmetic } from '../research/math/codec.js'
import { unpack as parser } from '../research/fields/model.js'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url))
const rows = []
const count = (arrays) => arrays.reduce((sum, row) => sum + row.length, 0)
for (const name of ['goal', 'measure', 'effect', 'signal', 'slot', 'semantic', 'intent-record']) {
  const path = 'public/' + name + '-weights.js'
  const module = await import('../' + path)
  const weights = module.weights ?? module.default.sparse ?? module.default
  const dense = ['slot', 'intent-record'].includes(name)
  const values = Object.values(weights)
  if (!dense) assert(values.every((row) => row.length % 2 === 0))
  rows.push([path, count(values) / (dense ? 1 : 2), read(path).length])
}
for (const file of ['math/weights', 'conversation/focus', 'fields/words', 'fields/phrases']) {
  const path = 'research/' + file + '.bin'
  const data = read(path)
  const math = file === 'math/weights'
  const engine = math ? 'word' : 'field'
  assert(read('public/' + engine + '-engine.js').includes(data.toString('base64')), path)
  let n
  if (math) n = count([...arithmetic(data).values()])
  else {
    const { words, lift, blocks, roles, decision } = parser(data)
    n = words.length + count([lift, ...blocks, roles, decision].flatMap((l) => [l.values, l.b]))
  }
  rows.push([path, n, data.length])
}
const total = [1, 2].map((i) => rows.reduce((s, row) => s + row[i], 0))
const fmt = (v) => v.toLocaleString('en-US')
const line = ([name, coefficients, bytes]) =>
  '| ' + name + ' | ' + fmt(coefficients) + ' | ' + fmt(bytes) + ' |'
const table = [...rows, ['Total', ...total]].map(line).join('\n')
console.log(table)
if (process.argv.includes('--check')) {
  assert(read('docs/models.md').includes(table), 'Refresh the model inventory')
  for (const file of ['README.md', 'README.ko.md']) {
    const text = read(file).toString()
    for (const v of total) assert(text.includes(fmt(v)), file + ' needs updated model totals')
  }
}
