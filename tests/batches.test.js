import assert from 'node:assert/strict'
import test from 'node:test'
import { createMachine } from '../public/program.js'
import { inferBatches } from '../public/batches.js'

function calculator(text, kind) {
  const proposal = inferBatches(text)
  assert.deepEqual(proposal?.cues, ['batches:' + kind], text)
  const app = createMachine(['app 시험', ...proposal.lines].join('\n'))
  return (values, label) => {
    for (const [key, value] of Object.entries(values)) assert.ok(app.set(key, value), key)
    return app.view.find((entry) => entry.kind === 'show' && label.test(entry.label))?.value
  }
}

test('equal shares preserve whole units and leave reserved stock untouched', () => {
  const share = calculator('사탕을 따로 남겨 두고 친구들에게 몇 개씩 나눠 줄까?', 'share')
  assert.equal(share({ 전체_개: 39, 제외할_분량_개: 3, 인원: 7 }, /한 명당/), 5)
  assert.equal(share({}, /남는/), 1)
  assert.equal(share({ 인원: 0 }, /한 명당/), '—')
  assert.equal(share({ 인원: 4.5 }, /한 명당/), '—')
  assert.equal(share({ 인원: 5, 제외할_분량_개: 40 }, /한 명당/), '—')
  const rooms = calculator('학생들을 나누면 모둠당 몇 명씩 배정하지?', 'share')
  assert.equal(rooms({ 전체_명: 17, 모둠_수: 4 }, /모둠당/), 4)
})

test('coverage rounds up while completed batches round down', () => {
  const ride = calculator('수학여행에 버스가 몇 대 필요해?', 'coverage')
  assert.equal(ride({ 전체_명: 81, 대당_용량_명: 40 }, /필요/), 3)
  assert.equal(ride({}, /빈자리/), 39)
  assert.equal(ride({ 대당_용량_명: 0 }, /빈자리/), '—')
  const cut = calculator('리본을 자르면 최대 몇 조각 나오고 얼마나 남아?', 'capacity')
  assert.equal(cut({ 보유량_m: 0.3, 조각당_사용량_m: 0.1 }, /최대/), 3)
  assert.equal(cut({ 보유량_m: 0.29 }, /남는/), 0.09)
  const supply = calculator('하루에 먹는 사료로 며칠 먹을 수 있어?', 'capacity')
  assert.equal(supply({ 보유량_g: 413, 하루당_사용량_g: 100 }, /일/), 4)
})

test('compose rates with packaging, fixed extras and an existing supply', () => {
  const order = calculator('한 사람당 먹을 조각 수에 맞춰 피자를 몇 판 주문해야 해?', 'coverage')
  assert.equal(order({ 인원: 9, 인당_필요량_조각: 2, 판당_용량_조각: 8 }, /필요 수량/), 3)
  assert.equal(order({}, /여유/), 6)
  const prior = calculator(
    '미리 사둔 피자 조각을 빼고 한 사람당 먹을 조각에 맞춰 몇 판 주문해야 해?',
    'coverage'
  )
  assert.equal(
    prior({ 인원: 9, 인당_필요량_조각: 2, 이미_있는_수량_조각: 3, 판당_용량_조각: 8 }, /필요 수량/),
    2
  )
  const classes = calculator(
    '학급당 학생 수와 인당 종이 갯수로 여유분까지 총 몇 장 필요하지?',
    'total'
  )
  assert.equal(classes({ 학급_수: 3, 학급당_명: 20, 인당_장: 2, 여유분_장: 4 }, /총 필요/), 124)
  const balance = calculator('창고에 입고하고 출고하면 몇 개 남을까?', 'balance')
  assert.equal(balance({ 처음_개: 12, 추가_개: 18, 사용_개: 31 }, /부족/), 1)
  assert.equal(balance({ 사용_개: 20 }, /남는/), 10)
})

test('tare is subtracted once per container and duplex printing rounds per copy', () => {
  const net = calculator('전체 무게에서 상자당 포장 무게를 빼면 과일만 몇 그램이야?', 'weight')
  assert.equal(net({ 총중량_g: 800, 포장_무게_g: 35, 용기_개수: 4 }, /순중량/), 660)
  assert.equal(net({ 총중량_g: 100 }, /순중량/), '—')
  const gross = calculator('포장 용기 무게를 포함한 총중량이 얼마야?', 'weight')
  assert.equal(gross({ 순중량_g: 70, 포장_무게_g: 2.5 }, /총중량/), 72.5)
  const print = calculator('자료를 여러 부 양면 인쇄하려면 종이가 몇 장 필요해?', 'printing')
  assert.equal(print({ 문서_쪽수: 5, 인쇄_부수: 4 }, /필요한 용지/), 12)
  assert.equal(print({ 문서_쪽수: 4 }, /필요한 용지/), 8)
})

test('leave explicit amounts, assignments, activity logs and other domains alone', () => {
  for (const request of [
    '상자당 8개면 총 몇 개 필요하지?',
    '사탕을 한 봉지에 세 개씩 담으면 몇 봉지가 필요해?',
    '과일 두 박스면 총 몇 개야?',
    '친구들에게 당번을 돌아가며 배정해 줘',
    '재고가 몇 병 남았는지 기록할래',
    '총 금액을 한 명당 얼마씩 나눠 내면 될까?',
    '단가와 수량에 배송비를 더해서 몇 명이 나눠 내야 해?',
    '은과 황동, 자개로 장식을 몇 개 만들 수 있을까?',
    '귤을 담으려면 몇 상자가 필요해?',
    '재료 없이 오늘 몇 시간 일해야 해?',
  ])
    assert.equal(inferBatches(request), null, request)
})

test('recurring use distinguishes a single session, a full day and a whole trip', () => {
  for (const unit of ['그램', 'g']) {
    const trip = calculator(
      '매번 같은 양으로 주는 사료를 캠핑 갈 때 몇 ' + unit + ' 챙길까?',
      'consumption'
    )
    assert.equal(trip({ 회당_사용량_g: 32.5, 하루_횟수: 3, 일수: 4 }, /총 필요량/), 390)
    assert.equal(trip({}, /하루 사용량/), 97.5)
    assert.equal(trip({ 하루_횟수: 1.5 }, /총 필요량/), '—')
    assert.equal(trip({ 하루_횟수: 2, 일수: -1 }, /총 필요량/), '—')
  }
  const day = calculator('한 번에 먹는 사료로 하루 총 몇 그램이 필요할까?', 'consumption')
  assert.equal(day({ 회당_사용량_g: 21, 하루_횟수: 4 }, /하루 필요량/), 84)
  const reserve = calculator('매일 쓰는 기저귀는 여유분까지 여행에 몇 장 챙겨?', 'consumption')
  assert.equal(reserve({ 하루당_사용량_장: 7, 여유분_장: 5, 일수: 4 }, /총 필요량/), 33)
  assert.equal(reserve({ 하루당_사용량_장: 0.5 }, /총 필요량/), '—')
})

test('recurring consumption rounds only after combining the full daily rate', () => {
  const supply = calculator('매끼 사료를 같은 양으로 먹으면 며칠 먹을 수 있지?', 'capacity')
  assert.equal(supply({ 보유량_g: 452, 회당_사용량_g: 50, 하루_횟수: 3 }, /사용 가능/), 3)
  assert.equal(supply({}, /남는/), 2)
  assert.equal(supply({ 회당_사용량_g: 0 }, /사용 가능/), '—')
  const pack = calculator('캠핑 동안 한 사람당 매일 마실 생수는 몇 병 사야 할까?', 'coverage')
  assert.equal(pack({ 인원: 3, 하루당_사용량_L: 1.5, 일수: 3, 병당_용량_L: 2 }, /필요 수량/), 7)
  assert.equal(pack({}, /남는/), 0.5)
  assert.equal(pack({ 병당_용량_L: 0 }, /필요 수량/), '—')
  for (const request of [
    '매번 두 끼씩 먹고 여행에 사료 몇 g 챙겨?',
    '매번 삼십 g 먹는 사료를 총 몇 그램 준비하지?',
    '매번 운동 기록을 추가할래',
    '남은 페이지를 하루에 몇 쪽씩 읽어야 할까?',
  ])
    assert.equal(inferBatches(request), null, request)
})

test('pool the contents of equal groups before dividing among people or teams', () => {
  const fruit = calculator(
    '상자마다 같은 개수의 귤을 담았어. 모아서 친구들한테 나누면 몇 개가 남아?',
    'share'
  )
  assert.equal(fruit({ 상자_수: 5, 상자당_개: 7, 인원: 6 }, /남는/), 5)
  assert.equal(fruit({}, /한 명당/), 5)
  assert.equal(fruit({ 상자당_개: 8 }, /전체 수량/), 40)
  assert.equal(fruit({ 상자_수: 0 }, /남는/), 0)
  assert.equal(fruit({ 상자_수: 2.5 }, /한 명당/), '—')
  const teams = calculator('한 묶음에 들어 있는 종이를 전부 팀별로 나누면 몇 장씩 돌아가?', 'share')
  assert.equal(teams({ 묶음_수: 4, 묶음당_장: 25, 팀_수: 3 }, /팀당/), 33)
  const candy = calculator(
    '상자당 봉지 수와 봉지당 개수를 알아. 사탕을 다 모아서 학생들에게 나눠 주면 몇 개씩 돌아가?',
    'share'
  )
  assert.equal(candy({ 상자_수: 3, 상자당_봉지: 5, 봉지당_개: 7, 인원: 8 }, /한 명당/), 13)
  assert.equal(candy({}, /남는/), 1)
})

test('order whole packages for the shortfall after adding reserves and deducting stock', () => {
  const calculatorForOrder = calculator(
    '학생 한 명당 필요량에 여유분까지 더하고 재고를 빼면 문구를 몇 박스 더 사야 해?',
    'coverage'
  )
  const entries = {
    인원: 8,
    인당_필요량_개: 3,
    여유분_개: 5,
    이미_있는_수량_개: 7,
    박스당_용량_개: 10,
  }
  assert.equal(calculatorForOrder(entries, /총 필요량/), 29)
  assert.equal(calculatorForOrder({}, /추가 필요량/), 22)
  assert.equal(calculatorForOrder({}, /필요 수량/), 3)
  assert.equal(calculatorForOrder({}, /남는/), 8)
  assert.equal(calculatorForOrder({ 이미_있는_수량_개: 30 }, /필요 수량/), 0)
  assert.equal(calculatorForOrder({}, /남는/), 1)
  assert.equal(calculatorForOrder({ 여유분_개: -1 }, /필요 수량/), '—')
  assert.equal(calculatorForOrder({ 여유분_개: 0, 박스당_용량_개: 0 }, /필요 수량/), '—')
})

test('an intermediate question about the rate leaves the last total as the target', () => {
  const drink = calculator(
    '음료가 한 묶음당 몇 병씩 들었는지랑 몇 묶음 주문했는지 알면 총 몇 병이야?',
    'total'
  )
  assert.equal(drink({ 묶음_수: 4, 묶음당_병: 6 }, /합계 · 병/), 24)
  assert.equal(drink({ 묶음_수: 0 }, /합계/), 0)
  assert.equal(drink({ 묶음_수: 1.5 }, /합계/), '—')
  const books = calculator('선반 수와 선반당 상자 수, 상자당 책 수로 총 몇 권이야?', 'total')
  assert.equal(books({ 선반_수: 4, 선반당_상자: 2, 상자당_책: 3 }, /합계 · 권/), 24)
  const petals = calculator('화분 수와 화분당 꽃 수를 알면 총 몇 송이야?', 'total')
  assert.equal(petals({ 화분_수: 8, 화분당_꽃: 3 }, /합계/), 24)
})

test('count individual parts before purchasing whole packages', () => {
  const request =
    '서랍마다 손잡이를 달 거야. 서랍장 수랑 서랍장당 서랍 수, 팩당 손잡이 수로 최소 몇 팩 사야 할지 알고 싶어'
  for (const wording of [request, request.replace(/[ .,]/g, '')]) {
    const order = calculator(wording, 'coverage')
    const values = { 서랍장_수: 5, 서랍장당_서랍: 4, 팩당_손잡이: 6 }
    assert.equal(order(values, /총 필요량/), 20)
    assert.equal(order({}, /필요 수량 · 팩/), 4)
    assert.equal(order({}, /여유분/), 4)
    assert.equal(order({ 서랍장_수: 3 }, /필요 수량/), 2)
    assert.equal(order({ 팩당_손잡이: 0 }, /필요 수량/), '—')
    assert.equal(order({ 팩당_손잡이: 5, 서랍장당_서랍: -1 }, /총 필요량/), '—')
  }
})

test('equal measured shares keep fractional units and use the recipient count', () => {
  for (const unit of ['밀리리터', 'mL', '미리리터']) {
    const tea = calculator(
      '차가 몇 ' + unit + '인지와 컵이 몇 개인지 알아. 나눠 따르면 한 컵에 몇 ' + unit + '씩이지?',
      'share'
    )
    assert.equal(tea({ 전체_분량_mL: 997, 컵_수: 4 }, /컵당 분량/), 249.25)
    assert.equal(tea({ 컵_수: 0 }, /컵당 분량/), '—')
    assert.equal(tea({ 컵_수: 2.5 }, /컵당 분량/), '—')
    assert.equal(tea({ 전체_분량_mL: -20, 컵_수: 3 }, /컵당 분량/), '—')
  }
  const bottles = calculator('전체 리터 수를 여러 병에 균등하게 나눠 담으면 병당 몇 ml야?', 'share')
  assert.equal(bottles({ 전체_분량_L: 2.5, 병_수: 4 }, /병당/), 625)
  const rice = calculator('쌀을 그릇에 똑같이 나누면 한 그릇에 몇 그램씩이지?', 'share')
  assert.equal(rice({ 전체_분량_g: 705, 그릇_수: 2 }, /그릇당/), 352.5)
})

test('when only full packages are sold, report the unused part of the purchase', () => {
  const order = calculator(
    '스티커를 팩으로만 살 수 있어. 필요한 장수와 한 팩에 든 장수로 몇 장이 남을까?',
    'coverage'
  )
  assert.equal(order({ 필요량_장: 29, 팩당_용량_장: 8 }, /남는/), 3)
  assert.equal(order({}, /구매 수량/), 4)
  assert.equal(order({ 필요량_장: 32 }, /남는/), 0)
  assert.equal(order({ 필요량_장: 0 }, /구매 수량/), 0)
  assert.equal(order({ 팩당_용량_장: 0 }, /남는/), '—')
  const bean = calculator('원두를 봉지 단위로 사면 필요량을 쓰고 몇 그램 남을까?', 'coverage')
  assert.equal(bean({ 필요량_g: 160.5, 봉지당_용량_g: 100 }, /남는/), 39.5)
})
