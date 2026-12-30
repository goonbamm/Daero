import assert from 'node:assert/strict'
import { testProgram } from '../../intent-data/grade.mjs'
import { schedule, stats } from '../../intent-data/speech/queue.mjs'

export function grader({ scene, solutions }, side) {
  const cache = new Map()
  return (specs) => {
    if (!specs.length) return 'none'
    if (specs.length !== 1 || specs[0].type !== 'program') return 'other'
    const { source } = specs[0]
    if (!cache.has(source)) {
      const result = testProgram(source, scene, solutions[side])
      cache.set(source, result.hit ? 'hit' : result.loose ? 'partial' : 'miss')
    }
    return cache.get(source)
  }
}

const sum = (xs) => xs.reduce((a, b) => a + b, 0)
const round = (x) => Math.round(x * 1000) / 1000
const describe = (xs) => (xs.length ? stats(xs) : null)

export function evaluate(plan, grade, signal, ms) {
  const { us, final } = plan
  assert(us.every((t) => Number.isSafeInteger(t) && t >= 0))
  const last = grade(final)
  const plannerMs = sum(us) / 1000
  const commitMs = us.at(-1) / 1000
  if (!signal) {
    assert.equal(us.length, 2)
    assert.equal(plan.history.length, 0)
    return { last, plannerMs, commitMs, latencyMs: plannerMs }
  }
  const { history, latency, work, queued } = schedule(signal, plan)
  const before = history
    .filter(([t]) => t < Math.min(ms, signal.stop))
    .map(([t, specs]) => [t, grade(specs)])
  const stable = before.slice(before.findLastIndex(([, g]) => g !== 'hit') + 1)
  const wrongPreview = before.some(([, g]) => g !== 'hit' && g !== 'none')
  return {
    last,
    plannerMs,
    commitMs,
    latencyMs: latency,
    workMs: work,
    lastPacketLagMs: queued,
    endAfterFileMs: round(signal.stop + latency - ms),
    wrongPreview,
    leadMs: last === 'hit' && stable.length ? round(ms - stable[0][0]) : null,
  }
}

export function summarize(rows, mode, name) {
  const values = rows.map((row) => row[mode === 'textAll' ? 'text' : mode][name])
  const count = (fn) => values.filter(fn).length
  const timing = {
    n: values.length,
    offered: count((v) => v.last !== 'none'),
    latencyMs: stats(values.map((v) => v.latencyMs)),
    plannerMs: stats(values.map((v) => v.plannerMs)),
    commitMs: stats(values.map((v) => v.commitMs)),
  }
  if (mode === 'textAll') {
    return {
      ...timing,
      askOffered: count((v, i) => rows[i].action === 'ask' && v.last === 'offered'),
      limitOffered: count((v, i) => rows[i].action === 'limit' && v.last === 'offered'),
    }
  }
  const result = {
    ...timing,
    hit: count((v) => v.last === 'hit'),
    partial: count((v) => v.last === 'partial'),
  }
  if (mode === 'text') return result
  const leads = values.map((v) => v.leadMs).filter((x) => x !== null)
  const complete = rows.filter((r) => r[mode].stop >= r.ms)
  const total = sum(rows.map((r) => r[mode].stop))
  return {
    ...result,
    early: leads.length,
    leadMs: describe(leads),
    wrongPreview: count((v) => v.wrongPreview),
    lastPacketLagMs: stats(values.map((v) => v.lastPacketLagMs)),
    processingPercent: round((100 * sum(values.map((v) => v.workMs))) / total),
    endAfterFileMsIfComplete: describe(complete.map((r) => r[mode][name].endAfterFileMs)),
    ...(mode === 'auto'
      ? {
          lost: count((v, i) => v.last !== 'hit' && rows[i].full[name].last === 'hit'),
          gained: count((v, i) => v.last === 'hit' && rows[i].full[name].last !== 'hit'),
        }
      : {}),
  }
}
