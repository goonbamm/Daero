// The isolated, one-request earlier planner. Only bundled into a disposable
// diagnosis page. No recipes, storage, microphone, fetch or external weights.
import { createIntentPlanner } from '../../../public/intent-planner.js'
import { markProposal, proposalFor } from '../../../public/schema.js'

function immutable(v) {
  if (!v || typeof v !== 'object') return v
  for (const item of Object.values(v)) immutable(item)
  return Object.freeze(v)
}

const prior = createIntentPlanner('')
self.onmessage = ({ data }) => {
  const start = performance.now()
  if (data.kind === 'prepare') {
    prior.planner('마당에 있는 나무 높이를 모아 보고 싶어', Object.freeze([]))
    postMessage({ kind: 'ready', took: performance.now() - start })
    return
  }
  const base = markProposal(immutable(data.base), data.previous)
  const answer = prior.planner(data.text, base)
  postMessage({
    kind: 'answer',
    answer,
    goal: proposalFor(answer),
    took: performance.now() - start,
  })
}
