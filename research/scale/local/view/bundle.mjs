import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'

async function bundle(entry, format, define = {}) {
  const result = await build({
    entryPoints: [fileURLToPath(new URL(entry, import.meta.url))],
    format,
    platform: 'browser',
    target: 'es2022',
    bundle: true,
    minify: true,
    write: false,
    legalComments: 'none',
    define,
  })
  return result.outputFiles[0].text
}
const viewer = await bundle('../../../../public/widgets.js', 'esm')
process.stdout.write(await bundle('lab.js', 'iife', { GENLET_VIEWER: JSON.stringify(viewer) }))
