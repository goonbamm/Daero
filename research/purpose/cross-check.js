// Test only public VM operations and observable results. No parsing generated
// source to infer the answer. The same actions can be repeated in Chromium.
import { createMachine } from '../../public/index.js'
import { shape } from './structure.js'

const insist = (ok, why) => {
  if (!ok) throw new Error(why)
}
const aggregates = {
  평균: (values) => values.reduce((a, b) => a + b, 0) / values.length,
  합계: (values) => values.reduce((a, b) => a + b, 0),
  최댓값: (values) => Math.max(...values),
  최솟값: (values) => Math.min(...values),
}
const limits = {
  이상: (v, t) => v >= t,
  이하: (v, t) => v <= t,
  미만: (v, t) => v < t,
  초과: (v, t) => v > t,
}

function backsolve(op, v, j) {
  // Construct inputs for known answers algebraically. Vary sign, factors
  // and denominators. The mean of ratios will differ from a pooled ratio.
  const d = (j % 3) + 2
  switch (op) {
    case 'ratio':
      return [d, v * d]
    case 'absolute':
      return j % 2 ? [d, d + v] : [d + v, d]
    case 'net':
      return [d + v, d]
    case 'product':
      return [d, v / d]
    case 'perUnit':
      return [v * d + 5, 5, d]
    default:
      throw new Error('unexpected expression')
  }
}

export function* operations(g, threshold) {
  const { op, keys, daily, operands, reducer, high } = g
  const hosts =
    keys.length === 1
      ? [['산호'], ['자홍'], ['솔빛']]
      : [
          ['해솔', '산호'],
          ['해솔', '자홍'],
          ['나루', '산호'],
        ]
  const history = hosts.map(() => [])
  function* enter(i, v, day, accepted = true) {
    const index = history[i].length
    const fields = [...keys, ...operands]
    const values = [...hosts[i], ...backsolve(op, v, index)]
    if (accepted) history[i].push(v)
    yield {
      input: Object.fromEntries(fields.map((k, j) => [k, values[j]])),
      date: daily ? '2032-03-0' + day : null,
      accepted,
    }
  }
  function* inspect(t) {
    const wanted = hosts
      .map((group, i) => [...group, aggregates[reducer](history[i])])
      .filter((row) => limits[g.limit](row.at(-1), t))
      .sort((a, b) => (high ? -1 : 1) * (a.at(-1) - b.at(-1)))
    yield { threshold: t, wanted }
  }
  const all = ['이상', '초과'].includes(g.limit) ? 0 : 150
  yield* enter(0, 6, 1)
  if (daily) yield* enter(0, 53, 1, false)
  yield* enter(2, 8, 1)
  yield* enter(1, 10, 1)
  yield* enter(2, 1, 2)
  yield* enter(1, 9, 2)
  yield* enter(0, 18, 2)
  yield* enter(0, 12, 3)
  yield* inspect(threshold)
  yield* inspect(all)
  const boundary = history.map(aggregates[reducer]).sort((a, b) => a - b)[1]
  yield* inspect(boundary)
  // Exercise both an initially hidden group and an editable boundary.
  yield* inspect(all === 0 ? 150 : 0)
  yield* enter(2, 42, 3)
  yield* inspect(all)
  yield* inspect(boundary)
  yield* inspect(threshold)
}

export function checkRows(g, actual, wanted) {
  insist(Array.isArray(actual) && actual.length === wanted.length, 'filtered row count')
  for (const [i, row] of wanted.entries()) {
    const keys = row.slice(0, -1)
    insist(
      keys.every((label) => actual[i].includes(label)),
      'group or sort'
    )
    const values = actual[i].filter((v) => !keys.includes(v))
    insist(values.length === 1 && Math.abs(Number(values[0]) - row.at(-1)) < 0.00001, 'amount')
  }
}

export function crossed(g, source, reference) {
  const id = g.id
  if (!source) return { id, error: 'no program' }
  try {
    const machine = createMachine(source)
    const inputs = machine.view.filter((v) =>
      ['text', 'num', 'slider', 'choice', 'check', 'time', 'date'].includes(v.kind)
    )
    const find = (name) => inputs.find((v) => v.label === name)
    insist(
      g.keys.every((k) => find(k)?.kind === 'text' && !find(k)?.format),
      'grouping fields'
    )
    insist(
      g.operands.every((k) => find(k)?.kind === 'num'),
      'metric fields'
    )
    const floors = inputs.filter((v) => v.kind === 'num' && !g.operands.includes(v.label))
    insist(floors.length === 1, 'editable boundary')
    const cap = floors[0]
    insist(cap.value === g.threshold, 'initial boundary')
    const days = inputs.filter((v) => v.format === 'date')
    insist(days.length === Number(g.daily), 'day control')
    insist(inputs.length === g.keys.length + g.operands.length + days.length + 1, 'extra fields')
    const actions = () => machine.view.filter((v) => v.kind === 'button')
    const button = actions().find((v) => /추가|입력|등록|기록|저장/.test(v.label))
    insist(button, 'write action')
    const trace = []
    for (const action of operations(g, g.threshold)) {
      if (action.input) {
        const fields = { ...action.input }
        if (action.date) fields[days[0].label] = action.date
        for (const [name, value] of Object.entries(fields)) machine.set(name, value)
        const ok = machine.press(button.id)
        insist(ok === action.accepted, ok ? 'accepted duplicate' : 'missing write')
        trace.push({ fields, button: button.label, ok })
      } else {
        machine.set(cap.label, action.threshold)
        const tables = machine.view.filter((v) => v.kind === 'table')
        insist(tables.length === 1, 'missing or ambiguous result table')
        checkRows(g, tables[0].value, action.wanted)
        trace.push({ cap: cap.label, threshold: action.threshold, rows: action.wanted })
      }
    }
    const structure = shape(source)
    insist(structure, 'missing structure')
    return { id, trace, structure, novel: !reference.has(structure) }
  } catch (error) {
    return { id, error: error.message.slice(0, 140) }
  }
}
