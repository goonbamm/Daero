// Recompute summaries of archived wall-clock runs without requiring the
// original hardware. The voice/text replay tests exercise the current code.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import traces from '../public/traces.js'
import { median } from './metrics.js'

async function data(id) {
  return JSON.parse(await readFile(new URL('./results/' + id + '.json', import.meta.url), 'utf8'))
}
const { samples, summary } = await data('browser')
assert.equal(samples.length, 280)
for (const mode of ['playground', 'newRenderer']) {
  const rows = samples.filter((r) => r[0] === mode)
  assert.equal(rows.length, 140)
  assert.equal(new Set(rows.map((row) => row[1])).size, 7)
  for (const row of rows) {
    assert.ok(row[2] >= 0 && row[2] <= row[3] && Number.isFinite(row[3]))
  }
  for (const [column, name] of [
    [2, 'ready'],
    [3, 'frame'],
  ]) {
    const sorted = rows.map((row) => row[column]).sort((a, b) => a - b)
    const at = (p) => sorted[Math.ceil(p * rows.length) - 1]
    assert.deepEqual(summary[mode + ' ' + name], {
      count: rows.length,
      p50ms: at(0.5),
      p95ms: at(0.95),
    })
  }
}
console.table(summary)
const checks = {}
for (const name of ['live', 'live-loaded']) {
  const { rows } = await data(name)
  assert.deepEqual(rows.map((r) => r.id).sort(), traces.map((t) => t.id).sort())
  for (const r of rows) {
    assert.equal(r.error, null)
    assert.ok(r.durationMs > 0 && r.setupMs >= 0 && r.finalMs > 0)
    if (r.firstMs !== null) assert.ok(r.firstMs <= r.clickMs && r.firstMs <= r.finalMs)
    if (r.kept) assert.ok(r.clickMs !== null)
  }
  const count = (predicate) => rows.filter(predicate).length
  const used = rows.filter((r) => r.exact && r.kept)
  checks[name] = {
    trials: rows.length,
    exact: count((r) => r.exact),
    kept: count((r) => r.kept),
    exactClicksBeforeAudioEnd: used.filter(
      (r) => r.signalEndedMs !== null && r.clickMs < r.signalEndedMs
    ).length,
    exactClicksBeforeFinal: used.filter((r) => r.clickMs < r.finalMs).length,
    medianFirstMinusEndMs: median(
      used.map((r) => (r.signalEndedMs === null ? null : r.firstMs - r.signalEndedMs))
    ),
    medianClickLeadMs: median(used.map((r) => r.finalMs - r.clickMs)),
  }
}
console.table(checks)
