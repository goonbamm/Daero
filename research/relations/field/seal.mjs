// Separate the answer sheet from the only bytes ever given to the apps.
// Uses no inference code. A collision is a reportable result, never a basis
// for replacing a question.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { read, sha } from './mask.mjs'
import { make } from '../training/generator.mjs'
import proof from '../results/proof-8192.json' with { type: 'json' }

const block = (prefix) =>
  Array.from({ length: 16 }, (_, i) => prefix + String(i + 1).padStart(2, '0'))
const groups = {
  A: block('A'),
  B: block('B'),
  HX: [
    ...Array.from({ length: 8 }, (_, i) => ['H' + (i + 1) + 'a', 'H' + (i + 1) + 'b']).flat(),
    ...block('X'),
  ],
}
export const ids = Object.values(groups).flat()
export const group = (id) => (id[0] === 'H' ? 'targeted' : id[0] === 'X' ? 'outside' : 'free')
export const normalize = (s) =>
  s
    .normalize('NFC')
    .replace(/[^\p{L}0-9]/gu, '')
    .replace(/\d+/g, '#')
export function validate(goals, expected = ids) {
  assert.deepEqual(
    goals.map((r) => r.id),
    expected
  )
  const nonempty = (s) => typeof s === 'string' && !!s.trim() && s.isWellFormed()
  for (const g of goals) {
    assert.deepEqual(Object.keys(g).sort(), ['allowed', 'criteria', 'id', 'steps', 'text'], g.id)
    assert(nonempty(g.text) && g.text.length <= 2000 && !g.text.includes('\r'), g.id)
    assert(nonempty(g.allowed) && nonempty(g.criteria), g.id)
    assert(Array.isArray(g.steps) && g.steps.length >= 1, g.id)
    for (const s of g.steps) {
      assert.deepEqual(Object.keys(s).sort(), ['do', 'expect'], g.id)
      assert(nonempty(s.do) && nonempty(s.expect), g.id)
    }
  }
  return goals
}
const fixture = (p) => read(new URL(p, import.meta.url))
function corpus() {
  const checked = (split) => {
    const { examples, sha256 } = proof.cohorts[split]
    const set = make(examples, split !== 'train')
    assert.equal(sha(JSON.stringify(set)), sha256)
    return set.map((r) => r.text)
  }
  const historical = [
    '../../flow/open.json',
    '../../flow/contrast.json',
    '../../flow/targeted.json',
    '../../scale/cpu/fresh.json',
    '../../scale/width/goals.json',
    '../../scale/factors/goals.json',
    '../../scale/projection/goals.json',
    '../../scale/local/goals.json',
    '../../comparison/six/goals.json',
    '../../comparison/transfer/goals.json',
  ]
  return {
    train: checked('train'),
    validation: checked('synthetic-validation'),
    development: [
      ...['first', 'more'].flatMap((n) =>
        fixture('../dev/' + n + '.json').flatMap((r) => [r.a, r.b])
      ),
      ...fixture('../dev/out.json'),
      ...fixture('../dev/operations.json'),
      ...fixture('../examples.json').map((r) => r[2]),
      ...fixture('../speech/development.json').map((r) => r.text),
    ],
    published: historical.flatMap((p) =>
      fixture(p).flatMap((r) => [r.text, r.prompt, r.a, r.b].filter((x) => typeof x === 'string'))
    ),
  }
}
function grams(t) {
  const array = Array.from(t)
  return new Set(array.slice(1).map((c, i) => array[i] + c))
}
export function audit(goals, sets = corpus()) {
  const prior = Object.entries(sets).map(([set, texts]) => {
    const rows = texts.map((text, i) => ({ i, raw: text, clean: normalize(text) }))
    return [set, rows.map((r) => ({ ...r, bigrams: grams(r.clean) }))]
  })
  const overlaps = []
  for (const { id, text } of goals) {
    const raw = [],
      normalized = []
    const clean = normalize(text)
    const bg = grams(clean)
    let best = 0,
      closest = null
    for (const [set, rows] of prior)
      for (const row of rows) {
        const { i, raw: other, clean: otherNorm, bigrams } = row
        if (text === other) raw.push([set, i])
        if (clean === otherNorm) normalized.push([set, i])
        let count = 0
        for (const gram of bg) if (bigrams.has(gram)) count++
        const score = count / (bg.size + bigrams.size - count || 1)
        if (score > best) {
          best = score
          closest = { set, i, text: other }
        }
      }
    const duplicates = goals
      .filter((o) => o.id !== id && normalize(o.text) === clean)
      .map((o) => o.id)
    overlaps.push({ id, raw, normalized, duplicates, bigramJaccard: +best.toFixed(5), closest })
  }
  return { size: Object.fromEntries(prior.map(([k, rows]) => [k, rows.length])), overlaps }
}
if (import.meta.main) {
  const [source, dir] = process.argv.slice(2)
  const files = {},
    goals = []
  for (const [name, expected] of Object.entries(groups)) {
    const buffer = readFileSync(join(source, name + '.json'))
    files[name] = sha(buffer)
    goals.push(...validate(JSON.parse(buffer), expected))
  }
  validate(goals)
  const requests = goals.map(({ id, text }) => ({ id, text }))
  const contents = { goals, requests, overlap: audit(goals) }
  for (const [name, data] of Object.entries(contents)) {
    const bytes = JSON.stringify(data, null, 2) + '\n'
    files[name] = sha(bytes)
    writeFileSync(join(dir, name + '.json'), bytes, { flag: 'wx' })
  }
  writeFileSync(join(dir, 'authors.sha256.json'), JSON.stringify(files, null, 2) + '\n', {
    flag: 'wx',
  })
  console.log(JSON.stringify(files))
}
