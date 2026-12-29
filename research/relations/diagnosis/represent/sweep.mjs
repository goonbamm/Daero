// Out-of-example checks for four hand-authored programs. This is a test of
// particular implementations, never a planner metric. No training or reranking.
import assert from 'node:assert/strict'
import { createMachine } from '../../../../public/program.js'
import { cases } from './check.mjs'
const sources = new Map(cases().map((t) => [t.id, t.source]))
const app = (id) => createMachine(sources.get(id))
const value = (m, name) => m.view.find((p) => p.label === name).value

function times() {
  const m = app('A07')
  const tz = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
  const days = { Sun: '일', Mon: '월', Tue: '화', Wed: '수', Thu: '목', Fri: '금', Sat: '토' }
  let regular = 0,
    sundays = 0
  for (let ms = Date.UTC(2007, 0, 1); ms < Date.UTC(2100, 0, 1); ms += 86400000) {
    const date = new Date(ms),
      day = date.toISOString().slice(0, 10)
    m.set('서울_날짜', day)
    const probe = (time) => {
      m.set('서울_시각', time)
      const p = Object.fromEntries(
        tz.formatToParts(new Date(day + 'T' + time + ':00+09:00')).map((x) => [x.type, x.value])
      )
      assert.equal(
        value(m, '뉴욕'),
        p.year +
          '-' +
          p.month +
          '-' +
          p.day +
          ' ' +
          days[p.weekday] +
          '요일 ' +
          p.hour +
          ':' +
          p.minute,
        day + ' ' + time
      )
    }
    probe('09:00')
    regular++
    if (date.getUTCDay() === 0 && [2, 10].includes(date.getUTCMonth())) {
      for (const minute of ['14:59', '15:00', '15:59', '16:00']) probe(minute)
      sundays++
    }
  }
  return { regular, sundays, checks: regular + sundays * 4 }
}
function pairTest() {
  // Independently compute the maximum number of allowed pairs for each
  // possible set of forbidden edges with a subset recurrence. Validate the
  // actual returned partition as well as the infeasible case.
  const result = {}
  for (let n = 2; n <= 6; n++) {
    const m = app('A12')
    const roster = [...'산강물숲별달'].slice(0, n)
    m.set('명단', roster.join('\n'))
    const edges = roster.flatMap((_, i) => roster.slice(0, i).map((_, j) => [i, j]))
    const tests = 1 << edges.length
    let infeasible = 0
    for (let mask = 0; mask < tests; mask++) {
      const denied = edges.filter((_, i) => mask & (1 << i))
      const disallowed = new Set(
        denied.flatMap(([a, b]) => [roster[a] + roster[b], roster[b] + roster[a]])
      )
      m.set('피할_짝', denied.map(([i, j]) => roster[i] + ',' + roster[j]).join('\n'))
      const sizes = new Int8Array(1 << n)
      for (let set = 1; set < sizes.length; set++) {
        const a = 31 - Math.clz32(set)
        const rest = set ^ (1 << a)
        sizes[set] = sizes[rest]
        for (let b = 0; b < a; b++) {
          if (rest & (1 << b) && !disallowed.has(roster[a] + roster[b]))
            sizes[set] = Math.max(sizes[set], 1 + sizes[rest ^ (1 << b)])
        }
      }
      const displayed = value(m, '편성')
      if (sizes.at(-1) < Math.floor(n / 2)) {
        assert.equal(displayed, '가능한 짝이 없습니다')
        infeasible++
      } else {
        const groups = displayed
          .split(' · ')
          .map((s) => (s.endsWith(' 혼자') ? [s[0]] : s.split(' + ')))
        assert.equal(groups.filter((g) => g.length === 1).length, n % 2)
        assert.deepEqual(groups.flat().sort(), roster.slice().sort())
        for (const group of groups) assert(group.length <= 2 && !disallowed.has(group.join('')))
      }
    }
    result[n] = { tests, infeasible }
  }
  return result
}
function board() {
  const m = app('A06'),
    seen = new Set()
  const stats = { boards: 0, finals: 0, actions: 0, unchanged: 0 }
  function visit(state, person) {
    const id = state.join('')
    if (seen.has(id)) return
    seen.add(id)
    stats.boards++
    // Win detection by walking from each occupied cell in four directions.
    let winner
    for (let i = 0; i < 9; i++)
      if (state[i] !== '·')
        for (const [dr, dc] of [
          [0, 1],
          [1, 0],
          [1, 1],
          [1, -1],
        ]) {
          const r = Math.floor(i / 3) + 2 * dr,
            c = (i % 3) + 2 * dc
          if (
            r <= 2 &&
            c >= 0 &&
            c <= 2 &&
            state[i] === state[i + 3 * dr + dc] &&
            state[i] === state[r * 3 + c]
          )
            winner = state[i]
        }
    const done = winner || !state.includes('·')
    if (done) stats.finals++
    assert.equal(value(m, '진행'), winner ? winner + ' 승리' : done ? '무승부' : person + ' 차례')
    for (let i = 0; i < 9; i++) {
      const next = state.slice()
      if (!done && next[i] === '·') next[i] = person
      else stats.unchanged++
      assert(m.press('게임판', i))
      stats.actions++
      assert.deepEqual(value(m, '게임판'), next)
      visit(next, person === '○' ? '×' : '○')
      assert(m.undo())
      assert.deepEqual(value(m, '게임판'), state)
    }
  }
  visit(Array(9).fill('·'), '○')
  assert.equal(stats.boards, 5478)
  return stats
}
function stones() {
  const m = app('B09'),
    seen = new Set()
  const stats = { states: 0, legal: 0, disabled: 0 }
  function visit(remaining, who) {
    const key = remaining + who
    if (seen.has(key)) return
    seen.add(key)
    stats.states++
    const other = who === '갑' ? '을' : '갑'
    const check = () => {
      assert.equal(value(m, '남은 돌'), remaining)
      assert.equal(value(m, '차례'), remaining ? who : '종료')
      assert.equal(value(m, '결과'), remaining ? '진행 중' : who + ' 승리 · ' + other + ' 패배')
    }
    check()
    for (let take = 1; take <= 3; take++) {
      const legal = remaining >= take
      assert.equal(m.press(take + '개 가져가기'), legal)
      if (legal) {
        stats.legal++
        visit(remaining - take, other)
        assert(m.undo())
      } else stats.disabled++
      check()
    }
  }
  visit(15, '갑')
  return stats
}
console.log(JSON.stringify({ A06: board(), A07: times(), A12: pairTest(), B09: stones() }, null, 2))
