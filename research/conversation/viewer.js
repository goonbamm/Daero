// Package the fixed paired observations, not the recognizers or waveforms.
import { build } from 'esbuild'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { compile } from '../fields/compile.js'
import { readRows, ms } from '../fields/study.js'
import { checksum } from '../fields/audit.js'
import { inspect } from './screen.js'

const path = (file) => new URL(file, import.meta.url)
const read = (name) => readFileSync(path(name), 'utf8')
const base = '../results/conversation/first'
const result = JSON.parse(read(base + '-report.json'))
const names = ['standard', 'drafts']
const load = (k) => {
  const src = path(k === 'goals' ? 'goals.jsonl' : base + '-' + k + '.jsonl')
  assert.equal(checksum(src), result.digests[k])
  const data = readRows(src)
  if (k !== 'goals') data.shift()
  return data
}
const manifest = load('goals'),
  typed = load('typed')
const logs = Object.fromEntries(names.map((k) => [k, load(k)]))
const fields = (screen) => screen.fields.map((f) => [f.label, f.value])
const rows = manifest.map(({ request, query, id, speaker, stratum }, i) => {
  const grade = result.results[i]
  assert.equal(id, grade.id)
  const row = {
    id,
    speaker,
    stratum,
    request,
    query,
    example: compile(query, true),
    typed: {
      ...grade.typed,
      source: typed[i].source,
      screen: typed[i].screen.title,
      fields: fields(typed[i].screen),
      elapsed: typed[i].frames,
    },
  }
  for (const arm of names) {
    const r = logs[arm][i],
      score = grade[arm]
    const end = Math.min(r.ended, r.duration)
    row[arm] = {
      ...score,
      source: r.source,
      frames: r.frames.map(({ screen, at }) => ({
        at: ms(at - end),
        text: screen.text,
        title: screen.title,
        fields: fields(screen),
        reason: inspect(query, screen).reason,
      })),
    }
  }
  return row
})
const payload = JSON.stringify({ rows, total: result.total, targets: result.targets })
  .replaceAll('<', '\\u003c')
  .replaceAll('>', '\\u003e')
  .replaceAll('&', '\\u0026')
const compiled = await build({
  entryPoints: [fileURLToPath(path('compare.js'))],
  target: 'es2022',
  platform: 'browser',
  format: 'iife',
  bundle: true,
  write: false,
  minify: true,
})
const html = read('compare.html')
  .replace('/* WIDGET */', () =>
    read('../../public/widgets.css').replace("url('./valley.webp')", 'none')
  )
  .replace('/* STYLE */', () => read('compare.css'))
  .replace('LOGO_DATA', () => readFileSync(path('../../public/logo.svg')).toString('base64'))
  .replace('TRACES_JSON', () => payload)
  .replace('LICENSE_TEXT', () =>
    read('../../LICENSE').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  )
  .replace('/* SCRIPT */', () => compiled.outputFiles[0].text)
assert.doesNotMatch(html, /src="\.\//)
mkdirSync(path('../../dist/'), { recursive: true })
writeFileSync(path('../../dist/Daero-records.html'), html)
console.log(
  'Daero-records.html',
  rows.length,
  'questions',
  rows.length * 2,
  'recorded timelines',
  Buffer.byteLength(html),
  'bytes'
)
