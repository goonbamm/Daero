// Static checks complement a review of the planner and the training inputs.
// A shared word, role or mathematical formula is expected. This cannot detect
// encoded lookups or prove that a developer had no knowledge of a task family.
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { readFileSync } from 'node:fs'
import { lines, sha } from './audit.js'
import { compact } from '../../public/spans.js'
import { experiments } from './names.js'

const read = (path) => readFileSync(path, 'utf8')
const lock = JSON.parse(read('research/purpose/commitments.json'))
lock['paper.jsonl'] = 'cd97e956172d3c60e66522746055cfbc60b69ae379477f175a78d8aaa6d56c56'
lock['crossed.jsonl'] = 'fceab480d2fb6f10b945b05799303d5d3f6ab517373b581f86fed98d9d33b92d'
lock['situations.jsonl'] = JSON.parse(read('research/purpose/situations.lock.json')).corpus
lock['ratios.jsonl'] = JSON.parse(read('research/purpose/ratios.lock.json')).corpus
const prompts = [
  'first',
  'second',
  'third',
  'validation',
  'open',
  'paper',
  'crossed',
  'situations',
  'ratios',
].flatMap((name) => {
  const file = name + '.jsonl'
  const text = read('research/purpose/corpus/' + file)
  assert.equal(sha(text), lock[file])
  return lines(text)
})
const training = [
  'scripts/signals.txt',
  'research/goals/concepts.txt',
  'research/goals/effects.txt',
  'research/goals/measures.txt',
  'research/questions/spans.txt',
  'recipes.md',
]
const scripts = [
  'scripts/train.js',
  'scripts/signals.js',
  'scripts/effects.js',
  'scripts/slots.js',
  'scripts/recipes.js',
  'scripts/ridge.js',
]
const { metafile } = await build({
  entryPoints: ['public/index.js', 'public/browser.js', 'public/app.js'],
  platform: 'browser',
  target: 'es2022',
  bundle: true,
  write: false,
  outdir: 'dist',
  metafile: true,
})
const modules = Object.keys(metafile.inputs)
for (const path of modules)
  assert.match(path, /^public\/[^/]+\.js$/, 'unexpected import into browser')
for (const path of [...scripts, ...modules]) {
  const source = read(path)
  assert.doesNotMatch(
    source,
    /research\/purpose|(?:first|second|third|validation|crossed|open|paper|situations|ratios)\.jsonl|commitments\.json/,
    path
  )
}
for (const path of [...training, ...scripts, ...modules]) {
  const source = compact(read(path))
  for (const { id, request } of prompts)
    assert.ok(!source.includes(compact(request)), path + ' repeated ' + id)
}
const features = compact(training.map(read).join('\n'))
const operands = new Set([...experiments()].flatMap((e) => [e.left, e.right]))
const copied = [...operands].filter((s) => features.includes(compact(s)))
console.log(
  prompts.length +
    ' requests, ' +
    modules.length +
    ' browser modules, ' +
    training.length +
    ' training or recipe sources, zero full-request matches'
)
console.log(
  'Constructed labels in training or recipes:',
  copied.length,
  'of',
  operands.size,
  copied
)
