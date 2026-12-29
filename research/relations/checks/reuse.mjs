// Offline differential check of the lexical cache and single-entry typed plan
// cache. Restore after a deletion, change a digit, swap inputs, undo a clause.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { createPlanner } from '../planner.js'
import { order } from '../candidates.js'
import { loadSelector } from '../score.js'
import { readRequest } from '../arguments.js'
import { proposals } from '../planner.js'
import selector from '../model/selector.json' with { type: 'json' }
import { questions, read } from './evaluate.mjs'
import extra from '../dev/operations.json' with { type: 'json' }
const texts = questions([...read('first'), ...read('more')])
  .map((q) => q.text)
  .concat(extra)
const streams = readFileSync(new URL('../speech/traces.jsonl', import.meta.url), 'utf8')
  .trimEnd()
  .split('\n')
  .slice(1)
  .map((l) => JSON.parse(l).events.map((e) => e[1]))
const uncached = proposals({ cache: false }),
  cached = proposals()
const recall = loadSelector(selector),
  fresh = loadSelector(selector, { reuse: false })
const digest = createHash('sha256')
const summary = {
  steps: 0,
  empty: 0,
  eligible: 0,
  reused: 0,
  candidates: 0,
  exactScores: 0,
  full: 0,
}
let previous = null
function test(t) {
  summary.steps++
  const a = readRequest(t)
  const original = uncached(a),
    reused = cached(a)
  assert.equal(reused.length, original.length)
  if (!a) {
    summary.empty++
    previous = null
    return
  }
  summary.eligible++
  if (reused === previous) summary.reused++
  previous = reused
  const before = order(original, a, fresh, 0.125),
    after = order(reused, a, recall, 0.125)
  summary.candidates += after.length
  for (const [i, p] of before.entries()) {
    const z = after[i]
    assert.equal(p.source, z.source)
    assert.deepEqual(p.bindings, z.bindings)
    assert.deepEqual(p.packet, z.packet)
    assert.equal(z.prior, p.prior)
    assert.equal(z.score, p.score)
    if (p.score != null) summary.exactScores++
    digest.update(JSON.stringify([z.source, z.score]))
  }
}
for (let i = 0; i < texts.length; i++) {
  const t = texts[i]
  for (let j = 1; j <= t.length; j++) test(t.slice(0, j))
  for (let j = t.length - 1; j >= 0; j--) test(t.slice(0, j))
  for (const x of [
    t.slice(1),
    t,
    t.replace(/\d+/g, '20.25'),
    t.replace(/이상|이하/g, '초과'),
    texts[i ^ 1],
    t,
  ])
    test(x)
}
for (const s of streams) s.forEach(test)
const direct = createPlanner(),
  full = createPlanner({ reuse: false, cache: false })
for (const t of [...texts, ...read('out'), ...streams.flat(), ...texts.toReversed()]) {
  const p = direct(t)
  assert.deepEqual(p, full(t))
  summary.full++
}
console.log(JSON.stringify({ ...summary, sha256: digest.digest('hex') }, null, 2))
