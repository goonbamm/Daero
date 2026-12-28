import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import model from '../../../public/flow-weights.js'
import { createMachine } from '../../../public/program.js'
import { makePredictor } from '../../../public/flow.js'
import { pair } from './pair.mjs'
import { projectRecord } from './project.js'
import { attached, flowURL } from './attach.mjs'

function synthetic() {
  const scores = (n) => Array.from({ length: 16 }, () => new Array(n).fill(-30))
  const p = {
    tokens: ['9', '3'],
    op: scores(model.ops.length),
    unit: scores(model.units.length),
    scope: scores(model.scopes.length),
    start: scores(2),
    end: scores(2),
    args: [scores(16), scores(16), scores(16)],
  }
  const op = (i, name, x = 10) => (p.op[i][model.ops.indexOf(name)] = x)
  const scope = (i, name, x = 10) => (p.scope[i][model.scopes.indexOf(name)] = x)
  const unit = (i, name, x = 10) => (p.unit[i][model.units.indexOf(name)] = x)
  for (let i = 0; i < 16; i++) op(i, 'none', 0)
  unit(0, '시간')
  unit(1, '단가')
  unit(5, '기준')
  p.start[5] = [1, 2]
  p.end[5] = [0, 3]
  op(10, 'sum')
  return { p, op, scope, unit, project: () => projectRecord(model, p, 0.905) }
}
test('new decoder branches only on insert, after the fixed confidence gate', () => {
  const raw = readFileSync(flowURL, 'utf8')
  const lines = attached('./project.js').split('\n')
  assert.equal(lines[0], 'import { projectRecord } from "./project.js"')
  const branch = lines.findIndex((s) => s.includes('return projectRecord'))
  assert.equal(lines[branch - 1].trim(), 'if (confidence < 0.65) return null')
  assert.equal(
    lines[branch].trim(),
    "if (ops[15] === 'insert') return projectRecord(model, p, confidence)"
  )
  lines.splice(branch, 1)
  assert.equal(lines.slice(1).join('\n'), raw)
})
test('joint scope can select a key despite a locally higher empty symbol', () => {
  const { scope, op, project } = synthetic()
  scope(10, 'group')
  op(2, 'key', -2)
  const a = project()
  assert.equal(a.nodes[2].op, 'key')
  assert.equal(a.nodes[10].scope, 'group')
  assert.deepEqual(a.nodes[10].args, [0, 2])
  assert.equal(a.confidence, 0.905)
})
test('combine two fields, a bound, grouping, two distinct outputs and edit', () => {
  const { p, op, scope, project } = synthetic()
  op(6, 'mul', 50)
  op(5, 'fixed', 40)
  op(8, 'ge', 25)
  op(2, 'key')
  op(12, 'sum', 12)
  op(12, 'mean', 10)
  op(13, 'select')
  op(14, 'replace')
  for (const i of [10, 12]) scope(i, 'group')
  const a = project()
  assert.equal(a.nodes[5].at, 1)
  assert.equal(a.nodes[5].value, 3)
  assert.equal(a.nodes[6].op, 'mul')
  assert.deepEqual(a.nodes[8].args, [6, 5])
  assert.deepEqual(a.nodes[12].args, [6, 2])
  assert.equal(a.nodes[12].op, 'mean')
  assert.deepEqual(a.nodes[14].args, [4, 13, 9])
  const vm = createMachine(a.source)
  for (const [hours, price] of [
    [1, 2],
    [3, 4],
    [4, 5],
  ]) {
    assert(vm.set('이름', '가'))
    assert(vm.set('시간', hours))
    assert(vm.set('단가', price))
    assert(vm.press('추가'))
  }
  assert.deepEqual(vm.view.find((x) => x.kind === 'table').value, [['가', 32, 16]])
  p.tokens = ['긴', '문장']
  assert.notEqual(project().nodes[5].op, 'fixed')
})
test('subtraction order uses both pointer heads, including reversed data columns', () => {
  const { p, op, project } = synthetic()
  op(6, 'sub', 50)
  p.args[0][6][0] = 1
  p.args[1][6][1] = 1
  assert.deepEqual(project().nodes[6].args, [0, 1])
  p.args[0][6][1] = 4
  p.args[1][6][0] = 3
  assert.deepEqual(project().nodes[6].args, [1, 0])
})
test('independent graph features compile across multiple aggregate and grouping choices', () => {
  let count = 0
  for (const keys of [0, 1, 2])
    for (const metric of ['min', 'max', 'sum', 'mean', 'count'])
      for (const test of ['none', 'ge', 'lt'])
        for (const edit of [false, true]) {
          const { op, scope, project } = synthetic()
          op(10, metric, 20)
          for (let j = 0; j < keys; j++) op(2 + j, 'key', 40)
          scope(10, keys ? 'group' : 'all')
          if (test !== 'none') {
            op(5, 'fixed')
            op(8, test)
          }
          if (edit) {
            op(13, 'select')
            op(14, 'replace')
          }
          const item = project()
          assert.equal(item.nodes[8].op, test)
          assert.equal(item.nodes[10].op, metric)
          assert.equal(item.nodes[10].args.length, 1 + keys)
          assert.equal(item.nodes[10].args[0], metric === 'count' ? 4 : 0)
          assert.equal(item.nodes[14].op, edit ? 'replace' : 'none')
          assert(createMachine(item.source))
          count++
        }
  assert.equal(count, 90)
})
test('original predictor unchanged and text rejection preserved on public development inputs', () => {
  const reference = makePredictor(model)
  const { original, projected } = pair(model)
  for (const x of [
    '',
    null,
    'time',
    '비밀번호',
    '타이머 설정',
    '진단해줘',
    '가'.repeat(271),
    '{입력}',
    '이전 앱',
    '송금해',
  ]) {
    assert.equal(original(x), null)
    assert.equal(projected(x), null)
  }
  for (const name of ['reading', 'contrast']) {
    const rows = JSON.parse(readFileSync(new URL('../../flow/' + name + '.json', import.meta.url)))
    for (const { text } of rows) {
      const old = original(text),
        next = projected(text)
      assert.deepEqual(old, reference(text))
      if (old && old.nodes[15].op !== 'insert') assert.deepEqual(next, old)
      if (next && old) assert.equal(next.confidence, old.confidence)
    }
  }
})
