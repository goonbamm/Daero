// Black-box VM checks. The grader sees only the generated source and the
// requested slots. It never reads the utterance or calls the planner.
import { createMachine } from '../../public/program.js'

const fields = {
  점수: /^점수(?:_?점)?$/,
  금액: /^금액(?:_?원)?$/,
  시간: /^시간(?:_?(?:초|분|시간))?$/,
  무게: /^무게(?:_?(?:kg|g|킬로그램|그램))?$/i,
}

// Increasing prefixes distinguish even filtered maxima. Once a large value
// has been added, checking just the final maximum would mask a missing filter.
const entries = [
  ['청', 7],
  ['홍', 10],
  ['청', 13],
  ['홍', 20],
  ['백', 19],
  ['청', 27],
  ['홍', 31],
  ['청', 23],
  ['홍', 25],
  ['청', 27],
  ['홍', 47],
]

function matches(value, rows, [, group, op, test, limit]) {
  const byTeam = new Map()
  for (const [team, x] of rows) {
    if ((test === 'ge' && x < limit) || (test === 'gt' && x <= limit)) continue
    const key = group ? team : ''
    if (!byTeam.has(key)) byTeam.set(key, [])
    byTeam.get(key).push(x)
  }
  function correct(actual, xs) {
    if (!Number.isFinite(actual)) return false
    if (!xs.length) return actual === 0
    const sum = xs.reduce((a, b) => a + b, 0)
    const expected = op === 'sum' ? sum : op === 'mean' ? sum / xs.length : Math.max(...xs)
    return Math.abs(actual - expected) < 1e-8
  }
  if (!group) return correct(value, byTeam.get('') ?? [])
  if (value.length !== byTeam.size) return false
  for (const [team, actual] of value) {
    if (!byTeam.has(team) || !correct(actual, byTeam.get(team))) return false
    byTeam.delete(team)
  }
  return true
}

const fail = (reason) => ({ pass: false, reason })

// Deliberately narrow UI contract. A pass covers these traces, not arbitrary
// program equivalence or visual quality. Different layouts or labels can fail
// even if a person could use them. Table row ordering is immaterial.
export function grade(source, target) {
  if (target === null)
    return source === null ? { pass: true, reason: 'rejected' } : fail('unexpected-program')
  if (source === null) return fail('declined')
  if (!Array.isArray(target) || target.length !== 5) return fail('target')
  const [field, group, op, test, limit] = target
  if (
    !Object.hasOwn(fields, field) ||
    typeof group !== 'boolean' ||
    !['sum', 'mean', 'high'].includes(op) ||
    !(test === 'none' ? limit === 0 : ['ge', 'gt'].includes(test) && [10, 20].includes(limit))
  )
    return fail('target')

  try {
    const machine = createMachine(source)
    const views = (...kinds) => machine.view.filter((v) => kinds.includes(v.kind))
    const numbers = views('num')
    const keys = views('text')
    if (numbers.length !== 1 || !fields[field].test(numbers[0].label)) return fail('field')
    if (keys.length !== Number(group) || (group && !['팀', '이름'].includes(keys[0].label)))
      return fail('group')
    if (keys[0]?.format || keys[0]?.multiline || views('slider', 'choice', 'check').length)
      return fail('inputs')
    const add = views('button').filter((v) =>
      /^(추가|저장|기록|입력|등록|기록 추가)$/.test(v.label)
    )
    if (add.length !== 1) return fail('button')
    const results = views('show', 'table')
    if (
      results.length !== 1 ||
      results[0].kind !== (group ? 'table' : 'show') ||
      (group && results[0].headers.length !== 2)
    )
      return fail('output')

    const rows = []
    const check = () => matches(machine.view[results[0].id].value, rows, target)
    if (!check()) return fail('initial')
    for (const [team, x] of entries) {
      if (group && !machine.set(keys[0].label, team)) return fail('key')
      if (!machine.set(numbers[0].label, x) || !check()) return fail('input')
      if (!machine.press(add[0].id)) return fail('press')
      rows.push([team, x])
      if (!check()) return fail('value')
    }
    rows.pop()
    if (!machine.undo() || !check()) return fail('undo')
    return { pass: true, reason: 'ok' }
  } catch {
    return fail('program')
  }
}
