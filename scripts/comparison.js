// Offline report. The reader renders recorded observations as plain text.
// The external renderers and model outputs are never executed in this file.
import { build } from 'esbuild'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { checkedData } from '../research/comparison/report.js'
import { everyday } from '../research/comparison/everyday.js'

const data = await checkedData()
data.speech = await everyday()
data.license = await readFile('LICENSE', 'utf8')
const folder = 'research/comparison/'
const raw = JSON.stringify(data).replaceAll('<', '\\u003c')
const compiled = await build({
  entryPoints: [folder + 'view.js'],
  minify: true,
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2022',
  write: false,
})
const script = compiled.outputFiles[0].text.replaceAll(/<\/script/gi, '<\\/script')
const template = await readFile(folder + 'view.html', 'utf8')
const page = template
  .replace('<!-- data -->', () => '<script type="application/json" id="data">' + raw + '</script>')
  .replace('<!-- script -->', () => '<script>' + script + '</script>')
await mkdir('dist', { recursive: true })
await writeFile('dist/Genlet-compare.html', page)
console.log(
  'Genlet-compare.html',
  data.runs.length,
  'model outputs,',
  data.main.rows.length + data.stress.rows.length,
  'renderer trials'
)
