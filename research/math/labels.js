// Training targets following Roy and Roth (2015). Flatten homogeneous
// chains into two sets of terms with signs, then label the lowest common
// ancestor of each pair. A-(B-C) and (A+C)-B have identical targets.
import { reduce, reverse } from './tree.js'

export function labels(program, n) {
  const tree = reduce(
    program,
    (index) => ({ index }),
    (op, left, right) => ({ op, left, right })
  )
  const matrix = []
  const family = (op) => (op === '+' || op === '-' ? 0 : 3)
  function visit(node) {
    if (!node.op) return [node.index]
    const base = family(node.op)
    const terms = []
    function collect(t, negative) {
      if (t.op && family(t.op) === base) {
        collect(t.left, negative)
        collect(t.right, negative !== (t.op === '-' || t.op === '/'))
      } else terms.push({ negative, leaves: visit(t) })
    }
    collect(node, false)
    for (let a = 0; a < terms.length; a++)
      for (let b = 0; b < a; b++) {
        const x = terms[a],
          y = terms[b]
        const label = base + (x.negative === y.negative ? 0 : x.negative ? 2 : 1)
        for (const i of x.leaves)
          for (const j of y.leaves) {
            matrix[i * n + j] = label
            matrix[j * n + i] = reverse[label]
          }
      }
    return terms.flatMap((t) => t.leaves)
  }
  visit(tree)
  return matrix
}
