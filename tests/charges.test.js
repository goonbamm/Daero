import assert from 'node:assert/strict'
import test from 'node:test'
import { plan, createMachine } from '../public/index.js'

function quote(text, inputs, output, expected) {
  const [app] = plan(text) ?? []
  assert.equal(app?.type, 'program', text)
  const vm = createMachine(app.source)
  for (const [label, value] of Object.entries(inputs))
    assert.ok(vm.set(label, value), label + ' in ' + app.source)
  assert.equal(
    vm.view.find((x) => x.kind === 'show' && output.test(x.label))?.value,
    expected,
    app.source
  )
}
test('a budget and the names of expenses determine a signed sum', () => {
  quote(
    '용돈에서 교통비랑 식비를 쓰고 나면 얼마 남아?',
    { 용돈_원: 8800, 교통비_원: 750, 식비_원: 4000 },
    /남은/,
    4050
  )
  quote(
    '가스비랑 수도요금이랑 전기료는 다 합치면 얼마야?',
    { 가스비_원: 100, 수도요금_원: 500, 전기료_원: 3000 },
    /총/,
    3600
  )
})
test('one-off and recurring charges have independent multipliers', () => {
  quote(
    '등록비랑 하루 대여료로 며칠 동안 총 얼마가 들어?',
    { 등록비_원: 2000, 하루_대여료_원: 5500, 일수: 4 },
    /총/,
    24000
  )
  quote('출근일 동안 버스비는 왕복으로 총 얼마야?', { 하루_버스비_원: 1600, 일수: 18 }, /총/, 57600)
})
test('the tip and its base carry the same currency', () => {
  const [app] = plan('식당에서 밥값이 몇 달러인지랑 팁을 몇 퍼센트 줄지 알면 팁은 몇 달러야?')
  assert.match(app.source, /section .*달러.*%/)
})

test('meter readings are cumulative and bills can be fixed charges', () => {
  quote(
    '지난 검침과 이번 검침 전기요금으로 킬로와트시당 평균 단가가 얼마야?',
    { 지난달_계량기_kWh: 101, 이번달_계량기_kWh: 129, 전기요금_원: 2800 },
    /평균 단가/,
    100
  )
  quote(
    '이번 달 전기세랑 가스비 다 합치면 얼마야?',
    { 전기세_원: 6300, 가스비_원: 4050 },
    /총/,
    10350
  )
  quote(
    '교통카드 잔액으로 몇 회 이용할 수 있을까?',
    { 잔액_원: 4050, 회당_요금_원: 1600 },
    /이용 횟수/,
    2
  )
  quote(
    '신발 정가랑 세일 가격을 보면 몇 퍼센트 할인하는 거야?',
    { 정가_원: 20000, 할인가_원: 15000 },
    /할인율/,
    25
  )
})
