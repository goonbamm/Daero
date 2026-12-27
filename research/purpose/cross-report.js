// Neither a speech workload nor a held-out operator test. See CROSSED.md.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { shape } from './structure.js'
import { sha } from './audit.js'
import { references } from './cross-capture.js'
import { crossed } from './cross-check.js'
import { dataset } from './crossed.js'
import { compact } from '../../public/spans.js'

const read = (f) => readFileSync(f, 'utf8')
const seals = {
  'crossed.seed': 'a36acc6cfe131036340ce8cfcc04ce6b2b8745366d4d623424547611d3f9dbc9',
  'crossed.jsonl': 'fceab480d2fb6f10b945b05799303d5d3f6ab517373b581f86fed98d9d33b92d',
  'cross-before.json': '57273c388d9d7f4295a8f05ca2802667fb5239d52399af05d12810fcff019333',
  'cross-retest.json': 'a697cbf64e77344dcf7b0d74c8f4ed725abd617cae73f81d866417f4f654deb8',
  'cross-after.json': '2718023761448baa3f77d85be19e46a6902f37e4afbedf5ae0ddbfca6649b4c7',
}
export function results(
  folder = 'research/purpose/corpus',
  dir = 'research/results/purpose',
  extra = ['retest']
) {
  for (const [name, hash] of Object.entries(seals))
    assert.equal(sha(read(join(name.startsWith('cross-') ? dir : folder, name))), hash, name)
  const tasks = dataset(folder)
  const ref = references()
  assert.equal(ref.length, 161)
  assert.equal(new Set(tasks.map((t) => [t.op, t.reducer, t.high].join())).size, 40)
  const words = new Set(ref.map((x) => compact(x.request)))
  for (const g of tasks) assert.ok(!words.has(compact(g.request)), g.id)
  const training = [
    'scripts/signals.txt',
    'research/goals/concepts.txt',
    'research/goals/effects.txt',
    'research/goals/measures.txt',
    'research/questions/spans.txt',
    'recipes.md',
  ]
  const known = compact(training.map(read).join(' '))
  const operands = new Set(tasks.flatMap((t) => t.operands))
  console.log(
    'Operand names in training or recipes',
    operands.size,
    [...operands].filter((n) => known.includes(compact(n)))
  )
  for (const g of tasks) assert.ok(!known.includes(compact(g.request)), g.id)
  return ['before', 'after', ...extra].map((name) => {
    const { revision, sources, known } = JSON.parse(read(join(dir, 'cross-' + name + '.json')))
    assert.equal(known.length, ref.length)
    assert.equal(sources.length, tasks.length)
    const shapes = new Set(known.map(shape).filter(Boolean))
    const rows = tasks.map((g, i) => ({
      ...crossed(g, sources[i], shapes),
      source: sources[i],
      goal: g,
    }))
    const passed = rows.filter((r) => r.trace)
    const summary = {
      name,
      revision,
      reference: shapes.size,
      passed: passed.length,
      distinct: new Set(passed.map((r) => r.structure)).size,
      newShapes: new Set(passed.filter((r) => r.novel).map((r) => r.structure)).size,
      novel: passed.filter((r) => r.novel).length,
      misses: rows.filter((r) => r.error).map((r) => [r.id, r.error]),
    }
    return { summary, rows }
  })
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const { summary } of results(...process.argv.slice(2, 4))) console.log(summary)
}
