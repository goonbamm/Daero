import assert from 'node:assert/strict'
import test from 'node:test'
import { inferPartition } from '../public/partition.js'
import { createMachine } from '../public/program.js'

function open(text, kind) {
  const proposal = inferPartition(text)
  assert.deepEqual(proposal?.cues, ['geometry:' + kind], text)
  const app = createMachine(['app 시험', ...proposal.lines].join('\n'))
  return (values, label) => {
    for (const [name, n] of Object.entries(values)) assert.ok(app.set(name, n), name)
    return app.view.find((item) => item.kind === 'show' && label.test(item.label))?.value
  }
}

test('interior divider thickness reduces the clear width, leaving one more gap than dividers', () => {
  const read = open(
    '서랍 내부 폭과 칸막이 두께를 센티로 쟀어. 칸막이 개수에 맞춰 균등하게 나누면 한 칸 폭이 몇 센티야?',
    'partition'
  )
  assert.equal(read({ 전체_폭_cm: 101, 칸막이_두께_cm: 2, 칸막이_개수: 3 }, /한 칸/), 23.75)
  assert.equal(read({}, /칸 수/), 4)
  assert.equal(read({ 칸막이_개수: 0 }, /한 칸/), 101)
  assert.equal(read({ 칸막이_개수: 1.5 }, /한 칸/), '—')
  assert.equal(read({ 칸막이_개수: 4, 전체_폭_cm: 8 }, /한 칸/), '—')
  assert.equal(read({ 칸막이_두께_cm: -1 }, /한 칸/), '—')
})

test('the maximum constrains the minimum count and the actual pitch', () => {
  const stairs = open(
    '전체 계단 높이와 최대 단 높이를 cm로 재면 최소 몇 단이고 한 단의 높이는 얼마야?',
    'spacing'
  )
  assert.equal(stairs({ 전체_높이_cm: 330, 최대_단높이_cm: 20 }, /최소 단 수/), 17)
  assert.equal(stairs({}, /한 단 높이/), 19.41176471)
  assert.equal(stairs({ 전체_높이_cm: 300 }, /한 단 높이/), 20)
  assert.equal(stairs({ 최대_단높이_cm: 0 }, /한 단 높이/), '—')
  const fence = open(
    '전체 길이는 미터로, 최대 간격은 센티로 재서 양끝까지 기둥을 똑같이 세우면 몇 개야?',
    'spacing'
  )
  assert.equal(fence({ 전체_길이_m: 4.5, 최대_간격_cm: 100 }, /실제 간격/), 90)
  assert.equal(fence({}, /기둥 수/), 6)
})

test('uniform layers combine metric dimensions and round package counts only at the end', () => {
  const bed = open(
    '정원 면적은 제곱미터, 모래를 깔 깊이는 센티야. 봉지당 리터 수로 몇 봉지 필요한지 계산해 줘.',
    'layer'
  )
  assert.equal(bed({ '면적_m²': 1.3, 두께_cm: 4, 봉지당_용량_L: 20 }, /봉지/), 3)
  assert.equal(bed({}, /부피/), 52)
  assert.equal(bed({ '면적_m²': 1.5 }, /봉지/), 3)
  assert.equal(bed({ 봉지당_용량_L: 0 }, /봉지/), '—')
  assert.equal(bed({ 봉지당_용량_L: 10, 두께_cm: -1 }, /봉지/), '—')
  const coating = open('면적을 cm²로 재고 두께는 mm로 쟀어. 고르게 덮으면 몇 mL 필요해?', 'layer')
  assert.equal(coating({ '면적_cm²': 140.5, 두께_mm: 2 }, /부피/), 28.1)
})

test('leave explicit dimensions, missing roles and incompatible units to other planners', () => {
  for (const phrase of [
    '단 높이가 최대 18cm이면 최소 계단 수는 몇 개야?',
    '칸막이 두 개를 세우면 같은 칸의 폭은 얼마야?',
    '전체 길이가 삼십 센티일 때 최대 간격을 지키려면 최소 몇 구간이야?',
    '면적과 깊이로 물을 몇 킬로그램 채울까?',
    '면적이랑 포대 수를 기록할래',
    '직사각형의 가로 세로 길이로 면적을 알고 싶어',
  ])
    assert.equal(inferPartition(phrase), null, phrase)
})
