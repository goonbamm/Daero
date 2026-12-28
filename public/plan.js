import { missingCapability } from './capabilities.js'
import { reviseQuery } from './query.js'
import { synthesize } from './synthesis.js'
import { proposeGoal } from './goals.js'
import { questionReady } from './questions.js'
import { weighted } from './records.js'
import { valid, markProposal, proposalFor } from './schema.js'
import { normalizeAlias, indexPatterns, bindPattern, compileRecipes } from './lines.js'
import { spokenNumbers, numeral, number } from './numbers.js'
import catalog from './recipes.js'

const presets = new Map(catalog)
// Only maps privately owned by a planner are cached. A caller-supplied
// Map can change between plan() calls.
const indexes = new WeakMap([[presets, indexPatterns(presets)]])
export function createPlanner(markdown = '') {
  const added = compileRecipes(markdown)
  const recipes = new Map(presets)
  for (const [alias, app] of added) {
    if (recipes.has(alias)) throw new SyntaxError('Duplicate built-in alias')
    recipes.set(alias, app)
  }
  indexes.set(recipes, indexPatterns(recipes))
  return Object.freeze({
    aliases: Object.freeze([...added.keys()]),
    planner: (text, base) => plan(text, base, recipes),
    interimPlanner: (text, base) => plan(text, base, recipes, true),
    guard: (text, next, base) => ready(text, next, base, recipes),
  })
}

// A small, deterministic planner for interim transcripts. Pass the last committed
// plan on every call, including when a recognizer revises an earlier word.
const intents = {
  timer: /타이머|[뽀포]모도로|카운트\s*다운|집중\s*시간|\b(?:timer|pomodoro|countdown)\b/i,
  checklist:
    /체크\s*리스트|(?:할\s*일|장\s*보기|투두)(?:\s*(?:목록|(?:체크\s*)?리스트))?|\b(?:shopping list|checklist|to[ -]?do(?: list)?)\b/i,
  split: /더치\s*페이|정산|[nN엔]빵|나눠\s*내|\b(?:split|bill splitter)\b/i,
  counter: /카운터|카운팅|계수기|횟수|\b(?:counter|count up)\b/i,
  notes: /메모(?:\s*장)?|노트(?!북)|\b(?:notes?|note ?pad|memo)\b/i,
  tracker: /가계부|(?:지출|소비)\s*(?:기록|관리|내역)|\bexpense tracker\b/i,
}

const append = /추가|붙여|도\s*(?:만들|보여|넣어|띄워)|옆에|\b(?:add|include|append|alongside)\b/i
const remove = /빼|제거|삭제|없애|지워|\b(?:remove|delete|close)\b/i
const edit = /바꿔|바꾸|바꿨|변경|수정|조정|\b(?:change|update|set)\b/i

const valueBefore = (suffix) => new RegExp(`(${numeral.source})[-\\s]*(?:${suffix.source})`, 'i')

const duration = valueBefore(
  /(시간|분|초|hours?\b|hrs?\b|h\b|minutes?\b|mins?\b|m\b|seconds?\b|secs?\b|s\b)/
)
const price = valueBefore(/원|won\b|krw\b/)
const party = valueBefore(/명|인(?!분)|people\b|persons?\b|friends\b|ways\b/)
const count = valueBefore(/잔|컵|회|개(?!\s*월)|번|세트|times\b|reps\b|glasses\b|cups\b/)
const goal = /(?:목표[는를]?|goal|count to|카운터|counter)\s*[:=]?\s*(\d+)/i

function durations(text) {
  const times = []
  let last = 0,
    previousScale = 0
  for (const match of text.matchAll(new RegExp(duration, 'ig'))) {
    const [, value, unit] = match
    const scale = /시간|h/i.test(unit) ? 3600 : /분|m/i.test(unit) ? 60 : 1
    const seconds = Math.round(number(value) * scale)
    const gap = text.slice(last, match.index).trim()
    if (/아니|말고|\b(?:no|actually|rather|instead|make that)\b/i.test(gap) && times.length)
      times[times.length - 1] = seconds
    else if (scale < previousScale && (!gap || gap === 'and')) times[times.length - 1] += seconds
    else times.push(seconds)
    previousScale = scale
    last = match.index + match[0].length
  }
  if (
    times.length === 1 &&
    /휴식|쉬는|\bbreak\b|\brest\b/i.test(text) &&
    !/집중|focus/i.test(text)
  ) {
    return { rest: times[0] }
  }
  return { seconds: times[0], rest: times[1] }
}

function listItems(text, match, standalone) {
  const tail = match
    ? text
        .slice(match.index + match[0].length)
        .trimStart()
        .replace(/^(?:에서도|에는|에서|에|로|을|를|도|만(?=\s)|[.]|add\b|remove\b)/i, '')
    : text
  // Avoid treating unfinished coordination as a task label. A colon opts
  // into literal labels even if the first label starts with a conjunction.
  if (
    /^\s*(?:(?:for|of|please|and|or|on the side)\b|(?:와|과|랑|하고|그리고|및|도)(?:\s|$|\d))/i.test(
      tail
    )
  )
    return []
  if (/^,\s*please$/i.test(tail)) return []
  // A relative clause describes the reason for a checklist. A literal
  // item list can still use a colon or commas, including sentence items.
  if (!/[:：,，;\n]/.test(tail) && /^(?:할\s*때|하다\s*보|중에|하는데|하는\s*동안|도중)/.test(tail))
    return []
  const colon = tail.search(/[:：]/)
  let labels = (colon === -1 ? tail : tail.slice(colon + 1))
    .replace(
      /(?:을|를|도)?\s*(?:추가|넣어|만들어|만들기|보여|생성|빼|없애|삭제|지워|제거|띄워).*$/,
      ''
    )
    .trim()
  if (/^(?:좀|같이|함께|한\s*화면에|가?\s*필요해|만들었.*|please|too)$/.test(labels)) labels = ''
  // In "timer, checklist", the words before the comma name widgets, not items.
  if (!labels && match && standalone) {
    const before = text.slice(0, match.index).trim()
    const operation = before.match(/^(?:add|remove) (.+) (?:to|from)(?: the)?$/i)
    labels = operation?.[1] ?? (/[,，]/.test(before) ? before : '')
  }
  return labels
    .split(/[,，;\n]/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function tracker() {
  return {
    type: 'tracker',
    title: '지출 기록',
    fields: [
      { label: '항목', kind: 'text' },
      { label: '금액', kind: 'number', unit: '원' },
    ],
  }
}

// Extract a user-defined schema before matching ordinary keywords. Column
// names such as "횟수" and "메모" should not create extra widgets.
function table(text) {
  const match = text.match(
    /^(.{1,32}?(?:기록표|관리표|장부|tracker))(?:에(?:는)?\s*|\s*[:：]\s*)(.+)$/i
  )
  if (!match) return null
  const fields = match[2]
    .replace(/\s*(?:넣어|추가해|만들어).*$/, '')
    .split(/[,，]/)
    .map((part) => {
      const parsed = part.trim().match(/^([^()]+?)\s*(?:\(([^()]+)\))?$/)
      if (!parsed) return null
      const label = parsed[1].trim()
      const hint = parsed[2]?.trim()
      if (hint === '날짜' || (!hint && /날짜|일자|date/i.test(label)))
        return { label, kind: 'date' }
      if (hint === '텍스트') return { label, kind: 'text' }
      if (
        hint ||
        /금액|횟수|무게|거리|비용|가격|수량|점수|칼로리|매출|지출|개수|시간|숫자/.test(label)
      ) {
        return { label, kind: 'number', ...(hint && hint !== '숫자' ? { unit: hint } : {}) }
      }
      return { label, kind: 'text' }
    })
  return [{ type: 'tracker', title: match[1].trim(), fields }]
}

const negated =
  /지\s*마(?:세요|라|요)?(?:\s|$)|필요\s*없|\b(?:do not|don't|dont|never|no need to)\b/i
function numericText(text) {
  return spokenNumbers(text.replace(/\[(\d{1,9})\]/g, '$1').replace(/(\d)\s+(?=[만천백십])/g, '$1'))
}

const koreanQuantity = new RegExp('(' + numeral.source + ')(?=\\s*(?:분|초|명|원|회|잔|개))', 'g')
function pattern(text, recipes) {
  if (!text || text.length > 256 || /[{}#]/.test(text)) return undefined
  const normalized = text.replace(koreanQuantity, (token) => String(number(token)))
  const index = indexes.get(recipes) ?? indexPatterns(recipes)
  return bindPattern(normalized, index)
}

// Evidence for reversible previews only. A final hypothesis is always planned
// in full. In particular, bare times often become walking distances.
export function ready(input, next, previous = [], recipes = presets) {
  if (typeof input !== 'string' || input.length > 2000) return false
  const text = input
    .trim()
    .replace(/[.!?。]+$/, '')
    .trim()
  if (recipes.has(normalizeAlias(text))) return true
  // A partial quantity can acquire a different meaning at the next syllable.
  // Do not offer editable values for an unfinished unit of measure.
  if (next.some((s) => s.type === 'program')) {
    if (/\d\s*(?:리|밀리|밀리리|킬로미|킬로그|퍼센|페이)$/u.test(text)) return false
    const proposal = proposalFor(next)
    if (proposal) {
      if (!questionReady(text, proposal.features)) return false
      // An area difference can contain 빼 (“subtract”) without referring to
      // deletion of a control. Keep actual removal commands confirmation-only.
      if (proposal.features.includes('geometry:difference') && !/삭제|없애|지워|제거/.test(text))
        return true
      // A generic log or an isolated object often becomes a more
      // specific operation in the next few syllables.
      const simple = proposal.features.every(
        (k) => ['amount', 'write'].includes(k) || k.startsWith('containers=')
      )
      if (
        simple &&
        !/추가|기록해|합계|총량|얼마나 썼|몇 개|필요|log|record|how many|total/i.test(text)
      )
        return false
      if (
        proposal.features.includes('money') &&
        proposal.features.includes('target') &&
        !/원|돈|저축|금액|비용|자금|금전|모금|기부|[0-9a-z$]/i.test(text)
      )
        return false
    }
    // Ranks and unfinished number words are not usable drink quantities.
    if (
      /물[을은]? |마시|음료/.test(text) &&
      /(?:\s[일이삼사오육칠팔구십한두세네입]$|\d\s*위(?:터|\s|$))/.test(text)
    )
      return false
  }
  if (next.some((v) => v.type === 'program') && !remove.test(text)) return true
  if (remove.test(text) || !next.length) return false
  // An interim mention of a tool already on screen is often the prefix of
  // an edit/removal. Never let that mention hide its siblings.
  const existing = next.every((s) => previous.some((old) => old.type === s.type))
  if (existing && next.length < previous.length) return false
  const numeric = numericText(text.replace(/(?<=\d),(?=\d{3}(?:\D|$))/g, ''))
  if (numeric === null) return false
  if (pattern(numeric, recipes)) return true
  return next.every((spec) => {
    const before = previous.find((s) => s.type === spec.type)
    if (before && JSON.stringify(before) === JSON.stringify(spec)) return true
    switch (spec.type) {
      case 'timer':
        return (
          (intents.timer.test(text) || /집중|focus/i.test(text) || (before && edit.test(text))) &&
          (duration.test(numeric) || /[뽀포]모도로|pomodoro/i.test(text))
        )
      case 'split':
        return (
          (price.test(numeric) || /split\s+\d/i.test(numeric) || Boolean(before)) &&
          (party.test(numeric) || /(?:between|among)\s+\d/i.test(numeric) || Boolean(before))
        )
      case 'counter':
        return (
          (count.test(numeric) || goal.test(numeric)) &&
          (intents.counter.test(text) || /물|water/i.test(text))
        )
      case 'tracker':
        return /지출|가계부|expense tracker/i.test(text) || spec.fields.length >= 2
      default:
        return true
    }
  })
}

// Returns a complete ordered surface, or null when a request is unsupported.
export function plan(input, previous = [], recipes = presets, interim = false) {
  if (typeof input !== 'string' || input.length > 2000) return null
  if (!valid(previous)) return null
  if (!recipes.has(normalizeAlias(input)) && !/[:：]/.test(input) && missingCapability(input))
    return null
  if (
    /(?:송금|전송|연동|문자\s*보내|알림\s*보내|카메라를?\s*(?:켜|사용)|자동\s*인식)/.test(input) &&
    !recipes.has(normalizeAlias(input)) &&
    !/[:：]/.test(input)
  )
    return null
  if (previous.length && !recipes.has(normalizeAlias(input))) {
    const query = reviseQuery(input, previous)
    if (query) return query
  }
  const known = direct(input, previous, recipes, interim)
  if (known === false) return null
  // A noun or a number in a longer goal may incidentally name a tool.
  // Keep explicit commands, edits and recipes separate from role inference.
  if (
    known?.length === 1 &&
    ['tracker', 'split', 'checklist', 'counter', 'notes'].includes(known[0].type) &&
    input.length >= 10 &&
    !/^(?:새로운?|새)?(?:을|를|으로|로)?(?:하나|좀)?(?:만들어|열어|보여|해|켜|띄워)?(?:줘|주세요|줄래|줘요)?[.?!]*$/.test(
      input.replace(intents[known[0].type], '').replace(/\s/g, '')
    ) &&
    !table(input) &&
    !recipes.has(normalizeAlias(input)) &&
    !/[:：]|체크\s*리스트|타이머|메모장|계산기|카운터|카운팅|계수기|더치\s*페이|제거|삭제|없애|취소/.test(
      input
    ) &&
    !previous.some((v) => v.type === known[0].type && /추가|수정|변경|바꿔|빼|지워/.test(input))
  ) {
    const implicit = proposeGoal(input, interim)
    // Opening a named ledger should preserve its entries. A relative
    // date and a display command (or its incomplete speech suffix) alone
    // are insufficient evidence to replace it with a new aggregate.
    if (
      known[0].type === 'tracker' &&
      implicit?.features.includes('op:during') &&
      !/합계|총|누적|통계|얼마|비교|평균|날짜|날마다|마다|별로|순위|정리|기간|집계|결산|합산|계산|분류|기록하|추가|남기|예산|한도|제한/.test(
        input.replace(intents.tracker, '').replace(/\s/g, '')
      )
    )
      return known
    if (implicit?.outline || implicit?.features.includes('purpose:people'))
      return markProposal([{ type: 'program', source: implicit.source }], implicit)
  }
  // A bare quantity can make "cut down to two cups" look like a request
  // for a counter. Keep explicit tools, personal recipes and edits first.
  if (
    known?.length === 1 &&
    ['counter', 'tracker'].includes(known[0].type) &&
    !recipes.has(normalizeAlias(input)) &&
    /별|마다|어느|어떤|\b(?:by|per|which|each)\b/i.test(input)
  ) {
    const comparison = proposeGoal(input, interim)
    if (comparison?.features.includes('groupBy'))
      return markProposal([{ type: 'program', source: comparison.source }], comparison)
  }
  // A count can also be an operand of a larger calculation.
  if (
    known?.length === 1 &&
    ['counter', 'split'].includes(known[0].type) &&
    !recipes.has(normalizeAlias(input)) &&
    !/카운터|카운팅|계수기|나눗셈|나누기|더치페이\s*계산기/.test(input) &&
    /평균|왕복|거리|소요|단가|이동|입장료|총량|가격|비용|요금|값이|얼마꼴|배송비|배달비|회비|식비|교통비|시간|몇\s*분|몇\s*번|몇\s*개|리터|잔액/.test(
      input
    )
  ) {
    const calculation = proposeGoal(input, interim)
    if (
      calculation?.features.some((f) =>
        /^(geometry|motion|intensity|arithmetic|money|batches|durations):/.test(f)
      )
    )
      return markProposal([{ type: 'program', source: calculation.source }], calculation)
  }
  const implicitCount =
    known?.length === 1 &&
    known[0].type === 'counter' &&
    !intents.counter.test(input) &&
    !recipes.has(normalizeAlias(input)) &&
    /싶|줄이|넘|이내|이하|이상|제한|목표|모아|채우|안 쓰|짝|안에|할래|잔까지|까지만|당\s*.+몇|\b(?:want|limit|cut|reduce|under|save|reach|goal|within|per)\b/i.test(
      input
    )
  const combinedBill =
    known?.length === 1 &&
    known[0].type === 'split' &&
    !recipes.has(normalizeAlias(input)) &&
    /팁|세금|부가세|세율|할인|\b(?:tip|discount|tax|vat)\b/i.test(input)
  const weightedSplit =
    known?.length === 1 &&
    known[0].type === 'split' &&
    !recipes.has(normalizeAlias(input)) &&
    weighted(input)
  if (known && !implicitCount && !combinedBill && !weightedSplit) return known
  const inferred = proposeGoal(input, interim)
  if (weightedSplit && !inferred?.features.includes('weighted')) return null
  if (
    combinedBill &&
    !weightedSplit &&
    (!inferred?.features.includes('portion=total/people') ||
      !inferred.features.some((k) => k.startsWith('total=')))
  )
    return null
  return inferred ? markProposal([{ type: 'program', source: inferred.source }], inferred) : known
}

function direct(input, previous, recipes, interim) {
  const normalized = input
    .normalize()
    .trim()
    .replace(/[.!?。]+$/, '')
    .trim()
  // An authored question can include its own punctuation. Try that exact
  // alias before accepting the recognizer's punctuation-free variant.
  const recipe =
    !/[{}]/.test(normalized) &&
    (recipes.get(normalizeAlias(input)) ?? recipes.get(normalizeAlias(normalized)))
  if (recipe) return valid(recipe) ? structuredClone(recipe) : null
  const text = normalized
    .replace(/(?<=\d),(?=\d{3}(?:\D|$))/g, '')
    .replace(/(?<=[\d일이삼사오육칠팔구][만천백십])\s+(?=[\d일이삼사오육칠팔구])/g, '')
  // Reject implausible numeral runs before looking for a unit at every offset.
  if (!text || /[\d영일이삼사오육칠팔구십백천만]{20}/.test(text)) return null
  const prevSource = previous.find((s) => s.type === 'program')?.source
  const generated = synthesize(text, prevSource)
  if (generated) {
    if (!generated.source || (!generated.complete && !interim)) return null
    const program = { type: 'program', source: generated.source }
    const edit = prevSource && prevSource.split('\n')[0] === generated.source.split('\n')[0]
    return edit ? previous.map((s) => (s.type === 'program' ? program : s)) : [program]
  }
  const expression = text.match(/^(.{0,28}?(?:계산기|calculator))\s*[:：]\s*(.+)$/i)
  if (expression) {
    const app = [{ type: 'calculator', title: expression[1], formula: expression[2] }]
    return valid(app) ? app : false
  }
  const custom = table(text)
  if (custom) return valid(custom) ? custom : false
  if (negated.test(text)) return null
  const matches = Object.entries(intents)
    .map(([type, pattern]) => ({ type, match: text.match(pattern) }))
    .filter(({ match }) => match)
    .sort((a, b) => a.match.index - b.match.index)

  const numeric = numericText(text)
  if (numeric === null) return null
  const resolved = pattern(numeric, recipes)
  // A matched recipe with invalid arguments must decline the whole request.
  if (resolved !== undefined) return resolved ?? false
  const time = durations(numeric)
  const people = number(
    numeric.match(party)?.[1] ?? numeric.match(/(?:between|among)\s+(\d+)\b/i)?.[1]
  )
  const money = numeric.match(price)?.[1] ?? numeric.match(/(?:₩|krw\s*|split\s+)(\d+)/i)?.[1]
  // If the speaker explicitly starts a party size, do not guess a default
  // while the recognizer is still revising or has produced a homophone.
  if (people === undefined && intents.split.test(text) && /\b(?:between|among)\b/i.test(text))
    return null
  const amount = number(money)
  const target = number(numeric.match(count)?.[1] ?? numeric.match(goal)?.[1])
  const old = (type) => previous.find((spec) => spec.type === type)
  const adding = append.test(text),
    removing = remove.test(text)
  const implicit = matches.length === 0
  if (
    old('tracker') &&
    !removing &&
    /합계|총합|\btotal\b/i.test(text) &&
    (people || intents.split.test(text))
  ) {
    const amounts = old('tracker').fields.filter(
      (f) => f.kind === 'number' && (!f.unit || ['원', 'KRW'].includes(f.unit))
    )
    const named = amounts.filter((f) => text.includes(f.label))
    const selected = named.length ? named : amounts
    if (selected.length !== 1) return null
    const linked = {
      type: 'split',
      amount: { sum: selected[0].label },
      people: people ?? old('split')?.people ?? 4,
    }
    const result = [...previous.filter((s) => s.type !== 'split'), linked]
    return valid(result) ? result : null
  }
  if (implicit) {
    if (time.seconds != null || time.rest != null) {
      if (
        /거리|걸리|식당|도착|\b(?:away|drive|walk|flight|trip|movie|video|meeting|restaurant)\b/i.test(
          text
        )
      )
        return null
      if (
        old('timer') ||
        edit.test(text) ||
        /집중|쉬는|휴식|focus|break/i.test(text) ||
        !numeric.replace(new RegExp(duration, 'ig'), '').replace(/\b(?:and|please)\b|[\s,]+/gi, '')
      ) {
        matches.push({ type: 'timer' })
      }
    }
    if (
      (people != null && amount != null) ||
      (old('split') && (people != null || amount != null))
    ) {
      matches.push({ type: 'split' })
    }
    // A quantity alone cannot describe a multi-step request. In particular,
    // avoid accepting a simple counter while dropping additional actions.
    if (
      target != null &&
      !old('counter') &&
      /(?:할|갈|올|는|질|을|를|날|릴)\s*때|조건|못\s*하게|[가-힣]면(?:\s|$)|계산|얼마|몇\s*(?:개|번|회)|\b(?:when|unless|until|if|compute|calculate|how many)\b/i.test(
        text
      )
    )
      return null
    if (target != null || /물\s*마시기/.test(text)) matches.push({ type: 'counter' })
    if (!matches.length && old('checklist') && (adding || removing))
      matches.push({ type: 'checklist' })
    if (!matches.length) return null
  }

  const list = matches.find((entry) => entry.type === 'checklist')
  const items =
    list && matches.at(-1) === list ? listItems(text, list.match, matches.length === 1) : []
  if (removing && !items.length) {
    const remaining = previous.filter((spec) => !matches.some((entry) => entry.type === spec.type))
    return remaining.length < previous.length && valid(remaining) ? remaining : null
  }

  const editingDuration =
    matches.length === 1 &&
    matches[0].type === 'timer' &&
    /집중\s*시간|휴식\s*시간|focus time|break time/i.test(text)
  const merge =
    adding ||
    removing ||
    ((implicit || editingDuration || edit.test(text)) && matches.some(({ type }) => old(type)))
  const result = merge ? [...previous] : []
  for (const { type } of matches) {
    const base = merge && old(type)
    let spec
    switch (type) {
      case 'timer':
        spec = {
          type,
          seconds: time.seconds ?? base?.seconds ?? 1500,
          rest: time.rest ?? base?.rest ?? 300,
        }
        break
      case 'split':
        spec = {
          type,
          amount: amount ?? base?.amount ?? 120000,
          people: people ?? base?.people ?? 4,
        }
        break
      case 'counter':
        spec = { type, goal: target ?? base?.goal ?? 10 }
        break
      case 'checklist': {
        const existing = base?.items ?? []
        const next = removing
          ? existing.filter((item) => !items.includes(item))
          : [...new Set([...existing, ...items])]
        spec = { type, items: next }
        break
      }
      case 'tracker':
        spec = tracker()
        break
      case 'notes':
        spec = { type }
        break
    }
    const index = result.findIndex((entry) => entry.type === type)
    if (index >= 0) result[index] = spec
    else result.push(spec)
  }
  return valid(result) ? result : null
}
