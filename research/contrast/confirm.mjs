// Run every distinct passing first offer on the original virtual machine.
// Reads masked offers only, never planner identities.
import { createMachine } from '../../public/program.js'
import assert from 'node:assert/strict'
import { read, lines } from './blind/common.mjs'
const packet = lines(read(new URL('./results/free/review.jsonl', import.meta.url)))
const reviews = lines(read(process.argv[2])).filter((x) => x.pass)
for (const { key } of reviews) {
  const { specs } = packet.find((x) => x.key === key)
  const vm = createMachine(specs[0].source)
  const set = (k, v) => assert(vm.set(k, v))
  const press = (k, i) => assert(vm.press(k, i))
  const value = (kind, label) =>
    vm.view.find((x) => x.kind === kind && (!label || x.label === label)).value
  const title = specs[0].source.split('\n')[0].slice(4)
  if (title.startsWith('냉동실')) {
    for (const x of ['만두', '새우']) {
      set('물건', x)
      set('보관_장소', '냉동실')
      press('추가')
    }
    press('입력 기록 · 누르면 삭제', 0)
    assert.deepEqual(value('list'), [['새우', '냉동실']])
  } else if (title === '복습 카드') {
    for (const [a, b] of [
      ['月', '달 월'],
      ['山', '뫼 산'],
    ]) {
      set('앞면', a)
      set('뒷면', b)
      press('카드 추가')
    }
    press('복습 시작')
    for (let i = 0; i < 2; i++) {
      const q = value('show', '문제')
      assert.equal(value('show', '정답'), '—')
      press('정답 확인')
      assert.equal(value('show', '정답'), { 月: '달 월', 山: '뫼 산' }[q])
      press('맞았어요')
    }
  } else if (title === '점수판') {
    for (const [k, expected] of [
      ['팀1 +1', [1, 0]],
      ['팀2 +1', [1, 1]],
      ['팀1 −1', [0, 1]],
      ['팀2 −1', [0, 0]],
    ]) {
      press(k)
      assert.deepEqual(
        value('table').map((r) => r[1]),
        expected
      )
    }
  } else if (title === '화분 집계표') {
    for (const [k, t] of [
      ['국화', '2026-03-05'],
      ['난', '2026-03-02'],
      ['국화', '2026-03-17'],
    ]) {
      set('화분', k)
      set('기준일', t)
      press('저장')
    }
    assert.deepEqual(value('table'), [
      ['국화', '2026-03-17'],
      ['난', '2026-03-02'],
    ])
  } else {
    const goal = title === '기록 합계'
    const rows = goal ? [200000, -30000, 510000] : [7, 22, 4]
    const expected = goal
      ? [480000, 510000, 0]
      : title.endsWith('합계')
        ? [7, 29, 33]
        : title.endsWith('평균')
          ? [7, 14.5, 11]
          : [7, 22, 22]
    for (const [i, v] of rows.entries()) {
      if (title.startsWith('이름')) set('이름', '나')
      set(goal ? '금액' : title.endsWith('최댓값') ? '거리' : '수치', v)
      press(goal ? '저장' : '추가')
      assert.equal(value('show'), expected[i])
    }
  }
  console.log(key, title, 'passed')
}
