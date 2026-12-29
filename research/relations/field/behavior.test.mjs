import assert from 'node:assert/strict'
import { execute } from './action.mjs'
import { createPlanner } from '../planner.js'
import examples from '../examples.json' with { type: 'json' }
import { mutations, compare } from '../novelty/index.mjs'
import { mask } from './mask.mjs'
const plan = createPlanner()
const item = plan(examples[2][2])
const rows = [
  ['가', '바다'],
  ['나', '들판'],
  ['가', '들판'],
]
const inputs = rows.flatMap(([이름, 대상]) => [
  ['set', '이름', 이름],
  ['set', '대상', 대상],
  ['press', '저장'],
])
const check = [
  ...inputs,
  ['expect', '최고 항목', ['들판'], { unordered: true }],
  ['expect', '대상별 건수', [['들판', 2]], { unordered: true, columns: [0, 1] }],
  ['undo'],
  ['expect', '최고 항목', ['들판', '바다'], { unordered: true }],
]
assert(execute(item.source, check).pass)
assert.equal(execute(item.source, [['press', '저장']]).reason, 'action')
assert.equal(execute(item.source, [...inputs, ['expect', '최대', ['들판']]]).reason, 'binding')
assert.equal(
  execute(item.source, [...inputs, ['expect', '최고 항목', ['들판', '들판'], { unordered: true }]])
    .reason,
  'value'
)
assert.equal(
  execute(item.source, [...inputs, ['expect', '최고 항목', ['들판', '바다'], { unordered: true }]])
    .reason,
  'value'
)
const total = plan(examples[4][2])
assert(
  execute(total.source, [
    ['set', '금액', 120000],
    ['press', '추가'],
    ['expect', '남은 양', 180000],
    ['expect', '달성률 (%)', 40],
  ]).pass
)
const targets = compare(item.packet, 5)
assert(targets.results.length === 1)
const wrong = mutations(item.packet, 5).filter((t) => t.change.from === 'upsert')
assert(wrong.some((t) => execute(t.source, check).reason === 'value'))
const { packet, source } = item
const outline = item.slots.map((s, i) => i + '  ' + JSON.stringify(s)).join('\n')
const id = 'D00',
  text = examples[2][2]
const trace = ['lab', 'release', 'guarded'].map((arm) => ({
  id,
  text,
  arm,
  source,
  declined: false,
  route: 'Daero · 관계 모델',
  outline,
  tools: null,
  response: 'committed',
  failed: false,
}))
const baseline = {
  rows: [
    {
      id,
      picks: { rule: 0, suffix: 0, linear: 0 },
      candidates: [{ source, packet }],
      other: { records: { source }, flow228: { source }, flow2m: { source } },
    },
  ],
}
const { work, key } = mask([{ id, text }], trace, baseline)
assert.equal(work[0].submissions.length, 1)
assert.equal(key[id].chosen, 0)
assert.equal(key[id].aliases.guarded.direct, false)
assert.throws(() => mask([{ id, text }], trace.slice(1), baseline))
trace[0].source = total.source
assert.throws(() => mask([{ id, text }], trace, baseline))
console.log('ok: stated inputs, undo, value, dependency, missing arm, masking and provenance')
const { inspect } = await import('./essential.mjs')
const { default: operations } = await import('../dev/operations.json', { with: { type: 'json' } })
const hi = plan(operations[0])
const script = [
  ['가', 17],
  ['나', 12],
  ['가', 8],
].flatMap(([name, value]) => [
  ['set', '이름', name],
  ['set', '점수', value],
  ['press', '저장'],
])
script.push(['expect', '최댓값', 12])
const proof = inspect(hi.packet, { vm: script, focus: { label: '최댓값' } }, [['upsert'], ['high']])
assert(proof.proven)
assert(proof.novel)
const counterexample = inspect(hi.packet, { vm: script, focus: { label: '최댓값' } }, [
  ['upsert'],
  ['mean'],
])
assert(!counterexample.proven)
const unrelated = inspect(item.packet, { vm: check, focus: { label: '대상별 건수', column: 1 } }, [
  ['upsert'],
])
assert(unrelated.proven)
assert.throws(() =>
  inspect(item.packet, { vm: check, focus: { label: '대상별 건수', column: 4 } }, [['upsert']])
)
console.log('ok: fixed output, essential replacement, scalar, table column and counterexample')
