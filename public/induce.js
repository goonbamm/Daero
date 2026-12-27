import { isName, expression, limit } from './expr.js'
import { number, numeral, englishQuantity } from './numbers.js'

// Programming by example. Search small arithmetic expression trees whose
// *values*, not their names, fit every example. Fit the final scale and bias
// on two distinct points and require at least one further point of evidence.
// A shortest match is a hypothesis, never a claim about the hidden function.
const eq = (x, y) => Number.isFinite(x) && Math.abs(x - y) <= 1e-9 * Math.max(1, Math.abs(y))
function ratio(x) {
  for (let q = 1; q <= 100; q++) {
    const n = Math.round(x * q)
    if (Math.abs(n) <= 1e6 && eq(n / q, x)) return q === 1 ? String(n) : '(' + n + ' / ' + q + ')'
  }
  return null
}
const operations = [
  ['+', (x, y) => x + y, true],
  ['-', (x, y) => x - y, false],
  ['*', (x, y) => x * y, true],
  ['/', (x, y) => x / y, false],
]
function fit(term, target) {
  const { source, values } = term
  const k = values.findIndex((x) => !eq(x, values[0]))
  if (k === -1) return
  const slope = (target[k] - target[0]) / (values[k] - values[0])
  const intercept = target[0] - slope * values[0]
  if (!slope || !values.every((x, i) => eq(slope * x + intercept, target[i]))) return
  const gain = ratio(slope),
    bias = ratio(Math.abs(intercept))
  if (!gain || !bias || gain === '0') return
  const expression =
    (gain === '1' ? source : gain === '-1' ? '-' + source : source + ' * ' + gain) +
    (bias === '0' ? '' : (intercept < 0 ? ' - ' : ' + ') + bias)
  const weight = (c) => (c.startsWith('(') ? 3 : 1)
  return {
    expression,
    cost: term.cost + (gain === '1' ? 0 : weight(gain)) + (bias === '0' ? 0 : weight(bias)),
  }
}
// Fit an affine combination of up to three features and a constant. A
// rank-deficient sample never gives us permission to choose missing weights.
// The system has at most four columns and sixteen rows.
function linear(names, rows, values, sparse = false) {
  const width = names.length + 1
  const matrix = rows.map((r, i) => [...r, 1, values[i]])
  if (matrix.length <= width) return
  for (let k = 0; k < width; k++) {
    let pivot = k
    for (let j = k + 1; j < matrix.length; j++)
      if (Math.abs(matrix[j][k]) > Math.abs(matrix[pivot][k])) pivot = j
    const scale = matrix[pivot][k]
    if (Math.abs(scale) < 1e-9) return
    ;[matrix[k], matrix[pivot]] = [matrix[pivot], matrix[k]]
    for (let i = k; i <= width; i++) matrix[k][i] /= scale
    for (let j = 0; j < matrix.length; j++) {
      if (j === k) continue
      const factor = matrix[j][k]
      for (let i = k; i <= width; i++) matrix[j][i] -= factor * matrix[k][i]
    }
  }
  const coefficients = matrix.slice(0, width).map((row) => row[width])
  if (
    !rows.every((row, i) =>
      eq(
        row.reduce((sum, x, j) => sum + x * coefficients[j], coefficients.at(-1)),
        values[i]
      )
    )
  )
    return
  let out = ''
  for (const [i, x] of coefficients.entries()) {
    const scale = ratio(Math.abs(x))
    if (!scale || (!sparse && scale === '0' && names[i])) return
    if (scale === '0') continue
    const sign = x < 0 ? (out ? ' - ' : '-') : out ? ' + ' : ''
    out += sign + (names[i] ? names[i] + (scale === '1' ? '' : ' * ' + scale) : scale)
  }
  return out || '0'
}

// Identify an affine update from a trajectory alone. Each output reads the
// same PREVIOUS vector. All coordinates require a unique fit, plus at least
// one redundant observation. No extrapolation from collinear evidence.
export function inferEvolution(names, frames, extra = []) {
  const validPoint = (row) =>
    Array.isArray(row) &&
    row.length === names.length &&
    Array.from(row).every((n) => Number.isFinite(n) && Math.abs(n) <= 1e6)
  if (
    !Array.isArray(names) ||
    names.length < 2 ||
    names.length > 3 ||
    !Array.from(names).every((n) => typeof n === 'string' && isName(n)) ||
    new Set(names).size !== names.length ||
    !Array.isArray(frames) ||
    frames.length < names.length + 3 ||
    frames.length > 17 ||
    !Array.from(frames).every(validPoint) ||
    !Array.isArray(extra) ||
    extra.length > 4 ||
    !Array.from(extra).every(
      (pair) =>
        Array.isArray(pair) && pair.length === 2 && validPoint(pair[0]) && validPoint(pair[1])
    )
  )
    return null
  const before = [...frames.slice(0, -1), ...extra.map((p) => p[0])]
  const after = [...frames.slice(1), ...extra.map((p) => p[1])]
  if (new Set(before.map((r) => r.join(','))).size < names.length + 2) return null
  const rules = []
  for (let j = 0; j < names.length; j++) {
    const target = after.map((r) => r[j])
    const rule = linear(names, before, target, true)
    if (!rule) return null
    try {
      const f = expression(rule, new Set(names))
      if (
        !before.every((row, i) =>
          eq(f({ left: limit.work, get: (k) => row[names.indexOf(k)] }), target[i])
        )
      )
        return null
    } catch {
      return null
    }
    rules.push(rule)
  }
  return rules
}

// The difference between the ranks of [1,x] and [1,x,y] distinguishes
// underdetermination from contradictory data. Only the former can be
// resolved by asking for another transition.
function rank(rows) {
  const basis = []
  for (const point of rows) {
    const row = [1, ...point]
    for (const { pivot, vector } of basis) {
      const k = row[pivot]
      for (let j = 0; j < row.length; j++) row[j] -= k * vector[j]
    }
    const pivot = row.findIndex((x) => Math.abs(x) > 1e-8)
    if (pivot !== -1) basis.push({ pivot, vector: row.map((x) => x / row[pivot]) })
  }
  return basis.length
}
function questionFor(action, names, frames, extra) {
  if (extra.length >= 4 || frames.length < names.length + 3) return
  const x = [...frames.slice(0, -1), ...extra.map((p) => p[0])]
  const y = [...frames.slice(1), ...extra.map((p) => p[1])]
  const seen = new Set(x.map((r) => r.join()))
  const width = rank(x)
  if (rank(x.map((row, i) => row.concat(y[i]))) !== width) return
  const deficient = width < names.length + 1
  if (!deficient && seen.size >= names.length + 2) return
  const candidates = [
    names.map(() => 0),
    ...names.map((_, i) => names.map((_, j) => Number(i === j))),
    names.map(() => 1),
  ]
  const values = candidates.find(
    (v) => !seen.has(v.join()) && (!deficient || rank([...x, v]) > width)
  )
  if (values) return { action, names, values }
}

// More expressive hypotheses require more evidence. A plateau needs at
// least two observations at an extreme and three on a nonconstant line.
function extend(names, samples, target) {
  if (names.length > 1)
    return linear(
      names,
      samples.map((row) => row.slice(0, -1)),
      target
    )
  if (samples.length < 5) return
  const x = names[0]
  const curve = linear(
    [x + ' * ' + x, x],
    samples.map(([v]) => [v * v, v]),
    target
  )
  if (curve) return curve
  for (const op of ['min', 'max']) {
    const cap = op === 'min' ? Math.max(...target) : Math.min(...target)
    const points = samples.filter(([, y]) => y !== cap)
    const literal = ratio(cap)
    if (!literal || points.length < 3 || points.length > samples.length - 2) continue
    const base = fit(
      { source: x, values: points.map((pair) => pair[0]), cost: 0 },
      points.map((pair) => pair[1])
    )
    if (base) return op + '(' + literal + ', ' + base.expression + ')'
  }
}
export function inferRule(names, samples) {
  if (
    !Array.isArray(names) ||
    names.length < 1 ||
    names.length > 3 ||
    !names.every((x) => typeof x === 'string' && isName(x)) ||
    new Set(names).size !== names.length ||
    !Array.isArray(samples) ||
    samples.length < Math.max(3, names.length + 2) ||
    samples.length > 16
  )
    return null
  const seen = new Set()
  for (const row of samples) {
    if (
      !Array.isArray(row) ||
      row.length !== names.length + 1 ||
      !Array.from(row).every((v) => Number.isFinite(v) && Math.abs(v) <= 1e6)
    )
      return null
    const key = row.slice(0, -1).join()
    if (seen.has(key)) return null
    seen.add(key)
  }
  const target = samples.map((row) => row.at(-1))
  const vectors = new Set()
  const pool = []
  let best
  function consider(source, values, mask, cost) {
    if (values.some((x) => !Number.isFinite(x) || Math.abs(x) > 1e12)) return
    const key = mask + '|' + values.join(',')
    if (vectors.has(key)) return
    vectors.add(key)
    const term = { source, values, mask, cost }
    pool.push(term)
    if (mask !== (1 << names.length) - 1) return
    const candidate = fit(term, target)
    if (candidate && (!best || candidate.cost < best.cost)) best = candidate
  }
  names.forEach((name, i) =>
    consider(
      name,
      samples.map((row) => row[i]),
      1 << i,
      0
    )
  )
  const leaves = [...pool]
  // At most two binary operators before scale/bias. Each new candidate
  // extends a term by one original input. No unbounded enumerator.
  let start = 0
  for (let depth = 1; depth <= 2; depth++) {
    if (best && best.cost <= depth) break
    const end = pool.length
    for (let i = start; i < end; i++) {
      const a = pool[i]
      for (const b of leaves) {
        for (const [symbol, op, commutes] of operations) {
          if (commutes && depth === 1 && a.source > b.source) continue
          consider(
            '(' + a.source + ' ' + symbol + ' ' + b.source + ')',
            a.values.map((x, j) => op(x, b.values[j])),
            a.mask | b.mask,
            depth
          )
        }
      }
    }
    start = end
  }
  const source = best?.expression ?? extend(names, samples, target)
  if (!source) return null
  // Re-run the emitted expression in the real interpreter. Decimal
  // approximation and simplification must not change any observation.
  try {
    const f = expression(source, new Set(names))
    if (
      samples.every((row) =>
        eq(f({ left: limit.work, get: (key) => row[names.indexOf(key)] }), row.at(-1))
      )
    )
      return source
  } catch {}
  return null
}

const identifier = /^[\p{L}_][\p{L}\p{N}_]{0,19}$/u
const clean = (s) => s.trim().replace(/(?:은|는|을|를|가)$/, '')
function term(raw, fallback) {
  const m = raw
    .trim()
    .match(/^([\p{L}_][\p{L}\p{N}_]*?)?\s*=?\s*(-?\d+(?:\.\d+)?)\s*(?:개|점|원|도|씩)?$/u)
  if (!m) return null
  const name = m[1] ? clean(m[1]) : fallback
  return identifier.test(name) ? [name, Number(m[2])] : null
}
function transition(raw) {
  const ko = raw.match(
    /^(?:예시(?:로)?\s*)?(\S+?)(?:\s*버튼)?(?:을|를)?\s*(?:누르면|누를 때마다|클릭하면)\s*(\S+?)\s+(.+)$/
  )
  if (ko) return { action: ko[1], key: clean(ko[2].replace(/이$/, '')), raw: ko[3] }
  const en = raw.match(
    /^(?:when I )?(?:press|click) (\w+)[,:]?\s*(?:(?:to )?change )?(\w+) (?:from )?(.+)$/i
  )
  if (en) return { action: en[1], key: en[2], raw: en[3] }
}
export function fromExamples(text, title) {
  const moving = transition(text)
  const ko = /[가-힣]/.test(text)
  const rows = (moving?.raw ?? text)
    .replace(
      /\s*(?:으로|로)?\s*(?:바뀌어|바꿔|바뀌게|변해|변경|돼|이다|야|만들어|바뀝니다|계산해)?\s*[.。]?$/,
      ''
    )
    .split(/\s*(?:[,;，]|\s+그리고\s+|\s+and\s+)\s*/i)
  if (rows.length < 2 || rows.length > 16) return null
  const parse = (row) =>
    row.split(/\s*(?:에서|이면|일\s*때|(?<=\d)면|→|->|=>|\s+maps to\s+|\s+to\s+)\s*/i)
  if (!rows.every((r) => parse(r).length === 2)) return null
  const inputNames = []
  let output = ''
  const samples = []
  for (const row of rows) {
    const [left, right] = parse(row)
    const xs = left.split(/\s*(?:&|와\s+|과\s+|\s+및\s+|\s+plus\s+)\s*/i)
    if (inputNames.length && xs.length !== inputNames.length) return null
    const point = []
    for (const [i, x] of xs.entries()) {
      const item = term(x, inputNames[i] ?? moving?.key ?? (ko ? '입력' : 'x') + (i || ''))
      if (!item || (inputNames[i] && item[0] !== inputNames[i])) return null
      inputNames[i] = item[0]
      point.push(item[1])
    }
    const y = term(right, output || moving?.key || (ko ? '결과' : 'Result'))
    if (!y || (output && output !== y[0])) return null
    output = y[0]
    samples.push([...point, y[1]])
  }
  const expression = inferRule(inputNames, samples)
  if (!expression)
    return {
      source: null,
      complete: false,
      unparsed: [ko ? '서로 다른 예시를 더 알려 주세요' : 'Need consistent, distinct examples'],
      needsExamples: ko
        ? '서로 다른 입력과 결과를 같은 순서로 더 알려 주세요. 중복되거나 모순된 예시가 없는지 확인하세요.'
        : 'Give more distinct, consistent input and output pairs.',
    }
  const lines = [
    'app ' + (title || moving?.action || output),
    ...inputNames.map((key, i) => 'num ' + key + ' = ' + samples[0][i]),
  ]
  const caption = (ko ? '예시에서 추정한 식' : 'Inferred from examples') + ' · ' + expression
  lines.push(
    'section ' +
      (caption.length <= 48
        ? caption
        : ko
          ? '예시에서 추정한 식 · 규칙에서 확인하세요'
          : 'Inferred from examples · see rules')
  )
  if (moving) {
    if (inputNames.length !== 1 || output !== inputNames[0]) return null
    lines.push(
      'button ' + moving.action + ' => ' + inputNames[0] + ' = ' + expression,
      'show ' + (ko ? '다음 값' : 'Next') + ' = ' + expression
    )
  } else lines.push('show ' + output + ' = ' + expression)
  return { source: lines.join('\n'), complete: true, unparsed: [], inferred: expression }
}

// A second, non-numeric inference strategy. Compile supplied transitions of
// an arbitrary deterministic automaton. There is no extrapolation here.
// One source state cannot have two destinations on the same action.
export function fromTransitions(text, title, previous = '') {
  if (!/(?:버튼|누르면|누를 때마다|클릭하면|\bpress\b|\bclick\b)/i.test(text)) return null
  const korean = /[가-힣]/.test(text)
  const clauses = text
    .replace(/\s*(?:그리고|그다음)\s+(?=\S+\s*버튼)/g, '. ')
    .split(/\s*[.;。]\s*(?=(?:\S{1,24}\s*버튼|(?:press|click)\b))/i)
  const actions = new Map()
  let key = '',
    initial = '',
    edges = 0,
    words = false,
    conflict = false
  const atom = (raw) => {
    const name = raw.trim().replace(/^"([^"]+)"$/, '$1')
    return /^[\p{L}\p{N}_-]{1,18}$/u.test(name) ? name : null
  }
  for (const part of clauses) {
    const rule = transition(part)
    if (!rule || !isName(rule.key) || !atom(rule.action) || (key && rule.key !== key)) return null
    key = rule.key
    const action = actions.get(rule.action) ?? new Map()
    actions.set(rule.action, action)
    const body = rule.raw
      .replace(
        /\s*(?:으로|로)?\s*(?:바뀌어|바꿔|바뀌게|변해|바뀝니다|변경|이동해|이동|이동하|돼|전환해)\s*[.。]?$/,
        ''
      )
      .replace(/[.。]$/, '')
    for (const item of body.split(/\s*(?:[,;，]|\s+그리고\s+|\s+and\s+)\s*/i)) {
      const pair = item.split(/\s*(?:에서|→|->|=>|\s+to\s+)\s*/i)
      if (pair.length !== 2) return null
      const [a, b] = pair.map(atom)
      if (!a || !b) return null
      if (!initial) initial = a
      if (!/^-?\d+$/.test(a) || !/^-?\d+$/.test(b)) words = true
      if (action.has(a) && action.get(a) !== b) conflict = true
      action.set(a, b)
      edges++
    }
  }
  if (!words || edges < 2) return null
  if (conflict || edges > 18 || actions.size > 8)
    return {
      source: null,
      complete: false,
      unparsed: [
        korean
          ? '같은 버튼과 상태에 도착점 하나만 지정해 주세요.'
          : 'Give a single destination per state and action.',
      ],
    }
  const caption = korean ? '알려 준 상태 이동' : 'Supplied transitions'
  const reuse =
    !title &&
    previous.includes('\nsection ' + caption + '\n') &&
    previous.includes('\nstate ' + key + ' = "')
  const lines = reuse
    ? previous.split('\n')
    : [
        'app ' + (title || key),
        'state ' + key + ' = ' + JSON.stringify(initial),
        'section ' + caption,
        'show ' + key + ' = ' + key,
      ]
  for (const [button, table] of actions) {
    const from = JSON.stringify([...table.keys()])
    const to = JSON.stringify([...table.values()])
    const prefix = 'button ' + button + ' if '
    const instruction =
      prefix +
      'includes(' +
      from +
      ',' +
      key +
      ') => ' +
      key +
      ' = ' +
      to +
      '[index(' +
      from +
      ',' +
      key +
      ')]'
    const at = lines.findIndex((s) => s.startsWith(prefix))
    if (at === -1) lines.push(instruction)
    else lines[at] = instruction
  }
  return { source: lines.join('\n'), complete: true, unparsed: [] }
}

// "Press Step to change east and north from 2 and 3 to 3 and 5 to ..."
// "도약 버튼을 누르면 가로와 세로가 2와 3 다음 3과 5 다음 ..."
// Keep the first fields usable while hearing examples. No tentative button
// until every supplied row is complete, consistent and independently tested.
const spokenValue = new RegExp('^(?:' + numeral.source + ')$')
function vectorToken(word) {
  if (/^[+-]?\d+(?:\.\d+)?$/.test(word)) return Number(word)
  if (/^[가-힣]+$/.test(word) && spokenValue.test(word)) return number(word)
  if (/^[a-z]+$/i.test(word)) return englishQuantity(word)
}
function vector(text, n) {
  const result = text
    .trim()
    .replace(/(?<!\d)\[(-?\d+)\]/g, '$1')
    .replace(/(?:와|과|하고|\band\b|&|,)/gi, ' ')
    .trim()
    .split(/\s+/)
    .map(vectorToken)
  if (result.length === n && result.every((x) => Number.isFinite(x) && Math.abs(x) <= 1e6))
    return result
}

// Preserve every example in a self-contained, editable request. The
// feedback is an independent before/after pair, never a new step on the path.
export function answerExample(request, question, answer) {
  if (
    typeof request !== 'string' ||
    request.length > 2000 ||
    typeof answer !== 'string' ||
    answer.length > 128 ||
    !Array.isArray(question?.values) ||
    ![2, 3].includes(question.values.length) ||
    !Array.from(question.values).every((x) => Number.isFinite(x) && Math.abs(x) <= 1e6)
  )
    return null
  const out = vector(answer.trim().replace(/[.。]$/, ''), question.values.length)
  if (!out) return null
  const text = request.trim() + '; case ' + question.values.join(' ') + ' => ' + out.join(' ')
  return text.length <= 2000 ? text : null
}
export function fromEvolution(text, title) {
  if (!/(?:와 |과 |하고 | and )/i.test(text)) return null
  const ko = text.match(
    /^(\S{1,20}?)(?:\s*버튼)?(?:을|를)?\s*(?:누르면|누를 때마다|클릭하면)\s*(.{1,70}?)(?:이|가|은|는)\s+(.+)$/
  )
  const en = ko
    ? null
    : text.match(/^(?:press|click) (\w{1,20}) (?:to )?change (.{1,70}?) from (.+)$/i)
  if (!ko && !en) return null
  const [, action, fields, body] = ko ?? en
  if (!identifier.test(action)) return null
  const names = fields.split(/\s*(?:와\s+|과\s+|하고\s+|,\s*|\band\b)\s*/i)
  if (
    names.length < 2 ||
    names.length > 3 ||
    !names.every((n) => identifier.test(n) && isName(n)) ||
    new Set(names).size !== names.length
  )
    return null
  const [seq, ...answers] = body.split(/;\s*case\s+/i)
  if (answers.length > 4) return null
  const extra = answers.map((s) => s.split('=>').map((side) => vector(side, names.length)))
  if (extra.some((pair) => pair.length !== 2 || !pair[0] || !pair[1])) return null
  const raw = seq
    .replace(/[,，.。;]\s*(?=(?:그?다음(?:에)?|그리고|이어서|then|to)\s+)/gi, ' ')
    .replace(/(그?다음(?:에)?|그리고|이어서|then|to)[,，.。;]\s*/gi, '$1 ')
    .replace(/\s*(?:순서)?(?:으로|로)?\s*(?:바뀌어|바뀌게|변해|바꿔|변경|돼|바뀝니다)?[.。]?$/, '')
    .split(/\s*(?:(?:그?다음(?:에)?|그리고|이어서)\s+|,|，|;|→|->|\b(?:then|to)\b)\s*/i)
  if (raw.length > 17) return null
  const frames = []
  for (const row of raw) {
    const point = vector(row, names.length)
    if (!point) break
    frames.push(point)
  }
  if (!frames.length) return null
  const lines = [
    'app ' + (title || action),
    ...names.map((n, i) => 'num ' + n + ' = ' + frames[0][i]),
  ]
  const rules = raw.length === frames.length && inferEvolution(names, frames, extra)
  if (!rules) {
    const need = names.length + 3
    const question =
      raw.length === frames.length ? questionFor(action, names, frames, extra) : undefined
    const start = question?.values.map((v, i) => names[i] + ' ' + v).join(', ')
    const message = question
      ? ko
        ? start +
          '에서 ' +
          action +
          ' 버튼을 누르면 각각 얼마가 되나요? 결과 숫자만 같은 순서로 말하거나 입력하세요.'
        : 'Starting at ' +
          start +
          ', what does ' +
          action +
          ' give? Say or type only the resulting numbers in order.'
      : frames.length < need
        ? ko
          ? '각 단계의 값을 같은 순서로 ' + need + '묶음 이상 알려 주세요.'
          : 'Give at least ' + need + ' groups in the same order.'
        : ko
          ? '각 값이 따로 달라지는 예시와 순서를 확인하세요. 모든 단계를 설명하는 식을 찾지 못했어요.'
          : 'Check the order and vary each input. No unique rule fits all steps.'
    return {
      complete: false,
      source: lines.join('\n'),
      unparsed: [message],
      needsExamples: message,
      question,
    }
  }
  let scratch = '_next'
  while (names.includes(scratch)) scratch += '_'
  const label = ko ? '예시에서 추정한 식' : 'Inferred from examples'
  const inferred = names.map((n, i) => n + ' ← ' + rules[i]).join(' · ')
  const caption = label + ' · ' + inferred
  const assign = names.map((n, i) => n + ' = ' + scratch + '[' + i + ']')
  lines.push(
    'section ' + (caption.length <= 48 ? caption : label),
    'state ' + scratch + ' = []',
    'button ' + action + ' => ' + scratch + ' = [' + rules.join(', ') + ']; ' + assign.join('; '),
    ...names.map((n, i) => 'show ' + (ko ? '다음 ' : 'Next ') + n + ' = ' + rules[i])
  )
  return { source: lines.join('\n'), complete: true, unparsed: [], inferred }
}
