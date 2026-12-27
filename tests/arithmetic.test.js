import assert from 'node:assert/strict'
import test from 'node:test'
import { createMachine, createSession, designGoal } from '../public/index.js'
import { inferArithmetic } from '../public/arithmetic.js'

function solve(text, name) {
  const goal = designGoal(text)
  assert.ok(goal?.features.includes('arithmetic:' + name), text)
  const machine = createMachine(goal.source)
  return (values, output, expected) => {
    for (const [field, value] of Object.entries(values)) assert.ok(machine.set(field, value), field)
    const shown = machine.view.find((item) => item.kind === 'show' && output.test(item.label))
    assert.ok(shown, text)
    assert.equal(shown.value, expected)
  }
}

test('reverse a discount, compose independent percentage changes, and refuse singular inverses', () => {
  const back = solve('할인 후 가격과 할인율로 정가를 알고 싶어요', 'percent')
  back({ 할인가_원: 4200, 할인율: 30 }, /정가/, 6000)
  back({ 할인율: 100 }, /정가/, '—')
  back({ 할인율: 0 }, /정가/, 4200)
  const forward = solve('할인한 상품에 부가세까지 붙으면 얼마를 내야 해?', 'percent')
  forward({ 정가_원: 50000, 할인율: 20, 세율: 10 }, /결제/, 44000)
  forward({ 할인율: 120 }, /결제/, '—')
})

test('charge once, pay per unit, then split the bill', () => {
  const ask = solve('단가와 수량에 배송비도 포함해서 똑같이 나누면 얼마야?', 'bill')
  ask({ 개당_가격_원: 1200, 수량: 9, 배송비_원: 3000, 인원: 4 }, /한 명당/, 3450)
  ask({ 수량: 0 }, /한 명당/, 750)
  ask({ 인원: 0 }, /한 명당/, '—')
  ask({ 인원: 1.5 }, /한 명당/, '—')
})

test('coverage rounds up, capacity rounds down, recurring net savings must be positive', () => {
  const cover = solve('귤을 담으려면 몇 상자가 필요해?', 'coverage')
  cover({ 전체_수량_개: 35, 상자당_용량_개: 11 }, /상자/, 4)
  const budget = solve('교통비까지 예산에서 쓰면 티켓을 최대 몇 장 살 수 있을까?', 'capacity')
  budget({ 예산_원: 10000, 교통비_원: 1000, 장당_가격_원: 4000 }, /장/, 2)
  budget({ 예산_원: 900 }, /장/, '—')
  const recovery = solve('매년 절약한 돈으로 관리비도 내면서 설치비를 언제 회수할까?', 'duration')
  recovery({ 초기_비용_원: 510, 연간_절약액_원: 90, 연간_유지비_원: 20 }, /년/, 8)
  recovery({ 연간_유지비_원: 90 }, /년/, '—')
})

test('read the target from the question, and keep the units', () => {
  const needed = solve('남은 페이지를 하루에 몇 쪽씩 읽어야 할까?', 'pace')
  needed({ 남은_분량_쪽: 183, 남은_기간_일: 9 }, /하루/, 21)
  const growth = solve('지난 분기 대비 매출의 증감률이 궁금해', 'ratio')
  growth({ 이전_매출액: 250000, 현재_매출액: 200000 }, /증감률/, -20)
  growth({ 이전_매출액: 0 }, /증감률/, '—')
  for (const text of [
    '매달 이자까지 투자비 회수',
    '할인율 30% 적용한 가격',
    '배송비와 환율 비교해',
    '공책을 사고 싶어',
  ]) {
    assert.equal(inferArithmetic(text), null, text)
  }
})

test('interim alternatives retain input, yield to corrections and never decide the final meaning', () => {
  const turn = createSession().begin()
  const early = turn.preview('중고 피아노를 사려고 80만 원')
  assert.ok(early.design?.features.includes('target'))
  const entered = createMachine(early.design.source)
  entered.set('금액_원', 34000)
  entered.press('저축')
  const middle = turn.preview('중고 피아노를 사려고 80만 원을 모')
  assert.equal(entered.fork(middle.design.source, { sameTurn: true }).read('total'), 34000)
  const corrected = turn.preview('중고 피아노를 사려고 70만 원을 모')
  assert.equal(createMachine(corrected.design.source).read('목표_원'), 700000)
  const done = turn.commit('중고 피아노를 사려고 80만 원을 모으고 싶어')
  assert.equal(entered.fork(done.design.source, { sameTurn: true }).read('total'), 34000)
  const next = createSession().begin()
  assert.ok(
    next.preview('화분 몇 개 팔아요.').design?.features.some((f) => f.startsWith('breakEven='))
  )
  assert.equal(
    next
      .commit('화분 말고 수영 시간을 기록하고 싶어')
      .design?.features.some((f) => f.startsWith('breakEven=')) ?? false,
    false
  )
})

test('scale comparable bases and convert fixed rate units only once', () => {
  const portions = solve('레시피에서 인분을 늘리면 재료가 얼마나 필요할까?', 'proportion')
  portions({ 기존_인분: 4, 목표_인분: 6, 기존_재료량_g: 180 }, /재료량/, 270)
  const volume = solve('수조에 이미 물이 들어있어. 시간당 유량으로 채우려면 몇 분 걸릴까?', 'flow')
  volume({ 전체_용량_L: 480, 현재_물의_양_L: 80, 시간당_유량_L: 160 }, /분/, 150)
  volume({ 현재_물의_양_L: 490 }, /분/, '—')
  const change = solve('중량이 몇 퍼센트 줄었는지 계산해 줘', 'ratio')
  change({ 처음_무게_g: 240, 최종_무게_g: 180 }, /감소율/, 25)
})

test('calculate a per-unit value from a total with explicit units', () => {
  const rate = solve('전체 가격이랑 수량으로 한 개당 얼마인지 궁금해', 'unitPrice')
  rate({ 총_가격_원: 27000, 총_수량_개: 12 }, /개당/, 2250)
  rate({ 총_수량_개: 0 }, /개당/, '—')
})

test('use consistent time, storage and measurement scales', () => {
  const storage = solve('남은 저장공간에 사진을 몇 장 넣을 수 있을까?', 'data')
  storage({ 남은_공간_GB: 4, 사진_한장_MB: 3 }, /저장 가능/, 1333)
  const time = solve('파일을 다운로드하는 데 몇 분 걸릴까?', 'data')
  time({ 파일_용량_MB: 180, 초당_전송량_MB: 2 }, /분/, 1.5)
  const charge = solve('배터리 잔량으로 얼마나 오래 쓸 수 있어?', 'energy')
  charge({ 배터리_용량_Wh: 60, 현재_잔량_퍼센트: 50, 소비_전력_W: 12 }, /사용 시간/, 2.5)
  charge({ 소비_전력_W: 0 }, /시간/, '—')
  const index = solve('키랑 몸무게로 체질량지수 알고 싶어', 'index')
  index({ 키_cm: 160, 몸무게_kg: 64 }, /BMI/, 25)
})
test('distinguish absence from attendance, and account for prior progress', () => {
  const absent = solve('학급에서 결석률이 궁금해', 'ratio')
  absent({ 전체_학생수: 32, 결석_인원: 4 }, /결석/, 12.5)
  absent({ 결석_인원: 33 }, /결석/, '—')
  const pace = solve('이미 읽은 페이지를 빼고, 매일 읽으면 며칠 걸릴까?', 'pace')
  pace({ 전체_페이지_쪽: 253, 이미_읽은_쪽수_쪽: 50, 하루_독서량_쪽: 20 }, /일수/, 11)
})
test('infer a range, an updating mean and a two-outcome percentage', () => {
  const range = solve('최저 기온과 최고 기온으로 일교차를 계산해', 'range')
  range({ 최고_기온_섭씨: 7, 최저_기온_섭씨: -4 }, /일교차/, 11)
  const update = solve('기존 평점에 새 리뷰 점수를 추가하면 평균은?', 'weighted')
  update({ 기존_리뷰수: 9, 기존_평균_점수: 4, 새_점수: 5 }, /평균/, 4.1)
  const share = solve('승패로 승률을 구할래', 'share')
  share({ 이긴_경기수: 6, 진_경기수: 2 }, /승률/, 75)
})

test('choose the operational rounding direction and handle repeated adjustments', () => {
  const full = solve('사탕을 몇 봉지나 꽉 채울 수 있나?', 'capacity')
  full({ 전체_수량_개: 13, 봉지당_용량_개: 6 }, /봉지/, 2)
  const cost = solve('이용권 가격이랑 사용 가능 횟수로 회당 비용을 알고 싶어', 'unitPrice')
  cost({ 전체_가격_원: 13000, 사용_횟수: 4 }, /회당/, 3250)
  const double = designGoal(
    '쿠폰으로 몇 퍼센트 할인받고 카드로 또 몇 퍼센트 할인받으면 최종 가격은?'
  )
  const vm = createMachine(double.source)
  vm.set('정가_원', 20000)
  vm.set('쿠폰_할인율', 30)
  vm.set('카드_할인율', 5)
  assert.equal(vm.view.find((x) => x.kind === 'show').value, 13300)
})

test('unit scales work in both directions and with a second component', () => {
  const mass = solve('짐이 몇 키로 몇 그램인지 재서 전부 그램으로 바꾸면?', 'units')
  mass({ 무게_kg: 2.5, 무게_g: 77 }, /총 무게 · g/, 2577)
  mass({ 무게_g: -1 }, /무게/, '—')
  solve('밀리리터를 리터 단위로 바꾸면?', 'units')({ 용량_mL: 1300 }, /용량 · L/, 1.3)
  solve('몇 미터 몇 센티미터를 합쳐서 몇 센티야?', 'units')(
    { 길이_m: 3, 길이_cm: 42 },
    /길이 · cm/,
    342
  )
  solve('몇 시간 몇 분인지 합치면 총 몇 분이야?', 'units')(
    { 시간_시간: 2, 시간_분: 5 },
    /시간 · 분/,
    125
  )
})

test('a known rate may determine the part, the whole, or the remaining amount', () => {
  const take = solve('전체 좌석과 예약률로 예약된 자리가 몇 석인지 알고 싶어', 'ratio')
  take({ 전체_좌석수: 440, 예약률_퍼센트: 62.5 }, /예약/, 275)
  take({ 예약률_퍼센트: 101 }, /예약/, '—')
  solve('공연 전체 좌석수랑 예매율로 빈자리가 몇 석이야?', 'ratio')(
    { 전체_좌석수: 250, 예매율_퍼센트: 20 },
    /남은/,
    200
  )
  const all = solve('출석 인원과 출석률을 알면 전체 인원은 몇 명이야?', 'ratio')
  all({ 참석_인원: 35, 참석률_퍼센트: 70 }, /전체/, 50)
  all({ 참석률_퍼센트: 0 }, /전체/, '—')
})
