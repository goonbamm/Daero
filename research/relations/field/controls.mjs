// One deterministic, CPU-only pass over each utterance. No UI fallback.
// Record the full common pool for diagnosis, and commit to a single first
// choice per ablation before any behavior test runs. Do not call the lab.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { unavailable, readRequest } from '../arguments.js'
import { expand, order } from '../candidates.js'
import { preferKey } from '../suffix.js'
import { loadSelector } from '../score.js'
import { createRecordPlanner } from '../../scale/local/record.mjs'

const sha = (v) => createHash('sha256').update(v).digest('hex')
const list = JSON.parse(
  readFileSync(new URL('../results/aligned/trial-8192.json', import.meta.url))
)
const { weight, modelSha256 } = list.results.find((r) => r.kind === 'linear' && r.seed === 404)
export function controls(text, linear) {
  const analysis = unavailable(text) ? null : readRequest(text)
  const pool = expand(analysis, true)
  const first = (rows) => (rows.length ? pool.findIndex((c) => c.source === rows[0].source) : null)
  const picks = {
    rule: first(pool),
    suffix: first(preferKey(text, pool)),
    linear: first(order(pool, analysis, linear, weight)),
  }
  for (const n of Object.values(picks)) assert.equal(n == null, !pool.length)
  const candidates = pool.map(({ source, packet, bindings }) => ({ source, packet, bindings }))
  return { picks, candidates }
}

if (import.meta.main) {
  const [input, model, widthPath, out] = process.argv.slice(2)
  const weights = readFileSync(model),
    raw = readFileSync(input)
  assert.equal(sha(weights), modelSha256)
  const scorer = loadSelector(JSON.parse(weights), { reuse: false })
  const bytes = readFileSync(widthPath)
  const width = JSON.parse(bytes)
  assert.equal(sha(raw), width.inputHash)
  const tasks = JSON.parse(raw)
  assert.equal(tasks.length, width.rows.length)
  const records = createRecordPlanner()
  const rows = tasks.map(({ id, text }, i) => {
    assert.equal(width.rows[i].id, id)
    const { flow228, flow2m } = width.rows[i]
    let record
    try {
      const item = records(text)
      record = { status: item.status, source: item.specs?.[0]?.source ?? null }
    } catch (e) {
      record = { status: 'error', source: null, type: e.name }
    }
    return { id, ...controls(text, scorer), other: { records: record, flow228, flow2m } }
  })
  const log =
    JSON.stringify(
      { inputHash: sha(raw), modelSha256, weight, widthHash: sha(bytes), rows },
      null,
      2
    ) + '\n'
  writeFileSync(out, log, { flag: 'wx' })
  console.log(sha(log))
}
