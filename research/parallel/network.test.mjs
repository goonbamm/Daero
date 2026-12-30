import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { logits, predict } from './network.mjs'
import { numbers } from './features.mjs'
import { propose, signature, createParallel } from './planner.mjs'
import { createMachine } from '../../public/program.js'
import { createSession } from '../../public/session.js'
import parity from './parity.json' with { type: 'json' }
import { gunzipSync } from 'node:zlib'
test('number copy, ranges and separate operands', () => {
  assert.deepEqual(numbers('1,2와 3,500,000, -2.5, 10-20'), [1, 2, 3500000, -2.5, 10, 20])
  assert.notEqual(signature([['const', '', 1]]), signature([['const', '', 2]]))
})
test(
  'exact CPU logits within floating point tolerance',
  { skip: !process.env.DAERO_PARALLEL_ROWS },
  () => {
    const lines = readFileSync(process.env.DAERO_PARALLEL_ROWS, 'utf8').trim().split('\n')
    for (const [i, { id, raw }] of parity.entries()) {
      const row = JSON.parse(lines[i])
      assert.equal(id, row.id)
      const out = logits(row.x)
      assert.equal(raw.length, out.length)
      for (const [k, v] of out.entries()) assert(Math.abs(v - raw[k]) < 0.00002)
    }
  }
)
test('normalized heads and valid top result across all planner modes', () => {
  const text = '차량별로 들어온 수량을 매번 적을게. 각 차량의 수량 합계가 얼마야?'
  const { p } = predict(text)
  for (const head of Object.values(p))
    assert(Math.abs(Object.values(head).reduce((a, b) => a + b) - 1) < 1e-5)
  for (const mode of ['network', 'typed', 'grammar', 'parallel']) {
    const pool = propose(text, mode)
    assert(pool.length <= 4)
    for (const r of pool) assert(createMachine(r.source).view.length)
    const planner = createParallel(mode)
    const visible = createSession({ planner }).begin().commit(text).visible
    assert.equal(visible[0]?.source, pool[0]?.source)
  }
})
test('reject unsupported requests and avoid editing an old preview', () => {
  const planner = createParallel()
  assert.equal(planner(''), null)
  assert.equal(planner('센서에서 실시간으로 수량을 불러와'), null)
  const turn = createSession({ planner, guard: planner.guard }).begin()
  assert.equal(turn.preview('기록을 수량별로 합쳐서').visible.length, 0)
  const final = turn.commit('사람마다 점수를 여러 번 기록할게. 사람별 합계를 보여 줘.')
  assert.equal(final.visible.length, 1)
})
test('development regression snapshot covers every scored submission', () => {
  const rows = gunzipSync(readFileSync(new URL('./results/dev.jsonl.gz', import.meta.url)))
    .toString()
    .trim()
    .split('\n')
    .map(JSON.parse)
  assert.equal(rows.length, 96)
  for (const r of rows)
    for (const k of ['release', 'research', 'network', 'typed', 'grammar', 'parallel']) {
      const item = r.scores[k]
      assert(item.n <= 4 && (!item.hit || item.offered))
      if (item.source) createMachine(item.source)
    }
})
