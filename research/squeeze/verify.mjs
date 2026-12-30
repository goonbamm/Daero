import fs from 'node:fs'
import assert from 'node:assert/strict'
import { build } from '../compact/compiler.mjs'
import { verify } from '../compact/verify.mjs'
const read = (f) => JSON.parse(fs.readFileSync(f + '.json', 'utf8'))
const pilot = fs.readFileSync('../forms/pilot.jsonl', 'utf8').trim().split('\n').map(JSON.parse)
const decoded = read('recovered.tmp')
const groups = Object.fromEntries(
  ['train', 'dev', 'test'].map((g) => [g, pilot.filter((r) => r.split === g)])
)
for (const [key, items, tests] of [
  ['devGPT', 'dev', 'dev'],
  ['blindGPT', 'items', 'tests'],
]) {
  const suites = ['a', 'b', 'c'].flatMap((k) => read('../instant/' + tests + '-' + k))
  groups[key] = read('../instant/' + items).map((r) => ({
    ...r,
    suites: suites.find((x) => x.id === r.id).suites,
  }))
}
// Pilot numeric checks use !경고 to indicate the anonymous alert.
function run(id, src, steps) {
  if (!steps.some((s) => s?.['!경고'] !== undefined)) return verify({ id, src, steps })
  const m = build(src).machine
  let checks = 0
  for (const step of steps)
    for (const [k, v] of Object.entries(step)) {
      if (k === '!경고') {
        assert.equal(m.view.find((e) => e.kind === 'alert').enabled, v)
        checks++
      } else if (k.startsWith('=')) {
        assert.ok(Math.abs(m.view.find((e) => e.label === k.slice(1)).value - v) < 1e-6)
        checks++
      } else assert.ok(m.set(k, v))
    }
  return checks
}
let i = 0
const counts = {}
for (const [group, rows] of Object.entries(groups)) {
  const result = (counts[group] = { rows: 0, suites: 0, checks: 0 })
  for (const r of rows) {
    const { id, src, group: g } = decoded[i++]
    assert.equal(r.id, id)
    assert.equal(g, group)
    assert.deepEqual(Buffer.from(src), Buffer.from(r.src))
    assert.equal(build(src).program, build(r.src).program)
    let n = 0
    for (const steps of r.suites) {
      n += run(id, src, steps)
      result.suites++
    }
    if (typeof r.checks === 'number') assert.equal(n, r.checks)
    result.checks += n
    result.rows++
  }
}
assert.equal(i, 1056)
assert.equal(decoded.length, i)
console.log(counts)
fs.writeFileSync('vm.json', JSON.stringify(counts, null, 2) + '\n')
