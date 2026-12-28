// Recompute every grading decision from the captured screens and final
// programs. No model server, language model, browser or audio is needed.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { compile } from '../fields/compile.js'
import { check } from '../fields/check.js'
import { checksum, paired, tally, profile } from '../fields/audit.js'
import { ms, readRows } from '../fields/study.js'
import { inspect } from './screen.js'
import { timeline, cuts } from './timing.js'

const hash = (x) => assert.match(x, /^[a-f0-9]{64}$/)
const ok = (r) => r.reason === null && r.passed > 0
const time = (x) => Number.isFinite(x) && x >= 0
const passed = (rs) => rs.filter(ok).length
const steps = (rs) => rs.reduce((s, r) => s + r.passed, 0)
const misses = (rs) =>
  tally(
    rs.filter((r) => !ok(r)),
    (r) => r.reason
  )
const events = (rs, flag) => rs.filter((r) => r[flag]).map((r) => r.id)
const counts = (rs, metric) => cuts.map((_, i) => rs.filter((r) => r[metric][i]).length)

export function validate(goals, dev = false) {
  const rows = readRows(goals)
  assert.equal(rows.length, 40)
  assert.equal(
    checksum(goals),
    dev
      ? '576177db3e5b77cbcbb1f917172f4316ebfed384c9a7337f03ea0229805c83f8'
      : 'd9afc53a6af462d310af5a6a140c3241f82862f18c967d81ba1f1966d8729025'
  )
  for (const k of ['id', 'request', 'seed']) assert.equal(new Set(rows.map((r) => r[k])).size, 40)
  assert.deepEqual(Object.values(tally(rows, (r) => r.stratum)), [10, 10, 10, 10])
  if (!dev)
    assert.deepEqual(
      tally(rows, (r) => r.speaker),
      { F2: 10, M2: 10, F4: 10, M4: 10 }
    )
  assert.equal(new Set(rows.map((r) => r.query.op)).size, 6)
  let n = 0
  for (const { id, query } of rows) {
    const grade = check(query, compile(query, true), true)
    assert.ok(ok(grade), id)
    n += grade.passed
  }
  if (!dev) assert.equal(n, 450)
  return rows
}

function visible(query, screen, source, actions) {
  const { reason, app, target } = inspect(query, screen)
  if (reason) {
    assert.equal(source, null)
    assert.deepEqual(actions, { reason, passed: 0 })
  } else if (source !== app.source) {
    assert.deepEqual(actions, { reason: 'actual program', passed: 0 })
  } else if (actions.reason === 'DOM action') {
    assert.equal(actions.passed, 0)
  } else {
    const expected = check(target, source, true)
    assert.ok(ok(expected))
    assert.deepEqual(actions, expected)
  }
  return actions
}

export function voice(path, goals, mode, audio, dev = false) {
  const rows = validate(goals, dev)
  const [meta, ...logs] = readRows(path)
  assert.equal(meta.count, logs.length)
  assert.equal(logs.length, rows.length)
  assert.equal(meta.kind, 'speech')
  assert.equal(meta.synthetic, true)
  assert.equal(meta.mode, mode)
  assert.equal(meta.goals, checksum(goals))
  assert.equal(meta.paired, !dev)
  if (dev) {
    assert.equal(checksum(path), '8a166ebcaeb2dbaa5bd776bc83997076dc4c6c7916ab85a2a4deca975cb81a15')
  } else {
    hash(meta.live)
    for (const m of ['zip-stream', 'zip-batch']) hash(meta.graphs[m])
  }
  const trials = logs.map((log, i) => {
    const { id, speaker, query, stratum } = rows[i]
    assert.equal(log.id, id)
    assert.equal(log.speaker, speaker)
    assert.equal(log.first, dev || Boolean(Math.floor(i / 2) % 2) === (mode === 'drafts'))
    hash(log.wav)
    if (audio) assert.equal(checksum(join(audio, id + '-' + speaker + '.wav')), log.wav)
    assert.ok(time(log.ended) && time(log.endpoint) && log.duration > 0)
    let prior = 0,
      last = -1
    for (const event of log.events) {
      assert.ok(time(event.time) && event.time >= prior && event.dispatched >= event.time)
      assert.equal(typeof event.raw, 'string')
      prior = event.time
    }
    prior = 0
    for (const frame of log.frames) {
      const event = log.events[frame.event]
      assert.ok(frame.event > last && frame.at >= event.dispatched && frame.at >= prior)
      // One stale callback in the old development harness observed the
      // next event instead. Both samples were after that replacement.
      assert.ok(
        frame.screen.text === event.raw.trim() ||
          (dev &&
            id === 'fld-32' &&
            log.events.some((e) => e.raw.trim() === frame.screen.text && e.time <= frame.at))
      )
      prior = frame.at
      last = frame.event
    }
    if (!log.error) {
      assert.ok(log.done >= prior && log.events.at(-1).final)
      assert.equal(last, log.events.length - 1)
      visible(query, log.frames.at(-1).screen, log.source, log.actions)
    } else assert.deepEqual(log.actions, { reason: 'no response', passed: 0 })
    const scored = timeline(log, query)
    assert.equal(scored.usable[3], ok(log.actions))
    return {
      id,
      stratum,
      speaker,
      wav: log.wav,
      duration: log.duration,
      ...log.actions,
      ...scored,
      done: log.done ? ms(log.done - Math.min(log.duration, log.ended)) : null,
      early: log.endpoint < Math.min(log.duration, log.ended),
      flush: log.flush !== undefined,
    }
  })
  return { meta, trials }
}

export const summary = (rs) => ({
  n: rs.length,
  usable: counts(rs, 'usable'),
  transient: counts(rs, 'transient'),
  steps: steps(rs),
  stable: profile(rs.filter(ok).map((r) => r.stable)),
  done: profile(rs.filter((r) => r.done !== null).map((r) => r.done)),
  regressed: events(rs, 'regressed'),
  early: events(rs, 'early'),
  flush: events(rs, 'flush'),
  failures: misses(rs),
})

const changes = (rows, key) =>
  cuts.map((_, i) =>
    paired(
      rows,
      (r) => r.drafts[key][i],
      (r) => r.standard[key][i]
    )
  )
const group = (rs) => ({
  n: rs.length,
  typed: passed(rs.map((r) => r.typed)),
  standard: counts(
    rs.map((r) => r.standard),
    'usable'
  ),
  drafts: counts(
    rs.map((r) => r.drafts),
    'usable'
  ),
  paired: changes(rs, 'usable'),
})
export function audit({ goals, typed, standard, drafts, audio }) {
  const rows = validate(goals)
  const [meta, ...text] = readRows(typed)
  assert.equal(meta.kind, 'main-records')
  assert.equal(meta.goals, checksum(goals))
  hash(meta.html)
  assert.equal(text.length, rows.length)
  const a = voice(standard, goals, 'standard', audio)
  const b = voice(drafts, goals, 'drafts', audio)
  assert.deepEqual({ ...a.meta, mode: 'drafts' }, b.meta)
  for (const key of ['cpu', 'chromium']) assert.equal(a.meta[key], meta[key])
  const results = rows.map(({ id, query, request, stratum, speaker }, i) => {
    const t = text[i],
      std = a.trials[i],
      changed = b.trials[i]
    assert.equal(t.id, id)
    assert.equal(t.screen.text, request)
    assert.ok(time(t.sync) && t.frames >= t.sync)
    const typed = visible(query, t.screen, t.source, { reason: t.reason, passed: t.passed })
    assert.equal(std.wav, changed.wav)
    assert.equal(std.duration, changed.duration)
    return { id, speaker, stratum, typed, standard: std, drafts: changed }
  })
  const groups = (key) =>
    Object.fromEntries(
      [...new Set(rows.map((r) => r[key]))].map((k) => [
        k,
        group(results.filter((r) => r[key] === k)),
      ])
    )
  const total = group(results)
  const targets = {
    typed: total.typed >= 32,
    early: total.drafts[1] >= 20,
    twoSeconds: total.drafts[2] >= 32,
    gain: total.drafts[1] > total.standard[1],
  }
  return {
    digests: Object.fromEntries(
      Object.entries({ typed, standard, drafts, goals }).map(([k, v]) => [k, checksum(v)])
    ),
    machine: meta,
    live: a.meta.live,
    graphs: a.meta.graphs,
    total,
    targets,
    passedAll: Object.values(targets).every(Boolean),
    typed: {
      steps: steps(text),
      sync: profile(text.map((t) => t.sync)),
      frames: profile(text.map((t) => t.frames)),
      failures: misses(text),
    },
    standard: summary(a.trials),
    drafts: summary(b.trials),
    strata: groups('stratum'),
    speakers: groups('speaker'),
    results,
  }
}
