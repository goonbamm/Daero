// Decode the best non-overlapping field and literal spans. The network
// chooses between a set of matching values and a numerical reduction.
// Up to three editable predicates can be combined in either word order.
import { analyze, field, literal, numeric, comparisons, ops } from './tokens.js'
import { score } from './model.js'

export function validQuery(q) {
  if (
    !q ||
    !ops.includes(q.op) ||
    !Array.isArray(q.where) ||
    q.where.length < 1 ||
    q.where.length > 3
  )
    return false
  if (q.op === 'count' ? q.target !== null : !field(q.target)) return false
  const used = new Set()
  const unique = (s) => {
    const k = s.toLowerCase().replace(/[ -]/g, '')
    if (used.has(k)) return false
    used.add(k)
    return true
  }
  if (q.target) unique(q.target)
  return q.where.every(
    (c) =>
      c &&
      field(c.column) &&
      unique(c.column) &&
      literal(c.value) &&
      comparisons.includes(c.cmp) &&
      (c.cmp === '=' || numeric(c.value))
  )
}

function options(input, tags, i) {
  const { tokens, text } = input
  const out = [{ at: i + 1, part: 0, cost: tags[i][0] }]
  let s = 0,
    f = 0,
    v = 0
  for (let j = i; j < tokens.length; j++) {
    if (j > i) {
      s += tags[j][2]
      f += tags[j][4]
      v += tags[j][10]
    }
    const raw = text.slice(tokens[i].start, tokens[j].end)
    if (raw.length > 40) break
    if (field(raw)) {
      out.push({ at: j + 1, part: 1, cost: tags[i][1] + s, raw })
      out.push({ at: j + 1, part: 2, cost: tags[i][3] + f, raw })
    }
    if (literal(raw)) {
      const cols = numeric(raw) ? comparisons.length : 1
      for (let cmp = 0; cmp < cols; cmp++)
        out.push({ at: j + 1, part: 3, cost: tags[i][5 + cmp] + v, raw, cmp })
    }
  }
  return out
}

// 2 result counts x 4 predicate counts x 4 value counts. Each span advances
// the cursor, so the search is bounded even on malformed or repetitive input.
export function decode(input, logits) {
  const { tags, operations, sizes } = logits
  const n = input.tokens.length
  const path = Array.from({ length: n + 1 }, () => Array(32))
  path[0][0] = { cost: 0 }
  for (let i = 0; i < n; i++) {
    const possible = options(input, tags, i)
    for (let code = 0; code < 32; code++) {
      const prev = path[i][code]
      if (!prev) continue
      for (const option of possible) {
        let key = code
        if (option.part === 1) {
          if (code & 16) continue
          key += 16
        } else if (option.part === 2) {
          if ((code & 12) === 12) continue
          key += 4
        } else if (option.part === 3) {
          if ((code & 3) === 3) continue
          key++
        }
        const dst = path[option.at]
        const cost = option.cost + prev.cost
        if (!dst[key] || cost > dst[key].cost) dst[key] = { cost, prev, option }
      }
    }
  }
  const finals = []
  for (const [k, op] of ops.entries()) {
    for (let size = 1; size <= 3; size++) {
      const node = path[n][(op === 'count' ? 0 : 16) + 5 * size]
      if (!node) continue
      const cost = node.cost + operations[k] + 0.5 * sizes[size - 1]
      finals.push({ node, cost, op })
    }
  }
  finals.sort((a, b) => b.cost - a.cost)
  for (const { node, cost, op } of finals) {
    const fields = [],
      values = []
    let target = null,
      targetStart = -1
    for (let p = node; p.option; p = p.prev) {
      const { part, raw, cmp } = p.option
      if (part === 1) {
        target = raw
        targetStart = input.tokens[p.option.at - 1].end - raw.length
      } else if (part === 2) fields.unshift(raw)
      else if (part === 3) values.unshift({ cmp: comparisons[cmp], value: raw })
    }
    const where = fields.map((column, i) => ({ column, ...values[i] }))
    const query = { op, target, where }
    if (validQuery(query)) {
      const bestTags = tags.reduce((total, t) => total + Math.max(...t), 0)
      const upper = bestTags + Math.max(...operations) + 0.5 * Math.max(...sizes)
      return { query, targetStart, penalty: Math.max(0, upper - cost) }
    }
  }
  return null
}

export function parse(model, question) {
  const input = analyze(question)
  return input ? decode(input, score(model, input)) : null
}
