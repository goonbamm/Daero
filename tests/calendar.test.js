import test from 'node:test'
import assert from 'node:assert/strict'
import { createMachine, isProgram } from '../public/index.js'

test('calendar labels preserve the text kind for existing clients, but validate exact dates and times', () => {
  const p = createMachine(
    'app 구간\ndate 기준 = "2024-02-29"\ntime 시작 = "00:00"\ndate 종료 = ""\nshow 분 = minuteNumber(시작)'
  )
  const [day, time] = p.view
  assert.equal(day.kind, 'text')
  assert.equal(day.format, 'date')
  assert.equal(time.kind, 'text')
  assert.equal(time.format, 'time')
  assert.equal(p.read('기준'), '2024-02-29')
  for (const bad of [
    '2023-02-29',
    '1900-02-29',
    '2000-13-01',
    '2026-02-00',
    '0000-01-01',
    '2028-4-20',
    ' 2000-01-01',
    '2026-03-01T00:00',
    0,
    true,
  ])
    assert.throws(() => p.set('기준', bad))
  for (const bad of ['24:00', '11:60', '12:0', '01:20:00', '-1:00', 42])
    assert.throws(() => p.set('시작', bad))
  assert.equal(p.canUndo, false)
  assert.equal(p.read('기준'), '2024-02-29')
  p.set('시작', '23:59')
  assert.equal(p.view.at(-1).value, 1439)
  p.undo()
  assert.equal(p.view.at(-1).value, 0)
  p.set('기준', '')
  assert.equal(p.read('기준'), '')
})

test('pure calendar arithmetic has no host clock or timezone', () => {
  const source = `app 날짜
date 시작일 = "2028-02-28"
date 도착일 = "2028-03-01"
show 간격 = dayNumber(도착일) - dayNumber(시작일)`
  const model = createMachine(source)
  assert.equal(model.view.at(-1).value, 2)
  for (const [from, to, count] of [
    ['0001-12-31', '0002-01-01', 1],
    ['1900-02-28', '1900-03-01', 1],
    ['2000-03-01', '2000-02-28', -2],
    ['2025-03-08', '2025-03-10', 2],
    ['2025-11-01', '2025-11-03', 2],
    ['9999-12-30', '9999-12-31', 1],
  ]) {
    model.set('시작일', from)
    model.set('도착일', to)
    assert.equal(model.view.at(-1).value, count)
  }
  for (const exp of [
    'dayNumber("")',
    'dayNumber("2026-09-31")',
    'minuteNumber("12:87")',
    'now()',
    'dayNumber(20241001)',
  ])
    assert.equal(isProgram('app Calendar\nshow Test = ' + exp), false)
  assert.equal(isProgram('app Calendar\ndate Day = "2026-02-30"'), false)
})

test('malformed calendar writes roll back every field and cannot cross a schema change', () => {
  const code =
    'app Test\ntext Person = ""\ndate When = ""\nbutton Break => Person = "invalid"; When = "2027-00-12"'
  const p = createMachine(code)
  assert.throws(() => p.press('Break'))
  assert.equal(p.read('Person'), '')
  assert.equal(p.canUndo, false)
  p.set('When', '2027-10-09')
  p.set('Person', 'Sol')
  assert.equal(
    p.fork(code.replace('app Test', 'app Test2'), { sameTurn: true }).read('Person'),
    'Sol'
  )
  const other = p.fork(code.replace('date When', 'time When'), { sameTurn: true })
  assert.equal(other.read('Person'), '')
  assert.equal(other.read('When'), '')
})
