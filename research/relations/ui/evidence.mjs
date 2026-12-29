// Re-run execution tests on the programs captured in the timed browser run.
// The time is to the second frame, never labelled a user completion time.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { challenge } from '../checks/contrast.mjs'
import { questions, read } from '../checks/evaluate.mjs'
import { arms, sha } from './browser.mjs'
import { pretty, summarize } from './report.mjs'

export function prompts() {
  return questions(read('first')).map(({ id, text }) => ({ id, text }))
}
function distribution(values) {
  const v = values.filter(Number.isFinite).toSorted((a, b) => a - b),
    n = v.length
  return {
    n,
    p50: n ? (v[Math.floor(n / 2)] + v[Math.floor((n - 1) / 2)]) / 2 : null,
    p95: n ? v[Math.ceil(0.95 * n) - 1] : null,
  }
}
function describe(rows) {
  const ms = rows.filter((r) => r.pass).map((r) => r.ms)
  const timely = (threshold) => ms.filter((t) => t <= threshold).length
  const count = (f) => rows.filter(f).length
  const successById = Object.fromEntries(
    [...new Set(rows.map((r) => r.id))].map((id) => {
      const part = rows.filter((r) => r.id === id)
      return [
        id,
        {
          success: part.filter((r) => r.pass).length,
          visits: part.length,
          reasons: [...new Set(part.map((r) => r.reason))],
        },
      ]
    })
  )
  return {
    attempts: rows.length,
    correct: ms.length,
    declined: count((r) => r.declined),
    wrong: count((r) => !r.declined && !r.pass),
    visibleButton: count((r) => r.visible),
    correctAndVisible: count((r) => r.visible && r.pass),
    noOverflow: rows.every((r) => !r.overflow && !r.surfaceOverflow),
    allMs: distribution(rows.map((r) => r.ms)),
    whenCorrectMs: distribution(ms),
    prefixMs: distribution(rows.flatMap((r) => r.prefixMs ?? [])),
    correct250: timely(250),
    correct1000: timely(1000),
    correct2000: timely(2000),
    allCorrectIds: Object.values(successById).filter((o) => o.success === o.visits).length,
    successById,
  }
}
export function evidence(file) {
  const bytes = readFileSync(file),
    raw = file.endsWith('.gz') ? gunzipSync(bytes) : bytes
  const [meta, ...rows] = raw.toString().trimEnd().split('\n').map(JSON.parse)
  assert.equal(meta.goals, sha(JSON.stringify(prompts()) + '\n'))
  const truth = questions(read('first'))
  const report = summarize(meta, rows)
  const validated = new Map()
  for (const r of rows) {
    const q = truth[r.index - 1]
    assert.equal(q.id, r.id)
    assert.equal(q.text, r.text)
    const key = JSON.stringify([r.id, r.source])
    if (!validated.has(key))
      validated.set(key, challenge(r.source, { ...q, minimal: true, original: false }))
    const v = validated.get(key)
    r.pass = !r.declined && !r.errors.length && v.pass
    r.reason = r.pass ? 'ok' : r.errors.length ? 'error' : r.declined ? r.response : v.reason
    r.visible = !!(r.control?.kind === 'button' && r.control.inViewport && r.control.unobstructed)
  }
  const summary = {
    hash: sha(raw),
    candidate: meta.candidate.sha256,
    control: meta.control.sha256,
    timingPassed: report.timingPassed,
    errors: report.errors.length,
  }
  for (const mode of ['submit', 'typing']) {
    const visits = rows.filter((r) => r.mode === mode)
    const both = new Set(visits.filter((r) => r.pass && r.arm === 'control').map((r) => r.pair))
    const match = new Set(
      visits.filter((r) => r.pass && r.arm === 'candidate' && both.has(r.pair)).map((r) => r.pair)
    )
    summary[mode] = Object.fromEntries(
      arms.map((arm) => {
        const part = visits.filter((r) => r.arm === arm)
        return [
          arm,
          {
            ...describe(part),
            bothCorrectMs: distribution(part.filter((r) => match.has(r.pair)).map((r) => r.ms)),
          },
        ]
      })
    )
  }
  const lab = rows.filter((r) => r.arm === 'candidate')
  summary.layoutPassed = lab.every(
    (r) => r.visible && !r.overflow && !r.surfaceOverflow && !r.errors.length
  )
  return summary
}
if (import.meta.main) {
  const file = process.argv[2]
  process.stdout.write(
    file === '--prompts' ? JSON.stringify(prompts()) + '\n' : pretty(evidence(file))
  )
}
