import { effectRoles } from './effect-roles.js'

// Infer a small state transition system from facts. A number can bind a
// variable, a rate, a bound or a guard. Unassigned facts disqualify the
// design. The same operation can debit a source, credit another balance,
// observe limits, and compose with independent increments on the source.
function resolve(text, all) {
  if (all.length > 10 || all.some((n) => n.kind !== 'quantity' || n.value > 1e8)) return null
  const numbers = all.filter(
    (n) => !(n.value === 1 && n.unit === '번' && /^번에/.test(n.after.trim()))
  )
  const { relation, items } = effectRoles(text, numbers)
  const [purpose, weight] = relation[0] ?? []
  const cue = weight >= (purpose === 'redemption' ? 0.7 : 0.78) ? purpose : null
  const roles = items.map((a) => (a[0]?.[1] >= 0.71 ? a[0][0] : null))
  const directed = roles.includes('move')
  const product = roles.includes('convert') || (cue === 'conversion' && roles.includes('yield'))
  const reward = cue === 'redemption' || (roles.includes('gain') && roles.includes('cost'))
  if (
    !directed &&
    !product &&
    !reward &&
    (!roles.includes('start') ||
      !roles.some((r) => r === 'gain' || r === 'loss') ||
      roles.filter(Boolean).length < 3)
  )
    return null
  // Complete the two sides of a conserved move. A second initial balance
  // often omits its verb ("at ... and ..."). Never drop another quantity.
  if (directed) {
    const i = roles.indexOf('move')
    if (i === 2 && roles[0] === 'start' && !roles[1]) roles[1] = 'start'
  }
  if (product) {
    const i = roles.lastIndexOf('yield')
    if (i > 0 && (!roles[i - 1] || roles[i - 1] === 'yield')) roles[i - 1] = 'convert'
    const j = roles.indexOf('convert')
    if (j >= 0 && !roles[j + 1] && /\b(?:for|into)\s*$/i.test(numbers[j + 1]?.before ?? ''))
      roles[j + 1] = 'yield'
    if (j === 1 && !roles[0]) roles[0] = 'start'
  }
  if (roles.includes(null)) return null
  const values = (key) => numbers.filter((_, i) => roles[i] === key).map((n) => n.value)
  const starts = values('start')
  if (starts.length > (directed || product ? 2 : 1)) return null
  const changes = roles.filter((r) => ['move', 'cost', 'convert', 'gain', 'loss'].includes(r))
  if (directed && product) return null
  if (product && (values('yield').length !== 1 || values('convert').length !== 1)) return null
  if (!product && roles.includes('yield')) return null
  if (directed && values('move').length !== 1) return null
  if (!reward && !starts.length && !product) return null
  if (reward && !changes.length && numbers.length && roles.some((k) => k !== 'start')) return null
  const [lo] = values('minimum'),
    [hi] = values('maximum')
  if (
    values('minimum').length > 1 ||
    values('maximum').length > 1 ||
    lo >= hi ||
    starts[0] < lo ||
    starts[0] > hi
  )
    return null
  if (
    roles.some(
      (r, i) =>
        r === 'require' &&
        !['move', 'cost', 'convert'].some((k) => values(k).includes(numbers[i].value))
    )
  )
    return null
  const support = items.map((c) => c[0]?.[1]).filter((s) => s >= 0.71)
  if (cue) support.push(weight)
  return { roles, values, lo, hi, starts, product, directed, reward, score: Math.min(...support) }
}

// A sequence can be projected onto one status display, or rotated across
// several editable fields. The cardinality comes from the utterance.
function rotate({ text, ko, flags, numbers }) {
  const quoted = Array.from(text.matchAll(/["“‘]([\p{L}][\p{L} _-]{0,23})[”"’]/gu), (m) => m[1])
  const named = [...new Set(quoted.length ? quoted : (text.match(/\b[A-Z][A-Z_-]{1,23}\b/g) ?? []))]
  const two = /양쪽|양편|서로|맞바꾸|\b(?:swap|pair|both|two)\b/i.test(text)
  if (numbers.length > 1 || (named.length < 2 && !two && !numbers.length)) return null
  const [[kind, score] = []] = effectRoles(text, []).relation
  if (!['cycle', 'permutation'].includes(kind) || score < 0.68) return null
  const n = numbers[0]?.value ?? (named.length || 2)
  if (!Number.isInteger(n) || n < 2 || n > 10 || (named.length && named.length !== n)) return null
  const tr = (a, b) => (ko ? a : b)
  const lines = []
  const fields = Array.from({ length: n }, (_, i) => tr('표시', 'Label') + (i + 1))
  for (const [i, key] of fields.entries())
    lines.push('text ' + key + ' = ' + JSON.stringify(named[i] ?? ''))
  if (kind === 'cycle') {
    if (named.length < 2) return null
    lines.push(
      'state step = 0',
      'let options = [' + fields.join(',') + ']',
      'button ' + tr('상태 전환', 'Switch') + ' => step=(step+1)%' + n,
      'show ' + tr('현재 상태', 'Status') + ' = options[step]'
    )
  } else {
    if (
      !named.length &&
      !/글|이름|라벨|문구|표시|텍스트|문자|명찰|칸|\b(?:names?|labels?|text|fields?|signs?|titles?)\b/i.test(
        text
      )
    )
      return null
    if (n > 2 && /맞바꾸|뒤집|swap|reverse/i.test(text)) return null
    const label = n === 2 ? tr('교체', 'Swap') : tr('한 칸씩 돌리기', 'Rotate')
    const changes = [
      'prior=[' + fields.join(',') + ']',
      ...fields.map((key, i) => key + '=prior[' + ((i + 1) % n) + ']'),
    ]
    lines.push('state prior = []', 'button ' + label + ' => ' + changes.join('; '))
  }
  flags.add(kind)
  return { lines, confidence: score }
}

export function effects({ text, numbers, ko, bindings, flags }) {
  if (
    /\b(?:exchange rate|stocks?|currency|notify|accrue interest|history|receipt|schedule)\b|환율|환전|이자|기록해|목록|내역/i.test(
      text
    )
  )
    return null
  if (numbers.length <= 1) {
    const rotation = rotate({ text, numbers, ko, flags })
    if (rotation) return rotation
    if (
      !/포인트|쿠폰|적립|보상|무료|마일리지|리워드|스탬프|도장|points?|stamps?|reward|loyalty|free drink/i.test(
        text
      )
    )
      return null
  }
  const proposal = resolve(text, numbers)
  if (!proposal) return null
  const { values, roles, lo, hi, starts, product, directed, reward, score } = proposal
  const tr = (a, b) => (ko ? a : b)
  const fields = [],
    buttons = [],
    outputs = []
  function input(name, value, fallback = 0) {
    fields.push('num ' + name + ' = ' + (value ?? fallback))
    if (value != null) bindings.add(name)
    return name
  }
  const linked = product || directed
  const src = input(
    linked ? tr('보유량', 'Source') : reward ? tr('잔액', 'Balance') : tr('현재값', 'Value'),
    starts[0],
    product ? 10 : (lo ?? 0)
  )
  const dest = linked && input(tr('받은양', 'Received'), starts[1])
  const lower = lo != null && input(tr('최소값', 'Minimum'), lo)
  const upper = hi != null && input(tr('최대값', 'Maximum'), hi)
  const valid = []
  if (lower && upper) valid.push(lower + '<' + upper)
  if (lower) valid.push(src + '>=' + lower)
  if (upper) valid.push(src + '<=' + upper)
  if (linked || reward) valid.push(src + '>=0')
  if (linked) valid.push(dest + '>=0')
  function action(label, guards, changes) {
    buttons.push(
      'button ' + label + ' if ' + [...valid, ...guards].join(' && ') + ' => ' + changes.join('; ')
    )
  }
  function batches(role, names, fn) {
    const rates = values(role)
    if (typeof names[2] === 'number' && !rates.length) rates.push(null)
    for (const [i, value] of rates.entries()) {
      if (value === 0) throw new RangeError('Nonpositive change')
      const tag = rates.length > 1 ? String(i + 1) : ''
      const rate = input(tr(names[0], names[1]) + tag, value, names[2])
      fn(rate, tag)
    }
  }
  for (const up of [true, false]) {
    const growing = reward ? ['적립량', 'Gain', 1] : ['증가량', 'IncreaseBy']
    batches(up ? 'gain' : 'loss', up ? growing : ['감소량', 'DecreaseBy'], (rate, tag) => {
      const bound = up ? upper : lower,
        guards = [rate + '>0']
      const label = up
        ? reward
          ? tr('적립', 'Earn')
          : tr('올리기', 'Increase')
        : tr('내리기', 'Decrease')
      let expr = src + (up ? '+' : '-') + rate
      if (bound) {
        guards.push(src + (up ? '<' : '>') + bound)
        expr = (up ? 'min' : 'max') + '(' + bound + ',' + expr + ')'
      } else if (!up && (linked || reward)) guards.push(src + '>=' + rate)
      action(label + tag, guards, [src + '=round(' + expr + ',8)'])
    })
  }
  const available = lower ? '(' + src + '-' + lower + ')' : src
  if (linked) {
    const debit = input(
      directed ? tr('이동량', 'Amount') : tr('교환비용', 'ExchangeCost'),
      values(directed ? 'move' : 'convert')[0]
    )
    const credit = directed ? debit : input(tr('교환수량', 'Yield'), values('yield')[0])
    const terms = [debit + '>0']
    if (product) terms.push(credit + '>0')
    action(
      directed ? tr('이동', 'Transfer') : tr('교환', 'Exchange'),
      [...terms, available + '>=' + debit],
      [src + '=round(' + src + '-' + debit + ',8)', dest + '=round(' + dest + '+' + credit + ',8)']
    )
    if (directed) outputs.push('show ' + tr('전체', 'Total') + ' = ' + src + '+' + dest)
    outputs.push(
      'show ' +
        tr('남은 가능 횟수', 'Operations left') +
        ' = ' +
        [...valid, ...terms].join(' && ') +
        ' ? floor(' +
        available +
        '/' +
        debit +
        ') : "—"'
    )
  }
  batches('cost', ['사용량', 'Cost', reward ? 10 : undefined], (cost, tag) => {
    action(
      (reward ? tr('사용', 'Redeem') : tr('차감', 'Use')) + tag,
      [cost + '>0', available + '>=' + cost],
      [src + '=round(' + src + '-' + cost + ',8)']
    )
    outputs.push(
      'show ' +
        tr('더 필요한 양', 'Still needed') +
        tag +
        ' = ' +
        cost +
        '>0 ? max(0,' +
        cost +
        '-' +
        available +
        ') : "—"'
    )
  })
  if (!buttons.length || fields.length > 12) return null
  outputs.push('show ' + tr('현재', 'Current') + ' = ' + src)
  if (linked) outputs.push('show ' + tr('누적', 'Accumulated') + ' = ' + dest)
  if (valid.length)
    outputs.push(
      'alert !(' +
        valid.join(' && ') +
        ') => "' +
        tr('현재 값과 범위를 확인하세요', 'Check the balances and limits') +
        '"'
    )
  for (const role of roles) flags.add('effect-' + role)
  if (reward) flags.add('redemption')
  return { lines: [...fields, ...buttons, ...outputs], confidence: score }
}
