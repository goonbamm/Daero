import { encodeLine } from './lines.js'

// Both the replay lab and the research scorer grade the same UI changes.
// Only the observer receives the target. It never influences the planner.
export function createJudge(initial, target) {
  const base = initial.map(encodeLine)
  const goal = target?.map(encodeLine) ?? null
  const retained = goal?.filter((key) => base.includes(key)) ?? []
  const change = goal?.find((key) => !base.includes(key))
  const same = (keys, expected) =>
    keys.length === expected.length && keys.every((key, i) => key === expected[i])

  return (visible) => {
    const keys = visible.map(encodeLine)
    const changed = !same(keys, base)
    const complete = goal !== null && same(keys, goal)
    const wrong =
      changed &&
      (goal === null ||
        keys.some((key) => !goal.includes(key)) ||
        retained.some((key) => !keys.includes(key)))
    const actionable = !wrong && (change ? keys.includes(change) : complete)
    return { changed, complete, actionable, wrong }
  }
}
