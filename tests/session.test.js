import test from 'node:test'
import assert from 'node:assert/strict'
import { createSession, plan, compileRecipes, valid } from '../public/index.js'

const timer = { type: 'timer', seconds: 600, rest: 300 }
const notes = { type: 'notes' }
const items = { type: 'checklist', items: ['커피'] }
const initial = [timer, items]

test('a revision is calculated from the last commit, not the previous guess', () => {
  const seen = []
  const s = createSession({ initial, onChange: (event) => seen.push(event.phase) })
  const t = s.begin()
  t.preview('체크리스트에 달걀 추가')
  assert.deepEqual(t.preview('체크리스트에 우유 추가').visible[1].items, ['커피', '우유'])
  assert.deepEqual(s.state.committed, initial)
  assert.deepEqual(t.commit('체크리스트에 우유 추가').committed, [
    timer,
    { ...items, items: ['커피', '우유'] },
  ])
  assert.equal(t.active, false)
  assert.deepEqual(seen, ['preview', 'preview', 'committed'])
})

test('cancellation supersedes old ASR callbacks, including a late final', () => {
  const s = createSession({ initial })
  const a = s.begin()
  assert.deepEqual(a.preview('메모장').visible, [notes])
  const b = s.begin()
  assert.equal(a.active, false)
  assert.equal(a.preview('타이머'), null)
  assert.equal(a.commit('타이머'), null)
  assert.equal(a.stage([]), null)
  assert.equal(a.finish([notes]), null)
  assert.equal(a.cancel(), null)
  assert.equal(s.active, b)
  assert.deepEqual(s.state.visible, initial)
  b.preview('메모장도 추가')
  assert.equal(s.cancel().phase, 'cancelled')
  assert.deepEqual(s.state.visible, initial)
  assert.equal(s.cancel(), null)
})

test('a revision may retract all provisional text without deleting a committed screen', () => {
  const s = createSession({ initial })
  const t = s.begin()
  t.preview('메모장')
  assert.deepEqual(t.preview('').visible, initial)
  assert.equal(t.commit('서울 날씨').phase, 'unrecognized')
  assert.deepEqual(s.state.committed, initial)
  assert.equal(s.begin().preview('타이머 빼 줘').phase, 'waiting')
  assert.deepEqual(s.active.commit('타이머 빼 줘').visible, [items])
  assert.deepEqual(s.begin().commit('체크리스트 삭제').visible, [])
})

test('two distinct agreeing hypotheses confirm a preview', () => {
  const s = createSession({ policy: 'confirmed' })
  const t = s.begin()
  assert.equal(t.preview('메모장').phase, 'waiting')
  assert.equal(t.preview('메모장 ').phase, 'waiting')
  assert.equal(t.preview('메모장 열어').phase, 'preview')
  assert.equal(t.preview('메모장 열어').phase, 'preview')
  assert.equal(t.preview('타이머').phase, 'waiting')
  assert.equal(t.commit('타이머').phase, 'committed')
  assert.throws(() => s.begin({ policy: 'unknown' }))
})

test('guarded and endpoint-only modes withhold ambiguity, eager takes the first guess', () => {
  const s = createSession()
  const a = s.begin()
  assert.equal(a.preview('10분').phase, 'waiting')
  assert.equal(a.preview('10분 타이머').phase, 'preview')
  assert.equal(a.commit('10분 거리 식당').phase, 'unrecognized')
  assert.equal(s.begin({ policy: 'eager' }).preview('10분').phase, 'preview')
  assert.equal(s.begin({ policy: 'final' }).preview('10분 타이머').phase, 'waiting')
  assert.deepEqual(s.active.commit('10분 타이머').visible, [timer])
})

test('a model prefix is valid before use and rolls back on failed transport', () => {
  const s = createSession({ initial })
  const t = s.begin()
  const specs = [notes]
  const event = t.stage(specs)
  assert.deepEqual(event.visible, [notes])
  assert.throws(() => t.stage([notes, notes]))
  assert.throws(() => t.finish([{ type: 'notes', script: 'blocked' }]))
  specs.push(timer)
  assert.deepEqual(event.visible, [notes])
  assert.throws(() => {
    event.visible[0].type = 'invalid'
  })
  assert.deepEqual(t.cancel().visible, initial)
  assert.deepEqual(s.replace(specs).visible, specs)
  assert.throws(() => s.replace(undefined))
  assert.deepEqual(s.state.committed, specs)
})

test('initial, planner, and preset data cannot be mutated through a session', () => {
  const input = structuredClone(initial)
  const s = createSession({ initial: input, planner: (_t, base) => [...base, notes] })
  input[1].items.length = 0
  assert.deepEqual(s.begin().commit('add memo').visible, [...initial, notes])
  assert.throws(() => s.state.visible[1].items.push('no'))
  const recipes = compileRecipes('## focus\n```genlet\n["notes"]\n```')
  plan('focus', [], recipes)[0].type = 'bad'
  assert.deepEqual(plan('focus', [], recipes), [notes])
  assert.ok(valid(plan('독서 모드')))
  assert.equal(plan('coffee ratio')[0].type, 'calculator')
  assert.throws(() => createSession({ initial: Array(2) }))
})

test('a per-session recipe overlay compiles once, keeps built-ins and rejects collisions', async () => {
  const { createPlanner } = await import('realtime-genapp')
  const text = '## {minutes}분 회고 | retro\n```genlet\n["timer",1200,300]\n["notes"]\n```'
  const custom = createPlanner(text)
  assert.deepEqual(custom.aliases, ['{minutes}분 회고', 'retro'])
  assert.throws(() => custom.aliases.push('alias'), TypeError)
  assert.deepEqual(custom.planner('독서 모드'), custom.planner('retro'))
  const handle = createSession(custom).begin()
  const event = handle.preview('십오 분 회고')
  assert.equal(event.phase, 'preview')
  assert.equal(event.visible[0].seconds, 900)
  assert.equal(createSession().begin().commit('retro').phase, 'unrecognized')
  assert.throws(() => createPlanner(text.replace('retro', '독서 모드')), SyntaxError)
  assert.throws(() => createPlanner(text.replace('회고', '독서')), SyntaxError)
})
