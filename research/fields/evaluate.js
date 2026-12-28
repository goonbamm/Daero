// Run offline, with all weights and both methods in memory. The first
// proposal is the only one graded. Repeats check timing and determinism.
import assert from 'node:assert/strict'
import { cpus } from 'node:os'
import { writeFileSync } from 'node:fs'
import { digest } from './corpus.js'
import { study, methods, hard, grade, reference, success, primary, quantile, ms } from './study.js'

const [part, dir, out] = process.argv.slice(2)
if (!out) throw Error('Usage: node research/fields/evaluate.js dev|test DATA_DIR OUTPUT.jsonl')
const { header, inputs, engines } = study(dir, part)
const iterations = 3
const warm = 96
const metadata = {
  ...header,
  kind: 'text',
  iterations,
  warm,
  version: process.version,
  cpu: cpus()[0].model,
}
console.log('Evaluating', inputs.length, 'of', header.total, part)
for (const name of methods) for (const { row } of inputs.slice(0, warm)) engines[name](row.question)
const results = inputs.map(({ info }) => ({ ...info }))
const retained = inputs.map(() => ({}))
const reverse = [...methods].reverse()
for (let pass = 0; pass < iterations; pass++) {
  for (const [i, { row }] of inputs.entries()) {
    const sentence = row.question
    for (const name of (pass + i) % 2 ? reverse : methods) {
      const start = performance.now()
      const app = engines[name](sentence)
      const duration = ms(performance.now() - start)
      if (!pass) {
        retained[i][name] = app ? { source: app.source, query: app.query } : null
        results[i][name] = { hash: app ? digest(app.source).slice(0, 16) : null, time: [] }
      } else {
        assert.equal(app?.source, retained[i][name]?.source)
        assert.deepEqual(app?.query, retained[i][name]?.query)
      }
      results[i][name].time.push(duration)
    }
  }
  console.log('Completed pass', pass + 1)
}
for (const [i, { row }] of inputs.entries()) {
  results[i].oracle = reference(row)
  for (const name of methods) Object.assign(results[i][name], grade(row, retained[i][name]))
}
writeFileSync(out, [metadata, ...results].map((row) => JSON.stringify(row) + '\n').join(''), {
  flag: 'wx',
})
for (const rows of [results.filter(primary), results.filter((r) => primary(r) && hard(r))]) {
  for (const name of methods) {
    const times = rows.flatMap((r) => r[name].time)
    console.log(
      name,
      rows.filter((r) => success(r, name)).length,
      '/',
      rows.length,
      'timings',
      quantile(times, 0.5),
      quantile(times, 0.95)
    )
  }
}
console.log('Reference programs failing', results.filter((r) => r.oracle.reason).length)
