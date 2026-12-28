// Splice a single decision point into a separate module at build time.
// The released selector, network, safety gates and renderer remain intact.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
export const flowURL = new URL('../../../public/flow.js', import.meta.url)
const anchor = 'if (confidence < 0.65) return null'
export function attached(project) {
  const source = readFileSync(flowURL, 'utf8')
  assert.equal(source.split(anchor).length, 2, 'Flow selector changed. Review the injection point.')
  const link = 'import { projectRecord } from ' + JSON.stringify(project) + '\n'
  return (
    link +
    source.replace(
      anchor,
      anchor + "\n    if (ops[15] === 'insert') return projectRecord(model, p, confidence)"
    )
  )
}

export function plugin() {
  return {
    name: 'flow-projection',
    setup(build) {
      build.onResolve({ filter: /^projected-flow$/ }, () => ({
        path: fileURLToPath(flowURL),
        namespace: 'research',
      }))
      build.onLoad({ filter: /.*/, namespace: 'research' }, () => ({
        loader: 'js',
        resolveDir: fileURLToPath(new URL('.', flowURL)),
        contents: attached(fileURLToPath(new URL('./project.js', import.meta.url))),
      }))
    },
  }
}
