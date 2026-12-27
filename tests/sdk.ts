import {
  createSession,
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
