// A short, renderer-independent wire format for passive scalar calculators.
// Each line carries the input labels, result label and one arithmetic expression.
// The expression refers to inputs by position. It never becomes JavaScript.
import { isName } from '../../../public/expr.js'
import { isProgram } from '../../../public/program.js'

const names = 'abcdef'
const ops = new Map([
  ['+', 'add'],
  ['-', 'sub'],
  ['*', 'mul'],
  ['/', 'div'],
])
const precedence = new Map([
  ['+', 1],
  ['-', 1],
  ['*', 2],
  ['/', 2],
])
const reject = () => {
  throw new SyntaxError('Invalid compact calculator')
}
const MAX_DEPTH = 10

function expression(text, count) {
  const tokens = text.match(/[0-9]+(?:\.[0-9]+)?|[a-f]|[()+*/-]|\S/gu) ?? []
  if (!tokens.length || tokens.length > 80) reject()
  const used = new Set()
  let at = 0
  function read(min, depth) {
    if (depth > MAX_DEPTH) reject()
    const item = tokens[at++]
    let node
    if (item === '(') {
      node = read(1, depth + 1)
      if (tokens[at++] !== ')') reject()
    } else if (item === '-') {
      node = { op: '-', left: { literal: 0 }, right: read(3, depth + 1) }
    } else if (/^[a-f]$/.test(item) && names.indexOf(item) < count) {
      node = { index: names.indexOf(item) }
      used.add(item)
    } else if (/^(0|[1-9]\d{0,8})(?:\.\d{1,6})?$/.test(item)) {
      node = { literal: Number(item) }
    } else reject()
    while (precedence.get(tokens[at]) >= min) {
      const op = tokens[at++]
      node = { op, left: node, right: read(precedence.get(op) + 1, depth + 1) }
    }
    return node
  }
  // A shared initial state must have a finite result in all four renderers.
  function initial(node, depth) {
    if (depth > MAX_DEPTH) reject()
    if ('literal' in node) return node.literal
    if ('index' in node) return 1
    const x = initial(node.left, depth + 1),
      y = initial(node.right, depth + 1)
    const v = node.op === '+' ? x + y : node.op === '-' ? x - y : node.op === '*' ? x * y : x / y
    if (!Number.isFinite(v) || Math.abs(v) > 1e12) reject()
    return v
  }
  const root = read(1, 0)
  initial(root, 0)
  if (at !== tokens.length || used.size !== count) reject()
  return root
}

function parse(line) {
  if (typeof line !== 'string' || line.length > 500) reject()
  const raw = line.normalize('NFC').trim()
  if (/[\p{Cc}\p{Zl}\p{Zp}]/u.test(raw)) reject()
  const parts = raw.split('|').map((x) => x.trim())
  if (parts.length < 3 || parts.length > names.length + 2) reject()
  const expr = parts.pop()
  const labels = parts.map((s) => s.replace(/[ _]+/g, ' ').trim())
  if (labels.some((x) => !x || x.length > 32 || !/^[가-힣A-Za-z0-9 ]+$/u.test(x))) reject()
  const output = labels.pop()
  const ids = labels.map((x) => x.replaceAll(' ', '_'))
  if (new Set(ids).size !== ids.length || ids.some((x) => !isName(x) || x in Object.prototype))
    reject()
  return { labels, ids, output, root: expression(expr, ids.length) }
}

function translate({ labels, ids, output, root }, target) {
  const lit = target === 'a2ui'
  const json = target === 'jsonRender'
  const path = (i) => ({ [lit ? '@path' : '$state']: '/' + names[i] })
  function lower(node, depth = 0) {
    if (depth > MAX_DEPTH) reject()
    if ('literal' in node) return json ? node.literal : String(node.literal)
    if ('index' in node) {
      if (lit || json) return path(node.index)
      return target === 'openui' ? '$' + names[node.index] : ids[node.index]
    }
    const a = lower(node.left, depth + 1),
      b = lower(node.right, depth + 1)
    if (lit) return { '@call': ops.get(node.op), args: { x: a, y: b } }
    if (json) return { $computed: ops.get(node.op), args: { a, b } }
    return '(' + a + ' ' + node.op + ' ' + b + ')'
  }
  const value = lower(root)
  if (target === 'daero') {
    const source = [
      'app ' + output,
      ...ids.map((id) => 'num ' + id + ' = 1'),
      'show ' + output + ' = ' + value,
    ].join('\n')
    return isProgram(source) ? source : null
  }
  if (target === 'openui') {
    const items = labels.map((label, i) => 'Field(' + JSON.stringify(label) + ',$' + names[i] + ')')
    items.push('Result(' + JSON.stringify(output) + ',' + value + ')')
    return [
      'root = Stack([' + items.join(',') + '])',
      ...ids.map((_, i) => '$' + names[i] + ' = 1'),
    ].join('\n')
  }
  const keys = ids.map((_, i) => names[i])
  const state = Object.fromEntries(keys.map((k) => [k, lit ? '1' : 1]))
  if (json) {
    const elements = { root: { type: 'Stack', children: [...keys, 'answer'] } }
    labels.forEach((label, i) => {
      elements[keys[i]] = { type: 'Field', props: { label, value: { $bindState: '/' + keys[i] } } }
    })
    elements.answer = { type: 'Result', props: { label: output, value } }
    return JSON.stringify({ root: 'root', state, elements })
  }
  if (lit) {
    const components = [
      { id: 'root', component: 'Column', children: [...keys, 'label', 'answer'] },
      ...labels.map((label, i) => ({
        id: keys[i],
        component: 'TextField',
        label,
        variant: 'number',
        value: path(i),
      })),
      { id: 'label', component: 'Text', variant: 'caption', text: output },
      { id: 'answer', component: 'Text', variant: 'caption', text: value },
    ]
    return JSON.stringify({
      version: '1.0',
      createSurface: {
        surfaceId: 'main',
        catalogId: 'https://example.org/math.json',
        dataModel: state,
        components,
      },
    })
  }
  reject()
}

export function compileCalculator(line, target = 'daero') {
  try {
    return translate(parse(line), target)
  } catch (e) {
    if (e instanceof SyntaxError) return null
    throw e
  }
}
