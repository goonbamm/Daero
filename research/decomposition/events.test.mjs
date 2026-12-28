import test from 'node:test'
import assert from 'node:assert/strict'
import { createMachine } from '../../public/program.js'
import { events } from '../../public/graph-events.js'

// Exercise VM transitions with typed features only. Keep the study's held-out
// combinations out of these probes as well as the data generators.
function run({ state = [], action = [], ...rest }) {
  return createMachine(
    events({ state: ['counter', ...state], action: ['increase', ...action], ...rest })
  )
}
const read = (app, label) => app.view.find((v) => v.label === label).value
const messages = (app) =>
  app.view.filter((v) => v.kind === 'alert' && v.enabled).map((v) => v.value)
function press(app, ...actions) {
  for (const button of actions) assert.ok(app.press(button), button)
}

test('stock guards use the proposed quantity, including decimals and edited limits', () => {
  const app = run({
    condition: ['nonnegative', 'cap'],
    calculation: ['balance', 'progress'],
    action: ['decrease', 'variable'],
    numbers: { start: 0.2, step: 0.1, goal: 0.3 },
  })
  press(app, '추가')
  assert.equal(read(app, '현재 값'), 0.3)
  assert.equal(app.press('추가'), false)
  app.set('목표', 1)
  assert.equal(read(app, '진행률'), 0.3)
  assert.equal(read(app, '목표까지'), 0.7)
  app.set('변경량', 0.4)
  assert.equal(app.press('차감'), false)
  assert.equal(read(app, '현재 값'), 0.3)
  app.set('변경량', 0.3)
  press(app, '차감')
  assert.equal(read(app, '현재 값'), 0)
  app.set('변경량', -1)
  assert.equal(app.press('추가'), false)
  app.set('목표', 0)
  assert.equal(read(app, '진행률'), 0)
})

test('a fixed step and start persist until a fresh round, which can be undone', () => {
  const app = run({ state: ['history'], action: ['decrease', 'reset', 'undo'] })
  app.set('시작값', 4)
  app.set('증감폭', 3)
  press(app, '추가')
  app.set('증감폭', 2)
  app.set('시작값', 19)
  press(app, '차감')
  assert.deepEqual(read(app, '최근 변경 기록'), [
    ['추가', 3, 7],
    ['차감', -3, 4],
  ])
  press(app, '다시 시작')
  assert.deepEqual(read(app, '최근 변경 기록'), [])
  assert.equal(read(app, '현재 값'), 19)
  assert.ok(app.undo())
  assert.equal(read(app, '현재 값'), 4)
  press(app, '다시 시작', '추가')
  assert.equal(read(app, '현재 값'), 21)
})

test('a rolling log stays bounded and preserves prior amounts and resulting balances', () => {
  const app = run({ state: ['history'], action: ['decrease', 'variable'] })
  for (let i = 0; i < 257; i++) press(app, '추가')
  app.set('변경량', 7)
  press(app, '차감')
  const log = read(app, '최근 변경 기록')
  assert.equal(log.length, 256)
  assert.deepEqual(log[0], ['추가', 1, 3])
  assert.deepEqual(log.at(-1), ['차감', -7, 250])
  assert.ok(app.undo())
  assert.deepEqual(read(app, '최근 변경 기록').at(-1), ['추가', 1, 257])
})

test('the first score to meet both the target and margin ends play for both sides', () => {
  const app = run({
    state: ['opponent'],
    action: ['scoreOther', 'reset'],
    condition: ['victory', 'leadTwo'],
    calculation: ['winner', 'total', 'gap'],
    numbers: { goal: 2 },
  })
  assert.ok(!app.view.some((v) => v.label === '현재 차례' || v.label === '교대간격'))
  assert.ok(!app.view.some((v) => v.kind === 'table'))
  press(app, '가 득점', '나 득점', '나 득점')
  assert.equal(read(app, '현재 선두'), '나')
  assert.equal(read(app, '승자'), '미정')
  press(app, '가 득점', '가 득점', '가 득점')
  assert.equal(read(app, '합계'), 6)
  assert.equal(read(app, '점수 차이'), 2)
  assert.equal(read(app, '승자'), '가')
  for (const button of ['가 득점', '나 득점']) assert.equal(app.press(button), false)
  assert.ok(app.undo())
  press(app, '나 득점')
  assert.equal(read(app, '현재 선두'), '동점')
  app.set('목표', 5)
  press(app, '나 득점', '나 득점')
  assert.equal(read(app, '승자'), '나')
  press(app, '다시 시작')
  assert.equal(read(app, '합계'), 0)
  assert.equal(read(app, '목표'), 5)
})

test('a regular win ends the round immediately, and a new goal can reopen it', () => {
  const app = run({
    state: ['opponent'],
    action: ['scoreOther', 'decrease'],
    condition: ['victory'],
    calculation: ['turn', 'winner'],
    numbers: { goal: 1, turn: 2 },
  })
  press(app, '나 득점')
  assert.equal(read(app, '승자'), '나')
  assert.equal(read(app, '현재 차례'), '—')
  assert.equal(app.press('나 차감'), false)
  app.set('목표', 3)
  assert.equal(read(app, '현재 차례'), '가')
  press(app, '가 득점')
  assert.equal(read(app, '현재 차례'), '나')
  press(app, '나 차감')
  assert.equal(read(app, '현재 차례'), '가')
})

test('rotation derives from the total, then advances once per point at deuce', () => {
  const app = run({
    state: ['opponent'],
    action: ['scoreOther'],
    calculation: ['turn', 'deuce'],
    numbers: { turn: 2, goal: 3 },
  })
  const turns = [read(app, '현재 차례')]
  for (const action of ['가 득점', '나 득점', '나 득점', '가 득점', '나 득점', '가 득점']) {
    press(app, action)
    turns.push(read(app, '현재 차례'))
  }
  assert.deepEqual(turns, ['가', '가', '나', '나', '가', '나', '가'])
  assert.ok(app.undo())
  assert.equal(read(app, '현재 차례'), '나')
})

test('roster input is trimmed, rotation wraps, and reset retains the roster', () => {
  const app = run({ state: ['roster'], action: ['reset'], calculation: ['turn'] })
  assert.equal(app.press('추가'), false)
  for (const name of [' 봄 ', '여름', '가을']) {
    app.set('이름', name)
    press(app, '이름 추가')
  }
  assert.equal(read(app, '현재 차례'), '봄')
  app.set('교대간격', 2)
  press(app, '추가', '추가', '추가')
  assert.equal(read(app, '현재 차례'), '여름')
  press(app, '추가', '추가', '추가')
  assert.equal(read(app, '현재 차례'), '봄')
  press(app, '다시 시작')
  assert.deepEqual(read(app, '순서'), ['봄', '여름', '가을'])
})

test('phase lengths and names are live, with safe invalid intervals', () => {
  const app = run({ state: ['phase'], numbers: { first: 2, second: 1 } })
  app.set('첫단계', '한쪽')
  app.set('둘째단계', '반대쪽')
  press(app, '추가', '추가')
  assert.equal(read(app, '현재 단계'), '반대쪽')
  app.set('둘째단계길이', 3)
  assert.equal(read(app, '단계 변경까지'), 3)
  app.set('첫단계길이', 0)
  assert.equal(app.press('추가'), false)
  app.set('첫단계길이', 1)
  press(app, '추가', '추가')
  assert.equal(read(app, '현재 단계'), '한쪽')
})

test('period messages fire at positive multiples, with the next full interval shown', () => {
  const app = run({ calculation: ['period'], numbers: { period: 3 } })
  assert.deepEqual(messages(app), [])
  press(app, '추가', '추가')
  assert.equal(read(app, '다음 알림까지'), 1)
  press(app, '추가')
  assert.deepEqual(messages(app), ['3 도달'])
  assert.equal(read(app, '다음 알림까지'), 3)
  app.set('알림간격', 2)
  assert.deepEqual(messages(app), [])
  press(app, '추가')
  assert.deepEqual(messages(app), ['4 도달'])
  app.set('알림간격', 0)
  assert.equal(app.press('추가'), false)
})

test('only typed numeric literals can enter the program', () => {
  assert.equal(events({ state: ['rows'] }), null)
  const app = run({ numbers: { step: Infinity, start: '2\nbutton 실행 => 시작값 = 100' } })
  assert.deepEqual(
    app.view.filter((v) => v.interactive).map((v) => v.label),
    ['추가']
  )
  press(app, '추가')
  assert.equal(read(app, '현재 값'), 1)
})
