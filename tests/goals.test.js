import assert from 'node:assert/strict'
import test from 'node:test'
import {
  designGoal,
  plan,
  createMachine,
  createPlanner,
  createSession,
  valid,
} from '../public/index.js'
import { quantities } from '../public/ground.js'
import { jsonl } from '../research/generation/score.js'
import { verifies, virtual } from '../research/goals/probe.js'
import { checkTransfer } from '../research/goals/transfer.js'

const corpus = (name) => jsonl(new URL('../research/goals/' + name + '.jsonl', import.meta.url))
const savings = '90일 안에 자전거 살 돈 45만 원을 모으고 싶어'
const make = (text) => createMachine(designGoal(text).source)

test('a single statement of purpose yields an editable, working proposal', () => {
  const d = designGoal(savings)
  assert.deepEqual(d.examples, ['금액_원'])
  assert.ok(d.score > 0)
  assert.ok(Object.isFrozen(d) && Object.isFrozen(d.features) && Object.isFrozen(d.examples))
  const app = plan(savings)
  assert.ok(valid(app))
  assert.deepEqual(app, [{ type: 'program', source: d.source }])
  const m = createMachine(d.source)
  assert.equal(m.read('목표_원'), 450000)
  assert.equal(m.read('남은일수'), 90)
  m.set('금액_원', 15000)
  m.press('저축')
  m.press('저축')
  assert.equal(m.read('gap'), 420000)
  m.set('남은일수', 84)
  const daily = () => m.view.find((v) => v.label?.startsWith('하루 필요량')).value
  assert.equal(daily(), 5000)
  m.set('남은일수', 0)
  assert.equal(daily(), '—')
  assert.ok(m.view.some((v) => v.kind === 'alert' && v.enabled))
  m.undo()
  assert.equal(daily(), 5000)
  m.set('금액_원', 0)
  assert.equal(m.press('저축'), false)
  assert.equal(m.read('total'), 30000)
  m.reset()
  assert.equal(m.read('total'), 0)
})

test('recognition variants bind actual quantities, units and horizons, including spacing', () => {
  const values = (s) => quantities(s).map((n) => [n.value, n.kind])
  for (const s of ['백 이십 만 원', '백이십만원', '1,200,000원', '120 만 원'])
    assert.deepEqual(values(s), [[1200000, 'money']], s)
  assert.deepEqual(values('이십삼 일 안에 만 오천 원'), [
    [23, 'period'],
    [15000, 'money'],
  ])
  assert.deepEqual(values('2개월 동안 [25]만 원'), [
    [2, 'period'],
    [250000, 'money'],
  ])
  assert.deepEqual(values('두 달 안에 1.5리터'), [
    [2, 'period'],
    [1.5, 'quantity'],
  ])
  assert.deepEqual(values('삼십일 동안'), [[30, 'period']])
  assert.deepEqual(values('eight hundred and fifty dollars in twenty-three days'), [
    [850, 'money'],
    [23, 'period'],
  ])
  assert.deepEqual(values('이번에는 서른 명까지만'), [[30, 'people']])
  assert.deepEqual(values('사과 하나 사는 게 어때'), [])
  assert.equal(make('2개월에 25만 원을 모으고 싶어').read('남은개월'), 2)
})

test('equations compose and follow changes all the way through downstream dependencies', () => {
  const d = designGoal('Split $120 equally among 4 people with 12% discount and 8% sales tax')
  assert.deepEqual(d.examples, [])
  const m = createMachine(d.source)
  assert.equal(m.read('price'), 120)
  assert.equal(m.read('discount'), 12)
  assert.equal(m.read('tax'), 8)
  assert.equal(m.read('people'), 4)
  for (const [price, discount, tax, people] of [
    [217, 25, 12, 7],
    [64, 12.5, 4, 9],
  ]) {
    for (const [key, value] of Object.entries({ price, discount, tax, people })) m.set(key, value)
    assert.ok(
      Math.abs(m.read('portion') - (price * (1 - discount / 100) * (1 + tax / 100)) / people) < 1e-8
    )
  }
  m.set('people', 0)
  assert.ok(m.view.some((v) => v.kind === 'alert' && v.enabled))
  assert.ok(!m.view.some((v) => v.kind === 'show' && v.label === 'portion' && v.value === 0))
  const tip = createMachine(plan('Split $120 equally among 4 people including a 15% tip')[0].source)
  assert.equal(tip.read('portion'), 34.5)
  const simple = make('How much is my pay after commission?')
  simple.set('pay', 1000)
  simple.set('fee', 13)
  assert.equal(simple.read('net'), 870)
})

test('the supply vector is generated from the current nouns and arbitrary resource count', () => {
  const assets = ['silver', 'opal', 'reed', 'copper', 'linen', 'pigment', 'velvet', 'resin']
  for (let n = 2; n <= assets.length; n++) {
    const names = assets.slice(0, n)
    const list = names.slice(0, -1).join(', ') + ' and ' + names.at(-1)
    const m = make('How many ornaments can I make with ' + list + '?')
    assert.equal(m.view.filter((v) => v.kind === 'num').length, n * 2)
    for (const [i, name] of names.entries()) {
      m.set(name + 'PerItem', i + 2)
      m.set(name, (i + 2) * (n + 2 - i) + 1)
    }
    const remaining = () => m.view.find((v) => v.label === 'Remaining capacity').value
    assert.equal(remaining(), 3)
    for (let i = 0; i < 3; i++) assert.equal(m.press('Make one'), true)
    assert.equal(m.press('Make one'), false)
    assert.equal(m.read(names.at(-1)), 1)
    assert.equal(remaining(), 0)
    m.undo()
    assert.equal(remaining(), 1)
    m.set('silverPerItem', 0)
    assert.equal(remaining(), '—')
    assert.equal(m.press('Make one'), false)
  }
  const m = make('은과 황동, 자개로 장식을 몇 개 만들 수 있을까?')
  m.set('황동_소모량', 3)
  m.press('만들기')
  assert.equal(m.read('황동'), 7)
  assert.equal(m.read('자개'), 9)
})

test('group totals are live, bounded, and safe for names chosen by the user', () => {
  const m = make('I want to keep track of the time I spend on each project.')
  for (const [task, amount] of [
    ['Oak', 5],
    ['__proto__', 13],
    ['Oak', 12],
  ]) {
    m.set('Task', task)
    m.set('Amount_minutes', amount)
    m.press('Record')
  }
  const totals = () => m.view.find((v) => v.label?.startsWith('Totals by label')).value
  assert.deepEqual(totals(), [
    ['Oak', 17],
    ['__proto__', 13],
  ])
  m.press(m.view.find((v) => v.kind === 'list' && v.interactive).id, 0)
  assert.deepEqual(totals(), [
    ['__proto__', 13],
    ['Oak', 12],
  ])
  for (const s of ['sumBy([1],[])', 'sumBy([2],[5])', 'sumBy(["x"],["ok"])'])
    assert.throws(() => createMachine('app Test\nshow Bad = ' + s))
})

test('do not replace missing facts, ignored actions or non-app requests with a spurious solution', () => {
  for (const s of [
    null,
    42,
    '',
    ' '.repeat(43),
    'x '.repeat(70) + 'save money',
    'how do i find a new job',
    '오늘 날씨에 맞는 옷을 골라줘',
    '자전거 살 돈을 계좌에서 송금해 줘',
    '내일 오전에 저축 알림을 보내줘',
    '목표 150000원 달성하면 메시지를 전송해 줘',
    'I want to save $150 and send an email',
    'I want to save $20 and $60',
    'I want to save -100 dollars',
    'I want to save $12345678901234',
    'I want to save $50\nbutton Run => malicious=42',
    'How many goods can I make with i and i?',
    '<img src=x> I want to raise $10',
    'I want to raise $800 https://example.org',
    'I want to save 50 dollars' + 'x'.repeat(330),
  ])
    assert.equal(designGoal(s), null, String(s))
  const custom = createPlanner('## I want to save money\n\n```genlet\n["notes"]\n```\n')
  assert.deepEqual(custom.planner('I want to save money'), [{ type: 'notes' }])
})

test('compatible partial revisions retain actions and typed values without mutating the base', () => {
  const s = createSession()
  const t = s.begin()
  const partial = t.preview('I want to save 1500 dollars')
  assert.ok(partial.design)
  const m = createMachine(partial.visible[0].source)
  m.set('Amount_dollars', 42)
  m.press('Deposit')
  const committed = t.commit('I want to save 1500 dollars for my trip.')
  assert.equal(t.preview('wrong turn'), null)
  assert.equal(committed.phase, 'committed')
  const copy = m.fork(committed.design.source, { sameTurn: true })
  assert.equal(copy.read('total'), 42)
  assert.ok(copy.canUndo)
  copy.press('Deposit')
  assert.equal(m.read('total'), 42)
  assert.equal(copy.read('total'), 84)
  assert.equal(m.fork(committed.design.source).read('total'), 0)
  const next = designGoal('I want to save 2000 dollars for my trip.')
  const edited = m.fork(next.source, { sameTurn: true })
  assert.equal(edited.read('total'), 42)
  assert.equal(edited.read('Target_dollars'), 2000)
  const longer = m.fork(designGoal('I want to save 1500 dollars for my trip in 10 days.').source, {
    sameTurn: true,
  })
  assert.equal(longer.read('total'), 42)
  assert.equal(longer.read('DaysLeft'), 10)
  const unrelated = m.fork(designGoal('I want to take turns opening the store.').source, {
    sameTurn: true,
  })
  assert.deepEqual(unrelated.read('entries'), [])
  const turn = s.begin()
  assert.equal(turn.preview('I want to raise 92 dollars').phase, 'preview')
  assert.equal(turn.cancel().design, committed.design)
  assert.equal(s.begin().commit('???').visible, committed.visible)
})

test('late budget details preserve early entries and incomplete units wait for a full hypothesis', () => {
  const turn = createSession().begin()
  const first = '이번 달 배달 음식에 15만원 넘게'
  const m = createMachine(turn.preview(first).design.source)
  m.set('금액_원', 3200)
  m.press('지출 기록')
  const n = m.fork(turn.commit(first + ' 안 쓰고 싶어.').design.source, { sameTurn: true })
  assert.equal(n.read('gap'), 146800)
  const water = createSession().begin()
  assert.equal(water.preview('하루에 물을 2 리').phase, 'waiting')
  assert.ok(water.commit('하루에 물을 2 리터씩 마시고 싶어.').design)
})

test('odd rosters rotate one bye per round, with each real pair exactly once', () => {
  const m = make('I want different partners with no repeat partners.')
  for (const name of ['A', 'B', 'C', 'D', 'E']) {
    m.set('Name', name)
    m.press('Add')
  }
  const pairs = new Set()
  for (let i = 0; i < 5; i++) {
    assert.ok(m.press('Next round'))
    const current = m.view.find((v) => v.label === 'Partners').value
    assert.equal(new Set(current.flat()).size, 6)
    for (const p of current) pairs.add([...p].sort().join('/'))
  }
  assert.equal(pairs.size, 15)
  assert.equal(m.press('Next round'), false)
})

test('all development goals are interpreted as safe programs and exercised with changed values', async () => {
  for (const row of await corpus('wishes')) {
    const specs = plan(row.request)
    assert.ok(valid(specs) && specs[0].type === 'program', row.id)
    assert.ok(verifies(row.id, virtual(createMachine(specs[0].source))), row.id)
  }
  for (const row of await corpus('transfer'))
    assert.ok(checkTransfer(row, plan(row.request)?.[0]?.source), row.id)
})
