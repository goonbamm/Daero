// Structural IR: children are ordered, references are scoped by their
// enclosing statement. Sharing a syntax node never caches its runtime value.
import { compile } from '../compact/compiler.mjs'
import { createMachine } from '../../public/program.js'
const binary = {
  '||': 1,
  '&&': 2,
  '==': 3,
  '!=': 3,
  '===': 3,
  '!==': 3,
  '<': 4,
  '>': 4,
  '<=': 4,
  '>=': 4,
  '+': 5,
  '-': 5,
  '*': 6,
  '/': 6,
  '%': 6,
  '**': 7,
}
const kinds =
  'app section num text date time paragraph slider check choice state let fn button alert show meter list grid draw chart table write'.split(
    ' '
  )
const builtin =
  'abs min max round floor ceil sqrt pow log exp sin cos tan clamp fixed dayNumber dateText minuteNumber clockText len str number upper lower trim split join slice includes index sumBy range repeat append concat remove set sort reverse unique sum mean groupBy orderBy map filter count find reduce scan by total pad replace isnum code char compare get swap random pick shuffle'.split(
    ' '
  )
const constants = 'true false pi i it acc row col px py'.split(' ')
export const ops = [
  ...kinds,
  'lit',
  'ref',
  'param',
  'call',
  'array',
  'at',
  '?:',
  'neg',
  'pos',
  '!',
  ...Object.keys(binary),
  ...constants,
  ...builtin.map((x) => '@' + x),
]
const fixed = new Map([
  ['lit', 0],
  ['ref', 0],
  ['param', 0],
  ['at', 2],
  ['?:', 3],
  ['neg', 1],
  ['pos', 1],
  ['!', 1],
  ...Object.keys(binary).map((x) => [x, 2]),
  ...constants.map((x) => [x, 0]),
  ['app', 0],
  ['section', 0],
  ['alert', 2],
  ['write', 1],
])
export const arity = (op) => fixed.get(op)
export const hasData = (op) =>
  (kinds.includes(op) && op !== 'alert') || ['lit', 'ref', 'param', 'call'].includes(op)
function check(v) {
  if (!v) throw new SyntaxError('Invalid IR')
}
const node = (op, args = [], value = '') => ({ op, args, value })
const token =
  /\s+|\d+(?:\.\d+)?|\.\d+|"(?:[^"\\\r\n]|\\.)*"|'(?:[^'\\\r\n]|\\.)*'|[\p{L}_][\p{L}\p{N}_]*|===|!==|=>|\+=|-=|\*=|\/=|==|!=|<=|>=|&&|\|\||\*\*|[-+*/%()<>,!?[\]:=;]/uy
function parser(text) {
  const a = []
  for (let i = 0; i < text.length; ) {
    token.lastIndex = i
    const m = token.exec(text)
    check(m)
    if (m[0].trim()) a.push(m[0])
    i = token.lastIndex
  }
  let p = 0
  const eat = (x) => a[p] === x && (p++, true)
  const must = (x) => check(eat(x))
  function list(end) {
    const out = []
    if (!eat(end)) {
      do {
        out.push(expr())
      } while (eat(','))
      must(end)
    }
    return out
  }
  function expr(min = 0) {
    let x = a[p++],
      v
    check(x)
    if (x === '(') {
      v = expr()
      must(')')
    } else if (x === '[') v = node('array', list(']'))
    else if (['!', '+', '-'].includes(x))
      v = node(x === '+' ? 'pos' : x === '-' ? 'neg' : '!', [expr(8)])
    else if (/^['"\d.]/.test(x)) v = node('lit', [], x)
    else if (eat('('))
      v = builtin.includes(x) ? node('@' + x, list(')')) : node('call', list(')'), x)
    else v = constants.includes(x) ? node(x) : node('ref', [], x)
    for (;;) {
      if (eat('[')) {
        v = node('at', [v, expr()])
        must(']')
        continue
      }
      const op = a[p],
        rank = Object.hasOwn(binary, op) ? binary[op] : 0
      if (!rank || rank < min) break
      p++
      v = node(op, [v, expr(rank + (op === '**' ? 0 : 1))])
    }
    if (!min && eat('?')) {
      const yes = expr()
      must(':')
      v = node('?:', [v, yes, expr()])
    }
    return v
  }
  function writes() {
    const out = []
    do {
      const name = a[p++],
        op = a[p++]
      check(['=', '+=', '-=', '*=', '/='].includes(op))
      out.push(node('write', [expr()], name + op))
    } while (eat(';') && p < a.length)
    return out
  }
  return { expr, eat, must, writes, end: () => check(p === a.length) }
}
function line(s) {
  const [, op, tail] = s.match(/^(\w+)\s+(.+)$/)
  if (op === 'app' || op === 'section') return node(op, [], tail)
  if (op === 'alert') {
    const p = parser(tail),
      condition = p.expr()
    p.must('=>')
    const value = p.expr()
    p.end()
    return node(op, [condition, value])
  }
  if (op === 'button') {
    const [, name, rest] = tail.match(/^(.+?)(\s+if\s+.*|\s*=>.*)$/)
    const p = parser(rest),
      args = p.eat('if') ? [p.expr()] : []
    p.must('=>')
    args.push(...p.writes())
    p.end()
    return node(op, args, name.trim())
  }
  const [, head, rest] = tail.match(/^([^=]+?)\s*=\s*(.+)$/)
  const p = parser(rest),
    args = []
  let label = head.trim()
  if (op === 'fn') {
    const [, name, params] = label.match(/^([^\s(]+)\((.*)\)$/)
    label = name
    if (params.trim()) args.push(...params.split(',').map((x) => node('param', [], x.trim())))
  }
  do {
    args.push(p.expr())
  } while (p.eat(','))
  if (p.eat('=>')) args.push(...p.writes())
  p.end()
  return node(op, args, label)
}
export function parse(src) {
  return compile(src).split('\n').filter(Boolean).map(line)
}
function print(n, min = 0) {
  const { op, args: a, value: v } = n
  const seq = () => a.map((x) => print(x)).join(',')
  if (op === 'lit' || op === 'ref' || op === 'param') return v
  if (constants.includes(op)) return op
  if (op === 'array') return '[' + seq() + ']'
  if (op === 'at') return print(a[0], 9) + '[' + print(a[1]) + ']'
  if (op === 'call' || op.startsWith('@'))
    return (op === 'call' ? v : op.slice(1)) + '(' + seq() + ')'
  const par = (x, level) => (min > level ? '(' + x + ')' : x)
  if (op === '?:') return par(print(a[0], 1) + '?' + print(a[1]) + ':' + print(a[2]), 0)
  if (['pos', 'neg', '!'].includes(op))
    return par(({ pos: '+', neg: '-' }[op] ?? '!') + print(a[0], 8), 8)
  if (Object.hasOwn(binary, op)) {
    const r = binary[op],
      right = op === '**'
    return par(print(a[0], r + Number(right)) + op + print(a[1], r + Number(!right)), r)
  }
  if (op === 'write') return v + print(a[0])
  if (op === 'app' || op === 'section') return op + ' ' + v
  if (op === 'alert') return 'alert ' + print(a[0]) + '=>' + print(a[1])
  if (op === 'fn')
    return (
      'fn ' +
      v +
      '(' +
      a
        .slice(0, -1)
        .map((x) => print(x))
        .join(',') +
      ')=' +
      print(a.at(-1))
    )
  const vals = a.filter((x) => x.op !== 'write').map((x) => print(x))
  const updates = a.filter((x) => x.op === 'write').map((x) => print(x))
  return (
    op +
    ' ' +
    v +
    (op === 'button' ? (vals.length ? ' if ' + vals[0] : '') : '=' + vals.join(',')) +
    (updates.length ? '=>' + updates.join(';') : '')
  )
}
export function program(tree) {
  return tree.map((n) => print(n)).join('\n')
}
export function instantiate(tree) {
  return createMachine(program(tree))
}

// Hash-cons identical expression shapes within a program. Statements are roots.
// Slots point backwards; lambdas, lazy branches and state writes stay ordered.
export function graph(tree) {
  const nodes = [],
    seen = new Map()
  function visit({ op, value, args }) {
    const inputs = args.map(visit)
    const key = JSON.stringify([op, value, inputs])
    if (!seen.has(key)) {
      seen.set(key, nodes.length)
      nodes.push({ op, value, inputs })
    }
    return seen.get(key)
  }
  return { nodes, roots: tree.map(visit) }
}
export function expand({ nodes, roots }) {
  const depth = [],
    cost = [],
    tree = []
  const sum = (a, b) => a + b
  for (const { op, value, inputs } of nodes) {
    check(inputs.every((i) => Number.isInteger(i) && i >= 0 && i < tree.length))
    const d = 1 + Math.max(0, ...inputs.map((i) => depth[i]))
    const c = 1 + value.length + inputs.map((i) => cost[i]).reduce(sum, 0)
    check(d <= 64 && c <= 32768)
    depth.push(d)
    cost.push(c)
    tree.push(
      node(
        op,
        inputs.map((i) => tree[i]),
        value
      )
    )
  }
  check(
    roots.length <= 80 &&
      roots.every((i) => Number.isInteger(i) && tree[i]) &&
      roots.map((i) => cost[i]).reduce(sum, 0) <= 32768
  )
  return roots.map((i) => tree[i])
}
