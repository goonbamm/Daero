// Offline state changes on real stored outputs only. No predictor or DOM.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createMachine } from '../../../public/program.js'
import { score } from '../projection/judge.mjs'

const names = { sum: '합계', mean: '평균', min: '최솟값', max: '최댓값', count: '건수' }
const legacy = { ...names, min: '최소', max: '최대' }

// Report the visible metric by name, independent of the order of two results.
function snapshot(vm, g, insert) {
  const labels = g.metrics.map((m) => (insert ? names : legacy)[m])
  const list = removal(vm)
  if (g.scope === 'all') {
    const values = labels.map((key) => {
      const fields = vm.view.filter((v) => v.kind === 'show' && v.label === key)
      assert.equal(fields.length, 1)
      return fields[0].value
    })
    return { size: list.value.length, values: [[null, ...values]] }
  }
  const label = insert ? '그룹별 결과' : '분류별 집계'
  const matches = vm.view.filter((v) => v.kind === 'table' && v.label === label)
  assert.equal(matches.length, 1)
  const table = matches[0]
  const keys = labels.map((k) => table.headers.indexOf(k))
  assert(keys.every((i) => i > 0))
  const values = table.value.map((row) => [row[0], ...keys.map((i) => row[i])])
  return { size: list.value.length, values }
}

function removal(vm) {
  const matches = vm.view.filter((v) => v.kind === 'list' && v.label.endsWith('누르면 삭제'))
  assert.equal(matches.length, 1)
  return matches[0]
}

function play(g, pred, events) {
  const vm = createMachine(pred.source)
  const insert = pred.nodes[15].op === 'insert'
  const frames = []
  for (const e of events) {
    try {
      if (e.op === 'add') {
        if (g.scope === 'group') assert(vm.set(insert ? '이름' : '분류', e.key))
        assert(vm.set(g.unit, e.value))
        assert(vm.press('추가'))
      } else if (e.op === 'delete') {
        assert(vm.press(removal(vm).label, e.index))
      } else if (e.op === 'undo') {
        assert(vm.canUndo && vm.undo())
      } else {
        assert.equal(e.op, 'reset')
        assert(vm.reset())
      }
      frames.push(snapshot(vm, g, insert))
    } catch (error) {
      return { frames, error: error.name + ' at ' + e.op }
    }
  }
  return { frames, error: null }
}

for (const { id, goal, prediction, events, reassess } of JSON.parse(readFileSync(0, 'utf8'))) {
  const strict = reassess ? score(goal, prediction).reason : null
  const changes = events ? play(goal, prediction, events) : null
  console.log(JSON.stringify({ id, strict, changes }))
}
