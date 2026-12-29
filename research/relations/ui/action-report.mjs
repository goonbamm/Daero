// Additional development-only metric: elapsed time through visible action,
// a checked result and a separate undo. Reuse the full source-level oracle.
import { gunzipSync } from 'node:zlib'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { isDeepStrictEqual as equal } from 'node:util'
import { questions, read } from '../checks/evaluate.mjs'
import { challenge } from '../checks/contrast.mjs'
import { pretty } from './report.mjs'
import { sha } from './browser.mjs'
export const goals = questions(read('first')).map((q) => ({ ...q, original: false, minimal: true }))
export const arms = ['release', 'guarded', 'lab']
const orders = ['012', '120', '201', '021', '210', '102']
export const order = goals.flatMap((q, i) =>
  Array.from(orders[i % 6], (n, j) => ({
    id: q.id,
    text: q.text,
    width: 390,
    height: 844,
    mode: 'submit',
    arm: arms[Number(n)],
    position: j + 1,
  }))
)
export const sample = order.filter((t) =>
  ['write-1-a', 'clock-1-b', 'due-1-b', 'rank-1-a'].includes(t.id)
)
const key = '새벽'
export function first(q, fields) {
  const { axis, side, unit, threshold: t } = q
  const text = fields.find(([k, type]) => type === 'text')?.[0]
  const of = (type) => fields.filter(([, kind]) => type === kind).map(([k]) => k)
  const nums = of('number')
  const second = side === 'b'
  const fill = []
  const show = (n) => ({ values: [String(n)] })
  const result = (expected) => ({ fill, expected })
  if (['due', 'scope', 'write', 'rank', 'order'].includes(axis)) {
    if (!text) return null
    fill.push([text, key])
  }
  if (axis === 'due') {
    const dates = of('date')
    const ref = dates.find((k) => /기준|조회|오늘/.test(k))
    if (dates.length !== 2 || !ref) return null
    fill.push([dates.find((k) => k !== ref), '2028-02-28'], [ref, '2028-02-29'])
    return result({ lists: [key] })
  }
  if (axis === 'clock') {
    const times = of('time')
    if (times.length !== 2 || nums.length !== Number(second)) return null
    fill.push([times[0], '22:25'], [times[1], '01:15'])
    if (second) fill.push([nums[0], '18'])
    return result(show(second ? 152 : 170))
  }
  if (nums.length !== 1 || !nums[0].replace(/[ _]/g, '').includes(unit)) return null
  const n = t == null ? 7 : t + 2
  fill.push([nums[0], String(n)])
  const tables = [[[key, String(n)]]]
  if (axis === 'rank') return result({ tables, lists: [key] })
  if (axis === 'order' || (axis === 'scope' && second)) return result({ tables })
  return result(show(axis === 'bound' ? 1 : axis === 'cap' ? t : n))
}
function assess(row) {
  const q = goals.find((t) => t.id === row.id)
  if (row.errors.length) return 'error'
  if (row.declined) return 'declined'
  const script = first(q, row.form)
  if (!script) return 'fields'
  if (!row.after || row.stop) return row.stop ?? 'incomplete'
  if (!equal(row.writes, script.fill)) return 'input'
  for (const [k, v] of Object.entries(script.expected)) if (!equal(v, row.after[k])) return 'value'
  if (!equal(row.before, row.restored)) return 'undo'
  const test = challenge(row.source, q)
  if (!test.pass) return 'behavior: ' + test.reason
  assert(row.after.elapsed >= row.ms && row.undoMs >= row.after.elapsed)
  return 'ok'
}

export function report(bytes) {
  const [meta, ...rows] = bytes.toString('utf8').trimEnd().split('\n').map(JSON.parse)
  const tasks = meta.smoke ? sample : order
  assert.equal(rows.length, tasks.length)
  assert.equal(meta.inputs, sha(JSON.stringify(tasks)))
  for (const [i, r] of rows.entries()) {
    for (const [k, v] of Object.entries(tasks[i])) assert.equal(r[k], v)
    r.result = assess(r)
  }
  const summary = { hash: sha(bytes), smoke: meta.smoke }
  for (const arm of arms) {
    const a = rows.filter((r) => r.arm === arm)
    const ok = a.filter((r) => r.result === 'ok')
    const ms = ok.map((r) => r.after.elapsed).sort((a, b) => a - b)
    const n = ms.length
    summary[arm] = {
      total: a.length,
      attempted: a.filter((r) => r.after).length,
      success: n,
      p50: n ? (ms[n >> 1] + ms[(n - 1) >> 1]) / 2 : null,
      p95: n ? ms[Math.ceil(0.95 * n) - 1] : null,
      within: [250, 1000, 2000].map((limit) => ms.filter((v) => v <= limit).length),
      ids: ok.map((r) => r.id),
      cases: a.map((r) => ({
        id: r.id,
        result: r.result,
        afterMs: r.after?.elapsed ?? null,
        undoMs: r.undoMs ?? null,
      })),
    }
  }
  return summary
}
if (import.meta.main) {
  const file = process.argv[2]
  const raw = readFileSync(file)
  process.stdout.write(pretty(report(file.endsWith('.gz') ? gunzipSync(raw) : raw)))
}
