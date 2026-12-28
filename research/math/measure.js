// Run one documented comparison. A development run has no code path
// reading the official test split and refits on the 800 training rows.
import assert from 'node:assert/strict'
import { cpus } from 'node:os'
import { readFileSync, writeFileSync } from 'node:fs'
import { split, hash, readData } from './source.js'
import { pack, unpack } from './codec.js'
import { fit, events } from './fit.js'
import { select, manifest, lines } from './selection.js'
import { guard, solvers, assess } from './compare.js'

const [directory, mode, out] = process.argv.slice(2)
if (!directory || !out || !['--dev', '--test'].includes(mode))
  throw Error('Usage: node research/math/measure.js DATA --dev|--test OUTPUT_PREFIX')
const external = mode === '--test'
const data = split(directory, external)
const bytes = external
  ? readFileSync(new URL('weights.bin', import.meta.url))
  : pack(fit(events(data.train, 8)))
assert.equal(
  hash(bytes),
  external
    ? '9c75f8cd5dc0dfff8f62f3a503702e301ff6c46e4b94c03fc52d885d3dc3527e'
    : '7a283dc618e6a823e8b6801e57a141feef1add2795a1b96a18d0f55f5f6921d4'
)
const weights = unpack(bytes)
const paths = solvers(data.train, weights)
const raw = external
  ? readData(directory, 'test')
  : { size: data.dev.length, digest: data.digest, rows: data.dev }
const known = external ? data.known : new Set(data.train.map((r) => r.mask))
const rows = select(data.train, known, raw.rows)
const meta = {
  kind: external ? 'external' : 'development',
  cpu: cpus()[0].model,
  node: process.version,
  trainDigest: data.digest,
  trainSize: data.train.length,
  weights: hash(bytes),
  corpus: raw.digest,
  total: raw.size,
  qualified: rows.length,
  passes: 5,
}
writeFileSync(out + '-speech.jsonl', lines(manifest(rows)), { flag: 'wx' })
const logs = rows.map((row) => ({ ...row, arms: {}, ms: {} }))
const keys = Object.keys(paths)
// One warm pass followed by five measured passes. Reverse item order
// every other pass and rotate arm order to distribute first-use effects.
for (let round = -1; round < meta.passes; round++) {
  const batch = round % 2 === 0 ? logs : [...logs].reverse()
  for (const [k, row] of batch.entries()) {
    for (let j = 0; j < keys.length; j++) {
      const name = keys[(j + k + round + keys.length) % keys.length]
      const run = paths[name]
      const start = performance.now()
      const result = guard(() => run(row.request))
      const elapsed = performance.now() - start
      if (round < 0) {
        row.arms[name] = result
        row.ms[name] = []
      } else {
        assert.deepEqual(result, row.arms[name], row.id + ' ' + name + ' changed across passes')
        row.ms[name].push(Math.round(elapsed * 10000) / 10000)
      }
    }
  }
  console.log(round < 0 ? 'warm' : 'pass ' + (round + 1))
}
for (const row of logs) row.check = assess(row, row.arms)
writeFileSync(out + '-typed.jsonl', lines([meta, ...logs]), { flag: 'wx' })
const primary = logs.filter((r) => r.group === 'primary')
console.log('admitted', logs.length, 'primary', primary.length, 'voice', manifest(rows).length)
for (const arm of keys) console.log(arm, primary.filter((r) => !r.check[arm].reason).length)
