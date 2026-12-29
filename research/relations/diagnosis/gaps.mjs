// No planner call. Compare the captured operator sets to the required H probes
// and the separate hand-authored witnesses. A missing operation from one
// witness is not proof of impossibility. Emitted behavior determines credit.
import assert from 'node:assert/strict'
import { decode } from '../codec.js'
import { read } from '../field/mask.mjs'
import { prescribed } from '../field/essential.mjs'
import { cases } from './represent/check.mjs'
const data = (name) => read(new URL('../field/data/' + name, import.meta.url))
const score = data('score.json')
const originals = data('controls.json.gz')
const manual = new Map(cases().map((t) => [t.id, t]))
const entries = score.rows.map(({ id, group, pool, correctPool, chosen, arms }, i) => {
  const { id: key, candidates } = originals.rows[i]
  assert.equal(id, key)
  assert.equal(candidates.length, pool.length)
  const ops = candidates.map((c) => decode(c.packet).map(([op]) => op))
  const right = pool.flatMap((token, i) => (correctPool.includes(token) ? [i] : []))
  const selection = arms.lab.direct ? chosen : null
  const outcome = right.length
    ? right.includes(selection)
      ? 'hit'
      : 'ranking'
    : ops.length
      ? 'incorrect'
      : 'empty'
  const required = group === 'targeted' ? prescribed[id.slice(0, 2)] : null
  const present = (seq, g) => g.every((v) => v.some((op) => seq.includes(op)))
  const witness = manual.get(id)
  const via = witness ? (witness.slots ? 'packet' : 'program') : null
  const absent = (g) => g.filter((one) => !present(ops.flat(), [one]))
  const path = witness?.slots ? [...new Set(witness.slots.map(([op]) => op))] : null
  return {
    id,
    group,
    outcome,
    selection,
    right,
    ops,
    requirements: required,
    missingRequired: required ? absent(required) : null,
    containsAll: required ? ops.flatMap((seq, j) => (present(seq, required) ? [j] : [])) : null,
    witness: via,
    missingFromWitness: path ? path.filter((k) => !ops.flat().includes(k)) : null,
  }
})
const categories = ['hit', 'ranking', 'incorrect', 'empty']
const series = (collection) =>
  Object.fromEntries(
    categories.map((k) => [k, collection.filter((r) => r.outcome === k).map((t) => t.id)])
  )
const H = entries.filter((t) => t.group === 'targeted')
const F = entries.filter((t) => t.group === 'free')
const missing = H.filter((t) => t.missingRequired.length)
const result = {
  examined: entries.length,
  packets: entries.reduce((n, r) => n + r.ops.length, 0),
  free: series(F),
  targeted: series(H),
  freePacket: series(F.filter((t) => t.witness === 'packet')),
  freeOther: series(F.filter((t) => t.witness === 'program')),
  targetedMissingRequired: missing.map((t) => t.id),
  targetedAllButWrong: H.filter(
    (t) => t.containsAll.includes(t.selection) && t.outcome !== 'hit'
  ).map((t) => t.id),
  entries,
}
console.log(JSON.stringify(result, null, 2))
