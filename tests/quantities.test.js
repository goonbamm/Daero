import test from 'node:test'
import assert from 'node:assert/strict'
import { createMachine, createSession, plan, valid, encodeLine, decodeLine } from 'realtime-genapp'
import { designQuantities, createQuantityPlanner } from 'realtime-genapp/quantities'

const planner = createQuantityPlanner()
const cups =
  '공방에서 컵을 8개씩 넣어 6상자 포장했어요. 그중 5개가 깨졌다면 온전한 컵은 몇 개일까요?'
const split = '사과 24개를 6명이 똑같이 나눠 먹으면 한 명이 몇 개야?'
const answer = (m) => m.view.find((v) => v.kind === 'show').value
const nums = (m) => m.view.filter((v) => v.kind === 'num')
const options = (m) => m.view.find((v) => v.kind === 'choice').options
function app(text) {
  const specs = planner.planner(text)
  assert.ok(valid(specs), text)
  assert.equal(specs.length, 1)
  assert.equal(specs[0].type, 'program')
  assert.deepEqual(decodeLine(encodeLine(specs[0])), specs[0])
  return createMachine(specs[0].source)
}
test('a goal is enough for the optional SDK planner, with evidence retained on the local session', () => {
  const session = createSession(planner)
  const turn = session.begin()
  assert.equal(turn.preview(cups).phase, 'preview')
  const state = turn.commit(cups)
  assert.equal(state.phase, 'committed')
  assert.equal(state.design.isolated, true)
  assert.ok(state.design.features.includes('learned:quantities'))
  assert.deepEqual(state.design.examples, [])
  assert.ok(state.design.score >= 0 && state.design.score <= 1)
  assert.ok(Object.isFrozen(state.design))
  assert.doesNotMatch(state.design.source, /공방|온전|포장|컵을|깨졌/)
  assert.deepEqual(Object.keys(state.visible[0]), ['type', 'source'])
  const m = app(cups)
  assert.equal(answer(m), 43)
  assert.deepEqual(
    nums(m).map((x) => x.label),
    ['A_개씩', 'B_상자', 'C_개']
  )
  assert.equal(options(m).length, 3)
  m.set('B_상자', 7)
  assert.equal(answer(m), 51)
  m.set('계산식', options(m)[1])
  assert.equal(answer(m), 21)
  m.set('계산식', options(m)[0])
  assert.equal(answer(m), 51)
  m.undo()
  assert.equal(answer(m), 21)
  m.reset()
  assert.equal(answer(m), 43)
})
test('spoken numerals and mixed typed counts occupy separate fields, even with equal values', () => {
  for (const q of [
    '한 상자에 컵 8개씩, 여섯 상자 중 5개가 깨졌어. 지금 몇 개 남아?',
    '컵 8개씩 여섯 상자 중 5개가 깨졌다면 몇 개?',
  ])
    assert.equal(answer(app(q)), 43)
  assert.equal(answer(app('스물네 개를 여섯 명이 똑같이 나누면 한 명당 몇 개씩인가요?')), 4)
  const repeated = app('화분 6개에 씨앗 6개씩 심으면 몇 개일까?')
  assert.deepEqual(
    nums(repeated).map((x) => x.value),
    [6, 6]
  )
  assert.equal(new Set(nums(repeated).map((x) => x.label)).size, 2)
  assert.equal(answer(app('2,400원과 3,600원의 합은 얼마인가요?')), 6000)
})
test('a changed denominator never throws or shows an old result', () => {
  const m = app(split)
  assert.equal(answer(m), 4)
  m.set('B_명', 0)
  assert.equal(answer(m), '—')
  m.set('계산식', options(m)[1])
  assert.equal(answer(m), 24)
  m.set('계산식', options(m)[0])
  m.set('B_명', 3)
  assert.equal(answer(m), 8)
})
test('distinguish the contents, the required groups and the filled groups', () => {
  assert.equal(answer(app('한 묶음에 8장씩이면 4묶음에 모두 몇 장이 있나요?')), 32)
  assert.equal(answer(app('한 줄 5석인데 47명 앉으려면 몇 줄 필요해?')), 10)
  assert.equal(answer(app('학생 26명이 4명씩 모둠을 만들면 몇 모둠 필요할까?')), 7)
  assert.equal(answer(app('마들렌 33개를 5개씩 봉지에 담으면 몇 봉지 필요해?')), 7)
  const full = app('마들렌 33개를 5개씩 묶으면 몇 묶음을 완성할까?')
  assert.equal(answer(full), 6)
  full.set('계산식', options(full)[1])
  assert.equal(answer(full), 6.6)
  full.set('계산식', options(full)[2])
  assert.equal(answer(full), 7)
  full.set('A_개', 31)
  assert.equal(answer(full), 7)
})
test('the fallback cannot replace personal recipes or explicit tools, edits and unavailable services', () => {
  const custom = createQuantityPlanner('## ' + cups + '\n\n```genlet\n["notes"]\n```')
  assert.deepEqual(custom.planner(cups), [{ type: 'notes' }])
  for (const text of [
    '5분 집중 후 2분 휴식 타이머',
    '10분 2초 카운터',
    '3분에 7장씩 인쇄하면 2시간 30분 동안 몇 장?',
    '캐릭터 10명 중 4명을 삭제해 줘',
    '카메라로 8개 중 3개를 세어 몇 개가 남을지 확인해 줘',
    '오늘 20달러, 30유로 실시간 환율로 얼마야?',
    '알림 2개, 5시에 몇 분 남았어?',
  ])
    assert.deepEqual(planner.planner(text), plan(text), text)
  for (const text of [
    null,
    undefined,
    3,
    '값이 얼마야?',
    '오후 5시 30분에 알림이 몇 개였어?',
    '혈당이 200이면 인슐린 4단위를 쓰고 얼마나 더 투약할까?',
    '주가 8개 3개 최신 시세는 얼마야?',
    '사과 4개를 0명에게 나누면 얼마야?',
    '키위 3.5개와 사과 2개를 더하면 몇 개?',
    '4개와 3개가 몇 개야?\nbutton 공격 => x=0',
    '10원의 30%가 얼마야?',
    '몇 개? 1 2 3 4 5 6 7',
  ])
    assert.equal(designQuantities(text), null, text)
  assert.equal(planner.planner(cups, [{ type: 'unsupported' }]), null)
  assert.ok(!designQuantities('7개 중 3개 먹었어. 몇 개야?' + '가'.repeat(250)))
})
