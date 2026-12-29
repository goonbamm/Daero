import { markProposal, proposalFor } from '../../public/schema.js'
import { blocked, createPlanner } from './planner.js'
import { describe, exact, ownerOf } from './continuity.js'

function proposal(prediction, text) {
  if (!prediction) return null
  const { source, slots, choices, rank, notes, speechReady, learned } = prediction
  return markProposal(
    [{ type: 'program', source }],
    describe(
      Object.freeze({
        get ownerToken() {
          return ownerOf(this)
        },
        source,
        caption: prediction.packet.title,
        isolated: true,
        examples: [],
        features: ['relations'],
        interpretation: notes,
        relation: { slots, choices, rank, speechReady, learned },
      }),
      text
    )
  )
}

// Exactly one active preview can be reused for an identical submission.
// Earlier prompts, VM rows, and another session never enter this cache.
export function withTransformer(book) {
  const infer = createPlanner()
  const drafts = new WeakMap()
  let recipes = false
  function run(text, base, preview) {
    const prior = preview ? book.interimPlanner : book.planner
    if (recipes) return prior(text, base)
    if (blocked(text)) return null
    if (exact(proposalFor(base), text)) return base
    const slot = base && Object.isFrozen(base) ? base : null
    const draft = slot && !preview ? drafts.get(slot) : null
    if (slot) drafts.delete(slot)
    const result = draft && draft.text === text ? draft.result : proposal(infer(text), text)
    if (preview && slot) drafts.set(slot, { text, result })
    return result ?? prior(text, base)
  }
  return {
    ...book,
    planner: (text, base) => run(text, base, false),
    interimPlanner: (text, base) => run(text, base, true),
    guard(text, next, base) {
      // A bare noun/object is not an instruction. Old fallback planners
      // may otherwise offer an unrelated button before the verb arrives.
      const s = text.replace(/\s/g, '')
      if (/^[가-힣]{1,8}(?:을|를|이|가|에|으로|에서)$/.test(s)) return false
      const prediction = proposalFor(next)?.relation
      if (
        !prediction &&
        s.length <= 12 &&
        /(?:무게|점수|시간|금액|수량|분량|거리|수치|가격|길이)/.test(s) &&
        !/기록|평균|더해|계산|최소|최대|합계|얼마|타이머|체크|알려|만들|누적|입력/.test(s)
      )
        return false
      return prediction ? prediction.speechReady : book.guard(text, next, base)
    },
    disableForRecipes(flag) {
      recipes = flag
    },
  }
}
