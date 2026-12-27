import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { check, development } from '../research/purpose/diagnose.js'
import { retained, replay } from '../research/purpose/exercise.js'
import { verify, score, aggregate, timing, paired, sha } from '../research/purpose/audit.js'

const goal = { id: 'toy', group: 'journal', task: 'deltaScore', speaker: 'M3' }
const journal = `app 차이
num 점수 = 1
state logs = []
button 추가 => logs = append(logs,점수)
list 과거 = logs
show 직전 차이 = len(logs)>1 ? logs[-1]-logs[-2] : 0`

function good() {
  const { trace, passed } = check(goal, journal)
  assert.ok(passed)
  const terminal = replay(goal, trace)
  const stamp = [100.1, 830.1, 2000]
  return {
    id: goal.id,
    speaker: goal.speaker,
    audioHash: 'a'.repeat(64),
    earliest: 175.3,
    ready: 864,
    finished: 1250,
    checked: 2017.4,
    passed: true,
    lost: 1,
    wrong: 0,
    duration: 1000,
    ended: 1011.8,
    events: stamp.map((x) => [x, '...']),
    dispatch: [1, 2, 3],
    final: stamp.at(-1),
    checkpoints: [
      { at: 1, ready: 150.1, finished: 175.3, active: true },
      { at: 2, lost: true, ready: 864, finished: 1250, active: true },
      { at: 3, ready: 2017, finished: 2017.3, active: true },
    ],
    probes: [
      { at: 1, trace },
      { at: 2, trace: structuredClone(trace) },
    ],
    terminal: structuredClone(terminal),
  }
}

test('the behavior script distinguishes previous, first and static values', () => {
  assert.ok(check(goal, journal).passed)
  for (const wrong of [
    journal.replace('[-2]', '[0]'),
    journal.replace('[-2]', '[-1]'),
    journal.replace('직전 차이', '인원'),
    journal.replace('과거 = logs', '과거 = [logs[-1]]'),
  ])
    assert.equal(check(goal, wrong).passed, false)
  const g = { group: 'arithmetic', task: 'discount' }
  const source = 'app 금액\nnum 가격 = 0\nnum 할인율 = 0\nshow 결제 금액 = 가격*(100-할인율)/100'
  assert.ok(check(g, source).passed)
  for (const wrong of [
    source.replace('할인율 = 0', '요금 = 0').replace('100-할인율', '100-요금'),
    source.replace('100-할인율', '할인율'),
    source.replace('가격*(100-할인율)/100', '9040'),
  ])
    assert.equal(check(g, wrong).passed, false)
})

test('a later loss or a changed date order invalidates an early action', () => {
  verify(good(), goal, true)
  const row = good()
  assert.equal(timing(row), 250)
  assert.equal(timing({ ...row, ended: 999.9 }), 250.1)
  const swapped = structuredClone(row.terminal)
  swapped.groups[0].rows.reverse()
  assert.ok(!retained(row.terminal, swapped))
  assert.throws(() => verify({ ...row, terminal: swapped }, goal, true))
  assert.throws(() => verify({ ...row, finished: 175.3 }, goal, true))
  const receipt = good()
  receipt.probes[1].trace.at(-1)[1].outputs[0][1] = '25'
  assert.throws(() => verify(receipt, goal, true), /Wrong running metric/)
  const badCommand = good()
  badCommand.probes[1].trace[1][0][2] = 0
  assert.throws(() => verify(badCommand, goal, true), /Command/)
  assert.deepEqual(
    aggregate([
      { lag: 250 },
      { lag: 250.1 },
      { lag: 2000 },
      { lag: 2000.1 },
      { lag: null, auto: 10 },
      { lag: null, error: 'TimeoutError' },
    ]),
    { total: 6, fast: 1, usable: 3, eventual: 4, rejected: 1, errors: 1 }
  )
})

test('manual review only subtracts successes and audio pairing is enforced', () => {
  const input = { hash: sha('abc'), goals: [goal] }
  const run = {
    logs: [good()],
    worker: false,
    purpose: true,
    synthetic: true,
    zipformer: true,
    review: true,
    early: true,
    tail: true,
    words: true,
    refine: true,
    version: '1',
    corpusHash: input.hash,
  }
  assert.equal(score(input, run).all.fast, 1)
  assert.equal(score(input, run, { exclude: { toy: 'bad' } }).all.fast, 0)
  assert.throws(() => score(input, { ...run, words: false }))
  const other = structuredClone(run)
  other.logs[0].audioHash = 'b'.repeat(64)
  assert.throws(() => paired(run, other))
  const failure = {
    ...run,
    logs: [{ id: 'toy', speaker: 'M3', error: 'TimeoutError', passed: false }],
  }
  assert.deepEqual(score(input, failure).all, {
    total: 1,
    fast: 0,
    usable: 0,
    eventual: 0,
    rejected: 0,
    errors: 1,
  })
})

test('schedule conflicts are different from matching only a name or a date', () => {
  const spec = `app test
text 제목 = ""
text 날짜 = ""
text 시각 = ""
state logbook = []
let seen = count(logbook,it[1]==날짜 && it[2]==시각)>0
button 추가 if !seen => logbook=append(logbook,[제목,날짜,시각])
list 목록 = logbook`
  const g = { group: 'schedule', task: 'appointment' }
  assert.ok(check(g, spec).passed)
  for (const wrong of [
    spec.replace(' && it[2]==시각', ''),
    spec.replace('it[1]==날짜 && ', ''),
    spec.replace('!seen', 'true'),
  ])
    assert.equal(check(g, wrong).passed, false)
})

test('the typed diagnostic spans every stratum without loading a test set', () => {
  const cases = development()
  const all = JSON.parse(readFileSync(new URL('../research/purpose/briefs.json', import.meta.url)))
  assert.deepEqual(
    cases.map((r) => [r.group, r.task]),
    Object.entries(all).flatMap(([k, v]) =>
      v.flatMap((b) => Object.keys(b).map((name) => [k, name]))
    )
  )
  assert.ok(cases.every((r) => ['F1', 'M1', 'F4', 'M4'].includes(r.speaker)))
})

import { shape, structures } from '../research/purpose/structure.js'
test('count structures, ignoring column names, example amounts and interface copy', () => {
  const one = 'app 짧게\nnum 깊이 = 45\nnum 길이 = 30\nshow 결과 = 깊이 * 길이'
  const other = 'app Paint\nsection demo\nnum a = 5\nnum b = 42\nshow total = a*b'
  const third = other.replace('a*b', 'a/b')
  assert.equal(shape(one), shape(other))
  assert.notEqual(shape(one), shape(third))
  const report = structures(
    [one],
    { logs: [{ source: other }, { source: third }, {}] },
    {
      rows: [
        { id: '1', lag: -42 },
        { id: '2', lag: 8000 },
        { id: '3', lag: null },
      ],
    }
  )
  assert.deepEqual(report, { known: 1, distinct: 2, novel: 1, unseen: ['2'] })
})

test('an ISO date written into a generic memo triggers a separate role review', async () => {
  const { misplacedTime } = await import('../research/purpose/inspection.js')
  const record = (label, type, v = '2032-10-05') => ({
    probes: [{ trace: [{ fields: [[label, type, '']] }, [['set', 0, v], {}]] }],
  })
  assert.deepEqual(misplacedTime(record('메모', 'text')), {
    label: '메모',
    type: 'text',
    expected: 'date',
  })
  assert.deepEqual(misplacedTime(record('기록', 'text', '09:35')), {
    label: '기록',
    type: 'text',
    expected: 'time',
  })
  for (const r of [
    record('메모', 'text', '여행'),
    record('날짜', 'text'),
    record('여행', 'date'),
    record('시작 시각', 'text', '12:00'),
  ])
    assert.equal(misplacedTime(r), null)
})
