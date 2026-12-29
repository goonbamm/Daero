import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { arms, viewports } from './browser.mjs'

const modes = ['submit', 'typing']
export const visitsPerGoal = arms.length * modes.length * viewports.length

// Adjacent pairs. Each goal leads equally often with each arm. Within a
// width × mode, ABBA over consecutive goals balances even/odd contrast pairs.
export function* schedule(goals, repeats) {
  let pair = 0
  for (const [i, { id, text }] of goals.entries()) {
    for (let repeat = 1; repeat <= repeats; repeat++) {
      const phase = i + repeat - 1
      for (const k of viewports.keys()) {
        const w = (k + phase) % viewports.length
        for (const j of modes.keys()) {
          const m = (j + phase) % 2
          const first = (phase + Math.floor(i / 2) + w + m) % 2
          pair++
          for (const position of arms.keys())
            yield {
              id,
              text,
              index: i + 1,
              repeat,
              ...viewports[w],
              mode: modes[m],
              pair,
              position: position + 1,
              arm: arms[(position + first) % 2],
            }
        }
      }
    }
  }
}

function stats(values) {
  const valid = values.filter(Number.isFinite).sort((a, b) => a - b)
  const n = valid.length
  return {
    n,
    missing: values.length - n,
    p50: n ? (valid[Math.floor(n / 2)] + valid[Math.floor((n - 1) / 2)]) / 2 : null,
    p95: n ? valid[Math.ceil(0.95 * n) - 1] : null,
  }
}

function describe(rows) {
  const count = (predicate) => rows.filter(predicate).length
  const controls = rows.map((r) => r.control).filter(Boolean)
  const buttons = controls.filter((c) => c.kind === 'button')
  const visible = (key) => controls.filter((c) => c[key]).length
  const timings = {
    ms: stats(rows.map((r) => r.ms)),
    load: stats(rows.map((r) => r.load)),
    sync: stats(rows.map((r) => r.sync)),
  }
  if (rows[0].mode === 'typing') {
    timings.prefixMs = stats(rows.flatMap((r) => r.prefixMs ?? []))
    timings.interEventMs = stats(rows.flatMap((r) => r.intervals ?? []))
  } else timings.submitMs = stats(rows.map((r) => r.submitMs))
  return {
    attempts: rows.length,
    leading: count((r) => r.position === 1),
    errors: count((r) => r.errors.length > 0),
    ...timings,
    responses: Object.fromEntries(
      Object.entries(Object.groupBy(rows, (r) => r.response ?? 'error')).map(([k, v]) => [
        k,
        v.length,
      ])
    ),
    declined: count((r) => r.declined),
    overflow: count((r) => r.overflow),
    surfaceOverflow: count((r) => r.surfaceOverflow),
    missingControl: count((r) => r.declined === false && !r.control),
    primary: {
      n: controls.length,
      buttons: buttons.length,
      buttonsInView: buttons.filter((c) => c.inViewport).length,
      unobstructedButtons: buttons.filter((c) => c.unobstructed).length,
      disabled: visible('disabled'),
      inPanel: visible('inPanel'),
      firstPanelHeight: visible('firstPanelHeight'),
      inViewport: visible('inViewport'),
      unobstructed: visible('unobstructed'),
      enabledInView: controls.filter((c) => !c.disabled && c.unobstructed).length,
    },
  }
}

function compare(rows, gate) {
  const [a, b] = arms.map((arm) => rows.filter((r) => r.arm === arm))
  const control = describe(a)
  const candidate = describe(b)
  const paired = stats(
    a.map((r, i) => {
      assert.equal(r.pair, b[i].pair)
      return Number.isFinite(r.ms) && Number.isFinite(b[i].ms) ? b[i].ms - r.ms : null
    })
  )
  const complete = [control, candidate].every((x) => !x.ms.missing && !x.load.missing)
  const delta = {
    p50Ms: paired.n ? candidate.ms.p50 - control.ms.p50 : null,
    p95Ms: paired.n ? candidate.ms.p95 - control.ms.p95 : null,
    loadPct:
      candidate.load.n && control.load.n
        ? (100 * (candidate.load.p50 - control.load.p50)) / control.load.p50
        : null,
  }
  const metrics = { control, candidate, paired, delta }
  if (gate) {
    metrics.gates = {
      complete,
      p50: complete && delta.p50Ms <= 5,
      p95: complete && delta.p95Ms <= 10,
      load: complete && candidate.load.p50 <= control.load.p50 * 1.1,
    }
  }
  return metrics
}

export function summarize(meta, rows) {
  const block = visitsPerGoal * meta.repeats
  assert.equal(rows.length, meta.count * block, 'Interrupted run')
  const goals = rows.filter((_, n) => n % block === 0)
  assert.equal(new Set(goals.map((r) => String(r.id))).size, meta.count)
  let i = 0
  for (const expected of schedule(goals, meta.repeats)) {
    const row = rows[i++]
    for (const key of Object.keys(expected))
      assert.equal(row[key], expected[key], key + ' at observation ' + i)
    if (row.ms == null || row.load == null) assert(row.errors.length)
    else assert(row.load > 0 && row.ms >= row.first && row.first >= row.sync && row.sync >= 0)
  }
  const pooled = {},
    byWidth = {}
  for (const mode of modes) {
    const matching = rows.filter((r) => r.mode === mode)
    pooled[mode] = compare(matching, true)
    byWidth[mode] = Object.fromEntries(
      viewports.map(({ width }) => [
        width,
        compare(
          matching.filter((r) => r.width === width),
          false
        ),
      ])
    )
  }
  const errors = rows
    .filter((r) => r.errors.length)
    .map(({ pair, arm, errors }) => ({ pair, arm, errors }))
  return {
    ...meta,
    attempts: rows.length,
    timingPassed:
      errors.length === 0 &&
      modes.every((mode) => Object.values(pooled[mode].gates).every(Boolean)),
    errors,
    pooled,
    byWidth,
  }
}

export const pretty = (value) =>
  JSON.stringify(value, (_, v) => (typeof v === 'number' ? Number(v.toFixed(3)) : v), 2) + '\n'
if (import.meta.main) {
  const [meta, ...rows] = readFileSync(process.argv[2], 'utf8')
    .trimEnd()
    .split('\n')
    .map(JSON.parse)
  process.stdout.write(pretty(summarize(meta, rows)))
}
