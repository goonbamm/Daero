import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { plan, designGoal, createMachine } from '../public/index.js'
import { check } from '../research/purpose/diagnose.js'
import { screenIssue } from '../research/purpose/evidence.js'

// Exposed regressions. A headless rerun of a transcript is not a new
// timing observation. These fixtures must stay outside the planner.
function replay(set, id, voice = true) {
  const read = (file) => readFileSync(new URL('../research/' + file, import.meta.url), 'utf8')
  const goal = read('purpose/corpus/' + set + '.jsonl')
    .trim()
    .split('\n')
    .map(JSON.parse)
    .find((g) => g.id === id)
  const file = set === 'ratios' ? 'ratios-after' : set + '-v5'
  const prev = JSON.parse(
    read('results/purpose/' + file + (voice ? '' : '-typed') + '.json')
  ).logs.find((r) => r.id === id)
  const text = voice ? prev.events.at(-1)[1] : goal.request
  const source = plan(text)?.[0]?.source
  const result = check(goal, source)
  assert.ok(result.passed, id + ' ' + result.reason)
  assert.equal(screenIssue(id, result.trace, source), null, id)
  return source
}
test('recover four lost behaviors from the exact terminal transcriptions', () => {
  for (const [set, id] of [
    ['first', 'f13'],
    ['first', 'f25'],
    ['second', 's08'],
    ['third', 't17'],
  ])
    replay(set, id)
  assert.match(replay('first', 'f13', false), /담당자/)
})
test('a membership payment is distinct from a deadline and a project from item characteristics', () => {
  const shape = (t) => designGoal(t)?.outline ?? ''
  assert.match(shape('우리 동아리 회비를 누가 냈는지 궁금해'), /회원.*done/)
  assert.match(shape('모임에 행사별로 누가 참석하는지 날짜를 기억하고 싶어'), /날짜@/)
  assert.match(shape('학생들이 프로젝트에서 누가 어떤 작업을 맡았는지 헷갈려'), /담당자/)
  assert.doesNotMatch(shape('집에서 거리가 가장 먼 곳을 찾고 싶어'), /시간_분/)
})
test('participation is counted from the same scores, through reordering and removal', () => {
  const m = createMachine(replay('second', 's21', false))
  const table = () => m.view.find((v) => v.kind === 'table')
  assert.deepEqual(table().headers, ['사람', '횟수', '평균 점수'])
  for (const [person, n] of [
    ['해', 7],
    ['달', 4],
    ['달', 12],
  ]) {
    m.set('사람', person)
    m.set('점수', n)
    assert.ok(m.press('추가'))
  }
  assert.deepEqual(table().value, [
    ['달', 2, 8],
    ['해', 1, 7],
  ])
  assert.ok(m.press(m.view.find((v) => v.kind === 'list').id, 2))
  assert.deepEqual(table().value, [
    ['해', 1, 7],
    ['달', 1, 4],
  ])
  assert.ok(m.undo())
  assert.deepEqual(table().value, [
    ['달', 2, 8],
    ['해', 1, 7],
  ])
})
test('a physical flow rate infers a calculation without triggering a send action', () => {
  replay('ratios', 'r07', false)
  replay('ratios', 'r03')
  for (const [goal, result] of [
    ['4분 만에 9컵씩 채우면 두 시간 동안 몇 컵이 될까?', 270],
    ['12초에 5쥬블을 보내는 관으로 3분 동안 몇 쥬블을 옮길까?', 75],
  ]) {
    const m = createMachine(plan(goal)[0].source)
    assert.equal(m.view.find((v) => v.kind === 'show').value, result)
    assert.ok(!m.view.some((v) => v.interactive))
  }
  for (const t of [
    '4분의 3병을 열 시간 동안 몇 병 마셔?',
    '한 시간에 5건씩 문자를 보내 줘',
    '4분에 9컵씩 30분 동안 몇 컵인지 자동으로 보내 줘',
    '4분에 9컵씩 30분 동안 몇 컵인지 메시지를 보내는 앱이 필요해',
  ])
    assert.doesNotMatch(plan(t)?.[0]?.source ?? '', /show 총량_/)
})
