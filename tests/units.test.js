import assert from 'node:assert/strict'
import test from 'node:test'
import { createMachine, designGoal, plan } from '../public/index.js'
import { unitFacts } from '../public/units.js'

const make = (text) => createMachine(plan(text)[0].source)
function near(value, expected) {
  assert.ok(
    Math.abs(value - expected) < 1e-6 * Math.max(1, expected),
    String(value) + ' vs ' + expected
  )
}

test('learn the unit names in this utterance and traverse its rates in both directions', () => {
  const first = '자루당 일곱 상자, 상자당 세 묶음, 묶음당 두 알이면 다섯 자루는 몇 알이야?'
  assert.deepEqual(designGoal(first).examples, [])
  const m = make(first)
  assert.equal(m.read('알'), 210)
  m.set('상자당_묶음', 5)
  assert.equal(m.read('알'), 350)
  const reverse = make('90알이 필요해. 묶음당 3봉지, 봉지당 11알이면 몇 묶음을 사야 해?')
  assert.equal(reverse.read('묶음'), 3)
  reverse.set('봉지당_알', 8)
  assert.equal(reverse.read('묶음'), 4)
  reverse.set('봉지당_알', 0)
  assert.ok(reverse.view.some((v) => v.kind === 'alert' && v.enabled))
  assert.equal(reverse.view.find((v) => v.label === '묶음').value, '—')
  reverse.undo()
  assert.equal(reverse.read('묶음'), 4)
})

test('a connected path with arbitrary orientation and order, no fixed subject dictionary', () => {
  for (let length = 1; length <= 7; length++) {
    // "daxaa", "daxab", ... are fresh local units, absent from the weights.
    const name = (i) => 'dax' + String.fromCharCode(97 + length) + String.fromCharCode(97 + i)
    for (let start = 0; start < 2; start++) {
      let expected = 17
      const facts = []
      for (let i = 0; i < length; i++) {
        const reverse = (i + start) % 2
        const rate = i + 2
        const a = name(i + reverse),
          b = name(i + 1 - reverse)
        facts.unshift(rate + ' ' + b + ' per ' + a)
        expected = reverse ? expected / rate : expected * rate
      }
      for (const forward of [true, false]) {
        const [given, asked] = forward ? [name(0), name(length)] : [name(length), name(0)]
        const text = 'I have 17 ' + given + ', ' + facts.join(', ') + '. How many ' + asked + '?'
        const m = make(text)
        assert.equal(m.view.filter((v) => v.kind === 'num').length, length + 1)
        near(m.read(asked), forward ? expected : 289 / expected)
        m.set(given, 34)
        near(m.read(asked), forward ? expected * 2 : 578 / expected)
      }
    }
  }
})

test('do not silently ignore disconnected rates, unknown inputs, negative signs or cycles', () => {
  for (const text of [
    '5 mips per kit, 3 tors per bag, I have 2 kits. How many mips?',
    '5 mips per kit, 2 kits per mip, I have 3 kits. How many mips?',
    '5 mips per kit, 2 mips per kit, I have 3 kits. How many mips?',
    '5 mips per kit, I have 3 kits and 10 bags. How many mips?',
    '5 mips per kit, I have 3 kits at $48. How many mips?',
    '5 mips per kit, I have -3 kits. How many mips?',
    '5 mips per kit, I have 3 kits. How many bags?',
    '다발당 8장, 선반당 3묶음, 5다발은 몇 장이야?',
  ])
    assert.equal(unitFacts(text, /[가-힣]/.test(text), new Set()), null, text)
  for (const s of ['0 mips per kit. How many mips?', '3 mips per constructor. How many mips?'])
    assert.equal(designGoal(s), null)
})

test('purpose-only requests compose a solid, a physical property, and a sale', () => {
  const text =
    'If I sell by weight, how much can I earn from my cylindrical vat of liquid given its density?'
  const d = designGoal(text)
  const m = make(text)
  assert.equal(d.examples.length, 4)
  for (const [height, radius, density, price] of [
    [2, 3, 4, 5],
    [1, 7, 0.35, 9.2],
  ]) {
    m.set('height', height)
    m.set('radius', radius)
    m.set('Mass_per_volume', density)
    m.set('Price_per_mass', price)
    near(m.read('Amount'), Math.PI * radius ** 2 * height * density * price)
  }
  m.set('radius', -1)
  assert.ok(m.view.filter((v) => v.kind === 'show').every((v) => v.value === '—'))
  const energy = make('How much electricity will my printer use to complete 120 leaflets?')
  energy.set('Power_W', 44)
  energy.set('Items_per_hour', 30)
  near(energy.read('Energy_Wh'), 176)
})

test('inverse calculation with an inferred cylinder is editable and guarded', () => {
  const text = '원통형 물탱크를 비우는 데 걸리는 시간'
  const m = make(text)
  for (const [r, h, q] of [
    [5, 9, 27],
    [1.3, 4, 12],
  ]) {
    m.set('반지름', r)
    m.set('높이', h)
    m.set('시간당_부피', q)
    near(m.read('부피'), Math.PI * r * r * h)
    near(m.read('시간_h'), (Math.PI * r * r * h) / q)
  }
  const n = make('부채꼴 모양 화단의 면적을 알고 싶어.')
  n.set('반지름', 4)
  n.set('중심각_도', 135)
  near(n.read('면적'), (Math.PI * 16 * 135) / 360)
  n.set('중심각_도', 361)
  assert.ok(n.view.some((v) => v.kind === 'alert' && v.enabled))
})
