// A single script drives both Chromium and the offline, stateless trace check.
// All selectors describe the meaning of a control, never the program source.
import { calculation, journal, comparison } from './measures.js'
import { schedule, management, decision } from './changes.js'
import { unframed } from './unframed.js'
import { ratios } from './ratio-check.js'

const tests = {
  arithmetic: calculation,
  journal,
  comparison,
  schedule,
  management,
  decision,
  unframed,
  ratios,
}
export const clean = (s) =>
  String(s)
    .normalize()
    .replace(/[,_·\s]/g, '')
export const close = (a, b) =>
  Number.isFinite(a) && Math.abs(a - b) < Math.max(0.006, Math.abs(b) * 0.002)
const number = (s) => (clean(s) === '' ? NaN : Number(clean(s)))
export const includes = (row, value) =>
  row.some((s) =>
    typeof value === 'number'
      ? (s.replaceAll(',', '').match(/-?\d+(?:\.\d+)?/g) ?? []).some((n) => close(Number(n), value))
      : clean(s).includes(clean(value))
  )
export const same = (x, y) => JSON.stringify(x) === JSON.stringify(y)
export function insist(ok, why) {
  if (!ok) throw Error(why)
}

export function retained(before, after) {
  if (!before || !after) return false
  // Compare row order within each group. A changed sort order can reverse an answer.
  // Extra views are allowed when the previously exercised surface stays intact.
  for (const k of ['fields', 'actions', 'outputs', 'groups', 'alerts']) {
    const unused = [...after[k]]
    for (const value of before[k]) {
      const i = unused.findIndex((v) => same(v, value))
      if (i < 0) return false
      unused.splice(i, 1)
    }
  }
  return true
}

export function exercise({ group, task }, initial, send) {
  insist(Object.hasOwn(tests, group), 'Unknown study')
  return drive((d) => tests[group](task, d), initial, send)
}

export function drive(inspect, initial, send) {
  let screen = initial
  const act = (...command) => {
    screen = send(command)
    insist(
      !screen.alerts.some((s) => /계산 범위|초기값으로 표시|calculation limits/.test(s)),
      'Error on screen'
    )
  }
  const fields = (type) =>
    screen.fields.flatMap(([, k], i) => (type.split('|').includes(k) ? [i] : []))
  const field = (type, match, unique = false, skip = []) => {
    const ids = fields(type).filter((i) => !skip.includes(i))
    const found = ids.filter((i) => match.test(clean(screen.fields[i][0])))
    const id = found.length === 1 ? found[0] : unique && ids.length === 1 ? ids[0] : null
    insist(id != null, 'Missing or ambiguous ' + type + ' ' + match)
    return id
  }
  const set = (id, value) => {
    const [label] = screen.fields[id] ?? []
    act('set', id, value)
    const [name, , result] = screen.fields[id] ?? []
    insist(name === label && String(result) === String(value), 'Input was not retained')
  }
  const findAction = (match) => screen.actions.findIndex(([s]) => match.test(clean(s)))
  const press = (match) => {
    const i = findAction(match)
    insist(i >= 0 && screen.actions[i][1], 'Missing or disabled ' + match)
    act('press', i)
  }
  const add =
    /추가|등록|기록|저장|넣기|입력|예약|배정|맡기|빌려주|대여|출석|전달|저축|지출|적립|입금|합류|참가|참여|납부|완료하기|보관/
  const slot = (key, match = /./) => {
    for (const [i, list] of screen.groups.entries()) {
      if (!list.action || !match.test(clean(list.name))) continue
      const j = list.rows.findIndex((r) => includes(r, key))
      if (j >= 0) return [i, j]
    }
    return null
  }
  const tap = (key, match) => {
    const cell = slot(key, match)
    insist(cell, 'Missing row action ' + key)
    act('row', ...cell)
  }
  const outputs = (label) => screen.outputs.filter(([s]) => label.test(clean(s)))
  const has = (label, expected) =>
    outputs(label).some(([, v]) =>
      typeof expected === 'number' ? close(number(v), expected) : includes([v], expected)
    )
  const row = (...values) =>
    screen.groups.some((g) => g.rows.some((r) => values.every((v) => includes(r, v))))
  const ordered = (keys, label = /./) =>
    screen.groups.some(
      (g) =>
        label.test(clean(g.name)) &&
        g.rows.length >= keys.length &&
        keys.every((k, i) => includes(g.rows[i], k))
    )
  function winner(name, others, value, label) {
    const shortest = outputs(label).some(
      ([, v]) => includes([v], name) && others.every((k) => !includes([v], k))
    )
    const sorted = screen.groups.some(
      (g) =>
        /순위|비교|순서|결과|현황|추천|점수|평균|순$|순으로|합계|누적|상위|후보|단가|회수|횟수|빈도/.test(
          clean(g.name + g.labels.join(''))
        ) &&
        g.rows.length === others.length + 1 &&
        includes(g.rows[0], name) &&
        includes(g.rows[0], value) &&
        others.every((k) => g.rows.slice(1).some((r) => includes(r, k)))
    )
    insist(shortest || sorted, 'Expected a unique winner ' + name)
    insist(
      row(name, value) ||
        has(
          /최|선두|합계|부담|평균|결과|횟수|기록|점수|가격|단가|비용|우승|추천|기준|시간|회수|빈도|수량|거리/,
          value
        ),
      'Wrong winning value'
    )
  }

  inspect({
    view: () => screen,
    field,
    fields,
    set,
    findAction,
    press,
    add,
    save: () => press(add),
    slot,
    tap,
    outputs,
    has,
    row,
    ordered,
    winner,
  })
}

export function replay(goal, trace) {
  let i = 0
  exercise(goal, trace[0], (command) => {
    const [expected, screen] = trace[++i]
    insist(same(expected, command), 'Command does not match the behavioral test')
    return screen
  })
  insist(i > 0 && i === trace.length - 1, 'Extra or missing interactions')
  return trace[i][1]
}
