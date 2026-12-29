// Semantic judge for controlled development contrasts. It observes the public
// inputs, rendered lists/tables/scalars and actions, never the predicted edges.
import { createMachine } from '../../../public/program.js'
import { isDeepStrictEqual as equal } from 'node:util'

function requireResult(ok, error) {
  if (!ok) throw new Error(error)
}
function sameRows(a, b) {
  const order = (xs) => xs.map((s) => JSON.stringify(s)).sort()
  return Array.isArray(a) && equal(order(a), order(b))
}
function one(views, k) {
  const items = views.filter((v) => v.kind === k)
  requireResult(items.length === 1, 'expected one ' + k)
  return items[0]
}
function outputs(m) {
  const views = m.view.filter((v) => !v.interactive)
  return {
    scalar: (n) =>
      requireResult(
        views.filter((v) => v.kind === 'show').length === 1 && one(views, 'show').value === n,
        'scalar'
      ),
    list: (xs) => requireResult(sameRows(one(views, 'list').value, xs), 'list'),
    table: (xs) => requireResult(sameRows(one(views, 'table').value, xs), 'table'),
  }
}
function action(m, b) {
  const before = m.view
  requireResult(m.press(b), 'disabled')
  const after = m.view
  requireResult(m.undo() && equal(m.view, before), 'undo')
  requireResult(m.press(b) && equal(m.view, after), 'replay')
}
const namePool = ['자두', '파랑', '산호', '사월', '오후', '주황', '마음', '새벽']
function execute(m, { axis, unit, threshold: t, side, original = false, minimal = false }) {
  const second = side === 'b'
  const store = one(m.view, 'button').label
  const columns = m.view.filter((v) => v.kind === 'text' && !v.format)
  const key = columns[0]?.label
  const nums = m.view.filter((v) => v.kind === 'num')
  const get = (k) => m.view.filter((v) => v.format === k)
  const named = ['write', 'scope', 'rank', 'order', 'due'].includes(axis)
  // Additional product diagnostic. A quantity-only request may succeed
  // functionally even if the planner asks for an unnecessary mandatory name.
  const fillName = key && (named || !minimal)
  let checks = 0
  requireResult(columns.length <= 1, 'ambiguous key')
  if (axis === 'due') {
    const ds = get('date')
    const basis = ds.find((v) => /기준|조회|오늘/.test(v.label))
    const event = ds.find((v) => v !== basis)
    requireResult(key && ds.length === 2 && basis && event, 'date inputs')
    const days = ['2028-02-28', '2028-02-29', '2028-03-01', '2028-03-02']
    m.set(basis.label, days[1])
    for (const [i, day] of days.entries()) {
      m.set(key, namePool[i])
      m.set(event.label, day)
      action(m, store)
      outputs(m).list(namePool.slice(0, Math.min(i + 1, second ? 2 : 1)))
      checks++
    }
    for (const i of [0, 3, 2]) {
      m.set(basis.label, days[i])
      outputs(m).list(namePool.slice(0, i + Number(second)))
      checks++
    }
  } else if (axis === 'clock') {
    const times = get('time')
    requireResult(times.length === 2 && nums.length === Number(second), 'time inputs')
    const intervals = [
      ['22:25', '01:15', 18, 170],
      ['02:03', '03:03', 20, 60],
      ['23:59', '00:02', 1, 3],
      ['08:09', '12:14', 6, 245],
    ]
    let total = 0
    for (const [start, end, rest, gross] of intervals) {
      if (fillName) m.set(key, namePool[checks % 2])
      m.set(times[0].label, start)
      m.set(times[1].label, end)
      if (second) m.set(nums[0].label, rest)
      action(m, store)
      total += gross - (second ? rest : 0)
      outputs(m).scalar(total)
      checks++
    }
  } else {
    requireResult(
      nums.length === 1 && nums[0].label.replace(/[ _]/g, '').includes(unit),
      'quantity'
    )
    if (['write', 'scope', 'rank', 'order'].includes(axis)) requireResult(key, 'missing key')
    const values =
      axis === 'rank'
        ? [
            [0, 7],
            [1, 7],
            [2, 3],
            [3, 3],
            [0, 2],
            [1, 2],
            [2, 1],
          ]
        : t != null
          ? [
              ...(original
                ? []
                : [
                    [5, 2],
                    [6, 1],
                  ]),
              [0, t - 2],
              [1, t],
              [0, 2],
              [2, t + 3],
              [3, t - 1],
              [3, 2],
              [4, 1],
              [1, t + 1],
              ...(original
                ? []
                : [
                    [2, t + 6],
                    [2, t - 1],
                  ]),
              ...(original || !['무게', '거리'].includes(unit)
                ? []
                : [
                    [7, t + 0.25],
                    [7, t - 0.25],
                  ]),
            ]
          : [
              [0, 4],
              [1, 15],
              [0, 8],
              [2, 7],
              [1, 9],
              [0, 8],
            ]
    const rows = []
    for (const [i, n] of values) {
      if (fillName) m.set(key, namePool[i])
      m.set(nums[0].label, n)
      action(m, store)
      const result = outputs(m)
      rows.push([namePool[i], n])
      const sum = (pairs) => pairs.reduce((z, [, v]) => z + v, 0)
      const groups = new Map()
      for (const [k, v] of rows) {
        if (axis === 'order' && !second && v < t) continue
        groups.set(k, (groups.get(k) ?? 0) + v)
      }
      if (axis === 'write') {
        result.scalar(sum(second ? [...new Map(rows)] : rows))
      } else if (axis === 'scope') {
        if (second) result.table([...groups])
        else result.scalar(sum(rows))
      } else if (axis === 'bound') {
        result.scalar(rows.filter(([, v]) => (second ? v > t : v >= t)).length)
      } else if (axis === 'cap') {
        result.scalar(
          second ? Math.min(t, sum(rows)) : rows.reduce((z, [, v]) => z + Math.min(t, v), 0)
        )
      } else if (axis === 'order') {
        result.table([...groups].filter(([, n]) => !second || n >= t))
      } else if (axis === 'rank') {
        const chosen = (second ? Math.min : Math.max)(...groups.values())
        result.list([...groups].filter(([, n]) => n === chosen).map(([k]) => k))
        result.table([...groups])
      } else throw Error('invalid axis')
      checks++
    }
  }
  return checks
}
export function challenge(source, truth) {
  if (!source) return { pass: false, reason: 'abstain' }
  try {
    const checks = execute(createMachine(source), truth)
    requireResult(checks >= 4, 'too few checks')
    return { pass: true, checks }
  } catch (e) {
    return { pass: false, reason: e.message }
  }
}
