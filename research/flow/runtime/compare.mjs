import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const arm = process.argv[2] ?? 'runtime'
assert(['frame', 'guarded', 'runtime'].includes(arm))
const sourceDir = new URL('../' + arm + '/', import.meta.url)
const read = (s) => readFileSync(new URL(s, sourceDir), 'utf8').trim()
const runs = (s) => read(s).split('\n').map(JSON.parse)
const candidate = read('locked.sha256').split(' ')[0]
const report = []
for (const group of ['open', 'targeted']) {
  const [base, ...before] = runs('../' + group + '-runs.jsonl')
  const [retry, ...after] = runs(group + '-runs.jsonl')
  const summary = JSON.parse(read(group + '-summary.json'))
  assert.equal(before.length, after.length)
  assert.deepEqual(base.css, retry.css)
  assert.equal(retry.html[0], base.html[0])
  assert.equal(retry.html[1], candidate)
  for (const k of ['goals', 'browser', 'desktop', 'mobile', 'repeats', 'arms'])
    assert.deepEqual(base[k], retry[k])
  const differences = []
  for (const [i, x] of before.entries()) {
    const y = after[i]
    for (const k of ['id', 'j', 'arm']) assert.equal(x[k], y[k])
    for (const k of [
      'route',
      'source',
      'tools',
      'outline',
      'status',
      'declined',
      'interpretation',
      'message',
      'screen',
    ]) {
      if (x[k] !== y[k]) differences.push([x.id, x.arm, x.j, k])
    }
  }
  const pass =
    (summary.openTimingPassed ?? true) &&
    differences.length === 0 &&
    summary.measures.every((m) => !m.errors.length && !m.overflowDesktop && !m.overflowMobile)
  report.push({ group, observations: before.length, differences, pass })
}
console.log(JSON.stringify({ pass: report.every((x) => x.pass), report }, null, 2))
