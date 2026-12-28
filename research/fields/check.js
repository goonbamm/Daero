// Independent behavior probes for question-derived data entry apps.
// This file does not import the generator, parser, training code or tables.
import { createMachine } from '../../public/program.js'
const name = (s) => s?.toLowerCase().replace(/[-_]/g, ' ') ?? ''
const literal = (s) => s.trim().toLowerCase()
const number = (s) => /^(?:0|[1-9][0-9]{0,7})(?:\.[0-9]{1,4})?$/.test(s)
const convert = (s) => (number(s) ? Number(s) : s)
const key = (p) => [name(p.column), p.cmp, number(p.value) ? Number(p.value) : literal(p.value)]
const conditions = (q) =>
  q.where
    .map((p) => JSON.stringify(key(p)))
    .sort()
    .join('\n')

export function mismatch(expected, got) {
  if (!got) return 'no plan'
  if (expected.op !== got.op) return 'operation'
  if (name(expected.target) !== name(got.target)) return 'target'
  if (conditions(expected) !== conditions(got)) return 'conditions'
  return null
}
const result = (q, items, filters) => {
  const matches = items.filter((row) =>
    q.where.every(({ cmp }, i) => {
      const x = row[i],
        y = filters[i]
      if (cmp === '>=') return x >= y
      if (cmp === '<=') return x <= y
      if (cmp === '>') return x > y
      if (cmp === '<') return x < y
      return typeof x === 'number' ? x === y : literal(x) === literal(y)
    })
  )
  if (q.op === 'count') return matches.length
  const values = matches.map((r) => r.at(-1))
  if (q.op === 'list') return values.map((v) => [v])
  if (!values.length) return '—'
  if (q.op === 'min') return Math.min(...values)
  if (q.op === 'max') return Math.max(...values)
  const sum = values.reduce((s, v) => s + v, 0)
  return q.op === 'mean' ? sum / values.length : sum
}
function probe(q, j, mode) {
  const condition = q.where[j]
  const { cmp } = condition
  const value = convert(condition.value)
  if (cmp === '=') {
    if (!mode) return typeof value === 'number' ? value : value.toUpperCase()
    return typeof value === 'number'
      ? value + 17
      : literal(value) === 'other'
        ? 'alternative'
        : 'other'
  }
  const direction = cmp.startsWith('>') ? 1 : -1
  if (!mode) return value + direction * 5
  return mode === 1 ? value : value - direction * 4
}

export function probes(q) {
  const rows = [],
    filters = q.where.map((c) => convert(c.value))
  const steps = []
  const push = (action, args = []) =>
    steps.push({ action, args, answer: result(q, rows, filters), length: rows.length })
  const record = (value, miss = -1, mode = 1) => {
    const data = q.where.map((_, i) => probe(q, i, miss === i ? mode : 0))
    if (q.target) data.push(q.op === 'list' ? 'Value ' + value : value)
    rows.push(data)
    push('add', [data])
  }
  push('initial')
  record(19)
  for (const [i, c] of q.where.entries()) {
    record(81 + i, i)
    if (c.cmp !== '=') record(40 + i, i, 2)
  }
  record(7)
  record(37)
  for (const [i, c] of q.where.entries()) {
    const original = filters[i]
    filters[i] =
      c.cmp === '=' ? probe(q, i, 1) : Number(original) + (c.cmp.startsWith('>') ? -3 : 3)
    push('filter', [i, filters[i]])
    filters[i] = original
    push('filter', [i, original])
  }
  // Change a failing observation to a match. Change one matching row's
  // result if any. Remove that match. Never lose other stored observations.
  const update = (rows[1] = [...rows[1]])
  update[0] = probe(q, 0, 0)
  push('edit', [1, update])
  if (q.target) {
    const data = (rows[0] = [...rows[0]])
    data[data.length - 1] = q.op === 'list' ? 'Revised' : 107
    push('edit', [0, data])
  }
  rows.splice(1, 1)
  push('remove', [1])
  return steps
}

export function controls(q, view, ko = false) {
  const field = (target, kind) => {
    const matches = view.filter((v) => v.kind === kind && name(v.label) === name(target))
    if (matches.length !== 1) throw Error('Missing or ambiguous ' + target)
    return matches[0]
  }
  const variable = (column, type) => field((ko ? '입력 ' : 'Row ') + column, type).label
  const row = q.where.map((p) => variable(p.column, number(p.value) ? 'num' : 'text'))
  if (q.target) row.push(variable(q.target, q.op === 'list' ? 'text' : 'num'))
  const filters = q.where.map(({ column, value, cmp }) => {
    const labels = ko
      ? { '=': '일치', '>': '초과', '<': '미만', '>=': '이상', '<=': '이하' }
      : { '=': 'Equal', '>': 'Above', '<': 'Below', '>=': 'Min', '<=': 'Max' }
    const node = field(labels[cmp] + ' ' + column, number(value) ? 'num' : 'text')
    if (number(value) ? node.value !== Number(value) : literal(node.value) !== literal(value))
      throw Error('Initial predicate')
    return node.label
  })
  if (
    view.filter((v) => v.kind === 'text' || v.kind === 'num').length !==
    filters.length + row.length
  )
    throw Error('Extra fields')
  return { row, filters }
}

const equal = (a, b) =>
  typeof b === 'number'
    ? typeof a === 'number' &&
      Number.isFinite(a) &&
      Math.abs(a - b) <= 1e-8 * Math.max(1, Math.abs(b))
    : JSON.stringify(a) === JSON.stringify(b)

export function check(q, source, ko = false) {
  let passed = 0
  try {
    const m = createMachine(source)
    const { row, filters } = controls(q, m.view, ko)
    const ok = (value) => {
      if (!value) throw Error('Unavailable action')
    }
    for (const { action, args, answer, length } of probes(q)) {
      const [a, b] = args
      if (action === 'edit' || action === 'remove') ok(m.press(ko ? '전체 기록' : 'Records', a))
      if (action === 'filter') ok(m.set(filters[a], b))
      if (action === 'remove') ok(m.press(ko ? '선택한 기록 삭제' : 'Remove'))
      if (action === 'add' || action === 'edit') {
        const values = action === 'add' ? a : b
        for (const [i, id] of row.entries()) ok(m.set(id, values[i]))
        ok(m.press(action === 'add' ? (ko ? '기록' : 'Add') : ko ? '수정 저장' : 'Save'))
      }
      const shown = m.view.filter((v) => v.kind === 'table' || v.kind === 'show')
      if (shown.length !== 1 || !equal(shown[0].value, answer)) return { reason: 'answer', passed }
      if (m.view.find((v) => v.kind === 'list')?.value.length !== length)
        return { reason: 'history', passed }
      passed++
    }
    return { reason: null, passed }
  } catch {
    return { reason: 'interaction', passed }
  }
}
