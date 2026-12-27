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

// Sometimes the recognizer adds a noun that suggests a different *kind*
// of app. The planner still detects every previous equation but proposes a
// stateful collection without any numerical controls. Let a pure, reversible
// calculation stay visible during that ambiguity. Always process the final
// utterance independently. Do not match a topic, an app name or a formula.
const calculationBody = (d) => d.source.slice(d.source.indexOf('\n'))
const newRequest =
  /(?:그리고|또한|이어서|동시에|추가|바꾸|해줘|해주|배정|정해|돌려|입력|누[르를]|버튼|목록|기록|정렬|필요없|하지마|아닐|그만|제외|새로|함께|각각|다음엔|다음으로)/

export function competingDraft(anchor, draft, visible, resolve) {
  if (
    !anchor ||
    !draft ||
    anchor.length > 160 ||
    draft.length > 200 ||
    !visible?.source ||
    visible.outline ||
    visible.score < 0.75 ||
    !visible.features.some((s) => s.includes('=')) ||
    !/^num /m.test(visible.source) ||
    !/^show /m.test(visible.source) ||
    /^(?:state|button|text|date|time|check|slider|choice|draw|list|grid) /m.test(visible.source)
  )
    return false
  const from = clean(anchor)
  const to = clean(draft)
  if (
    !/^[가-힣]{8,}$/.test(from) ||
    !to.startsWith(from) ||
    to.length <= from.length ||
    to.length - from.length > 20 ||
    newRequest.test(to.slice(from.length)) ||
    changedSpokenFact(anchor, draft)
  )
    return false
  const other = resolve()
  return !!(
    other?.source &&
    !other.outline &&
    /^button /m.test(other.source) &&
    !/^num /m.test(other.source) &&
    other.features.includes('write') &&
    visible.features.filter((s) => s.includes('=')).every((s) => other.features.includes(s))
  )
}

// Selecting a different transcript needs independent confirmation. The
// second recognizer must agree on the entire executable body including
// every initial value. A pure program title may follow the new wording.
export function confirmsDraft(anchor, first, second, a, b, visible) {
  if (
    !second ||
    second.length > 200 ||
    !b?.source ||
    !visible?.source ||
    !anchor ||
    !first ||
    b.score < 0.75 ||
    calculationBody(b) !== calculationBody(visible) ||
    !competingDraft(anchor, first, visible, () => a)
  )
    return false
  const prefix = clean(anchor)
  const left = clean(first),
    right = clean(second)
  return (
    right.startsWith(prefix) &&
    Math.min(left.length, right.length) >= prefix.length + 3 &&
    left.slice(-2) === right.slice(-2) &&
    !newRequest.test(right.slice(prefix.length)) &&
    !changedSpokenFact(first, second)
  )
}
// The streaming decoder can miss a commercial verb while a complete
// alternative agrees with a reversible price preview. Take the whole
// alternative only when it preserves the measurement, every field and
// every operator the user saw. Do not extend a simple length question.
export function confirmsPrice(first, second, partial, revision, shown) {
  if (
    !partial?.features?.some((s) => s.startsWith('geometry:')) ||
    !revision?.features?.includes('ask:총비용_원') ||
    !shown?.source ||
    !first ||
    !second ||
    first.length > 200 ||
    second.length > 200 ||
    revision.score < 0.88 ||
    changedSpokenFact(first, second)
  )
    return false
  const left = clean(first),
    right = clean(second)
  if (
    !/미터단위로[가-힣]{1,12}(?:을|를)$/.test(left) ||
    !/미터(?:단위로|씩|당|에)(?:파는|팔|판매|사|구매)/.test(right) ||
    !/비용|가격|요금|금액|얼마/.test(right) ||
    /추가|다른|변경|수정|제외|단가말고|길이만|시간당|환산/.test(left + right)
  )
    return false
  const body = (d) => d.source.slice(d.source.indexOf('\n'))
  if (body(revision) !== body(shown)) return false
  if (
    partial.features.length + 1 !== revision.features.length ||
    !partial.features.every((f, i) => revision.features[i] === f) ||
    !partial.features.some((f) => f.startsWith('shape:'))
  )
    return false
  return (
    revision.examples.length === partial.examples.length + 1 &&
    /당_단가_원$/.test(revision.examples.at(-1)) &&
    partial.examples.every((label, i) => label === revision.examples[i])
  )
}
// A streaming recognizer can restart mid-clause. Keep a recent reversible
// calculator if the replacement repeats its final words and starts a bare
// question. Never join transcripts, hold a final result, or hide an edit.
export function clippedQuestion(anchor, fragment, design) {
  if (
    !anchor ||
    !fragment ||
    anchor.length > 200 ||
    fragment.length > 100 ||
    !design?.features.some((k) =>
      /^(geometry|motion|intensity|arithmetic|batches|durations|money):/.test(k)
    ) ||
    /^(?:state|button|text|date|time|check|choice|slider) /m.test(design.source)
  )
    return false
  const from = clean(anchor),
    to = clean(fragment)
  if (
    from.length < 7 ||
    !/^[가-힣]+$/.test(to) ||
    from.startsWith(to) ||
    to.startsWith(from) ||
    /다른|대신|추가|변경|수정|말아/.test(to)
  )
    return false
  try {
    if (changedSpokenFact(anchor, fragment) || quantities(fragment).length) return false
  } catch {
    return false
  }
  if (to.length >= 2 && from.endsWith(to)) return true
  // A replacement hypothesis can stop just before the unfinished last
  // syllable. Only apply this to a short, repeated tail, never to edits.
  if (to.length >= 2 && to.length <= 5 && from.slice(0, -1).endsWith(to)) return true
  const stem = from.slice(0, -1)
  const last = from.at(-1)
  // A recognizer can add a final consonant (어 -> 얼) as the next word
  // arrives. Compare the onset and vowel of that one syllable, with a
  // three-syllable exact overlap and an explicit interrogative.
  if (/^[가-힣]$/.test(last) && (last.charCodeAt(0) - 0xac00) % 28 === 0) {
    for (let n = Math.min(stem.length - 3, to.length - 1); n >= 3; n--) {
      if (!stem.endsWith(to.slice(0, n))) continue
      const delta = to.charCodeAt(n) - last.charCodeAt(0)
      if (delta > 0 && delta < 28 && /^(?:얼마|몇|언제|어느정도)[가-힣]{0,12}$/.test(to.slice(n)))
        return true
    }
  }
  for (let n = Math.min(from.length - 3, to.length); n >= 3; n--) {
    if (!from.endsWith(to.slice(0, n))) continue
    // A partial word (얼, 시, ...) may already be in the shared span.
    return (
      /^(?:얼마|몇|언제|어느정도)[가-힣]{0,12}$/.test(to.slice(n)) ||
      /^(?:얼마|몇|언제|어느정도)[가-힣]{0,12}$/.test(to.slice(n - 1))
    )
  }
  return false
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
  const recovered = short.length >= 8 && long.length >= short.length + 3 && long.endsWith(short)
  if (!extendsText && !fillsGap) return false
  if (interim && !extendsText && !(recovered && confirmed && !edited)) return false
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
