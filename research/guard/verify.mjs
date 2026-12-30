// Check only the expression that actually reaches the requested view. A filter
// or a field elsewhere in the program cannot certify the result. References
// are indices into a topologically sorted relation packet validated by decode.
import { decode, fields } from '../relations/codec.js'

export function inspectPacket(packet, c) {
  if (c.scope !== 'record') return ['outside-scope']
  const nodes = decode(packet)
  const issues = []
  const fail = (reason) => {
    if (!issues.includes(reason)) issues.push(reason)
  }
  const of = (kind) => nodes.flatMap(([op], i) => (op === kind ? [i] : []))
  const [key] = of('text'),
    nums = of('num'),
    [flag] = of('check')
  const [x, y] = nums
  if (c.key !== (key !== undefined)) fail('input:key')
  for (const [i, label] of c.operands.entries()) {
    if (!nodes[nums[i]]?.[1].includes(label)) fail('name:operand ' + label)
  }
  if (nums.length !== c.numbers) fail('input:numbers')
  if (of('check').length !== Number(!!c.flag)) fail('input:flag')
  if (of('text').length > 1 || of('date').length || of('time').length) fail('input:extra')
  if (c.groupName && key !== undefined && !nodes[key][1].includes(c.groupName)) fail('name:key')
  if (c.flag && flag !== undefined && c.flag !== '해당' && !nodes[flag][1].includes(c.flag))
    fail('name:flag')
  const op = (i) => nodes[i]?.[0]
  const arg = (i, p = 0) => nodes[i]?.[p + 2]
  const all = nodes.flatMap(([k], i) => (fields.has(k) ? [i] : []))
  const view = nodes.flatMap(([k], i) => (['list', 'show', 'table'].includes(k) ? [i] : []))
  const list = ['distinct', 'raw'].includes(c.reduce)
  const shape = list ? 'list' : c.group ? 'table' : 'show'
  const out = view[0]
  if (view.length !== 1 || op(out) !== shape) return [...issues, 'view:' + shape]
  const matchesMap = (i) => {
    if (x == null) return false
    if (c.map === 'x') return i === x
    if (c.map === 'positiveDiff') {
      if (op(i) !== 'max' || op(arg(i, 1)) !== 'const' || arg(arg(i, 1)) !== 0) return false
      i = arg(i)
    }
    return (
      op(i) === (c.map === 'positiveDiff' ? 'sub' : c.map) &&
      arg(i) === x &&
      arg(i, 1) === y &&
      y != null
    )
  }
  let rel = arg(out)
  if (list) {
    if (key == null || arg(out, 1) !== key) fail('view:key')
    if (c.reduce === 'distinct') {
      if (op(rel) !== 'gCount' || arg(rel, 1) !== key) fail('reduce:distinct')
      rel = arg(rel)
    }
  } else {
    const expected = c.group ? 'g' + c.reduce[0].toUpperCase() + c.reduce.slice(1) : c.reduce
    if (op(rel) !== expected) fail('reduce:' + expected)
    const value = arg(rel, c.group ? 2 : 1)
    if (c.group) {
      if (key == null || arg(rel, 1) !== key || arg(out, 1) !== key) fail('group:key')
      if (arg(out, 2) !== (c.reduce === 'count' ? rel : value)) fail('view:value')
    }
    if (c.reduce !== 'count' && !matchesMap(value)) fail('value:' + c.map)
    rel = arg(rel)
  }
  const tests = []
  const walk = (i) => {
    if (['and', 'or'].includes(op(i))) {
      if (op(i) !== c.logic) fail('condition:' + c.logic)
      walk(arg(i))
      walk(arg(i, 1))
    } else tests.push(i)
  }
  if (op(rel) === 'where') {
    walk(arg(rel, 1))
    rel = arg(rel)
  }
  if (op(rel) !== c.write) fail('write:' + c.write)
  else {
    const saved = nodes[rel].slice(2)
    if (all.length !== saved.length || !all.every((i) => saved.includes(i))) fail('write:inputs')
    if (c.write === 'upsert' && saved[0] !== key) fail('write:key')
  }
  if (c.flag) {
    const found = tests.findIndex(
      (i) =>
        flag != null && (c.polarity === 'yes' ? i === flag : op(i) === 'not' && arg(i) === flag)
    )
    if (found < 0) fail('condition:' + c.polarity)
    else tests.splice(found, 1)
  }
  for (const term of c.bound) {
    const found = tests.findIndex(
      (i) =>
        op(i) === term.op &&
        matchesMap(arg(i)) &&
        op(arg(i, 1)) === 'const' &&
        arg(arg(i, 1)) === term.n
    )
    if (found < 0) fail('condition:' + term.op + ' ' + term.n)
    else tests.splice(found, 1)
  }
  if (tests.length) fail('condition:extra')
  if (c.map !== 'x' && !c.bound.length && (list || c.reduce === 'count')) fail('value:unused')
  return issues
}
