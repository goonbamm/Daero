// Exercise a small set of concrete actions on the *actual* open-goal proposals.
// This is a case audit. It does not turn inspections into a blind benchmark.
import { createMachine } from '../../../../public/program.js'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const { records } = JSON.parse(readFileSync(process.argv[2]))
const machine = (r, mode) => createMachine(r[mode].specs[0].source)
const view = (m, kind) => m.view.find((x) => x.kind === kind).value
function add(m, input) {
  for (const [name, value] of Object.entries(input)) assert(m.set(name, value))
  assert(m.press('추가'))
}
const checks = {}
for (const model of ['typedPublic', 'typedResearch', 'asrPublic', 'asrResearch']) {
  const typed = model.startsWith('typed')
  const audited = {}
  for (const index of [11, 15, 27]) {
    const row = records[index - 1]
    if (!typed) {
      assert.deepEqual(row[model].specs, [])
      continue
    }
    const m = machine(row, model)
    assert(m.set('대상', '장미') && m.set('날짜', '2026-10-19'))
    assert(!m.press('추가')) // the extra operator name is mandatory
    assert(m.set('담당자', '청') && m.press('추가'))
    add(m, { 대상: '난초', 날짜: '2026-10-20', 담당자: '홍' })
    const values = view(m, 'list')
    assert.deepEqual(
      values.map((v) => v.slice(0, 2)),
      [
        ['장미', '2026-10-19'],
        ['난초', '2026-10-20'],
      ]
    )
    audited[row.id] = { datesInCurrentTab: values, operatorNameRequired: true }
  }
  if (typed) {
    const m = machine(records[11], model)
    for (const [name, date] of [
      ['청', '2026-10-19'],
      ['홍', '2026-10-20'],
      ['청', '2026-10-20'],
    ]) {
      add(m, { 참여자: name, 가능한_날짜: date })
    }
    const common = view(m, 'table')
    assert.deepEqual(common, [
      ['2026-10-20', 2, '모두 해당'],
      ['2026-10-19', 1, '일부'],
    ])
    audited[records[11].id] = { common }
  }
  const bill = machine(records[13], model)
  assert(bill.set('총액_원', 24000))
  const initial = view(bill, 'show')
  assert.equal(bill.read('인원'), 3)
  assert.equal(initial, 8000)
  assert(bill.set('인원', 2))
  assert.equal(view(bill, 'show'), 12000)
  audited[records[13].id] = { initial, afterManuallySettingTwo: view(bill, 'show') }
  const loan = machine(records[29], model)
  for (const [name, title] of [
    ['청', '봄'],
    ['홍', '가을'],
  ])
    add(loan, { 이름: name, 물건: title })
  assert.deepEqual(view(loan, 'list'), [
    ['청', '봄'],
    ['홍', '가을'],
  ])
  assert(loan.press('누르면 완료', 0))
  assert.deepEqual(view(loan, 'list'), [['홍', '가을']])
  audited[records[29].id] = { outstanding: view(loan, 'list') }
  const units = machine(records[31], model)
  add(units, { 항목: '세 개 묶음', 가격_원: 3000 })
  add(units, { 항목: '다섯 개 묶음', 가격_원: 4000 })
  const sorted = view(units, 'table')
  assert.deepEqual(sorted, [
    ['세 개 묶음', 3000],
    ['다섯 개 묶음', 4000],
  ])
  assert.equal(units.view.filter((x) => x.kind === 'num').length, 1)
  audited[records[31].id] = { sortedByBundlePrice: sorted, expectedUnitPrices: [1000, 800] }
  for (const index of [3, 17, 29]) assert.deepEqual(records[index - 1][model].specs, [])
  checks[model] = audited
}
console.log(JSON.stringify(checks, null, 2))
