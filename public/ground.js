// Ground quantities by copying spans. Never ask a classifier to reproduce
// an account balance, a target or a deadline digit by digit.
import { englishQuantity, number, numeral } from './numbers.js'

const english =
  '(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million)'
const numeric = new RegExp(
  '(?:[$₩€£]\\s*)?(?:\\b' + english + '(?:[ -]' + english + '){0,7}\\b|' + numeral.source + ')',
  'ig'
)
const units =
  /^(?:\s*)(시간|개월|퍼센트|킬로미터|키로미터|킬로그램|키로그램|밀리리터|리터|페이지|킬로|키로|미터|그램|달러|봉지|병|캔|팩|분|초|주|일|달|원|명|인분|인|잔|컵|권|쪽|장|개|회|칸|행|열|줄|석|자리|번|점|대|팀|조|마리|걸음|세트|일간|%|(?:percent|dollars?|bucks|won|people|persons?|teams?|groups?|days?|weeks?|months?|minutes?|hours?|seconds?|km|miles?|lit(?:re|er)s?|ml|l|kg|g|pages?|books?|cups?|glasses|mugs?|reps?|times?|steps?|laps?|rows?|seats?|columns?|cells?|m|cm)\b)/i

// Korean numbers can span words. Only join a scale to a numeric word.
// In "가격이 만 원", 이 belongs to the noun. In "이 만 원" it is two.
// Preserve "한" before round monetary units as an approximation marker.
function joinScales(gap, at, text) {
  const word = text.slice(Math.max(0, at - 40), at).match(/[\d가-힣.]+$/)?.[0] ?? ''
  return /^(?:[\d.영일이삼사오육칠팔구십백천만]+)$/.test(word) || /\d[십백천만]*$/.test(word)
    ? ''
    : gap
}

const kind = (unit, currency) => {
  if (currency || /^(?:원|달러|dollars?|won|bucks)$/i.test(unit)) return 'money'
  if (/^(?:일|주|달|개월|days?|weeks?|months?)$/i.test(unit)) return 'period'
  if (/^(?:명|인|people|persons?)$/i.test(unit)) return 'people'
  if (/^(?:팀|조|teams?|groups?)$/i.test(unit)) return 'groups'
  if (/^(?:%|퍼센트|percent)$/i.test(unit)) return 'percent'
  if (/^(?:시간|분|초|minutes?|hours?|seconds?)$/i.test(unit)) return 'duration'
  return 'quantity'
}
export function quantities(raw) {
  const text = raw
    .replace(/\[(\d{1,9})\]/g, '$1')
    .replace(/(?<=\d),(?=\d{3}(?:\D|$))/g, '')
    .replace(/\b(hundred|thousand|million)\s+and\s+(?=[a-z])/gi, '$1 ')
    .replace(/(?<![가-힣])한(?=[십백천만]\s*원(?:\s|[으이은을에쯤정씩]|$))/g, '한 ')
    .replace(/(?<=[십백천만])\s+(?=[일이삼사오육칠팔구](?:십|백|천|만))/g, joinScales)
    .replace(/(?<=[십백천만])\s+(?=\d)/g, joinScales)
    .replace(/(?<=[\d영일이삼사오육칠팔구십백천만])\s+(?=[십백천만])/g, joinScales)
    .replace(/(?<=[십백천만])일(?=간|에|째|내|까지|은|동안|\s|$)/g, ' 일')
    .replace(/(\d)일/g, '$1 일')
  const result = []
  for (const m of text.matchAll(numeric)) {
    const literal = m[0].replace(/^[$₩€£]\s*/, '')
    const currency = m[0] !== literal
    const hasDigit = /\d/.test(literal)
    const inEnglish = /[a-z]/i.test(literal)
    const left = text.slice(0, m.index)
    const right = text.slice(m.index + m[0].length)
    const unit = right.match(units)?.[1]?.toLowerCase() ?? ''
    // Do not read a syllable inside a noun as a number (사과, 모으고 싶어).
    if (!hasDigit && !inEnglish) {
      if (/[가-힣]$/.test(left) || (!unit && !currency)) continue
      // 이달 is the current month. Two months is 두 달 or 이 개월.
      if (literal === '이' && unit === '달' && right.startsWith('달')) continue
      if (literal === '이' && /^번(?:에|은|의|$|\s)/.test(right)) continue
      // 백팩 is also the ordinary noun for a backpack. Require a space
      // or digits before reading it as a hundred packs.
      if (literal === '백' && right.startsWith('팩')) continue
      const trailing = right.trim().slice(unit.length)
      if (
        /^[가-힣]/.test(trailing) &&
        !/^(?:을|를|씩|만|에|도|로|으로|까|보|이|마|은|는|간|안|내|하|받|넘|정|짜|였|부|중|더|모|되|남|쯤|적|의|당|가|했|과|와|바|나|아|야|다)/.test(
          trailing
        )
      )
        continue
    }
    const value = inEnglish ? englishQuantity(literal) : number(literal)
    if (!Number.isFinite(value) || value < 0 || value > 1e9)
      throw new RangeError('Ambiguous or unsupported quantity')
    result.push({
      value,
      unit,
      currency: currency ? m[0][0] : '',
      kind: kind(unit, currency),
      before: left.slice(-36),
      after: right.slice(0, 36),
    })
  }
  return result
}

// Keep titles short and stable across late changes in speech recognition.
export function titleOf(text) {
  const title = text
    .trim()
    .replace(/[^\p{L}\p{N} %$₩€£'·-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(
      /^(?:(?:i|we)(?:'d)? (?:just )?(?:want|need|would like|like)(?: to)? |help me |i'm trying to |요즘 |나는 |제가 |내가 )/i,
      ''
    )
    .trim()
  if (title.length <= 44) return title || 'Goal'
  return (
    title
      .slice(0, 42)
      .replace(/\s+\S*$/, '')
      .trim() + '…'
  )
}

// A decoder may accidentally copy only the leading digits of e.g. 12만 원.
// Give the local model a plain number when a scaled won literal is unambiguous.
// Keep the original if re-parsing changes any value, unit or its order.
export function normalizeWon(text) {
  if (!/\d/.test(text) || !/[만천백십]\s*(?:\d+\s*)?원/.test(text) || text.length > 320) return text
  try {
    const facts = (t) => quantities(t).map((n) => [n.value, n.unit, n.currency])
    const before = facts(text)
    const result = text.replace(
      /(?<![\d.,만천백십])(\d[\d,]*(?:\.\d+)?\s*[만천백십](?:\s*\d+\s*[천백십]?){0,4})\s*원/gu,
      (match, raw) => {
        const value = number(raw.replace(/[\s,]/g, ''))
        return before.some(([n, u]) => u === '원' && value === n) ? value + '원' : match
      }
    )
    return JSON.stringify(before) === JSON.stringify(facts(result)) ? result : text
  } catch {
    return text
  }
}

// A conservative presence check, not a correctness oracle. The title, field
// labels and strings cannot satisfy a numeric constraint. Equivalent formulas
// using scaled units can require manual review. Values can still be misused.
export function amountsIn(text) {
  if (text.length > 2000) return []
  try {
    return [
      ...new Set(
        quantities(text)
          .filter((n) => n.kind === 'money' && n.value > 0)
          .map((n) => n.value)
      ),
    ]
  } catch {
    return []
  }
}

// Two recognizers can spell one early noun differently while the stream
// still trails by a syllable. Keep the preview for a short grace period
// only when both ends agree, including all recognized quantities.
export function trailingHypothesis(draft, incoming) {
  const key = (s) => s.toLowerCase().replace(/[\s.,!?。]/g, '')
  const a = key(draft),
    b = key(incoming)
  if (
    b.length < 7 ||
    a.length <= b.length ||
    a.length > b.length + 3 ||
    !a.startsWith(b.slice(0, 2)) ||
    !a.slice(0, b.length).endsWith(b.slice(-3)) ||
    /말고|아니|지마|취소|없애|삭제|하지|않|안\s|(?:no|not|never|cancel|instead|don't|remove)\b/i.test(
      incoming
    )
  )
    return false
  const facts = (value) => quantities(value).map((n) => [n.value, n.unit, n.currency])
  try {
    return JSON.stringify(facts(draft)) === JSON.stringify(facts(incoming))
  } catch {
    return false
  }
}
export function missingAmounts(expected, source) {
  if (!expected.length) return []
  const expression = source
    .split('\n')
    .filter((s) => !/^(?:app|section) /.test(s) && s.includes('='))
    .map((s) => s.slice(s.indexOf('=') + 1))
    .join('\n')
    .replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, ' ')
  const numbers = new Set(
    Array.from(
      expression.matchAll(/(?<![\p{L}\p{N}_.])(?:\d+\.?\d*|\.\d+)(?![\p{L}\p{N}_.])/gu),
      (m) => Number(m[0])
    )
  )
  return expected.filter((n) => !numbers.has(n))
}
