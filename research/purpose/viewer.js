import { viewerStudies } from './report.js'
import { build } from 'esbuild'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const read = (file) => readFile(new URL(file, import.meta.url), 'utf8')
const safe = (data) =>
  JSON.stringify(data)
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026')
export async function html(studies, layout = 'viewer') {
  const app = await build({
    entryPoints: ['research/purpose/' + layout + '-app.js'],
    bundle: true,
    write: false,
    platform: 'browser',
    format: 'iife',
    minify: true,
    target: 'es2022',
  })
  const css = (await read('../../public/widgets.css')).replace("url('./valley.webp')", 'none')
  const style = await read(layout + '.css')
  const logo = Buffer.from(await read('../../public/logo.svg')).toString('base64')
  return (await read(layout + '.html'))
    .replace('/* WIDGETS */', () => css)
    .replace('/* LAYOUT */', () => style)
    .replace('LOGO', () => logo)
    .replace(/>\s*DATA\s*</, () => '>' + safe(studies) + '<')
    .replace('/* APP */', () => app.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const data = await html(viewerStudies())
  await mkdir('dist', { recursive: true })
  await writeFile('dist/Daero-purpose.html', data)
  console.log('dist/Daero-purpose.html', Buffer.byteLength(data), 'bytes')
}
