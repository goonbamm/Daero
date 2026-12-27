// Project a set of predicted equations onto the runtime. Walk dependencies
// backwards to discover missing inputs and forward to propose an order for the
// controls. The label dictionary is for localization only, not dispatch.
const koNames = {
  cost: '비용',
  price: '판매가',
  fixedCost: '고정비',
  before: '기존비용',
  after: '변경비용',
  quantity: '수량',
  people: '인원',
  rate: '시급',
  hours: '시간',
  total: '합계',
  area: '넓이',
  width: '가로',
  height: '세로',
  depth: '깊이',
  ingredient: '기존재료량',
  original: '기존인분',
  servings: '목표인분',
  rise: '높이차',
  run: '수평거리',
  distance: '거리',
  fuel: '연료량',
  speed: '시속',
  watts: '소비전력W',
  discount: '할인율',
  tax: '세율',
  subtotal: '할인후금액',
  minutes: '분',
  fuelPrice: '연료단가',
  pace: '킬로당분',
  percentage: '비율',
  fee: '수수료율',
  celsius: '섭씨',
  fahrenheit: '화씨',
  savings: '절약액',
  unitPrice: '단위가격',
  net: '실수령',
  size: '용량',
  days: '일수',
  perDay: '하루분량',
  breakEven: '최소판매수량',
  margin: '개당이익',
  profit: '순이익',
  fuelEconomy: '연비',
  slope: '경사율',
  pay: '임금',
  pacePerKm: '킬로당분',
  bill: '음식값',
  tip: '팁',
  containers: '필요수량',
  increase: '증감률',
  portion: '한명당',
  litres: '리터',
  needed: '필요한양',
}
const defaults = {
  size: 10,
  price: 5,
  cost: 2,
  quantity: 20,
  fixedCost: 30,
  hours: 8,
  rate: 10,
  people: 2,
  percentage: 10,
  fee: 10,
  bill: 100,
  distance: 100,
  fuel: 5,
  minutes: 30,
  pace: 6,
  days: 20,
  before: 10,
  after: 3,
  width: 10,
  height: 20,
  depth: 30,
  celsius: 20,
  fahrenheit: 68,
  watts: 100,
}

const names = /[a-zA-Z_]\w*/g
const vars = (expr) =>
  (expr.match(names) ?? []).filter(
    (t) => !['ceil', 'floor', 'min', 'max', 'abs', 'pi', 'round', 'sqrt'].includes(t)
  )
function dependencies(equations) {
  const fields = new Set(),
    nodes = new Map(),
    stack = new Set()
  function visit(key) {
    if (stack.has(key)) throw new Error('Cyclic equations')
    if (nodes.has(key)) return
    if (!equations.has(key)) {
      fields.add(key)
      return
    }
    stack.add(key)
    const rhs = equations.get(key)
    for (const child of vars(rhs)) visit(child)
    nodes.set(key, rhs)
    stack.delete(key)
  }
  for (const name of equations.keys()) visit(name)
  return { fields, nodes }
}

// A weakly scored edge may still be necessary for an already-supported
// calculation. Grow connected chains in either direction. Keep the stronger
// direction of an inverse pair, never introduce a dependency cycle.
export function connect(equations, candidates) {
  for (let changed = true; changed; ) {
    changed = false
    for (const [edge, strength] of candidates) {
      if (strength < 0.7) continue
      const [name, expr] = edge.split('=')
      if (equations.has(name)) continue
      const linked =
        vars(expr).some((x) => equations.has(x)) ||
        [...equations.values()].some((x) => vars(x).includes(name))
      if (!linked) continue
      equations.set(name, expr)
      try {
        dependencies(equations)
        changed = true
      } catch {
        equations.delete(name)
      }
    }
  }
}

export function equationsFor({ ko, flags, numbers, equations, bindings }) {
  const { fields, nodes } = dependencies(equations)
  if (!fields.size || fields.size > 10) return null
  const output = []
  const pair = flags.has('compare')
  const tr = (a, b) => (ko ? a : b)
  const column = (key, s = '') => (ko ? (koNames[key] ?? key) : key) + s
  const values = new Map()
  const used = new Set()
  function attach(key, num) {
    if (!fields.has(key) || !num || used.has(num) || values.has(key)) return
    values.set(key, num.value)
    used.add(num)
  }
  for (const n of numbers) {
    if (n.kind === 'percent') {
      const keys = ['fee', 'percentage', 'discount', 'tax'].filter((f) => fields.has(f))
      if (keys.length === 1) attach(keys[0], n)
      else {
        const tail = n.after.trim().slice(n.unit.length).trim()
        if (/^(할인|세일|off|discount)/i.test(tail) || /(할인|할인율|discount)\s*$/i.test(n.before))
          attach('discount', n)
        else if (
          /^(세금|세율|부가세|(?:sales )?tax|vat)/i.test(tail) ||
          /(세금|세율|부가세|tax|vat)\s*$/i.test(n.before)
        )
          attach('tax', n)
      }
    }
    if (n.kind === 'people') attach('people', n)
    if (n.kind === 'period') attach('days', n)
    if (n.kind === 'duration')
      attach(n.unit === '분' || /^min/.test(n.unit) ? 'minutes' : 'hours', n)
    if (n.kind === 'money')
      for (const field of [
        'bill',
        'price',
        'cost',
        'before',
        'after',
        'subtotal',
        'total',
        'pay',
        'rate',
      ])
        attach(field, n)
    if (/씩|per (?:box|pack)/i.test(n.after) || /packs? of |sets? of /i.test(n.before))
      attach('size', n)
  }
  for (const n of numbers) {
    if (used.has(n)) continue
    if (fields.size === 1 && n.kind === 'quantity') attach([...fields][0], n)
    else if (!pair && n.kind === 'quantity' && fields.has('quantity')) attach('quantity', n)
    else if (!pair && n.kind === 'quantity' && fields.has('size')) attach('size', n)
  }
  // Do not discard constraints. Ask the open decoder to handle unbound
  // numbers or fully specified comparisons instead of inventing a binding.
  if (numbers.length > used.size || (pair && numbers.length)) return null
  const guards = []
  for (const suffix of pair ? ['A', 'B'] : ['']) {
    const local = (k) => column(k, suffix)
    const expr = (s) =>
      s.replace(names, (key) => (fields.has(key) || nodes.has(key) ? local(key) : key))
    if (pair) output.push('section ' + tr('선택지 ', 'Option ') + suffix)
    for (const f of fields) {
      const val = values.get(f) ?? defaults[f] ?? 1
      if (values.has(f)) bindings.add(local(f))
      output.push('num ' + local(f) + ' = ' + val)
    }
    const checks = new Set()
    for (const [key, rhs] of nodes) {
      // Model columns use scalar divisors or a parenthesized difference.
      for (const [, divisor] of rhs.matchAll(/\/([a-zA-Z_]\w*|\([^()]+\))/g))
        checks.add(expr(divisor) + ' > 0')
      const condition = [...checks].join(' && ')
      const value = (condition ? condition + ' ? ' : '') + expr(rhs) + (condition ? ' : 0' : '')
      const name = local(key)
      output.push('let ' + name + ' = ' + value)
      output.push('show ' + name + ' = ' + (condition ? condition + ' ? ' + name + ' : "—"' : name))
    }
    if (checks.size) {
      const all = [...checks].join(' && ')
      guards.push(all)
      const note = tr('0보다 커야 합니다', 'Must be positive')
      output.push('alert !(' + all + ') => "' + note + ' · ' + all.replaceAll(' && ', ', ') + '"')
    }
  }
  if (pair) {
    const key = [...nodes.keys()].at(-1)
    const a = column(key, 'A'),
      b = column(key, 'B')
    const test = guards.length ? guards.join(' && ') + ' ? ' : ''
    const otherwise = test ? ' : "—"' : ''
    output.push('show ' + tr('차이', 'Gap') + ' = ' + test + 'abs(' + a + '-' + b + ')' + otherwise)
    if (flags.has('minimize')) {
      output.push(
        'show ' +
          tr('낮은 쪽', 'Lower') +
          ' = ' +
          test +
          '(' +
          a +
          ' == ' +
          b +
          ' ? "' +
          tr('같음', 'Tie') +
          '" : (' +
          a +
          ' < ' +
          b +
          ' ? "A" : "B"))' +
          otherwise
      )
    }
  }
  return output
}

// The number of constraints is not fixed. With N independent supplies a
// production step has N debits and max feasible production is the minimum
// of their per-resource capacities. Names are copied from the current turn.
export function capacities({ text, numbers, ko }) {
  if (numbers.length) return null
  const phrase = ko
    ? text.match(
        /(?:^|\s)([\p{L} ,，]{2,80}?)(?:으?로|만으로|가 있|이 있|를 가지|을 가지)\s*/u
      )?.[1]
    : text.match(
        /\b(?:out of|limited by|using|given|with|from)\s+(?:(?:either|some|my|both|the)\s+)?([a-zA-Z ,]{2,80})(?=[?.!,]|$)/i
      )?.[1]
  if (!phrase) return null
  const assets = phrase
    .split(
      ko
        ? /\s*(?:[,，]|이랑|랑|과|와|하고|및|또는)\s*/
        : /\s*(?:,\s*(?:and |or )?|\b(?:or|and)\b)\s*/i
    )
    .map((s) => s.trim().replace(/\s+/g, '_'))
  if (assets.length < 2 || assets.length > 8 || new Set(assets).size !== assets.length) return null
  if (assets.some((s) => !/^[\p{L}][\p{L}_]{0,18}$/u.test(s))) return null
  const tr = (a, b) => (ko ? a : b)
  const fields = [],
    bounds = [],
    actions = [],
    divisors = [],
    limits = []
  for (const asset of assets) {
    const rate = asset + tr('_소모량', 'PerItem')
    fields.push('num ' + asset + ' = 10', 'num ' + rate + ' = 1')
    bounds.push(asset + '>=' + rate)
    divisors.push(rate + '>0')
    actions.push(asset + '-=' + rate)
    limits.push('floor(' + asset + '/' + rate + ')')
  }
  const safe = divisors.join(' && ')
  return [
    ...fields,
    'state done = 0',
    'button ' +
      tr('만들기', 'Make one') +
      ' if ' +
      safe +
      ' && ' +
      bounds.join(' && ') +
      ' => ' +
      actions.join('; ') +
      '; done+=1',
    'show ' +
      tr('더 만들 수 있는 수량', 'Remaining capacity') +
      ' = ' +
      safe +
      ' ? max(0,min(' +
      limits.join(',') +
      ')) : "—"',
    'show ' + tr('완성', 'Made') + ' = done',
    'alert !(' +
      safe +
      ') => "' +
      tr('한 번에 쓰는 양은 양수여야 합니다', 'Consumption must be positive') +
      '"',
  ]
}
