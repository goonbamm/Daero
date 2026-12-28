// Replay the exposed requests through the installed planner. This tests
// integration and edits. It cannot establish new voice timings.
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { createQuantityPlanner } from 'realtime-genapp/quantities'
import { createRecordPlanner, designRecords } from 'realtime-genapp/records'
import { proposalFor } from '../../public/schema.js'
import { check, mismatch } from '../fields/check.js'
import { align } from '../fields/voice-check.js'
import { readRows, quantile, hashFile } from '../fields/study.js'
import { inspect } from './screen.js'

const read = (file) => readRows(new URL('../' + file, import.meta.url))
const base = createQuantityPlanner()
const next = createRecordPlanner()
const prompts = new Set()
for (const name of ['generation', 'goals', 'questions', 'sprint', 'purpose/corpus']) {
  const path = new URL('../' + name + '/', import.meta.url)
  for (const file of readdirSync(path)
    .filter((s) => s.endsWith('.jsonl'))
    .sort()) {
    for (const { request } of read(name + '/' + file))
      if (typeof request === 'string') prompts.add(request)
  }
}
for (const r of read('results/math/dmath-typed.jsonl'))
  if (r.group === 'primary') prompts.add(r.request)
let changed = 0,
  added = 0,
  same = 0
for (const request of prompts) {
  const prior = base.planner(request)
  const specs = next.planner(request)
  if (JSON.stringify(prior) === JSON.stringify(specs)) {
    if (prior) same++
    continue
  }
  if (prior) changed++
  else added++
  if (process.argv.includes('--verbose'))
    console.log(prior?.[0]?.type ?? '+', request, proposalFor(specs)?.query)
}
console.log('Previous', prompts.size, 'recognized', same, 'changed', changed, 'added', added)
const rows = read('fields/goals.jsonl')
const results = []
for (const kind of ['ko', 'standard', 'drafts']) {
  const logs = read('results/fields/test-' + kind + '.jsonl').slice(1)
  assert.equal(rows.length, logs.length)
  let direct = 0,
    selected = 0,
    passed = 0,
    steps = 0
  const strata = Array(4).fill(0)
  for (const [i, g] of rows.entries()) {
    const log = logs[i]
    assert.equal(log.id, g.id)
    const text = kind === 'ko' ? log.text : log.frames.at(-1)?.text
    if (kind === 'ko') assert.equal(text, g.request)
    const app = designRecords(text)
    const target = align(g.query, app?.query)
    const why = mismatch(target, app?.query)
    if (!why && !check(target, app.source, true).reason) direct++
    const specs = next.planner(text)
    const proposal = proposalFor(specs)
    if (!proposal?.features.includes('learned:records')) continue
    selected++
    assert.deepEqual(proposal, app)
    assert.equal(specs[0].source, app.source)
    if (why) continue
    const grade = check(target, specs[0].source, true)
    if (grade.reason) continue
    passed++
    strata[Math.floor(i / 10)]++
    steps += grade.passed
  }
  results.push({ kind, direct, selected, passed, steps, strata })
}
for (const record of results) console.log(JSON.stringify(record))
if (process.argv.includes('--check')) {
  assert.equal(prompts.size, 871)
  assert.equal(added, 0)
  assert.equal(changed, 0)
  assert.equal(same, 809)
  assert.deepEqual(
    results.map((r) => [r.selected, r.passed, r.steps, ...r.strata]),
    [
      [40, 39, 435, 9, 10, 10, 10],
      [37, 25, 274, 6, 7, 6, 6],
      [39, 29, 320, 7, 8, 7, 7],
    ]
  )
  const source = '../results/conversation/'
  assert.equal(
    hashFile(source + 'english.jsonl'),
    '21856a098705044fe4c796b4cd1de301bf83712038d2ce4d9de528e8b21bea84'
  )
  assert.equal(
    hashFile(source + 'retest.jsonl'),
    '67b80be1c644f7295db0a148cc53ec4e392f5a9b6c7767b846f1ec888c84172c'
  )
  const [header, ...typed] = read('results/conversation/retest.jsonl')
  assert.equal(header.goals, hashFile('goals.jsonl'))
  assert.equal(typed.length, rows.length)
  for (const [i, row] of typed.entries()) {
    assert.equal(row.id, rows[i].id)
    assert.equal(row.screen.text, rows[i].request)
    const { reason, target, app } = inspect(rows[i].query, row.screen)
    assert.equal(row.reason, reason)
    assert.equal(row.passed, reason ? 0 : check(target, app.source, true).passed)
    assert.ok(row.sync > 0 && row.frames >= row.sync)
  }
  const times = (key) =>
    [0.5, 0.95].map((q) =>
      quantile(
        typed.map((r) => r[key]),
        q
      )
    )
  assert.deepEqual(times('sync'), [13, 23.7])
  assert.deepEqual(times('frames'), [24, 31])
  console.log('Recorded main demo · sync', times('sync'), 'two frames', times('frames'))
}
