import { design } from './design.js'
import { loadModels } from './weights.js'
import { check, mismatch } from './check.js'
import { present, verifyScreen } from './screen.js'

// Recognizers may join or separate Korean compound nouns. Only field
// NAMES get the spacing allowance. Filter values retain their spaces.
const unspace = (s) => s?.replaceAll(' ', '') ?? null
export function align(target, predicted) {
  if (!predicted) return target
  const name = (s, other) => (unspace(s) === unspace(other) ? other : s)
  const where = target.where.map((test) => {
    const field = predicted.where.find((p) => unspace(p.column) === unspace(test.column))
    return field ? { ...test, column: field.column } : test
  })
  return { ...target, target: name(target.target, predicted.target), where }
}
let models
export function infer(text) {
  models ??= loadModels()
  return design(models, text)
}
export function inspect(expected, frame) {
  if (!frame?.source || !frame.controls?.length) return { reason: 'not visible', passed: 0 }
  const app = infer(frame.text)
  if (!app || app.source !== frame.source) return { reason: 'other source', passed: 0 }
  const controls = [...app.filters.map((x) => x.filter), ...app.columns.map((x) => x.key)]
  if (JSON.stringify(controls) !== JSON.stringify(frame.controls))
    return { reason: 'controls', passed: 0 }
  const target = align(expected, app.query)
  const reason = mismatch(target, app.query)
  return reason ? { reason, passed: 0 } : check(target, frame.source, true)
}

export async function finalControls(page, expected, tape = null) {
  const state = tape ?? (await page.evaluate(present, null))
  const app = infer(state.text)
  if (!app || state.source !== app.source) return { reason: 'no matching program', passed: 0 }
  // Read the already generated UI before issuing any synthetic actions.
  const target = align(expected, app.query)
  return verifyScreen(page, state, target, true)
}

export const cuts = [0, 250, 2000, Infinity]
export function times(row, expected) {
  const end = Math.min(row.ended, row.duration)
  const frames = row.frames.map((f) => ({ ...inspect(expected, f), at: f.at - end }))
  const selected = cuts.map((t) => frames.filter((f) => f.at <= t).at(-1))
  const ok = selected.map((f) => !!f && !f.reason)
  const stable = frames.findIndex((e, i) => frames.slice(i).every((x) => !x.reason))
  return {
    ok,
    reason: selected.at(-1)?.reason ?? (selected.at(-1) ? null : 'no result'),
    stable: stable === -1 ? null : frames[stable].at,
    steps: selected.at(-1)?.passed ?? 0,
    stalled: frames.some((f) => !f.reason) && !ok.at(-1),
  }
}
