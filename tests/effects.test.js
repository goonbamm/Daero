import { test } from 'node:test'
import assert from 'node:assert/strict'
import { designGoal, plan, createMachine } from '../public/index.js'
import { passes } from '../research/generation/probe.js'
import { jsonl } from '../research/generation/score.js'

const run = (text) => createMachine(designGoal(text).source)
const output = (m, name) => m.view.find((v) => v.kind === 'show' && v.label === name).value
test('the same inferred event graph accepts new rates, floors and ceilings', () => {
  for (let j = 1; j <= 9; j++) {
    const increase = 7 + j,
      decrease = 4 + j,
      start = 46 + j
    const app = run(
      'The pump starts at ' +
        start +
        ', increases by ' +
        increase +
        ', drops by ' +
        decrease +
        ', with a floor of 25 and a ceiling of 120.'
    )
    const current = () => app.read('Value')
    assert.equal(current(), start)
    app.press('Increase')
    assert.equal(current(), start + increase)
    app.press('Decrease')
    assert.equal(current(), start + increase - decrease)
    for (let k = 0; k < 30; k++) app.press('Increase')
    assert.equal(current(), 120)
    assert.equal(app.press('Increase'), false)
    for (let k = 0; k < 30; k++) app.press('Decrease')
    assert.equal(current(), 25)
    assert.equal(app.press('Decrease'), false)
    app.set('Minimum', 125)
    assert.equal(app.press('Increase'), false)
    assert.ok(app.view.some((v) => v.kind === 'alert' && v.enabled))
  }
})

test('a stated aim supplies an editable reward model with no invented balance', () => {
  const d = designGoal('How far am I from my next reward on my loyalty card?')
  assert.deepEqual(d.examples, ['Balance', 'Gain', 'Cost'])
  const m = createMachine(d.source)
  m.set('Cost', 23)
  m.set('Gain', 4)
  for (let i = 0; i < 5; i++) m.press('Earn')
  assert.equal(output(m, 'Still needed'), 3)
  assert.equal(m.press('Redeem'), false)
  m.press('Earn')
  assert.equal(m.press('Redeem'), true)
  assert.equal(m.read('Balance'), 1)
  const ko = run('간식은 포인트가 23개 필요하고 운동할 때마다 4개씩 받아. 얼마나 더 모아야 할까?')
  ko.press('적립')
  assert.equal(output(ko, '더 필요한 양'), 19)
})

test('the two sides of a movement conserve their sum. Conversion has independent rates', () => {
  const app = run('We have 21 pears in bin A and 3 in bin B. Move 2 from A to B at a time.')
  for (let i = 0; i < 10; i++) {
    app.press('Transfer')
    assert.equal(app.read('Source'), 21 - (i + 1) * 2)
    assert.equal(output(app, 'Total'), 24)
  }
  assert.equal(app.press('Transfer'), false)
  app.set('Amount', 0)
  assert.equal(app.press('Transfer'), false)
  assert.equal(output(app, 'Operations left'), '—')
  const m = run('I can trade 7 vouchers for 2 pencils. I have 69 vouchers.')
  assert.equal(output(m, 'Operations left'), 9)
  for (let i = 0; i < 9; i++) m.press('Exchange')
  assert.equal(m.read('Source'), 6)
  assert.equal(m.read('Received'), 18)
  assert.equal(m.press('Exchange'), false)
  m.undo()
  assert.equal(m.read('Source'), 13)
  assert.equal(m.read('Received'), 16)
})

test('status cycles and permutations use the labels in this turn', () => {
  for (const names of [
    ['SUN', 'RAIN'],
    ['SMALL', 'MEDIUM', 'LARGE'],
    ['EAST', 'NORTH', 'WEST', 'SOUTH'],
  ]) {
    const app = run('I want a status board. Cycle through ' + names.join(', ') + '.')
    for (const name of [...names, ...names]) {
      assert.equal(output(app, 'Status'), name)
      app.press('Switch')
    }
  }
  const rotated = run('I need to rotate labels for 4 fields.')
  for (const [i, s] of ['해', '달', '별', '숲'].entries()) rotated.set('Label' + (i + 1), s)
  rotated.press('Rotate')
  assert.deepEqual(
    rotated.view.filter((v) => v.kind === 'text').map((v) => v.value),
    ['달', '별', '숲', '해']
  )
})

test('under-specified constraints or extra numerical facts cannot silently disappear', () => {
  for (const s of [
    'I have 23 pears and 5 oranges',
    'A battery starts at 23, increases by 8 and drops by 2 with a floor of 76',
    'I want to swap names for 12 signs.',
    'I can trade 9 shells for 2 stones and 6 unknown items.',
    'I have 75 tickets and transfer 3, but only if at least 9 before.',
    'The pump starts at 34 and increases by 0. It drops by 2.',
    'Transfer money between accounts for my reward points.',
    'My reward points need an email every week.',
  ]) {
    assert.equal(designGoal(s), null, s)
  }
})

test('retest the earlier public requests as development regressions only', async () => {
  for (const file of ['prompts', 'holdout']) {
    for (const r of await jsonl(
      new URL('../research/generation/' + file + '.jsonl', import.meta.url)
    )) {
      assert.ok(passes(r.id, plan(r.request)?.[0]?.source), r.id)
    }
  }
})
