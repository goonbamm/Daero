import { quantity } from './quantity.mjs'
import { build } from '../compact/compiler.mjs'
import { parse, graph, expand, program } from '../encoding/ir.mjs'
// Domain-independent intent records. Only the VM can evaluate expressions.
const types = { number: 'num', string: 'text', boolean: 'check' }
const explicit = new Set(['date', 'time', 'paragraph', 'slider', 'choice', 'num', 'text', 'check'])
const output = new Set(['list', 'chart', 'meter', 'grid', 'draw', 'show', 'table'])
const quote = JSON.stringify
function formula(x) {
  if (typeof x === 'string') {
    if (/[\r\n]/.test(x)) throw Error('Unexpected newline')
    return x
  }
  if (x && typeof x === 'object' && Object.hasOwn(x, 'quantity'))
    return String(quantity(x.quantity))
  if (!Array.isArray(x)) return quote(x)
  const [op, ...args] = x,
    a = args.map(formula)
  if (
    ['+', '-', '*', '/', '>=', '<=', '>', '<', '==', '!=', '&&', '||'].includes(op) &&
    a.length === 2
  )
    return '(' + a.join(op) + ')'
  if (op === 'safeDivide' && a.length === 2) return '(' + a[1] + '==0?0:' + a[0] + '/' + a[1] + ')'
  if (!/^[a-zA-Z_]+$/.test(op)) throw Error('Bad operator')
  return op + '(' + a.join(',') + ')'
}
export function structure(plan) {
  const lines = [plan.title]
  for (const [key, x] of Object.entries(plan.inputs ?? {})) {
    const [kind, value] = Array.isArray(x) ? x : [types[typeof x], x]
    if (!explicit.has(kind)) throw Error('Invalid field')
    lines.push(kind + ' ' + key + '=' + (kind === 'slider' ? value.join(',') : quote(value)))
  }
  for (const [key, x] of Object.entries(plan.memory ?? {})) lines.push('$' + key + '=' + quote(x))
  // Resolve formula dependencies independently of declaration order.
  const pending = new Map(Object.entries(plan.calc ?? {}).map(([k, v]) => [k, formula(v)]))
  while (pending.size) {
    const before = pending.size
    for (const [name, expr] of pending) {
      const [k, params] = name.split('(')
      const local = new Set(params?.slice(0, -1).split(','))
      const ids =
        expr
          .replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, '')
          .match(/[\p{L}_][\p{L}\p{N}_]*/gu) ?? []
      if (
        ids.some((id) => !local.has(id) && [...pending.keys()].some((n) => n.split('(')[0] === id))
      )
        continue
      lines.push((params ? '&' : ':') + name + '=' + expr)
      pending.delete(name)
    }
    if (pending.size === before) throw Error('Dependency cycle')
  }
  const writes = (changes) =>
    Object.entries(changes)
      .map(([name, expr]) => name + '=' + formula(expr))
      .join(';')
  for (const [label, [guard, changes]] of Object.entries(plan.actions ?? {}))
    lines.push('!' + label + (guard ? ' if ' + formula(guard) : '') + ' =>' + writes(changes))
  for (const [label, expr] of Object.entries(plan.results ?? {}))
    lines.push('>' + label + '=' + formula(expr))
  for (const [condition, message] of plan.warnings ?? [])
    lines.push('~' + formula(condition) + ' =>' + quote(message))
  for (const [label, kind, value, action] of plan.collections ?? []) {
    if (!output.has(kind)) throw Error('Invalid view')
    lines.push(kind + ' ' + label + '=' + formula(value) + (action ? ' =>' + writes(action) : ''))
  }
  return toRoles(parse(lines.join('\n')))
}
// The wire form keeps expression operands and event order, not source lines.
export function toRoles(tree) {
  const { nodes, roots } = graph(tree)
  const roles = roots.map((i) => {
    const { op, value, inputs } = nodes[i]
    const role = explicit.has(op)
      ? 'input'
      : output.has(op)
        ? 'result'
        : {
            app: 'title',
            section: 'group',
            fn: 'function',
            let: 'derive',
            state: 'memory',
            button: 'action',
            alert: 'warning',
          }[op]
    if (!role) throw Error('Unknown role')
    return {
      role,
      label: value,
      format: role === 'input' || role === 'result' ? op : undefined,
      inputs,
    }
  })
  const rootIds = new Set(roots),
    renumber = new Map(),
    terms = []
  const remap = (ids) =>
    ids.map((i) => {
      if (!renumber.has(i)) throw Error('Missing operand')
      return renumber.get(i)
    })
  nodes.forEach((node, i) => {
    if (!rootIds.has(i)) {
      renumber.set(i, terms.length)
      terms.push({ ...node, inputs: remap(node.inputs) })
    }
  })
  return { terms, roles: roles.map((r) => ({ ...r, inputs: remap(r.inputs) })) }
}
export function synthesize({ terms, roles }) {
  const nodes = terms.slice()
  const roots = roles.map(({ role, label, format, inputs }) => {
    const op =
      (role === 'input' && explicit.has(format)) || (role === 'result' && output.has(format))
        ? format
        : {
            title: 'app',
            group: 'section',
            function: 'fn',
            derive: 'let',
            memory: 'state',
            action: 'button',
            warning: 'alert',
          }[role]
    if (!op || inputs.some((i) => i >= terms.length)) throw Error('Invalid role')
    return nodes.push({ op, value: label, inputs }) - 1
  })
  const src = program(expand({ nodes, roots }))
  return { src, ...build(src) }
}
