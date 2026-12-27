import assert from 'node:assert/strict'
import test from 'node:test'
import { tryInline } from '../decode-policy.js'

test('route by representable operations across both input languages', () => {
  for (const goal of [
    '매장마다 평균 만족도가 궁금해',
    '각 양조장에서 마지막으로 언제 숙성을 시작했는지 잊어버려',
    '작업용 판의 면적은 얼마가 될까?',
    'Which trails have the lowest average elevation?',
    'I forget when my instruments were last tuned.',
    'How many cubic metres of compost do I need?',
  ])
    assert.equal(tryInline(goal), true, goal)
  for (const goal of [
    '추첨을 누르면 전체 목록에서 무작위로 하나를 골라줘',
    '버튼을 누를 때마다 자동차를 늘리고 최대 10대면 추가 금지',
    'Switch the text on every click and show the total charges.',
    'Use separate buttons to track each change.',
    'How often do I need to reset the device?',
    'I am trying to decide',
    null,
    '',
    '가'.repeat(321),
  ])
    assert.equal(tryInline(goal), false, String(goal))
})
