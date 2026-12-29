import { compose, initialBindings, realize, roles } from './compose.js'
import { scan } from './scan.js'

// Same beam for every selector. Trimming is solely by sparse evidence and
// typing constraints. Only four or fewer full plans are ever constructed.
function allowed(facts, edge, option) {
  if (edge.role === 'partition' && (facts.ranking || facts.outer)) return option === 'key'
  if (edge.role === 'attach' && facts.outer) return option === 'reduced'
  if (edge.role === 'effect' && facts.outer) return option === 'test'
  if (edge.role === 'reducer' && facts.secondary === option) return false
  return true
}
export function expand(analysis, diverse = false, defer = false) {
  if (!analysis) return []
  const { facts, choices } = analysis
  let beam = [{ bindings: { ...initialBindings }, prior: 0 }]
  for (const edge of choices) {
    const { role, pick, strength } = edge
    const options = [pick, ...roles[role].filter((v) => v !== pick)]
    const branches = []
    for (const b of beam)
      for (const v of options) {
        if (!allowed(facts, edge, v)) continue
        const bindings = { ...b.bindings, [role]: v }
        // An aggregate predicate requires a row. A scalar can be capped
        // without a row, and that choice has no strictness bit.
        if (
          role === 'attach' &&
          v === 'reduced' &&
          bindings.effect === 'test' &&
          bindings.partition === 'global'
        )
          continue
        if (role === 'comparison' && bindings.effect === 'cap' && v !== pick) continue
        if (
          role === 'reducer' &&
          v === 'count' &&
          bindings.effect === 'cap' &&
          bindings.attach === 'row'
        )
          continue
        const prior = b.prior - (v === pick ? 0 : strength)
        branches.push({ bindings, prior })
      }
    branches.sort((a, b) => b.prior - a.prior)
    if (!diverse) beam = branches.slice(0, 4)
    else {
      // Avoid using every slot for cheap swaps at the same argument.
      // Preserve the first viable plan and alternatives for distinct roles.
      const seen = new Set()
      const unique = [],
        more = []
      for (const candidate of branches) {
        const key = Object.keys(candidate.bindings)
          .filter((k) => candidate.bindings[k] !== branches[0].bindings[k])
          .join(',')
        if (seen.has(key)) more.push(candidate)
        else unique.push(candidate)
        seen.add(key)
      }
      beam = [...unique, ...more].slice(0, 4)
    }
  }
  const plans = []
  const seenPackets = defer && new Set()
  for (const { bindings, prior } of beam) {
    try {
      if (defer) {
        const packet = compose(facts, bindings)
        const bytes = JSON.stringify(packet)
        if (!seenPackets.has(bytes)) plans.push({ bindings, prior, packet })
        seenPackets.add(bytes)
        continue
      }
      const result = realize(facts, bindings)
      if (!plans.some((x) => x.source === result.source)) plans.push({ bindings, prior, ...result })
    } catch (e) {
      if (!(e instanceof SyntaxError)) throw e
    }
  }
  return plans
}

export function order(pool, analysis, scorer = null, weight = 1) {
  if (!scorer || pool.length < 2 || weight === 0) return pool
  const scores = scorer(analysis)
  const full = pool.map((c, i) => {
    let score = c.prior
    for (const [j, edge] of analysis.choices.entries()) {
      const values = scores[j]
      const option = roles[edge.role].indexOf(c.bindings[edge.role])
      score += weight * values[option]
    }
    return { ...c, score, rank: i }
  })
  return full.sort((a, b) => b.score - a.score)
}
export function propose(text, scorer = null, weight = 1) {
  const analysis = scan(text)
  return order(expand(analysis), analysis, scorer, weight)
}
