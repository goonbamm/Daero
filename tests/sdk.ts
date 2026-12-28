import {
  createSession,
  designGoal,
  createPlanner,
  plan,
  valid,
  encodeLine,
  decodeLine,
  compileRecipes,
  parseFormula,
} from 'realtime-genapp'
import type { App, Snapshot, Policy } from 'realtime-genapp'
import { createRenderer, mount } from 'realtime-genapp/browser'

const policies: Policy[] = ['guarded', 'eager', 'confirmed', 'final']
const initial: App = [{ type: 'timer', seconds: 300, rest: 60 }]
const update = (s: Snapshot) => console.log(s.id, s.phase, s.visible, s.changed)
const session = createSession({ initial, onChange: update })
const design = designGoal('How many does it take to break even?')
if (design) {
  design.examples.map((name) => name)
  const turn = session.begin()
  const r = turn.preview('I want to save money')
  if (r?.design) createMachine(r.design.source).fork(design.source, { sameTurn: true })
  turn.cancel()
}
for (const policy of policies) {
  const turn = session.begin({ policy })
  turn.preview('10 minutes')
  turn.commit('10 minute timer')
  turn.cancel()
}
const cookbook = createPlanner()
createSession(cookbook).begin().preview('15분 독서')
const recipes = compileRecipes('')
const json: unknown = JSON.parse('[]')
if (valid(json)) session.replace(json.map(encodeLine).map(decodeLine))
// @ts-expect-error No arbitrary tag types are executable
session.replace([{ type: 'html', html: '<span>' }])
// @ts-expect-error Exposed snapshots are immutable
session.state.committed.push({ type: 'notes' })
session.replace([
  // @ts-expect-error Only numeric fields may declare units
  { type: 'tracker', title: 'T', fields: [{ label: 'Title', kind: 'text', unit: 'kg' }] },
])
parseFormula('Price 5 * Qty 2')?.evaluate([10, 3])
const target = document.createElement('div')
const app = mount(target, {
  language: 'ko',
  planner: (request, previous) => plan(request, previous, recipes),
})
app.session.begin().finish(initial)
app.destroy()
createRenderer(target).render(initial)

import { createMachine, isProgram, synthesize } from 'realtime-genapp'
const novel = synthesize('Run 버튼 누르면 기압 10 증가')
if (novel?.complete && isProgram(novel.source)) {
  const machine = createMachine(novel.source)
  machine.press('Run')
  const edited = machine.fork(novel.source + '\nshow reading = 기압')
  edited.view.map((p) => p.value)
  session.replace([{ type: 'program', source: novel.source }])
  // @ts-expect-error a program cannot write an object to a field
  edited.set('x', { toString: 1 })
}

import { inferRule, inferEvolution } from 'realtime-genapp'
const simultaneous: string[] | null = inferEvolution(
  ['left', 'right'],
  [
    [1, 2],
    [2, 3],
    [3, 5],
    [5, 8],
    [8, 13],
  ]
)
simultaneous?.map((r) => r.toLowerCase())
const inferred: string | null = inferRule(
  ['z'],
  [
    [0, 1],
    [2, 5],
    [4, 9],
  ]
)
if (inferred) createMachine('app My example\nnum z = 4\nshow Out = ' + inferred).read('z')
// @ts-expect-error training values must be numbers
inferRule(['z'], [[true, 2]])

import { createQuantityPlanner, designQuantities } from 'realtime-genapp/quantities'
const mathPlanner = createQuantityPlanner()
const quantities = createSession(mathPlanner)
const wordProblem = designQuantities('연필 24자루를 6명이 나누면 몇 자루일까요?')
if (wordProblem?.isolated) quantities.replace([{ type: 'program', source: wordProblem.source }])
// @ts-expect-error Pass a Korean request string.
designQuantities([1, 2])

import { createRecordPlanner, designRecords } from 'realtime-genapp/records'
const books = createSession(createRecordPlanner())
const book = designRecords('배송 방식이 항공이고 무게가 30 이상인 주문의 배송비 합계를 보여 줘.')
if (book) {
  books.replace([{ type: 'program', source: book.source }])
  const { column, cmp, value } = book.query.where[0]
  if (cmp === '=') console.log(column, value)
  // @ts-expect-error No mutating the recognized conditions.
  book.query.where[0].value = '20'
}
// @ts-expect-error Pass a request string, not a query object.
designRecords({ op: 'count' })

const implicit = designRecords('비 오는 날에 내가 평균 몇 걸음이나 걸었을까?', { infer: true })
createSession(createRecordPlanner('', { infer: true }))
if (implicit?.interpretation) {
  // @ts-expect-error Initial assumptions are read-only.
  implicit.interpretation.push('changed')
}
// @ts-expect-error Inference requires a boolean.
designRecords('rain', { infer: 'yes' })
