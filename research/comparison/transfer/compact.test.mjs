import test from 'node:test'
import assert from 'node:assert/strict'
import { createMachine } from '../../../public/program.js'
import { compileCalculator } from './compact.js'
import { mountable } from '../score.js'

test('uses positions, handles spaces, and emits four passive programs', () => {
  const line = '개당 가격|인원|총액|a*b'
  const expected = ['daero', 'openui', 'jsonRender', 'a2ui']
  const emit = expected.map((name) => compileCalculator(line, name))
  for (const [i, text] of emit.entries()) {
    assert(text)
    assert(mountable(i === 0 ? 'genlet' : expected[i], text))
  }
  const vm = createMachine(emit[0])
  assert(vm.set('개당_가격', 13) && vm.set('인원', 4))
  assert.equal(vm.view.find((x) => x.kind === 'show').value, 52)
})

test('precedence, associativity, decimals, signs, and multiple input counts', () => {
  for (const [expr, value] of [
    ['a-b-c', 3],
    ['a/(b-c+1)', 3],
    ['0.5*(a+b)*c', 13],
    ['-a*b+c', -34],
    ['a+b/c', 11],
    ['a/b/c', 1.125],
    ['a-(b-c)', 7],
    ['a/(b/c)', 4.5],
    ['a+b*c', 17],
  ]) {
    const vm = createMachine(compileCalculator('앞|중간|뒤|결과|' + expr))
    for (const [id, x] of [
      ['앞', 9],
      ['중간', 4],
      ['뒤', 2],
    ])
      assert(vm.set(id, x))
    assert.equal(vm.view.find((v) => v.kind === 'show').value, value)
  }
  assert(compileCalculator('폭|길이|높이|무게|비용|수량|합계|a+b+c+d+e+f'))
  assert(compileCalculator('반지름|지름|2*a'))
})

test('fails closed on malformed or non-numeric specs', () => {
  for (const bad of [
    null,
    {},
    1,
    'x|y|z|result|a/(b-c)',
    '',
    'x|y|z|?',
    'x|x|r|a+b',
    'x|y|r|a',
    'x|y|r|a+b+c',
    'a||x|a+b',
    'x|z|Math.random()',
    'x|z|a+1e999',
    'x|z|a+0.12345678',
    'x|z|a+0003',
    'x|z|a**2',
    'x|z|a+',
    'x|z|a 2',
    'x|z|2a',
    'x|z|a()',
    'x|z|a);clear(',
    'x|z|a\nshow x = 1',
    'x|z|a;alert(1)',
    'x|z|a+b',
    'x|y|z|a+b|x',
    'constructor|r|a',
    '<x>|z|a',
    '반경|면적|' + '('.repeat(12) + 'a' + ')'.repeat(12),
    'x|z|a+'.repeat(500),
  ]) {
    assert.equal(compileCalculator(bad), null, String(bad))
  }
  assert.equal(compileCalculator('값|결과|a', 'other'), null)
})
