import { readFile, writeFile } from 'node:fs/promises'
import { isDeepStrictEqual as same } from 'node:util'
import { plan } from '../public/index.js'
import { policies, replay, summarize } from './metrics.js'

async function read(file) {
  const data = await readFile(new URL('voice/' + file + '.jsonl', import.meta.url), 'utf8')
  return data
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
}
const validation = process.argv.includes('--validation')
const prefix = validation ? 'validation-' : ''
const voices = validation ? ['F2', 'M2'] : ['F1', 'F3', 'M1']
const prompts = await read(prefix + 'prompts')
const traces = await read(prefix + 'traces')
const ids = new Set(traces.map((t) => t.id))
if (
  ids.size !== traces.length ||
  traces.length !== voices.length * prompts.length ||
  !prompts.every((p) => voices.every((v) => ids.has(p.id + '-' + v)))
) {
  throw new Error('Expected one complete trace per prompt and voice')
}
const rows = traces.map((trace) => {
  const prompt = prompts.find((p) => p.id === trace.prompt)
  if (!prompt || !trace.synthetic) throw new Error('Unknown trace')
  const record = { ...prompt, ...trace }
  return {
    id: trace.id,
    lang: prompt.lang,
    voice: trace.id.split('-').at(-1),
    ...Object.fromEntries(policies.map((policy) => [policy, replay(record, policy)])),
  }
})
const sets = {
  all: rows,
  ko: rows.filter((r) => r.lang === 'ko'),
  en: rows.filter((r) => r.lang === 'en'),
  ...Object.fromEntries(voices.map((v) => [v, rows.filter((r) => r.voice === v)])),
}
const summary = {
  prompts: prompts.length,
  cleanMatches: prompts.filter((p) => same(plan(p.text, p.initial), p.target)).length,
  forcedFlushes: traces.filter((t) => t.stop === 'flush').length,
}
for (const [key, set] of Object.entries(sets)) {
  summary[key] = Object.fromEntries(policies.map((p) => [p, summarize(set.map((r) => r[p]))]))
}
console.table(summary.all)
console.table({ ko: summary.ko.guarded, en: summary.en.guarded })
console.log('Clean text exact matches', summary.cleanMatches, '/', summary.prompts)
const report = JSON.stringify(summary, null, 2) + '\n'
const output = new URL('./results/' + prefix + 'replay.json', import.meta.url)
if (process.argv.includes('--write')) await writeFile(output, report)
if (process.argv.includes('--check') && (await readFile(output, 'utf8')) !== report) {
  throw new Error('Replay changed. Inspect the diff before accepting new results.')
}
if (process.argv.includes('--detail'))
  for (const r of rows) console.log(r.id, JSON.stringify(r.guarded))
