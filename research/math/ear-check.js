// Recreate the solver from the development split, never the refit release
// weights. Re-score both readings, including every fallback and failure.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { hash, split } from './source.js'
import { lines } from './selection.js'
import { acousticRows } from './acoustic-data.js'
import { fit, events } from './fit.js'
import { pack, unpack } from './codec.js'
import { generate } from './infer.js'
import { transcript } from './speech.js'
import { grade, equivalent } from './check.js'

export const headHash = () => hash(readFileSync(new URL('./ear.npz', import.meta.url)))
const sha = /^[0-9a-f]{64}$/
const solve = (weights, goal, input) => {
  const found = generate(weights, input)
  const right = JSON.stringify(found?.values) === JSON.stringify(goal.values)
  const passes = (op) =>
    right &&
    equivalent(op.program, goal.program, goal.values.length) &&
    !grade(goal, op.source).reason
  return {
    numbers: right,
    correct: right && passes(found.options[0]),
    top3: right && found.options.some(passes),
  }
}

export function development(data, file, media = false) {
  const parts = split(data)
  assert.equal(parts.train.length, 800)
  assert.equal(parts.dev.length, 225)
  const manifest = acousticRows(parts)
  const dev = manifest.filter((row) => row.group === 'd')
  const goals = new Map(parts.dev.map((r) => [r.id, r]))
  const [meta, ...pairs] = readFileSync(file, 'utf8').trim().split('\n').map(JSON.parse)
  assert.deepEqual(meta, {
    kind: 'development',
    count: 225,
    model: headHash(),
    manifest: hash(lines(manifest)),
  })
  assert.equal(pairs.length, dev.length)
  const weights = unpack(pack(fit(events(parts.train, 8))))
  const results = []
  for (const [i, r] of pairs.entries()) {
    const row = dev[i]
    assert.equal(row.id, 'd' + r.id)
    assert.equal(row.speaker, r.speaker)
    assert.equal(row.seed, r.seed)
    assert.match(r.wav, sha)
    assert.match(r.features, sha)
    assert.equal(typeof r.words, 'string')
    assert.equal(typeof r.cues, 'string')
    if (media) {
      const name = row.id + '-' + row.speaker
      assert.equal(r.wav, hash(readFileSync(join(data, 'train-wav', name + '.wav'))))
      assert.equal(r.features, hash(readFileSync(join(data, 'train-feats', name + '.npy'))))
    }
    const goal = goals.get(r.id)
    results.push({
      typed: solve(weights, goal, goal.request),
      words: solve(weights, goal, transcript(r.words)),
      assisted: solve(weights, goal, transcript(r.cues || r.words)),
      fallback: !r.cues,
    })
  }
  const count = (f) => results.filter(f).length
  const stats = (method) =>
    Object.fromEntries(['numbers', 'correct', 'top3'].map((k) => [k, count((r) => r[method][k])]))
  return {
    n: results.length,
    typed: stats('typed'),
    words: stats('words'),
    assisted: stats('assisted'),
    gains: count((r) => !r.words.correct && r.assisted.correct),
    losses: count((r) => r.words.correct && !r.assisted.correct),
    fallback: count((r) => r.fallback),
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (name) =>
    process.argv.find((v) => v.startsWith('--' + name + '='))?.slice(name.length + 3)
  const dir = arg('data')
  if (!dir) throw Error('Expected --data=directory with original train.json')
  const file = arg('log') ?? new URL('../results/math/ear-development.jsonl', import.meta.url)
  console.log(development(dir, file, process.argv.includes('--media')))
}
