import { readFile, writeFile } from 'node:fs/promises'
import { encode as o200k } from 'gpt-tokenizer/encoding/o200k_base'
import { encode as cl100k } from 'gpt-tokenizer/encoding/cl100k_base'
import { encodeLine, decodeLine } from '../public/lines.js'
import { isDeepStrictEqual as same } from 'node:util'
import recipes from '../public/recipes.js'
import { modelMessages } from '../model.js'

// Deduplicate by semantics (canonical tuple per spec), not by wording or
// speaker. Keep line breaks: a client must be able to parse a complete record.
const cases = new Map()
function add(id, specs) {
  if (!specs?.length) return
  const parts = specs.map(encodeLine)
  if (!same(parts.map(decodeLine), specs)) throw new Error('Round trip failed for ' + id)
  const compact = parts.join('\n') + '\n'
  if (!cases.has(compact))
    cases.set(compact, { id, json: specs.map((s) => JSON.stringify(s)).join('\n') + '\n', compact })
}
for (const source of ['prompts', 'validation-prompts']) {
  const data = await readFile(new URL('./voice/' + source + '.jsonl', import.meta.url), 'utf8')
  for (const line of data.trim().split('\n')) {
    const { id, target } = JSON.parse(line)
    add(source + '/' + id, target)
  }
}
for (const [alias, specs] of recipes) add('recipes/' + alias, specs)
const results = { count: cases.size }
for (const [name, encode] of [
  ['o200k_base', o200k],
  ['cl100k_base', cl100k],
]) {
  const counts = {}
  for (const format of ['json', 'compact']) {
    const total = {
      systemText: encode(modelMessages('', [], format)[0].content).length,
      output: 0,
      firstRecord: 0,
    }
    for (const row of cases.values()) {
      total.output += encode(row[format]).length
      total.firstRecord += encode(row[format].split('\n')[0] + '\n').length
    }
    counts[format] = total
  }
  results[name] = counts
}
console.log(JSON.stringify(results, null, 2))
const output = new URL('./results/encoding.json', import.meta.url)
const data = JSON.stringify(results, null, 2) + '\n'
if (process.argv.includes('--write')) await writeFile(output, data)
if (process.argv.includes('--check') && (await readFile(output, 'utf8')) !== data) {
  throw new Error('Token counts changed. Inspect before accepting new results.')
}
