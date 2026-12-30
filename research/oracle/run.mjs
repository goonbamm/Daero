import { cases } from './cases.mjs'
import { toRoles, synthesize, structure } from './synth.mjs'
import { parse } from '../encoding/ir.mjs'
import { verify } from '../compact/verify.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const read = (p) => JSON.parse(fs.readFileSync(p + '.json'))
const save = (p, x) => fs.writeFileSync(p + '.json', JSON.stringify(x, null, 2) + '\n')
const requests = read('../copygraph/requests'),
  items = [],
  logs = []
function replay(machine, steps) {
  let checks = 0
  for (const step of steps) {
    if (Array.isArray(step)) assert.ok(machine.press(...step))
    else if (typeof step === 'string') {
      if (step === '~') assert.ok(machine.undo())
      else assert.equal(machine.press(step.replace(/^-/, '')), !step.startsWith('-'), step)
    } else
      for (const [k, v] of Object.entries(step)) {
        if (!'=!'.includes(k[0])) {
          assert.ok(machine.set(k, v), k)
          continue
        }
        const x = machine.view.find((x) =>
          k === '!경고' ? x.kind === 'alert' : x.label === k.slice(1)
        )
        assert.ok(x, k)
        assert.deepEqual(k[0] === '!' ? x.enabled : x.value, v)
        checks++
      }
  }
  return checks
}
for (const { id, reason, plan, steps, note } of cases.sort((a, b) => a.id - b.id)) {
  try {
    const ir = structure(plan)
    const { src, machine } = synthesize(JSON.parse(JSON.stringify(ir)))
    const checks = replay(machine, steps)
    assert.ok(checks >= 2)
    logs.push({ id, reason, checks, complete: !note, steps: steps.length, terms: ir.terms.length })
    items.push({
      ...requests[id - 1],
      title: plan.title,
      src,
      passed: !note,
      note: note || '직접 작성한 의미 구조로 합성 · ' + checks + '개 검사 통과',
      size: '의미 구조 · ' + ir.roles.length + '개 선언',
    })
  } catch (e) {
    console.log(id, e.message.slice(0, 280))
    process.exitCode = 1
  }
}
console.log('New', logs.length, logs.filter((x) => x.complete).length)
if (process.exitCode) process.exit()
const old = []
for (const f of 'abcd')
  for (const { id, src, steps, passed } of read('../compact/' + f)) {
    const tree = parse(src)
    const ir = JSON.parse(JSON.stringify(toRoles(tree)))
    const result = synthesize(ir)
    assert.deepEqual(parse(result.src), tree)
    const checks = verify({ id, src: result.src, steps })
    old.push({ id, checks, steps: steps.length, passed, terms: ir.terms.length })
  }
console.log(
  'Legacy',
  old.length,
  old.reduce((s, x) => s + x.checks, 0)
)
assert.equal(new Set(logs.map((x) => x.id)).size, 30)
assert.equal(old.length, 100)
save('items', items)
save('report', { logs, old })
save(
  'roles',
  cases.map(({ id, plan }) => ({ id, ...structure(plan) }))
)
