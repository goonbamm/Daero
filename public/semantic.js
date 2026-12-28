import { inferQuery } from './intent-records.js'
import { compileOutline } from './outline.js'
import { isName } from './expr.js'
import { mentionsMedication, missingCapability } from './capabilities.js'
import { predict, words, features, lemma } from './semantic-features.js'
import { vocabulary, lexicon, weights } from './semantic-weights.js'

const known = new Set(vocabulary)
const anchors = new Set(lexicon)
const byWord = /^(?:별|별로(?:는|도)?|마다(?:의)?|끼리|묶어(?:서)?|나눠(?:서)?|구분해(?:서)?)$/
const reduction = new Set(['sum', 'mean', 'max', 'min', 'count', 'delta'])
const join = /(?:와|과|하고|이랑|랑)$/
const context =
  /^(?:때|차례|주말|시|일|회|달|년|주|매달|매주|날마다|것|게|다|매|건|번|개|내|몇|모든|이|좀|좀더|전체|각각|매일|각|같이|그|다른|제일|가장|한|어느|어떤|얼마|그리고|또는|일단|늘|종종|따로|하나씩|이거|여기|여기에|수시로|서로|꾸준히|자주|보통|정도|나온|궁금한|전부|모두|새로|각자|나눠서|모아|모은|한번에|데이터|기록한|쓴|있어|중|중에|나온|대해서|얼마나|정리한|총합한|기준으로|통틀어|서로|표로|잘|저장한|입력한|입력하고|재고를|날짜순으로)$/
const nonNoun =
  /(?:구해|항상|구하고|싶은|어떻게|몇인지|원해|비교|하고싶|싶어|해줘|하는지|하는데|했어|하고서|으니까|했는데|에서|했을|되는지|받은|기록해|비교해|알려|보여|보려|보고파|인가요|나온|봤던|되는|보는|있을까|했는지|하려고|려고|해둔|얼마나|볼래|궁금|봤으면|싶다|집계한|쌓아둔|내고|얼마인지|있게|된|하는|했나|많이|있던|했지|할까|볼까|측정한|비교한|관찰한|되나|찾아|뽑아|나와|얼만지|해볼래|아는지|알아|뭔지|할지|였는지|했으면|싶은데|있으면|해보자|해봐|적은|적어둔|있어|나오는|무엇인지|마다|여부|않게|없이)$/
// Remove Korean case suffixes after decoding. A field can itself end in
// 이/가 or 의. A lone particle must never invent an empty identifier.
function noun(s) {
  if (!s || s.length === 1) return s
  if (
    /(?:길이|높이|넓이|깊이|두께|나이|차이|크기|회의|단가|정가|원가|작가|화가|농가|국가|휴가|평가|주가|사과|결과|성과|번호|수치|사이|데이터)$/.test(
      s
    )
  )
    return s
  return s.replace(
    /(?:에서는|끼리|에서의|에서|하고|이랑|들의|으로|랑|이나|와|과|의|은|는|을|를|이|가|만)$/u,
    ''
  )
}

function groups(tokens, tags) {
  const by = []
  const used = new Set()
  const take = (i, clean) => {
    const term = clean ? noun(tokens[i]) : tokens[i]
    if (!term || used.has(i) || context.test(term) || nonNoun.test(term) || !isName(term)) return
    if (!by.includes(term)) by.unshift(term)
    used.add(i)
  }
  for (let i = tokens.length - 1; i >= 0; i--) {
    if (byWord.test(tokens[i]) && i > 0) {
      const split = /^(?:나눠|묶어|구분)/u.test(tokens[i])
      if (split && tags[i - 1] !== 'key') continue
      if (split) tokens[i - 1] = tokens[i - 1].replace(/으로$|로$/, '')
      take(i - 1, split)
      if (i > 1 && join.test(tokens[i - 2]) && tags[i - 2] === 'key') take(i - 2, true)
    }
  }
  if (!by.length) {
    const i = tokens.findIndex((w) => /^(각|어느|어떤)$/.test(w))
    if (i >= 0 && i + 1 < tokens.length && ['field', 'key'].includes(tags[i + 1])) take(i + 1, true)
  }
  return { by, used }
}

function readSlots(tokens, tags, used) {
  const operations = [],
    fields = []
  let order
  for (let i = 0; i < tokens.length; i++) {
    if (used.has(i) || byWord.test(tokens[i])) continue
    const role = tags[i],
      word = tokens[i]
    // Only copy a noun span. Require a supported lexical head for
    // functions, so unknown content can never become an operator.
    const anchored = lemma(word, anchors)
    const suffix =
      /^(?:수|건수)[은는을를이가의와과]?$/.test(word) &&
      fields.at(-1)?.end === i - 1 &&
      (operations.some((m) => m.op !== 'count') ||
        tags.slice(i + 1).some((t) => reduction.has(t) && t !== 'count'))
    if (anchored && !suffix) {
      if (reduction.has(role)) operations.push({ op: role, at: i })
      if (role === 'asc' || role === 'desc') order = { op: role, at: i }
      continue
    }
    if (!suffix && (!['key', 'field'].includes(role) || context.test(word) || nonNoun.test(word)))
      continue
    const value = noun(word)
    if (!value || !isName(value) || (context.test(value) && !suffix)) continue
    const prev = fields.at(-1)
    if (prev && prev.end === i - 1 && !join.test(tokens[i - 1]) && prev.end - prev.start < 2) {
      prev.name += '_' + value
      prev.end = i
    } else fields.push({ name: value, start: i, end: i })
    fields.at(-1).linked = join.test(word)
  }
  return { operations, fields, order }
}

// Monotone alignment of operations and copied spans. A field may fan out
// to several reducers; two equally close metrics prefer distinct fields.
function bind(ops, fields) {
  if (!ops.length) return []
  if (!fields.length) return null
  let paths = [{ cost: 0, indices: [] }]
  for (const operation of ops) {
    paths = fields.map(({ start, end }, i) => {
      const distance = Math.min(Math.abs(start - operation.at), Math.abs(end - operation.at))
      const best = paths
        .filter((p) => (p.indices.at(-1) ?? 0) <= i)
        .map((p) => ({
          cost: p.cost + distance + (p.indices.at(-1) === i ? 3 : 0),
          indices: [...p.indices, i],
        }))
        .sort((a, b) => a.cost - b.cost)[0]
      return best
    })
  }
  const best = paths.sort((a, b) => a.cost - b.cost)[0]
  if (best.cost > ops.length * 6) return null
  return best.indices.map((i) => fields[i].name)
}

function summarize(by, slots) {
  const { fields, operations, order } = slots
  if (!operations.length || operations.length > 6 || fields.length > 12) return null
  const numeric = operations.filter((m) => m.op !== 'count')
  if (numeric.length === 1) {
    // A shared operation can apply to a coordinated list of measures.
    const field = fields.find((f, i) => f.linked && fields[i + 1])
    if (field) operations.push({ ...numeric[0], at: field.end + 1 })
  }
  const bound = bind(
    operations.filter((m) => m.op !== 'count'),
    fields
  )
  if (!bound) return null
  const outputs = operations.map(({ op, at }) => ({
    op,
    at,
    key: op === 'count' ? null : bound.shift(),
  }))
  const measures = [...new Set(outputs.map((o) => o.key).filter(Boolean))]
  const steps = [...new Set(outputs.map(({ op, key }) => (key ? op + ' ' + key : op)))]
  if (order) {
    const target = outputs.sort((a, b) => Math.abs(a.at - order.at) - Math.abs(b.at - order.at))[0]
    const ref = target.key ? target.op + ':' + target.key : 'count'
    steps.push(order.op + ' ' + ref)
  }
  return [[...by, ...measures.map((k) => k + '#')].join(' '), 'by ' + by.join(' '), ...steps]
}

function design(steps, caption) {
  const outline = steps.join(' | ')
  const source = compileOutline(outline, caption)
  if (!source) return null
  return Object.freeze({
    source,
    outline,
    caption,
    isolated: true,
    // Only a query revision may reuse this identity. An independent request
    // for an identical schema must start with its own empty data.
    ownerToken: Object.freeze({}),
    features: Object.freeze([
      'learned:composition',
      ...steps.slice(1).map((s) => 'op:' + s.split(' ')[0]),
    ]),
    examples: Object.freeze([]),
    score: 0.8,
  })
}

// Split only at an explicit grouping phrase. The first decoder can
// provide predicates, but cannot supply the grouping or the metrics.
function splitScope(text) {
  const split = text.match(
    /^(.+?)\s+((?:[가-힣]+(?:과|와|이랑|하고)\s+)?[\p{L}]+\s*(?:별(?:로)?|마다)(?:\s|,).+)$/u
  )
  if (
    !split ||
    !/(?:[가-힣]인(?:,|\s|$)|이었던|였던|인것만|[가-힣]이고|넘는|미만|이상|이하|초과|인\s*.+만)/.test(
      split[1]
    )
  )
    return { body: text, where: [] }
  const result = inferQuery(split[1], 'count')
  if (!result || result.query.op !== 'count') return null
  return { body: split[2], where: result.query.where }
}

function scopeSteps(steps, where) {
  const operators = { '=': '일치', '<': '미만', '>': '초과', '<=': '이하', '>=': '이상' }
  for (const { column, cmp, value } of where) {
    const field = column.replaceAll(' ', '_')
    if (!isName(field) || !Object.hasOwn(operators, cmp)) return null
    const decl = field + (cmp === '=' ? '' : '#')
    if (!steps[0].split(' ').includes(decl)) steps[0] += ' ' + decl
    steps.push(['where', field, cmp, operators[cmp] + '_' + field, value].join(' '))
  }
  return steps
}

/** Copy names, predict column roles and bind operations before the VM
 * compiler checks types, capabilities, references and resource limits. */
export function composeGoal(text, priorOutline) {
  if (
    typeof text !== 'string' ||
    text.length > 256 ||
    !/[가-힣]/.test(text) ||
    /[^\p{L}\d\s,，.?!~。·“”‘’'"]/u.test(text) ||
    /[\p{Cc}\p{Zp}\p{Zl}]/u.test(text) ||
    mentionsMedication(text) ||
    missingCapability(text)
  )
    return null
  if (
    !/별|마다|끼리|묶어|나눠|구분해|각|어느|어떤|기한|마감|완료|처리한|끝낸|끝났|끝난|미완|입고|재고/.test(
      text
    )
  )
    return null
  const scoped = splitScope(text)
  if (!scoped || /\d/.test(scoped.body)) return null
  const compact = scoped.body.replace(/\s/g, '')
  if (
    /버튼|계산기|타이머|촬영|실시간|송금|카메라|연동|문자보내|비밀번호|정보가져|불러와|진단|자동으로|알림|알려줄때|동기화|삭제해|수정해|바꿔|빼고|제외|말고|또는|중에서|중앙값|이상|이하|초과|미만|비율|나누기|차감|표준편차|중간값|가중|증감률|평균의평균|퍼센트/.test(
      compact
    )
  )
    return null
  const tokens = words(scoped.body)
  if (tokens.length > 52) return null
  const tags = predict(features(tokens, known, anchors), weights)
  const { by, used } = groups(tokens, tags)
  const slots = readSlots(tokens, tags, used)
  if (by.length) {
    const summary = summarize(by, slots)
    const steps = summary && scopeSteps(summary, scoped.where)
    if (steps) {
      // Carry a previously validated calendar scope into the aggregate.
      // Recompile everything, including dates and any name collisions.
      const previous = priorOutline?.split(' | ') ?? []
      const period = previous.find((s) => s.startsWith('during '))
      if (period && scoped.where.length) {
        const date = period.split(' ')[1] + '@'
        if (!previous[0].split(' ').includes(date)) return null
        steps[0] += ' ' + date
        steps.push(period, ...previous.filter((s) => s.startsWith('note ')))
      }
      return design(steps, by.join(' · ') + '별 집계')
    }
    if (scoped.where.length) return null
    if (tags.includes('signed') && /재고|입출고|입고|출고/.test(compact)) {
      const keys = by.join(' ')
      return design(
        [keys + ' 수량#1', 'by ' + keys, 'sum 수량', 'signed 수량'],
        by.join(' · ') + '별 잔량'
      )
    }
  }
  if (tags.includes('done') && /끝낸|처리한|마친|완료|미완료/.test(compact)) {
    const dated = tags.includes('deadline')
    const item = tokens[tags.indexOf('done') + 1]
    const name = item && noun(item)
    const label =
      name &&
      !/^(?:것|거|건|뒤|후|다음|일도|항목들|알고|체크|따로)$/.test(name) &&
      isName(name) &&
      !nonNoun.test(name)
        ? name
        : '항목'
    const steps = dated ? [label + ' 기한@', 'asc 기한'] : [label]
    if (tags.includes('unique')) steps.push('unique ' + label)
    steps.push('done')
    return design(steps, label.replaceAll('_', ' ') + ' · 진행 상황')
  }
  return null
}
