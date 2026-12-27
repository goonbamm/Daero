import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { retained, replay } from './exercise.js'

export const sha = (value) => createHash('sha256').update(value).digest('hex')
const digest = /^[a-f0-9]{64}$/
const finite = (x) => Number.isFinite(x) && x >= 0
export const lines = (text) =>
  text
    .trimEnd()
    .split('\n')
    .map((s) => JSON.parse(s))
const totals = { arithmetic: 6, journal: 7, schedule: 7, management: 7, comparison: 7, decision: 6 }

export function corpus(text, hash, prefix) {
  const goals = lines(text)
  assert.equal(sha(text), hash, 'Frozen prompts changed')
  const briefs = JSON.parse(readFileSync(new URL('briefs.json', import.meta.url)))
  assert.equal(goals.length, 40)
  const strata = new Set()
  for (const [i, g] of goals.entries()) {
    assert.equal(g.id, prefix + String(i + 1).padStart(2, '0'))
    assert.equal(g.speaker, ['F3', 'M3', 'F5', 'M5'][i % 4])
    assert.ok(g.request.trim().length > 0 && g.request !== g.meaning)
    assert.ok(Number.isInteger(g.seed) && Number.isInteger(g.writing))
    const slot = briefs[g.group].findIndex((s) => Object.hasOwn(s, g.task))
    assert.ok(slot >= 0)
    assert.equal(g.meaning, briefs[g.group][slot][g.task])
    strata.add(g.group + '.' + slot)
  }
  assert.equal(strata.size, 40, 'Repeated or missing task stratum')
  // Only the prospective validation uses mandatory negative grading of
  // collisions. It must retain all 40 rows even in case of exact repeats.
  if (prefix !== 'v')
    assert.equal(new Set(goals.map((g) => g.request)).size, 40, 'Duplicate wording')
  for (const [k, n] of Object.entries(totals))
    assert.equal(goals.filter((g) => g.group === k).length, n)
  return { hash, goals }
}

// The validation contract counts every member of a within-set collision
// and any overlap with earlier wording as a miss. Never resample.
export function wordingCollisions(previous, validation) {
  const key = (r) => r.request.normalize().replace(/[^가-힣a-zA-Z0-9]/g, '')
  const seen = new Set(previous.map(key))
  const repeat = new Set()
  for (const row of validation) {
    const id = key(row)
    if (seen.has(id)) repeat.add(id)
    seen.add(id)
  }
  return Object.fromEntries(
    validation
      .filter((r) => repeat.has(key(r)))
      .map((r) => [r.id, '정규화한 문장이 중복되어 제외했다.'])
  )
}

export function distinct(primary, replication) {
  const rows = primary.goals.concat(replication.goals)
  assert.equal(new Set(rows.map((r) => r.group + '.' + r.task)).size, 80)
  assert.equal(
    new Set(rows.map((r) => r.request.normalize().replace(/[^\p{L}\p{N}]/gu, ''))).size,
    80
  )
}

export function timing(row, speech = true) {
  if (!row.passed || row.error) return null
  assert.ok(finite(row.finished))
  const end = speech ? Math.min(row.duration, row.ended) : 0
  assert.ok(finite(end))
  // The harness clock is recorded in tenths of milliseconds. Subtract as
  // integers so 2,000.0 exactly stays inside its inclusive deadline.
  return (Math.round(row.finished * 10) - Math.round(end * 10)) / 10
}

export function verify(row, goal, speech) {
  assert.equal(row.id, goal.id)
  assert.equal(row.speaker, speech ? goal.speaker : null)
  if (row.error) {
    assert.equal(row.passed, false)
    assert.equal(typeof row.error, 'string')
    return
  }
  assert.ok(row.checkpoints.length && row.events.length)
  if (speech) {
    assert.ok(row.dispatch.length === row.events.length && row.dispatch.every(finite))
    assert.match(row.audioHash, digest)
    assert.ok(finite(row.duration) && row.duration > 0 && finite(row.ended) && row.ended > 0)
  } else {
    assert.equal(row.events.length, 1)
    assert.equal(row.events[0][1], goal.request)
  }
  assert.equal(row.events.at(-1)[0], row.final)
  for (const [i, [stamp, text]] of row.events.entries()) {
    assert.ok(finite(stamp) && (!i || stamp >= row.events[i - 1][0]))
    assert.equal(typeof text, 'string')
  }
  let last = 0,
    witness = null,
    first = null,
    wrong = 0,
    lost = 0,
    start = null
  const attempts = [...(row.probes ?? [])]
  for (const point of row.checkpoints) {
    assert.ok(Number.isInteger(point.at) && point.at > last && point.at <= row.events.length)
    const time = row.events[point.at - 1][0]
    assert.ok(
      finite(point.ready) &&
        finite(point.finished) &&
        time <= point.ready &&
        point.ready <= point.finished
    )
    if (point.at < row.events.length) assert.ok(point.finished <= row.events[point.at][0])
    last = point.at
    if (point.lost) {
      assert.ok(witness)
      lost++
      witness = start = null
    }
    if (attempts[0]?.at === last) {
      const p = attempts.shift()
      assert.equal(witness, null)
      if (p.trace) {
        witness = replay(goal, p.trace)
        start = point
        first ??= point
      } else {
        assert.ok(typeof p.error === 'string' && Number.isInteger(p.count) && p.count >= 0)
        wrong++
      }
    }
    assert.equal(point.active, !!witness)
  }
  assert.equal(attempts.length, 0)
  assert.equal(last, row.events.length)
  assert.equal(wrong, row.wrong)
  assert.equal(lost, row.lost)
  assert.equal(row.passed, !!witness)
  assert.ok(finite(row.checked) && row.checked >= row.checkpoints.at(-1).finished)
  if (first)
    assert.ok(finite(row.earliest) && row.earliest >= first.ready && row.earliest <= first.finished)
  else assert.equal(row.earliest, null)
  if (witness) {
    assert.equal(row.ready, start.ready)
    assert.ok(finite(row.finished) && row.ready <= row.finished && row.finished <= start.finished)
    assert.ok(row.earliest <= row.finished)
    assert.ok(retained(witness, row.terminal), 'Final screen lost an interaction or a result')
  } else {
    assert.equal(row.ready, null)
    assert.equal(row.finished, null)
  }
}

export function aggregate(rows) {
  const n = (test) => rows.filter(test).length
  return {
    total: rows.length,
    fast: n((r) => r.lag != null && r.lag <= 250),
    usable: n((r) => r.lag != null && r.lag <= 2000),
    eventual: n((r) => r.lag != null),
    rejected: n((r) => r.auto != null && r.lag == null),
    errors: n((r) => r.error),
  }
}

export function score(set, run, { speech = true, exclude = {} } = {}) {
  assert.equal(run.corpusHash, set.hash)
  assert.equal(run.purpose, true)
  assert.equal(run.synthetic, speech)
  assert.equal(run.worker, false)
  if (speech)
    for (const key of ['zipformer', 'early', 'review', 'refine', 'tail', 'words'])
      assert.equal(run[key], true, key)
  assert.ok(typeof run.version === 'string' && run.version.length > 0)
  assert.equal(run.logs.length, set.goals.length)
  for (const [id, reason] of Object.entries(exclude)) {
    assert.ok(set.goals.some((r) => r.id === id))
    assert.ok(typeof reason === 'string' && reason.trim())
  }
  const rows = run.logs.map((row, i) => {
    const goal = set.goals[i]
    try {
      verify(row, goal, speech)
    } catch (e) {
      throw Error(goal.id + ' · ' + e.message, { cause: e })
    }
    const auto = timing(row, speech)
    return {
      id: goal.id,
      group: goal.group,
      auto,
      lag: Object.hasOwn(exclude, goal.id) ? null : auto,
      error: row.error ?? null,
      rejected: exclude[goal.id] ?? null,
    }
  })
  const all = aggregate(rows)
  const groups = Object.fromEntries(
    Object.keys(totals).map((k) => [k, aggregate(rows.filter((r) => r.group === k))])
  )
  return {
    rows,
    groups,
    all,
    met: speech && all.total === 40 && all.fast >= 20 && all.usable >= 32,
  }
}

export function paired(a, b) {
  assert.equal(a.corpusHash, b.corpusHash)
  assert.equal(a.version, b.version)
  assert.equal(a.synthetic, b.synthetic)
  assert.deepEqual(
    a.logs.map((r) => r.id),
    b.logs.map((r) => r.id)
  )
  for (const [i, left] of a.logs.entries()) {
    const right = b.logs[i]
    assert.equal(left.speaker, right.speaker)
    if (left.error || right.error) continue
    assert.equal(left.audioHash, right.audioHash, 'Different WAV')
    assert.equal(left.duration, right.duration)
  }
}
