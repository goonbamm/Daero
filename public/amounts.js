// Bind facts to *roles*, not positions. A rate in won and a one-off sum
// have the same unit. Do not guess when two assignments fit equally well.
import { compact } from './spans.js'

const role = {
  before: /원래|원래는|종전|기존|직전|이전|처음|당초|변경전|인상전|지난달|작년/,
  after: /새로운|지금|현재|변경후|인상후|이번달|올해/,
  capital: /목표(?:액|금액)?|마련할돈|모을돈|총액|예산|한도|모으려는돈|모을금액|사려는물건값/,
  recurring: /씩|입금|적립|매번|한번에|달마다|매달|매월|한달에|한달|저축액|월저축|매주|매일/,
  price: /개당|권당|장당|한개당|한개에|단가|상품가|물건값|판매가|정가|제품값/,
  fee: /배송(?:비|료)|택배(?:비|료)|배달(?:비|료)|운송(?:비|료)|우송료/,
}
const hints = Object.fromEntries(
  Object.entries(role).map(([key, re]) => [
    key,
    [
      new RegExp('(?:' + re.source + ')(?:은|는|이|가|에|로|으로|을|를|약|한|정도|모두|총)?$'),
      new RegExp('^(?:은|는|이|가|을|를|이란|의|을두고|으로|씩)?(?:' + re.source + ')'),
    ],
  ])
)

function evidence(fact, key) {
  const left = compact(fact.before),
    right = compact(fact.after).slice(fact.unit.length)
  const r = hints[key]
  if (!r) return 0
  // Named costs carry more information than a following “each”. A new
  // clause immediately before a different literal belongs to that literal.
  const l = r[0].test(left)
  const candidate = right.split(/(?:\d|[십백천만]원)/)[0]
  const b = r[1].test(candidate)
  if (key === 'before' && /^(?:에서|부터|이었다|이던|이었|하던)/.test(right)) return 9
  if (key === 'after' && /^으로/.test(right)) return 8
  if (key === 'recurring' && /^씩/.test(right)) return 6
  if (key === 'capital' && /^(?:을|를|이|가|이란|으로)?목표/.test(right)) return 7
  if (key === 'fee' && /^인|^짜리/.test(right)) return l ? 7 : 0
  return l ? 5 : b ? 3 : 0
}

export function bindAmounts(facts, slots) {
  if (facts.length > slots.length || slots.length > 6) return null
  let best = null,
    score = -1,
    tied = false
  const chosen = new Map()
  function assign(i, n) {
    if (i === facts.length) {
      if (n > score) {
        best = new Map(chosen)
        score = n
        tied = false
      } else if (n === score) tied = true
      return
    }
    const fact = facts[i]
    if (!Number.isFinite(fact.value) || fact.value < 0 || fact.value > 1e9) return
    for (const [key, kind] of slots) {
      if (chosen.has(key) || kind !== fact.kind) continue
      if (kind === 'money' && !/^(?:원|won)$/.test(fact.unit) && fact.currency !== '₩') continue
      if (
        kind === 'quantity' &&
        (!/^(개|세트|잔|컵|권|대|장|마리)$/.test(fact.unit) || !Number.isInteger(fact.value))
      )
        continue
      if (kind === 'people' && (!Number.isInteger(fact.value) || !fact.value)) continue
      chosen.set(key, fact.value)
      assign(i + 1, n + evidence(fact, key))
      chosen.delete(key)
    }
  }
  assign(0, 0)
  return tied ? null : best
}
