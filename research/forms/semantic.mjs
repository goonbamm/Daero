// Canonical names are compiler-private. The wire never needs the original annotations.
import { graph, expand } from '../encoding/ir.mjs'
const privateKinds = new Set(['let', 'fn', 'state'])
const cell = (op, value = '', args = []) => ({ op, value, args })
const ref = (name) => cell('ref', name)
const lit = (x) => cell('lit', x)
export function canonical(tree) {
  const rename = new Map()
  for (const n of tree) {
    if (privateKinds.has(n.op)) rename.set(n.value, '_v' + rename.size)
    else if (
      ['num', 'text', 'date', 'time', 'choice', 'paragraph', 'slider', 'check'].includes(n.op) &&
      /^_[vp]\d+$/.test(n.value)
    )
      throw Error('Reserved canonical identifier')
  }
  function visit(n, scope) {
    const { op, args } = n
    let name = n.value
    if (op === 'fn') {
      scope = new Map(scope)
      for (const [i, p] of args.slice(0, -1).entries()) scope.set(p.value, '_p' + i)
    }
    if (op === 'write') name = name.replace(/^[\p{L}_][\p{L}\p{N}_]*/u, (k) => scope.get(k) ?? k)
    if (privateKinds.has(op) || op === 'call') name = rename.get(name) ?? name
    if (op === 'ref' || op === 'param') name = scope.get(name) ?? name
    return cell(
      op,
      name,
      args.map((a) => visit(a, scope))
    )
  }
  return { tree: tree.map((n) => visit(n, rename)), rename }
}
const defaults = {
  num: '0',
  text: '""',
  date: '""',
  time: '""',
  paragraph: '""',
  check: 'false',
  state: '[]',
}
const digits = [
  '0',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  '12',
  '24',
  '60',
  '100',
  '""',
]
export const short = [
  ...Object.keys(defaults).map((k) => ['blank:' + k, 0, true]),
  ...digits.map((v) => ['#' + v, 0, false]),
  ...['=', '+=', '-=', '*=', '/='].map((v) => ['set:' + v, 1, true]),
  ...['@append', '@remove', '@set'].map((v, i) => ['mut:' + v, i === 2 ? 2 : 1, true]),
  ...['it', 'acc'].flatMap((k) => [0, 1, 2, 3].map((i) => ['column:' + k + i, 0, false])),
  ['expose', 0, true],
  ['drop', 0, true],
  ['flip', 0, true],
  ['addOne', 0, true],
  ['subOne', 0, true],
  ['countRows', 0, true],
  ['sumRows', 0, true],
  ['last', 0, true],
  ['empty', 0, false],
  ['first', 0, true],
  ['second', 0, true],
]
function fold(n) {
  const { op, value: v, args } = n,
    [a, b] = args
  if (op === 'lit' && digits.includes(v)) return cell('#' + v)
  if (op === 'array' && !args.length) return cell('empty')
  if (
    (Object.hasOwn(defaults, op) &&
      args.length === 1 &&
      (op === 'state'
        ? a.op === 'array' && !a.args.length
        : a.op === 'lit' && a.value === defaults[op])) ||
    (op === 'check' && a?.op === 'false')
  )
    return cell('blank:' + op, v)
  if (op === 'show' && a.op === 'ref' && a.value === v) return cell('expose', v)
  if (op === 'at' && b.op === 'lit') {
    if (['it', 'acc'].includes(a.op) && /^[0-3]$/.test(b.value))
      return cell('column:' + a.op + b.value)
    if (a.op === 'ref' && /^[01]$/.test(b.value))
      return cell(b.value === '0' ? 'first' : 'second', a.value)
  }
  if (
    op === 'at' &&
    a.op === 'ref' &&
    b.op === 'neg' &&
    b.args[0].op === 'lit' &&
    b.args[0].value === '1'
  )
    return cell('last', a.value)
  if (['@len', '@sum'].includes(op) && a.op === 'ref')
    return cell(op === '@len' ? 'countRows' : 'sumRows', a.value)
  if (op === 'write') {
    const [, target, sign] = v.match(/^(.+?)([+\-*/]?=)$/u)
    if (
      sign === '=' &&
      ['@append', '@remove', '@set'].includes(a.op) &&
      a.args[0].op === 'ref' &&
      a.args[0].value === target
    )
      return cell('mut:' + a.op, target, a.args.slice(1).map(fold))
    if (sign === '=' && a.op === '!' && a.args[0].op === 'ref' && a.args[0].value === target)
      return cell('flip', target)
    if (sign === '=' && a.op === 'array' && !a.args.length) return cell('drop', target)
    if (['+=', '-='].includes(sign) && a.op === 'lit' && a.value === '1')
      return cell(sign === '+=' ? 'addOne' : 'subOne', target)
    return cell('set:' + sign, target, [fold(a)])
  }
  return cell(op, v, args.map(fold))
}
function unfold({ op, value: v, args }) {
  if (op.startsWith('#')) return lit(op.slice(1))
  if (op === 'empty') return cell('array')
  if (op.startsWith('blank:')) {
    const k = op.slice(6)
    return cell(k, v, [
      k === 'check' ? cell('false') : k === 'state' ? cell('array') : lit(defaults[k]),
    ])
  }
  if (op.startsWith('column:')) return cell('at', '', [cell(op.slice(7, -1)), lit(op.at(-1))])
  if (op === 'first' || op === 'second' || op === 'last')
    return cell('at', '', [
      ref(v),
      op === 'last' ? cell('neg', '', [lit('1')]) : lit(op === 'first' ? '0' : '1'),
    ])
  if (op === 'countRows' || op === 'sumRows')
    return cell(op === 'countRows' ? '@len' : '@sum', '', [ref(v)])
  if (op === 'expose') return cell('show', v, [ref(v)])
  if (op === 'drop') return cell('write', v + '=', [cell('array')])
  if (op === 'flip') return cell('write', v + '=', [cell('!', '', [ref(v)])])
  if (op === 'addOne' || op === 'subOne')
    return cell('write', v + (op === 'addOne' ? '+=' : '-='), [lit('1')])
  if (op.startsWith('mut:'))
    return cell('write', v + '=', [cell(op.slice(4), '', [ref(v), ...args.map(unfold)])])
  if (op.startsWith('set:')) return cell('write', v + op.slice(4), args.map(unfold))
  return cell(op, v, args.map(unfold))
}
export function represent(tree, kind) {
  const frames = tree.map(fold)
  if (kind === 'frame') return frames
  const { nodes, roots } = graph(frames)
  if (kind === 'typed') return { nodes, roots }
  if (kind !== 'relation') throw Error('Unknown target')
  // Stable row IDs implicit in the sequence of relation indices. Column order is semantic.
  const groups = [],
    order = [],
    byShape = new Map()
  for (const { op, value, inputs } of nodes) {
    const key = op + '\0' + inputs.length
    if (!byShape.has(key)) {
      byShape.set(key, groups.length)
      groups.push({ op, values: [], columns: inputs.map(() => []) })
    }
    const id = byShape.get(key),
      g = groups[id]
    order.push(id)
    g.values.push(value)
    inputs.forEach((x, j) => g.columns[j].push(x))
  }
  return { groups, order, roots }
}
export function restore(form, kind) {
  let frames = form
  if (kind === 'typed') frames = expand(form)
  if (kind === 'relation') {
    const { order, groups, roots } = form,
      used = groups.map(() => 0)
    const nodes = order.map((id) => {
      const i = used[id]++,
        g = groups[id]
      if (!g || i >= g.values.length) throw Error('Invalid row')
      return { op: g.op, value: g.values[i], inputs: g.columns.map((c) => c[i]) }
    })
    if (groups.some((g, i) => g.values.length !== used[i])) throw Error('Unused rows')
    frames = expand({ nodes, roots })
  }
  return frames.map(unfold)
}
