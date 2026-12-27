import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { compact, vector } from '../public/spans.js'
import { ridge } from './ridge.js'

const training = readFileSync(new URL('signals.txt', import.meta.url), 'utf8')
const data = new Map()
for (const line of training.split('\n')) {
  if (!line.trim() || line.startsWith('#')) continue
  const [labels, ...phrases] = line.trim().split(/\s+/)
  assert.ok(phrases.length > 0)
  for (const item of phrases) {
    const phrase = compact(item)
    const classes = data.get(phrase) ?? new Set()
    if (labels !== '-') for (const label of labels.split(',')) classes.add(label)
    data.set(phrase, classes)
  }
}
const model = ridge(data, vector)
const output =
  '// Learned from short semantic phrases. Rebuild with node scripts/signals.js\nexport default ' +
  JSON.stringify(model) +
  '\n'
const file = new URL('../public/signal-weights.js', import.meta.url)
if (process.argv.includes('--check'))
  assert.ok(readFileSync(file, 'utf8') === output, 'Signal weights out of date')
else writeFileSync(file, output)
console.log(
  data.size,
  'training phrases,',
  model.targets.length,
  'semantic properties,',
  Object.keys(model.sparse).length,
  'features,',
  Buffer.byteLength(output),
  'bytes'
)
