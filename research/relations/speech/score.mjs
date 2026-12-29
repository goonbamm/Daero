// Reconstruct every pair and action from evidence. No latency threshold is
// applied until after checking the retained action and changed-input probes.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  arms,
  fingerprints,
  hash,
  load,
  modes,
  schedule,
  steps,
  trials,
  viewport,
} from './fixture.mjs'
import { grade } from './oracle.mjs'

const [path, wavs] = process.argv.slice(2)
if (!path) throw Error('Usage: node score.mjs paired.jsonl [wav-directory]')
const raw = readFileSync(path)
const [meta, ...rows] = raw.toString().trimEnd().split('\n').map(JSON.parse)
assert(meta.synthetic && meta.cohort === 'development')
assert.equal(typeof meta.smoke, 'boolean')
assert.deepEqual(meta.files, fingerprints())
assert.deepEqual([meta.arms, meta.modes, meta.steps, meta.viewport], [arms, modes, steps, viewport])
assert.equal(meta.html.length, 2)
for (const digest of meta.html) assert.match(digest, /^[a-f\d]{64}$/)
const items = load(wavs).slice(0, meta.smoke ? 1 : undefined)
assert.equal(meta.count, items.length)
const queue = [...trials(items)]
assert.equal(rows.length, queue.length)
const round = (v) => Math.round(v * 100) / 100
const results = rows.map((row, i) => {
  const { arm, mode, item } = queue[i]
  const { goal, trace, digest } = item
  const events = schedule(mode, item)
  const speech = mode === 'stream'
  const zero = speech ? trace.speechEnd : 0
  const ms = (at) => (Number.isFinite(at) ? at - zero : null)
  assert.deepEqual([row.id, row.trace, row.arm, row.mode], [goal.id, digest, arm, mode])
  assert(Array.isArray(row.errors))
  const { callbacks, action, confirmed, final } = row
  if (!callbacks) assert(row.errors.length && !action)
  else {
    assert.equal(callbacks.length, events.length)
    for (const [j, c] of callbacks.entries()) {
      assert.equal(c.index, j)
      assert(c.arrived >= events[j][0] && c.rendered >= c.arrived)
      if (j) assert(c.arrived >= callbacks[j - 1].rendered)
      if (c.program != null) assert(row.programs[c.program])
      if (action && j > action.index) assert(c.check?.at >= c.rendered && c.check.index === j)
    }
    if (speech) assert(row.end >= callbacks.at(-1).rendered && final.check.at >= row.end)
    if (action) {
      assert(callbacks[action.index].program != null && !callbacks[action.index].question)
      assert(action.after.at >= callbacks[action.index].rendered)
      assert(action.after.at <= confirmed.at && confirmed.at <= final.check.at)
      if (action.click != null) {
        assert(action.at >= callbacks[action.index].rendered && action.at >= row.firstPaint)
        assert(action.fieldChecked >= action.at && action.click >= action.fieldChecked)
        assert(action.after.at >= action.click)
      }
      for (const step of row.followup) assert(step.check.at >= final.check.at)
    }
  }
  const verdict = grade(goal, row, events.at(-1)[1])
  const timings = {
    ...(speech && {
      scheduledFinalMs: ms(events.at(-1)[0]),
      finalMs: ms(callbacks?.at(-1).arrived),
      endMs: ms(row.end),
    }),
    firstSurfaceMs: ms(callbacks?.find((c) => c.program !== null)?.rendered),
    firstPaintMs: ms(row.firstPaint),
    firstFieldMs: ms(action?.at),
    fieldCheckedMs: ms(action?.fieldChecked),
    clickMs: ms(action?.click),
    actionConfirmedMs: action?.click != null ? ms(confirmed?.at) : null,
    retentionCheckMs: ms(final?.check.at),
    correctActionMs: verdict.correct ? ms(confirmed.at) : null,
  }
  if (verdict.correct) assert(Number.isFinite(timings.correctActionMs))
  return {
    id: row.id,
    arm,
    mode,
    ...verdict,
    timings,
    route: action ? callbacks[action.index].route : null,
    finalRoute: final?.route ?? null,
    firstInView: action ? action.fieldInView && action.buttonInView : null,
    maxDispatchLagMs: callbacks
      ? round(Math.max(...callbacks.map((c, j) => c.arrived - events[j][0])))
      : null,
  }
})

function describe(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b)
  const n = sorted.length
  return {
    n,
    p50: n ? round((sorted[(n - 1) >> 1] + sorted[n >> 1]) / 2) : null,
    p95: n ? round(sorted[Math.ceil(0.95 * n) - 1]) : null,
  }
}
const passed = (r, deadline) => r.correct && r.timings.correctActionMs <= deadline
function summarize(subset) {
  const count = (fn) => subset.filter(fn).length
  const metrics = Object.keys(subset[0].timings)
  return {
    total: subset.length,
    errors: count((r) => r.reason === 'error'),
    click: count((r) => r.timings.clickMs != null),
    inViewAtFirstEdit: count((r) => r.firstInView),
    first: count((r) => r.first),
    retained: count((r) => r.retained),
    correct: count((r) => r.correct),
    correct250: count((r) => passed(r, 250)),
    correct1000: count((r) => passed(r, 1000)),
    correct2000: count((r) => passed(r, 2000)),
    timings: Object.fromEntries(metrics.map((k) => [k, describe(subset.map((r) => r.timings[k]))])),
    decisions: subset.map(({ id, reason, route, finalRoute, maxDispatchLagMs, timings }) => ({
      id,
      reason,
      route,
      finalRoute,
      maxDispatchLagMs,
      checkedMs: timings.actionConfirmedMs == null ? null : round(timings.actionConfirmedMs),
    })),
  }
}
const report = {
  synthetic: true,
  cohort: meta.cohort,
  smoke: meta.smoke,
  browser: meta.browser,
  html: meta.html,
  evidence: hash(raw),
  wavsVerified: !!wavs,
  finalDiffersFromLastPartial: items.filter(
    ({ trace: { events } }) => events.length > 1 && events.at(-2)[1] !== events.at(-1)[1]
  ).length,
}
for (const mode of modes) {
  const pair = arms.map((_, i) => results.filter((r) => r.mode === mode && r.arm === i))
  const paired250 = { both: [], controlOnly: [], candidateOnly: [], neither: [] }
  for (const [i, c] of pair[0].entries()) {
    const d = pair[1][i]
    assert.equal(c.id, d.id)
    const k = passed(c, 250)
      ? passed(d, 250)
        ? 'both'
        : 'controlOnly'
      : passed(d, 250)
        ? 'candidateOnly'
        : 'neither'
    paired250[k].push(c.id)
  }
  report[mode] = { control: summarize(pair[0]), candidate: summarize(pair[1]), paired250 }
}
console.log(JSON.stringify(report, null, 2))
