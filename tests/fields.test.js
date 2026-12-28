import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { loadModels } from '../research/fields/weights.js'
import { design, program } from '../research/fields/design.js'
import { compile } from '../research/fields/compile.js'
import { unpack } from '../research/fields/model.js'
import { probes, mismatch, check } from '../research/fields/check.js'
import { preview, journal } from '../research/fields/journal.js'
import { qualify, normalized } from '../research/fields/corpus.js'
import { sample, select } from '../research/fields/study.js'
import { retrieve } from '../research/fields/retrieve.js'
import { startSpeech } from '../voice-bridge.js'

const models = loadModels()
const ask = (s) => design(models, s)
const q = (op, target, ...where) => ({
  op,
  target,
  where: where.map(([column, cmp, value]) => ({ column, cmp, value: String(value) })),
})
const records = [
  ['등급이 골드인 회원의 결제 금액 합계가 궁금해', q('sum', '결제 금액', ['등급', '=', '골드'])],
  ['서울 지점의 평균 대기 시간은?', q('mean', '대기 시간', ['지점', '=', '서울'])],
  [
    '색상이 파랑인 제품 중 재고가 열 개 미만인 이름은?',
    q('list', '이름', ['색상', '=', '파랑'], ['재고', '<', 10]),
  ],
  ['계약 상태가 대기인 건이 총 몇 건이야?', q('count', null, ['계약 상태', '=', '대기'])],
  [
    '온도가 25 이상이고 습도가 60 미만일 때 생장률 평균',
    q('mean', '생장률', ['온도', '>=', 25], ['습도', '<', 60]),
  ],
  [
    '지점이 홍대이고 수량이 10개 이상이면 매출 합계는?',
    q('sum', '매출', ['지점', '=', '홍대'], ['수량', '>=', 10]),
  ],
  ['지역이 광주인 업체의 최저 견적은 얼마야?', q('min', '견적', ['지역', '=', '광주'])],
  ['기온이 30도를 넘는 날의 최대 전력량', q('max', '전력량', ['기온', '>', 30])],
  [
    'What is the average fermentation time where the cultivar is Avanta?',
    q('mean', 'fermentation time', ['cultivar', '=', 'Avanta']),
  ],
  [
    'How many orders where city is Seoul and quantity is greater than 9?',
    q('count', null, ['city', '=', 'Seoul'], ['quantity', '>', 9]),
  ],
  [
    'What is the total rainfall when town is Ocean Hills?',
    q('sum', 'rainfall', ['town', '=', 'Ocean Hills']),
  ],
  ['What is the minimum width where brand is silver?', q('min', 'width', ['brand', '=', 'silver'])],
]
test('an editable program follows from a question without any field metadata', () => {
  for (const [text, query] of records) {
    const result = ask(text)
    assert.equal(mismatch(query, result?.query), null, text)
    assert.deepEqual(check(query, result.source, result.ko), {
      reason: null,
      passed: probes(query).length,
    })
    assert.equal(result.machine.read('_rows').length, 0)
  }
})
test('copying a notebook requires matching roles and ordered field types', () => {
  const storage = journal()
  const current = storage.open(ask(records[1][0]))
  const demo = preview(current)
  assert.equal(demo.machine.read('_rows').length, 4)
  storage.save(demo)
  assert.equal(storage.list().length, 0)
  const prior = current.machine
  assert.equal(prior.read('_rows').length, 0)
  prior.set(current.columns[0].key, 15)
  prior.press('기록')
  storage.save(current)
  const next = storage.open(ask('서울 지점의 대기 시간 합계는?'))
  assert.equal(next.machine.read('_rows').length, 1)
  assert.equal(next.machine.read('_edit'), -1)
  next.machine.press('기록')
  storage.save(next)
  assert.equal(prior.read('_rows').length, 1)
  assert.equal(storage.open(ask(records[1][0])), current)
  const text = program('names', q('list', '대기 시간', ['지점', '=', '서울']), true)
  assert.equal(storage.open(text).machine.read('_rows').length, 0)
  const two = program(
    'volume',
    q('sum', '대기 시간', ['지점', '=', '서울'], ['무게', '>=', 2]),
    true
  )
  assert.equal(storage.open(two).machine.read('_rows').length, 0)
})
test('case-expanding strings still support 100 records, three conditions, edits and an undo', () => {
  const item = program(
    'test',
    q('list', 'Title', ...['One', 'Two', 'Three'].map((x) => [x, '=', 'Open'])),
    false
  )
  const m = item.machine
  for (const x of item.columns) m.set(x.key, 'İ'.repeat(80))
  for (const x of item.filters) m.set(x.filter, 'İ'.repeat(80))
  for (let i = 0; i < 100; i++) assert.ok(m.press('Add'))
  assert.equal(m.press('Add'), false)
  assert.equal(m.read('_found').length, 100)
  m.press('Records', 99)
  m.set(item.columns[0].key, 'New')
  assert.ok(m.press('Save'))
  assert.equal(m.read('_found')[99][0], 'New')
  assert.ok(m.undo())
  assert.equal(m.read('_found')[99][0], 'İ'.repeat(80))
})
test('all comparisons expose a working boundary, even for long labels', () => {
  for (const cmp of ['=', '<', '>', '<=', '>=']) {
    const query = q('max', 'A'.repeat(24), ['B'.repeat(24), cmp, '99999999.9876'])
    assert.equal(check(query, compile(query)).reason, null)
  }
  const query = q('mean', 'Name', ['City', '=', 'Paris'], ['Weight', '>', 3])
  assert.equal(
    check(query, compile(query).replace('mean(_numbers)', 'sum(_numbers)')).reason,
    'answer'
  )
  assert.equal(check(query, compile(query).replace('>Above_', '>=Above_')).reason, 'answer')
  const maximum = { ...query, op: 'max' }
  assert.equal(
    check(maximum, compile(maximum).replace('remove(_rows,_edit)', '_rows')).reason,
    'history'
  )
})
test('unsupported requests, unsafe values and invalid model binaries cannot publish actions', async () => {
  for (const text of [
    null,
    42,
    '',
    '풋살 경기 만들어줘',
    '백신 맞은 사람 찾아줘',
    'How many items where location is Seoul or city is New York?',
    '가'.repeat(320),
    'How many\nitems?',
    '<script>alert(1)</script>',
  ])
    assert.equal(ask(text), null)
  for (const query of [
    q('sum', 'sum', ['SUM', '=', 'a']),
    q('sum', 'bad\nname', ['Cost', '>', 1]),
    q('count', null, ['X', '>', 'apple']),
    q('min', 'x', ['Y', '=', 'a"; row=0']),
    q('max', 'a', ['x', '<', 'Infinity']),
    q('list', 'x', ['y', '==', '2']),
    q('list', 'x'),
  ])
    assert.equal(compile(query), null)
  const weights = readFileSync(new URL('../research/fields/words.bin', import.meta.url))
  for (const bin of [
    1,
    Buffer.alloc(99),
    weights.subarray(0, -4),
    Buffer.concat([weights, Buffer.from([0])]),
  ])
    assert.throws(() => unpack(bin))
  await assert.rejects(startSpeech({ model: 'none', drafts: true }), /tail/)
})
test('selection requires unique visible literals and drops earlier and local repeats', () => {
  const data = {
    id: 3,
    question: 'What is the average depth when region is West?',
    headers: ['Depth', 'Region'],
    target: { agg: 5, sel: 0, conds: [[1, 0, 'West']] },
  }
  const row = qualify(data)
  assert.equal(row.query.op, 'mean')
  assert.equal(
    qualify({ ...data, question: 'What is the average depth in the West?' }),
    'unmentionedOrAmbiguous'
  )
  assert.equal(
    qualify({ ...data, question: 'What is the depth when region West is West?' }),
    'unmentionedOrAmbiguous'
  )
  const newer = qualify({
    ...data,
    id: 5,
    headers: ['Price', 'Region'],
    question: 'What is the average price when region is East?',
    target: { ...data.target, conds: [[1, 0, 'East']] },
  })
  const train = { rows: [row], all: new Set([normalized(row.question)]) }
  const selected = select(train, null, { rows: [row, newer, { ...newer, id: 6 }] }).map(
    (r) => r.info
  )
  assert.deepEqual(
    selected.map((x) => x.duplicate),
    ['earlier', null, 'local']
  )
  assert.equal(selected[1].unknown, 1)
  assert.equal(selected[1].form, false)
  assert.deepEqual(sample(selected, 'dev'), [5])
  const nearest = retrieve([row], models.en[0].dict)
  assert.equal(mismatch(newer.query, nearest(newer.question).query), null)
})
