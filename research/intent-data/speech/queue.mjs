// Durations per initializer, packet and final flush in integer microseconds.
import assert from 'node:assert/strict'
export function schedule(signal, plan) {
  const { changes, stop, us } = signal
  assert(stop > 0 && stop % 80 === 0)
  assert.equal(us.length, stop / 80 + 2)
  const costs = us.slice()
  let prev = 0
  for (const [i, [time]] of changes.entries()) {
    assert(time > prev && time <= stop && time % 80 === 0)
    prev = time
    if (plan) costs[time / 80] += plan.us[i + 1]
  }
  if (plan) {
    assert.equal(plan.us.length, changes.length + 2)
    costs[0] += plan.us[0]
    costs[costs.length - 1] += plan.us.at(-1)
  }
  assert(costs.every((t) => Number.isSafeInteger(t) && t >= 0))
  const history = plan
    ? plan.history
    : changes.map(([time, { source }]) => [time, source ? [{ type: 'program', source }] : []])
  const final = plan ? plan.final : signal.last ? [{ type: 'program', source: signal.last }] : []
  const available = []
  let ready = costs[0]
  for (let i = 1; i < costs.length - 1; i++) {
    ready = Math.max(i * 80000, ready) + costs[i]
    available[i] = ready / 1000
  }
  const queued = ready - stop * 1000
  ready += costs.at(-1)
  return {
    work: costs.reduce((a, b) => a + b) / 1000,
    queued: queued / 1000,
    latency: (ready - stop * 1000) / 1000,
    history: history.map(([at, specs]) => {
      assert(available[at / 80] >= at)
      return [available[at / 80], specs]
    }),
    final,
  }
}
export function stats(rows) {
  assert(rows.length)
  const xs = rows.toSorted((a, b) => a - b)
  const percentile = (p) => xs[Math.ceil(p * xs.length) - 1]
  const round = (x) => Math.round(x * 1000) / 1000
  return {
    n: xs.length,
    min: round(xs[0]),
    p50: round(percentile(0.5)),
    p95: round(percentile(0.95)),
    max: round(xs.at(-1)),
  }
}
