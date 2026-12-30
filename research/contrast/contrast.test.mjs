import test from 'node:test'
import assert from 'node:assert/strict'
import { createContrast, arbitrate } from './planner.mjs'
import { readIntent } from './reader.mjs'
import { grades } from './strict.mjs'
import { createMachine } from '../../public/program.js'

const plan = createContrast()
test('independent reader can reject a confident wrong input mode', () => {
  const text = '줄넘기 1번 할 때마다 눌러서 셀래'
  const result = plan.inspect(text)
  assert.deepEqual(result.review, readIntent(text))
  assert.equal(result.proposal.plan.mode, 'record')
  assert.equal(result.review.plan.mode, 'step')
  assert.deepEqual(result.edits, ['mode'])
  assert.equal(result.path, 'step')
  const vm = createMachine(result.specs[0].source)
  vm.press('한 번 추가')
  assert.equal(vm.view.find((v) => v.kind === 'show').value, 1)
  const noReview = createContrast({ verify: false }).inspect(text)
  assert.equal(noReview.review, undefined)
  assert.deepEqual(result.proposal, noReview.proposal)
})
test('explicit variable quantity must use an input, not a one-press increment', () => {
  const r = plan.inspect(
    '계단 오르기 도전 중이야. 한 번에 오른 층수를 적을 때마다 지금까지 총 몇 층을 올랐는지 보여 줘.'
  )
  assert.equal(r.path, 'record')
  assert(
    grades(r.specs[0].source, {
      fields: [['num', '층']],
      output: 'show',
      rows: [[8], [4], [1], [0]],
      expected: [8, 12, 13, 13],
    }).hit
  )
})
test('no downstream influence on raw verdict and weak conflicts cannot replace', () => {
  const text = '두 팀 점수 더하고 빼는 판 필요해'
  const review = readIntent(text)
  const before = structuredClone(review)
  arbitrate({ plan: { mode: 'step' }, confidence: { mode: 0.81 } }, review)
  assert.deepEqual(review, before)
  assert.deepEqual(readIntent(text), before)
  assert.equal(
    arbitrate(
      { plan: { mode: 'step' }, confidence: { mode: 0.81 } },
      { ...review, margin: { mode: 0.3 } }
    ).selected.mode,
    'step'
  )
})
test('changing just the statistic changes observable state', () => {
  for (const [cue, expected] of [
    ['최솟값', [4, 4, 2, 2]],
    ['최댓값', [4, 8, 8, 9]],
    ['합계', [4, 12, 14, 23]],
    ['평균', [4, 6, 14 / 3, 23 / 4]],
  ]) {
    const specs = plan('조리시간을 기록할 때마다 ' + cue + ' 계산해 줘')
    assert(
      grades(specs[0].source, {
        fields: [['num', '분']],
        output: 'show',
        rows: [[4], [8], [2], [9]],
        expected,
      }).hit,
      cue
    )
  }
})
test('exact replay penalizes reversed order', () => {
  const app =
    'app 명단\ntext 이름 = ""\nstate 명단 = []\nbutton 추가 => 명단=append(명단,이름)\nlist 결과 = 명단'
  const result = grades(app, {
    fields: [['text', '이름']],
    output: 'list',
    rows: [['봄'], ['겨울']],
    expected: [['봄'], ['겨울', '봄']],
  })
  assert.equal(result.reason, 'order')
})
test('blocked requests do not enter either network', () => {
  for (const q of ['자동연동해서 가져와줘', 'x'.repeat(550)]) {
    const obj = plan.inspect(q)
    assert.deepEqual([obj.path, obj.review, obj.specs], ['blocked', undefined, null])
  }
})
