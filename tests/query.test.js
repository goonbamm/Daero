import test from 'node:test'
import assert from 'node:assert/strict'
import { createMachine, createSession, plan } from '../public/index.js'
import { proposalFor } from '../public/schema.js'
import { describeQuery, reviseQuery } from '../public/query.js'

const request =
  '건조장별로 매일 한 번만 작업 시간을 기록하고 건조장 평균이 가장 짧은 곳을 보고 싶어'
const table = (m) => m.view.find((v) => v.kind === 'table').value
test('a natural follow-up changes only the active readout and preserves recorded observations', () => {
  const session = createSession()
  const first = session.begin().commit(request)
  assert.match(first.design.outline, /mean /)
  const q = describeQuery(first.design)
  assert.match(q.descriptions.join(' '), /중복/)
  assert.ok(q.suggestions.includes('합계로 바꿔 줘'))
  const m = createMachine(first.design.source)
  for (const [k, num, d] of [
    ['A', 8, 1],
    ['B', 12, 1],
    ['A', 10, 2],
  ]) {
    m.set('건조장_이름', k)
    m.set('날짜', '2032-04-0' + d)
    m.set('시간_분', num)
    m.press('추가')
  }
  assert.deepEqual(table(m), [
    ['A', 9],
    ['B', 12],
  ])
  const rerank = session.begin()
  const preview = rerank.preview('평균 대신 합계로 보여줘')
  assert.match(preview.design.outline, /sum /)
  const active = m.fork(preview.design.source)
  assert.deepEqual(table(active), [
    ['B', 12],
    ['A', 18],
  ])
  assert.deepEqual(table(m), [
    ['A', 9],
    ['B', 12],
  ])
  rerank.cancel()
  assert.equal(session.state.design.source, first.design.source)
  const final = session.begin().commit('합계로 바꿔줘')
  const changed = m.fork(final.design.source)
  const sort = session.begin().commit('높은 순으로 정렬해줘')
  const next = changed.fork(sort.design.source)
  assert.deepEqual(table(next), [
    ['A', 18],
    ['B', 12],
  ])
  assert.equal(next.press('추가'), false)
  assert.ok(next.undo())
  assert.deepEqual(table(next), [
    ['B', 12],
    ['A', 8],
  ])
})

test('a following utterance cannot rewrite an invariant or borrow a previous query by accident', () => {
  const original = plan(request)
  for (const text of [
    '합계 대신 평균으로 바꿔',
    '합계를 봐서 송금해',
    '사람별로 여행 경비를 보고 싶어',
    '필드를 없애고 합계로 바꿔 줘',
    '내림차순이 뭔지 알려줘',
  ])
    assert.equal(reviseQuery(text, original), null)
  const roster = plan('친구들끼리 낸 여행 비용을 정산할래')
  assert.match(proposalFor(roster).outline, /center/)
  assert.equal(reviseQuery('평균으로 바꿔줘', roster), null)
  assert.equal(reviseQuery('평균으로 바꿔줘', structuredClone(original)), null)
})

test('distinct problems do not reuse private rows just because all fields and operations match', () => {
  const a = plan('매일 공원에서 본 참새 수량을 기록하고 싶어')
  const b = plan('매일 창고에서 본 장비 수량을 기록하고 싶어')
  const machine = createMachine(a[0].source)
  machine.set('날짜', '2031-02-22')
  assert.ok(machine.press('추가'))
  const next = machine.fork(b[0].source)
  assert.notEqual(machine.title, next.title)
  assert.deepEqual(next.read('_rows'), [])
})
