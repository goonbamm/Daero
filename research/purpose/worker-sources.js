// Check the actual generator implementation and instruction files at the
// original Git revision. Replay does not require a repository or a model.
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { sha } from './audit.js'

const cached = new Map()
export function verifySources(meta, ref) {
  assert.match(ref, /^[a-f0-9]{40}$/)
  const paths = [
    'examples/model/worker.py',
    'examples/model/outline.txt',
    'examples/model/outline.gbnf',
    'examples/model/designer.txt',
    'examples/model/program.gbnf',
    'local-model.js',
    'outline-model.js',
    'public/outline.js',
    'program-model.js',
  ]
  if (meta.mode === 'focused') paths.push('focus.js', 'examples/model/focus.py')
  if (['adaptive', 'focused'].includes(meta.mode))
    paths.push('decode-policy.js', 'public/program-stream.js', 'public/capabilities.js')
  if (['adaptive', 'focused', 'implicit'].includes(meta.mode))
    paths.push(
      'examples/model/implicit.txt',
      'examples/model/implicit.gbnf',
      'implicit-model.js',
      'equation-model.js'
    )
  const expected = {}
  for (const path of paths) {
    const key = ref + ':' + path
    if (!cached.has(key))
      cached.set(
        key,
        sha(
          execFileSync('git', ['show', key], {
            cwd: fileURLToPath(new URL('../..', import.meta.url)),
          })
        )
      )
    expected[path.split('/').at(-1)] = cached.get(key)
  }
  assert.deepEqual(meta.sources, expected, 'Different model inputs at ' + ref)
}
