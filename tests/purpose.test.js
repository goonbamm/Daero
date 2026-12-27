import test from 'node:test'
import assert from 'node:assert/strict'
import { compileOutline, createMachine, createSession, designGoal, plan } from '../public/index.js'
import { check } from '../research/purpose/diagnose.js'

function generated(text) {
  const app = plan(text)
  assert.equal(app?.length, 1, text)
  assert.equal(app[0].type, 'program', text)
  const design = designGoal(text)
  assert.ok(design?.outline, text)
  const { source } = app[0]
  const runtime = createMachine(source)
  assert.equal(compileOutline(design.outline, runtime.title), source)
  return { source, design, runtime }
}
function behaves(group, task, goal) {
  const { source } = generated(goal)
  const result = check({ group, task }, source)
  assert.ok(result.passed, goal + ' ' + result.reason + '\n' + source)
}

test('a shared expense problem implies a roster, repeat payments and equalization', () => {
  behaves('management', 'reconcile', '친구들이랑 여행 왔는데 누가 얼마를 냈는지 너무 헷갈려.')
  behaves(
    'management',
    'reconcile',
    '공동 작업 비용을 돌아가며 결제했더니 누구한테 얼마를 돌려줘야 할지 모르겠어'
  )
})

test('spoilage and other approaching dates suggest an ordered, resolvable history', () => {
  behaves('schedule', 'eatFirst', '냉장고에 있는 음식들이 자꾸 상해서 버리게 돼.')
  behaves('schedule', 'useFirst', '정기권 여러 장을 유효 기간이 지나기 전에 잊지 않고 쓰고 싶어')
})

test('a daily care log links work with a responsible person and flags duplicate entries', () => {
  const text = '우리 강아지가 약을 먹었는지 가족끼리 자꾸 헷갈려.'
  const { source } = generated(text)
  const result = check({ group: 'management', task: 'once' }, source)
  assert.ok(result.passed, result.reason + '\n' + source)
  assert.match(source, /이 탭|현재 탭/)
  assert.match(source, /처방|투약 지시|복약 지시/)
  assert.doesNotMatch(source, /\d+\s*(?:mg|밀리그램|정씩|알씩)/i)
  behaves(
    'management',
    'once',
    '같이 돌보는 새한테 오늘 누가 모이를 줬는지 몰라서 중복으로 주게 돼'
  )
})

test('more precise statements supersede partial speech and a new turn is separate', () => {
  const session = createSession()
  const turn = session.begin()
  const p = turn.preview('휴일마다 쓴 교통비를 기록하고 총지출을 보고')
  assert.equal(p.phase, 'preview')
  const initial = createMachine(p.visible[0].source)
  const f = initial.view.find((v) => v.kind === 'num' && /금액|지출|비용/.test(v.label))
  initial.set(f.label, 900)
  const action = initial.view.find((v) => v.kind === 'button' && v.enabled !== false)
  assert.ok(action)
  initial.press(action.id)
  const end = turn.commit('휴일마다 쓴 교통비를 기록하고 총지출을 보고 싶어')
  assert.equal(end.phase, 'committed')
  const updated = initial.fork(end.visible[0].source, { sameTurn: true })
  assert.ok(updated.view.some((v) => v.kind === 'show' && v.value === 900))
  const second = session.begin()
  second.preview('전시회 마감 날짜를 놓치지 않게')
  second.cancel()
  assert.deepEqual(session.state.committed, end.committed)
})

test('do not invent external effects, monetary transfers or permissions', () => {
  for (const text of [
    '가족 휴대전화에 중복 투약 알림 문자를 보내 줘',
    '친구들이 낸 비용을 정산하고 계좌로 송금해 줘',
    '예약 날짜를 내 온라인 달력에 연동해 줘',
    '카메라를 켜서 지금 남은 물건의 재고를 인식해',
    '결제 기록을 외부 서버에 전송하고 싶어',
  ]) {
    assert.equal(designGoal(text), null, text)
    assert.equal(plan(text), null, text)
  }
})

test('simple tool commands still select the original widget with polite request endings', () => {
  for (const text of [
    '지출 기록 만들어 줘',
    '지출 내역을 좀 보여 주세요',
    '새 소비 관리 열어 줄래?',
  ])
    assert.equal(plan(text)?.[0]?.type, 'tracker', text)
  assert.equal(plan('매일의 지출 기록을 남기고 합계를 알고 싶어')?.[0]?.type, 'program')
})

test('ground extents and units by their spoken role, independently of order and magnitude', () => {
  for (const [goal, expected] of [
    ['전시품 40개를 한 상자에 9개씩 담으면 몇 상자야?', 5],
    ['한 번에 9명씩 탈 수 있는데 총 33명을 옮기려면 몇 번 가야 할까?', 4],
    ['총 3명이 한 번에 8명씩 탈 수 있다면 몇 번 운행하면 될까?', 1],
  ]) {
    const { design, runtime } = generated(goal)
    assert.equal(design.examples.length, 0)
    assert.equal(runtime.view.find((v) => v.kind === 'show').value, expected)
  }
  const { design, runtime } = generated('장편을 매일 두 장씩 읽으면 다 읽는 데 며칠 걸릴까?')
  assert.deepEqual(design.examples, ['전체_장수'])
  runtime.set('전체_장수', 13)
  assert.equal(runtime.view.find((v) => v.kind === 'show').value, 7)
  assert.equal(runtime.read('하루_장수'), 2)
  runtime.set('하루_장수', 0)
  assert.equal(runtime.view.find((v) => v.kind === 'show').value, '—')
})

test('precedence does not change the direction of comparisons or invent a clock time', () => {
  const { design } = generated('대기 시간이 제일 긴 곳을 먼저 보여 주면 좋겠어')
  assert.match(design.outline, /desc /)
  const { runtime } = generated('석 달간 걷는 속도가 직전보다 얼마나 달라졌는지 궁금해')
  for (const value of [6, 4]) {
    runtime.set('속도', value)
    runtime.press('추가')
  }
  assert.equal(runtime.view.find((v) => v.kind === 'show').value, -2)
  const avg = generated('매일 청소 시간을 남기고 평균 몇 시간 쓰나 알고 싶어')
  assert.match(avg.design.outline, /날짜@.*mean 소요_시간/)
  assert.doesNotMatch(avg.design.outline, /시각/)
})
