import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decodeLine, encodeLine, compileRecipes } from '../public/lines.js'
import { valid } from '../public/schema.js'

test('every compact record has an unambiguous round trip', () => {
  const specs = [
    { type: 'timer', seconds: 55, rest: 60 },
    { type: 'notes' },
    { type: 'split', amount: 1, people: 5 },
    { type: 'counter', goal: 9 },
    { type: 'checklist', items: ['one\ntwo', '\\', '"a"', '<b>'] },
    {
      type: 'tracker',
      title: '샘플',
      fields: [
        { label: '이름', kind: 'text' },
        { label: '돈', kind: 'number', unit: '원' },
      ],
    },
    { type: 'calculator', title: '단가', formula: '금액 1999 / 개수 3' },
  ]
  assert.ok(valid(specs))
  assert.deepEqual(specs.map(encodeLine).map(decodeLine), specs)
})
test('compact records reject wrong arity, wrong field types and ambiguous input', () => {
  for (const line of [
    '[',
    'null',
    '42',
    '{}',
    '["timer",1]',
    '["notes",null]',
    '["notes"]\n["notes"]',
    '["tracker","T",[["A","number",null]]]',
    '["__proto__"]',
    '["counter", -1]',
    '["timer","1",2]',
  ]) {
    assert.throws(() => decodeLine(line), TypeError)
  }
  assert.throws(() => encodeLine({ type: 'timer' }), TypeError)
})
test('markdown recipes compile only declared aliases and fenced data', () => {
  const ok = '## hi | 안녕\n\n```genlet\n["notes"]\n```\n'
  assert.deepEqual(compileRecipes(ok).get('안녕'), [{ type: 'notes' }])
  for (const bad of [
    ok + ok,
    ok.slice(0, -2),
    ok.slice(10),
    ok.replace('hi', '  '),
    ok.replace('["notes"]', '["notes"]\n["notes"]'),
    ok.replace('notes', 'hi'),
  ]) {
    assert.throws(() => compileRecipes(bad), SyntaxError)
  }
  assert.equal(compileRecipes('## hi\n```js\nalert(1)\n```').size, 0)
})

test('Daero and legacy recipes share one catalog and validation rules', () => {
  const current = '## journal\n```daero\n["notes"]\n```\n'
  const legacy = '## old journal\n```genlet\n["notes"]\n```\n'
  const recipes = compileRecipes(legacy + current)
  assert.equal(recipes.size, 2)
  assert.deepEqual(recipes.get('journal'), recipes.get('old journal'))
  assert.throws(
    () => compileRecipes(legacy + current.replace('journal', 'old journal')),
    SyntaxError
  )
  assert.throws(() => compileRecipes(current.replace('notes', 'not-valid')), /at line 3/)
  assert.throws(() => compileRecipes(current.slice(0, -4)), /Unclosed Daero block/)
  assert.equal(compileRecipes(current.replace('daero', 'daero-extra')).size, 0)
})

test('references are explicit, acyclic, and restricted to a prior numeric KRW column', () => {
  const split = decodeLine('["split",{"sum":"금액"},4]')
  const table = decodeLine('["tracker","예산",[["금액","number","원"]]]')
  assert.equal(valid([table, split]), true)
  assert.equal(valid([split, table]), false)
  assert.equal(valid([split]), false)
  assert.equal(valid([{ ...table, fields: [{ label: '금액', kind: 'text' }] }, split]), false)
  assert.equal(
    valid([{ ...table, fields: [{ label: '금액', kind: 'number', unit: 'kg' }] }, split]),
    false
  )
  assert.equal(valid([table, { ...split, amount: { sum: '돈' } }]), false)
  assert.equal(valid([table, { ...split, amount: { sum: '금액', url: 'test' } }]), false)
})

test('only named numeric fields already present in a recipe are addressable', () => {
  for (const alias of [
    '{minutes} rest',
    '{people} for {people}',
    '{goal} bags',
    '{people} {people}',
    '{people}{amount} bill',
    '{__proto__}',
    '{people};{text}',
    '{people}',
    '1 and {people} seats',
    '#{people} seats',
  ]) {
    assert.throws(
      () => compileRecipes('## ' + alias + '\n```genlet\n["split",500,4]\n```'),
      SyntaxError
    )
  }
  assert.throws(
    () => compileRecipes('## {seconds} read | {minutes} read\n```genlet\n["timer",60,30]\n```'),
    SyntaxError
  )
  assert.throws(
    () => compileRecipes('## {minutes} min {seconds} s\n```genlet\n["timer",60,30]\n```'),
    SyntaxError
  )
})
