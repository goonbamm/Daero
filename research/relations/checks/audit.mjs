import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { make } from '../training/generator.mjs'
import { decode } from '../codec.js'
import { compose } from '../compose.js'
import { scan } from '../scan.js'
import { expand } from '../candidates.js'
import { read, questions, capture, correct } from './evaluate.mjs'
import { challenge } from './contrast.mjs'
const shapes = JSON.parse(
  readFileSync(new URL('../results/proof-8192.shapes.json', import.meta.url))
)
const seen = new Set()
function shape(packet) {
  const structure = decode(packet)
    .filter(([op]) => !['edit', 'remove'].includes(op))
    .map(([op, , ...a]) => (['num', 'const'].includes(op) ? [op] : [op, ...a]))
  return createHash('sha256').update(JSON.stringify(structure)).digest('hex')
}
const shortcut = {}
const training = make(8192)
for (const { role, edges, facts } of training.filter((r) => r.role === 'effect')) {
  const s = (shortcut[edges[role]] ??= { n: 0, named: 0 })
  s.n++
  s.named += Number(facts.named)
}
let rejected = 0,
  cannotVary = 0,
  paired = 0,
  exact = 0,
  sameShape = 0,
  overlap = 0
const development = make(256, true)
for (const { facts, edges, alt, text, role } of development) {
  const a = scan(text)
  if (!a) rejected++
  const pool = expand(a)
  if (new Set(pool.map((p) => p.bindings[role])).size < 2) cannotVary++
  const gold = compose(facts, edges),
    wrong = compose(facts, alt)
  const key = shape(gold),
    options = pool.map((p) => shape(p.packet))
  seen.add(key)
  if (Object.hasOwn(shapes, key)) overlap++
  if (pool.some((p) => JSON.stringify(p.packet) === JSON.stringify(gold))) exact++
  if (options.includes(key)) sameShape++
  if (options.includes(key) && options.includes(shape(wrong))) paired++
}
const collisions = [],
  extra = [],
  rows = questions([...read('first'), ...read('more')])
let controlledOverlap = 0
for (const q of rows) {
  const { facts, edges } = correct(q)
  if (Object.hasOwn(shapes, shape(compose(facts, edges)))) controlledOverlap++
  const c = capture({ ...q, original: true, minimal: false })
  for (const [i, p] of c.pool.entries()) {
    if (c.outcomes[i].pass && !challenge(p.source, { ...q, original: false, minimal: false }).pass)
      collisions.push([q.id, i])
  }
  if (
    c.outcomes.some((x) => x.pass) &&
    !c.pool.some((p) => challenge(p.source, { ...q, original: false, minimal: true }).pass)
  )
    extra.push(q.id)
}
assert.equal(collisions.length, 6)
assert.equal(extra.length, 5)
console.log(
  JSON.stringify(
    {
      shortcut,
      synthetic: {
        size: development.length,
        rejected,
        cannotVary,
        paired,
        exact,
        sameShape,
        shapes: seen.size,
        overlap,
      },
      controlled: { size: rows.length, controlledOverlap, collisions, extra },
    },
    null,
    2
  )
)
