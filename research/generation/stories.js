// A separate cohort. Only questions and a fixed calculator instruction are
// visible during generation. Check one identifiable input per story by
// its starting value, then require *the same output* to change correctly.
// Each row is [initial input, initial answer, edit 1, answer 1, edit 2, answer 2].
export const scenarios = [
  [16, 18, 19, 24, 23, 32],
  [2, 3, 8, 12, 14, 21],
  [80000, 70000, 90000, 85000, 104000, 106000],
  [60, 540, 75, 675, 100, 900],
  [20, 20, 24, 32, 35, 65],
  [16, 64, 15, 61, 7, 29],
  [20, 260, 17, 221, 23, 299],
  [200, 160, 100, 90, 350, 265],
  [60, 45, 65, 60, 71, 78],
  [45, 460, 38, 380, 51, 532],
]

export function solvesStory(id, m) {
  const [before, answer, a, x, b, y] = scenarios[Number(id.slice(6)) - 1]
  const close = (v, w) => typeof v === 'number' && Math.abs(v - w) < 0.001
  const candidates = m.view.filter((v) => v.kind === 'show' && close(v.value, answer))
  if (!candidates.length) return false
  for (const field of m.view.filter((v) => v.kind === 'num' && close(v.value, before))) {
    try {
      m.set(field.label, a)
      const next = candidates.filter((v) => close(m.view[v.id].value, x))
      m.set(field.label, b)
      if (next.some((v) => close(m.view[v.id].value, y))) return true
    } catch {
      // A constraint on an input may legitimately reject the test point.
    } finally {
      m.reset()
    }
  }
  return false
}
