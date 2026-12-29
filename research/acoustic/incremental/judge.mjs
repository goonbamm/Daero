import { grade } from '../grade.mjs'
import assert from 'node:assert/strict'

// A partial is a UI cue, never credited as an executable program.
export function incorrectCue(p, t) {
  if (!p || !Object.keys(p).length) return false
  if (!t) return true
  const [f, g, o, c, v] = t
  return !!(
    (p.field && p.field !== f) ||
    (p.team && !g) ||
    (p.op && p.op !== o) ||
    (p.filter && (p.filter[0] !== c || p.filter[1] !== v))
  )
}

export function measure({ id, stop, duration }, run, target, cache) {
  const { events, ...timing } = run
  const last = events.at(-1)
  const check = (e) => {
    if (!cache.has(e.source)) cache.set(e.source, grade(e.source, target))
    return cache.get(e.source)
  }
  const final = check(last)
  const base = { id, duration, ...timing, ...final, app: !!last.source, other: !!last.other }
  if (run.mode === 'clean-text') return base
  assert(last.final && last.audioMs === stop && last.ready >= stop)
  const partials = events.slice(0, -1)
  assert(
    partials.every(
      (e, i) => e.audioMs === 480 + i * 320 && !e.final && e.audioMs <= stop && e.ready >= e.audioMs
    )
  )
  assert.equal(partials.length, Math.max(0, 1 + Math.floor((stop - 480) / 320)))
  if (['direct', 'staged'].includes(run.mode)) {
    assert.equal(run.decode, 0)
    assert(events.every((e) => e.transcript === null))
  }
  if (['direct', 'staged', 'joint', 'lexical'].includes(run.mode)) {
    for (const e of events) {
      assert.equal(Boolean(e.source), Boolean(e.prediction))
      // Ground truth is evaluated by actions in the VM. This additional
      // equality check detects a disagreement with the graph compiler.
      assert.equal(check(e).pass, JSON.stringify(e.prediction) === JSON.stringify(target))
    }
  }
  const wrong = partials.some((e) => !!e.source && !check(e).pass)
  const cue = partials.some((e) => Object.keys(e.partial ?? {}).length > 0)
  const badCue = partials.some((e) => incorrectCue(e.partial, target))
  const stable =
    target && final.pass ? events[1 + events.findLastIndex((e) => !check(e).pass)].ready : null
  const early = stable !== null && stable < duration
  const correctInput =
    target &&
    partials.find(
      (e) =>
        e.ready < duration &&
        !incorrectCue(e.partial, target) &&
        (e.partial?.field === target[0] || e.partial?.team)
    )
  const round = (x) => Math.round(x * 1000) / 1000
  return {
    ...base,
    early,
    lead: stable !== null ? round(duration - stable) : null,
    clean: early && !wrong,
    wrong,
    partialInput: correctInput?.ready ?? null,
    partialUI: cue,
    wrongCue: badCue,
    anyWrong: badCue || wrong,
    stopMs: round(last.ready - stop),
    endMs: round(last.ready - duration),
    by250: !!target && final.pass && last.ready <= duration + 250,
  }
}

export function quantile(xs, p) {
  return xs.length ? [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * p) - 1] : null
}

export function metrics(rows) {
  const n = rows.length
  if (!n) return { n }
  const count = (k) => rows.filter((x) => x[k]).length
  const pair = (k) =>
    [0.5, 0.95].map((p) =>
      quantile(
        rows.map((x) => x[k]),
        p
      )
    )
  const sum = (k) => rows.reduce((a, x) => a + x[k], 0)
  const base = {
    n,
    pass: count('pass'),
    app: count('app'),
    other: count('other'),
    work: pair('work'),
  }
  if (rows[0].mode === 'clean-text') return base
  const m = { ...base }
  for (const k of [
    'early',
    'by250',
    'clean',
    'wrong',
    'partialUI',
    'partialInput',
    'wrongCue',
    'anyWrong',
  ])
    m[k] = count(k)
  for (const k of ['stopMs', 'endMs', 'maxLag']) m[k] = pair(k)
  m.leadMedian = quantile(
    rows.filter((r) => r.early).map((r) => r.lead),
    0.5
  )
  m.inputMedian = quantile(
    rows.filter((r) => r.partialInput !== null).map((r) => r.partialInput),
    0.5
  )
  m.rtf = Number((sum('work') / sum('duration')).toFixed(6))
  m.mean = Object.fromEntries(
    ['encoder', 'decode', 'head', 'planner', 'work'].map((k) => [
      k,
      Number((sum(k) / n).toFixed(3)),
    ])
  )
  return m
}
