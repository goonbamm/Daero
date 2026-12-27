import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { corpus, score } from '../research/sprint/report.js'

const dev = corpus(
  readFileSync(new URL('../research/goals/everyday.jsonl', import.meta.url), 'utf8')
)
const text = Array.from({ length: 8 }, (_, i) =>
  JSON.stringify({
    id: 'synthetic-' + i,
    speaker: 'F1',
    group: i < 4 ? 'applied' : 'novel',
    inputs: ['수량', '단가'],
    output: '금액',
    vectors: [
      [0, 8, 0],
      [100, 10, 1000],
      [4, 50, 200],
    ],
  })
).join('\n')
const blind = corpus(text, createHash('sha256').update(text).digest('hex'))

function fixture(set) {
  return {
    version: '1',
    synthetic: true,
    zipformer: true,
    early: true,
    review: true,
    refine: true,
    tail: true,
    words: true,
    worker: false,
    corpusHash: set.digest,
    logs: set.goals.map(({ id, speaker }) => ({
      id,
      speaker,
      audioHash: 'a'.repeat(64),
      duration: 1000,
      ended: 1100,
      earliest: 1250,
      ready: 1200,
      finished: 1250,
      final: 1900,
      checked: 2000,
      events: [
        [900, 'a'],
        [1900, 'ab'],
      ],
      dispatch: [1, 3],
      passed: true,
      lost: 0,
      wrong: 0,
      probes: [
        {
          in: ['단가', '수량'],
          order: ['수량', '단가'],
          out: ['금액 · 원', '금액 B'],
          outputs: ['금액 · 원', '금액 B'],
          readings: [
            [0.005, 4],
            [1001.9, 1000],
            [200, 0],
          ],
        },
      ],
      terminal: [
        ['단가', '50'],
        ['수량', '4'],
        ['금액 · 원', '200'],
        ['금액 B', '0'],
      ],
    })),
  }
}
function miss(row) {
  Object.assign(row, { passed: false, wrong: 1, earliest: null, ready: null, finished: null })
}

test('inclusive deadline uses the earlier end, preserved finish and full denominator', () => {
  const run = fixture(dev)
  const [first, second, third, fourth, fifth] = run.logs
  second.ended = 999.9
  Object.assign(third, { earliest: 900, lost: 1, finished: 1250.1 })
  third.probes.push({})
  miss(fourth)
  run.logs[4] = {
    id: fifth.id,
    speaker: fifth.speaker,
    events: [],
    passed: false,
    error: 'TimeoutError',
  }
  const { rows, all, met } = score(dev, run)
  assert.equal(rows[0].lag, first.finished - first.duration)
  assert.deepEqual(
    rows.slice(0, 5).map((r) => r.timely),
    [true, false, false, false, false]
  )
  assert.deepEqual(all, { timely: 12, eventual: 14, total: 16 })
  assert.equal(met, false)
})

test('everyday needs the prior six and at least two in each hard group', () => {
  const run = fixture(dev)
  for (const i of [1, 5, 10, 11, 14, 15]) miss(run.logs[i])
  assert.equal(score(dev, run).met, true)
  for (const i of [0, 8, 12]) {
    const copy = structuredClone(run)
    copy.logs[1] = fixture(dev).logs[1]
    miss(copy.logs[i])
    const { all, met } = score(dev, copy)
    assert.equal(all.timely, 10)
    assert.equal(met, false)
  }
})

test('holdout requires two timely successes per group', () => {
  const run = fixture(blind)
  for (const i of [0, 1, 4, 5]) miss(run.logs[i])
  assert.equal(score(blind, run).met, true)
  run.logs[0] = fixture(blind).logs[0]
  miss(run.logs[6])
  assert.equal(score(blind, run).met, false)
})

test('reject altered holdout, dropped or repeated goals and mismatched paired measurements', () => {
  assert.throws(() => corpus(text + '\n', blind.digest), /SHA-256/)
  const audio = new Map()
  score(blind, fixture(blind), audio)
  for (const change of [
    (run) => run.logs.pop(),
    (run) => (run.logs[0] = run.logs[1]),
    (run) => (run.logs[0].speaker = 'M1'),
    (run) => (run.logs[0].audioHash = 'b'.repeat(64)),
    (run) => run.logs[0].duration++,
    (run) => run.logs[0].dispatch.pop(),
    (run) => (run.version = '2'),
    (run) => (run.worker = true),
    (run) => (run.corpusHash = dev.digest),
  ]) {
    const run = fixture(blind)
    change(run)
    assert.throws(() => score(blind, run, audio, '1'), assert.AssertionError)
  }
})

test('blind passes require distinct matched controls and one retained output for all vectors', () => {
  for (const change of [
    (p) => p.order.reverse(),
    (p) => (p.in[0] = '수량'),
    (p) => (p.out[0] = '재고'),
    (p) => p.readings.pop(),
    (p) => (p.readings[0][0] = null),
    (p) => (p.readings[0][0] = 0.006),
    (p) => (p.readings[1][0] = 1002),
    (_, row) => (row.terminal[0][1] = '5'),
    (_, row) => (row.terminal[2][1] = '201'),
  ]) {
    const run = fixture(blind)
    const row = run.logs[0]
    change(row.probes[0], row)
    assert.throws(() => score(blind, run), assert.AssertionError)
  }
})

import { auditEveryday } from '../research/sprint/audit.js'
test('a numerical match on permuted roles cannot substantiate the recorded result', () => {
  const row = {
    id: 'apron',
    passed: true,
    terminal: [
      ['보유 길이 m', '22'],
      ['벌당 소모량 m', '5'],
      ['최대 수량 · 벌', '4'],
    ],
  }
  auditEveryday(row)
  row.terminal[0][1] = '5'
  row.terminal[1][1] = '22'
  assert.throws(() => auditEveryday(row), /field meanings/)
})
