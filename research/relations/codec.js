// A slot contains an operator, a small label pointer, a literal number and
// up to six pointers to earlier slots. No user-supplied source expressions.
import { isName } from '../../public/expr.js'

export const size = 16
const maxArgs = 6
export const fields = new Set(['num', 'text', 'date', 'time', 'check'])
const literal = new Set(['num', 'const'])
const signature = new Map()
function define(names, lo, hi = lo) {
  for (const name of names.split(' ')) signature.set(name, [lo, hi])
}
define('num text date time check const literal', 0)
define(
  'global nonnegative not filled minutes clock abs ceil floor round day show edit remove clear acquire release',
  1
)
define(
  'add sub mul div min max eq ne gt ge lt le and or elapsed shift weekdays offset where list sum mean high low gCount top bottom guard',
  2
)
define('if align series sign explode', 3)
define('case', 5)
define('append upsert register', 1, maxArgs)
define('appendTo', 3, maxArgs)
define('replace', 4)
define('mirror', 5)
define('count', 1)
define('share', 2, 3)
define('gSum gMean gHigh gLow', 3, maxArgs)
define('table', 2, maxArgs)
define('rank', 2, 3)
define('joinSum transfer', 4)
define('missing', 5)
const codes = [...signature.keys()]
// This order is part of format 1. A change needs a new version.
export const vocabulary = Object.freeze(['PAD', ...codes])
const width = 3 + maxArgs
const blank = () => Array(width).fill(0)
export function check(ok, reason = 'invalid relation') {
  if (!ok) throw new SyntaxError(reason)
}
function caption(s) {
  check(
    typeof s === 'string' &&
      s.length <= 48 &&
      s === s.trim() &&
      /^[\p{L}\p{N} %·()_+./-]*$/u.test(s) &&
      !/\bif\b/.test(s),
    'invalid caption'
  )
  return s
}
function value(x) {
  check(Number.isFinite(x) && Math.abs(x) <= 1e12 && !/[eE]/.test(String(x)), 'invalid literal')
  return x
}
export function encode(title, slots) {
  check(
    caption(title) && Array.isArray(slots) && slots.length > 0 && slots.length <= size,
    'slot budget'
  )
  const labels = ['']
  const rows = Array.from({ length: size }, blank)
  for (const [i, slot] of slots.entries()) {
    check(Array.isArray(slot) && slot.length >= 2 && slot.length <= maxArgs + 2)
    const [op, label, ...args] = slot
    check(signature.has(op), 'unknown operator')
    const [lo, hi] = signature.get(op)
    caption(label)
    if (fields.has(op)) check(isName(label) && !label.startsWith('_'), 'invalid field')
    if (op === 'literal') check(label, 'empty literal')
    if (!labels.includes(label)) labels.push(label)
    const row = rows[i]
    row[0] = vocabulary.indexOf(op)
    row[1] = labels.indexOf(label)
    if (literal.has(op)) {
      check(args.length === 1, 'literal required')
      row[2] = value(args[0])
    } else {
      check(args.length >= lo && args.length <= hi, 'arity ' + op)
      for (const [j, k] of args.entries()) {
        check(Number.isInteger(k) && k >= 0 && k < i, 'forward or dangling reference')
        row[j + 3] = k + 1
      }
    }
  }
  return { version: 1, title, labels, rows }
}
export function decode(p) {
  check(
    p?.version === 1 &&
      Array.isArray(p.labels) &&
      p.labels.length >= 1 &&
      p.labels.length <= size + 1 &&
      Array.isArray(p.rows) &&
      p.rows.length === size,
    'wrong shape'
  )
  for (const name of p.labels) caption(name)
  const slots = []
  for (const row of p.rows) {
    check(Array.isArray(row) && row.length === width && row.every(Number.isFinite), 'bad row')
    const [id, word, n, ...ptrs] = row
    check(
      Number.isInteger(id) &&
        id >= 0 &&
        id < vocabulary.length &&
        Number.isInteger(word) &&
        word >= 0 &&
        word < p.labels.length
    )
    if (!id) continue
    const op = vocabulary[id]
    slots.push([
      op,
      p.labels[word],
      ...(literal.has(op) ? [n] : ptrs.filter(Boolean).map((k) => k - 1)),
    ])
  }
  // Round-trip equality rejects gaps, padding used as data, noncanonical
  // dictionaries, hidden operands and non-integer/cyclic pointers.
  const canonical = encode(p.title, slots)
  check(
    JSON.stringify([canonical.labels, canonical.rows]) === JSON.stringify([p.labels, p.rows]),
    'not canonical'
  )
  return slots
}
