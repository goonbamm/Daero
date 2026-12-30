// An isolated black-box run. The caller supplies the intended behavior;
// this module reads neither the compiler's expressions nor hidden VM state.
// Passing certifies only the exercised examples, not interpretation of text.
import { createMachine } from '../../public/program.js'

const arithmetic = {
  x: (a) => a,
  add: (a, b) => a + b,
  sub: (a, b) => a - b,
  mul: (a, b) => a * b,
  div: (a, b) => a / b,
}
const predicates = {
  any: () => true,
  ge: (a, b) => a >= b,
  gt: (a, b) => a > b,
  le: (a, b) => a <= b,
  lt: (a, b) => a < b,
}
const sum = (xs) => xs.reduce((a, b) => a + b, 0)
const aggregate = {
  sum,
  count: (xs) => xs.length,
  mean: (xs) => sum(xs) / xs.length,
  high: (xs) => Math.max(...xs),
  low: (xs) => Math.min(...xs),
}

function accepts(p) {
  const list = p.reduce === 'raw' || p.reduce === 'distinct'
  return (
    p.mode === 'record' &&
    Object.hasOwn(arithmetic, p.map) &&
    Object.hasOwn(predicates, p.where) &&
    (list || Object.hasOwn(aggregate, p.reduce)) &&
    ['yes', 'no'].includes(p.key) &&
    ['yes', 'no'].includes(p.group) &&
    ['yes', 'negative', 'no'].includes(p.flag) &&
    ['append', 'upsert'].includes(p.write) &&
    (p.where === 'any' || Number.isFinite(p.limit)) &&
    (p.window === 'all' ||
      (p.window === 'last' &&
        p.write === 'append' &&
        Number.isInteger(p.n) &&
        p.n >= 1 &&
        p.n <= 6)) &&
    (p.key === 'yes' || !(list || p.group === 'yes' || p.write === 'upsert')) &&
    !(list && p.group === 'yes') &&
    !((list || p.reduce === 'count') && p.where === 'any' && p.map !== 'x')
  )
}

function inputTypes(p) {
  const types = []
  if (p.key === 'yes') types.push('text')
  if (p.where !== 'any' || !['raw', 'distinct', 'count'].includes(p.reduce)) types.push('num')
  if (p.map !== 'x') types.push('num')
  if (p.flag !== 'no') types.push('check')
  return types
}

// Start outside the interval, then exercise equality and both sides. One inside
// point reverses the checkbox. Repeated keys reveal overwrite vs append.
function challenge(p, i, types) {
  const key = ['봄', '가을', '봄', '가을', '봄', '봄', '여름', '겨울'][i]
  const matched = p.flag === 'yes'
  const flag = i === 3 ? !matched : matched
  let a = [8, 15, 3, 7, 13, 6, 5][i],
    b = [3, 2, 7, 5, 2, 4, 1, 2][i]
  if (p.where !== 'any') {
    const sign = p.where === 'le' || p.where === 'lt' ? -1 : 1
    const target = p.limit + sign * [0, 5, -2, 1, 7, 2, 8, p.limit === 3 * sign ? -4 : -3][i]
    // Powers of two allow exact equality even for fractional limits.
    if (p.map === 'div') {
      b = 2
      a = target * 2
    } else if (p.map === 'mul') {
      b = i === 0 ? 1 : 2
      a = target / b
    } else if (p.map === 'add') {
      b = i === 0 ? 0 : b
      a = target - b
    } else if (p.map === 'sub') {
      b = i === 0 ? 0 : b
      a = target + b
    } else a = target
  }
  const values = []
  if (p.key === 'yes') values.push(key)
  if (types.includes('num')) values.push(a)
  if (p.map !== 'x') values.push(b)
  if (p.flag !== 'no') values.push(flag)
  return { key, flag, value: arithmetic[p.map](a, b), values }
}

function project(p, history) {
  const range = p.window === 'last' ? history.slice(-p.n) : history
  const passing = range.filter(
    (row) =>
      (p.flag === 'no' || row.flag === (p.flag === 'yes')) &&
      predicates[p.where](row.value, p.limit)
  )
  if (p.reduce === 'raw') return passing.map((r) => r.key)
  if (p.reduce === 'distinct') return [...new Set(passing.map((r) => r.key))]
  const reduce = aggregate[p.reduce]
  if (p.group === 'no') return passing.length ? reduce(passing.map((r) => r.value)) : 0
  const groups = new Map()
  for (const { key, value } of passing) {
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(value)
  }
  return Array.from(groups, ([k, values]) => [k, reduce(values)])
}

function same(a, b) {
  if (a === b) return true
  if (typeof a === 'number' && typeof b === 'number')
    return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 1e-8 + Math.abs(a) * 1e-12
  return (
    Array.isArray(a) &&
    Array.isArray(b) &&
    a.length === b.length &&
    a.every((x, i) => same(x, b[i]))
  )
}

const input = new Set(['num', 'text', 'check', 'slider', 'choice'])
export function probe(specs, p) {
  let steps = 0,
    row = []
  const result = (reason, extra) => ({ ok: reason === 'pass', reason, steps, ...extra })
  try {
    if (!Array.isArray(specs) || specs.length !== 1 || specs[0]?.type !== 'program')
      return result('program')
    const step = p?.mode === 'step'
    if (
      !p ||
      (step
        ? !(p.step > 0 && Number.isFinite(p.step)) ||
          (p.goal != null && !(Number.isFinite(p.goal) && p.goal > 0))
        : !accepts(p))
    )
      return result('unsupported')
    if (/\b(?:random|pick|shuffle)\s*\(/.test(specs[0].source)) return result('nondeterministic')
    const app = createMachine(specs[0].source)
    const fields = app.view.filter((v) => input.has(v.kind))
    const buttons = app.view.filter((v) => v.kind === 'button')
    const types = step ? [] : inputTypes(p)
    if (fields.length !== types.length || fields.some((v, i) => (v.format || v.kind) !== types[i]))
      return result('inputs', { expected: types, actual: fields.map((v) => v.format || v.kind) })
    if (buttons.length !== (step ? 2 : 1)) return result('controls')
    const kind = step
      ? 'show'
      : ['distinct', 'raw'].includes(p.reduce)
        ? 'list'
        : p.group === 'yes'
          ? 'table'
          : 'show'
    const readouts = app.view.filter(
      (v) => !v.interactive && ['list', 'table', 'show'].includes(v.kind)
    )
    if (!readouts.length || readouts[0].kind !== kind || (!step && readouts.length !== 1))
      return result('output')
    const id = readouts[0].id
    const meter = step && app.view.find((v) => v.kind === 'meter')
    if (step && p.goal > 0 && !meter) return result('goal')
    function check(expected, phase) {
      steps++
      const actual = app.view[id].value
      if (!same(expected, actual)) return result(phase, { expected, actual, row })
      if (meter && p.goal > 0) {
        const fraction = Math.min(expected / p.goal, 1)
        if (!same(fraction, app.view[meter.id].value))
          return result('goal', { expected: fraction, actual: app.view[meter.id].value, row })
      }
    }
    const history = []
    let previous = step ? 0 : project(p, history)
    const start = check(previous, 'initial')
    if (start) return start
    if (step && app.view[buttons[1].id].enabled !== false) {
      if (!app.press(buttons[1].id)) return result('control')
      const underflow = check(0, 'underflow')
      if (underflow) return underflow
    }
    // Strict comparisons may admit only one value per group when the
    // checkbox is also used. Force a second passing value for a repeated key.
    const needRepeat = p.where !== 'any' && (p.group === 'yes' || p.key === 'yes')
    const count = step ? 4 : Math.max(needRepeat ? 6 : 5, p.window === 'last' ? p.n + 1 : 0)
    // A valid first minimum/maximum can hide a missing filter forever.
    for (let i = !step && p.where !== 'any' ? -1 : 0; i < count; i++) {
      let expected
      const button = buttons[step && i === 3 ? 1 : 0].id
      if (step) {
        row = [i === 3 ? '-' : '+']
        expected = p.step * [1, 2, 3, 2][i]
      } else {
        const item = challenge(p, i < 0 ? 7 : i, types)
        row = item.values
        const index = p.write === 'upsert' ? history.findIndex((v) => v.key === item.key) : -1
        if (index < 0) history.push(item)
        else history[index] = item
        expected = project(p, history)
        for (let j = 0; j < fields.length; j++)
          if (!app.set(fields[j].label, row[j])) return result('input', { row })
      }
      if (!app.press(button)) return result('control', { row })
      const issue = check(expected, 'value')
      if (issue) return issue
      if (i === count - 1) {
        if (!app.undo()) return result('undo', { row })
        const undo = check(previous, 'undo')
        if (undo) return undo
        if (!app.press(button)) return result('replay', { row })
        const replay = check(expected, 'replay')
        if (replay) return replay
      }
      previous = expected
    }
    return result('pass')
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof RangeError || error instanceof TypeError)
      return result('vm', { row })
    throw error
  }
}
