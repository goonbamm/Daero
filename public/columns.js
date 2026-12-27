import { isName } from './expr.js'

// These are grammatical binders. The names on their left and right are open
// vocabulary. They are checked as identifiers, never interpolated as syntax.
// A per-observation ratio and the ratio of two totals have different
// meanings. Resolve the scope of both quantities before deriving a row.
const noun = /^[a-zA-Z가-힣][a-zA-Z가-힣0-9]{0,14}$/
const cue =
  /^(?:제일|가장|같은|어느|어떤|지금|언제|일자|날짜|날자|매일|하루|저번|한번만|떨어진|나중에|자동|총|평균|최대|최소|합계|가장높은|얼마|내가|열심히|누가|같은날|항상|기록하고|일정한|어디|얼마나|있어|원래|듣고|내고|쌓아|높은|낮은|많은|적은|싶어|하고|날마다|직전|이전|때마다|하고싶어|할때|그중|오름차순|내림차순)$/
function safe(s) {
  return Boolean(s && noun.test(s) && isName(s) && !cue.test(s))
}

function axes(text) {
  const names = []
  // Keep up to two explicit dimensions, including A와 B별 or A별 B별.
  for (const m of text.matchAll(
    /(?:^|[\s,.])(?:([가-힣a-zA-Z0-9]{1,15}?)(?:와|과|이랑|랑|,)\s*)?([가-힣a-zA-Z0-9]{1,15}?)\s*별(?:로|은|을|의|(?=\s|$))/g
  )) {
    for (const key of m.slice(1)) if (safe(key) && !names.includes(key)) names.push(key)
  }
  return names
}
// Derive a scalar per observation by composing binary operations. The
// individual phrases only bind operands and operations, never a full app.
// Require Korean grammatical particles next to each open-vocabulary name.
// For "A에서 B를 빼고 C로 나눈" the latter verb operates on the previous
// result, so an unparenthesized A-B/C would be wrong.
const word = '([가-힣a-zA-Z][가-힣a-zA-Z0-9]{0,14}?)'
const prefix = '(?:^|[\\s,])'
const binders = [
  [
    new RegExp(
      prefix + word + '(?:에서|에)\\s*' + word + '(?:을|를)\\s*(빼|빼서|뺀|제외|더|곱|보태|합)'
    ),
    'verb',
  ],
  [
    new RegExp(
      prefix +
        word +
        '(?:과|와|랑|이랑)\\s*' +
        word +
        '(?:의|을|를)?\\s*(절대\\s*차이|차이|곱|합(?:산|친|한|을|이|의|(?=\\s|$))|더|빼)'
    ),
    'verb',
  ],
  [
    new RegExp(prefix + word + '(?:을|를)\\s*' + word + '(?:으로|로)\\s*(나누|나눈|나눠|곱)'),
    'verb',
  ],
  [
    new RegExp(
      prefix +
        word +
        '\\s*(?:대비|한\\s*단위당)\\s*' +
        word +
        '(?:의|이|가|은|는|을|를)?(?=[\\s,.?!]|$)'
    ),
    'relative',
  ],
]
const more = new RegExp(
  '^\\s*(?:(?:뒤|후|다음)(?:에)?\\s*)?(?:(?:값|결과)(?:에|에서|을|를)?\\s*)?(?:다시\\s*)?' +
    word +
    '(?:으로|로|을|를|와|과)\\s*(나누|나눈|나눠|빼|뺀|제외|더|곱|보태|합)'
)
const symbols = {
  나: '/',
  빼: '-',
  뺀: '-',
  제: '-',
  더: '+',
  곱: '*',
  보: '+',
  합: '+',
  차: 'abs',
  절: 'abs',
}
const titles = { '/': '단위당_값', '-': '차감_후', '*': '곱한_값', '+': '더한_값', abs: '차이' }
function derive(text) {
  // People often dictate compound counters with a space. Join the stem
  // only when the counter is followed by an unambiguous case particle.
  text = text.replace(
    /([가-힣a-zA-Z]{2,12})\s+(수|량|율|률|액|비|값|개수)(?=(?:으로|로|을|를|의|에|와|과|당|별|대비|만큼))/g,
    (whole, stem, suffix) =>
      /별로$|에서$|대비$|단위당$|한번만$|해서$|하고$|뒤에$|빼고$/.test(stem) ? whole : stem + suffix
  )
  let initial
  for (const [pattern, variant] of binders) {
    const m = text.match(pattern)
    if (!m || !safe(m[1]) || !safe(m[2])) continue
    if (!initial || initial.m.index > m.index) initial = { m, variant }
  }
  if (!initial) return null
  const { m, variant } = initial
  const names = [m[1], m[2]],
    guards = new Set()
  let value = variant === 'relative' ? names[1] : names[0],
    label,
    depth = 0
  const apply = (op, b) => {
    if (depth++) value = '(' + value + ')'
    if (op === '/') guards.add(b + '>0')
    value = op === 'abs' ? 'abs(' + value + '-' + b + ')' : value + op + b
    label = titles[op]
  }
  if (variant === 'relative') apply('/', names[0])
  else apply(symbols[m[3][0]], names[1])
  let tail = text.slice(m.index + m[0].length)
  for (;;) {
    // Consume only explicit links. Korean 명사 "합계" is a reduction,
    // not the sum of two operands.
    const link = tail.match(/^(?:하(?:고|여|면)|해(?:서)?|한|친|고|서|어서|면|아|준|서)?/)
    tail = tail.slice(link[0].length)
    const next = tail.match(more)
    if (!next) break
    if (!safe(next[1]) || depth >= 4) return null
    if (!names.includes(next[1])) names.push(next[1])
    apply(symbols[next[2][0]], next[1])
    tail = tail.slice(next[0].length)
  }
  // Never silently keep only a prefix if the speaker has named
  // another arithmetic operation beyond the understood expression.
  if (
    /(?:으로|로)\s*(?:나눈|나눠|나누|곱)|(?:을|를)\s*(?:더한|더하|빼|뺀|곱한|곱하|제외)/.test(tail)
  )
    return null
  // A label cannot shadow a field, and derived data must stay separate
  // from the raw observations used to compute it.
  if (depth > 1) label = '계산값'
  if (names.includes(label)) label = '계산_결과'
  return { names, value, label, guards: [...guards], tail, depth }
}

const boundOps = { 이상: 'ge', 이하: 'le', 미만: 'lt', 초과: 'gt' }
const cutoff =
  /(?:^|[^\d.])(\d+(?:\.\d+)?)\s*(?:원|점|개|분|초|회|명|배|kg|km|미터)?\s*(이상|이하|미만|초과)/
function outputRules(tail) {
  // A bound on an observation must not be silently turned into a bound on
  // a group. Accept only bounds that follow the aggregate they constrain.
  const tokens = [
    ...tail.matchAll(/평균|합계|합산|총합|최[댓대]값|최[솟소]값|최고치|최저치|최고값|최저값/g),
  ]
  if (tokens.length > 1) return null
  const t = tokens[0],
    name = t?.[0]
  const reduction = !name
    ? null
    : name === '평균'
      ? 'mean'
      : /^최[대댓고]/.test(name)
        ? 'max'
        : name.startsWith('최')
          ? 'min'
          : 'sum'
  const cap = tail.match(cutoff)
  if (cap && t && cap.index < t.index) return null
  if (cap && (!Number.isFinite(+cap[1]) || +cap[1] > 1e9)) return null
  const end = cap ? tail.slice(cap.index + cap[0].length) : tail
  const directions = [...end.matchAll(/높|큰|많|긴|낮|작|적은|적게|짧|빠른|오름차순|내림차순/g)]
  const last = directions.at(-1)?.[0]
  return {
    reduction,
    cap: cap ? { op: boundOps[cap[2]], value: +cap[1] } : null,
    direction: last ? (/낮|작|적|짧|빠른|오름/.test(last) ? 'asc' : 'desc') : null,
  }
}

// Bind both sides of a comparison to aggregates. A budget or a unit
// alone is insufficient to infer the order of these operations.
const chunk = '(?:(?:총|누적|전체)\\s*' + word + '|' + word + '(?:의)?\\s*(?:합계|총합|누계))'
const combinePattern = new RegExp(
  prefix +
    chunk +
    '\\s*(대비|에\\s*비해|에서|을|를|에)\\s*' +
    chunk +
    '(?:으로|로|이|가|을|를|은|는|의)?(?:\\s*(나눈|나누|나눠|곱한|곱하|더한|더하|뺀|빼))?(?=\\s|[.,?!]|$)'
)

function grouping(text) {
  const group = axes(text)
  if (group.length) return group
  const item =
    text.match(new RegExp(prefix + word + '마다(?=\\s|$)'))?.[1] ??
    text.match(new RegExp('(?:어떤|어느|무슨)\\s+' + word + '(?:이|가|의|에서)(?=\\s|$)'))?.[1]
  return item && safe(item) ? [item] : []
}

function combineTotals(text) {
  const grouped = text.replace(
    /([a-zA-Z가-힣]{1,13})\s+(수|량|액|개수|인원|시간|비용)(?=(?:을|를|이|가|은|는|대비|로|으로|에서|당|와|과|\s+(?:대비|합계|총합)))/g,
    (token, x, y) => (/^(?:총|누적|전체)$|별로$|대비$|에서$/.test(x) ? token : x + y)
  )
  const m = grouped.match(combinePattern)
  if (!m) return null
  const [, left1, left2, connect, right1, right2, verb] = m
  const left = left1 ?? left2,
    right = right1 ?? right2
  const relative = /대비|비해/.test(connect)
  const sign = relative ? '/' : symbols[verb?.[0]]
  if (
    !sign ||
    (relative && verb) ||
    (!relative &&
      (connect === '에서'
        ? sign !== '-'
        : connect === '에'
          ? !['+', '*'].includes(sign)
          : !['/', '*'].includes(sign)))
  )
    return { decline: true }
  const tail = grouped.slice(m.index + m[0].length)
  // Avoid taking a leading adjective as the entire second quantity.
  if (
    !/^\s*(?:$|[.,?!]|가장|제일|순위|높|낮|큰|작|많|적|긴|짧|오름|내림|어느|궁금|어떻|어떤|얼마|몇|좀|값|결과|비교|정리|보고|보여|알|확인|좋|같|각각|\d)/.test(
      tail
    )
  )
    return { decline: true }
  return { left, right, sign, relative, tail }
}

// A proportion needs both a population and the event observed within it.
// Bind open phrases when the speaker names them. A bare "rate" can be
// continuous, so only infer counts for explicit countable outcomes.
const sharePattern =
  /^(?:전체\s*)?([a-zA-Z가-힣]+(?:\s+[a-zA-Z가-힣]+){0,2}?)\s*중(?:에서|에)?\s+([a-zA-Z가-힣]+(?:\s+[a-zA-Z가-힣]+){0,2}?)\s*(?:비율|비중|백분율|건의\s*비율)(?:이|가|은|는|을|를)?(?=\s|[.,?!]|$)/
const outcomePattern =
  /(?:^|\s)(?:누적\s*|전체\s*)?(성공|실패|불량|폐기|회수|취소|재사용|발아|반품|통과|합격|정답|오답|선정|응답|도착|탈락|완료|승)[률율](?:이|가|은|는|을|를)?(?=\s|[.,?!]|$)/
function shares(text, group) {
  const rest = text
    .split(/별로?\s+|마다\s+|(?:어느|어떤|무슨)\s+[가-힣a-zA-Z]{1,15}(?:이|가|의|에서)\s+/)
    .at(-1)
  const pair = rest.match(sharePattern)
  const outcome = pair ? null : rest.match(outcomePattern)
  if (!pair && !outcome) return null
  if (outcome && !/누적|전체|%|퍼센트|횟수|건수|합계|모두합|비중/.test(rest)) return null
  const topic = outcome?.[1]
  const stem = (s) => s.trim().replace(/의$/, '').replaceAll(/\s+/g, '_')
  const population = pair ? stem(pair[1]) : topic === '승' ? '전체_경기' : '전체'
  const event = pair ? stem(pair[2]) : topic === '승' ? '이긴_경기' : topic
  const named = [population, event]
  if (
    named.some((s) => s.length > 13 || !isName(s) || group.includes(s)) ||
    event === population ||
    /금액|비용|수입|지출|면적|거리|온도|소득|점유|무게|질량|부피|농도|매출|이익|시간|사용량|금리|와_|과_|대비|_중_/.test(
      named.join(' ')
    )
  )
    return { decline: true }
  const found = pair ?? outcome
  if (!pair && rest.slice(0, found.index).trim()) return { decline: true }
  const suffix = pair || topic === '승' ? '_수' : '_건수'
  return {
    left: population + suffix,
    right: event + suffix,
    sign: '/',
    relative: true,
    percent: true,
    tail: rest.slice(found.index + found[0].length),
  }
}

// Resolve whether each row or each aggregate contributes one value.
// "어느 현장이 총 인원 대비 총 수확량이 가장 많지?" gives a group
// and two quantities without prescribing the controls or arithmetic.
export function pooled(c, Relation) {
  const { text, raw, has } = c
  if (has('medicine', 'care') || !/합계|총합|총|누적|전체|누계|비중|율|률/.test(raw)) return null
  const group = grouping(text)
  if (!group.length) return null
  const spec = combineTotals(text) ?? shares(text, group)
  if (!spec || spec.decline) return spec
  const { left, right, sign, relative, percent, tail } = spec
  const all = [...group, left, right]
  const reject = { decline: true }
  if (
    group.length > 2 ||
    (!percent && (!safe(left) || !safe(right))) ||
    new Set(all).size !== all.length ||
    (!percent && /비중|퍼센트|백분율|%/.test(raw)) ||
    /가중|평균|매일|하루|중복|이번|지난|주말|주중|제외|빼고|세금|이자|세후|전월|반올림|올림|버림|아닌|말고|예정|추정|추이|변화|증가|감소|변동|비교하지|누적하지|두번째|날짜|일자|직전|최근/.test(
      raw
    )
  )
    return reject
  const rules = outputRules(percent ? tail.replace(/%|퍼센트/g, '') : tail)
  if ((tail.match(/가장|제일|크[고면]|[높낮많적작짧길]고|오름차순|내림차순/g) ?? []).length > 1)
    return reject
  if (
    !rules ||
    rules.reduction ||
    /대비|더하|빼|곱|나누|나눈|나눠|차이|제곱|총액|제외|이후|이전|보다|이거나|또는|비율|비중|율|률|면서|그리고|동시에|하고싶고|[좋높낮많적작짧길]고/.test(
      tail
    )
  )
    return reject
  const cap = rules.cap
  if (
    c.facts.length !== (cap ? 1 : 0) ||
    (cap && c.facts[0]?.value !== cap.value) ||
    (percent && cap && (c.facts[0].kind !== 'percent' || cap.value > 100)) ||
    (/(?:미만|초과|이상|이하)/.test(raw) && !cap)
  )
    return reject
  const label = percent
    ? '비율_퍼센트'
    : sign === '/'
      ? '단위당_값'
      : sign === '-'
        ? '합계_차감_후'
        : '합계_계산값'
  const a = relative ? right : left,
    b = relative ? left : right
  const r = new Relation(group.join(' · ') + '별 ' + label.replaceAll('_', ' '))
  for (const k of group) r.field(k)
  for (const k of [left, right]) r.field(k, '#')
  if (percent) {
    r.step('require', left + '>0&&' + right + '>=0&&' + right + '<=' + left)
    for (const key of [left, right]) r.step('require', 'floor(' + key + ')==' + key)
    r.step('note', '각 묶음의 전체 건수와 그중 해당한 건수를 적으세요.')
  }
  r.step('by', ...group)
    .step('sum', left)
    .step('sum', right)
    .step('combine', label + '=' + a + sign + b + (percent ? '*100' : ''))
  if (sign !== '/') {
    r.step('note', '각 항목을 먼저 더한 뒤 합계끼리 계산해요.')
    r.step('note', a + ' 합계 ' + sign + ' ' + b + ' 합계')
  }
  if (cap) {
    const name = ['ge', 'gt'].includes(cap.op) ? '하한' : '상한'
    if (all.includes(name)) return reject
    r.step(cap.op, label, name + '=' + cap.value)
    r.given.add(name)
  }
  if (rules.direction) r.step(rules.direction, label)
  return r
}

function measures(text) {
  // Prefer an explicitly observed noun to the repeated form in the question.
  const phrase = text.match(
    /(?:^|[\s,])(?:([가-힣a-zA-Z0-9]{1,15}?)(?:와|과|랑|이랑)\s*)?([가-힣a-zA-Z0-9]{2,15}?)(?:을|를)\s*(?:적|기록|측정|저장|입력|재서|남기|남겨|모아)/
  )
  if (phrase) return phrase.slice(1).filter(Boolean)
  const prefix = text.match(
    /(?:평균|합계)\s+([가-힣a-zA-Z0-9]{2,15}?)(?:이|가|을|를|은|는)?(?=[\s,.?!]|$)/
  )
  if (prefix && safe(prefix[1])) return [prefix[1]]
  const suffix = text.match(/(?:^|[\s,])([가-힣a-zA-Z0-9]{2,15}?)(?:의)?\s+(?:평균|합계)/)
  if (suffix) return [suffix[1]]
  return []
}

export function projection(c, Relation) {
  const { has, raw, text } = c
  const f = derive(text)
  const rules = f ? outputRules(f.tail) : null
  if (f && !rules) return null
  const group = axes(text)
  if (!group.length && has('owner', 'person', 'place', 'budget', 'goal')) return null
  if (group.length > 2 || (!group.length && !has('log', 'repeat', 'date'))) return null
  if (
    !f &&
    (!has('mean', 'sum', 'delta') ||
      has(
        'score',
        'cost',
        'length',
        'quantity',
        'duration',
        'deadline',
        'stock',
        'movement',
        'clock',
        'care',
        'attendance',
        'page',
        'loan',
        'speed'
      ))
  )
    return null
  if (
    (!f && has('mean') && has('sum')) ||
    (f && /합계대비|총량대비|평균대비|이자|비중|백분율|퍼센트|비례/.test(raw))
  )
    return null
  // An unknown amount or a comparison attached to a different clause
  // cannot be copied to the filter.
  if (f && /\d/.test(text)) {
    const numbers = c.facts.filter((n) => !(n.value === 1 && /^(?:번|회|일)$/.test(n.unit)))
    if (
      numbers.length !== (rules.cap ? 1 : 0) ||
      (numbers[0] && numbers[0].value !== rules.cap.value)
    )
      return null
  }
  const fields = f?.names ?? measures(text)
  if (
    !fields.length ||
    fields.some((v) => !safe(v) || group.includes(v)) ||
    new Set(fields).size !== fields.length
  )
    return null
  const daily = has('date') || /하루(?:에)?(?:한|1)번|같은날/.test(raw)
  if (!f && !daily && c.legacy.includes('groupBy')) return null
  if (has('delta') && group.length && !f) return null
  const shown = f ? [f.label] : fields
  const ranked =
    !!rules?.direction || (has('high', 'low', 'order', 'extreme') && !/평균과|평균이랑/.test(raw))
  if (shown.length > 1 && ranked) return null
  const r = new Relation((group.length ? group.join(' · ') + '별 ' : '') + shown.join(' · '))
  for (const k of group) r.field(k)
  const day = daily ? r.field('날짜', '@') : null
  for (const k of fields) r.field(k, '#')
  if (f) {
    for (const guard of f.guards) r.step('require', guard)
    r.step('let', f.label + '=' + f.value)
    if (f.depth === 1 && f.label === '단위당_값')
      r.step('note', '각 기록에서 ' + f.value.replace('/', ' 값을 ') + ' 값으로 나눠요.')
    if (f.label === '차이') r.step('note', '두 값의 차이는 양수 또는 0으로 계산합니다.')
    if (f.depth > 1) r.step('note', '각 기록에서 먼저 계산한 뒤 결과를 모아요.')
  }
  if (day && c.unique) r.step('unique', ...group, day)
  const op =
    rules?.reduction ??
    (has('mean') ? 'mean' : has('sum') ? 'sum' : has('delta') && !f ? 'delta' : null)
  if (op) {
    if (group.length) r.step('by', ...group)
    for (const k of shown) r.step(op, k)
  }
  if (rules?.cap) {
    const cap = rules.cap
    if (op && !group.length) return null
    const name = cap.op === 'gt' || cap.op === 'ge' ? '하한' : '상한'
    r.step(cap.op, shown[0], name + '=' + cap.value)
    r.given.add(name)
  }
  if (ranked && (!op || group.length))
    r.step(rules?.direction ?? (c.lower || /오름차순/.test(raw) ? 'asc' : 'desc'), shown[0])
  return r
}
