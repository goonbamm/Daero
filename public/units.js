// Quantities are nodes, "B per A" observations are directed edges. Find
// the unique path using every rate, multiplying forward and dividing in
// reverse. Unit names are local to one utterance, with no vocabulary limit.
import { number, englishQuantity, numeral } from './numbers.js'
import { isName } from './expr.js'

export function path(edges, to, from) {
  const neighbors = new Map()
  for (const { a, b } of edges) {
    if (!a || !b || a === b) return null
    for (const key of [a, b]) neighbors.set(key, (neighbors.get(key) ?? 0) + 1)
  }
  const ends = [...neighbors].filter(([, degree]) => degree === 1).map(([k]) => k)
  if (ends.length !== 2 || neighbors.size !== edges.length + 1) return null
  if ((to && !ends.includes(to)) || (from && !ends.includes(from)) || (from && from === to))
    return null
  const start = from ?? ends.find((k) => k !== to) ?? ends[0]
  let current = start
  const unused = new Set(edges),
    steps = []
  while (unused.size) {
    const e = [...unused].find(({ a, b }) => current === a || current === b)
    if (!e) return null
    unused.delete(e)
    const reverse = current === e.b
    current = reverse ? e.a : e.b
    steps.push({ key: current, reverse, edge: e })
  }
  if (to && current !== to) return null
  return { start, steps }
}

export function rates({ edges, to, from, quantity, ko, rounding, bindings, base }) {
  if ((!edges.length && !base) || edges.length > 8) return null
  const route = edges.length
    ? path(edges, to, from)
    : from === to
      ? { start: from, steps: [] }
      : null
  if (!route) return null
  const lines = [],
    conditions = []
  const tr = (a, b) => (ko ? a : b)
  const names = new Set()
  function field(key, value, fallback = 1) {
    if (!isName(key) || names.has(key)) throw new RangeError('Invalid or duplicate unit')
    names.add(key)
    if (value != null) bindings.add(key)
    lines.push('num ' + key + ' = ' + (value ?? fallback))
  }
  if (base) {
    if (base.note) lines.push('section ' + base.note)
    for (const { label, value, suggested } of base.inputs) {
      field(label, value, suggested)
      conditions.push(label + '>0')
    }
    conditions.push(...base.checks)
  } else {
    field(route.start, quantity)
    conditions.push(route.start + '>=0')
  }
  for (const { edge: e } of route.steps) {
    if (e.value != null && (!Number.isFinite(e.value) || e.value <= 0)) return null
    field(e.label, e.value, e.suggested)
    conditions.push(e.label + '>0')
  }
  const ok = conditions.join(' && ')
  lines.push('let _possible = ' + ok)
  function output(key, result) {
    if (!isName(key) || names.has(key)) throw new RangeError('Duplicate unit')
    names.add(key)
    lines.push('let ' + key + ' = _possible ? ' + result + ' : 0')
    lines.push('show ' + key + ' = _possible ? round(' + key + ',8) : "—"')
  }
  let expr = route.start
  if (base) output(expr, base.formula)
  for (const [i, { edge: e, key, reverse }] of route.steps.entries()) {
    const last = i === edges.length - 1
    expr += (reverse ? '/' : '*') + e.label
    const result = last && rounding ? rounding + '(' + expr + ')' : expr
    output(key, result)
    expr = key
  }
  lines.push(
    'alert !_possible => "' +
      (base
        ? base.checks.length
          ? tr(
              '치수와 단위당 값은 양수로, 각도는 360도 이내로 입력하세요',
              'Use positive dimensions and rates. Angles must be ≤360°'
            )
          : tr('치수와 단위당 값은 양수로 입력하세요', 'Use positive dimensions and rates')
        : tr(
            '수량은 0 이상, 단위당 값은 0보다 크게 입력하세요',
            'Use nonnegative amounts and positive rates'
          )) +
      '"'
  )
  return lines
}

const english =
  '(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand)'
const cardinal = '(?:\\d+(?:\\.\\d+)?|' + english + '(?:[ -]' + english + '){0,4})'
const token = '[a-zA-Z]{1,18}'
const koToken = '[가-힣]{1,14}'
const koValue = '(?:\\d+(?:\\.\\d+)?(?:[만천백십](?!당))?|일곱|' + numeral.source + ')'
const enRate = new RegExp(
  '\\b(' + cardinal + ')\\s+(' + token + ')\\s+(?:per|for each|to (?:the|a))\\s+(' + token + ')\\b',
  'ig'
)
const koRate = new RegExp(
  '(?:^|[\\s,，])(' + koToken + ')당\\s*(' + koValue + ')\\s*(' + koToken + ')',
  'gu'
)
const enGiven = new RegExp('\\b(' + cardinal + ')\\s+(' + token + ')\\b', 'ig')
const koGiven = new RegExp('(?:^|[\\s,，])(' + koValue + ')\\s*(' + koToken + ')', 'gu')
const amount = (v) => (/[a-zA-Z]/.test(v) ? englishQuantity(v) : number(v))
const singular = (n) =>
  n
    .toLowerCase()
    .replace(/ies$/, 'y')
    .replace(/(?<=ch|sh|x|ss)es$/, '')
    .replace(/(?<=[a-rt-z])s$/, '')
const unit = (n, known) =>
  known?.has(n)
    ? n
    : n?.replace(
        /(?:이라면|이라서|이라고|이라|이고|이면|이야|씩은|씩|이다|인데|만큼|까지|인지|인가요|일까|이고요|일지|이나|나요|으로|을|를|에|가|은|는|야|의|와|과|씩이야|씩이고|에요|예요|로|이)$/,
        ''
      ) || n

export function unitFacts(text, ko, bindings) {
  const edges = [],
    units = new Set()
  function add(a, b, value) {
    if (!Number.isFinite(value) || value <= 0 || value > 1e9) throw new RangeError('Invalid rate')
    const label = ko ? a + '당_' + b : b + 'Per' + a[0].toUpperCase() + a.slice(1)
    edges.push({ a, b, value, label })
    units.add(a)
    units.add(b)
    return ' '
  }
  const normalized = text.replace(/(?<=\d),(?=\d{3}(?:\D|$))/g, '')
  if (/[-–−]\s*\d|(?:^|\s)[-–−]\s*[a-z가-힣]/i.test(normalized)) return null
  const bases = ko ? new Set(Array.from(normalized.matchAll(koRate), (m) => m[1])) : null
  const rest = ko
    ? normalized.replace(koRate, (_, a, n, b) => add(a, unit(b, bases), amount(n)))
    : normalized.replace(enRate, (_, n, b, a) => add(singular(a), singular(b), amount(n)))
  // A single ambiguous unit price or time expression normally belongs to
  // a richer goal. Reserve this interpreter for chains or explicit queries.
  if (!edges.length || edges.length > 8) return null
  let from, quantity
  for (const [, raw, name] of rest.matchAll(ko ? koGiven : enGiven)) {
    const key = ko ? unit(name, units) : singular(name)
    if (!units.has(key) && ko && !/\d/.test(raw)) continue
    if (from || !units.has(key)) return null
    from = key
    quantity = amount(raw)
    if (!Number.isFinite(quantity) || quantity > 1e9) return null
  }
  const asked = ko
    ? rest.match(/몇\s*([가-힣]{1,14})/u)?.[1]
    : rest.match(/\bhow (?:many|much)\s+([a-zA-Z]+)/i)?.[1]
  const to = asked && (ko ? unit(asked, units) : singular(asked))
  if (!to && !from) return null
  if (edges.length === 1 && !to) return null
  // Every explicit digit must be part of a recognized rate or source.
  if (/\d|%|[$₩€£]/.test(rest.replace(ko ? koGiven : enGiven, ' '))) return null
  const rounding = /필요|사야|올림|\bneed|round up\b/i.test(text)
    ? 'ceil'
    : /완전한|내림|\bcomplete|round down\b/i.test(text)
      ? 'floor'
      : null
  const lines = rates({ edges, ko, to, from, quantity, rounding, bindings })
  if (!lines) return null
  return { lines, cues: edges.map((e) => e.a + '→' + e.b) }
}
