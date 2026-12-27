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

test('actual hours give one shift unless multiple workdays are requested', () => {
  for (const text of [
    '시급이랑 오늘 일 한 시간',
    '하루 일한 시간과 시급으로 일당은 얼마야?',
    '시간당 임금이랑 근무 시간',
  ]) {
    check(text, /급여/, { 시급_원: 12000, 근무_시간: 7.5 }, 90000)
  }
  check(
    '시급과 하루 근무시간, 근무일수로 급여 계산',
    /급여/,
    { 시급_원: 12000, 하루_근무시간: 7.5, 근무_일수: 4 },
    360000
  )
})

test('usage beyond the free allowance is charged once, independently of a base fee', () => {
  const prefix = '무료 시간과 분당 주차비'
  check(prefix, /주차/, { 이용시간_분: 15, 무료_분: 20, 분당_요금_원: 300 }, 0)
  check(
    prefix + '로 기본요금까지 더하면 얼마야',
    /주차/,
    { 이용시간_분: 29, 무료_분: 20, 분당_요금_원: 300, 기본요금_원: 1000 },
    3700
  )
  check(
    '시간당 대여료에 기본료 더해줘',
    /요금/,
    { 이용시간_시간: 2.5, 시간당_요금_원: 4000, 기본요금_원: 500 },
    10500
  )
  check('기본 제공량 빼고 건당 요금 계산', /요금/, { 이용_건: 9, 무료_건: 5, 건당_요금_원: 20 }, 80)
})

test('pool contributions before paying common expenses', () => {
  const prefix = '한 명당 회비랑 참석 인원'
  check(prefix, /모인 금액/, { 인당_회비_원: 9000, 인원: 3 }, 27000)
  check(
    prefix + '에서 장소 대여비와 식비 빼면 얼마가 남을까?',
    /남은 금액/,
    { 인당_회비_원: 9000, 인원: 3, 대관료_원: 13000, 식비_원: 15000 },
    -1000
  )
  check('인당 참가비에서 대관료를 빼면', /남은 금액/, { 인원: 1.5 }, '—')
  assert.equal(inferMoney('한 명당 회비 오천 원으로 식비 빼면'), null)
})

test('unknown allowances are inputs and the intended use of the balance is an output', () => {
  check(
    '처음 몇 분은 무료고 그 뒤엔 분당 요금이 붙는데 주차비가 얼마일까?',
    /주차/,
    { 이용시간_분: 53, 무료_분: 20, 분당_요금_원: 100 },
    3300
  )
  check(
    '처음 몇 시간까지는 무료고 이후 시간당 요금',
    /요금/,
    { 이용시간_시간: 4, 무료_시간: 1, 시간당_요금_원: 1000 },
    3000
  )
  const text = '다들 회비를 똑같이 내고 대관료를 치르면 간식비가 총 얼마 남을까?'
  check(text, /남은 간식비/, { 인당_회비_원: 7000, 인원: 5, 대관료_원: 20000 }, 15000)
  assert.equal(inferMoney(text).lines.filter((line) => line.startsWith('num ')).length, 3)
  check(
    '각자 회비를 걷고 간식비와 대관료를 내면 식비로 얼마 남아?',
    /남은 식비/,
    { 인당_회비_원: 7000, 인원: 5, 대관료_원: 20000, 간식비_원: 6000 },
    9000
  )
  assert.equal(inferMoney('무료 시간 이후 분당 요금으로 몇 분 쓸 수 있어?'), null)
})

test('regular expenses use a common period and only split when sharing is explicit', () => {
  const rent = '월세랑 관리비가 매달 똑같은데 계약기간'
  for (const t of [rent, rent + ' 동안 다 합쳐', rent + ' 동안 다 합쳐 얼마야?']) {
    check(t, /총 결제/, { 월세_원: 700000, 월_관리비_원: 75000, 이용_개월: 12 }, 9300000)
  }
  check(
    '매일 똑같이 나가는 식비랑 교통비를 여행 기간 동안 다 합치면',
    /총 결제/,
    { 하루_식비_원: 14000, 하루_교통비_원: 5000, 이용_일수: 8 },
    152000
  )
  check(
    '매주 회비를 이용 기간 동안 내고 가입비도 더하면',
    /총 결제/,
    { 주_회비_원: 15000, 이용_주: 8, 가입비_원: 22000 },
    142000
  )
  check(
    '월 구독료를 계약 기간 동안 할인받고 설치비도 내면',
    /총 결제/,
    { 월_구독료_원: 4000, 이용_개월: 12, 할인율: 25, 설치비_원: 10000 },
    46000
  )
  check(
    '매일 주차비를 전체 이용 기간 동안 다 합쳐',
    /총 결제/,
    { 하루_주차비_원: 4000, 이용_일수: 5 },
    20000
  )
})

test('payment currency is distinct from conversion target, and interest scales with days', () => {
  check(
    '달러로 결제한 가격을 환율에 따라 원화로 환산',
    /결제 금액 · 원/,
    { 금액_달러: 20, 달러당_환율_원: 1350 },
    27000
  )
  check(
    '원화로 달러를 사면 얼마야',
    /환전 금액 · 달러/,
    { 환전_금액_원: 300000, 달러당_환율_원: 1500 },
    200
  )
  check(
    '예금 원금과 연이율, 예치 일수로 단리 이자',
    /이자/,
    { 원금_원: 365000, 연이율: 5, 기간_일: 20 },
    1000
  )
  check(
    '예금 원금과 연이율로 복리 원리금',
    /원리금/,
    { 원금_원: 1000000, 연이율: 10, 기간_년: 2 },
    1210000
  )
})

test('currency direction survives clipped rate names and destination particles', () => {
  for (const text of [
    '날로당 원화 환율이 이 정도면 내가 가진 딸러는 우리 돈을 얼마야?',
    '달러당 원화율이 이 정도면 내가 가진 달러는 우리 돈으로 얼마야?',
    '딸러당 원화율이 이 정도면',
    '내가 가진 달러는 우리 돈을',
  ])
    check(text, /금액 · 원/, { 달러당_환율_원: 1300, 금액_달러: 3.5 }, 4550)
  check(
    '환율이 이 정도면 내가 가진 원화를 딸러로',
    /금액 · 달러/,
    { 달러당_환율_원: 1250, 환전_금액_원: 100000 },
    80
  )
  assert.equal(inferMoney('백 딸러는 우리 돈으로 얼마야'), null)
  assert.equal(inferMoney('달러 환율이 얼마야'), null)
})

test('independent and relative ticket prices multiply by the right counts', () => {
  check(
    '어른과 아이의 입장료가 달라. 표를 다 사면 얼마야?',
    /결제/,
    { 성인_요금_원: 12000, 어린이_요금_원: 7100, 성인_수: 2, 어린이_수: 3 },
    45300
  )
  check(
    '어린이 표값은 어른 표값의 절반인데',
    /결제/,
    { 성인_요금_원: 12000, 성인_수: 2, 어린이_수: 3 },
    42000
  )
  check('청소년은 성인 요금의 반값', /결제/, { 청소년_수: 2.5 }, '—')
})

test('apply one voucher after a rate and before shipping and splitting', () => {
  const text = '상품 단가와 수량에서 할인 쿠폰을 빼고 배송비까지 똑같이 나눠'
  const fields = { 개당_가격_원: 1200, 수량: 10, 할인액_원: 2000, 배송비_원: 3000, 인원: 4 }
  check(text, /한 명당/, fields, 3250)
  check(
    text.replace('할인 쿠폰', '할인율 적용 후 쿠폰'),
    /한 명당/,
    { ...fields, 할인율: 25 },
    2500
  )
  check(text, /한 명당/, { ...fields, 할인액_원: 13000 }, '—')
  check(
    '주문 금액에서 쿠폰 빼고 배송비 포함하면',
    /결제/,
    { 기준_금액_원: 21000, 할인액_원: 5000, 배송비_원: 3300 },
    19300
  )
})

test('cash change uses the tendered amount and the final price, including equality', () => {
  for (const text of [
    '계산대에 낸 돈과 물건값을 보면',
    '현금으로 장보고 낸 돈이랑 물건껄',
    '상품 가격과 손님이 건넨 지폐로 거슬러 줄 돈이 얼마야?',
    '현금 내면 거스름돈은 얼마지?',
  ])
    check(text, /거스름돈/, { 낸_돈_원: 30000, 물건값_원: 12450 }, 17550)
  const request = '건넨 현금과 물건값으로 잔돈 계산'
  check(request, /거스름돈/, { 낸_돈_원: 5000, 물건값_원: 5000 }, 0)
  check(request, /거스름돈/, { 낸_돈_원: 4000, 물건값_원: 5000 }, '—')
  check(
    '쿠폰 적용한 물건값과 낸 돈으로 거스름돈 계산',
    /거스름돈/,
    { 낸_돈_원: 10000, 물건값_원: 9500, 할인액_원: 500 },
    1000
  )
  assert.equal(inferMoney('현금 만 원 낸 다음 받을 거스름돈'), null)
})

test('effective price spreads the purchase cost over paid and bonus units', () => {
  const request = '팩당 정가와 돈을 주고 산 팩 수, 덤으로 받은 팩 수'
  check(request, /팩당/, { 팩당_정가_원: 1800, 구매_수량_팩: 5, 증정_수량_팩: 3 }, 1125)
  check(
    request + '로 팩당 얼마에 산 셈이지?',
    /팩당/,
    { 팩당_정가_원: 1935, 구매_수량_팩: 7, 증정_수량_팩: 1 },
    1693.125
  )
  check(
    '개당 가격과 구매 수량이랑 무료 증정품을 고려한 평균 가격',
    /개당/,
    { 개당_정가_원: 2200, 구매_수량_개: 4, 증정_수량_개: 0 },
    2200
  )
  check(
    '결제 금액에 서비스로 받은 병까지 포함하면 병당 얼마야?',
    /병당/,
    { 결제_금액_원: 5500, 구매_수량_병: 4, 증정_수량_병: 1 },
    1100
  )
  check(request, /팩당/, { 구매_수량_팩: 0, 증정_수량_팩: 0 }, '—')
  check(request, /팩당/, { 구매_수량_팩: 7.5 }, '—')
  assert.equal(inferMoney('주스 세 팩을 사고 한 팩 덤이면 팩당 가격은?'), null)
})

test('unit price follows a continuous scale, including clipped speech and mixed units', () => {
  for (const text of [
    '과일이 킬러당 얼마인지랑 무게가',
    '킬로당 가격이랑 과일 무게가 몇 킬로인지 알면 총금액이 얼마야?',
    '한 킬로그램당 단가와 중량으로 구한 값',
    '정육점에서 kg당 가격과 무게로 결제액 계산',
  ])
    check(text, /결제/, { kg당_가격_원: 3200, 무게_kg: 2.75 }, 8800)
  check(
    '키로당 단가를 알고 무게를 그램으로 재면 총 가격은?',
    /결제/,
    { kg당_가격_원: 2400, 무게_g: 650 },
    1560
  )
  check(
    '리터당 가격에 실제 담은 양을 곱하면 얼마야?',
    /결제/,
    { L당_가격_원: 3000, 용량_L: 1.25 },
    3750
  )
  check(
    '밀리리터당 가격으로 몇 리터인지에 따라 금액을 계산해',
    /결제/,
    { mL당_가격_원: 2, 용량_L: 1.5 },
    3000
  )
  check(
    '원단 미터당 가격으로 길이만큼 사면 얼마야?',
    /결제/,
    { m당_가격_원: 4500, 길이_m: 3.2 },
    14400
  )
  check('그램당 가격으로 총액을 구해', /결제/, { 무게_g: -1 }, '—')
  assert.equal(inferMoney('킬로당 가격으로 몇 킬로 살 수 있어?'), null)
  assert.equal(inferMoney('밀가루 두 킬로그램 사면 킬로당 가격으로 얼마야?'), null)
})

test('per-person shortfall deducts an existing pool exactly once', () => {
  const prefix = '돈이 모자라서 남은 회비와 회원 수, 인당 가격'
  for (const text of [prefix, prefix + '으로 각자 얼마를 더 내야 해?'])
    check(text, /추가 부담금/, { 남은_회비_원: 100000, 인원: 8, 인당_가격_원: 18500 }, 6000)
  check(
    '공금이 부족해서 각자 얼마씩 더 내야 할지 대관료랑 인원으로 계산해',
    /추가 부담금/,
    { 공동_자금_원: 80000, 인원: 4, 총비용_원: 150000 },
    17500
  )
  check(
    '남은 예산과 인원, 단가를 보고 부족한 돈을 나눠 내자',
    /추가 부담금/,
    { 공동_자금_원: 120000, 인원: 5, 인당_가격_원: 22000 },
    0
  )
  for (const 인원 of [0, 2.5]) check(prefix, /추가 부담금/, { 인원 }, '—')
})

test('metered services accept excess directly or derive it from the allowance', () => {
  const prefix = '기본료에 데이터가 몇 기가 넘었는지'
  for (const text of [prefix, prefix + '랑 기가당 추가 요금으로 이번 달 낼 돈 계산']) {
    for (const extra of [0, 2.5])
      check(
        text,
        /요금/,
        { 기본요금_원: 35000, 초과량_GB: extra, GB당_요금_원: 4000 },
        35000 + extra * 4000
      )
  }
  check(
    '기본료에 총사용량과 기본 제공량, GB당 초과 요금으로 계산',
    /요금/,
    { 기본요금_원: 20000, 사용량_GB: 11, 무료_GB: 9, GB당_요금_원: 3000 },
    26000
  )
  check(
    '기본비와 시간당 추가 비용으로 이용 시간만큼 대여하면',
    /요금/,
    { 기본요금_원: 18000, 이용시간_시간: 2.5, 시간당_요금_원: 3500 },
    26750
  )
  check(
    '주차 기본요금과 무료 시간 이후 분 단위로 올림해서 추가 요금 계산',
    /주차/,
    { 기본요금_원: 1000, 무료_분: 15, 이용시간_분: 26, 과금단위_분: 10, 단위당_요금_원: 200 },
    1400
  )
  check('기본료에 사용량을 과금 단위마다 올림하면 총요금은?', /요금/, { 과금단위_단위: 0 }, '—')
})

test('an unpaid break is deducted from each shift before calculating pay', () => {
  const text = '시급으로 근무시간에서 무급 휴게시간을 빼면 지급액이 얼마야?'
  check(text, /급여/, { 시급_원: 14000, 근무_시간: 8, 휴게_시간: 0.5 }, 105000)
  check(text, /급여/, { 근무_시간: 2, 휴게_시간: 3 }, '—')
  check(
    '하루 근무시간과 시급, 근무일수에 쉬는 시간을 분으로 빼서 월급 계산',
    /급여/,
    { 시급_원: 12000, 하루_근무시간: 8, 근무_일수: 20, 휴게_분: 45 },
    1740000
  )
})

test('infer an hourly rate from actual pay, and share tips independently of personal pay', () => {
  const daily = '일당을 근무 시간으로 따지면'
  for (const text of [daily, daily + ' 시급이 얼마인지 알려줘'])
    check(text, /시급/, { 일당_원: 72000, 근무_시간: 4.5 }, 16000)
  check(daily, /시급/, { 근무_시간: 0 }, '—')
  const tips = '직원끼리 모은 팁을 나누고 내 일당까지 합치면 얼마 받아?'
  check(tips, /수령액/, { 모인_팁_원: 22000, 근무_인원: 4, 일당_원: 83000 }, 88500)
  check(tips, /수령액/, { 근무_인원: 0 }, '—')
})

test('cap a percentage reduction and apply a surcharge before splitting', () => {
  const capped = '주문 금액을 몇 퍼센트 깎는 쿠폰인데 할인 한도가 있어'
  for (const [limit, expected] of [
    [2500, 17500],
    [3000, 17000],
    [5000, 17000],
  ])
    check(capped, /결제/, { 주문_금액_원: 20000, 할인율: 15, 할인_한도_원: limit }, expected)
  check(capped, /결제/, { 할인율: 105 }, '—')
  check(
    '택시 요금에 야간 할증까지 붙어서 반반 낼래',
    /부담금/,
    { 할증전_금액_원: 27000, 할증률: 30 },
    17550
  )
  check(
    '운임에 할증 적용해서 여러 명이 나눠 내면',
    /한 명당/,
    { 할증전_금액_원: 27000, 할증률: 30, 인원: 3 },
    11700
  )
})
