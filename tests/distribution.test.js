import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path/posix'
import test from 'node:test'

const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8')

test('the distributed SDK includes internal modules from both entry points', () => {
  const manifest = JSON.parse(read('package.json'))
  const visited = new Set()
  function walk(file, from) {
    if (visited.has(file)) return
    visited.add(file)
    assert.ok(manifest.files.includes(file), file + ' is required by ' + from)
    for (const match of read(file).matchAll(/\bfrom\s+['"](\.{1,2}\/[^'"]+\.js)['"]/g))
      walk(join(dirname(file), match[1]), file)
  }
  for (const path of ['.', './browser']) walk(join(manifest.exports[path].import), path)
  assert.ok(visited.has('public/goals.js'))
})
