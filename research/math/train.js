import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { split, hash } from './source.js'
import { events, fit } from './fit.js'
import { pack, unpack } from './codec.js'
import { labels } from './labels.js'
import { rank, compile } from './infer.js'
import { quantities } from './features.js'
import { createMachine } from '../../public/program.js'
import { grade, equivalent } from './check.js'

const [directory, action] = process.argv.slice(2)
if (!directory || !['--dev', '--write', '--check'].includes(action))
  throw Error('Usage: node research/math/train.js DATA_DIRECTORY --dev|--write|--check')
const target = new URL('weights.bin', import.meta.url)
const { train, dev, size } = split(directory, action !== '--dev')
assert.equal(size, 7943)
assert.equal(train.length + dev.length, 1025)
assert.equal(dev.length, action === '--dev' ? 225 : 0)
const dataset = events(train, 8)
const bytes = pack(fit(dataset))
const weights = unpack(bytes)
console.log({
  train: train.length,
  pairs: dataset.samples.length,
  features: dataset.codes.length,
  kept: weights.size,
  bytes: bytes.length,
  sha256: hash(bytes),
})
if (action === '--write') writeFileSync(target, bytes)
else if (action === '--check') assert.deepEqual(bytes, new Uint8Array(readFileSync(target)))
else {
  let best = 0,
    number = 0,
    topThree = 0,
    runnable = 0,
    verified = 0
  for (const row of dev) {
    const { request, values, program, answer } = row
    const data = quantities(request)
    const choices = rank(weights, data)
    const gold = JSON.stringify(labels(program, values.length))
    const index = choices.findIndex(
      (c) => JSON.stringify(labels(c.program, values.length)) === gold
    )
    best += index === 0
    topThree += index >= 0 && index < 3
    const built = choices[0] && compile(data, choices[0].program)
    if (!built) continue
    const m = createMachine(built.source)
    const output = m.view.find((v) => v.kind === 'show')?.value
    runnable += Number.isFinite(output)
    number += Math.abs(output - Number(answer)) < 1e-8
    if (equivalent(program, built.program, values.length) && !grade(row, built.source).reason)
      verified++
  }
  console.log({ dev: dev.length, runnable, number, best, topThree, verified })
}
