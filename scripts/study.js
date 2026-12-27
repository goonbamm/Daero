// Build an offline reader for public model runs. Neither these prompts nor
// the stored completions are imported into the application or planner.
import { build } from 'esbuild'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { jsonl, grade } from '../research/generation/score.js'

const folder = 'research/generation/'
const source = 'research/results/generation/'
const read = (path) => readFile(path, 'utf8')
const runs = [
  ['guided-Qwen3-4B-Instruct-2507', '4B · 문법 제한'],
  ['brief-Qwen3-4B-Instruct-2507', '4B · 짧은 형식'],
  ['Qwen3-4B-Instruct-2507', '4B · 지시문'],
  ['Qwen3.5-2B', '2B · 지시문'],
  ['Qwen3.5-0.8B', '0.8B · 지시문'],
  ['stories', '4B · 외부 문제'],
]
const prompts = (
  await Promise.all(
    ['prompts', 'holdout', 'stories'].map((name) => jsonl(folder + name + '.jsonl'))
  )
).flat()
const trials = []
for (const [file, label] of runs) {
  let data
  try {
    data = await jsonl(source + file + '.jsonl')
  } catch (err) {
    if (err.code === 'ENOENT' && process.argv.includes('--partial')) continue
    throw err
  }
  const [meta, ...samples] = data
  const brief = file.startsWith('brief') || file === 'stories'
  for (const row of samples) {
    const frames = []
    const score = await grade(row, { brief }, (ms, source) => frames.push({ ms, source }))
    trials.push({ ...score, raw: row.text, label, model: meta.model, frames })
  }
}
const records = prompts
  .map((r) => ({ ...r, runs: trials.filter((t) => t.id === r.id) }))
  .filter((r) => r.runs.length)
const data = JSON.stringify(records).replaceAll('<', '\\u003c')
const ui = await read(folder + 'study.html')
const css = (await read('public/widgets.css')).replace("url('./valley.webp')", 'none')
const result = await build({
  entryPoints: [folder + 'study.js'],
  write: false,
  bundle: true,
  minify: true,
  target: 'es2022',
  platform: 'browser',
  format: 'iife',
})
const script = result.outputFiles[0].text.replaceAll(/<\/script/gi, '<\\/script')
const page = ui
  .replace('/* components */', () => css)
  .replace('<!-- data -->', () => '<script type="application/json" id="data">' + data + '</script>')
  .replace('<!-- script -->', () => '<script>' + script + '</script>')
  .replace('<!-- licenses -->', () => '<pre id="licenses"></pre>')
const licenses = (await read('LICENSE')) + '\nGSM8K\n' + (await read(folder + 'GSM8K-LICENSE'))
await mkdir('dist', { recursive: true })
await writeFile(
  'dist/Genlet-study.html',
  page.replace(
    '<pre id="licenses"></pre>',
    () =>
      '<pre id="licenses">' + licenses.replaceAll('&', '&amp;').replaceAll('<', '&lt;') + '</pre>'
  )
)
console.log('Genlet-study.html', records.length, 'prompts,', trials.length, 'attempts')
