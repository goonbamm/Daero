// A closed expression language. Source is tokenized once, never passed to a
// JavaScript evaluator. Values are scalars or small trees of dense arrays.
// Host objects, property names, recursion and callable user values do not exist.
export const limit = { count: 256, text: 512, work: 40000 }

function requireValue(ok) {
  if (!ok) throw new RangeError('Invalid value or operation limit')
}
export function charge(vm, n = 1) {
  vm.left -= n
  requireValue(vm.left >= 0)
}
export function numeric(x) {
  requireValue(Number.isFinite(x) && Math.abs(x) <= 1e12)
  return x
}
function integer(n) {
  requireValue(Number.isSafeInteger(n))
  return n
}
function string(s) {
  requireValue(typeof s === 'string' && s.length <= limit.text)
  return s
}
function array(a) {
  requireValue(Array.isArray(a) && a.length <= limit.count)
  return a
}
function sequence(a) {
  return typeof a === 'string' ? string(a) : array(a)
}

// Charge for expanded size as well as operations. Even repeated references
// count in full, so nested repeat/map cannot create an exponential output.
export function checked(x, vm, depth = 0) {
  charge(vm)
  if (Array.isArray(x)) {
    requireValue(depth < 4)
    for (const v of array(x)) checked(v, vm, depth + 1)
  } else if (typeof x === 'string') {
    charge(vm, Math.ceil(x.length / 8))
    string(x)
  } else if (typeof x !== 'boolean') numeric(x)
  return x
}
function display(x) {
  requireValue(!Array.isArray(x))
  return String(x)
}

export function binary(op, a, b) {
  if (op === '==' || op === '===') return a === b
  if (op === '!=' || op === '!==') return a !== b
  if (op === '+' && (typeof a === 'string' || typeof b === 'string'))
    return string(display(a) + display(b))
  if (op === '+' && Array.isArray(a)) return array(a.concat(array(b)))
  numeric(a)
  numeric(b)
  switch (op) {
    case '+':
      return numeric(a + b)
    case '-':
      return numeric(a - b)
    case '*':
      return numeric(a * b)
    case '/':
      return numeric(a / b)
    case '%':
      return numeric(a % b)
    case '**':
      return numeric(a ** b)
    case '>':
      return a > b
    case '<':
      return a < b
    case '>=':
      return a >= b
    case '<=':
      return a <= b
    default:
      throw new SyntaxError('Unknown operator')
  }
}

function index(a, i) {
  requireValue(integer(i) >= 0 && i < array(a).length)
  return i
}
function size(n) {
  requireValue(integer(n) >= 0 && n <= limit.count)
  return n
}
function numbers(a) {
  return array(a).map(numeric)
}
function combine(a, separator) {
  let result = ''
  for (const [i, v] of array(a).entries())
    result = string(result + (i ? string(separator) : '') + display(v))
  return result
}
// Gregorian ordinal, 0001-01-01 = 1. No wall clock, UTC conversion or
// daylight-saving boundary can change a user's calendar day.
const beforeMonth = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334, 365]
export function dayNumber(value) {
  requireValue(/^\d{4}-\d\d-\d\d$/.test(string(value)))
  const [y, m, d] = value.split('-').map(Number)
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)
  const offset = (months) => beforeMonth[months] + (months >= 2 && leap ? 1 : 0)
  requireValue(y > 0 && m >= 1 && m <= 12 && d > 0 && d <= offset(m) - offset(m - 1))
  const years = y - 1
  return (
    years * 365 +
    Math.floor(years / 4) -
    Math.floor(years / 100) +
    Math.floor(years / 400) +
    offset(m - 1) +
    d
  )
}
export function minuteNumber(value) {
  requireValue(/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(string(value)))
  return Number(value.slice(0, 2)) * 60 + Number(value.slice(3))
}
const functions = new Map()
// Fixed arity except where the range is explicit.
function add(name, fn, min = fn.length, max = min) {
  functions.set(name, { fn, min, max })
}
add('dayNumber', dayNumber)
// Exact inverse at UTC midnight. No clock read, locale or local timezone.
// Date.UTC would reinterpret years 1–99, so offset from the Unix epoch.
const unixDay = dayNumber('1970-01-01')
const finalDay = dayNumber('9999-12-31')
add('dateText', (day) => {
  requireValue(integer(day) >= 1 && day <= finalDay)
  return new Date((day - unixDay) * 86400000).toISOString().slice(0, 10)
})
add('minuteNumber', minuteNumber)
add('clockText', (n) => {
  // The caller can show floor(n / 1440) separately for a day offset.
  const minute = ((integer(numeric(n)) % 1440) + 1440) % 1440
  const pad = (x) => String(x).padStart(2, '0')
  return pad(Math.floor(minute / 60)) + ':' + pad(minute % 60)
})
for (const name of ['floor', 'ceil', 'abs', 'sqrt', 'sin', 'cos', 'tan', 'log', 'exp'])
  add(name, (x) => Math[name](numeric(x)))
add('pow', (x, y) => numeric(x) ** numeric(y))
add(
  'round',
  (x, d = 0) => {
    requireValue(integer(d) >= 0 && d <= 8)
    return Math.round(numeric(x) * 10 ** d) / 10 ** d
  },
  1,
  2
)
add('fixed', (x, d) => {
  requireValue(integer(d) >= 0 && d <= 8)
  return numeric(x).toFixed(d)
})
for (const name of ['min', 'max'])
  add(
    name,
    (...args) =>
      Math[name](...numbers(args.length === 1 && Array.isArray(args[0]) ? args[0] : args)),
    1,
    16
  )
add('clamp', (x, lo, hi) => Math.min(numeric(hi), Math.max(numeric(lo), numeric(x))))
add('sum', (a) => numbers(a).reduce((x, y) => x + y, 0))
// Stable grouping in one bounded pass, with primitive keys only. Makes it
// possible to total user-chosen categories without predicting them in advance.
add('sumBy', (values, keys) => {
  requireValue(array(values).length === array(keys).length)
  const totals = new Map()
  for (const [i, key] of keys.entries()) {
    const name = string(key)
    totals.set(name, numeric((totals.get(name) ?? 0) + numeric(values[i])))
  }
  return [...totals]
})
// Group tuples by a prefix of scalar columns. Structural keys keep
// ["a/b","c"] and ["a","b/c"] distinct. Only numbers, booleans and
// strings reach JSON.stringify. Rows never act as property paths.
add('groupBy', (rows, width) => {
  requireValue(integer(width) > 0 && width <= 8)
  const groups = new Map()
  for (const row of array(rows)) {
    requireValue(array(row).length >= width)
    const tuple = row.slice(0, width)
    requireValue(tuple.every((value) => !Array.isArray(value)))
    const key = JSON.stringify(tuple)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(row)
  }
  return [...groups.values()]
})
add('orderBy', (rows, column, descending) => {
  requireValue(integer(column) >= 0 && column < limit.count && typeof descending === 'boolean')
  for (const row of array(rows)) numeric(array(row)[column])
  return [...rows].sort((a, b) => (descending ? b[column] - a[column] : a[column] - b[column]))
})
add('mean', (a) => (array(a).length ? numbers(a).reduce((x, y) => x + y, 0) / a.length : 0))
add('len', (x) => sequence(x).length)
add('str', display)
add('number', (x) => Number(display(x)))
add('upper', (s) => string(s).toUpperCase())
add('lower', (s) => string(s).toLowerCase())
add('trim', (s) => string(s).trim())
add('includes', (a, v) => (typeof a === 'string' ? a.includes(string(v)) : array(a).includes(v)))
add('index', (a, v) => array(a).indexOf(v))
add('split', (s, sep) => string(s).split(string(sep)))
add('join', (a, sep = ', ') => combine(a, sep), 1, 2)
add('slice', (a, b, c) => sequence(a).slice(integer(b), c === undefined ? c : integer(c)), 2, 3)
add('range', (n) => Array.from({ length: size(n) }, (_, i) => i))
add('repeat', (x, n) => Array(size(n)).fill(x))
add('append', (a, v) => [...array(a), v])
add('concat', (a, b) => array(a).concat(array(b)))
add('remove', (a, i) => {
  const b = [...array(a)]
  b.splice(index(a, i), 1)
  return b
})
add('set', (a, i, v) => {
  const b = [...array(a)]
  b[index(a, i)] = v
  return b
})
add('reverse', (a) => [...array(a)].reverse())
add('unique', (a) => [...new Set(array(a))])
add('sort', (a) =>
  [...array(a)].sort((x, y) =>
    typeof x === 'number' && typeof y === 'number' ? x - y : display(x).localeCompare(display(y))
  )
)
add('random', () => Math.random())
add('pick', (a) => {
  requireValue(array(a).length > 0)
  return a[Math.floor(Math.random() * a.length)]
})
add('shuffle', (a) => {
  const b = [...array(a)]
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[b[i], b[j]] = [b[j], b[i]]
  }
  return b
})
add('pad', (value, n) => display(value).padStart(size(n), '0'))
add('replace', (s, a, b) => {
  const parts = string(s).split(string(a))
  requireValue((parts.length - 1) * string(b).length <= limit.text)
  return parts.join(b)
})
add(
  'isnum',
  (v) =>
    typeof v === 'number' ||
    (typeof v === 'string' &&
      v.trim() !== '' &&
      Number.isFinite(Number(v)) &&
      Math.abs(Number(v)) <= 1e12)
)
add('code', (s) => string(s).codePointAt(0))
add('char', (n) => String.fromCodePoint(integer(n)))
add('compare', (a, b) => display(a).localeCompare(display(b), 'ko'))
add('get', (a, k, fallback) => sequence(a).at(integer(k)) ?? fallback)
add('swap', (a, i, j) => {
  const out = [...array(a)]
  const x = index(a, i),
    y = index(a, j)
  out[x] = a[y]
  out[y] = a[x]
  return out
})
const loops = new Set(['map', 'filter', 'count', 'find', 'reduce', 'scan', 'by', 'total'])
const random = new Set(['random', 'pick', 'shuffle'])
const reserved = new Set([
  'it',
  'i',
  'acc',
  'row',
  'col',
  'px',
  'py',
  'true',
  'false',
  'pi',
  'if',
  'constructor',
  'prototype',
  '__proto__',
])
export const isName = (s) => /^[\p{L}_][\p{L}\p{N}_]{0,31}$/u.test(s) && !reserved.has(s)

const binding = new Map([
  ['||', 1],
  ['&&', 2],
  ['==', 3],
  ['!=', 3],
  ['===', 3],
  ['!==', 3],
  ['<', 4],
  ['<=', 4],
  ['>', 4],
  ['>=', 4],
  ['+', 5],
  ['-', 5],
  ['*', 6],
  ['/', 6],
  ['%', 6],
  ['**', 7],
])
const token =
  /\s+|\d+(?:\.\d+)?|\.\d+|"([^"\\\r\n]|\\.)*"|'([^'\\\r\n]|\\.)*'|[\p{L}_][\p{L}\p{N}_]*|===|!==|==|!=|>=|<=|&&|\|\||\*\*|[-+*/%()<>,!?[\]:]/uy

function fail() {
  throw new SyntaxError('Invalid expression')
}
export function expression(source, names, { locals = [], action = false } = {}) {
  const tokens = []
  for (let at = 0; at < source.length; ) {
    token.lastIndex = at
    const m = token.exec(source)
    if (!m || tokens.length >= 192) fail()
    at = token.lastIndex
    if (m[0].trim()) tokens.push(m[0])
  }
  let pos = 0
  const take = (t) => {
    if (tokens[pos] !== t) return false
    pos++
    return true
  }
  const must = (t) => {
    if (!take(t)) fail()
  }
  const allowed = new Set(locals)
  function parse(min = 0, depth = 0, scope = allowed) {
    if (depth > 24) fail()
    const sub = (precedence = 0, env = scope) => parse(precedence, depth + 1, env)
    const word = tokens[pos++]
    if (!word) fail()
    let read
    if (word === '(') {
      read = sub()
      must(')')
    } else if (word === '[') {
      const values = []
      if (!take(']')) {
        do {
          values.push(sub())
        } while (take(','))
        must(']')
      }
      read = (vm, s) =>
        checked(
          values.map((v) => v(vm, s)),
          vm
        )
    } else if (word === '!' || word === '-' || word === '+') {
      const v = sub(8)
      read = (vm, s) => (word === '!' ? !v(vm, s) : numeric(v(vm, s)) * (word === '-' ? -1 : 1))
    } else if (/^['"]/.test(word)) {
      const v = string(
        JSON.parse(
          word[0] === '"'
            ? word
            : '"' + word.slice(1, -1).replaceAll("\\'", "'").replaceAll('"', '\\"') + '"'
        )
      )
      read = () => v
    } else if (/^[\d.]/.test(word)) {
      const v = numeric(Number(word))
      read = () => v
    } else if (word === 'true' || word === 'false' || word === 'pi') {
      const v = word === 'pi' ? Math.PI : word === 'true'
      read = () => v
    } else if (take('(')) {
      if (loops.has(word)) {
        const data = sub()
        must(',')
        const start = word === 'reduce' || word === 'scan' ? sub() : null
        if (start) must(',')
        const body = sub(0, new Set([...scope, 'it', 'i', ...(start ? ['acc'] : [])]))
        must(')')
        read = (vm, s) => {
          const list = array(data(vm, s))
          let acc = start?.(vm, s)
          const out = []
          for (let i = 0; i < list.length; i++) {
            charge(vm)
            const it = list[i]
            const val = body(vm, { ...s, it, i, ...(start ? { acc } : {}) })
            if (start) {
              acc = checked(val, vm)
              if (word === 'scan') out.push(acc)
            } else if (word === 'by') {
              requireValue(typeof val === 'string' || typeof val === 'number')
              out.push([val, it])
            } else if (word === 'total') out.push(numeric(val))
            else if (word === 'map') out.push(val)
            else if (word === 'find' && val) return i
            else if (val) out.push(it)
          }
          if (word === 'by')
            return out
              .sort(([a], [b]) =>
                typeof a === 'number' && typeof b === 'number'
                  ? a - b
                  : display(a).localeCompare(display(b), 'ko')
              )
              .map((x) => x[1])
          if (word === 'total') return numeric(out.reduce((a, b) => a + b, 0))
          if (word === 'reduce') return acc
          if (word === 'count') return out.length
          if (word === 'find') return -1
          return checked(out, vm)
        }
      } else {
        const f = functions.get(word) ?? names.routines?.get(word)
        if (!f || (random.has(word) && !action)) fail()
        const args = []
        if (!take(')')) {
          do {
            args.push(sub())
          } while (take(','))
          must(')')
        }
        if (args.length < f.min || args.length > f.max) fail()
        read = (vm, s) => {
          const values = args.map((a) => a(vm, s))
          for (const v of values) if (Array.isArray(v)) charge(vm, v.length)
          return checked(
            f.run
              ? f.run(vm, Object.fromEntries(f.params.map((k, i) => [k, values[i]])))
              : f.fn(...values),
            vm
          )
        }
      }
    } else if (scope.has(word)) {
      read = (_, s) => s[word]
    } else if (names.has(word)) {
      read = (vm) => vm.get(word)
    } else fail()

    while (true) {
      const left = read
      if (take('[')) {
        const idx = sub()
        must(']')
        read = (vm, s) => sequence(left(vm, s)).at(integer(idx(vm, s))) ?? ''
        continue
      }
      const op = tokens[pos],
        level = binding.get(op)
      if (!level || level < min) break
      pos++
      const right = sub(level + (op === '**' ? 0 : 1))
      if (op === '&&') read = (vm, s) => left(vm, s) && right(vm, s)
      else if (op === '||') read = (vm, s) => left(vm, s) || right(vm, s)
      else read = (vm, s) => binary(op, left(vm, s), right(vm, s))
    }
    if (min === 0 && take('?')) {
      const cond = read,
        yes = sub()
      must(':')
      const no = sub()
      read = (vm, s) => (cond(vm, s) ? yes(vm, s) : no(vm, s))
    }
    return (vm, s) => {
      charge(vm)
      return read(vm, s)
    }
  }
  const result = parse()
  if (pos !== tokens.length) fail()
  return result
}

// Functions capture only earlier declarations. Calls share the evaluator budget.
// Resolve the body before registration to rule out self and mutual recursion.
export function defineRoutine(names, name, params, body) {
  const routines = (names.routines ??= new Map())
  if (
    !isName(name) ||
    routines.has(name) ||
    functions.has(name) ||
    loops.has(name) ||
    params.length > 12 ||
    !params.every(isName) ||
    new Set(params).size !== params.length
  )
    fail()
  const run = expression(body, names, { locals: params })
  routines.set(name, { run, params, min: params.length, max: params.length })
}
