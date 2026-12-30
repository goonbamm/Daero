import { predict, tokenize } from './browser.mjs'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const input = JSON.parse(readFileSync(process.argv[2] ?? 'requests.json'))
const dev = typeof input[0] === 'string'
const rows = input.map((p, i) => {
  const { id, text } = dev ? { id: i + 1, text: p } : p
  assert.equal(typeof text, 'string')
  const item = { id, ...predict(text) }
  const words = tokenize(text)
  for (const n of item.graph) {
    assert.equal(text.slice(n.offset, n.offset + n.value.length), n.value)
    assert.equal(words[n.id].value, n.value)
    for (const j of n.inputs) assert.ok(item.graph.some((m) => m.id === j))
  }
  console.log(id, item.src.replaceAll('\n', ' / '))
  return item
})
writeFileSync(
  process.argv[3] ?? (dev ? 'dev-output.json' : 'generated.json'),
  JSON.stringify(rows, null, 2) + '\n'
)
