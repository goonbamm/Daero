// Select the second block of the *same* public text evaluation. Its
// recordings are new. Do not treat this as a fresh holdout of questions.
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { hash } from './source.js'
import { manifest, listenSubset, lines } from './selection.js'
import assert from 'node:assert/strict'

export function followup(rows) {
  const previous = new Set(listenSubset(rows).map((r) => r.id))
  const rest = rows.filter((r) => !previous.has(r.id))
  const subset = listenSubset(rest)
  const samples = manifest(rest).map((r) => ({
    ...r,
    seed: r.seed + previous.size,
    // Give the synthesizer Korean readings of these Unicode units.
    request: r.request.replaceAll('㎠', '제곱센티미터').replaceAll('㎝', '센티미터'),
  }))
  assert.equal(previous.size, 40)
  assert.equal(samples.length, 40)
  assert.equal(new Set([...previous, ...samples.map((r) => r.id)]).size, 80)
  return { subset, samples }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const input = new URL('../results/math/dmath-typed.jsonl', import.meta.url)
  const [, ...rows] = readFileSync(input, 'utf8').trim().split('\n').map(JSON.parse)
  const content = lines(followup(rows).samples)
  const output = process.argv[2]
  if (!output) throw Error('Usage: node research/math/next-speech.js OUTPUT.jsonl')
  writeFileSync(output, content, { flag: 'wx' })
  console.log(hash(content))
}
