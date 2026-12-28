import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'
import { plugin } from '../attach.mjs'

async function bundle(entry, format, define = {}) {
  const result = await build({
    entryPoints: [fileURLToPath(new URL(entry, import.meta.url))],
    format,
    platform: 'browser',
    target: 'es2022',
    plugins: [plugin()],
    bundle: true,
    minify: true,
    write: false,
    define,
    legalComments: 'none',
  })
  return result.outputFiles[0].text
}
const viewer = await bundle('../../../../public/widgets.js', 'esm')
const script = await bundle('lab.js', 'iife', { GENLET_VIEWER: JSON.stringify(viewer) })
process.stdout.write(script)
