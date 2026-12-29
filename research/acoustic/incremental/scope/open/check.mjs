// Inspect every final spec issued for the 36 public requests. This is a case
// audit of fixed outputs. It is intentionally not a grader for arbitrary UIs.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createMachine } from '../../../../../public/program.js'

const records = JSON.parse(readFileSync(process.argv[2]))
assert.equal(records.length, 36)
const methods = [
  'scope',
  ...['public', 'research'].flatMap((name) =>
    ['stream', 'final', 'clean'].map((m) => name + '-' + m)
  ),
]
const counts = {}
const traces = {}
const exactHistoryMatches = { public: 0, research: 0 }

function audit(n, spec) {
  if (n === 23) {
    assert.deepEqual(spec, { type: 'counter', goal: 2 })
    return { verdict: 'miss', widget: spec }
  }
  assert.equal(spec.type, 'program')
  const vm = createMachine(spec.source)
  const fields = vm.view.filter((v) => ['text', 'num'].includes(v.kind)).map((v) => v.label)
  const names = (kind) => vm.view.filter((v) => v.kind === kind).map((v) => v.label)
  const value = (kind) => vm.view.find((v) => v.kind === kind).value
  const record = (entries, button = '추가') => {
    for (const [name, x] of Object.entries(entries)) assert(vm.set(name, x))
    assert(vm.press(button))
  }
  const result = { fields, buttons: names('button'), verdict: 'miss' }
  switch (n) {
    case 1:
    case 25:
      if (fields[0] === '초기값') assert.deepEqual(fields, ['초기값', '최소보유량', '수량'])
      else assert.deepEqual(fields, ['할_일', '날짜', '시각'])
      break
    case 2:
    case 21:
    case 30:
      assert.deepEqual(fields, ['수량_분', '작업'])
      for (const x of [35, 25]) record({ 수량_분: x, 작업: '기록' }, '기록')
      assert.equal(value('show'), 60)
      result.minutes = value('show')
      break
    case 3:
    case 13:
    case 18:
      assert.deepEqual(fields, [n === 18 ? '수량' : '금액'])
      for (const x of [2000, 3000]) record({ [fields[0]]: x })
      assert.equal(value('show'), 5000)
      result.total = value('show')
      break
    case 4:
      assert.deepEqual(fields, ['이름', '물건'])
      for (const [이름, 물건] of [
        ['민', '봄'],
        ['현', '여름'],
      ])
        record({ 이름, 물건 })
      assert.deepEqual(value('list'), [
        ['민', '봄'],
        ['현', '여름'],
      ])
      result.pairs = value('list')
      assert(vm.press('누르면 완료', 0))
      assert.deepEqual(value('list'), [['현', '여름']])
      result.afterReturn = value('list')
      result.verdict = 'verified'
      break
    case 9:
      assert.deepEqual(fields, ['일정', '시작_시각'])
      break
    case 10:
    case 19:
      assert.deepEqual(fields, ['대상', '날짜', '담당자', '회차'])
      assert(!vm.view.some((v) => v.format === 'time'))
      assert.equal(names('table').length, 0)
      for (const 대상 of n === 10 ? ['가', '나'] : ['사과', '연어']) {
        record({ 대상, 날짜: '2026-10-10', 담당자: '민', 회차: '1' })
      }
      result.datedEntries = value('list')
      assert.equal(result.datedEntries.length, 2)
      break
    case 14:
      assert.deepEqual(fields, ['참여자', '내역', '결제_원'])
      for (const [참여자, 결제_원] of [
        ['민', 30000],
        ['현', 10000],
      ])
        record({ 참여자, 결제_원 }, '결제 기록')
      result.balance = value('table')
      assert.equal(value('show'), 40000)
      assert.deepEqual(result.balance, [
        ['민', 30000, 20000, 10000],
        ['현', 10000, 20000, -10000],
      ])
      result.verdict = 'verified'
      break
    case 29:
      assert.deepEqual(fields, ['기록일', '내용'])
      for (const [기록일, 내용] of [
        ['2026-11-02', '바질'],
        ['2026-10-30', '바질'],
      ])
        record({ 기록일, 내용 })
      result.onePlant = value('table')
      assert.deepEqual(result.onePlant, [
        ['2026-10-30', '바질'],
        ['2026-11-02', '바질'],
      ])
      record({ 기록일: '2026-11-03', 내용: '장미' })
      result.mixed = value('table')
      assert.deepEqual(result.mixed, [...result.onePlant, ['2026-11-03', '장미']])
      result.verdict = 'ambiguous'
      break
    case 32:
      assert.deepEqual(fields, ['가격_원', '배송비_원'])
      assert(vm.set('가격_원', 10000) && vm.set('배송비_원', 2500))
      assert.equal(value('show'), 12500)
      result.singleOrder = value('show')
      break
    default:
      assert.fail('Uninspected case ' + n)
  }
  return result
}

for (const method of methods) {
  const evidence = {}
  for (const [i, row] of records.entries()) {
    assert.deepEqual(Object.keys(row.proposals), methods)
    const specs = row.proposals[method]
    if (!specs.length) continue
    assert.equal(specs.length, 1)
    evidence[row.id] = { number: i + 1, ...audit(i + 1, specs[0]) }
  }
  const offers = Object.values(evidence)
  const by = (v) => offers.filter((x) => x.verdict === v).map((x) => x.number)
  counts[method] = {
    offered: offers.length,
    empty: 36 - offers.length,
    verified: by('verified'),
    ambiguous: by('ambiguous'),
    miss: by('miss'),
  }
  traces[method] = evidence
}
for (const { proposals } of records) {
  for (const k of ['public', 'research'])
    if (JSON.stringify(proposals[k + '-stream']) === JSON.stringify(proposals[k + '-final']))
      exactHistoryMatches[k]++
}
// Exploratory diagnostics only. A matching string does not imply an action.
const normalize = (text) => text.replace(/[^0-9가-힣A-Za-z]/g, '')
const sameString = records.flatMap(({ text, transcript }, i) =>
  normalize(text) === normalize(transcript) ? [i + 1] : []
)
const all = Object.values(traces).flatMap((m) => Object.values(m))
const diagnostic = {
  sameString,
  totalOffers: all.length,
  programs: all.filter((e) => !e.widget).length,
  noCleanProposal: records.filter(
    ({ proposals: p }) => !p['research-clean'].length && !p['public-clean'].length
  ).length,
}
console.log(JSON.stringify({ counts, exactHistoryMatches, diagnostic, traces }, null, 2))
