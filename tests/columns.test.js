import test from 'node:test'
import assert from 'node:assert/strict'
import { createMachine, plan, designGoal, compileOutline } from '../public/index.js'
import { probe } from '../research/purpose/names.js'
import { readFileSync } from 'node:fs'
import { experiments } from '../research/purpose/names.js'

test('unknown labels bind to formula operands and survive projection changes', () => {
  // This is a constructed combinatorial regression, not held-out accuracy.
  const result = probe()
  assert.deepEqual(result, { total: 96, passed: 96, structures: 16, failures: [] })
  const training = readFileSync(new URL('../scripts/signals.txt', import.meta.url), 'utf8')
  for (const g of experiments())
    for (const term of [g.key, g.left, g.right])
      assert.ok(
        !training.includes(term),
        'The generated noun must be absent from training phrases: ' + term
      )
})

test('two new axes and two numeric columns with one date constraint', () => {
  const t = '서식지와 관찰자별로 매일 한 번만 철분과 칼슘을 기록하고 평균이 궁금해'
  const s = plan(t)
  const machine = createMachine(s[0].source)
  const design = designGoal(t)
  assert.equal(s[0].source, compileOutline(design.outline, machine.title))
  assert.match(design.outline, /by 서식지 관찰자/)
  const write = (a, b, date, x, y) => {
    machine.set('서식지', a)
    machine.set('관찰자', b)
    machine.set('날짜', date)
    machine.set('철분', x)
    machine.set('칼슘', y)
    return machine.press('추가')
  }
  assert.ok(write('a/b', 'c', '2031-10-20', 42, 3))
  assert.equal(write('a/b', 'c', '2031-10-20', 1, 2), false)
  assert.ok(write('a', 'b/c', '2031-10-20', 9, 10))
  assert.ok(write('a/b', 'c', '2031-10-21', 6, 7))
  assert.deepEqual(machine.view.find((v) => v.kind === 'table').value, [
    ['a/b', 'c', 24, 5],
    ['a', 'b/c', 9, 10],
  ])
})
