import { isName } from './expr.js'

// These are grammatical binders. The names on their left and right are open
// vocabulary. They are checked as identifiers, never interpolated as syntax.
// A per-observation ratio and the ratio of two totals have different
// meanings. Only the former is supported by this projection.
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
function formula(text) {
  const a = text.match(
    /(?:^|[\s,])([가-힣a-zA-Z0-9]{1,15}?)\s*(?:대비|한\s*단위당)\s*([가-힣a-zA-Z0-9]{1,15}?)(?:의|이|가|은|는|을|를)?(?=[\s,.?!]|$)/
  )
  if (a) return { names: [a[1], a[2]], label: '단위당_값', type: 'ratio' }
  const b = text.match(
    /(?:^|[\s,])([가-힣a-zA-Z0-9]{1,15}?)(?:와|과|이랑|랑)\s*([가-힣a-zA-Z0-9]{1,15}?)(?:의)?\s*(?:절대\s*)?차이/
  )
  if (b) return { names: [b[1], b[2]], label: '차이', type: 'difference' }
  const d = text.match(
    /(?:^|[\s,])([가-힣a-zA-Z0-9]{1,15}?)에서\s*([가-힣a-zA-Z0-9]{1,15}?)(?:을|를)\s*(?:뺀|제외한)/
  )
  if (d) return { names: [d[1], d[2]], label: '차감_후', type: 'subtract' }
  return null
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
  const f = formula(text)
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
  const ranked = has('high', 'low', 'order', 'extreme') && !/평균과|평균이랑/.test(raw)
  if (shown.length > 1 && ranked) return null
  const r = new Relation((group.length ? group.join(' · ') + '별 ' : '') + shown.join(' · '))
  for (const k of group) r.field(k)
  const day = daily ? r.field('날짜', '@') : null
  for (const k of fields) r.field(k, '#')
  if (f) {
    const [a, b] = fields
    if (f.type === 'ratio') {
      r.step('require', a + '>0')
      r.step('let', f.label + '=' + b + '/' + a)
      r.step('note', '각 기록에서 ' + b + ' 값을 ' + a + ' 값으로 나눠요.')
    } else if (f.type === 'difference') {
      r.step('let', f.label + '=abs(' + a + '-' + b + ')')
      r.step('note', '두 값의 차이는 양수 또는 0으로 계산합니다.')
    } else r.step('let', f.label + '=' + a + '-' + b)
  }
  if (day && c.unique) r.step('unique', ...group, day)
  const op = has('mean') ? 'mean' : has('sum') ? 'sum' : has('delta') && !f ? 'delta' : null
  if (op) {
    if (group.length) r.step('by', ...group)
    for (const k of shown) r.step(op, k)
  }
  if (ranked && (!op || group.length))
    r.step(c.lower || /오름차순/.test(raw) ? 'asc' : 'desc', shown[0])
  return r
}
