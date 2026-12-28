// A single pass over Flow's logits. No example store, lookup by utterance,
// second network call, or modification of the selected terminal action.
import { compileSlots } from '../../../public/flow-ops.js'

const metrics = ['sum', 'mean', 'min', 'max', 'count']
const arithmetic = ['mul', 'sub', 'add']
const comparisons = ['ge', 'le', 'gt', 'lt']
const caps = ['lo', 'hi']
const none = 'none'

function best(options, score) {
  let chosen,
    top = -Infinity
  for (const item of options) {
    const n = score(item)
    if (n > top) {
      chosen = item
      top = n
    }
  }
  return { chosen, top }
}
const positions = (names) => Object.fromEntries(names.map((name, i) => [name, i]))
const indexes = new WeakMap()
function vocab(model) {
  if (!indexes.has(model))
    indexes.set(model, { op: positions(model.ops), scope: positions(model.scopes) })
  return indexes.get(model)
}

// Compare legal alternatives in logit space. Per-slot normalization cancels
// between layouts. A metric must share the scope implied by the group keys.
// Only a present metric votes on scope, relative to its most likely scope.
function summarize(score, scope) {
  let choice,
    highest = -Infinity
  for (let keys = 0; keys <= 2; keys++) {
    const how = keys ? 'group' : 'all'
    const leaders = keys && score(11, 'leaders') > score(11, none) ? 'leaders' : none
    const fixed =
      score(2, keys ? 'key' : none) +
      score(3, keys === 2 ? 'key' : none) +
      score(11, leaders) +
      scope(10, how)
    for (const first of metrics) {
      const second = best(
        [none, ...metrics.filter((m) => m !== first)],
        (m) => score(12, m) + (m === none ? 0 : scope(12, how))
      )
      const total = fixed + score(10, first) + second.top
      if (total > highest) {
        highest = total
        choice = { keys, how, leaders, first, second: second.chosen }
      }
    }
  }
  return choice
}

// Keep a second data column iff a binary expression consumes it. A lower
// or upper bound and/or a row predicate require exactly one parameter.
// Binding a fixed number is legal only for an actual numeric span.
function computation(score, literal) {
  const math = best(arithmetic, (m) => score(6, m))
  const calc = math.top + score(1, 'input') > score(1, none) + score(6, none) ? math.chosen : none
  const bound = best(literal === undefined ? ['param'] : ['param', 'fixed'], (m) => score(5, m))
  let cap = none,
    where = none
  let top = score(5, none) + score(7, none) + score(8, none)
  for (const limit of [none, ...caps])
    for (const test of [none, ...comparisons]) {
      if (limit === none && test === none) continue
      const n = bound.top + score(7, limit) + score(8, test)
      if (n > top) {
        top = n
        cap = limit
        where = test
      }
    }
  return { calc, cap, where, param: cap === none && where === none ? none : bound.chosen }
}

function literalPosition(p) {
  const candidates = []
  p.tokens.forEach((word, i) => {
    if (/^\d+(?:\.\d+)?$/.test(word) && Number(word) <= 1e10) candidates.push(i)
  })
  return best(candidates, (i) => p.start[5][i] + p.end[5][i]).chosen
}

export function projectRecord(model, p, confidence) {
  const index = vocab(model)
  const score = (slot, op) => p.op[slot][index.op[op]]
  const scope = (slot, name) => p.scope[slot][index.scope[name]] - Math.max(...p.scope[slot])
  const { keys, how, leaders, first, second } = summarize(score, scope)
  const at = literalPosition(p)
  const { calc, cap, where, param } = computation(score, at)
  const edit = score(13, 'select') + score(14, 'replace') > score(13, none) + score(14, none)
  const nodes = Array.from({ length: 16 }, () => ({
    op: none,
    args: [],
    scope: 'scalar',
    unit: '값',
  }))
  function put(i, op, args = [], scope = 'scalar') {
    const n = nodes[i]
    Object.assign(n, { op, args, scope })
    return n
  }
  // Preserve predicted field roles. Duplicated names must still pass the
  // original compiler. Never invent a measurement or a number to fix one.
  const unit = (i) => model.units[best(p.unit[i].keys(), (j) => p.unit[i][j]).chosen]
  put(0, 'input', [], 'row').unit = unit(0)
  const groups = []
  for (let i = 0; i < keys; i++) {
    groups.push(i + 2)
    put(i + 2, 'key', [], 'row')
  }
  put(4, 'rows')
  if (param !== none) {
    const n = put(5, param)
    n.unit = unit(5)
    if (param === 'fixed') {
      n.at = at
      n.value = Number(p.tokens[at])
    }
  }
  let value = 0
  if (calc !== none) {
    put(1, 'input', [], 'row').unit = unit(1)
    const normal = p.args[0][6][0] + p.args[1][6][1]
    const reverse = p.args[0][6][1] + p.args[1][6][0]
    put(6, calc, reverse > normal ? [1, 0] : [0, 1], 'row')
    value = 6
  }
  if (cap !== none) {
    put(7, cap, [value, 5], 'row')
    value = 7
  }
  if (where !== none) put(8, where, [value, 5], 'row')
  put(9, 'space', [4])
  for (const [i, m] of [
    [10, first],
    [12, second],
  ]) {
    if (m !== none) put(i, m, [m === 'count' ? 4 : value, ...groups], how)
  }
  if (leaders !== none) put(11, leaders, [10], 'group')
  if (edit) {
    put(13, 'select', [4])
    put(14, 'replace', [4, 13, 9])
  }
  put(15, 'insert', [4, 9])
  const source = compileSlots(nodes)
  return source ? { nodes, source, confidence, rank: 1 } : null
}
