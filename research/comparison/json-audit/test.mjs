import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { compileOutline } from '../../../public/outline.js'
import { diagnostic, load } from './inspect.mjs'

const { tasks } = load()
test('Both excluded outlines fail at the original compiler', () => {
  const path = new URL('../../results/comparison/six/qwen.jsonl', import.meta.url)
  const excluded = readFileSync(path, 'utf8')
    .trim()
    .split('\n')
    .map(JSON.parse)
    .filter((r) => r.event === 'trial' && r.arm === 'outline' && r.score.reason === 'gate')
  assert.deepEqual(
    excluded.map((r) => r.id),
    ['A09', 'A23']
  )
  for (const r of excluded) assert.equal(compileOutline(r.raw.trim()), null)
})
const sample = (arm, id) => tasks.find((t) => t.row.arm === arm && t.row.id === id).row.raw

test('Original controls and all 21 exclusions partition the two formats', () => {
  const totals = Object.groupBy(tasks, (t) => t.kind)
  assert.deepEqual(Object.fromEntries(Object.entries(totals).map(([k, v]) => [k, v.length])), {
    control: 75,
    expression: 17,
    'unused-state': 1,
    catalog: 2,
    'invalid-json': 1,
  })
})

test('Only an unreferenced state key is ignored for the narrow check', () => {
  const text = sample('a2ui', 'A16')
  assert.equal(diagnostic('a2ui', text), 'unused-state')
  const row = JSON.parse(text)
  row.createSurface.components.at(-1).text.args.y['@path'] = '/result'
  assert.throws(() => diagnostic('a2ui', JSON.stringify(row)))
  assert.equal(diagnostic('a2ui', sample('a2ui', 'A06')), 'catalog')
})

test('Only inert number data and local field references are replayable', () => {
  const r = JSON.parse(sample('a2ui', 'A16'))
  const args = r.createSurface.components.at(-1).text.args
  for (const other of [
    { '@path': '/a/child' },
    { '@call': 'store' },
    { '@path': 'not a path' },
    'unknown',
  ]) {
    args.y = other
    assert.throws(() => diagnostic('a2ui', JSON.stringify(r)))
  }
  const s = JSON.parse(sample('jsonRender', 'B24'))
  s.elements.a.type = 'Button'
  assert.throws(() => diagnostic('jsonRender', JSON.stringify(s)))
  assert.equal(diagnostic('jsonRender', sample('jsonRender', 'A13')), 'invalid-json')
})
