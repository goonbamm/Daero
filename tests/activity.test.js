import assert from 'node:assert/strict'
import test from 'node:test'
import { inferActivity } from '../public/activity.js'
import { createMachine } from '../public/program.js'

function program(text) {
  const proposal = inferActivity(text)
  assert.ok(proposal, text)
  return ['app ' + text, ...proposal.lines].join('\n')
}

test('a timed sport tracks minutes, a change and an improvement rather than counts', () => {
  const early = createMachine(program('매주 조깅을 해'))
  for (const minutes of [21, 19, 16]) {
    early.set('측정값_분', minutes)
    early.press('기록')
  }
  const final = early.fork(program('일주일마다 조깅을 해. 기록이 좋아지는지 궁금해'), {
    sameTurn: true,
  })
  assert.deepEqual(final.read('entries'), [21, 19, 16])
  assert.equal(final.view.find((v) => v.label === '단축').value, 5)
  assert.equal(final.view.find((v) => v.label === '처음과 차이').value, -5)
  assert.equal(
    final.view.find((v) => v.label === '합계'),
    undefined
  )
  assert.ok(final.undo())
  assert.deepEqual(final.read('entries'), [21, 19])
})

test('a changing venue or a revised partner noun preserves entries and rounds', () => {
  let app = createMachine(program('수업마다 다른 친구와'))
  for (const name of ['채원', '진', '우재', '강']) {
    app.set('이름', name)
    app.press('추가')
  }
  for (const [i, revision] of [
    '수업마다 다른 친구랑 짝을 지어',
    '체육 시간마다 다른 친구랑 짝을 지어 훈련하고 싶어',
    '수업마다 다른 친구와 연습할래',
  ].entries()) {
    app = app.fork(program(revision), { sameTurn: true })
    assert.equal(app.read('entries').length, 4)
    assert.equal(app.read('turns'), i - 1)
    assert.ok(app.press('다음 조합'))
  }
  assert.equal(app.press('다음 조합'), false)
})

test('fair assignments rotate through the roster and restart', () => {
  const app = createMachine(program('설거지를 맡을 사람을 돌아가며 정해 줘'))
  for (const person of ['여름', '봄', '겨울']) {
    app.set('이름', person)
    app.press('추가')
  }
  for (const person of ['여름', '봄', '겨울', '여름']) {
    assert.equal(app.view.find((v) => v.label === '이번 차례').value, person)
    app.press('다음 차례')
  }
})

test('inventory logs both changes and preserves stock through spacing corrections', () => {
  const app = createMachine(program('매장 우유가 몇병 남았나'))
  app.set('수량', 17)
  app.press('추가')
  const later = app.fork(program('매장에 우유가 몇 병 남았나 볼래'), { sameTurn: true })
  later.set('수량', 4)
  later.press('사용')
  assert.equal(later.read('total'), 13)
  later.set('수량', 15)
  assert.equal(later.press('사용'), false)
})

test('ballots and outstanding loans use distinct, stable schemas', () => {
  const app = createMachine(program('메뉴를 다수결로'))
  app.set('후보', '가')
  app.press('추가')
  const next = app.fork(program('메뉴를 투표로 뽑을래'), { sameTurn: true })
  assert.deepEqual(next.read('entries'), [['가', 0]])
  const lending = next.fork(program('자전거를 누구한테 빌려줬는지'), { sameTurn: true })
  assert.deepEqual(lending.read('entries'), [])
  lending.set('이름', '수영')
  lending.set('물건', '자전거')
  lending.press('추가')
  const final = lending.fork(program('누구한테 자전거를 빌려줬는지 기억하고 싶어'), {
    sameTurn: true,
  })
  assert.deepEqual(final.read('entries'), [['수영', '자전거']])
  final.press('누르면 완료', 0)
  assert.deepEqual(final.read('entries'), [])
})

test('declines incompatible units, payment terms and alternative intended operations', () => {
  for (const text of [
    '이번 주 역할',
    '판매점 물건 몇 개를 조립하면 몇 개를 만들까?',
    '창고에서 몇 장이나 쓰면 끝나니?',
    '운동 모임에서 같이 달리는 일정',
    '수영 기록을 초 단위로 모을래',
    '내가 빌려준 돈과 이자를 기록',
    '조별로 투표율을 알고 싶어',
    '누가 가장 많이 소설책을 빌려갔어?',
    '설거지 당번을 무작위로 정하자',
    '회원들이 받은 표 차이와 투표율',
    '공평하게 나눠',
    '남은 건강 음료를 몇 병씩 나눠야 할까',
    '수영장 입장 횟수를 기록하고 싶어',
    '달리기 기록을 10초 줄이는 게 목표',
  ])
    assert.equal(inferActivity(text), null, text)
})
