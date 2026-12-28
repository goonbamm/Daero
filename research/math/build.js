import { build } from 'esbuild'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const path = (file) => new URL(file, import.meta.url)
const read = (file) => readFile(path(file), 'utf8')
const encoded = async (file) => (await readFile(path(file))).toString('base64')
async function bundle(file, format, define = {}) {
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(path(file))],
    format,
    platform: 'browser',
    target: 'es2022',
    bundle: true,
    minify: true,
    write: false,
    define,
  })
  return outputFiles[0].text
}
const viewer = await bundle('../../public/widgets.js', 'esm')
const weights = await encoded('weights.bin')
const sample = await encoded('sample.mp3')
const script = await bundle('lab.js', 'iife', {
  DAERO_WEIGHTS: JSON.stringify(weights),
  DAERO_VOICE: JSON.stringify(sample),
  GENLET_VIEWER: JSON.stringify(viewer),
})
const licenses = (await read('../../LICENSE')) + '\n\nDMath\n' + (await read('DMATH-LICENSE'))
const escape = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const css = (await read('../../public/widgets.css')).replace("url('./valley.webp')", 'none')
const logo = await encoded('../../public/logo.svg')
const layout = await read('lab.css')
const speech = await read('../../examples/voice/local.js')
const policy =
  "default-src 'none'; img-src data:; media-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"
const html = (await read('lab.html'))
  .replace('LOGO_DATA', () => logo)
  .replace('CSP_POLICY', () => policy)
  .replace('LICENSES_TEXT', () => escape(licenses))
  .replace('/* LAYOUT */', () => layout)
  .replace('</head>', () => '<style id="widget-css" media="not all">' + css + '</style></head>')
  .replace('/* RUNTIME */', () => speech + '\n;\n' + script)
assert.equal(html.match(/<\/script/gi)?.length, 1)
assert.ok(html.includes(weights) && html.includes(logo) && html.includes(policy))
assert.ok(!html.includes('valley.webp') && !html.includes('src="./'))
await mkdir(path('../../dist/'), { recursive: true })
await writeFile(path('../../dist/Daero-math.html'), html)
console.log('dist/Daero-math.html', Buffer.byteLength(html), 'bytes')
