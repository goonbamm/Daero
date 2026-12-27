import assert from 'node:assert/strict'
import test from 'node:test'
import { createMachine } from '../public/program.js'
import { inferIntensity } from '../public/intensity.js'

function calculator(text) {
  const result = inferIntensity(text)
  assert.ok(result, text)
  const machine = createMachine(['app 시험', ...result.lines].join('\n'))
  return (values, label) => {
    for (const [field, value] of Object.entries(values)) assert.ok(machine.set(field, value))
    return machine.view.find((part) => part.kind === 'show' && label.test(part.label))?.value
  }
}

test('electrical energy multiplies use time by power before applying the tariff', () => {
  const bill = calculator('선풍기를 매일 켜면 한 달 전기 요금은 얼마야?')
  const fields = { 소비전력_W: 50, 하루_사용시간_h: 6, 사용_일수: 30, kWh당_단가_원: 130 }
  assert.equal(bill(fields, /전기 요금/), 1170)
  assert.equal(bill({ 사용_일수: 12 }, /전력 사용량 · kWh/), 3.6)
  assert.equal(bill({ 하루_사용시간_h: 25 }, /전기 요금/), '—')
  const energy = calculator('소비전력이 킬로와트일 때 몇 분 동안 사용한 전력량은?')
  assert.equal(energy({ 소비전력_kW: 2, 사용시간_분: 45 }, /Wh$/), 1.5)
  const metered = calculator('전기 사용량으로 전기 요금을 알고 싶어')
  assert.equal(metered({ 전력사용량_kWh: 7, kWh당_단가_원: 110 }, /요금/), 770)
})

test('fuel efficiency is a direction-sensitive conversion', () => {
  const trip = calculator('주행 연비로 왕복 기름값과 톨비를 인당 얼마씩 나누면 될까?')
  const input = {
    편도_거리_km: 90,
    연비_km_per_L: 15,
    리터당_가격_원: 1600,
    총_통행료_원: 3000,
    인원: 3,
  }
  assert.equal(trip(input, /한 명당/), 7400)
  assert.equal(trip({ 편도_거리_km: 45 }, /유류비/), 9600)
  assert.equal(trip({ 연비_km_per_L: 0 }, /유류비/), '—')
  const range = calculator('남은 기름으로 얼마나 더 갈 수 있지?')
  assert.equal(range({ 남은_연료_L: 8, 연비_km_per_L: 11 }, /거리/), 88)
  const efficiency = calculator('내 차의 실제 연비가 얼마야?')
  assert.equal(efficiency({ 사용한_연료_L: 32, 주행_거리_km: 420 }, /연비/), 13.125)
  const refill = calculator('주유량과 리터당 가격을 알면 총 주유비가 얼마야?')
  assert.equal(refill({ 주유량_L: 12, 리터당_가격_원: 1500 }, /주유 비용/), 18000)
})

test('mixtures weight each value by its mass and reject invalid percentages', () => {
  const price = calculator('무게가 다른 원두 두 종류를 섞으면 평균 단가가 얼마야?')
  assert.equal(
    price({ 첫째_질량_kg: 3, 둘째_질량_kg: 1, 첫째_단가_원: 4000, 둘째_단가_원: 6000 }, /단가/),
    4500
  )
  const blend = calculator('농도가 다른 두 용액을 섞으면 농도가 몇 퍼센트야?')
  assert.equal(
    blend({ 첫째_질량_g: 20, 둘째_질량_g: 80, 첫째_농도_퍼센트: 12, 둘째_농도_퍼센트: 2 }, /농도/),
    4
  )
  assert.equal(blend({ 둘째_농도_퍼센트: 110 }, /농도/), '—')
  const dilute = calculator('소금물에 맹물을 섞으면 염도가 얼마나 될까?')
  assert.equal(dilute({ 첫째_질량_g: 50, 추가할_물_g: 150, 첫째_농도_퍼센트: 8 }, /농도/), 2)
  assert.equal(dilute({ 첫째_질량_g: 0, 추가할_물_g: 0 }, /농도/), '—')
  const heat = calculator('세 종류의 물을 섞을 때 최종 온도가 궁금해.')
  assert.equal(
    heat(
      {
        첫째_질량_g: 100,
        둘째_질량_g: 100,
        셋째_질량_g: 200,
        첫째_온도_섭씨: 20,
        둘째_온도_섭씨: 60,
        셋째_온도_섭씨: 80,
      },
      /온도/
    ),
    60
  )
})

test('decline known amounts, unsupported conditions and unrelated logs', () => {
  for (const text of [
    '난방기 전기 요금이 300원이라면',
    '사용 전력 백 와트인 기기를 켰을 때 전기 요금이 궁금해',
    '오븐을 두 시간 켠 전력량',
    '기름값을 기록할래',
    '전기차의 충전 요금은?',
    '뜨거운 물과 얼음을 섞은 온도',
    '농도를 맞추려면 물을 얼마나 더 섞어야 해?',
    '주행 연비를 차종별로 비교해 줘',
  ])
    assert.equal(inferIntensity(text), null, text)
})
