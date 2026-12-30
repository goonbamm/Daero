// Pilot only. appId pairs, exact structural shapes and generator families must not cross splits.
import { parse, program } from '../encoding/ir.mjs'
import { canonical, represent, restore } from './semantic.mjs'
import { read, write } from './wire.mjs'
import { verify } from '../compact/verify.mjs'
import { build } from '../compact/compiler.mjs'
import { numericData } from './numeric-data.mjs'
import { stateData } from './state-data.mjs'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
const hash = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16)
const json = (p) => JSON.parse(fs.readFileSync(p + '.json'))
const extra = json('edge'),
  alts = json('alt')
const entries = []
for (const c of json('corpus').slice(0, 100)) {
  const { id, src, text, steps } = c
  assert.equal(extra.find((x) => x.id === id).id, id)
  if (id === 42 || id === 82) continue
  const family = 'authored-' + id
  for (const [j, t] of [text, alts.find((x) => x.id === id).text].entries()) {
    entries.push({
      family,
      source: j ? 'paraphrase' : 'original',
      text: t,
      src,
      steps,
      extra: extra.find((x) => x.id === id).steps,
    })
  }
}
for (const x of [...numericData(), ...stateData()]) entries.push({ ...x, source: 'synthetic' })
const dataset = []
const norm = (s) => s.toLowerCase().replace(/[^\p{L}\d]/gu, '')
const seen = new Set()
const parents = new Map()
function root(k) {
  if (!parents.has(k)) parents.set(k, k)
  if (parents.get(k) !== k) parents.set(k, root(parents.get(k)))
  return parents.get(k)
}
function check(src, steps) {
  if (!steps.some((x) => x?.['!경고'] != null)) return verify({ src, steps })
  const m = build(src).machine
  let n = 0
  for (const step of steps)
    for (const [k, x] of Object.entries(step)) {
      if (k === '!경고') {
        assert.equal(m.view.find((v) => v.kind === 'alert').enabled, x)
        n++
      } else if (k.startsWith('=')) {
        assert.ok(Math.abs(m.view.find((v) => v.label === k.slice(1)).value - x) < 1e-6)
        n++
      } else assert.ok(m.set(k, x))
    }
  return n
}
const tuple = (n) => [n.op, n.value, ...n.args.map(tuple)]
const shape = (n) => [
  n.op === 'lit' ? (n.value.startsWith('"') ? 'string' : 'number') : n.op,
  ...n.args.map(shape),
]
for (const [i, c] of entries.entries()) {
  try {
    const { text, src, family, source, steps, extra = [] } = c
    const signature = norm(text)
    assert.ok(!seen.has(signature), 'Duplicate utterance')
    seen.add(signature)
    const original = parse(src)
    const tree = canonical(original).tree
    const input = represent(tree, 'frame')
    const code = write(input, 'frame', text)
    const recovered = restore(read(code, 'frame', text), 'frame')
    assert.deepEqual(recovered, tree)
    const restored = program(recovered)
    const count = check(restored, steps) + (extra.length ? check(restored, extra) : 0)
    assert.ok(count >= 3, 'Fewer than three assertions')
    const structure = hash(JSON.stringify(tree.map(shape)))
    parents.set(root(family), root(structure))
    dataset.push({
      id: i + 1,
      source,
      family,
      structure,
      text,
      frame: input.map(tuple),
      src: restored,
      suites: extra.length ? [steps, extra] : [steps],
      checks: count,
    })
  } catch (e) {
    console.error(i + 1, c.family, c.text.slice(0, 60))
    throw e
  }
}
const splits = ['train', 'dev', 'test']
const stats = {}
for (const x of dataset) {
  const h = parseInt(hash('split-v1:' + root(x.family)).slice(0, 8), 16) % 100
  x.split = h < 70 ? 'train' : h < 85 ? 'dev' : 'test'
}
const distinct = (a, k) => new Set(a.map((x) => x[k])).size
for (const split of ['all', ...splits]) {
  const data = dataset.filter((x) => split === 'all' || x.split === split)
  stats[split] = {
    n: data.length,
    structures: distinct(data, 'structure'),
    families: distinct(data, 'family'),
    checks: data.reduce((s, x) => s + x.checks, 0),
    programs: distinct(data, 'src'),
    synthetic: data.filter((x) => x.source === 'synthetic').length,
  }
}
for (const k of ['structures', 'families', 'programs'])
  assert.equal(
    stats.all[k],
    splits.reduce((s, t) => s + stats[t][k], 0)
  )
fs.writeFileSync('pilot.jsonl', dataset.map((x) => JSON.stringify(x)).join('\n') + '\n')
fs.writeFileSync('pilot-stats.json', JSON.stringify(stats, null, 2) + '\n')
console.log(stats)
