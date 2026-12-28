import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createMachine } from 'realtime-genapp'
import { designRecords } from 'realtime-genapp/records'
import { previewBook, preferBook } from '../public/record-review.js'
import { startSpeech } from '../voice-bridge.js'
import { timeline } from '../research/conversation/timing.js'

const incomplete = '지역이 영동인 농장의 중량'
const text = incomplete + '합계'
const next = designRecords(text)
const other = designRecords('기간이 3 이상인 항목의 평균요금')
test('a record draft may extend the same speech but cannot erase edits, a number or a condition', () => {
  assert.equal(next.query.op, 'sum')
  assert.equal(next.query.target, '중량')
  assert.equal(other.query.op, 'mean')
  assert.equal(other.query.target, '요금')
  assert.equal(previewBook(incomplete, text, next, null, false), true)
  assert.equal(previewBook(incomplete, text, next, other, true), false)
  assert.equal(previewBook(incomplete, text, next, next, true), true)
  assert.equal(
    previewBook('기간이 3 이상', '기간이 23 이상인 항목의 평균요금', other, null, false),
    false
  )
  assert.equal(previewBook(incomplete, text + ' 말고', next, null, false), false)
  assert.equal(previewBook('다른 작업', text, next, null, false), false)
  const two = designRecords('파란 제품 중 재고가 열 개 미만인 상품의 이름을 보고 싶어.')
  assert.equal(previewBook(incomplete, text, next, two, false), false)
})

test('select only an intact alternative with stable numbers and conditions', () => {
  const a = '기간이 3 이상인 항목의 평균요금'
  const b = a.replace('3', '8')
  const change = designRecords(b)
  assert.equal(preferBook(incomplete, text, null, next, null, false), true)
  assert.equal(preferBook(incomplete, text, null, next, other, true), false)
  assert.equal(preferBook(incomplete, text + ' 대신', null, next, null, false), false)
  assert.equal(preferBook(a, b, null, change, null, false), false)
  assert.equal(preferBook(a, b, other, change, null, false), false)
  assert.equal(preferBook(a, a, other, other, other, false), false)
  const list = {
    ...next,
    source: 'older',
    query: { ...next.query, op: 'list', target: '중량업계' },
  }
  const wrong = {
    ...list,
    query: { ...list.query, where: [{ column: '지역', cmp: '=', value: '영덕' }] },
  }
  assert.equal(preferBook(incomplete + '업계', text, list, next, null, false), true)
  assert.equal(preferBook(incomplete + '업계', text, wrong, next, null, false), false)
  assert.equal(preferBook(incomplete + '업계', text, list, null, null, false), false)
})

test('early record speech review requires its paired Korean transducers', async () => {
  const options = {
    model: 'test',
    review: 'other',
    zipformer: true,
    early: true,
    operators: true,
    tail: true,
    drafts: true,
  }
  for (const setting of [
    { language: 'en' },
    { review: null },
    { early: false },
    { zipformer: false },
    { tail: false },
    { drafts: false },
  ]) {
    await assert.rejects(startSpeech({ ...options, ...setting }), TypeError)
  }
})

test('a disappearing frame or a final program that fails its actions earns no stable time', () => {
  const fields = createMachine(next.source)
    .view.filter((v) => ['num', 'text'].includes(v.kind))
    .map(({ label, kind, value }) => ({ label, kind, value, visible: true }))
  const screen = { text, title: next.caption, fields, buttons: ['기록'], output: true }
  const ok = (at) => ({ at, screen })
  const miss = { at: 1101, screen: { ...screen, output: false } }
  const log = {
    duration: 1000,
    ended: 1020,
    frames: [ok(990), miss, ok(1251)],
    actions: { passed: 10, reason: null },
  }
  const grade = timeline(log, next.query)
  assert.equal(grade.stable, 251)
  assert.deepEqual(grade.transient, [true, false, true, true])
  assert.deepEqual(grade.usable, [false, false, true, true])
  for (const patch of [
    { error: 'interrupted' },
    { actions: { reason: 'defaults', passed: 0 } },
    { frames: [ok(990), miss] },
  ]) {
    const failed = timeline({ ...log, ...patch }, next.query)
    assert.equal(failed.stable, null)
    assert.equal(failed.regressed, true)
    assert.ok(failed.usable.every((v) => !v))
  }
})
