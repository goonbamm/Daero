// Fabricated cases only. Test scoring and failure modes without accessing
// the one-pass corpus, invoking any language model or opening a browser.
import assert from 'node:assert/strict'
import { evaluate, eligibility, judge } from './grade.mjs'
import { mask } from './mask.mjs'
import { ids, group, audit, validate } from './seal.mjs'
import { prescribed } from './essential.mjs'
import { encode } from '../codec.js'
import { lower } from '../lower.js'
const slots = [
  ['text', '이름'],
  ['num', '점수', 0],
  ['upsert', '저장', 0, 1],
  ['high', '', 2, 1],
  ['show', '최댓값', 3],
]
const packet = encode('검사', slots)
const { source } = lower(packet)
const outline = slots.map((s, i) => i + '  ' + JSON.stringify(s)).join('\n')
const vm = [
  ['set', '이름', '가'],
  ['set', '점수', 13],
  ['press', '저장'],
  ['set', '이름', '나'],
  ['set', '점수', 7],
  ['press', '저장'],
  ['set', '이름', '가'],
  ['set', '점수', 1],
  ['press', '저장'],
  ['expect', '최댓값', 7],
]
const steps = [{ do: '가13 나7 가1', expect: '7' }]
const goals = validate(
  ids.map((id) => ({ id, text: '검사 ' + id, criteria: '마지막 최댓값', allowed: '점수', steps }))
)
const agenda = ids.map((id) => ({
  id,
  scope: group(id) === 'outside' ? 'external' : 'local',
  focus: '최댓값',
  difference: '최근',
  dependencies: prescribed[id.slice(0, 2)] ?? [],
}))
const trace = goals.flatMap(({ id, text }) =>
  ['release', 'guarded', 'lab'].map((arm) => {
    const enabled = ['A01', 'A02', 'B01', 'H1a', 'X01'].includes(id)
    const direct = arm === 'lab' && id !== 'B01'
    return {
      id,
      arm,
      text,
      route: direct ? 'Daero · 타입 규칙' : '목적에서 설계',
      failed: false,
      ms: 27,
      declined: !enabled,
      source: enabled ? source : null,
      outline,
      response: 'committed',
      tools: null,
    }
  })
)
const control = {
  rows: ids.map((id) => {
    const n = ['A01', 'A02', 'H1a', 'X01'].includes(id) ? 0 : null
    return {
      id,
      picks: { rule: n, suffix: n, linear: n },
      other: { records: { source: null }, flow228: { source: null }, flow2m: { source: null } },
      candidates: n == null ? [] : [{ source, packet }],
    }
  }),
}
const { work } = mask(goals, trace, control)
const overlap = audit(goals, { tiny: ['검사 A1'] })
// Also exercise the real corpus loader and all historical URL paths.
assert.deepEqual(audit(goals.slice(0, 1)).size, {
  train: 8192,
  validation: 256,
  development: 110,
  published: 480,
})
assert(overlap.overlaps[0].normalized.length === 1)
assert(overlap.overlaps[0].duplicates.includes('A02'))
const reviews = [0, 1].map((i) =>
  work.map((w) => ({
    token: w.submissions[0].token,
    verdict: w.id === 'A02' && i ? 'reject' : 'test',
    reason: '모의 판정',
  }))
)
const bindings = work.map((w) => ({
  token: w.submissions[0].token,
  vm,
  ui: [['text', 'output', '7']],
  focus: { label: '최댓값' },
  coverage: [[0]],
  reason: '모의 시험',
}))
const render = { rows: bindings.map((b) => ({ token: b.token, pass: true })) }
const result = evaluate({ goals, agenda, trace, control, overlap, reviews, bindings, render })
const free = result.table.free
assert.deepEqual(free.lab.ids, ['A01', 'B01'])
assert.equal(free.lab.declined, 29)
assert.equal(free.lab.wrong, 1)
assert.equal(free.lab.direct, 1)
assert.equal(free.lab.fallback, 1)
assert.equal(free.guarded.direct, 0)
assert.equal(free.release.direct, 2)
assert.equal(result.table.outside.lab.success, 0)
assert.equal(result.table.outside.lab.wrong, 1)
assert.equal(result.gate.passed, false)
assert.equal(result.panel.disagreements.length, 1)
assert.equal(result.rows.find((t) => t.id === 'H1a').novelty.novel, true)
assert.equal(result.novel.allCores.length, 0, 'duplicate must not add novelty')
assert.throws(() => validate(goals.slice(1)))
assert.throws(() => judge(work, [reviews[0].slice(1), reviews[1]], bindings, render))
assert.throws(() => judge(work, reviews, bindings.slice(1), render))
assert.throws(() => judge(work, reviews, bindings, { rows: render.rows.slice(1) }))
const good = structuredClone(result.table)
for (const group of [good.all, good.free, good.targeted]) {
  group.lab.direct = 5
  group.lab.success = 5
}
const passes = () => eligibility(good, { freeCores: ['a', 'b'] }, result.diagnostics).passed
assert(passes())
good.outside.lab.wrong++
assert(!passes())
good.outside.lab.wrong--
good.all.lab.wrong++
assert(!passes())
good.all.lab.wrong--
good.free.lab.direct = 3
assert(!passes())
console.log(
  'ok: fabricated scoring checks, ties, disagreements, omissions, duplicate structures and gates'
)
