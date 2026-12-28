// Browser planner and retrieval controls. Neither sees the evaluation rows
// until the caller invokes it with one request string.
import { plan, parseFormula, createMachine } from '../../public/index.js'
import { skeleton } from './source.js'
import { compile, generate } from './infer.js'
import { quantities } from './features.js'
import { grade, equivalent, probes } from './check.js'

function representation(text) {
  const mask = skeleton(text),
    trigrams = new Map()
  for (let p = 0; p + 2 < mask.length; p++) {
    const tri = mask.slice(p, p + 3)
    trigrams.set(tri, (trigrams.get(tri) ?? 0) + 1)
  }
  return { trigrams, norm: Math.sqrt([...trigrams.values()].reduce((s, f) => s + f * f, 0)) || 1 }
}
export function retrieval(train) {
  const index = train.map((r) => ({
    id: r.id,
    n: r.values.length,
    program: r.program,
    ...representation(r.request),
  }))
  return (text) => {
    const { trigrams, norm } = representation(text),
      data = quantities(text)
    if (!data) return null
    let best = null,
      highest = -1
    for (const r of index)
      if (data.values.length === r.n) {
        let dot = 0
        for (const [key, count] of trigrams) dot += count * (r.trigrams.get(key) ?? 0)
        const score = dot / (r.norm * norm)
        if (score > highest) {
          best = r
          highest = score
        }
      }
    if (!best) return null
    return { id: best.id, cosine: Math.round(highest * 1e8) / 1e8, program: best.program }
  }
}

export function guard(fn) {
  try {
    return fn()
  } catch {
    return null
  }
}
function boot(source) {
  if (!source) return false
  return Boolean(createMachine(source).view.length)
}
export function solvers(train, weights) {
  const nearest = retrieval(train)
  return {
    planner: (text) => {
      const result = plan(text)
      if (result?.length !== 1) return { type: 'none' }
      const [one] = result
      if (one.type === 'program') boot(one.source)
      if (one.type === 'calculator') parseFormula(one.formula)
      return one
    },
    nearest: (text) => {
      const match = nearest(text)
      if (!match) return null
      boot(compile(quantities(text), match.program)?.source)
      return match
    },
    learned: (text) => {
      const proposal = generate(weights, text)
      return (
        proposal?.options.map((o) => {
          boot(o.source)
          return o.program
        }) ?? null
      )
    },
  }
}

// Legacy ready-made controls without a program are eligible when they
// implement the same operation. Use the calculator parser and the bounded
// whole-won split rule of public/widgets.js. Both receive the same edits.
function legacy(row, app) {
  if (app?.type !== 'calculator' && app?.type !== 'split') return grade(row, app?.source)
  const calculator = app.type === 'calculator' ? parseFormula(app.formula) : null
  const inputs = calculator ? calculator.fields.map((f) => f.value) : [app.amount, app.people]
  const order = inputs.map((v) => row.values.indexOf(v))
  const checks = probes(row)
  const total = checks.length
  let passed = 0
  if (
    order.length !== row.values.length ||
    order.includes(-1) ||
    new Set(order).size !== order.length
  )
    return { reason: 'inputs', passed, total }
  for (const test of checks) {
    const v = order.map((k) => test.inputs[k])
    const x = calculator
      ? calculator.evaluate(v)
      : v[1] > 0 && v[1] <= 99
        ? Math.floor(v[0] / v[1])
        : NaN
    if (
      !Number.isFinite(x) ||
      Math.abs(x - test.result) > 1e-8 * Math.max(1, Math.abs(test.result))
    )
      return { reason: passed ? 'edit' : 'initial', passed, total }
    passed++
  }
  return { reason: null, passed, total }
}

export function assess(row, arms) {
  const data = quantities(row.request)
  const inspect = (program) => {
    const result = grade(row, program ? compile(data, program)?.source : null)
    return { ...result, identity: equivalent(program, row.program, row.values.length) }
  }
  return {
    planner: legacy(row, arms.planner),
    nearest: inspect(arms.nearest?.program),
    learned: inspect(arms.learned?.[0]),
    rank:
      (arms.learned ?? []).findIndex((p) => {
        const g = inspect(p)
        return g.identity && !g.reason
      }) + 1,
  }
}
