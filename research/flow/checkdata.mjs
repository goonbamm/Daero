import { createInterface } from 'node:readline'
import { compileSlots } from '../../public/flow-ops.js'
import { createMachine } from '../../public/program.js'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const pilot = JSON.parse(readFileSync(new URL('pilot.json', import.meta.url)))
const traces = []
let count = 0,
  failed = 0,
  rejected = 0
const active = {}
for await (const line of createInterface({ input: process.stdin })) {
  const g = JSON.parse(line)
  assert.equal(g.length, 16)
  const size = g.filter((x) => x.op !== 'none').length
  active[size] = (active[size] || 0) + 1
  const i = count++
  if (g[15].op === 'reject') {
    rejected++
    continue
  }
  const src = compileSlots(g)
  if (!src) {
    if (failed++ < 2) console.error(line)
    continue
  }
  if (process.argv.includes('--pilot')) {
    const { unit, scope, before, after } = pilot[i]
    const vm = createMachine(src)
    for (const [j, x] of [4, 12, 8, 0].entries()) {
      assert(vm.set(unit, x))
      if (scope === 'group') assert(vm.set('이름', j === 1 ? '나' : '가'))
      assert(vm.press('추가'))
      const actual = vm.view.find((v) => v.kind === (scope === 'group' ? 'table' : 'show')).value
      if (j >= 2) assert.deepEqual(actual, j === 2 ? before : after)
    }
    traces.push({ i, size })
  }
}
console.log(JSON.stringify({ count, failed, rejected, active, traces }))
assert.equal(failed, 0)
if (process.argv.includes('--pilot')) assert.equal(count, 64)
