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
