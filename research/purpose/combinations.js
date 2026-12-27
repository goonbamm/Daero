// One controlled factorial experiment, separate from the speech gate.
// Change only one semantic property at a time. No prompt IDs enter the planner.
import { pathToFileURL } from 'node:url'
import { plan, createMachine } from '../../public/index.js'
import { drive, insist } from './exercise.js'
import { virtual } from './diagnose.js'
import { shape } from './structure.js'

const axes = [
  ['독립서점', '지출액', /지출|비용|금액|원/, '큰', '작은'],
  ['도예공방', '작업 시간', /분|시간/, '긴', '짧은'],
  ['탐방로', '걸은 거리', /거리|km|미터|킬로/, '긴', '짧은'],
  ['연습실', '연주 점수', /점|성적/, '높은', '낮은'],
]
export function combinations() {
  const goals = []
  for (const [entity, measure, unit, high, low] of axes)
    for (const average of [false, true])
      for (const maximum of [false, true]) {
        const request =
          '같은 날 같은 ' +
          entity +
          ' 기록이 중복되면 안 되는데 ' +
          entity +
          '별로 ' +
          measure +
          (average ? ' 평균이' : ' 합계가') +
          ' 가장 ' +
          (maximum ? high : low) +
          ' 곳이 궁금해'
        goals.push({ entity, measure, unit, maximum, average, request })
      }
  return goals
}

export function evaluate(goal, source) {
  if (!source) return { ok: false, why: 'No program' }
  const { unit, maximum, average } = goal
  try {
    const device = virtual(createMachine(source))
    // The controller uses the same field, action and winner checks as Chromium.
    const inspect = (d) => {
      const date = d.field('date', /날짜|일/, true)
      const place = d.field(
        'text',
        /장소|이름|항목|그룹|대상|지점|곳|지역|서점|공방|연습실|탐방로/,
        true
      )
      const metric = d.field('number', unit)
      const first = '솔방울',
        second = '구름꽃'
      const insert = (name, stamp, value, blocked = false) => {
        d.set(place, name)
        d.set(date, stamp)
        d.set(metric, value)
        if (blocked) {
          const id = d.findAction(d.add)
          insist(id >= 0 && !d.view().actions[id][1], 'Identical key and day was accepted')
        } else d.save()
      }
      insert(first, '2031-05-03', 10)
      insert(first, '2031-05-03', 65, true)
      insert(second, '2031-05-03', 14)
      insert(first, '2031-05-04', 8)
      const a = average ? 9 : 18
      insist(d.row(first, a) && d.row(second, 14), 'Wrong grouped values')
      const wins = maximum ? a > 14 : a < 14
      d.winner(
        wins ? first : second,
        [wins ? second : first],
        wins ? a : 14,
        /순위|추천|최|가장|상위|선두|결과|위$/
      )
    }
    drive(inspect, device.read(), device.send)
    return { ok: true }
  } catch (e) {
    return { ok: false, why: e.message }
  }
}

export function run() {
  return combinations().map((goal) => {
    const source = plan(goal.request)?.[0]?.source
    return { request: goal.request, ...evaluate(goal, source), structure: shape(source), source }
  })
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const rows = run()
  for (const r of rows) console.log(r.ok ? '✓' : r.why, r.request)
  console.log(
    rows.filter((r) => r.ok).length + '/' + rows.length,
    'controlled combinations, headless'
  )
}
