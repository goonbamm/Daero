import assert from 'node:assert/strict'
import test from 'node:test'
import { createMachine, compileOutline, designGoal, plan } from '../public/index.js'
import { quantities } from '../public/ground.js'

test('multi-line entries clear only after a successful append and retain undo', () => {
  const r = createMachine(compileOutline('작성자 본문* | let 글자수=len(trim(본문)) | sum 글자수'))
  const view = (kind) => r.view.find((v) => v.kind === kind)
  const text = '상권 분석\n모집단 24명'
  const input = () => r.view.find((v) => v.multiline)
  assert.ok(r.set('본문', text))
  assert.equal(r.press('추가'), false)
  assert.equal(input().value, text)
  r.set('작성자', '희진')
  assert.ok(r.press('추가'))
  assert.equal(input().value, '')
  assert.equal(view('text').value, '희진')
  assert.equal(view('show').value, text.length)
  assert.ok(r.undo())
  assert.equal(input().value, text)
  assert.equal(view('list').value.length, 0)
  assert.throws(() => r.set('본문', '가'.repeat(513)), RangeError)
  assert.equal(input().value, text)
})

test('a new relation with the same title cannot inherit unpaired completion flags', () => {
  const start = compileOutline('작업 | done 선택', '동일 제목')
  const a = createMachine(start)
  a.set('작업', '예전 값')
  a.press('추가')
  a.press(a.view.find((v) => v.kind === 'list').id, 0)
  const get = (m) => m.view.filter((v) => v.kind === 'list').map((v) => v.value.length)
  assert.deepEqual(get(a), [0, 1])
  assert.deepEqual(get(a.fork(start)), [0, 1])
  for (const next of ['이름 | done 선택', '작업 | done 납부']) {
    const b = a.fork(compileOutline(next, '동일 제목'))
    assert.deepEqual(get(b), [0, 0])
    b.set(b.view.find((v) => v.kind === 'text').label, '새 값')
    assert.ok(b.press('추가'))
    assert.deepEqual(get(b), [1, 0])
  }
  assert.deepEqual(get(a), [0, 1])
})

test('new balance columns cannot retain names from an unrelated earlier group', () => {
  const source = (label) =>
    compileOutline(
      '사람 ' + label + '# | roster 사람 | by 사람 | sum ' + label + ' | center',
      '정산'
    )
  const a = createMachine(source('선결제'))
  a.set('사람', '돌담')
  a.press('참여자 추가')
  const count = (m) => m.view.find((v) => v.kind === 'table').value.length
  assert.equal(count(a.fork(source('선결제'))), 1)
  assert.equal(count(a.fork(source('결제액'))), 0)
})

test('all weekday offsets, leap days and a two-week cadence are calendar calculations', () => {
  for (const [j, day] of [...'월화수목금토일'].entries()) {
    const d = designGoal('다음 달부터 매주 ' + day + '요일에 수영을 하고 싶어')
    assert.ok(d?.outline, day)
    const m = createMachine(d.source)
    const out = () => m.view.filter((v) => v.kind === 'show').map((v) => v.value)
    assert.equal(out()[0], '—')
    m.set('시작일', '2024-02-26') // Monday
    const start = Date.UTC(2024, 1, 26 + j)
    assert.deepEqual(
      out(),
      [0, 7, 14, 21].map((s) => new Date(start + s * 86400000).toISOString().slice(0, 10))
    )
    m.set('시작일', '9999-12-31')
    assert.equal(out()[1], '—')
  }
  const a = plan('격주 일요일에 모임을 열고 싶어요')
  assert.ok(a)
  const r = createMachine(a[0].source)
  r.set('시작일', '2024-12-29')
  assert.deepEqual(
    r.view
      .filter((v) => v.kind === 'show')
      .map((v) => v.value)
      .slice(0, 2),
    ['2024-12-29', '2025-01-12']
  )
})

test('do not present personal preference or a calendar time as a quantity without evidence', () => {
  for (const t of [
    '나는 꽃을 보면서 기분이 좋아지는 걸 느껴',
    '그냥 조용히 책을 읽고 싶어',
    '시작할 일을 결정하지 못했어',
  ]) {
    assert.ok(!designGoal(t)?.features.includes('target'), t)
  }
  for (const t of [
    '이 카메라로 내 체온이 38도가 넘는지 자동으로 측정해',
    '센서로 체온이 37도 이상이면 열인지 알려줘',
  ]) {
    assert.ok(!designGoal(t)?.outline?.includes('온도_도'), t)
  }
  for (const s of [
    '메모* | done bad!',
    '내용* | done item another',
    '내용* | asc 내용',
    '이름# | done _unsafe?',
  ])
    assert.equal(compileOutline(s), null, s)
})

test('an explicit reference period scopes ranked averages before grouping, with editable boundaries', () => {
  const d = designGoal(
    '이번 주에 선수마다 걸린 시간이 달라서 평균 시간이 제일 짧은 사람이 누구인지 궁금해'
  )
  assert.match(d.outline, /during 날짜 week 기준일/)
  const m = createMachine(d.source)
  const table = () => m.view.find((v) => v.kind === 'table').value
  for (const [person, day, value] of [
    ['온', '2024-12-29', 90],
    ['온', '2024-12-30', 11],
    ['미', '2025-01-02', 20],
    ['온', '2025-01-05', 3],
    ['미', '2025-01-06', 8],
  ]) {
    m.set('사람', person)
    m.set('날짜', day)
    m.set('시간_분', value)
    assert.ok(m.press('추가'))
  }
  assert.deepEqual(table(), [])
  m.set('기준일', '2025-01-01')
  assert.deepEqual(table(), [
    ['온', 7],
    ['미', 20],
  ])
  m.set('기준일', '2025-01-06')
  assert.deepEqual(table(), [['미', 8]])
  assert.equal(m.view.find((v) => v.kind === 'list').value.length, 5)
})

test('Korean word boundaries disambiguate calendar references and pending deadlines', () => {
  assert.deepEqual(quantities('이달'), [])
  for (const text of ['두 달', '이 개월', '2달', '이달러'])
    assert.equal(quantities(text)[0]?.value, 2, text)
  const compare = designGoal(
    '선수마다 완주 시간이 달라서 평균 시간이 제일 짧은 사람이 누구인지 알려줘'
  )
  assert.match(compare.outline, /by 사람 \| mean 시간_분 \| asc 시간_분/)
  assert.doesNotMatch(compare.outline, /during/)
  for (const prefix of ['이달', '이번 달'])
    assert.match(
      designGoal(prefix + '에 쓴 돈을 기록해서 총 지출을 알고 싶어').outline,
      /during 날짜 month 기준일/
    )
  assert.match(
    designGoal('유통기한을 적는데도 뭐부터 먹을지 구분이 잘 안 돼').outline,
    /asc 소비기한 \| done/
  )
})
