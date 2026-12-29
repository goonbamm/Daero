// Equality at every token is stricter than equality of a final UI. Recompute
// text-level facts after any change. Only integer sums may persist.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { questions, read } from './evaluate.mjs'
import { readContract } from '../scan.js'
import { loadSelector } from '../score.js'
import model from '../model/selector.json' with { type: 'json' }
const clean = loadSelector(model, { reuse: false })
const cached = loadSelector(model)
const texts = questions([...read('first'), ...read('more')]).map((q) => q.text)
const streams = readFileSync(new URL('../speech/traces.jsonl', import.meta.url), 'utf8')
  .trimEnd()
  .split('\n')
  .slice(1)
  .map((l) => JSON.parse(l).events.map(([, s]) => s))
const outcomes = {}
function check(kind, requests) {
  const r = (outcomes[kind] ??= { sentences: 0, revisions: 0, emitted: 0, edges: 0, logits: 0 })
  r.sentences++
  for (const text of requests) {
    r.revisions++
    const a = readContract(text)
    if (!a) continue
    const scores = cached(a)
    assert.deepEqual(scores, clean(a))
    r.emitted++
    r.edges += scores.length
    r.logits += scores.flat().length
  }
}
for (const [i, t] of texts.entries()) {
  const path = Array.from(t, (_, i) => t.slice(0, i + 1))
  check('typing', path)
  check('backspace', path.reverse())
  check('splice', [t, t.slice(2), t.replace(/\d+/g, '30.5'), texts[i ^ 1], t])
}
for (const stream of streams) check('speech', stream)
check('limits', ['평균'.repeat(179) + '점수', '가'.repeat(358) + '점수', '  ', '점수'])
console.log(JSON.stringify({ equal: true, outcomes }, null, 2))
