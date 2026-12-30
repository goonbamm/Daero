import { arity, hasData, ops, expand } from './ir.mjs'
// Wire formats v1. Prefix instructions or topologically numbered DAG nodes.
// Small literals and common operand counts occupy a single opcode byte.
const common = {
  num: 1,
  text: 1,
  date: 1,
  time: 1,
  check: 1,
  choice: 1,
  paragraph: 1,
  state: 1,
  let: 1,
  show: 1,
  meter: 1,
  chart: 1,
  table: 2,
  '@map': 2,
  '@find': 2,
  '@filter': 2,
  '@by': 2,
  '@total': 2,
  '@scan': 3,
  '@reduce': 3,
  '@count': 2,
  '@len': 1,
  '@range': 1,
  '@split': 2,
  '@append': 2,
  '@set': 3,
  '@get': 3,
  '@includes': 2,
  '@index': 2,
  '@number': 1,
  '@trim': 1,
  '@floor': 1,
  '@abs': 1,
  '@sum': 1,
  '@dayNumber': 1,
}
const atoms = ['""', ...Array.from({ length: 24 }, (_, i) => String(i))]
const REF = ops.length + atoms.length
const utf = new TextEncoder(),
  str = new TextDecoder('utf8', { fatal: true, ignoreBOM: true })
function requireValue(ok) {
  if (!ok) throw Error('Invalid Daero wire data')
}
export function encode(input, dag = false) {
  const out = [68, dag ? 2 : 1],
    pool = new Map()
  function uint(n) {
    requireValue(Number.isInteger(n) && n >= 0 && n < 2097152)
    while (n >= 128) {
      out.push(128 + (n % 128))
      n >>>= 7
    }
    out.push(n)
  }
  function symbol(v) {
    if (pool.has(v)) {
      uint(pool.get(v) + 1)
      return
    }
    pool.set(v, pool.size)
    const bytes = utf.encode(v)
    uint(0)
    uint(bytes.length)
    out.push(...bytes)
  }
  function put(n) {
    const { op, value } = n,
      k = dag ? n.inputs.length : n.args.length
    const literal = op === 'lit' ? atoms.indexOf(value) : -1
    const ref = op === 'ref' ? pool.get(value) : undefined
    if (literal >= 0) out.push(ops.length + literal)
    else if (ref < 256 - REF) out.push(REF + ref)
    else {
      const id = ops.indexOf(op)
      requireValue(id >= 0 && id < 256)
      out.push(id)
      if (hasData(op)) symbol(value)
      if (arity(op) == null && common[op] == null) uint(k)
      else requireValue(k === (arity(op) ?? common[op]))
    }
    if (dag) n.inputs.forEach(uint)
    else n.args.forEach(put)
  }
  if (dag) {
    uint(input.nodes.length)
    input.nodes.forEach(put)
    uint(input.roots.length)
    input.roots.forEach(uint)
  } else {
    uint(input.length)
    input.forEach(put)
  }
  return Uint8Array.from(out)
}
export function decode(bytes) {
  requireValue(
    bytes instanceof Uint8Array &&
      bytes.length <= 65536 &&
      bytes[0] === 68 &&
      [1, 2].includes(bytes[1])
  )
  const dag = bytes[1] === 2,
    pool = []
  let p = 2
  const byte = () => {
    requireValue(p < bytes.length)
    return bytes[p++]
  }
  function uint() {
    let x = 0
    for (let shift = 0; shift < 21; shift += 7) {
      const b = byte()
      x |= (b & 127) << shift
      if (b < 128) return x
    }
    throw Error('Integer overflow')
  }
  function symbol() {
    const i = uint()
    if (i) {
      requireValue(i <= pool.length)
      return pool[i - 1]
    }
    const size = uint()
    requireValue(size <= 6144 && size + p <= bytes.length)
    const v = str.decode(bytes.subarray(p, p + size))
    p += size
    pool.push(v)
    return v
  }
  const many = (n, fn) => {
    requireValue(n <= 8192 && n <= bytes.length - p)
    return Array.from({ length: n }, () => fn())
  }
  function read(depth = 0) {
    requireValue(depth <= 64)
    const id = byte()
    let op,
      value = '',
      k = 0
    if (id >= REF) {
      op = 'ref'
      value = pool[id - REF]
      requireValue(value !== undefined)
    } else if (id >= ops.length) {
      op = 'lit'
      value = atoms[id - ops.length]
    } else {
      op = ops[id]
      if (hasData(op)) value = symbol()
      k = arity(op) ?? common[op] ?? uint()
    }
    return dag
      ? { op, value, inputs: many(k, uint) }
      : { op, value, args: many(k, () => read(depth + 1)) }
  }
  const data = many(uint(), read)
  const tree = dag ? expand({ nodes: data, roots: many(uint(), uint) }) : data
  requireValue(p === bytes.length && tree.length <= 80)
  return tree
}
