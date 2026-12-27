import test from 'node:test'
import assert from 'node:assert/strict'
import { preferOutline } from '../public/outline-review.js'
import { designGoal } from '../public/index.js'

test('accept a complete alternative with a compatible prefix and additional evidence', () => {
  const s = '오늘부터 며칠'
  const t = s + ' 남았는지 보자'
  const b = designGoal(t)
  assert.ok(b?.outline)
  assert.ok(preferOutline(s, t, null, b, { interim: true }))
  assert.ok(preferOutline('오늘부터 남았는지 보자', t, null, b))
  assert.equal(preferOutline('오늘부터 남았는지 보자', t, null, b, { interim: true }), false)
  assert.equal(preferOutline('시험이 끝나면', t, null, b), false)
})

test('no speculative numeric or semantic correction, no loss of fields on an edited branch', () => {
  const primary = '도구를 빌린 사람'
  const secondary = primary + '에게 반납 기한이 있어'
  const b = designGoal(secondary)
  assert.ok(b?.outline)
  assert.equal(preferOutline(primary, secondary, null, b, { edited: true }), false)
  assert.equal(
    preferOutline(primary, secondary, null, b, {
      edited: true,
      visible: designGoal('우리 강아지가 약을 먹었는지 헷갈려'),
    }),
    false
  )
  for (const added of [' 이만 원', ' 20000원', ' 아니야', ' 지워', ' 말고', ' 정정할게']) {
    assert.equal(preferOutline(primary, secondary + added, null, b), false, added)
  }
  const expense = designGoal('세일 가격만 아는데 할인율이 있으면 원래 가격이 얼마일까?')
  assert.equal(preferOutline(primary, secondary, expense, b), false)
  const other = designGoal('매일 성적을 적고 내 평균 점수를 확인하고 싶어')
  assert.equal(preferOutline(primary, secondary, other, b), false)
  assert.equal(preferOutline(primary, secondary, b, b), false)
})
