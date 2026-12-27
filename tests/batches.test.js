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
