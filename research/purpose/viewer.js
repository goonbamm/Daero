import { build } from 'esbuild'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const read = (file) => readFile(new URL(file, import.meta.url), 'utf8')
const safe = (data) =>
  JSON.stringify(data)
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026')
const flat = (v) => (Array.isArray(v) ? v.join(' · ') : v)

function operation([op, i, v], prior) {
  if (op === 'set') return prior.fields[i][0] + '에 ' + v + ' 입력'
  if (op === 'press') return prior.actions[i][0] + ' 누름'
  const g = prior.groups[i]
  return g.name + ' · ' + flat(g.rows[v]) + ' 선택'
}

export function details(log, row, typed) {
  const end = log.duration != null ? Math.min(log.duration, log.ended) : 0
  const trace = log.passed ? log.probes?.at(-1)?.trace : null
  const terminal = log.terminal
  return {
    lag: row.lag,
    typed,
    review: row.rejected,
    error: row.error,
    source: log.source,
    duration: log.duration,
    finalLag: log.final == null ? null : Math.round((log.final - end) * 10) / 10,
    lost: log.lost,
    events: log.events.map(([at, s]) => [Math.round((at - end) * 10) / 10, s]),
    steps: trace?.slice(1).map(([command], i) => operation(command, i ? trace[i][1] : trace[0])),
    readings: !terminal
      ? []
      : [
          ...terminal.outputs.map(([k, v]) => k + ' · ' + v),
          ...terminal.groups.flatMap((g) => g.rows.map((row) => g.name + ' · ' + flat(row))),
          ...terminal.alerts,
        ],
  }
}

export async function html(studies) {
  const app = await build({
    entryPoints: ['research/purpose/viewer-app.js'],
    bundle: true,
    write: false,
    platform: 'browser',
    format: 'iife',
    minify: true,
    target: 'es2022',
  })
  const css = (await read('../../public/widgets.css')).replace("url('./valley.webp')", 'none')
  const style = await read('viewer.css')
  const logo = Buffer.from(await read('../../public/logo.svg')).toString('base64')
  return (await read('viewer.html'))
    .replace('/* WIDGETS */', () => css)
    .replace('/* LAYOUT */', () => style)
    .replace('LOGO', () => logo)
    .replace(/>\s*DATA\s*</, () => '>' + safe(studies) + '<')
    .replace('/* APP */', () => app.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { viewerStudies } = await import('./report.js')
  const data = await html(viewerStudies())
  await mkdir('dist', { recursive: true })
  await writeFile('dist/Daero-purpose.html', data)
  console.log('dist/Daero-purpose.html', Buffer.byteLength(data), 'bytes')
}
