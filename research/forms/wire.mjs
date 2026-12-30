import { arity, ops, hasData } from '../encoding/ir.mjs'
import { short } from './semantic.mjs'
const utf = new TextEncoder(),
  reader = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
const table = ops.map((op) => [op, arity(op), hasData(op)]).concat(short)
const common = [
  'num text date time check choice paragraph state let show meter chart list @len @range @floor @abs @sum @dayNumber @trim @number @ceil @minuteNumber @str @unique @reverse @sort @lower @upper',
  'table grid @map @find @filter @count @by @total @split @append @index @remove @min @max @includes @join @slice @concat @repeat array',
  '@reduce @scan @set @get @slice @swap @replace array',
]
common.forEach((s, i) => s.split(' ').forEach((op) => table.push([op, i + 1, hasData(op)])))
for (const [op, k] of [
  ['fn', 2],
  ['fn', 3],
  ['button', 2],
  ['button', 1],
  ['array', 1],
  ['array', 4],
  ['array', 5],
  ['array', 6],
  ['list', 2],
])
  table.push([op, k, hasData(op)])
const codes = new Map(table.map(([op, n], i) => [op + ':' + n, i]))
const ROW_REF = table.length
function check(b) {
  if (!b) throw Error('Malformed semantic record')
}
check(ROW_REF < 247)
export function write(form, kind, text) {
  const out = [],
    pool = new Map(),
    routines = []
  const byte = (x) => {
    check(Number.isInteger(x) && x >= 0 && x < 256)
    out.push(x)
  }
  const uint = (n) => {
    check(n >= 0 && n < 32768)
    if (n < 128) byte(n)
    else {
      byte(128 + (n & 127))
      byte(n >> 7)
    }
  }
  const alphabet = Array.from(new Set(Array.from(text).filter((c) => c > '~'))).slice(0, 112)
  let slot = 0

  function symbol(v) {
    if (pool.has(v) && pool.get(v) < 63) {
      byte(pool.get(v))
      return
    }
    const first = !pool.has(v)
    if (first) pool.set(v, pool.size)
    if (/^_[vp]\d+$/.test(v) && +v.slice(2) < 32 && String(+v.slice(2)) === v.slice(2)) {
      byte((v[1] === 'p' ? 96 : 64) + Number(v.slice(2)))
      return
    }
    const quoted = v.length >= 2 && v.startsWith('"') && v.endsWith('"')
    const body = quoted ? v.slice(1, -1) : v
    const j = body.length >= 3 ? text.indexOf(body) : -1
    if (j >= 0 && j < 64 && body.length < 128) {
      byte(128 + j)
      byte(body.length + (quoted ? 128 : 0))
      return
    }
    const chars = Array.from(body)
    byte(192 + (quoted ? 32 : 0) + Math.min(chars.length, 31))
    if (chars.length >= 31) uint(chars.length)
    for (const c of chars) {
      const ix = alphabet.indexOf(c),
        u = c.codePointAt(0)
      if (ix >= 0) byte(ix)
      else if (u >= 32 && u < 127) byte(u + 80)
      else if (u >= 44032 && u <= 55203) {
        byte(207 + ((u - 44032) >> 8))
        byte(u & 255)
      } else {
        byte(251)
        const b = utf.encode(c)
        byte(b.length)
        out.push(...b)
      }
      if (ix < 0 && u >= 127 && alphabet.length < 112) alphabet.push(c)
    }
  }
  function tag(op, k) {
    const id = codes.get(op + ':' + k) ?? codes.get(op + ':undefined')
    check(id !== undefined)
    byte(id)
    if (table[id][1] == null) uint(k)
    return table[id][2]
  }
  function put(node) {
    const { op, value } = node,
      children = node.args ?? node.inputs
    if (kind === 'frame') {
      if (op === 'call') {
        const j = routines.findIndex((f) => f.name === value)
        if (j >= 0 && j < 5) {
          check(children.length === routines[j].arity)
          byte(255 - j)
          children.forEach(put)
          return
        }
      }
      if (op === 'ref' && /^_p[0-2]$/.test(value)) {
        byte(250 - Number(value.slice(2)))
        return
      }
      if (
        op === 'table' &&
        children[0].op === 'array' &&
        children[0].args.every((x) => x.op === 'lit')
      ) {
        byte(247)
        symbol(value)
        uint(children[0].args.length)
        children[0].args.forEach((x) => symbol(x.value))
        put(children[1])
        return
      }
    }
    const index = op === 'ref' ? pool.get(value) : undefined
    if (index != null && index < (kind === 'frame' ? 247 : 256) - ROW_REF) {
      byte(index + ROW_REF)
      return
    }
    const has = tag(op, children.length)
    if (kind === 'frame' && ['blank:state', 'state', 'let', 'fn'].includes(op)) {
      check(value === '_v' + slot++)
      pool.set(value, pool.size)
      if (op === 'fn') {
        routines.push({ name: value, arity: children.length - 1 })
        put(children.at(-1))
        return
      }
    } else if (has) symbol(value)
    if (kind === 'frame') children.forEach(put)
    else children.forEach(uint)
  }
  if (kind === 'relation') {
    uint(form.groups.length)
    for (const g of form.groups) {
      const has = tag(g.op, g.columns.length)
      uint(g.values.length)
      if (has) g.values.forEach(symbol)
      g.columns.forEach((c) => c.forEach(uint))
    }
    form.order.forEach(uint)
  } else {
    const records = kind === 'frame' ? form : form.nodes
    uint(records.length)
    records.forEach(put)
  }
  if (kind !== 'frame') {
    uint(form.roots.length)
    form.roots.forEach(uint)
  }
  return Uint8Array.from(out)
}
export function read(bytes, kind, text) {
  check(bytes instanceof Uint8Array && bytes.length <= 65536)
  let i = 0,
    count = 0
  const routines = []
  const byte = () => {
    check(i < bytes.length)
    return bytes[i++]
  }
  const uint = () => {
    const n = byte()
    return n < 128 ? n : n - 128 + byte() * 128
  }
  const many = (n, fn) => {
    check(n <= 8192)
    const a = []
    for (let j = 0; j < n; j++) a.push(fn())
    return a
  }
  const pool = []
  const alphabet = Array.from(new Set(Array.from(text).filter((c) => c > '~'))).slice(0, 112)
  const known = new Set()
  let slot = 0
  function save(v) {
    if (!known.has(v)) {
      known.add(v)
      pool.push(v)
    }
    return v
  }

  function symbol() {
    const code = byte()
    if (code < 64) {
      check(code < pool.length)
      return pool[code]
    }
    if (code < 128) return save((code < 96 ? '_v' : '_p') + (code % 32))
    if (code < 192) {
      const b = byte(),
        j = code - 128,
        n = b & 127
      check(n > 0 && j + n <= text.length)
      const val = text.slice(j, j + n)
      return save(b >= 128 ? '"' + val + '"' : val)
    }
    let n = code % 32
    if (n === 31) n = uint()
    check(n <= 6144 && i + n <= bytes.length)
    let s = ''
    for (let j = 0; j < n; j++) {
      const u = byte()
      if (u < 112) {
        check(u < alphabet.length)
        s += alphabet[u]
      } else if (u < 207) s += String.fromCharCode(u - 80)
      else {
        let c
        if (u === 251) {
          const size = byte()
          check(size <= 4 && size > 0 && i + size <= bytes.length)
          c = reader.decode(bytes.subarray(i, i + size))
          i += size
        } else {
          check(u < 251)
          c = String.fromCodePoint(44032 + (u - 207) * 256 + byte())
        }
        if (c.codePointAt(0) >= 127 && alphabet.length < 112 && !alphabet.includes(c))
          alphabet.push(c)
        s += c
      }
    }
    return save(code >= 224 ? '"' + s + '"' : s)
  }
  function get(depth = 0) {
    check(depth <= 64 && ++count <= 8192)
    const code = byte()
    let op,
      value = '',
      k
    if (kind === 'frame' && code >= 247) {
      if (code === 247) {
        const label = symbol(),
          args = many(uint(), () => ({ op: 'lit', value: symbol(), args: [] }))
        return {
          op: 'table',
          value: label,
          args: [{ op: 'array', value: '', args }, get(depth + 1)],
        }
      }
      if (code <= 250) return { op: 'ref', value: '_p' + (250 - code), args: [] }
      const fn = routines[255 - code]
      check(fn !== undefined)
      return { op: 'call', value: fn.name, args: many(fn.arity, () => get(depth + 1)) }
    }
    if (code >= ROW_REF) {
      op = 'ref'
      value = pool[code - ROW_REF]
      check(value !== undefined)
      k = 0
    } else {
      const d = table[code]
      op = d[0]
      k = d[1] ?? uint()
      if (kind === 'frame' && ['blank:state', 'state', 'let', 'fn'].includes(op)) {
        value = save('_v' + slot++)
        if (op === 'fn') {
          check(k > 0 && k <= 64)
          routines.push({ name: value, arity: k - 1 })
          const args = Array.from({ length: k - 1 }, (_, j) => ({
            op: 'param',
            value: '_p' + j,
            args: [],
          }))
          args.push(get(depth + 1))
          return { op, value, args }
        }
      } else if (d[2]) value = symbol()
    }
    check(k <= bytes.length - i)
    return kind === 'frame'
      ? { op, value, args: many(k, () => get(depth + 1)) }
      : { op, value, inputs: many(k, uint) }
  }
  let result
  if (kind === 'relation') {
    let n = 0
    const groups = many(uint(), () => {
      const code = byte()
      check(code < ROW_REF)
      const [op, arity, data] = table[code],
        k = arity ?? uint(),
        rows = uint()
      check(rows > 0 && (n += rows) <= 8192 && k * rows <= bytes.length - i)
      const values = data ? many(rows, symbol) : Array(rows).fill('')
      return { op, values, columns: many(k, () => many(rows, uint)) }
    })
    result = { groups, order: many(n, uint), roots: many(uint(), uint) }
  } else {
    const records = many(uint(), get)
    result = kind === 'frame' ? records : { nodes: records, roots: many(uint(), uint) }
  }
  check(i === bytes.length)
  return result
}
