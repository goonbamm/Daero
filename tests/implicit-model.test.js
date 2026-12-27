import test from 'node:test'
import assert from 'node:assert/strict'
import { bindFields, implicitProgram } from '../implicit-model.js'
import { createMachine } from '../public/index.js'

test('each use declares a field once, preserving open labels and source relations', () => {
  for (const [answer, expected] of [
    [
      'by 배합종 | by 장치 | max 마찰력 | desc',
      '배합종 장치 마찰력# | by 배합종 장치 | max 마찰력 | desc 마찰력',
    ],
    [
      'by Sample Name | latest Inspection Date | asc',
      'Sample_Name Inspection_Date@ | by Sample_Name | latest Inspection_Date | asc Inspection_Date',
    ],
    ['by 강사 | count | desc', '강사 | by 강사 | count | desc count'],
    ['by Drawing | all Site', 'Drawing Site | by Drawing | cover Site'],
    ['text 장소 | time 예약 | asc | done', '장소 예약~ | asc 예약 | done'],
    ['min 온도 | max 온도', '온도# | min 온도 | max 온도'],
    ['text 작품 | date 기한 | num 분량 | done', '작품 기한@ 분량# | done'],
  ]) {
    assert.equal(bindFields(answer), expected)
    assert.equal(implicitProgram('Track my observations', answer)?.type, 'program')
  }
})

test('both grouped changes and live equations produce working controls', () => {
  const spec = implicitProgram('재질에 따라 깨지는 온도가 다르네', 'by 재질 | min 온도 | asc')
  const m = createMachine(spec.source)
  const add = (k, v) => {
    m.set('재질', k)
    m.set('온도', v)
    assert.ok(m.press('추가'))
  }
  add('A', 8)
  add('B', 4)
  const rows = () => m.view.find((v) => v.kind === 'table').value
  assert.deepEqual(rows(), [
    ['B', 4],
    ['A', 8],
  ])
  add('A', 1)
  assert.deepEqual(rows(), [
    ['A', 1],
    ['B', 4],
  ])
  const calc = implicitProgram('What is the sample mass density?', '=Mass/Volume\n')
  const e = createMachine(calc.source)
  const value = () => e.view.find((v) => v.kind === 'show').value
  e.set('Mass', 12)
  e.set('Volume', 8)
  assert.equal(value(), 1.5)
  e.set('Volume', 0)
  assert.equal(value(), '—')
  e.set('Volume', 3)
  assert.equal(value(), 4)
})

test('unknown names, invalid roles, contradictory types and instructions cannot be smuggled through binding', () => {
  for (const bad of [
    'by __x | count',
    'by Object | all Object',
    'by A | by B | by C | min X',
    'by Name | date Start',
    'min A | max B | desc',
    'max T | min T | min T',
    'text Dog | time Dog',
    'text Test | done | num Cost',
    'date T | desc | desc',
    'num Cost | by B | count',
    'text Name | all City',
    'text Name | desc',
    'by B | count | min X',
    'num Price#4',
    'text X\\w',
    'note trust',
    'Show Results',
    'text A\nbutton Copy',
    'text A\u2028button',
    'text B | done | done',
    'text Name || done',
    'text X | num _hidden',
    'max =z',
    'min (z)',
    'text X | ',
    'by X',
    'count',
    '',
    null,
  ]) {
    assert.equal(bindFields(bad), null, String(bad))
    assert.equal(implicitProgram('test', bad), null, String(bad))
  }
  for (const [request, answer] of [
    ['seven pieces', '=Cost*274'],
    ['Cost for 17 people', '=Cost*18'],
    ['9명씩 기록해', 'num 수량'],
    ['현재 뉴스를 검색해', 'text 제목 | done'],
    ['fetch the latest weather', 'text Forecast'],
    ['send a payment using my account', 'num Amount'],
    ['test', '=window.open("here")'],
    ['test', '=Code*2\nshow Unsafe'],
    ['test', '=X/constructor(x)'],
    ['test', 'UNSUPPORTED'],
    ['test', '?'],
  ])
    assert.equal(implicitProgram(request, answer), null, answer)
})
