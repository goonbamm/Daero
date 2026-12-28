import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createMachine, createSession } from 'realtime-genapp'
import { createIntentPlanner } from 'realtime-genapp/intent'
import { designRecords } from 'realtime-genapp/records'

test('both READMEs show the live planner’s draft and final outlines', () => {
  const turn = createSession(createIntentPlanner()).begin()
  const draft = '재질이 유리인 컵만 제작자별로 두께 평균'
  const expected = [
    turn.preview(draft).design.outline,
    turn.commit(draft + '이랑 무게 최댓값을 보고 싶어').design.outline,
  ]
  for (const file of ['README.ko.md', 'README.md']) {
    const text = readFileSync(new URL('../' + file, import.meta.url), 'utf8')
    const outlines = [...text.matchAll(/^```text\n(.+)\n```$/gm)].map((m) => m[1])
    assert.deepEqual(outlines, expected, file)
  }
})

function example(file) {
  const text = readFileSync(new URL('../' + file, import.meta.url), 'utf8')
  assert.match(text, /^# Daero\n/)
  assert.doesNotMatch(text, /genlet/i)
  const request = text.match(/^> (.+)$/m)[1]
  const app = createMachine(designRecords(request, { infer: true }).source)
  return { app, result: () => app.view.find((v) => v.kind === 'show').value }
}

test('the Korean Daero quick start changes the weather filter on existing rows', () => {
  const { app, result } = example('README.ko.md')
  for (const [weather, steps] of [
    ['비', 8400],
    ['눈', 6000],
  ]) {
    app.set('입력_날씨', weather)
    app.set('입력_걸음_수', steps)
    assert.ok(app.press('기록'))
  }
  assert.equal(result(), 8400)
  app.set('일치_날씨', '눈')
  assert.equal(result(), 6000)
})

test('the English Daero quick start uses a strict diameter threshold', () => {
  const { app, result } = example('README.md')
  for (const [depth, diameter] of [
    [10, 8],
    [20, 9],
  ]) {
    app.set('Row_coating', 'amber')
    app.set('Row_depth', depth)
    app.set('Row_diameter', diameter)
    assert.ok(app.press('Add'))
  }
  assert.equal(result(), 20)
  app.set('Above_diameter', 7)
  assert.equal(result(), 15)
})
