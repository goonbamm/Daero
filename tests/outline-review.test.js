import test from 'node:test'
import assert from 'node:assert/strict'
import {
  preferOutline,
  clippedQuestion,
  confirmsPrice,
  competingDraft,
  confirmsDraft,
} from '../public/outline-review.js'
import { proposalFor } from '../public/schema.js'
import { designGoal, plan } from '../public/index.js'

test('a competing collection needs confirmation of the entire earlier calculation', () => {
  const first = '야시장에서 주스를 얼마나 팔아'
  const short = first + ' 차례'
  const draft = short + ' 수납 또 건질까'
  const final = first + '야 참가비라도 건질까?'
  const shown = proposalFor(plan(first, [], undefined, true))
  const interim = (text) => proposalFor(plan(text, [], undefined, true))
  const primary = designGoal(draft),
    verified = designGoal(final)
  assert.ok(competingDraft(first, short, shown, () => interim(short)))
  assert.ok(confirmsDraft(first, draft, final, primary, verified, shown))
  assert.ok(!confirmsDraft(first, draft, final, primary, null, shown))
  assert.ok(!confirmsDraft(first, draft, final, primary, verified, null))
  assert.ok(!confirmsDraft(first, draft, final.replace('주스', '차'), primary, verified, shown))
  assert.ok(
    !confirmsDraft(first, draft, final.replace('건질까', '꿔야지'), primary, verified, shown)
  )
  assert.ok(
    !confirmsDraft(
      first,
      draft,
      final,
      primary,
      { ...verified, source: verified.source.replace('30', '90') },
      shown
    )
  )
  for (const s of [
    ' 아니야',
    ' 말고',
    ' 10명',
    ' 추가',
    ' 바꿔 줘',
    ' 7천 원',
    ' 버튼',
    ' 그리고 차례도 정해 줘',
  ]) {
    assert.ok(!competingDraft(first, short + s, shown, () => primary), s)
    assert.ok(
      !confirmsDraft(
        first,
        draft,
        final.replace('건질까', s + ' 건질까'),
        primary,
        verified,
        shown
      ),
      s
    )
  }
})

test('an unrelated formula, a stateful preview or an incomplete anchor cannot veto an update', () => {
  const start = '아직 얼마나 달릴 수 있을까'
  const later = start + ' 나중 차례'
  const features = ['length=pace*hours']
  const measured = {
    source: 'app 남은 거리\nnum pace = 7\nnum hours = 2\nshow 거리 = pace*hours',
    features,
    score: 0.93,
  }
  const same = {
    source: 'app 기록\ntext 이름 = ""\nbutton 비우기 => 이름=""',
    features: ['write', ...features],
  }
  assert.ok(competingDraft(start, later, measured, () => same))
  assert.ok(!competingDraft('얼마', '얼마 후에', measured, () => same))
  assert.ok(
    !competingDraft(start, later, measured, () => ({
      ...same,
      features: ['write', 'length=speed*duration'],
    }))
  )
  assert.ok(
    !competingDraft(
      start,
      later,
      { ...measured, source: measured.source + '\nstate extra = 10' },
      () => same
    )
  )
  assert.ok(!competingDraft(start, later, measured, () => null))
  assert.ok(!competingDraft(start, later, measured, () => measured))
})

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

test('an acoustic restart must repeat the end of an ungrounded calculation', () => {
  const start = '가로 세로로 직사각형의 넓이가 얼'
  const idea = designGoal(start)
  assert.equal(clippedQuestion(start, '넓이가 얼마야?', idea), true)
  assert.equal(clippedQuestion(start, '넓이가 얼', idea), true)
  for (const t of [
    '도착 시간이 얼마야?',
    '넓이가 얼마냐고 말고',
    '넓이가 얼마 20미터',
    '넓이가 달라졌어',
    '넓이가 얼마야 아니지',
  ]) {
    assert.equal(clippedQuestion(start, t, idea), false, t)
  }
  assert.equal(
    clippedQuestion(start, '넓이가 얼마야?', designGoal('책을 빌려준 걸 잊어버려')),
    false
  )
})

test('allow a revised final consonant at the boundary but reject a changed word or number', () => {
  const request = '두 지점에서 서로를 향해 걸어가면 어'
  const idea = proposalFor(plan(request, [], undefined, true))
  assert.ok(idea.features.includes('motion:parallel'))
  assert.ok(clippedQuestion(request, '걸어가면 얼마 만에 만날까?', idea))
  assert.ok(clippedQuestion('두 지점에서 서로를 향해 걸어가', '걸어', idea))
  for (const suffix of [
    '달려가면 얼마',
    '걸어가면 말고',
    '걸어가면 몇 시',
    '걸어가면 얼마 뒤에 8km',
    '걸어가면 얼마? 취소',
    '걸어가면 어제였지',
  ])
    assert.equal(clippedQuestion(request, suffix, idea), false, suffix)
})

test('require agreement on all measurement fields before choosing a fuller price hypothesis', () => {
  const primary = '정사각형 울타리에 미터 단위로 철망을'
  const full = '정사각형 울타리에 미터 단위로 파는 철망을 두르면 비용은?'
  const partial = designGoal(primary)
  const preview = proposalFor(plan(primary, [], undefined, true))
  const revision = designGoal(full)
  assert.equal(partial.features.includes('ask:총비용_원'), false)
  assert.ok(preview.features.includes('ask:총비용_원'))
  assert.ok(confirmsPrice(primary, full, partial, revision, preview))
  for (const other of [
    full.replace('정사각형', '직사각형'),
    full + ' 아니야',
    full + ' 20원',
    full.replace('파는 ', ''),
  ])
    assert.equal(confirmsPrice(primary, other, partial, designGoal(other), preview), false, other)
  assert.equal(confirmsPrice(primary, full, partial, revision, partial), false)
  assert.equal(confirmsPrice(primary, full, partial, revision, null), false)
  assert.equal(
    designGoal(primary + ' 두르면 길이만 얼마일까?')?.features.includes('ask:총비용_원'),
    false
  )
})

test('a known starting point does not answer a request for a meeting location', () => {
  const idea = designGoal('두 지점에서 서로를 향해 걸어가면 언제 만날까?')
  assert.ok(idea?.features.includes('motion:parallel'))
  const place = designGoal('두 지점에서 서로를 향해 걸어가면 어느 지점에서 만날까?')
  assert.ok(!place?.features?.includes('motion:parallel'))
})
