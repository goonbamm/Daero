import { quantities } from './ground.js'
import { writeKey } from './program.js'

// Compare whole hypotheses. No word, value, action, or event is spliced
// from one transcript into another. Limit the comparison to short phrases.
const clean = (s) =>
  s
    .normalize()
    .replace(/[\s.,!?。]/g, '')
    .toLowerCase()
const correction = /아니|말고|그게아니|취소|바꿔|정정|잘못|대신|삭제|지워|멈춰|필요없|하지마/
const numbers = (s) =>
  JSON.stringify([
    s.replace(/(?<=\d),(?=\d{3})/g, '').match(/\d+(?:\.\d+)?/g) ?? [],
    quantities(s).map((n) => [n.value, n.kind, n.unit]),
  ])
const ops = (d) => new Set(d?.features.filter((k) => k.startsWith('op:') && k !== 'op:note') ?? [])
const core = (d) =>
  new Set(
    d?.features.filter((k) =>
      /^(?:role:(?:sum|mean|score|income|stock|high|low|cost|duration|length|freq|clock|memo|perWeight|expiry|days|deadline|loan|care|medicine|once|owner|date|priority|vote|goal|movement|quantity|rotation))$/.test(
        k
      )
    ) ?? []
  )
const protects = (props) =>
  props?.features.some((k) =>
    /^(?:geometry|motion|intensity|money|batches|durations|arithmetic|groupBy|weighted|effect|pair|rotate|votes|draw|target|upper|balance)(?:$|:)/.test(
      k
    )
  )

function subsequence(a, b) {
  let i = 0
  for (const ch of b) if (ch === a[i]) i++
  return i === a.length
}
export function changedSpokenFact(first, second) {
  return (
    correction.test(clean(first)) ||
    correction.test(clean(second)) ||
    numbers(first) !== numbers(second)
  )
}
export function preferOutline(
  first,
  second,
  a,
  b,
  { edited = false, visible, confirmed = false, interim = false } = {}
) {
  if (
    !b?.outline ||
    b.score < 0.75 ||
    a?.outline === b.outline ||
    !first ||
    !second ||
    first.length > 200 ||
    second.length > 200
  )
    return false
  const short = clean(first),
    long = clean(second)
  if (short.length < 4 || short === long || changedSpokenFact(first, second)) return false
  if (edited && (!visible?.outline || writeKey(visible.source, true) !== writeKey(b.source, true)))
    return false
  if (protects(a)) return false
  const extendsText = long.startsWith(short)
  const fillsGap = long.length > short.length && short.length >= 6 && subsequence(short, long)
  if (!extendsText && !fillsGap) return false
  if (interim && !extendsText) return false
  if (!a?.outline) return !a || confirmed || (extendsText && ops(b).size > 0)
  const before = core(a),
    after = core(b)
  if (![...before].every((k) => after.has(k))) return false
  const original = ops(a),
    next = ops(b)
  if ([...original].some((k) => !next.has(k))) return false
  if (interim && !confirmed && next.size === original.size) return false
  return after.size > before.size || next.size > original.size
}
