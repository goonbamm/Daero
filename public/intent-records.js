// Korean sequence labeller. Predict roles from local syntax and then
// copy spans from the request into the bounded query representation.
import weights from './intent-record-weights.js'
import { numeral, number } from './numbers.js'
import { expandKorean, focus } from './phrases.js'

const endings = [
  [
    'value',
    /(?:이었던|였던|이었는데|였는데|이었을|였을|이면서|이라고|라고|이라면|라면|이라는|라는|이며|이고|이던|이면|일때|인데|인|이야|이에요|예요|입니다)$/,
  ],
  ['topic', /(?:에서는|으로는|은|는|이|가)$/],
  ['object', /(?:들만|들을|만을|만|을|를)$/],
  ['of', /(?:들의|의)$/],
  ['place', /(?:에서|에선|으로|에|로)$/],
  ['join', /(?:고|면|야|며)$/],
]
const relation = [
  ['>=', /^이상|^부터/],
  ['<=', /^이하|^까지|^넘지\s*않|^안\s*넘/],
  [
    '<',
    /^미만|^안\s*되|^못\s*미|^보다\s*(?:더\s*)?(?:작|낮|적|짧|싼|싸|저렴|가볍|가벼|이른|빠르|빠른|덜|좁|부족)/,
  ],
  ['>', /^초과|^넘|^보다\s*(?:더\s*)?(?:크|큰|높|많|길|긴|비싼|비싸|무거|늦|느린|오래|넓|멀|먼)/],
]
const units =
  '센티미터|킬로미터|밀리미터|밀리리터|킬로그램|페이지|퍼센트|그램|미터|리터|시간|개월|학년|마리|일|달|월|주|분|초|번|회|점|층|살|세|년|도|명|개|건|권|장|대|곳|벌|통|잔|병|박|팀|쌍|원|쪽|편|곡|매|kg|km|cm|mm|ml|m|g|l|%'
const quantity = new RegExp(
  '(^|\\s)(' +
    numeral.source +
    ')\\s*(' +
    units +
    ')?\\s*(?:을|를|이|가)?\\s*' +
    '(이상|이하|초과|미만|부터|까지|넘지\\s*않[가-힣]*|넘[가-힣]*|안\\s*넘[가-힣]*|안\\s*되[가-힣]*|못\\s*미[가-힣]*|보다(?:\\s*더)?\\s*[가-힣]+)[가-힣]*',
  'giu'
)
const verbs =
  /^(?:보여|알려|보려|보자|보게|알고|모아|모은|모으|보고|알아|궁금|확인|찾아|표시|살펴|싶|말해|되는|해당|추려|담은|필요|뽑|골라|나온|작성|정리|적어|기록했|기록해|기록하|적었|적힌|관리|어떻|싶어|있|없|했던|하는|얼마|어떤|어느|뭐|무엇|주세요|줄래|해줘|해줄|나와|경우|남은|같은|잡힌|나가는|들어온|맞는|보면|했|나눈|냈|걸린|걸리는|들어간|썼|쓴|나갈|받은|보는|그거|지금|넘기|지난|출발하|도착하|인것|때문|조건에|대해서|그중|따라|따져|원하는|따로)/
const general =
  /^(?:혹시|내가|제가|우리|나도|나는|내|제|그|나|또|요즘|내역|그중|그런|그냥|그러면|거|것|이거|전체|전부|각|모두|다|오직|쭉|좀|들|저|이|에서|중|중에|중에서|가운데|경우|값|봐|줘|때|날|건|난|보기|만|중엔|나온|단|근데|그런데|모든|본|둔|주문한|참가한|기준|도착한|갔던|기부한|참여한|모은|모아둔|산|만약|그리고|또한|우선|일단|오늘|일부|대상|가진|중인|한|되게|했어|에|의|것들|거만|들만|조건|대해서|조건으로|기록한|기준으로|관련|해당하는|한번|보다|다시|어디|이제|정도|인|일때)(?:은|는|을|를|의|에|이|가|엔|만|만의|로|이라도|까지|만을|만으로|에는|도|이야|이니|인지|일까|이죠)?$/
const uninflected =
  /(?:높이|길이|넓이|깊이|나이|차이|^회의|^놀이|과일|요일|파일|단가|참가|평가|휴가|정가|판매가|원가|주가|증가|창고|재고|가로|도로|경로|피로|망고|마감일|강의|주문일|예약일|꽃가루|등록일|일지|메일|기도|화가|국가|농가|근거|작가|중고)$/
const fieldHead =
  /^(?:분야|종류|부문|분류|부서|소속|소재|색상|색깔|색|모양|상태|구분|유형|품종|그룹|등급|학년|계절|국가|나라|장르|지점|점포|지사|지역|도시|노선|학과|팀|요일|날씨|방식|방법|경로|재질|담당자|과목|반|조|코스|용도|메뉴|이름|명칭|모델|카테고리|시간대|형태|품목|목적|장소|직업|구역|번호|호선|주제|수단|브랜드|채널|매체|센터|파트|기종|타입|매장|품질|품명|소재지|지구|날짜)$/
const metricHead =
  /(?:비용|가격|요금|기간|일수|간격|시간|비|액|료|률|율|용량|수|속도|온도|습도|거리|높이|길이|넓이|깊이|점|무게|중량|도|량|차|인원|비중|지출|매출|단가|지름|부피|면적|재고|크기|평가|정도|일자|순위|나이|출석|금|력|양|원|분|회|건)$/
const listHead =
  /(?:명|이름|제목|기관|번호|코드|장소|주소|상호|위치|이유|명칭|사유|품목|별칭|별명|종류|모델|담당자|신청자|이메일)$/
const context =
  /(?:기록|자료|데이터|주문|표본|결과|대상|학생|사람|상품|제품|직원|고객|날|친구|사례|회원|차량|문서|내역|목록|사람들|팀|그룹|물건|샘플|항목|물품|행사|책|공연|영화|주문서|식품|손님|가게|선수|내용|거래|활동)$/
const opToken =
  /^(?:평균|총계|합계|합산|총합|총액|합$|합하|합치|합친|합해|더한|더하|더해|더했|합쳐|도합|최고|최저|최대|최소|최댓|최솟|최단|최장|건수|몇|며칠|개수|갯수|목록|리스트|명단|횟수|세어|세고|세줘|제일|가장|젤|높았|높은|낮았|낮은|많았|많은|긴$|큰$|작은$|짧은$|저렴한|비싼|싼$|총$|무거운|가벼운|짧을|짧았|길었|클$|작을|높을|길었던|비쌌|느린|느렸|많을|적을|낮을|비쌀)/
function token(raw) {
  if (raw.startsWith('@')) return { form: 'bound', kind: 'number', word: raw }
  if (opToken.test(raw)) return { form: 'op', kind: 'op', word: raw }
  if (
    general.test(raw) ||
    verbs.test(raw) ||
    /(?:고싶어|했는데|하는데|하는|했던|하고있어|하려고|했을|하기|기준으로|해서|할때|해서요|중에서|으로만|중에|이라서|있는|된|만든|한테|(?<!이)던|했을|았을|었을|을때|이용한|활용한|으로서|한걸|줘|나요)$/.test(
      raw
    )
  )
    return { form: 'skip', kind: 'skip', word: raw }
  let word = raw,
    form = 'bare'
  if (!uninflected.test(word))
    for (const [label, pattern] of endings) {
      const base = word.replace(pattern, '')
      if (!base || base === word) continue
      const end = word.slice(base.length)
      const code = base.charCodeAt(base.length - 1) - 44032
      if (
        code >= 0 &&
        code < 11172 &&
        (code % 28 === 0 ? /^(?:이|은|을)$/.test(end) : /^(?:가|는|를)$/.test(end)) &&
        raw.length === 2
      )
        continue
      word = base
      form = label
      break
    }
  const kind = listHead.test(word)
    ? 'name'
    : metricHead.test(word)
      ? 'metric'
      : fieldHead.test(word)
        ? 'key'
        : context.test(word)
          ? 'group'
          : 'word'
  return { word, form, kind }
}

// Tags 0=context 1=column 2=literal 3=result. A column must be
// followed by a literal. A literal cannot start a new clause.
const legal = [
  [0, 1, 3],
  [1, 2],
  [0, 1, 2, 3],
  [0, 1, 3],
]
const index = (a, b) => a * 4 + b

// Morphology, position and local context. Keep the lexical identities of
// the copied words out of the model so that a new field is not OOV.
export function features(words, op) {
  const form = (i) => words[i]?.form ?? '#'
  const kind = (i) => words[i]?.kind ?? '#'
  const cue = words.findIndex((word) => word.form === 'op')
  return words.map(({ form: f, kind: k }, i) => {
    const prev = form(i - 1),
      next = form(i + 1)
    const previous = kind(i - 1),
      following = kind(i + 1)
    return [
      '*',
      'w' + k,
      'm' + f,
      's' + f + k,
      'c' + op,
      'o' + op + k,
      'l' + prev,
      'r' + next,
      'p' + previous,
      'n' + following,
      'a' + prev + f,
      'b' + f + next,
      'd' + prev + next,
      'e' + prev + k,
      'f' + k + next,
      'g' + previous + k,
      'h' + k + following,
      'j' + form(i - 2),
      'k' + form(i + 2),
      'u' + prev + f + next,
      'v' + k + next + form(i + 2),
      'q' + prev + f + form(i - 2),
      'z' + prev + f + next + form(i + 2),
      cue >= 0 && i > cue ? 'behind' : 'ahead',
    ]
  })
}

// Shared Viterbi decoder for training and browser inference. Boundaries
// never overlap. The classifier cannot generate markup or instructions.
export function predict(x, model = weights, count = false, words) {
  // States 4..6 remember that a result span has closed. No route
  // can open another result, even across unrelated context phrases.
  const path = [],
    transition = model.transition ?? []
  const states = count ? 3 : 7
  let prev = Array(states).fill(-Infinity)
  prev[0] = 0
  for (const [i, keys] of x.entries()) {
    const scores = [0, 0, 0, 0]
    for (const key of keys) {
      const w = model[key]
      if (w) for (let j = 0; j < 4; j++) scores[j] += w[j]
    }
    const best = Array(states).fill(-Infinity)
    const from = Array(states).fill(0)
    const current = words?.[i],
      prior = words?.[i - 1]
    if (current) {
      if (['skip', 'op'].includes(current.form)) scores[1] = scores[2] = scores[3] = -Infinity
      if (current.form === 'bound') scores[0] = scores[1] = scores[3] = -Infinity
      if (prior?.form === 'bound') scores[2] = -Infinity
      if (!['bare', 'topic'].includes(current.form)) scores[1] = -Infinity
      if (['object', 'of', 'topic'].includes(current.form)) scores[2] = -Infinity
      if (current.form === 'bare' && !['value', 'join'].includes(words[i + 1]?.form))
        scores[2] = -Infinity
      if (current.form === 'place' && !fieldHead.test(prior?.word)) scores[2] = -Infinity
      if (current.form === 'of' && words[i + 1]?.form !== 'op') scores[3] = -Infinity
      if (current.form === 'place') scores[3] = -Infinity
    }
    for (let a = 0; a < states; a++) {
      if (prev[a] === -Infinity) continue
      for (const tag of legal[a % 4]) {
        if (tag >= states || (a > 3 && tag === 3)) continue
        if (prior && a % 4 && a % 4 === tag && prior.form !== 'bare') continue
        const b = a >= 3 && tag !== 3 ? 4 + tag : tag
        const score = prev[a] + (transition[index(a % 4, tag)] ?? 0) + scores[tag]
        if (score > best[b]) {
          best[b] = score
          from[b] = a
        }
      }
    }
    path.push(from)
    prev = best
  }
  prev[1] = -Infinity
  if (!count) prev[0] = prev[2] = prev[5] = -Infinity
  if (prev.every((value) => value === -Infinity)) return []
  let at = prev.indexOf(Math.max(...prev))
  const seq = []
  for (let i = x.length - 1; i >= 0; i--) {
    seq[i] = at % 4
    at = path[i][at]
  }
  return seq
}

// The training generator passes roles separately from text. This method
// receives exactly the same raw word as the decoder.
export const encodeWords = (words) => words.map(token)

const ops = [
  ['mean', /평균/],
  [
    'max',
    /(?:최고|최대|최댓|최장|최고치|(?:가장|제일|젤)\s*(?:더\s*)?(?:크|큰|높|비싸|비싼|많|느린|오래|무거|늦|길|긴|넓|최대|멀|먼))/,
  ],
  [
    'min',
    /(?:최저|최소|최솟|최단|(?:가장|제일|젤)\s*(?:더\s*)?(?:작|낮|저렴|싼|싸|적|가볍|가벼|짧|빠르|빠른|이른|좁|가까))/,
  ],
  [
    'count',
    /(?:몇\s*(?:명|건|개|마리|권|벌|편|대|장|차례|번|곳|팀|회|달|곡|종류|통|잔|줄|포|쪽|가구|송이|병|쌍)|며칠|개수|갯수|건수|(?:인원|손님|회원|사람|개체|참여자|지원자|신청자|작품|방문자|참가자|구매자|학생|제품|차량|물건|사례)\s*수(?:[를을는은이가만]|\s|$)|몇이나|몇이야|횟수|세어|세줘|세\s*주|몇\s*가지)/,
  ],
  [
    'sum',
    /(?:합계|총계|총합|총액|합산|누적|도합|합이|합도|합은|합만|합좀|합\s*내|모두\s*얼마|전부\s*얼마|다\s*얼마|합치|합하|합친|합쳐|합해|합을|더한|더해|더하|총\s*얼마|(?:^|\s)총\s)/,
  ],
  [
    'list',
    /(?:목록|명단|리스트|나열|보여|보고\s*싶|알려|찾아|확인|찾고|알고|보려고|보고파|골라|모아|뽑아|무엇|누구|어떤|뭐|궁금|말해|알아볼|이름만|이름은|누굴|누군지|어디인지|궁금하다|알려주)/,
  ],
]

function numeric(text, bounds) {
  return text
    .replace(/(\d),(?=\d{3}(?:\D|$|,))/g, '$1')
    .replace(
      /([영일이삼사오육칠팔구십백천만\d]+)\s*점\s*([영일이삼사오육칠팔구\d]{1,4})(?=\s*(?:이상|이하|초과|미만|넘|보다))/g,
      (_, a, b) => number(a) + '.' + [...b].map(number).join('')
    )
    .replace(/([가-힣])([이가은는])(?=\d)/g, '$1$2 ')
    .replace(/(\d)\s+(만|천|백|십)\s*원/g, '$1$2원')
    .replace(quantity, (all, prefix, n, unit, suffix) => {
      const cmp = relation.find(([, r]) => r.test(suffix))?.[0]
      if (!cmp) return all
      if (!unit && /(?:\d|[영일이삼사오육칠팔구십백천])일$/.test(n)) {
        n = n.slice(0, -1)
        unit = '일'
      }
      const value = number(n)
      if (!Number.isFinite(value) || value < 0 || value >= 1e8) return all
      return prefix + '@' + (bounds.push({ cmp, value: String(value), unit }) - 1) + ' '
    })
}

const implicit = [
  [
    '날씨',
    /(^|\s)(비|눈|우박|소나기)(?:가|이)?\s*(?:오던|내리던|오는|온|내린|왔던|왔을|내렸던)\s*(?:날|때)[가-힣]*/g,
  ],
  ['요일', /(^|\s)([월화수목금토일]요일)(?:마다|엔|에|날|인|만|의)?(?:만|는|에)?(?=\s|$)/g],
  ['결제 수단', /(^|\s)([a-zA-Z가-힣]{1,12}?)(?:으로|로)\s*(?:지불|결제|계산)[가-힣]*/g],
  ['주문 방식', /(^|\s)([a-zA-Z가-힣]{1,12}?)(?:으로|로)\s*주문[가-힣]*/g],
  ['출발지', /(^|\s)([a-zA-Z가-힣]{1,12}?)(?:에서|발)\s*(?:출발|떠나)[가-힣]*/g],
  ['도착지', /(^|\s)([a-zA-Z가-힣]{1,12}?)(?:으로|로|에)\s*(?:가던|가는|간|도착|향하)[가-힣]*/g],
  ['원산지', /(^|\s)([a-zA-Z가-힣]{2,12})산(?=\s+[가-힣])/g],
]
const defaults = [
  ['무게', /^(?:kg|g|톤|그램|킬로그램)$/i],
  ['거리', /^(?:km|킬로미터)$/i],
  ['나이', /^(?:살|세)$/],
  ['인원', /^명$/],
  ['개수', /^(?:개|벌|권|잔|편|장|통|마리)$/],
  ['금액', /^원$/],
  ['횟수', /^(?:번|회)$/],
  ['소요 시간', /^(?:분|시간|초)$/],
]
function prepare(text, bounds, notes) {
  let value = focus(text.normalize().trim().replace(/\s+/g, ' '))
    .replace(/(^|\s)(\S+색)의\s/g, '$1$2 ')
    .replace(/(^|\s)([가-힣]{2,12})에서\s*(?:사온|샀던|구입한|만든|만들어진)\s/g, '$1$2산 ')
    .replace(
      /(^|\s)([a-zA-Z가-힣]{1,12})\s+(도착한|도착하는|출발한|출발하는)\s/g,
      (raw, space, name, verb) =>
        /(?:에서|으로|로|에)$/.test(name)
          ? raw
          : space + name + (verb.startsWith('출발') ? '에서 ' : '에 ') + verb + ' '
    )
    .replace(
      /(이|가|은|는) ([영일이삼사오육칠팔구십백천\d]+)\s*(학년|반|층|호|등급|등|번)(인|이고|이면서|일|이면)/g,
      (_, caseWord, v, unit, ending) => caseWord + ' ' + String(number(v)) + ending
    )
  // Follow the built-in modifier vocabulary when it has enough context.
  value = value.replace(
    /(^|\s)([가-힣]{1,12})에서 ([가-힣]{1,12}?)(?:으로|로) (?:가던|가는|가는중|간|향하는) /g,
    (_, start, from, to) => {
      notes.push('출발지 = ' + from, '도착지 = ' + to)
      return start + '출발지가 ' + from + '이고 도착지가 ' + to + '인 '
    }
  )
  const expanded = expandKorean(value)
  if (expanded?.implied.length) {
    for (const x of expanded.implied) {
      if (value.includes(x.phrase)) {
        notes.push(x.column + ' = ' + x.value)
        value = value.replace(x.phrase, x.as + ' ')
      }
    }
  }
  for (const [column, re] of implicit) {
    if (value.includes(column)) continue
    value = value.replace(re, (raw, space, literal) => {
      if (fieldHead.test(literal) || /^(?:부동|계|생|예|자|책|한라|백두|울|등)$/.test(literal))
        return raw
      notes.push(column + ' = ' + literal)
      return space + column + '이 ' + literal + '인 '
    })
  }
  if (expanded?.target) value = value.replace(/몇\s+\S+\s+\S+[.?!]*$/, expanded.target + '는')
  return numeric(value, bounds)
    .replace(/[^\sa-zA-Z0-9가-힣.@-]+/g, ' ')
    .replace(/(?<!\d)\.|\.(?!\d)/g, ' ')
    .replace(
      /([a-zA-Z가-힣\d])(평균|합계|총합|명단|목록|건수|횟수|개수)(?=[을를은는이가의\s]|$)/g,
      '$1 $2'
    )
    .replace(
      /(^|\s)(평균|최저|최고|최소|최대)(?!(?:치|값|으로|에서|적인|적으로|하는|인지|까지|이나|이야|인가요))(?=[가-힣]{2,}(?:\s|$))/g,
      '$1$2 '
    )
    .replace(/(\S+)일 때/g, '$1인 경우')
    .replace(/([가-힣]) 중(인|이고|이면서|일)/g, '$1중$2')
    .trim()
    .split(/\s+/)
}

// Copy spans in source order. Avoid silently dropping any numeric bound.
function recover(words, seq, bounds, op, notes, text) {
  const groups = []
  for (let i = 0; i < words.length; i++) {
    const tag = seq[i]
    if (!tag) continue
    if (['skip', 'op'].includes(words[i].form)) return null
    if (tag !== seq[i - 1]) groups.push({ tag, words: [] })
    groups.at(-1).words.push(words[i])
  }
  const copy = (g) => g.words.map((t) => t.word).join(' ')
  const where = []
  let target = null,
    seen = 0
  for (let i = 0; i < groups.length; i++) {
    const group = groups[i]
    if (group.tag === 3) {
      if (target || op === 'count') return null
      target = copy(group)
      continue
    }
    if (group.tag !== 1 || groups[i + 1]?.tag !== 2) return null
    const value = copy(groups[++i]),
      column = copy(group)
    const b = /^@\d+$/.test(value) && bounds[Number(value.slice(1))]
    if (b) {
      if (b.unit) notes.push(column + ' 단위 → ' + b.unit)
      where.push({ column, value: b.value, cmp: b.cmp })
      seen++
    } else {
      const spaced = value.replace(/([^ ])중$/, '$1 중')
      where.push({ column, cmp: '=', value: text.includes(spaced) ? spaced : value })
    }
  }
  if (seen !== bounds.length || !where.length || where.length > 3 || (!target && op !== 'count'))
    return null
  if (
    ![target, ...where.map((c) => c.column)]
      .filter(Boolean)
      .every(
        (s) =>
          s.length <= 24 && /^[가-힣a-zA-Z][가-힣a-zA-Z0-9]*(?: [가-힣a-zA-Z0-9]+){0,4}$/.test(s)
      )
  )
    return null
  if (
    !where.every(
      (c) =>
        c.value.length <= 40 && /^[가-힣a-zA-Z0-9]+(?:[ .][가-힣a-zA-Z0-9]+){0,5}$/.test(c.value)
    )
  )
    return null
  const keys = [target, ...where.map((c) => c.column)]
    .filter(Boolean)
    .map((s) => s.replaceAll(' ', '').toLowerCase())
  if (new Set(keys).size !== keys.length) return null
  if (
    target &&
    /(?:^|\s)(?:것|값|얘|건|걸|지금|이곳|이상|이하|미만|초과|더|한|걸로|단|그|내|앱|하나|둘|얼마야|주세요|만들어)(?:\s|$)/.test(
      target
    )
  )
    return null
  return { op, target, where }
}

function spans(words) {
  const out = []
  for (let i = 0; i < words.length; i++) {
    const w = words[i],
      n = words[i + 1]
    // Korean allows a value before its noun (e.g. "서부 지역의").
    if (
      w.form === 'bare' &&
      w.kind === 'word' &&
      n &&
      fieldHead.test(n.word) &&
      ['of', 'place', 'join'].includes(n.form)
    ) {
      out.push({ ...n, form: 'topic' }, { ...w, form: 'value' })
      i++
    } else out.push(w)
  }
  return out
}

function analyse(text, hint) {
  const found = ops.find(([, r]) => r.test(text))?.[0]
  const op = (!found || found === 'list') && hint ? hint : found
  if (!ops.some(([key]) => key === op)) return null
  const bounds = [],
    notes = []
  const raw = prepare(text, bounds, notes)
  if (raw.length > 48 || bounds.length > 3) return null
  if (raw.some((word) => /^\d+(\.\d+)?(?:원|회|명|개|점|번|시간|분|초|장)?$/.test(word)))
    return null
  const coded = encodeWords(raw)
  // When aggregating a count as an observed quantity ("평균 횟수"),
  // that count is the metric, not another requested aggregation.
  if (op !== 'count')
    for (const [i, v] of raw.entries()) {
      const count = v.match(/^(횟수|개수|건수|갯수)(?:[가이의은는을를])?$/)
      if (count) coded[i] = { word: count[1], form: 'bare', kind: 'metric' }
    }
  const initial = spans(coded),
    words = []
  for (const w of initial) {
    if (
      w.form === 'bound' &&
      (!words.length ||
        ['skip', 'op', 'value', 'bound', 'of', 'place'].includes(words.at(-1)?.form))
    ) {
      const unit = bounds[Number(w.word.slice(1))]?.unit
      const missing = unit && defaults.find(([, r]) => r.test(unit))?.[0]
      if (!missing) return null
      notes.push('추정 항목 → ' + missing)
      words.push({ ...token(missing), form: 'topic' })
    }
    words.push(w)
  }
  if (words.length < 2) return null
  const seq = predict(
    features(words, op === 'list' || op === 'count' ? op : 'reduce'),
    weights,
    op === 'count',
    words
  )
  const query = recover(words, seq, bounds, op, notes, text)
  if (!query) return null
  const literals = words.filter((w, i) => seq[i] === 2)
  if (
    !literals.some((w) => w.form === 'bound' || w.form === 'value') &&
    !words.some((w, i) => seq[i] === 1 && (w.form === 'topic' || fieldHead.test(w.word)))
  )
    return null
  if (
    notes.some(
      (note) =>
        note.includes(' = ') && !query.where.some((c) => note === c.column + ' = ' + c.value)
    )
  )
    return null
  if (!literals.some((w) => ['bound', 'value', 'join', 'place'].includes(w.form))) return null
  // Routing confidence is a heuristic, not a probability.
  const weak = literals.some((w) => w.form === 'join' || w.form === 'place')
  const score = Math.max(
    0.45,
    0.86 - (weak ? 0.08 : 0) - (hint && found && hint !== found ? 0.12 : 0) - notes.length * 0.03
  )
  return { query, score, interpretation: Object.freeze(notes) }
}

export function inferQuery(text, hint = null) {
  if (typeof text !== 'string' || text.length > 256 || !/[가-힣]{2}/.test(text)) return null
  if (/[\p{Cc}\p{Zl}\p{Zp}{}<>@\\;:\x60]|(?:^|\s)-\s*\d/u.test(text)) return null
  if (
    /아니라|또는|이거나|거나\s|아니면|아닌|아니고|제외|빼고|말고|중앙값|표준편차|순위|순으로|정렬|비율|각각|그룹별|별로|대신|버튼|수정해|삭제|알림/.test(
      text
    )
  )
    return null
  if (hint === 'select') hint = 'list'
  const sentences = text.split(/[.?!。？](?=\D|$)/).filter((p) => p.trim())
  const complete = sentences.filter((s) => ops.some(([, r]) => r.test(s)))
  if (sentences.length > 1 && complete.length) {
    const preferred =
      complete.find((s) => ops.slice(0, -1).some(([, r]) => r.test(s))) ?? complete[0]
    const other = sentences.filter(
      (s) =>
        s !== preferred &&
        /(?:\d|[가-힣]인 |이고 |[이가은는] \S+(?:이야|야|입니다|예요|이에요)$)/.test(s)
    )
    if (other.length === 0) return analyse(preferred, hint)
  }
  return analyse(text, hint)
}
