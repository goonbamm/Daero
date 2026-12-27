import assert from 'node:assert/strict'
import test from 'node:test'
import { createMachine } from '../public/program.js'
import { inferMoney } from '../public/money.js'

function check(text, label, values, expected) {
  const proposal = inferMoney(text)
  assert.ok(proposal, text)
  const machine = createMachine(['app 금액', ...proposal.lines].join('\n'))
  for (const [key, value] of Object.entries(values)) assert.ok(machine.set(key, value), key)
  assert.equal(
    machine.view.find((v) => v.kind === 'show' && label.test(v.label))?.value,
    expected,
    text
  )
}

test('distinguish gross sales, cost per unit, fixed charges and losses', () => {
  check('판매 단가와 수량으로 총 매출을 구해 줘', /매출/, { 판매가_원: 900, 판매_수량: 7 }, 6300)
  check(
    '판매 수량에 따라 원가랑 수수료, 고정비 빼고 얼마가 남을까',
    /순이익/,
    { 판매가_원: 1000, 판매_수량: 20, 개당_원가_원: 850, 고정비_원: 2000, 수수료율: 10 },
    -1000
  )
  check('판매 단가와 수량으로 총 매출을 구해 줘', /매출/, { 판매_수량: 2.5 }, '—')
})

test('sale margin, return and target price use different denominators', () => {
  check('원가와 판매가로 마진율을 알고 싶어', /마진율/, { 원가_원: 300, 판매가_원: 400 }, 25)
  check('원가와 판매가로 마진율을 알고 싶어', /마진율/, { 판매가_원: 0 }, '—')
  check('주식 매수가와 매도가로 수익률 계산', /수익률/, { 매수가_원: 400, 매도가_원: 300 }, -25)
  check(
    '원가와 목표 마진율로 판매가를 구해 줘',
    /판매 가격/,
    { 원가_원: 650, 목표_마진율: 35 },
    1000
  )
  check('원가와 목표 마진율로 판매가를 구해 줘', /판매 가격/, { 목표_마진율: 100 }, '—')
})

test('manual foreign exchange, interest and take-home pay', () => {
  check(
    '달러를 원화로 환전하면 수수료 빼고 얼마야',
    /환전 금액/,
    { 금액_달러: 80, 달러당_환율_원: 1400, 수수료율: 2 },
    109760
  )
  check('원화를 달러로 바꾸면 얼마야', /환전/, { 환전_금액_원: 140000, 달러당_환율_원: 1400 }, 100)
  check('원화를 달러로 바꾸면 얼마야', /환전/, { 달러당_환율_원: 0 }, '—')
  check(
    '예금 단리 세후 이자를 계산해 줘',
    /이자/,
    { 원금_원: 3000000, 기간_년: 2, 연이율: 4, 이자_세율: 15 },
    204000
  )
  check(
    '하루 근무 시간과 시급으로 세후 월급 계산',
    /실수령/,
    { 시급_원: 11000, 하루_근무시간: 7.5, 근무_일수: 20, 공제율: 12 },
    1452000
  )
})

test('reverse tax, chain successive reductions, charge fixed costs once', () => {
  check(
    '부가세 포함 금액에서 공급가액은 얼마야',
    /공급가액/,
    { 세금_포함_금액_원: 1210, 세율: 10 },
    1100
  )
  check(
    '연속 할인 후 배송비까지 결제하면 얼마야',
    /결제/,
    { 정가_원: 5000, 할인율: 40, 추가_할인율: 25, 배송비_원: 500 },
    2750
  )
  check(
    '단가와 수량에 부가세와 배송비도 포함해서 나눠 내면 얼마야',
    /한 명당/,
    { 개당_가격_원: 5000, 수량: 4, 인원: 4, 세율: 10, 배송비_원: 1000 },
    5750
  )
  check(
    '월 구독료에 가입비 포함한 총비용을 알고 싶어',
    /결제/,
    { 월_구독료_원: 5000, 가입비_원: 3000, 이용_개월: 8 },
    43000
  )
  check('계약금 내고 남은 잔금은 얼마야', /잔금/, { 기준_금액_원: 50000, 선납금_원: 13000 }, 37000)
})

test('decline given numbers, lookups, tracking and existing arithmetic intents', () => {
  for (const text of [
    '시급 12000원으로 세후 월급 계산',
    '예금 백만 원의 이자 얼마야',
    '수수료 삼 퍼센트 제외 결제 금액 계산',
    '현재 달러 환율 알아봐 줘',
    '매출 기록을 보고 싶어',
    '이익을 내려면 몇 개 팔아야 할까',
    '할인 후 가격과 할인율로 정가를 알고 싶어요',
    '할인한 상품에 부가세까지 붙으면 얼마를 내야 해?',
    '단가와 수량에 배송비도 포함해서 똑같이 나누면 얼마야?',
    '월 렌탈료로 구매비 회수까지 몇 달 걸릴까',
  ])
    assert.equal(inferMoney(text), null, text)
})
