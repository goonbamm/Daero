import { predict } from './predict.mjs'
import { build } from '../compact/compiler.mjs'
import { verify } from '../compact/verify.mjs'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
// Same VM checks as forms/dataset.mjs, with fresh machines per suite.
function check(src, steps) {
  if (!steps.some((x) => x?.['!경고'] != null)) return verify({ src, steps })
  const m = build(src).machine
  let n = 0
  for (const step of steps)
    for (const [k, x] of Object.entries(step)) {
      if (k === '!경고') {
        assert.equal(m.view.find((v) => v.kind === 'alert').enabled, x)
        n++
      } else if (k.startsWith('=')) {
        assert.ok(Math.abs(m.view.find((v) => v.label === k.slice(1)).value - x) < 1e-6)
        n++
      } else assert.ok(m.set(k, x))
    }
  return n
}
const rows = readFileSync('../forms/pilot.jsonl', 'utf8').trim().split('\n').map(JSON.parse)
const stats = {}
for (const r of rows) {
  const group =
    r.source === 'synthetic'
      ? r.suites[0].some((s) => s?.['!경고'] != null)
        ? 'numeric'
        : 'stateful'
      : 'authored'
  const s = (stats[group] ??= { n: 0, runnable: 0, pass: 0 })
  s.n++
  const { src } = predict(r.text)
  if (!src) continue
  try {
    if (!build(src).machine.view.length) continue
    s.runnable++
    assert.equal(
      r.suites.reduce((n, a) => n + check(src, a), 0),
      r.checks
    )
    s.pass++
  } catch {}
}
console.log(stats)
writeFileSync('replay.json', JSON.stringify(stats, null, 2))
