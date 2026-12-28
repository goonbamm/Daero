import { quantities, pairs } from './features.js'
import { candidates } from './search.js'
import { symmetrize, reduce } from './tree.js'
import { compileOutline } from '../../public/outline.js'

export function score(weights, features) {
  const logits = new Float64Array(6)
  for (const [key, x] of features) {
    const w = weights.get(key)
    if (w) for (let k = 0; k < 6; k++) logits[k] += w[k] * x
  }
  return logits
}
export function rank(weights, data) {
  const n = data.values.length
  const scores = symmetrize(
    n,
    pairs(data).map(({ i, j, features }) => ({ i, j, logits: score(weights, features) }))
  )
  return candidates(data.values, scores, { negative: 2, fraction: 2 })
}

// All user-supplied data enter the compiler as checked numeric literals.
// Each field refers to one occurrence, even when two values happen to match.
export function compile(data, program) {
  const n = data?.values?.length
  if (
    !Number.isInteger(n) ||
    n < 2 ||
    n > 6 ||
    data.values.some((v) => !Number.isInteger(v) || v < 1 || v > 99999) ||
    !Array.isArray(program) ||
    program.length !== 2 * n - 1
  )
    return null
  const seen = new Set()
  let depth = 0
  for (const t of program) {
    if (Number.isInteger(t) && t >= 0 && t < n && !seen.has(t)) {
      seen.add(t)
      depth++
    } else if (['+', '-', '*', '/'].includes(t) && depth >= 2) depth--
    else return null
  }
  if (depth !== 1 || seen.size !== n) return null
  const id = (k) => '수_' + (k + 1)
  const checks = []
  const expression = reduce(program, id, (op, a, b) => {
    if (op === '/') checks.push('require ' + b + '!=0')
    return '(' + a + op + b + ')'
  })
  const fields = data.values.map((value, i) => id(i) + '#' + value).join(' ')
  const outline = [fields, ...checks, 'show 결과=' + expression].join(' | ')
  const source = compileOutline(outline, '문장 계산기')
  return source ? { outline, source, program } : null
}

export function generate(weights, text) {
  const data = quantities(text)
  if (!data) return null
  const options = rank(weights, data)
    .slice(0, 3)
    .map((c) => compile(data, c.program))
  return options[0] ? { ...data, options: options.filter(Boolean) } : null
}
