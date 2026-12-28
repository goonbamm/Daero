// Development diagnostics. This script has no test mode.
import { readFileSync } from 'node:fs'
import { corpus } from './corpus.js'
import { parse } from './parse.js'
import { unpack } from './model.js'
import { check, mismatch } from './check.js'
import { compile } from './compile.js'

const [directory, binary, n] = process.argv.slice(2)
if (!binary || !directory) throw Error('Expected DATA and weights')
const { rows } = corpus(directory, 'dev')
const model = unpack(readFileSync(binary))
const times = [],
  buckets = {},
  errors = {}
const series = (name, ok) => {
  const stats = (buckets[name] ??= [0, 0])
  stats[0] += Number(ok)
  stats[1]++
}
for (const row of rows.slice(0, Number(n) || rows.length)) {
  const { query, question } = row
  const start = performance.now()
  const result = parse(model, question)
  const source = result && compile(result.query)
  times.push(performance.now() - start)
  let why = mismatch(query, result?.query)
  if (!why) why = check(query, source).reason
  const expected = check(query, compile(query))
  if (expected.reason)
    throw Error('Reference failed for development row ' + row.id + ' ' + expected.reason)
  if (why) errors[why] = (errors[why] ?? 0) + 1
  series('all', !why)
  series(query.op, !why)
  series(query.where.length + ' conditions', !why)
  series(result?.penalty === 0 ? 'local consistency' : 'constrained change', !why)
  if (process.env.FAILURES === why)
    console.log(row.id, question, JSON.stringify(result?.query), JSON.stringify(query))
}
console.log(
  'dev',
  times.length,
  'generation p50 ms',
  times.sort((a, b) => a - b)[Math.ceil(times.length / 2) - 1].toFixed(3)
)
console.log('errors', errors)
for (const [label, [passed, count]] of Object.entries(buckets)) {
  console.log(label, passed + '/' + count, ((100 * passed) / count).toFixed(1) + '%')
}
