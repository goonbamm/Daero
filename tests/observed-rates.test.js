import test from 'node:test'
import assert from 'node:assert/strict'
import { plan, designGoal, compileOutline, createMachine } from '../public/index.js'
import { quantities } from '../public/ground.js'
import { observedRate } from '../public/observed-rates.js'

function app(request) {
  const { source } = plan(request)?.[0] ?? {}
  assert.ok(source, request)
  const m = createMachine(source)
  const outline = designGoal(request)?.outline
  if (outline) assert.equal(compileOutline(outline, m.title), source)
  return m
}
const value = (m, key) => m.view.find((n) => n.label === key)?.value
const rows = (m) => m.view.find((n) => n.kind === 'table').value
function press(m, match) {
  const b = m.view.find((s) => s.kind === 'button' && match.test(s.label))
  assert.ok(b && m.press(b.id))
}

test('the grammatical ending of a previous word does not multiply a price', () => {
  for (const [request, amount] of [
    ['입장료가 천원 아래', 1000],
    ['비용이 만 원 이하', 10000],
    ['값이 만오천 원이면', 15000],
    ['요금이 백 원 미만', 100],
    ['이 만 원', 20000],
    ['이만 삼천 원', 23000],
    ['1만 2 천원', 12000],
    ['한 천 원쯤', 1000],
    ['예산이 한만원 정도야', 10000],
    ['일만이천삼백 원', 12300],
    ['금액이 8 만 9 천 원', 89000],
    ['합계가2만 5천 원', 25000],
    ['저축이3만 사천 원이야', 34000],
  ])
    assert.deepEqual(
      quantities(request).map((n) => [n.value, n.kind]),
      [[amount, 'money']],
      request
    )
  assert.deepEqual(quantities('이달 동안 수영할 거야'), [])
  assert.deepEqual(
    quantities('백팩 두 개에 넣을 짐').map((n) => n.unit),
    ['개']
  )
  for (const text of ['백 팩', '100팩'])
    assert.deepEqual(
      quantities(text).map((n) => [n.value, n.unit]),
      [[100, '팩']]
    )
})

test('a stated cap applies on first paint and the boundary differs for open and closed intervals', () => {
  for (const [term, expected] of [
    ['이하', 'P'],
    ['미만', 'Q'],
  ]) {
    const m = app('후보 중에서 비용이 만 원 ' + term + '이고 평점이 가장 높은 건 뭐야?')
    assert.equal(value(m, '예산_원'), 10000)
    for (const [place, cost, score] of [
      ['P', 10000, 9],
      ['Q', 8000, 6],
      ['R', 12000, 10],
    ]) {
      m.set('후보_항목', place)
      m.set('비용_원', cost)
      m.set('점수', score)
      press(m, /추가/)
    }
    assert.equal(rows(m)[0][0], expected)
    m.set('예산_원', 13000)
    assert.equal(rows(m)[0][0], 'R')
  }
})

test('a unit rate and a measured interval compile to editable relationships in either order', () => {
  const cases = [
    [
      '시속 이십 키로로 한 시간 동안 가면 얼마나 돼?',
      '시속_km',
      20,
      '이동_시간_h',
      1,
      '거리_km',
      20,
    ],
    ['15분 동안 시속 48km로 가면 몇 미터일까?', '시속_km', 48, '이동_시간_분', 15, '거리_m', 12000],
    ['시속 48km로 1시간 반 가면 몇 키로야?', '시속_km', 48, '이동_시간_h', 1.5, '거리_km', 72],
    [
      '분속 3미터로 두 시간 일정하게 가면 총 몇 미터야?',
      '분속_m',
      3,
      '이동_시간_h',
      2,
      '거리_m',
      360,
    ],
    [
      '분당 24니블씩 자라면 15초 동안 몇 니블이야?',
      '분당_니블',
      24,
      '작업_시간_초',
      15,
      '총량_니블',
      6,
    ],
    [
      '시간당 150리터씩 5분 동안 채우면 몇 밀리리터?',
      '시간당_L',
      150,
      '작업_시간_분',
      5,
      '총량_mL',
      12500,
    ],
    [
      '시간당 1800그램씩 10분 작업하면 몇 kg일까?',
      '시간당_g',
      1800,
      '작업_시간_분',
      10,
      '총량_kg',
      0.3,
    ],
  ]
  for (const [query, a, av, b, bv, out, v] of cases) {
    const m = app(query)
    assert.equal(value(m, a), av, query)
    assert.equal(value(m, b), bv, query)
    assert.equal(value(m, out), v, query)
    m.set(a, av * 2)
    assert.equal(value(m, out), v * 2)
    m.set(b, 0)
    assert.equal(value(m, out), 0)
    m.set(b, -1)
    assert.equal(value(m, out), '—')
  }
})

test('observed throughput preserves both time roles, including unregistered units', () => {
  for (const [q, key, out, expected] of [
    ['3분에 5병을 채운다면 1시간 동안 몇 병?', '기준_시간_분', '총량_병', 100],
    ['한 시간에 90장을 인쇄하면 30분 동안 몇 장?', '기준_시간_h', '총량_장', 45],
    ['2분에 5주걱을 만든다면 두 시간 동안 몇 주걱?', '기준_시간_분', '총량_주걱', 300],
    ['한 시간에 21라프를 그리면 30분 동안 몇 라프?', '기준_시간_h', '총량_라프', 10.5],
    ['3분에 9초코씩 만들면 4시간에 몇 초코?', '기준_시간_분', '총량_초코', 720],
    ['한 시간 반에 12루미가 자라면 30분에 몇 루미가 나올까?', '기준_시간_h', '총량_루미', 4],
    ['5분마다 10라프를 생산하면 한 시간 반 동안 몇 라프일까?', '기준_시간_분', '총량_라프', 180],
  ]) {
    const m = app(q)
    assert.equal(value(m, out), expected, q)
    m.set(key, 0)
    assert.equal(value(m, out), '—')
  }
})

test('mixed-unit intervals keep each component editable without rounding the intermediate rate', () => {
  const m = app('시속 50km로 2시간 30분 동안 이동하면 거리는 얼마지?')
  assert.equal(value(m, '거리_km'), 125)
  m.set('이동_시간_분', 15)
  assert.equal(value(m, '거리_km'), 112.5)
  m.set('이동_시간_h', -1)
  assert.equal(value(m, '거리_km'), '—')
  const b = app('3분에 7장씩 인쇄하면 2시간 12분 30초 동안 몇 장?')
  assert.equal(value(b, '총량_장'), 309)
  b.set('작업_시간_초', 0)
  assert.equal(value(b, '총량_장'), 308)
})

test('one serving and a measured yield preserve the requested units without inventing stock', () => {
  const m = app('소스 한 병에 한 인분이면 남은 양으로 몇 인분 만들 수 있지?')
  assert.equal(value(m, '한번에_쓰는_양_병'), 1)
  assert.equal(value(m, '남은_재료량_병'), 0)
  m.set('남은_재료량_병', 7)
  assert.equal(value(m, '최대_인분'), 7)
  m.set('한번에_쓰는_양_병', 3)
  assert.equal(value(m, '최대_인분'), 2)
  const b = app('원두 3봉지에 두 인분이라면 남은 양으로 몇 인분?')
  b.set('남은_재료량_봉지', 8)
  assert.equal(value(b, '최대_인분'), 5)
  b.set('기준_인분', 4)
  assert.equal(value(b, '최대_인분'), 10)
})

test('the rate resolver declines incompatible units, missing roles, and sensitive instructions', () => {
  for (const text of [
    '시간당 15리터를 채우면 3시간 동안 몇 그램?',
    '한 시간에 30장을 인쇄할 수 있어. 몇 장?',
    '초속 18미터라면 2분 가는 중 휴식 포함 몇 미터?',
    '시속 90km로 1시간 이동하면 몇 시 도착?',
    '3분에 12토렌을 만들면 4시간에 몇 바트?',
    '분당 60니블을 1시간 채우면 몇 퍼센트?',
    '시속 60키로에서 시속 90키로로 가속하고 1시간 가면 거리 얼마?',
    '한 시간에 3병씩 약물을 투약하면 3시간에 몇 병?',
    '소스가 2병 남았는데 한 인분씩 몇 인분 나와?',
    '분당 60개씩 1분 동안 몇 명?',
    '분당 2개씩 한 시간 동안 몇 개월?',
    '시간당 2키로씩 2시간 동안 몇 키로?',
    '분당 10장을 출력하면 3시간마다 몇 장?',
    '분당 10장을 출력하면 3시간 또는 12분 동안 몇 장?',
    '시속 10km로 2시간 달리고 4시간 동안 몇 km?',
    '분당 2장미씩 보면 30분 동안 몇 장갑?',
    '분당 2병솔씩 1시간 동안 몇 병아리?',
    '분당 2개씩 5분 동안 몇 개구리?',
  ]) {
    const raw = text.replaceAll(/\s/g, '')
    assert.equal(
      observedRate({ raw, text, facts: quantities(text), has: () => false }, class {}),
      null,
      text
    )
  }
})

test('the role of a person and the dimension of a comparison survive paraphrase', () => {
  const labels = (s) =>
    app(s)
      .view.filter((v) => v.kind === 'text')
      .map((v) => v.label)
  assert.ok(labels('다음 주에 누가 어느 공연에 가는지 날짜순으로 정리해 줘.').includes('참여자'))
  assert.ok(
    labels('주말에 누가 어떤 스터디를 담당하는지 날짜별로 정리하고 싶어.').includes('담당자')
  )
  assert.ok(
    labels('교육비와 생활비를 합쳐서 어떤 항목에 돈을 제일 많이 썼는지 알려 줘.').includes('항목')
  )
})

test('counts follow a person through rotation, removal and a new arrival', () => {
  const m = app('두레 당번을 누구에게 몇 번씩 맡아서 돌아가게 할까?')
  const add = (s) => {
    m.set('이름', s)
    press(m, /추가/)
  }
  for (const s of ['봄', '해', '별']) add(s)
  press(m, /다음/)
  press(m, /다음/)
  assert.deepEqual(rows(m), [
    ['별', 0],
    ['봄', 1],
    ['해', 1],
  ])
  m.press(m.view.find((v) => v.kind === 'list').id, 1)
  add('빛')
  press(m, /다음/)
  assert.deepEqual(rows(m), [
    ['해', 1],
    ['빛', 0],
    ['별', 1],
  ])
})
