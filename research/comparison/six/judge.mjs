// A strict result needs ordered, meaningful labels and correct live behavior.
// A label-directed second pass is a separate diagnostic, never a primary pass.
const close = (x, y) => Number.isFinite(x) && Number.isFinite(y) && Math.abs(x - y) <= 0.001
const matches = (observed, expected) =>
  Array.isArray(observed) &&
  observed.length === expected.length &&
  expected.every((value, i) => close(observed[i], value))
const compact = (s) => s.normalize('NFC').replace(/\s+/gu, '')
export function named(pattern, value) {
  if (typeof value !== 'string' || !compact(value)) return false
  return new RegExp(compact(pattern), 'iu').test(compact(value))
}
function roles(goal, labels, swapped = false) {
  return (
    Array.isArray(labels) &&
    labels.length === 3 &&
    compact(labels[0]) !== compact(labels[1]) &&
    goal.roles.every((pattern, i) => named(pattern, labels[swapped ? 1 - i : i]))
  )
}
export function reversed(goal, labels) {
  return !roles(goal, labels) && roles(goal, labels, true)
}
function evaluate(goal, row, swap) {
  const ordered = roles(goal, row.labels, swap)
  const semantic = ordered && named(goal.out, row.labels[2])
  const initial = matches(row.initial, [1, 1]) && close(row.initialResult, goal.initial)
  const stable = matches(row.first, [goal.firstEdit.expected, goal.firstEdit.expected])
  const numeric =
    matches(row.readings, goal.expected) &&
    close(row.retained, goal.expected.at(-1)) &&
    matches(row.singles, goal.expectedSingles)
  const passed = !row.error && semantic && initial && stable && numeric
  return { ordered, semantic, initial, stable, numeric, passed }
}
export function judge(goal, row) {
  const result = evaluate(goal, row, false)
  const labelOrder = reversed(goal, row.labels)
  const byLabel =
    result.passed ||
    !!(
      labelOrder &&
      !row.error &&
      row.swapped &&
      row.labels.every((v, i) => row.swapped.labels?.[i] === v) &&
      evaluate(goal, row.swapped, true).passed
    )
  let reason = 'pass'
  if (row.error) reason = row.stage
  else if (!result.ordered) reason = labelOrder ? 'order' : 'inputs'
  else if (!result.semantic) reason = 'output'
  else if (!result.initial) reason = 'initial'
  else if (!result.stable) reason = 'first'
  else if (!result.numeric) reason = 'arithmetic'
  return { ...result, byLabel, reason }
}
