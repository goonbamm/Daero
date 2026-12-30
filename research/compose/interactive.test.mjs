import test from 'node:test'
import assert from 'node:assert/strict'
import { createMachine } from '../../public/program.js'
import { interactive } from './interactive.mjs'
const tags = (...items) =>
  items.map((item) => {
    const [tag, text = ''] = item.split('=')
    return { tag, text, score: 1 }
  })
function machine(text, ...items) {
  const specs = interactive(text, tags(...items))
  assert.equal(specs?.[0]?.type, 'program', text)
  return createMachine(specs[0].source)
}
function view(m, label) {
  return m.view.find((v) => v.label === label).value
}
test('no learned tags or unsupported external effects yield no app', () => {
  assert.equal(interactive('양치할 때마다 90점', []), null)
  assert.equal(interactive('입력하면 자동으로 카메라를 켜 달라고', tags('STEP')), null)
  assert.equal(interactive('90초씩 자동 반복', tags('TIMER', 'INTERVAL')), null)
  assert.equal(interactive('오늘 정보\nstate 이름 = 10', tags('LOG', 'TEXT')), null)
})
test('counter binds amount, corrections, undo and goal in converted units', () => {
  const a = machine('한 번 누를 때마다 720원씩 절약', 'STEP', 'VALUE=720')
  assert.equal(a.press('한 번 빼기'), false)
  a.press('한 번 추가')
  a.press('한 번 추가')
  assert.equal(a.read('합계'), 1440)
  a.undo()
  assert.equal(a.read('합계'), 720)
  const b = machine('목표는 2L, 누를 때마다 350ml씩', 'STEP', 'VALUE=350')
  b.press('한 번 추가')
  assert.equal(view(b, '남은 양'), 1650)
})
test('proportional edits rescale every row without overwriting original quantities', () => {
  const m = machine('다섯 명 분량의 재료를 세 명으로 조절', 'RATIO')
  m.set('재료', '밀')
  m.set('원래양', 250)
  m.set('단위', 'g')
  assert.ok(m.press('추가'))
  assert.deepEqual(view(m, '분량표'), [['밀', 250, 150, 'g']])
  m.set('기준량', 0)
  assert.equal(view(m, '분량표')[0][2], '—')
  m.set('기준량', 2)
  assert.equal(view(m, '분량표')[0][2], 375)
})
test('pairing covers all pairs exactly once for even and odd rosters', () => {
  for (const n of [2, 5, 8]) {
    const m = machine('짝을 반복하지 않게 편성', 'PAIR')
    for (let i = 0; i < n; i++) {
      m.set('이름', '멤버' + i)
      assert.ok(m.press('추가'))
    }
    m.set('이름', '멤버0')
    assert.equal(m.press('추가'), false)
    assert.ok(m.press('시작'))
    const pairs = new Set()
    for (let round = 0; round < n - 1 + (n % 2); round++) {
      if (round) assert.ok(m.press('다음 조합'))
      const draw = view(m, '이번 짝')
      assert.equal(new Set(draw.flat()).size, n + (n % 2))
      for (const duo of draw) if (!duo.includes('쉬기')) pairs.add(duo.toSorted().join(' '))
    }
    assert.equal(pairs.size, (n * (n - 1)) / 2)
    assert.equal(m.press('다음 조합'), false)
  }
})
test('cards hide answers until requested and review wrong answers only', () => {
  const m = machine('복습할 암기 카드', 'QUIZ')
  for (const [a, b] of [
    ['a', 'A'],
    ['b', 'B'],
  ]) {
    m.set('앞면', a)
    m.set('뒷면', b)
    assert.ok(m.press('카드 추가'))
  }
  m.press('복습 시작')
  const first = view(m, '문제')
  assert.equal(view(m, '정답'), '—')
  m.press('정답 확인')
  assert.equal(view(m, '정답'), first.toUpperCase())
  m.press('다시 볼게요')
  assert.notEqual(view(m, '문제'), first)
  assert.equal(view(m, '정답'), '—')
  m.press('정답 확인')
  m.press('맞았어요')
  m.press('오답만 다시')
  assert.equal(view(m, '문제'), first)
  assert.equal(view(m, '남은 카드'), 1)
})
test('typed journal fields follow span order and reject injection', () => {
  const m = machine(
    '매일 공정과 비고, 중량을 적어',
    'LOG',
    'TEXT=공정',
    'TEXT=비고',
    'NUM=중량',
    'TEXT=공정\nstate'
  )
  m.set('공정', '포장')
  m.set('비고', '변경됨')
  m.set('중량', 20)
  assert.ok(m.press('저장'))
  assert.deepEqual(view(m, '기록'), [['', '포장', '변경됨', 20]])
  assert.equal(m.press('저장'), false)
})
test('schema-pinned operations never swap widgets', () => {
  assert.equal(machine('단풍, 별, 구름 중 무작위 하나', 'DRAW').title, '무작위 추첨')
  assert.equal(machine('투표 후보', 'VOTE').title, '투표')
  assert.equal(machine('할 일을 적고 체크', 'TASK').title, '할 일')
  assert.deepEqual(interactive('4분 30초 재줘', tags('TIMER')), [
    { type: 'timer', seconds: 270, rest: 300 },
  ])
  assert.equal(interactive('4분 타이머', tags('TASK')), null)
})
