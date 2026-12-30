import test from 'node:test'
import assert from 'node:assert/strict'
import { canonical, represent, restore } from './semantic.mjs'
import { read, write } from './wire.mjs'
import { parse, instantiate } from '../encoding/ir.mjs'
import { verify } from '../compact/verify.mjs'
import data from './corpus.json' with { type: 'json' }
import extra from './edge.json' with { type: 'json' }
import browser from './browser.json' with { type: 'json' }
const kinds = ['typed', 'relation', 'frame']
test('parameter scope, copied spans, UTF8 fallback and ordered writes', () => {
  const text = '거리 기록, 합계를 보고 싶어.'
  const src =
    '거리 기록 🟡\n?거리=3\n$회차=0,기록\n&배수(회차)=회차*2\n!저장=>회차+=1;기록=append(기록,배수(거리)+회차)\n>합계=sum(기록)'
  const { tree } = canonical(parse(src))
  for (const k of kinds) {
    const b = write(represent(tree, k), k, text)
    const recovered = restore(read(b, k, text), k)
    assert.deepEqual(recovered, tree)
    const m = instantiate(recovered)
    m.press('저장')
    m.press('저장')
    assert.equal(m.view.at(-1).value, 15)
    for (let n = 0; n < b.length; n++) assert.throws(() => read(b.slice(0, n), k, text))
    assert.throws(() => read(Uint8Array.from([...b, 0]), k, text))
  }
})
test('reserved names, cycles and invalid row indices', () => {
  assert.throws(() => canonical(parse('오류\n?_v1=1\n>결과=_v1')))
  assert.throws(() => restore({ groups: [], order: [0], roots: [0] }, 'relation'))
  assert.throws(() =>
    restore({ nodes: [{ op: '+', value: '', inputs: [0, 0] }], roots: [0] }, 'typed')
  )
})
test('all independently written edge examples and the saved browser report', () => {
  assert.equal(new Set(extra.map((x) => x.id)).size, 100)
  for (const e of extra) {
    const c = data[e.id - 1]
    assert.equal(c.id, e.id)
    assert.ok(verify({ ...e, src: c.src }) >= 1)
  }
  for (const width of [1280, 390]) {
    const r = browser.find((x) => x.width === width)
    assert.equal(r.res.length, 100)
    assert.ok(r.res.every((x) => !x.overflow && !x.error))
    assert.deepEqual(r.errors, [])
  }
})
test('every wire representation replays exactly the archived bytes', () => {
  for (const c of data) {
    const { tree } = canonical(parse(c.src))
    for (const k of kinds) {
      const b = write(represent(tree, k), k, c.text)
      assert.equal(Buffer.from(b).toString('base64'), c.bytes[k])
      assert.deepEqual(restore(read(b, k, c.text), k), tree)
    }
  }
})
