// The app never sees these expectations. Check the displayed controls, then
// challenge inspector programs offline so a one-row coincidence cannot pass.
import { createMachine } from '../../../public/program.js'
import { steps } from './fixture.mjs'

const names = {
  점수: ['점수', '점수점'],
  금액: ['금액', '금액원'],
  시간: ['시간', '시간분', '소요시간', '소요시간분'],
  무게: ['무게', '무게kg', '무게g'],
}
const labels = { sum: ['합계'], mean: ['평균'], max: ['최댓값', '최대'], min: ['최솟값', '최소'] }
const clean = (s) => (s || '').replace(/[\s_]/g, '').replace(/^입력/, '')
const quantity = (goal, field) => names[goal.field].includes(clean(field))
function aggregate(goal, label) {
  const s = clean(label)
  return labels[goal.op].some(
    (op) =>
      s === op ||
      (s.startsWith(op) && quantity(goal, s.slice(op.length))) ||
      (s.endsWith(op) && quantity(goal, s.slice(0, -op.length)))
  )
}

export function expected(goal, rows) {
  const [op, bound] = goal.where ?? []
  const included = rows.filter((n) => (op === 'ge' ? n >= bound : op === 'gt' ? n > bound : true))
  if (!included.length) return null
  const sum = included.reduce((a, b) => a + b, 0)
  return {
    sum,
    mean: sum / included.length,
    max: Math.max(...included),
    min: Math.min(...included),
  }[goal.op]
}

function outputMatches(goal, rows, outputs) {
  if (
    /평균\s*말고/.test(goal.text ?? '') &&
    outputs.some(([label]) => aggregate({ ...goal, op: 'mean' }, label))
  )
    return false
  const matches = outputs.filter(([label]) => aggregate(goal, label))
  if (matches.length !== 1) return false
  const result = expected(goal, rows)
  const value = String(matches[0][1]).trim()
  return result === null || (value !== '' && Math.abs(Number(value) - result) < 1e-7)
}

function recordsMatch(lists, rows) {
  if (!rows.length && !lists.length) return true
  // Some record books place an optional date and note around the number.
  // Only empty companion cells can be ignored, never another value or row.
  return lists.some(
    (l) =>
      l.length === rows.length &&
      rows.every((n, i) => {
        const cells = l[i]
          .split('·')
          .map((s) => s.trim())
          .filter(Boolean)
        return cells.length === 1 && cells[0] === String(n)
      })
  )
}

function check(goal, view, rows) {
  if (!view || view.invalid) return 'invalid'
  if (!quantity(goal, view.field)) return 'quantity'
  if (!recordsMatch(view.lists, rows)) return 'history'
  if (rows.length && !view.undo) return 'undo'
  if (!outputMatches(goal, rows, view.outputs)) return 'aggregate'
  return null
}

// A first result of 17 is shared by sum, mean, max, and several filters.
// Test alternatives on a new VM for each distinct proposal from the action on.
export function challenge(goal, source) {
  try {
    const vm = createMachine(source)
    const field = vm.view.find((v) => v.kind === 'num')?.label
    const add = vm.view.find((v) => v.kind === 'button' && /^(추가|기록)$/.test(v.label))
    if (!quantity(goal, field) || !add) return false
    const rows = []
    // Neighboring values distinguish ">10" from ">11", and ">=10"
    // from ">=9". Keep the live first-action schedule unchanged.
    for (const step of [...steps, 9, 11]) {
      if (step === 'undo') {
        if (!vm.canUndo) return false
        vm.undo()
        rows.pop()
      } else {
        vm.set(field, step)
        if (!vm.press(add.id)) return false
        rows.push(step)
      }
      const outputs = vm.view.filter((v) => v.kind === 'show').map((v) => [v.label, v.value])
      if (!outputMatches(goal, rows, outputs)) return false
    }
    return true
  } catch {
    return false
  }
}

export function grade(goal, row, transcript) {
  const { action, callbacks, confirmed, final, followup, programs } = row
  const verdict = { first: false, retained: false, correct: false }
  const fail = (reason) => ({ ...verdict, reason })
  if (row.errors.length) return fail('error')
  if (!action) return fail('no-action')
  if (!Number.isFinite(action.click) || action.entered !== String(steps[0])) return fail('edit')
  if (!quantity(goal, action.field)) return fail('quantity')
  const rows = [steps[0]]
  const initial = check(goal, action.after, rows) || check(goal, confirmed, rows)
  if (initial) return fail(initial)
  verdict.first = true
  const shown = callbacks.slice(action.index)
  if (row.aborted != null && row.aborted < callbacks.at(-1).arrived) return fail('early-end')
  if (
    final.listening ||
    final.status ||
    final.question ||
    final.program == null ||
    final.request !== transcript ||
    final.input !== transcript
  )
    return fail('unconfirmed-final')
  const last = check(goal, final.check, rows)
  if (last) return fail('final-' + last)
  if (shown.slice(1).some((c) => c.program == null || c.question || check(goal, c.check, rows)))
    return fail('interrupted')
  verdict.retained = true
  const seen = new Set([...shown.map((c) => c.program), final.program])
  for (const id of seen) {
    if (!challenge(goal, programs[id])) return fail('program')
  }
  for (const [i, step] of steps.slice(1).entries()) {
    const next = followup[i]
    if (next?.step !== step || !next.edit) return fail('followup')
    if (step === 'undo') {
      if (next.edit.button !== '실행 취소') return fail('followup-undo')
      rows.pop()
    } else {
      if (
        !quantity(goal, next.edit.field) ||
        next.edit.entered !== String(step) ||
        !Number.isFinite(next.edit.click)
      )
        return fail('followup-edit')
      rows.push(step)
    }
    const reason = check(goal, next.check, rows)
    if (reason) return fail('followup-' + reason)
  }
  return { ...verdict, correct: true, reason: 'ok' }
}
