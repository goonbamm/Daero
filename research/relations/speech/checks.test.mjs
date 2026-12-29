import test from 'node:test'
import assert from 'node:assert/strict'
import { load, modes, schedule, steps, trials } from './fixture.mjs'
import { challenge, grade } from './oracle.mjs'

test('same frozen hypothesis schedule per pair, untouched finals, balanced order', () => {
  const items = load()
  const queue = [...trials(items)]
  assert.equal(queue.length, items.length * 2 * modes.length)
  for (const mode of modes) {
    const pairs = queue.filter((x) => x.mode === mode)
    const first = []
    for (let i = 0; i < pairs.length; i += 2) {
      const [a, b] = pairs.slice(i, i + 2)
      assert.equal(a.arm + b.arm, 1)
      first.push(a.arm)
      assert.equal(a.item.digest, b.item.digest)
      const input = schedule(mode, a.item)
      assert.deepEqual(input, schedule(mode, b.item))
      if (mode === 'stream') assert.deepEqual(input, a.item.trace.events)
      else
        assert.deepEqual(input, [
          [0, mode === 'original' ? a.item.goal.text : a.item.trace.events.at(-1)[1]],
        ])
    }
    assert.equal(first.filter(Boolean).length, items.length / 2)
  }
  assert(items.some(({ trace: { events } }) => events.at(-1)[1] !== events.at(-2)[1]))
})

const scoreGoal = { field: '점수', op: 'mean' }
const source = `app 기록
num 점수 = 0
state 기록 = []
button 추가 => 기록 = append(기록,점수)
show 평균 = len(기록)?mean(기록):0
list 전체 = 기록`

test('single-row collisions, wrong quantities and a strict boundary', () => {
  assert(challenge(scoreGoal, source))
  assert(!challenge(scoreGoal, source.replace('mean(', 'sum(')))
  assert(!challenge(scoreGoal, source.replaceAll('점수', '무게')))
  const filtered = source
    .replace('show 평균', 'let 대상 = filter(기록,it>10)\nshow 평균')
    .replace('mean(기록)', 'mean(대상)')
  assert(challenge({ ...scoreGoal, where: ['gt', 10] }, filtered))
  assert(!challenge({ ...scoreGoal, where: ['ge', 10] }, filtered))
  assert(!challenge({ ...scoreGoal, where: ['gt', 10] }, filtered.replace('>10', '>11')))
  assert(!challenge({ ...scoreGoal, where: ['ge', 10] }, filtered.replace('>10', '>=9')))
  const sumGoal = { field: '점수', op: 'sum', text: '평균 말고 합계' }
  assert(!challenge(sumGoal, source + '\nshow 합계 = sum(기록)'))
  const max = source.replace('mean(', 'max(')
  for (const label of ['최댓값', '최대'])
    assert(challenge({ field: '점수', op: 'max' }, max.replace('평균', label)))
})

// Hand-written test double for the evidence reader. Never scored as a run.
function successful() {
  const history = []
  const values = [17, 0, 17, 13.5, 10.66666667, 13.75, 10.66666667, 15.25]
  const [first, ...followup] = steps.map((step, i) => {
    const undo = step === 'undo'
    if (undo) history.pop()
    else history.push(step)
    const edit = undo
      ? { button: '실행 취소' }
      : { field: '점수', entered: String(step), click: i + 1 }
    const check = {
      field: '점수',
      lists: [history.map((n) => ' · ' + n + ' · ')],
      outputs: [['평균 점수', String(values[i])]],
      undo: true,
    }
    return { step, edit, check }
  })
  return {
    errors: [],
    programs: [source],
    callbacks: [0, 1, 2].map((index) => ({
      index,
      arrived: index,
      program: 0,
      check: structuredClone(first.check),
    })),
    action: { index: 0, ...first.edit, after: first.check },
    confirmed: structuredClone(first.check),
    final: { request: '완료', input: '완료', program: 0, check: structuredClone(first.check) },
    followup,
  }
}

test('restoration after interruption, stale finals, wrong numbers and lost edits always fail', () => {
  const check = (row) => grade(scoreGoal, row, '완료')
  assert(check(successful()).correct)
  for (const mutate of [
    (r) => r.errors.push('page error'),
    (r) => (r.aborted = 0.5),
    (r) => (r.action.field = '시간'),
    (r) => (r.action.after.lists = [['17 · 1']]),
    (r) => (r.confirmed.outputs[0][1] = '18'),
    (r) => (r.callbacks[1].check.lists = []),
    (r) => (r.final.request = '이전'),
    (r) => (r.final.question = true),
    (r) => (r.final.listening = true),
    (r) => (r.final.check.undo = false),
    (r) => (r.programs[0] = source.replace('mean(', 'sum(')),
    (r) => (r.followup[0].check.lists = [['17']]),
    (r) => r.followup.pop(),
  ]) {
    const row = successful()
    mutate(row)
    assert.equal(check(row).correct, false, String(mutate))
  }
})
