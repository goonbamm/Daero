import data from './weights.json' with { type: 'json' }
import vocab from './vocab.json' with { type: 'json' }
import { features } from './features.mjs'
import { network } from './network.mjs'
import { restore } from '../forms/semantic.mjs'
import { program } from '../encoding/ir.mjs'
const { ops, values, weights } = data
export const encode = network(weights)
const roots = new Set(
  'END app section let num state text date time check slider choice button fn show alert table list grid draw chart'.split(
    ' '
  )
)
const root = (o) => roots.has(o) || o.startsWith('blank:')
const names = new Set('let num state text date time check slider choice'.split(' '))
const writes = /^(?:set:|mut:|drop|addOne|subOne)/
const choices = Object.fromEntries(
  Object.entries(vocab).map(([k, a]) => [k, a.map((x) => values.indexOf(x))])
)
function max(a) {
  let best = 0
  for (let i = 1; i < a.length; i++) if (a[i] > a[best]) best = i
  return best
}
// Operator arity and parent-distance logits jointly determine the ordered tree.
// Score the next parent implied by each candidate, enforcing projective syntax.
function decode(block, numbers, graph) {
  const tree = [],
    stack = [],
    defined = new Set()
  let batch = []
  const row = (i) => {
    while (batch.length <= i && batch.length < weights['slot.weight'].length)
      batch.push(...block(batch.length, 8))
    return batch[i]
  }
  for (let i = 0; i < weights['slot.weight'].length; i++) {
    const r = row(i),
      next = row(i + 1),
      parent = stack.at(-1)
    const peak = next ? next.link[max(next.link)] : 0
    let score = -Infinity,
      chosen
    let ancestor = stack.length - 1
    while (ancestor >= 0 && stack[ancestor].remaining === 1) ancestor--
    const after = ancestor < 0 ? 0 : i + 1 - stack[ancestor].id
    for (let k = 0; k < ops.length; k++) {
      const [o, a] = ops[k]
      if ((i === 0) !== (o === 'app') || root(o) === !!parent) continue
      if (writes.test(o) && parent?.op !== 'button') continue
      if (
        o === 'END' &&
        !tree.some((t) =>
          ['show', 'button', 'list', 'table', 'chart', 'draw', 'grid'].includes(t.op)
        )
      )
        continue
      const edge = a ? 1 : after
      const delta = next && o !== 'END' ? 0.45 * ((next.link[edge] ?? -20) - peak) : 0
      const s = r.op[k] + delta
      if (s > score) {
        score = s
        chosen = ops[k]
      }
    }
    const [op, arity] = chosen
    if (op === 'END') return program(restore(tree, 'frame'))
    let value = ''
    if (choices[op]) {
      let rank = -Infinity
      for (const k of choices[op]) {
        const v = values[k]
        if (op === 'ref' && !defined.has(v)) continue
        if ((names.has(op) || op.startsWith('blank:')) && defined.has(v)) continue
        const z = r.score(k)
        if (z > rank) {
          rank = z
          value = v
        }
      }
      if (/^\$\d+$/.test(value)) value = numbers[+value.slice(1)] ?? ''
      if (!value) return ''
    }
    const obj = { op, value, args: [] },
      node = { id: i, op, value, inputs: [], clause: r.clause }
    graph.push(node)
    if (parent) {
      parent.obj.args.push(obj)
      parent.node.inputs.push(i)
    } else tree.push(obj)
    stack.push({ op, obj, node, id: i, remaining: arity })
    while (stack.length && !stack.at(-1).remaining) {
      const done = stack.pop()
      if (names.has(done.op) || done.op.startsWith('blank:')) defined.add(done.obj.value)
      if (stack.length) stack.at(-1).remaining--
    }
  }
  return ''
}
export function predict(text) {
  const { tokens, clauses, numbers } = features(text)
  const graph = []
  let src = ''
  if (text.trim())
    try {
      src = decode(encode(tokens), numbers, graph)
    } catch (e) {
      if (!(e instanceof TypeError)) throw e
    }
  return { text, src, graph, clauses }
}
