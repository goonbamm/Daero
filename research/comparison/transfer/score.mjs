import { isProgram } from '../../../public/program.js'
import { compileOutline } from '../../../public/outline.js'
import { compileCalculator } from './compact.js'
import { named } from '../six/judge.mjs'

function ensure(ok) {
  if (!ok) throw new Error('Outside the three-input calculator subset')
}
export function spec(arm, raw) {
  ensure(typeof raw === 'string' && raw.length <= 4096)
  if (arm === 'openui') {
    ensure(/^[\w가-힣$=",.[\]\s()+*/%-]+$/u.test(raw))
    const calls = [...raw.matchAll(/([\w$]+)\s*\(/g)].map((m) => m[1])
    ensure(calls.sort().join(',') === 'Field,Field,Field,Result,Stack')
    ensure(
      raw
        .trim()
        .split(/\r?\n/)
        .every((s) => /^\s*(?:root|\$[a-zA-Z_]\w*)\s*=/.test(s) || !s.includes('='))
    )
    return { arm, source: raw }
  }
  if (arm === 'outline') {
    const source = compileOutline(raw.trim())
    const lines = source?.split('\n')
    ensure(
      lines?.length === 6 &&
        lines.slice(1, 4).every((s) => s.startsWith('num ')) &&
        lines[4] === 'let _ready = true' &&
        lines[5].startsWith('show ')
    )
    return { arm: 'genlet', source }
  }
  ensure(arm === 'genlet' || arm === 'compact')
  const source = arm === 'compact' ? compileCalculator(raw) : raw
  ensure(source && isProgram(source))
  const lines = source
    .trim()
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean)
  ensure(
    lines.length === 5 &&
      ['app ', 'num ', 'num ', 'num ', 'show '].every((v, i) => lines[i].startsWith(v))
  )
  return { arm: 'genlet', source }
}
const close = (x, y) => Number.isFinite(x) && Number.isFinite(y) && Math.abs(x - y) <= 0.001
const matches = (xs, ys) =>
  Array.isArray(xs) && xs.length === ys.length && ys.every((y, i) => close(xs[i], y))

export function judge(goal, row) {
  const labels = row.labels
  const semantic = !!(
    labels &&
    labels.length === 4 &&
    new Set(labels.slice(0, 3)).size === 3 &&
    [...goal.roles, goal.out].every((p, i) => named(p, labels[i]))
  )
  const initial = matches(row.initial, [1, 1, 1]) && close(row.initialResult, goal.initial)
  const stable = matches(row.first, [goal.firstEdit.expected, goal.firstEdit.expected])
  const numeric =
    matches(row.readings, goal.expected) &&
    close(row.retained, goal.expected.at(-1)) &&
    matches(row.singles, goal.expectedSingles)
  const reason = row.error
    ? row.stage
    : !semantic
      ? 'labels'
      : !initial
        ? 'initial'
        : !stable
          ? 'first'
          : !numeric
            ? 'arithmetic'
            : 'pass'
  return { semantic, initial, stable, numeric, reason, passed: reason === 'pass' }
}
