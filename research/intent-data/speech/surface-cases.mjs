import assert from 'node:assert/strict'
import { byID, sha, read } from '../catalog.mjs'
import { jsonl, resultDir } from '../export.mjs'
import { schedule } from './queue.mjs'

export const sizes = [
  [390, 844],
  [360, 800],
  [1280, 900],
]
export const routes = ['release', 'research', 'direct']
export const modes = ['full', 'auto']
export function jobs(dir) {
  assert.equal(read(dir, 'latency-report.json'), read(resultDir, 'latency-report.json'))
  const signals = jsonl(dir, 'timed.jsonl')
  const plans = byID(jsonl(dir, 'plan-times.jsonl'))
  const labels = byID(jsonl(dir, 'latency.jsonl'))
  const inputs = []
  assert.equal(labels.size, 128)
  assert.equal(signals.length, 128)
  for (const [i, sample] of signals.entries()) {
    const { id } = sample
    const tasks = []
    for (const mode of modes)
      for (const route of routes) {
        const { asr, direct } = sample[mode]
        const signal = route === 'direct' ? direct : asr
        const plan = plans.get(id)[mode][route]
        const { history, final, latency } = schedule(signal, plan)
        const { ms } = labels.get(id)
        assert.equal(latency, labels.get(id)[mode][route].latency)
        const eligible = {}
        const expected = []
        let previous = '[]'
        const starts = plan ? plan.history : signal.changes
        for (const [k, [ready, visible]] of history.entries()) {
          const value = JSON.stringify(visible)
          if (previous === value) continue
          previous = value
          const at = starts[k][0]
          expected.push([at, visible])
          if (visible.some((x) => x.type === 'program')) {
            const next = history.slice(k + 1).find(([, v]) => JSON.stringify(v) !== value)
            const horizon = Math.min(signal.stop, ms, next?.[0] ?? Infinity)
            if (ready + 250 <= horizon) eligible[at] = +(ready + 250).toFixed(3)
          }
        }
        const input = { route, changes: signal.changes, last: signal.last, eligible }
        const key = sha(JSON.stringify({ history: expected, final }))
        tasks.push({ id, mode, route, input, key, widgets: final.length })
      }
    const offset = (i + Math.floor(i / tasks.length)) % tasks.length
    inputs.push(...tasks.slice(offset), ...tasks.slice(0, offset))
  }
  return inputs
}
