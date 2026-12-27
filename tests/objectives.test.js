import test from 'node:test'
import assert from 'node:assert/strict'
import { plan, createMachine } from '../public/index.js'
import { readObjectives, objectiveProgram } from '../public/objectives.js'

// Direct pairwise oracle. No generated expressions, sorting or scores.
function front(rows, axes, flags) {
  return rows.filter(
    (item) =>
      !rows.some((other) => {
        let better = false
        for (const [i, a] of axes.entries()) {
          if (!(flags & (1 << i))) continue
          const x = other[i + 1],
            y = item[i + 1]
          if (x === y) continue
          if (a.higher ? x < y : x > y) return false
          better = true
        }
        return better
      })
  )
}
function check(ok, why) {
  if (!ok) throw new Error(why)
}
function same(a, b) {
  check(JSON.stringify(a) === JSON.stringify(b), JSON.stringify({ a, b }))
}

test('only infer supported scalar comparisons, including unfamiliar labels', () => {
  for (const [goal, outline] of [
    ['집을 고르는데 월세는 낮고 면적은 넓었으면 좋겠어', '월세↓ 면적↑'],
    ['태양광 모듈을 고르는데 효율은 높고 발열은 낮고 무게는 가벼우면 좋겠어', '효율↑ 발열↓ 무게↓'],
    ['소음은 적고 폭은 작고 가격은 저렴하고 풍량은 컸으면 좋겠어', '소음↓ 폭↓ 가격↓ 풍량↑'],
    ['장비를 고르는데 무게는 가볍고 두께는 얇고 비용은 적으면 좋겠어', null],
    ['커피를 고를래. 가격은 싸고 향은 진하고 양은 많으면 좋겠어', null],
    ['양이 많고 가격은 싸면 좋겠지만 가격이 더 중요해', null],
    ['한 달에 50만원 이하로, 거리는 가깝고 면적은 넓었으면 좋겠어', null],
    ['거리는 가깝고 거리는 멀면 좋겠어', null],
    ['크기는 적당하고 가격은 싸고 소음은 적으면 좋겠어', null],
    ['무게는 가볍고 시간은 짧지 않았으면 좋겠어', null],
    ['수명은 길고 무게는 가볍고 가격은 낮고 밝기는 높고 소음은 적으면 좋겠어', null],
  ]) {
    const criteria = readObjectives(goal)
    same(criteria?.map((a) => a.name + (a.higher ? '↑' : '↓')).join(' ') ?? null, outline)
    if (criteria) assert.ok(plan(goal)?.[0]?.source.includes('let _strict'))
  }
  check(
    !objectiveProgram([
      { name: 'a\nbutton W', higher: false },
      { name: 'b', higher: true },
    ]),
    'field injection'
  )
})

test('compare all directions, masks, ties, duplicates, deletion and undo with a direct oracle', () => {
  let profiles = 0,
    reports = 0
  const names = ['투과율', '잔진동', '인장강도', '마찰량']
  for (let k = 2; k <= 4; k++) {
    for (let signs = 0; signs < 2 ** k; signs++) {
      const axes = names.slice(0, k).map((name, i) => ({ name, higher: !!(signs & (1 << i)) }))
      const request = axes
        .map(
          (a) =>
            a.name +
            ((a.name.at(-1).charCodeAt(0) - 44032) % 28 ? '은 ' : '는 ') +
            (a.higher ? '높고' : '낮고')
        )
        .join(' ')
        .replace(/고$/, '으면 좋겠어')
      const source = plan(request)?.[0]?.source
      const body = (code) => code?.split('\n').slice(1)
      assert.deepEqual(body(source), body(objectiveProgram(axes)), request)
      const machine = createMachine(source)
      const rows = []
      const actual = () => machine.view.find((v) => v.kind === 'table').value
      const all = (1 << k) - 1
      function compare(flags = all) {
        same(actual(), front(rows, axes, flags))
        reports++
      }
      function put(id, values) {
        check(machine.set('후보', id), 'candidate')
        axes.forEach((a, i) => check(machine.set(a.name, values[i]), 'axis'))
        check(machine.press('추가'), 'append')
        rows.push([id, ...values])
        compare()
      }
      for (let j = 0; j < 8; j++)
        put(
          'R' + j,
          axes.map((_, i) => (((j + 5) * (17 + i) + i * i) % 11) - 5)
        )
      put('Tie', rows[0].slice(1))
      machine.set('후보', ' R0 ')
      check(!machine.press('추가'), 'Trim or reject duplicate names')
      put(
        'Z',
        axes.map(() => 0)
      )
      machine.set('후보', 'extra')
      check(!machine.press('추가'), 'Bound the pairwise work')
      for (let flags = 0; flags <= all; flags++) {
        for (const [i, a] of axes.entries()) machine.set(a.name + '_반영', !!(flags & (1 << i)))
        compare(flags)
      }
      const remove = machine.view.find((v) => v.kind === 'list')
      check(machine.press(remove.id, 4), 'delete')
      const removed = rows.splice(4, 1)[0]
      compare()
      check(machine.undo(), 'undo')
      rows.splice(4, 0, removed)
      compare()
      profiles++
    }
  }
  assert.equal(profiles, 28)
  assert.equal(reports, 672)
})
