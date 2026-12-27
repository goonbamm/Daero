// Constructed prompts with a separate three-edit oracle. Neither speech nor a test of free goals.
import { createMachine, designGoal, plan } from '../../public/index.js'
import assert from 'node:assert/strict'
const failures = []
let n = 0,
  passes = 0
for (const dimension of [
  '작업실',
  '제작소',
  '현장',
  '노선',
  '강좌',
  '시제품',
  '공방',
  '동아리',
  '서고',
  '작업대',
]) {
  for (const measure of [
    '준비비용',
    '회수율',
    '소요분',
    '습도',
    '전력량',
    '작업량',
    '수리비',
    '내구도',
    '사용량',
    '무게',
  ]) {
    for (const stat of ['평균', '합계'])
      for (const dir of ['높은', '낮은']) {
        const q =
          dimension +
          '마다 ' +
          measure +
          '의 ' +
          stat +
          (stat === '평균' ? '이' : '가') +
          ' 가장 ' +
          dir +
          ' 곳이 궁금해'
        const d = designGoal(q)
        n++
        try {
          const app = plan(q)?.[0]
          const m = createMachine(app?.source)
          for (const [key, reading] of [
            ['A', 7],
            ['B', 9],
            ['A', 7],
          ]) {
            m.set(dimension, key)
            m.set(measure, reading)
            if (!m.press(m.view.find((v) => v.kind === 'button').id)) throw Error('blocked')
          }
          const table = m.view.find((v) => v.kind === 'table')
          const rows = [
            ['A', stat === '평균' ? 7 : 14],
            ['B', 9],
          ]
          rows.sort((a, b) => (dir === '높은' ? -1 : 1) * (a[1] - b[1]))
          if (
            !table ||
            table.value?.length !== 2 ||
            rows.some(([who, x], i) => !table.value[i].includes(who) || !table.value[i].includes(x))
          )
            throw Error(
              'result ' +
                JSON.stringify(
                  table?.value ?? m.view.filter((v) => v.kind === 'show').map((v) => v.value)
                )
            )
          passes++
        } catch (e) {
          failures.push([q, e.message, d?.outline ?? d?.features?.join('|')])
        }
      }
  }
}
if (failures.length) console.error(failures.slice(0, 10))
console.log(passes + ' of ' + n + ' constructed ranking requests passed')
assert.equal(n, 400)
assert.equal(passes, n)
