import { createMachine } from '../../public/program.js'

// This checker does not import the decoder, learner, feature extractor
// or training labels. Inputs are identified by distinct initial values.
export function compute(program, values) {
  const stack = []
  for (const t of program) {
    if (Number.isInteger(t)) stack.push(values[t])
    else {
      const b = stack.pop(),
        a = stack.pop()
      const v = t === '+' ? a + b : t === '-' ? a - b : t === '*' ? a * b : t === '/' ? a / b : NaN
      if (!Number.isFinite(v)) return NaN
      stack.push(v)
    }
  }
  return stack.length === 1 ? stack[0] : NaN
}

// Symbolic cross-multiplication is independent of numerical probes. A
// read-once expression has degree at most one in each variable. Cross
// products have degree at most two, so base-three exponents never carry.
// Coefficients are integral and bounded by expansion of six leaves.
function accumulate(p, index, v) {
  const x = (p.get(index) ?? 0) + v
  if (x) p.set(index, x)
  else p.delete(index)
}
function multiply(p, q) {
  const r = new Map()
  for (const [i, x] of p) for (const [j, y] of q) accumulate(r, i + j, x * y)
  return r
}
function add(p, q, sign) {
  const r = new Map(p)
  for (const [i, x] of q) accumulate(r, i, x * sign)
  return r
}
function exact(tokens, n) {
  if (
    !Array.isArray(tokens) ||
    !Number.isInteger(n) ||
    n < 2 ||
    n > 6 ||
    tokens.length !== 2 * n - 1
  )
    return null
  const stack = [],
    seen = new Set()
  for (const t of tokens) {
    if (Number.isInteger(t)) {
      if (t < 0 || t >= n || seen.has(t)) return null
      seen.add(t)
      stack.push([new Map([[3 ** t, 1]]), new Map([[0, 1]])])
      continue
    }
    if (stack.length < 2 || !['+', '-', '*', '/'].includes(t)) return null
    const [b, q] = stack.pop(),
      [a, p] = stack.pop()
    if (t === '*') stack.push([multiply(a, b), multiply(p, q)])
    else if (t === '/') stack.push([multiply(a, q), multiply(p, b)])
    else stack.push([add(multiply(a, q), multiply(b, p), t === '+' ? 1 : -1), multiply(p, q)])
  }
  if (stack.length !== 1 || seen.size !== n || !stack[0][1].size) return null
  return stack[0]
}

export function equivalent(a, b, n) {
  const x = exact(a, n),
    y = exact(b, n)
  if (!x || !y) return false
  return !add(multiply(x[0], y[1]), multiply(x[1], y[0]), -1).size
}
// A structural key for novelty, after normalizing the order and signs
// of the polynomial terms. Input positions are part of the key.
export function structure(program, n) {
  const rational = exact(program, n)
  if (!rational) throw Error('Expected read-once expression')
  const sorted = rational.map((p) => [...p].sort(([a], [b]) => a - b))
  const first = sorted[1][0][1]
  return JSON.stringify(sorted.map((p) => p.map(([index, c]) => [index, c / first])))
}

const close = (x, y) =>
  Number.isFinite(x) && Number.isFinite(y) && Math.abs(x - y) <= 1e-8 * Math.max(1, Math.abs(y))
export function probes(row) {
  const { values, program, answer } = row
  const initial = compute(program, values)
  if (!close(initial, Number(answer))) throw Error('Invalid reference ' + row.id)
  const checks = [{ inputs: values, result: initial }]
  function trial(candidate) {
    // A read-once denominator can vanish at a particular edit. Skip
    // only adjustments with undefined reference arithmetic.
    for (let shift = 0; shift <= 16; shift++) {
      const inputs = candidate(shift)
      const result = compute(program, inputs)
      if (Number.isFinite(result)) {
        checks.push({ inputs, result })
        return
      }
    }
    throw Error('No finite edit ' + row.id)
  }
  for (let i = 0; i < values.length; i++)
    for (const step of [1, 23 + i]) {
      trial((s) => values.map((v, k) => v + (k === i ? step + s : 0)))
    }
  trial((s) => values.map((v, k) => v + 7 * (k + 1) + s))
  trial((s) => values.map((_, k) => [17, 5, 29, 11, 37, 2][k] + s * (k + 1)))
  return checks
}

export function grade(row, source) {
  const checks = probes(row)
  const fail = (reason, passed = 0) => ({ reason, passed, total: checks.length })
  if (!source) return fail('no program')
  let passed = 0
  try {
    const m = createMachine(source)
    const fields = m.view.filter((v) => v.kind === 'num')
    const keys = row.values.map((x) => fields.find((v) => v.value === x)?.label)
    if (fields.length !== keys.length || keys.some((k) => !k) || new Set(keys).size !== keys.length)
      return fail('inputs')
    for (const { inputs, result } of checks) {
      if (passed && !keys.every((name, i) => m.set(name, inputs[i]))) return fail('edit', passed)
      const shown = m.view.filter((v) => v.kind === 'show')
      if (shown.length !== 1 || !close(shown[0].value, result))
        return fail(passed ? 'edit' : 'initial', passed)
      passed++
    }
    return fail(null, passed)
  } catch {
    return fail('execution', passed)
  }
}
