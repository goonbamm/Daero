// Data production only. A tree is an annotation, never an input to a planner.
// Integers are column references, '$' denotes the table of submitted rows.
// Array nodes identify a typed operation. Shared terms become one VM slot.
import assert from 'node:assert/strict'
import { encode, decode } from '../relations/codec.js'
import { lower } from '../relations/lower.js'
import { unpack, describe, targets } from '../relations/novelty/graph.mjs'

export const columnName = ([, name, unit]) => (unit ? name + '_' + unit : name)
export function compile(scene, instruction) {
  const [write, tree] = instruction
  assert(['append', 'upsert'].includes(write))
  assert(['list', 'table', 'show'].includes(tree[0]))
  const slots = scene.fields.map((f) =>
    f[0] === 'num' ? ['num', columnName(f), 0] : [f[0], columnName(f)]
  )
  const root = slots.length
  const submit = write === 'append' ? '추가' : '저장'
  slots.push([write, submit, ...Array.from({ length: root }, (_, i) => i)])
  const shared = new Map()
  function emit(term) {
    if (term === '$') return root
    if (Number.isInteger(term)) {
      assert(term >= 0 && term < root)
      return term
    }
    assert(Array.isArray(term))
    const key = JSON.stringify(term)
    if (shared.has(key)) return shared.get(key)
    const [op, ...xs] = term
    const args = op === 'const' ? xs : xs.map(emit)
    const label = term === tree ? '결과' : op === 'const' ? '' : '값' + slots.length
    const index = slots.push([op, label, ...args]) - 1
    shared.set(key, index)
    return index
  }
  const output = emit(tree)
  // Count the editing controls in the same 16-slot budget as the computation.
  if (write === 'append') slots.push(['edit', '수정', root])
  slots.push(['remove', '삭제', root])
  const packet = encode(scene.title, slots)
  assert.deepEqual(decode(packet), slots)
  const source = lower(packet).source
  const rows = unpack(packet)
  const fingerprint = targets(rows, output).map((q) => describe(rows, q))
  return { write, submit, source, slots, fingerprint }
}

const choices = [
  ['gt', 'ge', 'lt', 'le', 'eq', 'ne'],
  ['and', 'or'],
  ['sum', 'mean', 'low', 'high'],
  ['gHigh', 'gLow', 'gMean', 'gSum'],
  ['add', 'sub', 'mul', 'max', 'min', 'div'],
  ['top', 'bottom'],
  ['floor', 'ceil', 'round'],
]
// Replace every occurrence of a shared sub-expression in one operation.
export function alternatives(instruction, sibling) {
  const [write, tree] = instruction
  const out = new Map()
  const add = (why, c) => {
    if (
      JSON.stringify(c) !== JSON.stringify(instruction) &&
      c[1][0] === tree[0] &&
      !out.has(JSON.stringify(c))
    )
      out.set(JSON.stringify(c), { why, variant: c })
  }
  add('paired-intent', sibling)
  const swap = write === 'append' ? 'upsert' : 'append'
  add(write + '→' + swap, [swap, tree])
  if (tree[0] === 'table' && tree[1] === '$' && tree[2] === 0 && tree[3] === 1) {
    for (const op of ['gHigh', 'gLow', 'gSum'])
      add('latest→' + op, ['append', ['table', [op, '$', 0, 1], 0, 1]])
  }
  const visit = (term) => {
    if (!Array.isArray(term)) return
    const [op, ...args] = term
    const key = JSON.stringify(term)
    const replace = (why, newTerm) => {
      const change = (t) =>
        !Array.isArray(t) ? t : JSON.stringify(t) === key ? newTerm : t.map(change)
      add(why, [write, change(tree)])
    }
    for (const other of choices.find((group) => group.includes(op)) || []) {
      if (op !== other) replace(op + '→' + other, [other, ...args])
    }
    if (op === 'where') replace('조건 누락', args[0])
    if (op === 'explode') {
      // Treat the entire comma-separated field as a single entity. Replace
      // its relation and value uses together, preserving all other decisions.
      function removeSplit(x, asTable = false) {
        if (!Array.isArray(x)) return x
        if (JSON.stringify(x) === key) return asTable ? args[0] : args[2]
        return x.map((child, i) => removeSplit(child, i === 1))
      }
      add('쉼표 분리 누락', [write, removeSplit(tree)])
    }
    if (op === 'top' || op === 'bottom') replace('순위 누락', args[0])
    if (['min', 'max', 'abs', 'ceil', 'floor', 'round'].includes(op)) replace(op + ' 생략', args[0])
    if (op === 'if') replace('조건 반전', [op, args[0], args[2], args[1]])
    if (op === 'elapsed') replace('시작과 끝 교체', [op, args[1], args[0]])
    if (op === 'sub' || op === 'div') replace('좌우 교체', [op, args[1], args[0]])
    if (op === 'shift') replace('날짜 유지', args[0])
    for (const a of args) visit(a)
  }
  visit(tree)
  return [...out.values()]
}
