import { expression, isName } from './expr.js'
import { isProgram } from './program.js'

// The planner writes data and relationships. This compiler owns event IDs,
// validation, row provenance and UI construction. There is no application ID.
const metricNames = new Map(
  Object.entries({
    count: '횟수',
    repeats: '첫 회 이후 반복 횟수',
    cover: '서로 다른',
    sum: '합계',
    mean: '평균',
    min: '최소',
    max: '최대',
    delta: '직전과 차이',
    earliest: '가장 이른',
    latest: '가장 늦은',
  })
)
const nameOf = (s) => s.replaceAll('_', ' ')
// Optional reducer names address output columns, never input expressions.
export function measureName(key) {
  const [op, name] = key.split(':')
  return name ? metricNames.get(op) + ' ' + nameOf(name) : nameOf(key)
}
const list = (values) => '[' + values.join(',') + ']'
const literal = JSON.stringify
const compare = new Map([
  ['le', '<='],
  ['lt', '<'],
  ['ge', '>='],
  ['gt', '>'],
])
const decimal = /^-?(?:\d+\.?\d*|\.\d+)$/
const types = {
  '*': 'paragraph',
  '!': 'check',
  '@': 'date',
  '~': 'time',
  '#': 'num',
  '?': 'text',
  '': 'text',
}
function ensure(ok) {
  if (!ok) throw new SyntaxError('Invalid outline')
}
// Do not split boolean OR, or a quoted delimiter inside a formula.
function parts(text) {
  let start = 0,
    quote = ''
  const tokens = []
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quote) {
      if (c === '\\') i++
      else if (c === quote) quote = ''
    } else if (c === '"' || c === "'") quote = c
    else if (c === '|') {
      if (text[i + 1] === '|') i++
      else {
        tokens.push(text.slice(start, i).trim())
        start = i + 1
      }
    }
  }
  tokens.push(text.slice(start).trim())
  ensure(!quote && tokens.every(Boolean) && tokens.length <= 24)
  return tokens
}

function parse(text) {
  ensure(typeof text === 'string' && text.length <= 2048 && !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(text))
  const [fields, ...steps] = parts(text)
  const names = new Set(),
    inputs = [],
    computed = [],
    guards = [],
    shows = [],
    notes = []
  const metrics = [],
    selection = [],
    filters = [],
    params = [],
    column = new Map()
  const flags = new Map()
  function fresh(name) {
    ensure(isName(name) && !name.startsWith('_') && !names.has(name))
    names.add(name)
    return name
  }
  function once(key, value) {
    ensure(!flags.has(key))
    flags.set(key, value)
  }
  function add(name, kind) {
    column.set(fresh(name), { at: column.size, kind })
    ensure(column.size <= 12)
  }
  function parameter(token) {
    const [name, value, ...extra] = token.split('=')
    ensure(!extra.length && decimal.test(value))
    params.push([fresh(name), value])
    return name
  }
  const number = (key) => column.get(key)?.kind === 'num'
  for (const field of fields.split(/\s+/)) {
    const [, name, suffix, value] = field.match(/^([\p{L}\p{N}_]+)([@~#?!*]?)(.*)$/u) ?? []
    const optionalTime = (suffix === '@' || suffix === '~') && value === '?'
    ensure(name && (!value || optionalTime || (suffix === '#' && decimal.test(value))))
    const kind = types[suffix]
    add(name, kind)
    inputs.push({
      kind,
      name,
      initial: kind === 'num' ? value || '0' : kind === 'check' ? 'false' : '""',
      optional: suffix === '?' || optionalTime,
    })
  }
  ensure(inputs.length <= 10)
  for (const step of steps) {
    const [op, ...args] = step.split(/\s+/)
    const [key] = args
    const body = step.slice(op.length).trim()
    if (op === 'note') {
      ensure(body.length && body.length <= 48)
      notes.push(body)
    } else if (op === 'require') {
      expression(body, new Set(inputs.map((f) => f.name)))
      guards.push('(' + body + ')')
    } else if (op === 'let' || op === 'show') {
      const [, name, value] = body.match(/^(\S+?)\s*=\s*(.+)$/) ?? []
      ensure(name)
      // Only previously declared, visible inputs and calculated columns.
      expression(value, new Set(column.keys()))
      if (op === 'let') {
        add(name, 'num')
        computed.push([name, value])
      } else {
        fresh(name)
        shows.push([name, value])
      }
    } else if (op === 'combine' || op === 'meanRatio') {
      // A computation on two summaries, scoped to a group. No input
      // column or user expression can be smuggled into this projection.
      const [, name, left, sign, right, percent] =
        body.match(
          /^([\p{L}\p{N}_]+)\s*=\s*((?:[a-z]+:)?[\p{L}\p{N}_]+)\s*([-+*/])\s*((?:[a-z]+:)?[\p{L}\p{N}_]+)(\s*\*\s*100)?$/u
        ) ?? []
      ensure(
        name &&
          left !== right &&
          (!percent || sign === '/') &&
          (op !== 'meanRatio' || (sign === '/' && !body.includes(':')))
      )
      once('combine', {
        name: fresh(name),
        left,
        right,
        sign,
        percent: Boolean(percent),
        average: op === 'meanRatio',
      })
    } else if (op === 'where') {
      // Typed, editable conditions on raw observations, before grouping.
      const [, cmp, parameter, ...rest] = args
      const initial = rest.join(' ')
      const kind = column.get(key)?.kind
      ensure(selection.length < 3 && !selection.some((s) => s.key === key))
      ensure(['=', '<', '<=', '>', '>='].includes(cmp))
      if (kind === 'num') ensure(decimal.test(initial) && Math.abs(Number(initial)) <= 1e12)
      else ensure(kind === 'text' && cmp === '=' && /^[\p{L}\p{N} ]{1,40}$/u.test(initial))
      selection.push({
        key,
        kind,
        parameter: fresh(parameter),
        cmp: cmp === '=' ? '==' : cmp,
        initial,
      })
    } else if (op === 'only') {
      ensure(
        args.length > 0 &&
          args.every((k) => column.get(k)?.kind === 'check') &&
          new Set(args).size === args.length
      )
      once('only', args)
    } else if (op === 'during') {
      const [day, period, name] = args
      ensure(args.length === 3 && ['day', 'week', 'month', 'year'].includes(period))
      ensure(inputs.some((f) => f.name === day && f.kind === 'date' && !f.optional))
      once('during', { day, period, reference: fresh(name) })
    } else if (op === 'unique' || op === 'by') {
      ensure(args.length && args.length <= 8 && new Set(args).size === args.length)
      ensure(args.every((k) => column.has(k)))
      once(op, args)
    } else if (metricNames.has(op)) {
      if (op === 'cover')
        ensure(
          args.length === 1 &&
            inputs.some((f) => f.name === key && !f.optional && f.kind === 'text')
        )
      else if (op === 'earliest' || op === 'latest')
        ensure(
          args.length === 1 &&
            inputs.some((f) => f.name === key && !f.optional && f.kind === 'date')
        )
      else if (op === 'count' || op === 'repeats') ensure(args.length === 0)
      else ensure(args.length === 1 && number(key))
      ensure(!metrics.some((m) => m.op === op && m.key === key))
      metrics.push({ op, key, label: metricNames.get(op) + (key ? ' ' + nameOf(key) : '') })
    } else if (op === 'asc' || op === 'desc') {
      ensure(args.length && args.length <= 4 && new Set(args).size === args.length)
      once('order', { desc: op === 'desc', keys: args })
    } else if (compare.has(op)) {
      ensure(args.length === 2)
      filters.push({ key, op: compare.get(op), param: parameter(args[1]) })
    } else if (op === 'remain') {
      ensure(args.length === 1)
      once(op, parameter(key))
    } else if (op === 'signed' || op === 'roster') {
      ensure(args.length === 1 && inputs.some((f) => f.name === key && !f.optional))
      ensure(column.get(key).kind === (op === 'signed' ? 'num' : 'text'))
      once(op, key)
    } else if (op === 'done' && args.length === 1) {
      ensure(isName(key) && key.length <= 14)
      once(op, key)
    } else {
      ensure((op === 'center' || op === 'done') && args.length === 0)
      once(op, true)
    }
  }
  const {
    unique = [],
    by = [],
    combine,
    signed,
    roster,
    center,
    done,
    order,
    remain,
    only = [],
    during,
  } = Object.fromEntries(flags)
  // Selection is a read operation. Keep it independent of deduplication,
  // writes, and constraints on the eventual grouped result.
  if (selection.length) ensure(by.length && !signed && !roster && !done && !remain)
  if (only.length || during) ensure(!signed && !roster && !done && !remain)
  // An optional observation timestamp may be blank. It cannot introduce
  // an ambiguous empty key, or be compared as a calendar value.
  const missing = inputs.filter((f) => f.optional && (f.kind === 'date' || f.kind === 'time'))
  for (const { name } of missing)
    ensure(!by.includes(name) && !unique.includes(name) && !order?.keys.includes(name))
  const grouped = by.length > 0
  ensure(!shows.length || (!flags.size && !metrics.length && !filters.length))
  ensure(!grouped || metrics.length > 0)
  ensure(grouped || !metrics.some((m) => m.op === 'repeats'))
  ensure(!metrics.some((m) => by.includes(m.key)))
  const coverage = metrics.find((m) => m.op === 'cover')
  if (coverage) ensure(grouped && metrics.length === 1)
  ensure(metrics.length + by.length + (coverage ? 1 : 0) + Number(!!combine) <= 12)
  ensure(!done || !metrics.length)
  ensure(!remain || (!grouped && metrics.length === 1 && metrics[0].op === 'sum'))
  if (signed)
    ensure(
      !computed.length &&
        !unique.length &&
        !roster &&
        metrics.length === 1 &&
        metrics[0].op === 'sum' &&
        metrics[0].key === signed
    )
  if (roster || center)
    ensure(
      roster &&
        center &&
        by.length === 1 &&
        by[0] === roster &&
        metrics.length === 1 &&
        metrics[0].op === 'sum' &&
        !computed.length &&
        !filters.length &&
        !order
    )
  // Resolve filter and sort columns on the output relation, not the input
  // projection. Ambiguous aggregate names must never silently pick a result.
  const resolveMeasure = (key) => {
    if (!metrics.length) {
      const field = column.get(key)
      ensure(field && !['text', 'check', 'paragraph'].includes(field.kind))
      return field
    }
    ensure(grouped)
    const candidates = metrics
      .map((m, i) => [m, by.length + i])
      .filter(([m]) => key === (m.key ?? m.op) || (m.key && key === m.op + ':' + m.key))
    ensure(candidates.length === 1 && metrics[candidates[0][1] - by.length].op !== 'delta')
    const at = candidates[0][1]
    const op = metrics[at - by.length].op
    return { at, kind: op === 'earliest' || op === 'latest' ? 'date' : 'num' }
  }
  if (combine) {
    ensure(
      grouped &&
        !coverage &&
        !roster &&
        !signed &&
        !metrics.some((m) => (m.key ?? m.op) === combine.name)
    )
    const a = resolveMeasure(combine.left),
      b = resolveMeasure(combine.right)
    ensure(a.kind === 'num' && b.kind === 'num' && a.at !== b.at)
    combine.a = a.at
    combine.b = b.at
    if (combine.average) ensure([a.at, b.at].every((i) => metrics[i - by.length].op === 'sum'))
  }
  const resolve = (key) =>
    combine && key === combine.name
      ? { kind: 'num', at: by.length + metrics.length }
      : resolveMeasure(key)
  const sorts = order?.keys.map(resolve) ?? []
  ensure(new Set(sorts.map((s) => s.at)).size === sorts.length)
  for (const f of filters) {
    const { kind, at } = resolve(f.key)
    ensure(kind === 'num')
    f.at = at
  }
  return {
    inputs,
    combine,
    computed,
    guards,
    shows,
    notes,
    metrics,
    params,
    column,
    unique,
    by,
    signed,
    roster,
    center,
    done,
    sorts,
    desc: order?.desc,
    only,
    during,
    selection,
    filters,
    remain,
  }
}

function lower(p, title) {
  ensure(
    typeof title === 'string' &&
      title.trim() &&
      title.length <= 48 &&
      !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(title)
  )
  const {
    inputs,
    combine,
    computed,
    guards,
    shows,
    notes,
    metrics,
    params,
    column,
    unique,
    by,
    signed,
    roster,
    done,
    sorts,
    desc,
    filters,
    remain,
    only,
    during,
  } = p
  const lines = ['app ' + title.trim()]
  const emit = (s) => lines.push(s)
  const def = (name, value) => {
    emit('let ' + name + ' = ' + value)
    return name
  }
  const value = (name) =>
    ['text', 'paragraph'].includes(column.get(name).kind) ? 'trim(' + name + ')' : name
  const cell = (name) => 'it[' + column.get(name).at + ']'
  const values = [...column.keys()].map(value)
  const keyMatches = (keys) => keys.map((k) => cell(k) + '==' + value(k)).join('&&')
  const table = (title, columns, rows) =>
    emit('table ' + title + ' = ' + literal(columns) + ',' + rows)
  const button = (name, guard, write) => emit('button ' + name + ' if ' + guard + ' => ' + write)
  for (const line of notes) emit('section ' + line)
  if (combine?.sign === '/') {
    const numerator = measureName(combine.left),
      denominator = measureName(combine.right)
    const mode = combine.average ? '기록마다 나눈 값의 평균' : '그룹별로 집계한 뒤 나눠요'
    emit(
      'section ' +
        mode +
        ' · ' +
        numerator +
        ' ÷ ' +
        denominator +
        (combine.percent ? ' × 100' : '')
    )
  }
  for (const [k, n] of params) emit('num ' + k + ' = ' + n)
  if (during) emit('date ' + during.reference + ' = ""')
  const required = []
  for (const { name, kind, initial, optional } of inputs) {
    emit(kind + ' ' + name + ' = ' + initial)
    if (kind !== 'num' && kind !== 'check' && !optional) required.push(value(name) + '!=""')
  }
  def('_ready', required.concat(guards).join('&&') || 'true')
  for (const [name, expr] of computed) def(name, '+(' + expr + ')')
  if (shows.length) {
    for (const [name, expr] of shows) emit('show ' + name + ' = _ready?(' + expr + '):"—"')
    return lines.join('\n')
  }
  // Embed the storage schema in the empty-state initializer. The same turn
  // can replace a query, never silently rebind an amount to another column.
  const schema = [
    inputs.map(({ name, kind, optional }) => [name, kind, optional ? 1 : 0]),
    computed,
    guards,
    unique,
    signed ? by : [],
    signed,
    roster,
    typeof done === 'string' ? done : Boolean(done),
  ]
  const token = literal(schema)
  ensure(token.length <= 512)
  // Parallel state must reset as a unit when a same-title revision
  // changes a write schema. A naked [] would otherwise keep obsolete
  // completion flags or payers while discarding the corresponding rows.
  const empty = 'repeat(' + literal(token) + ',0)'
  emit('state _rows = ' + empty)
  const ready = ['_ready', 'len(_rows)<256']
  if (done) emit('state _closed = ' + empty)
  if (unique.length) {
    def('_exists', '_ready&&find(_rows,' + keyMatches(unique) + ')>=0')
    ready.push('!_exists')
  }
  if (signed) ready.push(signed + '>0')
  if (roster) {
    const amount = metrics[0].key
    emit('section 참여자 모두 같은 몫 · 남는 1원은 등록순으로 분담')
    emit('state _members = ' + empty)
    def('_new', '!includes(_members,' + value(roster) + ')')
    button(
      '참여자 추가',
      value(roster) + '!=""&&_new&&len(_members)<256',
      '_members = append(_members,' + value(roster) + ')'
    )
    ready.push('(!_new||len(_members)<256)', amount + '>0', 'floor(' + amount + ')==' + amount)
  }
  function append(data) {
    return (
      '_rows = append(_rows,' +
      list(data) +
      ')' +
      (done ? '; _closed = append(_closed,false)' : '') +
      (roster ? '; _members = _new?append(_members,' + value(roster) + '):_members' : '') +
      inputs
        .filter((f) => f.kind === 'paragraph')
        .map((f) => '; ' + f.name + ' = ""')
        .join('')
    )
  }
  if (signed) {
    const series = by.length ? 'filter(_rows,' + keyMatches(by) + ')' : '_rows'
    const remaining = def('_available', 'sum(map(' + series + ',' + cell(signed) + '))')
    button('입고', ready.join('&&'), append(values))
    button(
      '사용',
      ready.join('&&') + '&&' + remaining + '>=' + signed,
      append(values.map((x) => (x === signed ? '-' + x : x)))
    )
    emit('alert _ready&&' + signed + '>' + remaining + ' => "남은 수량을 초과해 사용할 수 없어요."')
  } else button(roster ? '결제 기록' : '추가', ready.join('&&'), append(values))
  if (unique.length)
    emit(
      'alert _exists => ' +
        literal(
          '이미 기록된 ' + unique.map(nameOf).join(' · ') + ' 조합이에요. 중복 추가할 수 없어요.'
        )
    )
  emit('alert len(_rows)>=256 => "기록 한도에 도달했어요."')
  if (remain) emit('show 남은_금액 = ' + remain + '-sum(map(_rows,' + cell(metrics[0].key) + '))')
  const aggregate = (m, rows, expr) => {
    if (m.op === 'count') return 'len(' + rows + ')'
    if (m.op === 'repeats') return 'max(0,len(' + rows + ')-1)'
    if (m.op === 'earliest' || m.op === 'latest') {
      const pick = m.op === 'earliest' ? 'min' : 'max'
      const days = 'map(' + rows + ',dayNumber(' + expr + '))'
      return 'len(' + rows + ')?dateText(' + pick + '(' + days + ')):"—"'
    }
    const vals = 'map(' + rows + ',' + expr + ')'
    if (m.op === 'delta') return 'len(' + rows + ')<2?"—":' + vals + '[-1]-' + vals + '[-2]'
    if (m.op === 'cover') return 'len(unique(' + vals + '))'
    const result = m.op + '(' + vals + ')'
    return ['min', 'max'].includes(m.op) ? 'len(' + rows + ')?' + result + ':"—"' : result
  }
  const where = only.map(cell)
  if (p.selection.length) {
    emit('section 집계 조건')
    for (const { kind, key, parameter, cmp, initial } of p.selection) {
      emit(kind + ' ' + parameter + ' = ' + (kind === 'text' ? literal(initial) : initial))
      where.push(cell(key) + cmp + (kind === 'text' ? 'trim(' + parameter + ')' : parameter))
    }
  }
  if (during) {
    const { period, day, reference } = during
    // Ordinal day 1 is a Monday. The reference is a separate control
    // and never becomes part of an observation or its uniqueness key.
    const key = (n) =>
      period === 'week'
        ? 'floor((dayNumber(' + n + ')-1)/7)'
        : period === 'day'
          ? n
          : 'slice(' + n + ',0,' + (period === 'year' ? 4 : 7) + ')'
    where.push(reference + '!=""&&' + key(cell(day)) + '==' + key(reference))
    emit('alert ' + reference + '=="" => "비교할 기간의 기준일을 고르세요."')
  }
  const selected = where.length
    ? def('_included', 'filter(_rows,' + where.join('&&') + ')')
    : '_rows'
  let relation = selected
  let headers = [...column.keys()].map(nameOf)
  if (by.length) {
    // A tuple, not a concatenated string. Keys containing separators stay distinct.
    const width = by.length
    const items = [...by.map(cell), ...metrics.map((m) => (m.key ? cell(m.key) : '0'))]
    def('_groups', 'groupBy(map(' + selected + ',' + list(items) + '),' + width + ')')
    const keys = by.map((_, i) => 'it[0][' + i + ']')
    const stats = metrics.map((m, i) => aggregate(m, 'it', 'it[' + (width + i) + ']'))
    relation = def('_summary', 'map(_groups,' + list([...keys, ...stats]) + ')')
    headers = [...by.map(nameOf), ...metrics.map((m) => m.label)]
    if (combine) {
      const { name, a, b, sign } = combine
      const left = 'it[' + a + ']',
        right = 'it[' + b + ']'
      const equation = left + (combine.percent ? '*100' : '') + sign + right
      if (combine.average) {
        // Change only the readout. Keep the same observation columns,
        // group membership, undo history and filters as the pooled view.
        const at = by.length + metrics.length
        def('_rates', 'map(_groups,map(filter(it,' + right + '!=0),' + equation + '))')
        def('_withRates', 'map(_summary,concat(it,[_rates[i]]))')
        def('_defined', 'filter(_withRates,len(it[' + at + '])>0)')
        emit(
          'alert find(' +
            selected +
            ',' +
            cell(combine.right) +
            '==0)>=0 => "분모가 0인 개별 기록은 평균에서 제외했어요."'
        )
        relation = def('_combined', 'map(_defined,set(it,' + at + ',mean(it[' + at + '])))')
      } else {
        if (sign === '/') {
          // Keep zero-denominator rows in history. An excluded group may
          // become defined when a later observation changes its denominator.
          relation = def('_defined', 'filter(_summary,' + right + '!=0)')
          emit('alert len(_defined)<len(_summary) => "분모가 0인 그룹은 결과에서 제외했어요."')
        }
        // Multiply before dividing for exact percentage cutoffs on counts.
        relation = def('_combined', 'map(' + relation + ',concat(it,[' + equation + ']))')
      }
      headers.push(nameOf(name))
    }
    // Relational division. A row belongs to the intersection exactly
    // when all distinct keys have been observed in this group. Repeated
    // samples from a single key never count twice.
    const cover = metrics.find((m) => m.op === 'cover')
    if (cover) {
      def('_population', 'len(unique(map(' + selected + ',' + cell(cover.key) + ')))')
      emit('show 등록된 ' + nameOf(cover.key) + ' 수 = _population')
      headers.push('공통 여부')
      relation = def(
        '_coverage',
        'map(_summary,concat(it,[_population<2?"비교 대기":it[' +
          width +
          ']==_population?"모두 해당":"일부"]))'
      )
    }
  } else if (metrics.length) {
    for (const m of metrics)
      emit(
        'show ' +
          m.label +
          ' = ' +
          (during ? during.reference + '==""?"—":' : '') +
          aggregate(m, selected, m.key && cell(m.key))
      )
  }
  if (roster) {
    // Key lookup also covers people who have paid nothing. Keep the division
    // integral so the signed balances always add to exactly zero.
    def('_payers', 'map(_summary,it[0])')
    def('_total', 'sum(map(_summary,it[1]))')
    def('_n', 'len(_members)')
    def('_paid', 'map(_members,includes(_payers,it)?_summary[index(_payers,it)][1]:0)')
    def('_share', 'map(_members,floor(_total/_n)+(i<_total%_n?1:0))')
    emit('show 결제_합계 = _total')
    table(
      '정산 · 받으면 +, 내면 −',
      [nameOf(roster), '결제', '분담', '차액'],
      'map(_members,[it,_paid[i],_share[i],_paid[i]-_share[i]])'
    )
    def('_free', 'filter(_members,!includes(_payers,it))')
    emit(
      'list 미결제 참여자 · 누르면 명단에서 제외 = _free => _members = remove(_members,index(_members,it))'
    )
  } else {
    // Preserve original indices through every filter and stable sort. Each sort
    // sees the previous permutation. Actions always target the actual row.
    if (done) relation = def('_active', 'filter(range(len(_rows)),!_closed[it])')
    const ref = (index) => (done ? '_rows[it][' + index + ']' : 'it[' + index + ']')
    if (filters.length) {
      const test = filters.map(({ at, op, param }) => ref(at) + op + param).join('&&')
      relation = def('_selected', 'filter(' + relation + ',' + test + ')')
    }
    for (const [i, { at, kind }] of [...sorts].reverse().entries()) {
      const num = kind === 'date' ? 'dayNumber' : kind === 'time' ? 'minuteNumber' : ''
      if (num || done) {
        const rank = def('_keys' + i, 'map(' + relation + ',[' + num + '(' + ref(at) + '),i])')
        relation = def(
          '_sorted' + i,
          'map(orderBy(' + rank + ',0,' + desc + '),' + relation + '[it[1]])'
        )
      } else relation = def('_sorted' + i, 'orderBy(' + relation + ',' + at + ',' + desc + ')')
    }
    if (done) {
      def('_queue', relation)
      def('_past', 'filter(range(len(_rows)),_closed[it])')
      if (sorts.length) {
        const badge = nameOf([...column.keys()][sorts[0].at])
        emit(
          'section ' +
            badge +
            (sorts[0].kind === 'num'
              ? desc
                ? ' 높은 순'
                : ' 낮은 순'
              : desc
                ? ' 늦은 순'
                : ' 빠른 순')
        )
      }
      const action = typeof done === 'string' ? nameOf(done) : '완료'
      emit(
        'list 누르면 ' +
          action +
          ' = map(_queue,_rows[it]) => _closed = set(_closed,_queue[i],true)'
      )
      emit(
        'list ' +
          action +
          ' · 누르면 복원 = map(_past,concat(["✓"],_rows[it])) => _closed = set(_closed,_past[i],false)'
      )
    } else if (by.length || sorts.length || filters.length || where.length) {
      const label = sorts.length
        ? '비교 순위 · ' + headers[sorts[0].at] + (desc ? ' 내림차순' : ' 오름차순')
        : filters.length || where.length
          ? '조건에 맞는 항목'
          : signed
            ? '현재 수량'
            : '항목별 결과'
      table(label, headers, relation)
    }
  }
  if (!done) {
    const title = signed ? '입출고 기록' : '입력 기록 · 누르면 삭제'
    emit('list ' + title + ' = _rows' + (signed ? '' : ' => _rows = remove(_rows,i)'))
  }
  return lines.join('\n')
}

/** Compile a small typed relational description into a validated VM program. */
export function compileOutline(text, title = 'Daero') {
  try {
    const source = lower(parse(text), title)
    return isProgram(source) ? source : null
  } catch {
    return null
  }
}
