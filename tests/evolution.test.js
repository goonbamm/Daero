import test from 'node:test'
import assert from 'node:assert/strict'
import {
  inferEvolution,
  synthesize,
  plan,
  createMachine,
  createSession,
  answerExample,
} from '../public/index.js'

const prefix = '도약 버튼을 누르면 가로와 세로가 2와 3 다음 3과 5'
const complete = prefix + ' 다음 5와 8 다음 8과 13 다음 13과 21로 바뀌어.'
const frame = (m, keys = ['가로', '세로']) => keys.map((k) => m.read(k))

test('an ordered trace teaches simultaneous updates, including new starting states', () => {
  const program = plan(complete)
  assert.deepEqual(plan(complete.replaceAll(' 다음', ', 다음')), program)
  const m = createMachine(program[0].source)
  for (const pair of [
    [3, 5],
    [5, 8],
    [8, 13],
    [13, 21],
    [21, 34],
    [34, 55],
  ]) {
    assert.deepEqual(
      m.view.filter((v) => v.kind === 'show').map((v) => v.value),
      pair
    )
    m.press('도약')
    assert.deepEqual(frame(m), pair)
  }
  m.set('가로', 7)
  m.set('세로', 19)
  m.press('도약')
  assert.deepEqual(frame(m), [19, 26])
  const revised = plan('가로 가로 세로 세로에 반지름 3인 빨간 원을 그려.', program)
  const extended = m.fork(revised[0].source)
  extended.press('도약')
  assert.deepEqual(extended.view.at(-1).value, [['dot', 26, 45, 3, 'red']])
  assert.ok(m.undo())
  assert.deepEqual(frame(m), [7, 19])
  assert.deepEqual(
    plan(
      '도약 버튼을 누르면 가로와 세로가 이와 삼 다음 삼과 오 다음 오와 팔 다음 팔과 십삼 다음 십삼과 이십일로 변해'
    ),
    program
  )
})

test('recognizer revisions retract the action without guessing a formula for incomplete evidence', () => {
  const turn = createSession().begin()
  assert.equal(turn.preview(prefix).visible[0].source, 'app 도약\nnum 가로 = 2\nnum 세로 = 3')
  assert.match(turn.preview(complete).visible[0].source, /button 도약/)
  const corrected = complete.replace('21로', '22로')
  assert.doesNotMatch(turn.preview(corrected).visible[0].source, /button/)
  assert.equal(turn.commit(corrected).phase, 'unrecognized')
  assert.ok(synthesize(corrected).needsExamples)
  assert.equal(plan(complete + ' 그리고 표를 열어'), null)
  assert.equal(plan(prefix + ' 다음 5 8 다음 8 13'), null)
  assert.equal(
    plan('도약 버튼을 누르면 가로와 세로가 2 3 다음 3 4 다음 4 5 다음 5 6 다음 6 7'),
    null
  )
})

test('three simultaneous updates and two interventions cannot be simulated with a replay', () => {
  const app = plan(
    'Press Step to change sand, rain and sun from 2 3 5 to 3 5 10 to 5 10 18 to 10 18 33 to 18 33 61 to 33 61 112'
  )
  const m = createMachine(app[0].source)
  const keys = ['sand', 'rain', 'sun']
  m.set('rain', 10)
  m.press('Step')
  assert.deepEqual(frame(m, keys), [10, 5, 17])
  m.set('sand', -3)
  m.press('Step')
  assert.deepEqual(frame(m, keys), [5, 17, 19])
  m.press('Step')
  assert.deepEqual(frame(m, keys), [17, 19, 41])
  const unusual = createMachine(
    plan(
      'Press Jump to change _next and _next_ from 2 and 3 to 3 and 5 to 5 and 8 to 8 and 13 to 13 and 21'
    )[0].source
  )
  unusual.press('Jump')
  assert.deepEqual(frame(unusual, ['_next', '_next_']), [3, 5])
})

test('reject degenerate, incomplete, conflicting and unbounded evidence', () => {
  const trace = [
    [2, 3],
    [3, 5],
    [5, 8],
    [8, 13],
    [13, 21],
  ]
  const ok = (rows) => inferEvolution(['u', 'v'], rows)
  assert.deepEqual(ok(trace), ['v', 'u + v'])
  for (const evidence of [
    trace.slice(1),
    [...trace, [2, 3]],
    [
      [1, 1],
      [2, 2],
      [3, 3],
      [4, 4],
      [5, 5],
    ],
    [
      [0, 0],
      [1, 0],
      [0, 1],
      [0, 0],
      [1, 0],
    ],
    Array(7),
    [...trace, [Infinity, 0]],
    [...trace, [1e6 + 1, 1]],
    [...trace, new Array(2)],
    Array(18).fill([0, 0]),
    null,
  ])
    assert.equal(ok(evidence), null)
  for (const names of [
    ['u'],
    ['x', 'x'],
    ['x', 'if'],
    ['x', 12],
    Array(2),
    null,
    ['__proto__', 'z'],
  ])
    assert.equal(inferEvolution(names, trace), null)
  assert.equal(
    ok([
      [1, 2],
      [2, 1],
      [1, 2],
      [2, 1],
      [1, 2],
    ]),
    null
  )
  assert.deepEqual(
    ok([
      [2, 4],
      [4, 3],
      [3, 4],
      [4, 3.5],
      [3.5, 4],
    ]),
    ['v', 'u * (1 / 2) + 2']
  )
})

test('a targeted answer distinguishes two equally consistent machines', () => {
  const request = '오르기 버튼을 누르면 씨앗과 줄기가 1 1 다음 2 2 다음 3 3 다음 4 4 다음 5 5'
  const { question } = synthesize(request)
  assert.deepEqual(question, { action: '오르기', names: ['씨앗', '줄기'], values: [1, 0] })
  assert.equal(plan(request), null)
  const press = (answer) => {
    const app = plan(answerExample(request, question, answer))
    const m = createMachine(app[0].source)
    m.set('씨앗', 8)
    m.set('줄기', 20)
    m.press('오르기')
    return frame(m, ['씨앗', '줄기'])
  }
  for (const answer of ['이와 일', '2, 1', '2 1', 'two and one', '[2] 와 [1]'])
    assert.deepEqual(press(answer), [9, 21])
  assert.deepEqual(press('1과 2'), [21, 9])
  for (const s of ['1 2 3', '한 개', '1 2; button A', '1 3.5.7', '1000001 1', null])
    assert.equal(answerExample(request, question, s), null)
  assert.equal(answerExample('x'.repeat(1999), question, '2 1'), null)
  assert.equal(synthesize(request.replace('5 5', '7 5')).question, undefined)
  assert.equal(plan(request + '; case 0 0 => 0 0'), null)
  assert.equal(
    inferEvolution(
      ['a', 'b'],
      [
        [1, 1],
        [2, 2],
        [3, 3],
        [4, 4],
        [5, 5],
      ],
      [
        [
          [1, 0],
          [1, 2],
        ],
      ]
    ).join(','),
    'b + 1,a + 1'
  )
})
