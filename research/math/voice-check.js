import assert from 'node:assert/strict'
import { generate } from './infer.js'
import { transcript } from './speech.js'
import { grade, compute, equivalent } from './check.js'

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const equalResult = (shown, expected) => {
  const x = shown == null || !String(shown).trim() ? NaN : Number(String(shown).replaceAll(',', ''))
  return (
    Number.isFinite(x) &&
    Number.isFinite(expected) &&
    Math.abs(x - expected) <= 1e-8 * Math.max(1, Math.abs(expected))
  )
}
function mutations(values) {
  const out = []
  for (let i = 0; i < values.length; i++)
    for (const step of [1, 23 + i]) out.push(values.map((v, k) => (k === i ? v + step : v)))
  out.push(
    values.map((v, k) => v + 7 * (k + 1)),
    values.map((_, k) => [17, 5, 29, 11, 37, 2][k])
  )
  return out
}
export function voiceCheck(row, record, weights) {
  const { frames, events, trials } = record
  assert.equal(String(record.id), String(row.id))
  assert.match(record.wav, /^[0-9a-f]{64}$/)
  assert.ok(record.duration > 0)
  const end = Math.min(record.duration, record.ended ?? Infinity)
  assert.ok(end > 0)
  const last = frames.at(-1)
  const fail = (reason) => ({
    ready: null,
    reason,
    controls: last?.controls ?? [],
    numberMatch: same(last?.controls, row.values),
    edits: 0,
  })
  if (record.error) return fail('recognizer')
  assert.ok(last && events.at(-1)?.final)
  assert.equal(last.text, transcript(events.at(-1).raw).trim())
  assert.ok(Number.isFinite(record.done) && last.at <= record.done)
  assert.ok(
    frames.every((f, i) => Number.isFinite(f.at) && f.at >= 0 && (!i || f.at >= frames[i - 1].at))
  )
  // Recreate displayed proposals from the *recognized* text, independently
  // of the original request. Intermediate hypotheses can be superseded.
  let terminal
  for (const frame of frames) {
    const spelled = !/[0-9]/.test(frame.text) && /[가-힣]/.test(frame.text)
    const proposal = generate(weights, spelled ? transcript(frame.text) : frame.text)
    terminal = proposal?.options[0] ?? null
    assert.equal(terminal?.source ?? null, frame.source, 'trace mismatch for ' + row.id)
    assert.deepEqual(frame.controls, proposal?.values ?? [], 'unavailable controls for ' + row.id)
  }
  const checked = interactive(row, last, terminal, trials)
  if (checked.reason) return fail(checked.reason)
  // Count only the uninterrupted suffix with the correct final program,
  // correct input controls and visible answer. No credit for a fleeting hit.
  const first =
    1 +
    frames.findLastIndex(
      (f) =>
        f.source !== last.source ||
        !same(f.controls, row.values) ||
        !equalResult(f.answer, Number(row.answer))
    )
  const ready = Math.round((frames[first].at - end) * 10) / 10
  return { ...checked, ready, numberMatch: true, controls: last.controls }
}
export function screenCheck(row, record, weights) {
  assert.equal(record.id, row.id)
  assert.ok(record.compute >= 0 && record.ready >= record.compute && Number.isFinite(record.ready))
  const app = generate(weights, row.request)
  const terminal = app?.options[0]
  assert.equal(record.source, terminal?.source ?? null)
  assert.deepEqual(record.controls, app?.values ?? [])
  return interactive(row, record, terminal, record.trials)
}
function interactive(row, last, terminal, trials) {
  const fail = (reason) => ({ reason, edits: 0 })
  if (!same(last.controls, row.values)) return fail('quantities')
  if (!terminal || !equivalent(terminal.program, row.program, row.values.length))
    return fail('formula')
  if (grade(row, terminal.source).reason) return fail('behavior')
  if (!equalResult(last.answer, Number(row.answer))) return fail('display')
  const probes = mutations(row.values)
  assert.equal(trials.length, probes.length)
  let edits = 0
  for (const [i, inputs] of probes.entries()) {
    assert.deepEqual(trials[i].inputs, inputs)
    const expected = compute(row.program, inputs)
    if (!Number.isFinite(expected)) continue
    if (!equalResult(trials[i].shown, expected)) return fail('live edit')
    edits++
  }
  if (!edits) return fail('no edits')
  return { reason: null, edits }
}
