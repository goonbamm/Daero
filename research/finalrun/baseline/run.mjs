// CPU only. Reproduce with node run.mjs replay.jsonl, then cmp first.jsonl replay.jsonl.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, openSync, writeSync, closeSync } from 'node:fs'
import { basename } from 'node:path'

Object.assign(process.env, {
  DAERO_REFERENCE_DATE: '2026-12-30',
  CUDA_VISIBLE_DEVICES: '',
  TOKENIZERS_PARALLELISM: 'false',
  PYTHONDONTWRITEBYTECODE: '1',
  OMP_NUM_THREADS: '1',
  OPENBLAS_NUM_THREADS: '1',
  MKL_NUM_THREADS: '1',
})
const { createSession } = await import('../../../public/session.js')
const { createDynamics } = await import('../../dynamics/planner.mjs')
const raw = readFileSync(new URL('../requests.jsonl', import.meta.url))
assert.equal(createHash('sha256').update(raw).digest('hex'),
  '70fe9a8cdde1dd7edfc1192630a71f7fe09c99345ce146e7d95595f294f52f9a')
const rows = raw.toString().trim().split('\n').map(line => JSON.parse(line))
assert.deepEqual(rows.map(r => r.id), Array.from({length: 20}, (_, i) => i + 1))
const name = process.argv[2] ?? 'first.jsonl'
assert.equal(basename(name), name)
assert.match(name, /^[a-zA-Z0-9_-]+\.jsonl$/)
const fd = openSync(new URL(name, import.meta.url), 'wx')
const planner = createDynamics()
try {
  for (const {id, text} of rows) {
    // Same isolated guarded commit as research/dynamics/blind/collect.mjs.
    const visible = createSession({ planner }).begin({ policy: 'guarded' }).commit(text).visible
    writeSync(fd, JSON.stringify({ id, visible }) + '\n')
  }
} finally {
  closeSync(fd)
  planner.close?.()
}
