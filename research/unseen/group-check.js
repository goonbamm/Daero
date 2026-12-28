// Reference calculations use plain JS. Never import a planner, compiler or VM here.
const normalize = (s) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s_·-]/gu, '')
const names = {
  sum: ['합계', '총합', '합', '총', '누적'],
  mean: ['평균'],
  min: ['최소', '최저', '최솟값', '최저값'],
  max: ['최대', '최고', '최댓값', '최고값'],
}
const distinct = (ids) => !ids.includes(-1) && new Set(ids).size === ids.length

function measurement(headers, { op, field }) {
  if (op === 'count')
    return headers.findIndex((label) => /(?:기록수|횟수|건수|개수|빈도)$/.test(label))
  const key = normalize(field)
  const i = headers.findIndex((h) => names[op].some((word) => h === word + key || h === key + word))
  // One older renderer shows the operation in a separate selector. The
  // default must still produce the requested statistic at every step.
  return i < 0 ? headers.indexOf(key) : i
}

// For A B B A B A A A B, each column produces distinct ranking changes
// across sum, mean, min, max and count. A different measurement or direction
// cannot reproduce every ordering. These are synthetic entries, not goals.
const probes = [
  [72, 45, 56, 40, 78, 70, 10, 42, 58],
  [28, 10, 76, 54, 48, 55, 38, 8, 66],
  [17, 30, 7, 34, 65, 45, 43, 4, 46],
]

export function groupPlan({ request, by, metrics, order }, screen) {
  const label = (s) => typeof s === 'string' && normalize(s)
  if (
    !Array.isArray(by) ||
    !by.length ||
    !by.every(label) ||
    new Set(by.map(normalize)).size !== by.length ||
    !Array.isArray(metrics) ||
    !metrics.length ||
    metrics.some((m) => !m) ||
    !metrics.every(({ op, field }) =>
      op === 'count' ? field === null : Object.hasOwn(names, op) && label(field)
    ) ||
    (order &&
      (!Number.isInteger(order.metric) ||
        !metrics[order.metric] ||
        !['asc', 'desc'].includes(order.direction)))
  )
    return { reason: 'reference' }
  if (
    screen?.text !== request ||
    screen.message ||
    screen.route === '이전 질문의 결과' ||
    !screen.headers.length
  )
    return { reason: 'no group table' }
  const keys = by.map(normalize)
  const fields = [...new Set(metrics.filter((m) => m.field).map((m) => normalize(m.field)))]
  const inputs = [...keys, ...fields].map((name, i) =>
    screen.fields.findIndex(
      (f) =>
        f.visible && normalize(f.label) === name && f.type === (i < keys.length ? 'text' : 'number')
    )
  )
  if (!distinct(inputs)) return { reason: 'inputs' }
  const button = screen.buttons.findIndex((s) => /(?:추가|기록|등록|^Add|^Record)$/.test(s))
  if (button < 0) return { reason: 'action' }
  const headers = screen.headers.map(normalize)
  const cols = [
    ...keys.map((k) => headers.indexOf(k)),
    ...metrics.map((m) => measurement(headers, m)),
  ]
  if (!distinct(cols)) return { reason: 'result labels' }
  const make = (variant, step) => [
    ...keys.map((_, i) => (i === variant ? '나' : '가') + (i + 1)),
    ...fields.map((_, i) => probes[i % probes.length][step] + 80 * Math.floor(i / probes.length)),
  ]
  const entries = Array.from('ABBABAAAB', (letter, step) => make(letter === 'B' ? 0 : -1, step))
  // Vary each additional key alone to detect grouping on only a subset.
  for (let i = 1; i < keys.length; i++) entries.push(make(i, 0), make(i, 2))
  return { inputs, button, entries, cols, fields }
}

function aggregate(values, op) {
  if (op === 'count') return values.length
  if (op === 'min') return Math.min(...values)
  if (op === 'max') return Math.max(...values)
  const sum = values.reduce((a, b) => a + b, 0)
  return op === 'mean' ? sum / values.length : sum
}

export function gradeGroup(goal, { screen, trace, errors }) {
  let passed = 0
  const fail = (reason) => ({ reason, passed, firstEffect: null })
  if (errors.length) return fail('runtime')
  const { entries, cols, fields, reason } = groupPlan(goal, screen)
  if (reason) return fail(reason)
  const { by, metrics, order } = goal
  const width = by.length
  const key = (row) => JSON.stringify(row.slice(0, width))
  const groups = new Map()
  for (const entry of entries) {
    const step = trace[passed]
    if (!step?.rows) return fail('record disabled')
    if (!groups.has(key(entry))) groups.set(key(entry), [])
    groups.get(key(entry)).push(entry.slice(width))
    const unseen = new Set(groups.keys())
    let last
    for (const row of step.rows) {
      const projected = cols.map((i) => row[i])
      const id = key(projected)
      if (!unseen.delete(id)) return fail('unexpected group')
      const records = groups.get(id)
      for (const [j, { op, field }] of metrics.entries()) {
        const data =
          op === 'count' ? records : records.map((r) => r[fields.indexOf(normalize(field))])
        const expected = aggregate(data, op)
        const actual = projected[width + j]?.replaceAll(',', '')
        if (
          !actual ||
          !Number.isFinite(Number(actual)) ||
          Math.abs(Number(actual) - expected) > 1e-7
        )
          return fail('statistic')
        if (order?.metric === j) {
          if (order.direction === 'asc' ? last > expected : last < expected) return fail('ranking')
          last = expected
        }
      }
    }
    if (unseen.size) return fail('missing group')
    passed++
  }
  return { reason: null, passed, firstEffect: trace[0].ms }
}
