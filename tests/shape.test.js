import test from 'node:test'
import assert from 'node:assert/strict'
import { inferGeometry } from '../public/geometry.js'
import { plan, createMachine } from '../public/index.js'

function source(phrase) {
  const plan = inferGeometry(phrase)
  assert.ok(plan, phrase)
  return ['app ' + phrase, ...plan.lines].join('\n')
}

test('a uniform margin changes both ends of a planar span and survives a partial correction', () => {
  const partial = createMachine(source('정사가 경 종이의 사방에 같은 폭'))
  partial.set('한변', 14)
  partial.set('테두리_폭', 2)
  const m = partial.fork(source('정사각형 종이의 사방에 같은 폭으로 여백을 두면 남은 면적은?'), {
    sameTurn: true,
  })
  assert.equal(m.read('남은_면적_m²'), 100)
  assert.equal(m.read('테두리_면적_m²'), 96)
  m.set('테두리_폭', 8)
  assert.ok(m.view.some((v) => v.kind === 'alert' && v.enabled))
})

test('outer borders grow both sides or a single radius', () => {
  const box = createMachine(source('직사각형 바깥에 통로를 두면 전체 면적은?'))
  box.set('가로', 11)
  box.set('세로', 8)
  box.set('테두리_폭', 1)
  assert.equal(box.read('전체_면적_m²'), 130)
  assert.equal(box.read('테두리_면적_m²'), 42)
  const pool = createMachine(source('둥근 연못의 바깥쪽에 둘러싼 산책로의 면적'))
  pool.set('반지름', 5)
  pool.set('테두리_폭', 2)
  assert.ok(Math.abs(pool.read('테두리_면적_m²') - Math.PI * 24) < 1e-7)
})

test('equal edges, diameter and number of objects remain independent dimensions', () => {
  const box = createMachine(source('정육면체의 부피가 궁금해'))
  assert.equal(box.view.filter((v) => v.kind === 'num').length, 1)
  box.set('한변', 5)
  assert.equal(box.read('부피'), 125)
  const circle = createMachine(source('원형 판의 지름을 알면 면적이 얼마야?'))
  circle.set('지름', 10)
  assert.ok(Math.abs(circle.read('면적_m²') - Math.PI * 25) < 1e-7)
  const many = createMachine(source('같은 크기의 정사각형 여러 장의 면적을 합하면?'))
  many.set('개수', 7)
  many.set('한변', 3)
  assert.equal(many.read('합계_면적_m²'), 63)
  many.set('개수', 2.5)
  assert.ok(many.view.some((v) => v.kind === 'alert' && v.enabled))
})

test('material coverage, work and unit density link in the stated direction', () => {
  const direct = createMachine(
    source('직사각형 벽을 칠하면 제곱미터당 필요한 페인트로 총 몇 리터야?')
  )
  direct.set('가로', 5)
  direct.set('세로', 6)
  direct.set('제곱미터당_페인트_L', 0.25)
  assert.equal(direct.read('필요한_페인트_L'), 7.5)
  const cover = createMachine(
    source('삼각형 벽에 페인트를 리터당 칠하는 면적으로 보면 몇 리터 필요해?')
  )
  cover.set('밑변', 8)
  cover.set('높이', 6)
  cover.set('L당_면적_m²', 3)
  assert.equal(cover.read('필요한_페인트_L'), 8)
  const area = createMachine(source('원형 천을 재단하면 제곱미터당 무게로 총 몇 킬로그램일까?'))
  area.set('반지름', 3)
  area.set('제곱미터당_무게_kg', 0.08)
  assert.ok(Math.abs(area.read('총_무게_kg') - 0.72 * Math.PI) < 1e-7)
  const job = createMachine(source('정사각형 벽을 칠하는데 분당 작업 면적을 알면 몇 분 걸릴까?'))
  job.set('한변', 8)
  job.set('분당_면적_m²', 4)
  assert.equal(job.read('소요_시간_분'), 16)
})

test('shape and dimensional context resolve homophones without changing unrelated inventory', () => {
  const noisy = plan('직육면체 나무토막의 가로랑 새로랑 높이가 있으면 겉넓이 몇 재고 센티야?')[0]
    .source
  const stock = plan('가게에 상품 재고가 몇 개 남았는지 알고 싶어')[0].source
  assert.match(stock, /현재|남은/)
  assert.match(noisy, /면적|겉넓이/)
  const tank = createMachine(source('원통 모양 통을 분당 몇 리터씩 물로 채우면 몇 분 걸려?'))
  tank.set('반지름', 1)
  tank.set('높이', 2)
  tank.set('분당_부피_L', 50)
  assert.ok(Math.abs(tank.read('소요_시간_분') - 40 * Math.PI) < 1e-7)
})

test('a conventional preview scale yields to an explicit scale', () => {
  const partial = '평행사변형 색종이 한 장의 넓이는'
  const proposal = plan(partial, [], undefined, true)[0]
  assert.match(proposal.source, /밑변_cm/)
  const revised = plan(partial + ' 몇 제곱밀리미터야?')[0]
  assert.match(revised.source, /밑변_mm/)
  assert.doesNotMatch(revised.source, /밑변_cm/)
})

test('a closed circuit shares its first and last point, with a positive spacing', () => {
  const vm = createMachine(
    source('원형 정원의 둘레에 일정한 간격으로 가로등을 놓으면 몇 개 필요해?')
  )
  assert.ok(vm.set('반지름', 3))
  assert.ok(vm.set('배치_간격_m', 2))
  assert.equal(vm.read('필요_수량_개'), 10)
  assert.ok(vm.set('배치_간격_m', 0))
  assert.ok(vm.view.some((v) => v.kind === 'alert' && v.enabled))
})
