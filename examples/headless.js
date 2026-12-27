// Run from a checkout with node examples/headless.js. No npm install needed.
import assert from 'node:assert/strict'
import { createSession, plan, compileRecipes } from 'realtime-genapp'

const markdown = [
  '## 회고 | retro',
  '```genlet',
  '["timer",600,60]',
  '["checklist",["Keep","Change"]]',
  '```',
].join('\n')
const recipes = compileRecipes(markdown)
const app = createSession({
  planner: (text, previous) => plan(text, previous, recipes),
  onChange({ id, phase, visible }) {
    console.log(id, phase, JSON.stringify(visible))
  },
})
const first = app.begin()
first.preview('10 minutes')
first.preview('10 minute timer')
first.commit('10 minute timer and notes')
const edit = app.begin()
edit.preview('change timer to 15 minutes')
edit.cancel()
assert.equal(app.state.visible[0].seconds, 600)
assert.equal(first.commit('late transcript'), null)
app.begin().commit('회고')
assert.deepEqual(app.state.visible, recipes.get('retro'))
