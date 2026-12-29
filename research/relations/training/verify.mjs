import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { gzipSync } from 'node:zlib'
import { make, prohibited, axes } from './generator.mjs'
import { realize } from '../compose.js'
import { decode } from '../codec.js'
import { transcript } from './behavior.mjs'

function structural(packet) {
  // Normalize names, literal values and display text. Real calculation and
  // write pointers remain significant. The final edit/remove controls do
  // not define a new calculation.
  return decode(packet)
    .filter(([op]) => !['edit', 'remove'].includes(op))
    .map(([op, , ...args]) => (['num', 'const'].includes(op) ? [op] : [op, ...args]))
}
const hash = (x) =>
  createHash('sha256')
    .update(typeof x === 'string' ? x : JSON.stringify(x))
    .digest('hex')
function inspect(item) {
  const { facts: f, edges: e, alt, role } = item
  assert.deepEqual(
    Object.keys(e).filter((k) => alt[k] !== e[k]),
    [role]
  )
  const proofs = []
  for (const candidate of [e, alt]) {
    assert.equal(prohibited(f, candidate), null)
    const { source, packet } = realize(f, candidate)
    const signature = structural(packet)
    const trace = transcript(f, candidate, source)
    proofs.push({ shape: hash(signature), trace: hash(trace), signature, steps: trace.length })
  }
  assert.notEqual(
    proofs[0].trace,
    proofs[1].trace,
    'indistinguishable counterfactual ' + JSON.stringify(item)
  )
  return proofs
}
const [destination, scale = '1024'] = process.argv.slice(2)
const count = Number(scale)
assert(destination && [1024, 8192].includes(count), 'node verify.mjs DIR 1024|8192')
mkdirSync(destination, { recursive: true })
const path = join(destination, 'proof-' + count)
assert(!existsSync(path + '.jsonl.gz'), 'use a new directory')
const blocked = new Set()
const norm = (s) =>
  s
    .normalize('NFC')
    .replace(/[^\p{L}0-9]/gu, '')
    .replace(/\d+/g, '#')
for (const name of ['first', 'more', 'out']) {
  for (const x of JSON.parse(readFileSync(new URL('../dev/' + name + '.json', import.meta.url)))) {
    for (const s of [x.a, x.b, x.text, typeof x === 'string' ? x : null])
      if (s) blocked.add(norm(s))
  }
}
for (const x of JSON.parse(readFileSync(new URL('../../flow/open.json', import.meta.url))))
  blocked.add(norm(x.text ?? x.prompt))
const start = process.cpuUsage(),
  cohorts = {},
  signatures = {},
  records = []
for (const [split, N] of [
  ['synthetic-validation', 256],
  ['train', count],
]) {
  const rows = make(N, split !== 'train')
  const counter = Object.fromEntries(axes.map((r) => [r, 0]))
  const corpus = []
  let steps = 0
  for (const item of rows) {
    assert(!blocked.has(norm(item.text)), 'duplicate normalized text')
    blocked.add(norm(item.text))
    const [a, b] = inspect(item)
    steps += a.steps + b.steps
    counter[item.role]++
    if (split === 'train') signatures[a.shape] = a.signature
    corpus.push(item)
    records.push(
      JSON.stringify({
        split,
        ...item,
        proofs: [a, b].map(({ shape, trace }) => ({ shape, trace })),
      })
    )
  }
  cohorts[split] = { examples: N, pairedActionChecks: steps, roles: counter, sha256: hash(corpus) }
}
const raw = records.join('\n') + '\n'
writeFileSync(path + '.jsonl.gz', gzipSync(raw, { level: 9 }), { flag: 'wx' })
const t = process.cpuUsage(start)
const result = {
  cohorts,
  sha256: hash(raw),
  normalizedDuplicates: 0,
  indistinguishableNegatives: 0,
  prohibitedTargets: 0,
  prohibitedAlternatives: 0,
  trainingShapes: Object.keys(signatures).length,
  verificationCpuSec: (t.user + t.system) / 1e6,
}
writeFileSync(path + '.json', JSON.stringify(result, null, 2) + '\n', { flag: 'wx' })
writeFileSync(path + '.shapes.json', JSON.stringify(signatures) + '\n', { flag: 'wx' })
console.log(JSON.stringify(result, null, 2))
