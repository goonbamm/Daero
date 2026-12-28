import { build } from 'esbuild'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { audit, pass, saved } from './audit.js'
import { observations } from './paired-view.js'

const path = (f) => new URL(f, import.meta.url)
const read = (f) => readFileSync(path(f), 'utf8')
const { info, primary, spoken, ui } = audit()
const recordings = readFileSync(saved + '-voice.jsonl', 'utf8')
  .trim()
  .split('\n')
  .slice(1)
  .map(JSON.parse)
const voices = new Map(
  recordings.map((r, i) => [
    r.id,
    {
      frames: r.frames.map((f) => [f.at, f.text, f.controls, f.answer]),
      end: Math.min(r.duration, r.ended ?? Infinity),
      ready: spoken[i].ready,
      reason: spoken[i].reason,
    },
  ])
)
const rows = primary.map((r, i) => ({
  id: r.id,
  request: r.request,
  values: r.values,
  program: r.program,
  category: r.category,
  seen: r.seen,
  cue: r.cue,
  legacy: pass(r, 'planner'),
  nearest: pass(r, 'nearest'),
  learned: pass(r),
  rank: r.check.rank,
  found: r.arms.nearest?.program,
  options: r.arms.learned ?? [],
  ms: { legacy: r.ms.planner, nearest: r.ms.nearest, learned: r.ms.learned },
  screen: ui[i].ready,
  edits: ui[i].edits,
  voice: voices.get(r.id),
}))
const records = JSON.stringify({
  rows,
  total: info.total,
  qualified: info.qualified,
  voiceCount: voices.size,
  pairs: observations(),
})
  .replaceAll('<', '\\u003c')
  .replaceAll('>', '\\u003e')
  .replaceAll('&', '\\u0026')
const script = await build({
  entryPoints: [fileURLToPath(path('review-app.js'))],
  target: 'es2022',
  platform: 'browser',
  format: 'iife',
  bundle: true,
  write: false,
  minify: true,
})
const notices = (read('../../LICENSE') + '\n\nDMath\n' + read('DMATH-LICENSE'))
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
const layout = read('lab.css')
const html = read('review.html')
  .replace('/* BASE */', () => layout)
  .replace('/* REVIEW */', () => read('review.css') + '\n' + read('paired.css'))
  .replace('PAIRED_VIEW', () => read('paired.html'))
  .replace('LOGO_DATA', () => readFileSync(path('../../public/logo.svg')).toString('base64'))
  .replace('RECORDS_TEXT', () => records)
  .replace('LICENSES_TEXT', () => notices)
  .replace('/* LOGIC */', () => script.outputFiles[0].text)
mkdirSync(path('../../dist/'), { recursive: true })
writeFileSync(path('../../dist/Daero-math-results.html'), html)
console.log(
  'Daero-math-results.html',
  rows.length,
  'problems',
  voices.size,
  'traces',
  Buffer.byteLength(html),
  'bytes'
)
