// Record questions in everyday Korean or English. The inference boundary
// accepts one utterance, without examples, an app name, a table or a schema.
import { number, numeral } from '../../public/numbers.js'
import { analyze } from '../fields/tokens.js'
import { numerals } from '../fields/korean.js'
import { decode } from '../fields/parse.js'
import { combine, finish, design } from '../fields/design.js'

const unit =
  '(?:개월|시간|킬로그램|밀리리터|퍼센트|그램|리터|미터|분|회|주|년|살|도|개|건|일|원|점|명|대|장|권|통|초|잔|마리|%)'
const threshold = '(?:이상|이하|초과|미만|넘는|보다|안 되|안되|부터|까지)'
const quantity = new RegExp(
  '(^|\\s)([0-9]+(?:\\.[0-9]+)?|' +
    numeral.source +
    ')\\s*(' +
    unit +
    ')?\\s*((?:을|를)?\\s*' +
    threshold +
    ')',
  'gu'
)
const intent =
  /(?:평균|합계|합산|총합|총액|의 합|합치|합쳐|다 더|전부 더|총 |전체 |최대|최소|최저|최고|최댓값|최솟값|가장 |제일 |몇\s*(?:건|개|명|권|대|마리|팀|점|장|잔|벌|병|곳|번|통)|건수|개수|목록|명단|리스트|내역|[을를]\s*(?:전부|좀|다|쭉|한번|한 번)?\s*(?:알고|보고|찾아|보여|알려|확인)|[은는]\s*[?？]?$)/
const refused =
  /(?:또는|아니면|이거나|정렬|오름차순|내림차순|그룹별|순위|표준편차|중앙값|비율|점유율|제외|빼고|[가-힣]별로|어느 .*가장)/

// An attributive color before a set of objects can express an extra
// equality without naming the field. Only add this field in a set phrase
// without an explicit color column. Preserve arbitrary named shades in 색.
const colors = new Map([
  ['검은', '검정'],
  ['검정', '검정'],
  ['까만', '검정'],
  ['새까만', '검정'],
  ['흰', '하얀색'],
  ['하얀', '하얀색'],
  ['빨간', '빨강'],
  ['빨강', '빨강'],
  ['붉은', '빨강'],
  ['푸른', '파랑'],
  ['파란', '파랑'],
  ['파랑', '파랑'],
  ['노란', '노랑'],
  ['노랑', '노랑'],
  ['초록', '초록'],
  ['분홍', '분홍'],
  ['보라', '보라'],
])
function colorCondition(s) {
  if (/색(?:상|깔|조|감)?[은는이가]|색상 |색깔 /.test(s)) return s
  return s.replace(
    /(^| )([가-힣]{1,8})(?= [가-힣a-zA-Z0-9]+(?: [가-힣a-zA-Z0-9]+)? 중(?:에|에서|에선|에서는)? )/gu,
    (part, prefix, word) => {
      const paint =
        colors.get(word) ??
        (/^[가-힣]{1,6}색$/.test(word) &&
        !/(?:검색|분석|특색|탈색|염색|변색|배색|탐색|무색)$/.test(word)
          ? word
          : null)
      return paint ? prefix + '색상이 ' + paint + '인' : part
    }
  )
}

// Transcribe a number only before a comparison cue. A bare numeral can
// be part of a name. A space between the word and a counter is optional.
export function normalizeSpoken(text) {
  if (typeof text !== 'string' || text.length > 256 || /[\p{Cc}\p{Zp}\p{Zl}\x60{}\\]/u.test(text))
    return ''
  let s = text.normalize().replace(/\s+/g, ' ').trim()
  s = s.replace(quantity, (all, space, value, measure, end) => {
    if (!measure && /[일이삼사오육칠팔구]일$/.test(value)) value = value.slice(0, -1)
    const n = number(value)
    if (!Number.isFinite(n) || n < 0 || n >= 100000000) return all
    // Keep the visible threshold, discard an optional measurement suffix.
    // The constructed book does not convert between measurement units.
    return space + n + ' ' + end.replace(/^[을를]\s*/, '')
  })
  s = s.replace(
    /([을를]) (?:좀 )?(?:알|볼|확인할) 수 (?:있을까|있나요|있니|있나|있어)[요.?!]*$/,
    '$1 알고 싶어'
  )
  // A speech recognizer often joins right or left modifiers to the
  // measured field. Separate only around an aggregate and only outside a
  // literal followed by 인. Never invent the operation from an industry,
  // product name or a similar-sounding word.
  s = s
    .replace(
      /(^| )(평균|최저|최고|최대|최소)(?!(?:값|치|한|화|한도|한계|한번|한의|인|이[고면]|은|는|을|를|의|가|이)(?:$|[ .?!]))(?=[가-힣]{2,}(?:[.?! ]|$))/gu,
      '$1$2 '
    )
    .replace(
      /([가-힣a-zA-Z0-9])(합계|총합|총액|평균|최댓값|최솟값|개수|건수|목록)(?=(?:[이가은는을를]|인가요|인지|이야)?(?:[ .?!]|$))/gu,
      '$1 $2'
    )
  return colorCondition(numerals(s))
}

export function relevant(text) {
  return (
    !refused.test(text) &&
    intent.test(text) &&
    /(?:[이가은는] |인 |인$|에 |의 |에서 |이면|일 때|만 |이상|이하|보다|초과|미만|넘는|[><=])/.test(
      text
    )
  )
}

// Render conditional and trailing topic particles in an unambiguous
// surface form before tagging. Leave open-syllable names ending in 이
// alone. In "밭이면" the copula belongs to the ending, in "오이면" it
// can belong to the noun. Never strip 이 from an unknown noun blindly.
function inflections(s) {
  const focused = s.replace(/([가-힣])이면(?=$|[ .,?!])/gu, (seq, prev) =>
    (prev.charCodeAt(0) - 0xac00) % 28 ? prev + '인 경우' : seq
  )
  const tail = focused.match(
    /([.?？!] )((?:[가-힣]{1,9} ){0,2}[가-힣]{1,10}[은는이가] )([가-힣a-zA-Z0-9]{1,18}?)(이야|야|이에요|예요|입니다|이고요)[.!]?$/
  )
  if (!tail || !intent.test(focused.slice(0, tail.index))) return focused
  const [, mark, label, value] = tail
  if (/(?:그거|이거|궁금한 거|어느 쪽)[은는이가] $/.test(label)) return focused
  const main = focused.slice(0, tail.index)
  const subject = main.match(
    /(?:^| )(평균|최대|최소|최저|최고) [가-힣a-zA-Z0-9]+(?: [가-힣a-zA-Z0-9]+)*$/
  )
  const goal =
    subject &&
    subject.index > 0 &&
    /의$/.test(main.slice(0, subject.index)) &&
    !/(?:[0-9]|인 |인$|이고 |부터|까지|[><=])/.test(main.slice(0, subject.index))
      ? main.slice(subject.index + 1)
      : main
  return goal + mark + label + value + '인 경우만'
}

// Prefer the clause that actually contains a request and a local predicate.
// Never strip the only occurrence of a numerical bound.
export function variants(text) {
  const whole = inflections(normalizeSpoken(text))
  if (!whole || !relevant(whole)) return []
  const shade = whole.indexOf('색상이 ')
  if (
    shade > 0 &&
    /(?:있는|만든|나온|만들었던|고른|판매한|모은|산|살펴본) $/.test(whole.slice(0, shade)) &&
    !/(?:[0-9]|인 |이[며고]|이고|면서|[><=]|보다|이상|이하|미만|초과)/.test(whole.slice(0, shade))
  )
    return [whole.slice(shade), whole]
  const focus = whole.match(/^(.{1,56}?(?:들\s*)?중(?:에|에서|에선|에서는)?\s+)(.+)$/)
  if (
    focus &&
    relevant(focus[2]) &&
    !/(?:\d|인 |일 때|이[며고]|이고|면서|[><=]|보다|이상|이하|미만|초과)/.test(focus[1]) &&
    /(?:[이가은는] \S+(?:인|일 때|면|고|이면서)|(?:[0-9]+) (?:이상|이하|초과|미만|보다))/.test(
      focus[2]
    )
  )
    return [focus[2], whole]
  const clauses = whole
    .split(/(?:[?？!。]\s*|\.\s+)/)
    .map((s) => s.trim())
    .filter(Boolean)
  const focused = clauses.filter(relevant)
  if (
    focused.length === 1 &&
    clauses.length > 1 &&
    !clauses.some((s) => s !== focused[0] && /\d|[><=]|인\s+(?:경우|것|[가-힣]+만)/.test(s))
  )
    return [focused[0], whole]
  return [whole]
}

// Evidence for a proposed pair has to occur locally in the utterance.
// This is a safety check for use alongside the general Daero planner.
export function binds(s, p) {
  const text = s.replace(/\s+/g, '').toLowerCase()
  const name = p.column.replace(/\s+/g, '').toLowerCase()
  const value = p.value.replace(/\s+/g, '').toLowerCase().replaceAll('.', '\\.')
  if (/^(?:이|가|을|는|를|은|의|한|중|어느|어떤|무슨|전체|몇|그|내|나)$/.test(name)) return false
  const local = new RegExp(name + '(?:[이가은는]|[><=]{1,2})?' + value)
  const inverted = new RegExp(value + name + '(?:의|에|만|중|에서|으로|$)')
  return local.test(text) || (p.cmp === '=' && inverted.test(text))
}

export function propose(models, sentence) {
  if (typeof sentence !== 'string' || sentence.length > 256) return null
  if (!/[가-힣]{2}/.test(sentence)) return design(models, sentence)
  if (!models?.ko?.length) return null
  const candidates = variants(sentence)
  let preferred = null
  for (const variant of candidates) {
    const input = analyze(variant)
    if (!input) continue
    const result = decode(input, combine(models.ko, input))
    const app = finish(input, result, models.ko.length, true)
    if (!app) continue
    const supported = app.query.where.every((c) => binds(input.text, c))
    if (supported && app.penalty <= 2.5) return app
    if (supported && (!preferred || app.penalty < preferred.penalty)) preferred = app
  }
  return preferred
}
