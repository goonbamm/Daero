import { valid } from './schema.js'
import { normalizeAlias, indexPatterns, bindPattern, compileRecipes } from './lines.js'
import { spokenNumbers } from './numbers.js'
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

const nativeNumbers = ['영', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉']
const nativeTens = ['열', '스물', '서른', '마흔', '쉰', '예순', '일흔', '여든', '아흔']
const units = { 십: 10, 백: 100, 천: 1000, 만: 10000 }
const numeral =
  /[\d영일이삼사오육칠팔구십백천만]+(?:\.\d+[만천백십]?)?|(?:열|스물|서른|마흔|쉰|예순|일흔|여든|아흔)(?:\s*(?:[한두세네]|다섯|여섯|일곱|여덟|아홉))?|스무|[한두세네]|다섯|여섯|일곱|여덟|아홉/
const valueBefore = (suffix) => new RegExp(`(${numeral.source})[-\\s]*(?:${suffix.source})`, 'i')

function number(value) {
  if (!value) return undefined
  if (nativeNumbers.includes(value)) return nativeNumbers.indexOf(value)
  if (value === '스무') return 20
  const tens = nativeTens.findIndex((word) => value.startsWith(word))
  if (tens >= 0) {
    const ones = value.slice(nativeTens[tens].length).trim()
    return 10 * (tens + 1) + (ones ? nativeNumbers.indexOf(ones) : 0)
  }
  let result = 0,
    group = 0,
    digit
  for (const token of value.match(/\d+(?:\.\d+)?|./gu)) {
    if (token === '만') {
      result += (group + (digit ?? 0) || 1) * 10000
      group = 0
    } else if (units[token]) {
      group += (digit ?? 1) * units[token]
    } else {
      digit = /\d/.test(token) ? Number(token) : '영일이삼사오육칠팔구'.indexOf(token)
      continue
    }
    digit = undefined
  }
  return result + group + (digit ?? 0)
}

const duration = valueBefore(
  /(시간|분|초|hours?\b|hrs?\b|h\b|minutes?\b|mins?\b|m\b|seconds?\b|secs?\b|s\b)/
)
const price = valueBefore(/원|won\b|krw\b/)
const party = valueBefore(/명|인(?!분)|people\b|persons?\b|friends\b|ways\b/)
const count = valueBefore(/잔|컵|회|개|번|세트|times\b|reps\b|glasses\b|cups\b/)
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
export function plan(input, previous = [], recipes = presets) {
  if (typeof input !== 'string' || input.length > 2000) return null
  if (!valid(previous)) return null
  const normalized = input
    .normalize()
    .trim()
    .replace(/[.!?。]+$/, '')
    .trim()
  const recipe = !/[{}]/.test(normalized) && recipes.get(normalizeAlias(normalized))
  if (recipe) return valid(recipe) ? structuredClone(recipe) : null
  const text = normalized
    .replace(/(?<=\d),(?=\d{3}(?:\D|$))/g, '')
    .replace(/(?<=[\d일이삼사오육칠팔구][만천백십])\s+(?=[\d일이삼사오육칠팔구])/g, '')
  // Reject implausible numeral runs before looking for a unit at every offset.
  if (!text || /[\d영일이삼사오육칠팔구십백천만]{20}/.test(text)) return null
  const expression = text.match(/^(.{0,28}?(?:계산기|calculator))\s*[:：]\s*(.+)$/i)
  if (expression) {
    const app = [{ type: 'calculator', title: expression[1], formula: expression[2] }]
    return valid(app) ? app : null
  }
  const custom = table(text)
  if (custom) return valid(custom) ? custom : null
  if (negated.test(text)) return null
  const matches = Object.entries(intents)
    .map(([type, pattern]) => ({ type, match: text.match(pattern) }))
    .filter(({ match }) => match)
    .sort((a, b) => a.match.index - b.match.index)

  const numeric = numericText(text)
  if (numeric === null) return null
  const resolved = pattern(numeric, recipes)
  if (resolved !== undefined) return resolved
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
