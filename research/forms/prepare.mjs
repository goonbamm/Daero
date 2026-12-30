import fs from 'node:fs'
import assert from 'node:assert/strict'
import { parse, graph, program } from '../encoding/ir.mjs'
import { encode, decode } from '../encoding/binary.mjs'
import { canonical, represent, restore } from './semantic.mjs'
import { write, read } from './wire.mjs'
import { cases } from '../oracle/cases.mjs'
import { build } from '../compact/compiler.mjs'
const readJSON = (f) => JSON.parse(fs.readFileSync(f + '.json'))
const requests = fs
  .readFileSync('../compact/requests.jsonl', 'utf8')
  .trim()
  .split('\n')
  .map((s) => JSON.parse(s))
const authors = Array.from('abc', (f) => readJSON('rewrite-' + f)).flat()
const corpus = []
const original = readJSON('../oracle/items').map((x) => ({
  ...x,
  steps: cases.find((c) => c.id === x.id).steps,
}))
{
  assert.deepEqual(
    authors.map((x) => x.id),
    Array.from({ length: 100 }, (_, i) => i + 1)
  )
  assert.equal(original.length, 30)
}
for (const [set, rows] of [
  ['independent', authors],
  ['oracle', original],
]) {
  for (const { src, id, steps, note, passed } of rows) {
    try {
      const text = set === 'oracle' ? original[id - 1].text : requests[id - 1].text
      const originalTree = parse(src),
        { tree, rename } = canonical(originalTree)
      const bytes = {}
      for (const kind of ['prefix', 'dag']) {
        const input = kind === 'dag' ? graph(originalTree) : originalTree
        const b = encode(input, kind === 'dag')
        assert.deepEqual(decode(b), originalTree)
        bytes[kind] = b
      }
      for (const kind of ['frame', 'typed', 'relation']) {
        const input = represent(tree, kind),
          b = write(input, kind, text)
        const recovered = read(b, kind, text)
        assert.deepEqual(recovered, input)
        assert.deepEqual(restore(recovered, kind), tree)
        bytes[kind] = b
      }
      const recompiled = program(tree)
      assert.deepEqual(parse(recompiled), tree)
      assert.deepEqual(build(src).machine.view, build(recompiled).machine.view)
      corpus.push({
        set,
        id,
        text,
        src,
        steps,
        note,
        passed,
        rename: Object.fromEntries(rename),
        bytes: Object.fromEntries(
          Object.entries(bytes).map(([k, b]) => [k, Buffer.from(b).toString('base64')])
        ),
      })
    } catch (e) {
      console.log(set, id, e.stack.slice(0, 380))
      process.exitCode = 1
    }
  }
}
console.log(corpus.length)
if (!process.exitCode) fs.writeFileSync('corpus.json', JSON.stringify(corpus) + '\n')
