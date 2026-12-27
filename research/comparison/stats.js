// No browser or optional renderer dependencies.
import { distribution } from '../goals/statistics.js'

export const names = {
  genlet: 'Daero (Genlet)',
  openui: 'OpenUI Lang',
  jsonRender: 'json-render',
  a2ui: 'A2UI · Lit',
}
export const tasksKo = { product: '수량 × 단가', counter: '카운터', roster: '명단 등록' }
export function renderStats(rows, deadline = 250) {
  const ok = rows.filter((row) => !row.error)
  const at = (key) => distribution(ok.map((row) => row[key]))
  return {
    n: rows.length,
    passed: ok.length,
    before: ok.filter((row) => row.stableMs <= deadline).length,
    ready: at('readyMs'),
    first: at('actionMs'),
    stable: at('stableMs'),
    complete: at('checkedMs'),
  }
}

export function modelStats(rows) {
  return {
    n: rows.length,
    passed: rows.filter((row) => row.passed).length,
    byLabel: rows.filter((row) => row.byLabel).length,
    numeric: rows.filter((row) => row.numeric).length,
    independent: rows.filter((row) => row.independent).length,
    first: distribution(rows.map((r) => r.first)),
    done: distribution(rows.map((r) => r.done)),
    tokens: distribution(rows.map((r) => r.retokenized)),
  }
}
