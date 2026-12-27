import test from 'node:test'
import assert from 'node:assert/strict'
import { inferGeometry } from '../public/geometry.js'
import { createMachine } from '../public/program.js'

function source(text) {
  const inferred = inferGeometry(text)
  assert.ok(inferred, text)
  return ['app ' + text, ...inferred.lines].join('\n')
}

test('a price or work rate composes with geometry, with no object catalog', () => {
  const circle = createMachine(source('원의 면적이 얼마야?'))
  assert.equal(circle.view.filter((v) => v.kind === 'num').length, 1)
  const circular = createMachine(source('둥근 화단 테두리를 두르는 끈의 가격이 궁금해'))
  circular.set('반지름', 3)
  circular.set('미터당_단가_원', 250)
  assert.ok(Math.abs(circular.read('총비용_원') - 1500 * Math.PI) < 1e-7)
  const field = createMachine(source('삼각형 공터의 면적과 시간당 작업량으로 작업 시간 계산'))
  field.set('밑변', 10)
  field.set('높이', 12)
  field.set('시간당_면적_m²', 4)
  assert.equal(field.read('시간_h'), 15)
  field.set('시간당_면적_m²', 0)
  assert.ok(field.view.filter((v) => v.kind === 'show').every((v) => v.value === '—'))
  const wall = createMachine(source('가로와 세로를 알면 도배 비용은 얼마야?'))
  wall.set('가로', 3)
  wall.set('세로', 2)
  wall.set('제곱미터당_단가_원', 900)
  assert.equal(wall.read('총비용_원'), 5400)
})

test('areas compose with distinct roles and remain editable across ASR revision', () => {
  const draft = createMachine(source('직사가 경 종이에서 삼각형을 오려'))
  draft.set('전체_가로', 8)
  draft.set('전체_세로', 3)
  draft.set('제외_밑변', 4)
  draft.set('제외_높이', 5)
  const final = draft.fork(source('직사각형 종이에서 삼각형을 오려내면 남은 면적은?'), {
    sameTurn: true,
  })
  assert.equal(final.read('남은_면적_m²'), 14)
  final.set('제외_밑변', 12)
  assert.ok(final.view.some((v) => v.kind === 'alert' && v.enabled))
  const sum = createMachine(source('정사각형과 직사각형 땅을 합친 면적'))
  sum.set('첫째_한변', 4)
  sum.set('둘째_가로', 7)
  sum.set('둘째_세로', 5)
  assert.equal(sum.read('합계_면적_m²'), 51)
})

test('a pump implies duration but keeps both the tank measurement and the input rate', () => {
  const start = createMachine(source('원기둥 용기에 펌프로 물을 가득'))
  start.set('반지름', 5)
  start.set('높이', 4)
  start.set('시간당_부피', 20)
  const updated = start.fork(source('원기둥 용기에 펌프로 물을 가득 채우려면 몇 분이나 걸리나요'), {
    sameTurn: true,
  })
  assert.equal(updated.read('부피'), 100 * Math.PI)
  assert.equal(updated.read('시간_h'), 5 * Math.PI)
  assert.ok(
    updated.view.some(
      (v) => v.kind === 'show' && v.label === '시간_분' && Math.abs(v.value - 300 * Math.PI) < 1e-5
    )
  )
  const bottles = createMachine(source('직육면체 수조를 채우려면 물이 몇 통 필요할까?'))
  bottles.set('가로', 5)
  bottles.set('세로', 2)
  bottles.set('높이', 3)
  bottles.set('한개당_부피_m³', 4)
  assert.equal(bottles.read('필요_수량'), 8)
})

test('leave grounded, ambiguous and unrelated requests to other inference paths', () => {
  for (const phrase of [
    '누구의 평균 면적이 가장 큰지 궁금해',
    '가로 5m, 세로 7m인 직사각형 넓이',
    '반지름 두 미터인 원의 넓이',
    '가로 다섯, 세로 일곱인 직사각형 넓이',
    '직사각형 세 개를 합친 면적',
    '직사각형 테두리와 면적',
    '세제곱미터당 가격과 걸리는 시간이 궁금한 원기둥 부피 계산',
    '원뿔 모양 틀 하나에 들어가는 재료의 무게가 궁금해.',
    '반원 모양 정원 둘레',
    '삼각형 둘레',
    '정원의 넓이',
  ])
    assert.equal(inferGeometry(phrase), null, phrase)
})

test('dimensions survive scale changes and distinguish right diagonals from areas', () => {
  const screen = createMachine(source('직사각형 화면의 대각선을 센티미터로 알고 싶어'))
  screen.set('가로_cm', 24)
  screen.set('세로_cm', 7)
  assert.equal(screen.read('대각선_cm'), 25)
  const box = createMachine(source('직육면체 그릇을 센티미터로 재면 물이 몇 리터 들어갈까'))
  box.set('가로_cm', 40)
  box.set('세로_cm', 25)
  box.set('높이_cm', 10)
  assert.equal(box.read('부피_L'), 10)
  const area = createMachine(source('윗변과 아랫변, 높이를 알 때 면적을 알고 싶어'))
  area.set('윗변', 5)
  area.set('아랫변', 6)
  area.set('높이', 8)
  assert.equal(area.read('면적_m²'), 44)
  assert.equal(inferGeometry('직사각형의 가로는 센티미터, 세로는 미터로 재면 대각선은?'), null)
})

test('center two arbitrary widths, measuring the allowance on each side', () => {
  const vm = createMachine(
    source('액자랑 사진 폭을 센티미터로 재고 가운데 맞추면 양쪽 여백이 얼마야?')
  )
  assert.ok(vm.set('액자_폭_cm', 60))
  assert.ok(vm.set('사진_폭_cm', 48))
  assert.equal(vm.read('한쪽_길이_cm'), 6)
})

test('the first measured invariant determines the missing side and the other invariant', () => {
  const partial = createMachine(source('직사각형 종이의 둘래랑 세로를 쟀어'))
  assert.ok(partial.set('둘레_m', 42))
  assert.ok(partial.set('세로_m', 8))
  const revised = partial.fork(source('직사각형 종이의 둘레랑 세로를 쟀어. 넓기는 얼마야?'), {
    sameTurn: true,
  })
  assert.equal(revised.read('가로_m'), 13)
  assert.equal(revised.read('면적_m²'), 104)
  revised.set('둘레_m', 16)
  assert.ok(revised.view.filter((v) => v.kind === 'show').every((v) => v.value === '—'))
  const field = createMachine(source('직사각형의 면적과 가로를 알면 둘레가 얼마야?'))
  field.set('면적_m²', 84)
  field.set('가로_m', 12)
  assert.equal(field.read('세로_m'), 7)
  assert.equal(field.read('둘레_m'), 38)
  const circle = createMachine(source('원의 둘레를 알면 넓이를 구하고 싶어'))
  circle.set('둘레_m', 6 * Math.PI)
  assert.ok(Math.abs(circle.read('면적_m²') - 9 * Math.PI) < 1e-7)
})

test('distance along a slope derives from its horizontal and vertical projections', () => {
  for (const text of [
    '경사로 수평 거리와 수직 높이를 알면 빗면의 길이는?',
    '사다리를 벽에 세웠어. 벽과의 거리랑 높이를 알아',
  ]) {
    const ladder = createMachine(source(text))
    ladder.set('수평거리_m', 5)
    ladder.set('높이_m', 12)
    assert.equal(ladder.read('빗변_m'), 13)
  }
})

test('use area and one base length to recover a height, or report area and perimeter together', () => {
  const sheet = createMachine(source('직사각형의 넓이가 몇 제곱센티인지 알고 가로를 알아'))
  sheet.set('면적_cm²', 105)
  sheet.set('가로_cm', 14)
  assert.equal(sheet.read('세로_cm'), 7.5)
  const triangle = createMachine(source('삼각형의 면적과 높이를 알면 밑변은?'))
  triangle.set('면적_m²', 42)
  triangle.set('높이_m', 7)
  assert.equal(triangle.read('밑변_m'), 12)
  const both = createMachine(source('직사각형 둘레와 넓이를 센티로'))
  both.set('가로_cm', 11)
  both.set('세로_cm', 6)
  assert.equal(both.read('둘레_cm'), 34)
  assert.equal(both.read('면적_cm²'), 66)
})

test('grade uses horizontal distance even if the hypotenuse is also available', () => {
  const partial = createMachine(source('오르막의 수평 거리와 높이 차를 센티로 알아'))
  partial.set('수평거리_cm', 24)
  partial.set('높이_cm', 7)
  const slope = partial.fork(
    source('오르막의 수평 거리와 높이 차를 센티로 알아. 기울기가 몇 퍼센트야?'),
    { sameTurn: true }
  )
  assert.equal(slope.read('빗변_cm'), 25)
  assert.equal(slope.read('경사율_퍼센트'), 700 / 24)
  assert.equal(inferGeometry('경사로의 높이와 수평 거리를 알아. 각도가 몇 도야?'), null)
})

test('diagonals, bases and heights have distinct roles on quadrilaterals', () => {
  const kite = createMachine(source('마름모의 두 대각선을 센티로 쟀어'))
  kite.set('긴_대각선_cm', 17)
  kite.set('짧은_대각선_cm', 11)
  assert.equal(kite.read('면적_cm²'), 93.5)
  const p = createMachine(source('평행사변형의 밑변과 높이로 면적 구하기'))
  p.set('밑변', 17)
  p.set('높이', 11)
  assert.equal(p.read('면적_m²'), 187)
})

test('compose lateral area and both bases or use a single spherical radius', () => {
  const box = createMachine(source('직육면체의 겉넓이를 제곱센티로'))
  box.set('가로_cm', 7)
  box.set('세로_cm', 5)
  box.set('높이_cm', 2)
  assert.equal(box.read('면적_cm²'), 118)
  const can = createMachine(source('원기둥의 지름과 높이를 알면 표면적은?'))
  can.set('지름', 6)
  can.set('높이', 8)
  assert.ok(Math.abs(can.read('면적_m²') - 66 * Math.PI) < 1e-7)
  const sphere = createMachine(source('구의 부피를 세제곱센티로'))
  sphere.set('반지름_cm', 6)
  assert.ok(Math.abs(sphere.read('부피_cm³') - 288 * Math.PI) < 1e-7)
})

test('a single boundary can have three independent edges or evenly spaced posts', () => {
  const fence = createMachine(source('삼각형의 세 변을 재서 한 바퀴 도는 길이'))
  fence.set('첫째_변', 8)
  fence.set('둘째_변', 6)
  fence.set('셋째_변', 7.5)
  assert.equal(fence.read('둘레_m'), 21.5)
  fence.set('셋째_변', 14)
  assert.ok(fence.view.some((v) => v.kind === 'alert' && v.enabled))
  const posts = createMachine(source('직사각형 마당 둘레에 일정한 간격으로 기둥을 몇 개 세워?'))
  posts.set('가로', 9)
  posts.set('세로', 6)
  posts.set('배치_간격_m', 2)
  assert.equal(posts.read('필요_수량_개'), 15)
  assert.equal(inferGeometry('삼각형 한 바퀴 길이'), null)
  assert.equal(inferGeometry('삼각형의 세 변을 따라 두 바퀴 걸으면?'), null)
})

test('single paper sheets retain geometry, quantities of several stay grounded', () => {
  const sheet = createMachine(source('평행사변형 종이 한 장의 넓이를 제곱센티로'))
  sheet.set('밑변_cm', 7)
  sheet.set('높이_cm', 5)
  assert.equal(sheet.read('면적_cm²'), 35)
  assert.equal(inferGeometry('평행사변형 종이 두 장의 넓이'), null)
})

test('a pyramid scales its base-height product before converting volume units', () => {
  const p = createMachine(source('센티로 잰 정사각뿔 용기에 몇 밀리리터 들어가?'))
  p.set('한변_cm', 5)
  p.set('높이_cm', 12)
  assert.equal(p.read('부피_mL'), 100)
  const box = createMachine(source('직사각뿔의 부피를 센티미터로 재서 리터로'))
  box.set('가로_cm', 25)
  box.set('세로_cm', 20)
  box.set('높이_cm', 6)
  assert.equal(box.read('부피_L'), 1)
})

test('mass follows volume and density in the corresponding length units', () => {
  const cube = createMachine(source('정육면체의 밀도 g/cm³로 무게를 그램으로'))
  cube.set('한변_cm', 4)
  cube.set('밀도_g_per_cm³', 0.7)
  assert.equal(cube.read('총_무게_g'), 44.8)
  const block = createMachine(source('직육면체의 밀도와 무게를 kg/m³로 알아'))
  block.set('가로', 2)
  block.set('세로', 4)
  block.set('높이', 3)
  block.set('밀도_kg_per_m³', 30)
  assert.equal(block.read('총_무게_kg'), 720)
})

test('work rates can imply the area to be covered', () => {
  const work = createMachine(source('직사각형 바닥을 분당 처리하는 양을 알 때'))
  work.set('가로', 12)
  work.set('세로', 5)
  work.set('분당_면적_m²', 4)
  assert.equal(work.read('소요_시간_분'), 15)
})

test('a measured volume composes with either fill time or an early price per litre', () => {
  const pump = createMachine(source('원통에 시간당 일정한 양을 부으면 얼마나 걸려?'))
  pump.set('반지름', 2)
  pump.set('높이', 9)
  pump.set('시간당_부피', 3)
  assert.ok(Math.abs(pump.read('시간_h') - 12 * Math.PI) < 1e-7)
  const partial = createMachine(source('직육면체 탱크의 리터당'))
  partial.set('가로', 0.5)
  partial.set('세로', 0.4)
  partial.set('높이', 0.2)
  partial.set('리터당_단가_원', 30)
  const full = partial.fork(source('직육면체 탱크의 리터당 단가를 알 때 총비용은?'), {
    sameTurn: true,
  })
  assert.ok(Math.abs(full.read('총비용_원') - 1200) < 1e-7)
})
