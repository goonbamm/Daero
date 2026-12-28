import { build } from 'esbuild'
import { readFile, writeFile, mkdir } from 'node:fs/promises'

const transformer = process.argv.includes('--transformer')
const graph = process.argv.includes('--graph')
const wiring = process.argv.includes('--wiring')
const flow = process.argv.includes('--flow')
const experiment = process.argv.includes('--tiny')
if ([transformer, graph, wiring, flow, experiment].filter(Boolean).length > 1)
  throw Error('Select one experiment')
const prewarm = process.argv.includes('--prewarm')
if (prewarm && !transformer) throw Error('--prewarm requires --transformer')
const file = (name) => new URL('../public/' + name, import.meta.url)
const read = (name) => readFile(file(name), 'utf8')
const data = async (name, mime) =>
  'data:' + mime + ';base64,' + (await readFile(file(name))).toString('base64')
async function bundle(entry, format, define = {}) {
  const result = await build({
    inject:
      entry !== 'app.js'
        ? []
        : graph || wiring || flow
          ? [flow ? 'public/flow.js' : wiring ? 'public/wiring.js' : 'public/graph.js']
          : transformer
            ? [prewarm ? 'research/transformer/prewarm.js' : 'public/transformer.js']
            : experiment
              ? ['public/tiny.js']
              : [],
    entryPoints: ['public/' + entry],
    target: 'es2022',
    platform: 'browser',
    format,
    bundle: true,
    write: false,
    minify: true,
    define,
  })
  return result.outputFiles[0].text
}

const viewer = await bundle('widgets.js', 'esm')
const script = await bundle('app.js', 'iife', {
  GENLET_VIEWER: JSON.stringify(viewer),
  GRAPH_BUILD: JSON.stringify(graph),
  WIRING_BUILD: wiring ? 'true' : 'undefined',
  FLOW_BUILD: flow ? 'true' : 'undefined',
  ...(transformer || graph || wiring || flow ? {} : { withTransformer: 'undefined' }),
  ...(experiment ? {} : { TINY_PLANNER: 'undefined' }),
})
const logo = await data('logo.svg', 'image/svg+xml')
const css = (await read('widgets.css')).replaceAll(
  './valley.webp',
  await data('valley.webp', 'image/webp')
)
const license = await readFile(new URL('../LICENSE', import.meta.url), 'utf8')
const style = await read('style.css')
const html = (await read('index.html'))
  .replace('<html lang="ko">', '<html lang="ko" data-static>')
  .replace(
    /<link [^>]*href="\.\/process.css"[^>]*>/,
    '<style>' + (await read('process.css')) + '</style>'
  )
  .replace(/<link [^>]*href="\.\/style.css"[^>]*>/, () => '<style>' + style + '</style>')
  .replace(
    /<link [^>]*href="\.\/widgets.css"[^>]*>/,
    () => '<style id="widget-css">' + css + '</style>'
  )
  .replace(/<link [^>]*href="\.\/valley.webp"[^>]*>/, '')
  .replaceAll('./logo.svg', logo)
  .replace(/<script [^>]*src="\.\/app.js"[^>]*><\/script>/, '')
  .replace('</body>', () => '<script>' + script + '</script>\n<!--\n' + license + '-->\n</body>')
if (!html.includes('id="widget-css"') || html.includes('src="./') || !html.includes('<script>')) {
  throw new Error('The static build has unresolved resources')
}
await mkdir('dist', { recursive: true })
const target = flow
  ? 'dist/Daero-flow.html'
  : wiring
    ? 'dist/Daero-wiring.html'
    : graph
      ? 'dist/Daero-graph.html'
      : transformer
        ? prewarm
          ? 'dist/Daero-warm.html'
          : 'dist/Daero-transformer.html'
        : experiment
          ? 'dist/Daero-tiny.html'
          : 'dist/index.html'
await writeFile(target, html)
console.log(target, Buffer.byteLength(html), 'bytes')
