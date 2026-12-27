import { createMachine } from '../public/index.js'
import { outlineProgram } from '../outline-model.js'
import test from 'node:test'
import assert from 'node:assert/strict'

test('a generated data query must compile and keep its operands and externally supplied facts', () => {
  const question = '박스마다 쓰는 비용을 12500원 이하로 맞추고 싶어'
  const query = '박스 비용# | by 박스 | sum 비용 | le 비용 예산=12500'
  const result = outlineProgram(question, query)
  assert.equal(result.type, 'program')
  const m = createMachine(result.source)
  const save = m.view.find((x) => x.kind === 'button')
  for (const [key, v] of [
    ['Z', 12499],
    ['Y', 12500],
    ['X', 12501],
    ['Z', 3500],
  ]) {
    m.set('박스', key)
    m.set('비용', v)
    assert.ok(m.press(save.id))
  }
  assert.deepEqual(m.view.find((x) => x.kind === 'table').value, [['Y', 12500]])
  for (const [request, answer] of [
    [question, query.replace('=12500', '=25')],
    [question, query.replace('박스', '박스12500').replace('=12500', '=0')],
    [question, query + ' | by 미정'],
    [question, query + ' | note test'],
    [question, query + '\nbutton 임의 => 비용=2'],
    ['cost per unit', 'Cost#300 Metres# | require Metres>0 | show Unit=Cost/Metres'],
    ['check this', 'x# | show val=fetch(x)'],
    ['check this', 'x# | show val=document.cookie'],
    ['얼마인지 알려줘', '?'],
    ['위치', 'UNSUPPORTED'],
    ['x', null],
    ['test', 'x'.repeat(2050)],
  ])
    assert.equal(outlineProgram(request, answer), null, String(answer).slice(0, 60))
})
