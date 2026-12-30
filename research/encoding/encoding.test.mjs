import test from 'node:test'
import assert from 'node:assert/strict'
import { pack, unpack, vocabulary } from './codec.mjs'
import { parse, program, graph, expand } from './ir.mjs'
import { encode, decode } from './binary.mjs'
test('11-bit framing handles every id and padding offset', () => {
  for (let i = 0; i < 8; i++) {
    const a = Array.from({ length: 2048 + i }, (_, j) => j % 2048)
    assert.deepEqual(unpack(pack(a)), a)
  }
  assert.throws(() => pack([2048]))
  assert.throws(() => unpack(Uint8Array.of(1, 0, 0, 128)))
  assert.throws(() => unpack(new Uint8Array()))
  assert.throws(() => vocabulary([[1, 256]]))
})
test('ordered arithmetic, identical subexpressions and UTF-8', () => {
  const t = parse('테스트 🧮\n?값=4\n>결과=(값+2)*(값+2)-(3-2)')
  const g = graph(t)
  assert.equal(g.nodes.filter((n) => n.op === '+').length, 1)
  for (const bytes of [encode(t), encode(g, true)]) {
    assert.deepEqual(parse(program(decode(bytes))), t)
    for (let i = 0; i < bytes.length; i++) assert.throws(() => decode(bytes.slice(0, i)))
    assert.throws(() => decode(Uint8Array.from([...bytes, 0])))
  }
})
test('reject self links and exponential expansion', () => {
  const nodes = [{ op: 'ref', value: 'x', inputs: [0] }]
  assert.throws(() => expand({ nodes, roots: [0] }))
  nodes[0].inputs = []
  for (let i = 0; i < 20; i++) nodes.push({ op: '+', inputs: [i, i], value: '' })
  assert.throws(() => expand({ nodes, roots: [20] }))
})
