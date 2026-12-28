// Numeric leaves are positions in the request. Printable operators are
// tokens from a closed alphabet, never code supplied by a speaker.
export const operations = ['+', '-', '-', '*', '/', '/']
export const reverse = [0, 2, 1, 3, 5, 4]

export function reduce(program, leaf, combine) {
  const stack = []
  for (const token of program) {
    if (Number.isInteger(token)) stack.push(leaf(token))
    else {
      const right = stack.pop(),
        left = stack.pop()
      stack.push(combine(token, left, right))
    }
  }
  return stack.pop()
}

// A subset is summarized by the best tree in each of three root states.
// A minus cannot hang directly under an addition/subtraction, and division
// cannot hang directly under multiplication/division. This removes spurious
// ambiguity without forbidding parentheses across operation families.
// Each pair of leaves contributes exactly once, at the first node joining it.
export function decode(n, scores) {
  if (!Number.isInteger(n) || n < 2 || n > 6) throw new RangeError('Expected two to six inputs')
  const size = 1 << n
  const chart = Array.from({ length: size }, () => [])
  for (let i = 0; i < n; i++) chart[1 << i][0] = { score: 0, program: [i] }
  for (let mask = 3; mask < size; mask++) {
    if (!(mask & (mask - 1))) continue
    const cell = chart[mask]
    const cross = new Float64Array(6)
    for (let a = (mask - 1) & mask; a; a = (a - 1) & mask) {
      const b = mask ^ a
      if (a > b) continue
      cross.fill(0)
      for (let i = 0; i < n; i++)
        if (a & (1 << i))
          for (let j = 0; j < n; j++)
            if (b & (1 << j)) {
              const v = scores[i * n + j]
              for (let t = 0; t < 6; t++) cross[t] += v[t]
            }
      for (let family = 1; family <= 2; family++) {
        const allowed = 3 - family
        const best = (set) => {
          const row = chart[set]
          return !row[allowed] || row[0].score >= row[allowed].score ? row[0] : row[allowed]
        }
        const left = best(a),
          right = best(b)
        const start = family === 1 ? 0 : 3
        for (let t = start; t < start + 3; t++) {
          const score = left.score + right.score + cross[t]
          const state = t === start ? 0 : family
          if (!cell[state] || score > cell[state].score + 1e-9) {
            const program =
              t === start + 2
                ? [...right.program, ...left.program, operations[t]]
                : [...left.program, ...right.program, operations[t]]
            cell[state] = { score, program }
          }
        }
      }
    }
  }
  return chart.at(-1).reduce((a, b) => (a.score >= b.score ? a : b))
}
export function symmetrize(n, pairs) {
  const scores = []
  for (const { i, j, logits } of pairs) {
    scores[i * n + j] = logits
    scores[j * n + i] = reverse.map((k) => logits[k])
  }
  return scores
}
