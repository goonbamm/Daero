// Interpret a short Korean modifier before asking the record parser to
// design a book. No requested product, person's name or place is a key.
// Each inserted field has to be recoverable in the resulting program.
import { number, numeral } from './numbers.js'

const particle = (s, a, b) => ((s.charCodeAt(s.length - 1) - 0xac00) % 28 ? a : b)
const subject = (s) => particle(s, '이', '가')
const letters = '[가-힣a-zA-Z]'
const bound = '이상|이하|미만|초과|넘는|넘은|넘게|넘으면|보다'
const measure =
  '킬로미터|킬로그램|센티미터|밀리미터|밀리리터|퍼센트|시간|개월|페이지|그램|미터|리터|학년|명|원|번|주|달|개|층|년|일|분|초|점|도|회|대|장|건|권|살|벌|병|통|마리|%|km|kg|cm|mm|ml'
const amount = new RegExp(
  '(^|\\s)(' + numeral.source + ')\\s*(' + measure + ')?\\s*(?:을|를)?\\s*(' + bound + ')',
  'giu'
)
const surface = new RegExp(
  '(?:^| )' +
    letters +
    '+[이가은는] (?:' +
    numeral.source +
    '|\\d+)(?:\\s*(?:' +
    measure +
    '))?\\s*(?:을|를)?\\s*(?:' +
    bound +
    ')',
  'iu'
)
const invalid =
  /(?:아니라|말고|보다도|안되|않은|제외|빼고|또는|거나|차이|비율|각각|계산기|정렬|순위|비교해서|고쳐|바꿔|마이너스|그리고|실시간|결제해|결제하자|예약해|알람|누르면|추가해|삭제|자동|음성|수정해|뜻이|번역|기억해|메모해|일정에|(?:오면|되면|때마다|도착하|도착한즉시|바로|미리|나중에|즉시|에맞춰).{0,16}(?:알려|보여|통지|연락해)|구매해|취소해|찾아가|주문해|전송|이체|보내줘|로가는길|길찾기)|(?:내일|이번주|다음주|앞으로).{0,18}(?:날씨|비올|눈올)/
const aggregate =
  /(?:평균|합계|총합|가장|제일|최[근저소대장단고]|몇|건수|개수|누구|목록|명단|다\s*더|전부\s*더|합치|합쳐|며칠|알려|보여|보고\s*싶|궁금|뭐야)/
const punctuation = /[.!?。？]+$/g
const decimals =
  /(^| )([영일이삼사오육칠팔구십백천만\d]+)\s*점\s*([영일이삼사오육칠팔구\d]{1,4})(?=\s*(?:이상|이하|미만|초과|넘는|보다))/gu

// Restore measurement syntax only inside comparisons. Keep unit names
// as evidence for the user. Do not convert between units.
function bounds(text, units) {
  const s = text.replace(decimals, (all, sep, a, b) => {
    const n = number(a)
    if (!Number.isSafeInteger(n)) return all
    return sep + n + '.' + [...b].map((c) => number(c)).join('')
  })
  return (
    s
      .replace(amount, (all, start, num, unit, ending) => {
        if (!unit && /^(?:\d+|[일이삼사오육칠팔구])일$/.test(num)) {
          unit = '일'
          num = num.slice(0, -1)
        }
        const value = number(num)
        if (!Number.isFinite(value) || value < 0 || value >= 100000000) return all
        const op = ending.startsWith('넘') ? '초과' : ending
        const cmp = { 이상: '>=', 이하: '<=', 초과: '>', 미만: '<' }[op]
        if (unit || cmp) units.push({ unit: unit?.toLowerCase(), value: String(value), cmp })
        return start + value + ' ' + op
      })
      .replace(
        /(\d) (이하|이상|미만|초과)(?:로|으로) (?:남은|남아있는|남아 있는|걸리는|나가는|되는|든|든다고|비싼|싼) /gu,
        '$1 $2인 '
      )
      .replace(/(\d) (이하|이상|미만|초과) (?=[가-힣])/gu, '$1 $2인 ')
      .replace(/(\d) 보다 (?:더 )?(?:먼|많은|큰|비싼|높은|긴|무거운|넓은) /gu, '$1 초과인 ')
      .replace(/(\d) 보다 (?:더 )?(?:가까운|적은|작은|싼|낮은|짧은|가벼운|좁은) /gu, '$1 미만인 ')
      // A repeated unit can also be an explicit equality. Keep the noun
      // on the left of the particle as the field name.
      .replace(
        /(^| )(학년|반|층|등급|순위|나이|점수)[이가은는] ([영일이삼사오육칠팔구십백천\d]+) \2(인|이고|고|이면서|이면)/gu,
        (all, sep, label, word, end) =>
          sep + label + subject(label) + ' ' + number(word) + (end === '고' ? '이고' : end)
      )
  )
}

const colors = {
  검은: '검정',
  검정: '검정',
  까만: '검정',
  하얀: '하얀색',
  흰: '하얀색',
  빨간: '빨강',
  붉은: '빨강',
  파란: '파랑',
  푸른: '파랑',
  노란: '노랑',
  초록: '초록',
  분홍: '분홍',
  보라: '보라',
}
function imply(text, implied) {
  const bind = (phrase, column, value, rest = '') => {
    const as = column + subject(column) + ' ' + value + '인'
    implied.push({ phrase: phrase.trim(), column, value, as })
    return ' ' + as + rest
  }
  let s = ' ' + text
  if (!/도착지|목적지/.test(s))
    s = s.replace(/ ([가-힣a-zA-Z]{1,12}?)(?:으로|로) (?:향하는|가는|가던|갈|도착하는) /u, (a, v) =>
      bind(a, '도착지', v, ' ')
    )
  if (!/출발지/.test(s))
    s = s.replace(/ ([가-힣a-zA-Z]{1,12})에서 (?:출발한|출발하는|떠난|떠나는) /u, (a, v) =>
      bind(a, '출발지', v, ' ')
    )
  if (!/원산지|생산지/.test(s))
    s = s.replace(/ ([가-힣a-zA-Z]{2,12})산 (?=[가-힣a-zA-Z])/u, (a, v) =>
      /(?:부동|계|예|연|동|재|자|지리|한라|설악)$/.test(v) ? a : bind(a, '원산지', v, ' ')
    )
  if (!/결제 (?:방법|수단|방식)|지불 방식/.test(s))
    s = s.replace(
      / ([가-힣a-zA-Z]{1,12}?)(?:으로|로) (?:결제한|지불한|계산한|낸|결제했던|지불했던) /u,
      (a, v) => bind(a, '결제 수단', v, ' ')
    )
  if (!/요일[은는이가별]/.test(s))
    s = s.replace(
      / ([월화수목금토일]요일)에(?:만)? (?:한 |했던 |기록한 |기록했던 |있던 |썼던 |쓴 |나간 |걸은 )?/u,
      (a, v) => bind(a, '요일', v, ' ')
    )
  if (!/날씨|기상 상태/.test(s)) {
    s = s
      .replace(
        / (비|눈|우박|소나기|이슬비|함박눈)(?:이|가)? (?:오는|오던|온|내리는|내린|내리던) 날(?:에|에는|만|의|은)? /u,
        (a, v) => bind(a, '날씨', v, ' 경우 ')
      )
      .replace(/ (맑은|흐린|더운|추운|화창한) 날(?:에|에는|만|의|은)? /u, (a, v) =>
        bind(
          a,
          '날씨',
          { 맑은: '맑음', 흐린: '흐림', 더운: '더움', 추운: '추움', 화창한: '화창' }[v],
          ' 경우 '
        )
      )
  }
  if (!/상태|구분/.test(s))
    s = s.replace(/ ([가-힣]{2,8}) 중인 /u, (a, v) => bind(a, '상태', v + ' 중', ' '))
  if (!/색[상깔감]?[이가은는] /.test(s))
    s = s.replace(/ ([가-힣]{1,9}) (?=[가-힣a-zA-Z])/gu, (a, word) => {
      const base = word.replace(/색$/, '')
      const color =
        colors[base] ??
        (/^(?:연|진|밝은|어두운)?(?:초록|녹|갈|분홍|노랑|노란|빨간|빨강|주황|파란|파랑|회|흰|검은|보라|은|금|베이지|하늘|남|자주|검정)색$/.test(
          word
        )
          ? word
          : null)
      return color ? bind(a, '색상', color, ' ') : a
    })
  if (!/주문 (?:방식|유형|경로)/.test(s))
    s = s.replace(/ (포장|배달|방문|매장|온라인|예약|사전|현장|전화|정기|택배) (?=주문)/u, (a, v) =>
      bind(a, '주문 방식', v, ' ')
    )
  if (!/구분|유형|종류/.test(s))
    s = s.replace(
      / (신입|신규|기존|정규|임시|신규 가입|일반|특별|명예|유료|무료) (회원|직원|고객|수강생|이용자|참가자|선수)(?=[ 들])/u,
      (a, v, name) => bind(a, name + ' 구분', v, ' ' + name)
    )
  return s.trim()
}

export function focus(s) {
  return s
    .replace(
      /^[^.?!]{1,60}(?:려고 하는데|으려는데|준비 중인데|정리 중인데|고 싶은데|보려는데) /u,
      (a) => (/\d|이상|이하|초과|미만|인 /.test(a) ? a : ' ')
    )
    .replace(/^[^.?!]{1,64}(?:고 있어|려고 해|정리했어|정리 중이야|궁금하네)[.?!] /u, (a) =>
      /\d|이상|이하|초과|미만|인 /.test(a) ? a : ''
    )
    .trim()
}
function request(s) {
  return s
    .replace(punctuation, '')
    .replace(/(?: 중에서| 중에) /gu, ' 중 ')
    .replace(/ (?:중 )?(?:제일|가장) (?:싼|저렴한|작은|낮은|짧은|적은) /u, ' 최저 ')
    .replace(/ (?:중 )?(?:제일|가장) (?:비싼|큰|높은|긴) /u, ' 최고 ')
    .replace(/ 최단 /gu, ' 최소 ')
    .replace(/ 최장 /gu, ' 최대 ')
    .replace(
      / (?:며칠|몇 (?:개|명|곳|대|권|편|벌|병|팀|장|점|통|건|잔|가지|번|마리|채|회|일|송이|줄|봉지|마디|곡|가구|쌍|조|부|종류|매))(?:이나|나)? *(?:돼|될까|되지|남았지|남아|있어|야|있지|일까|이야|이지|지|들어왔지|들어왔어|있을까|있는지|이니|인가요|있니)?$/u,
      ' 몇 건이야'
    )
    .replace(/ (?:지금|모두|다|총) 몇 건이야$/u, ' 몇 건이야')
    .replace(/([가-힣])들?만 (?:골라서|보면|놓고 보면|모아서) /gu, '$1의 ')
    .replace(/([가-힣])들 (?=[가-힣]{2,}만 )/gu, '$1의 ')
    .replace(/([가-힣])만 (?:보고 싶어|보여 줘|알려 줘)$/u, '$1 목록은')
    .replace(
      /([가-힣])(?:을|를) (?:다 |전부 |모두 |한데 )?(?:더하면|합치면|합치고|더하고|합쳐|더해)(?: ?(?:싶어|싶어요|줘|주세요|얼마야|어떻게 돼|얼마지|얼마일까|얼마나 돼))?$/u,
      '$1 합계는'
    )
    .replace(
      /([가-힣])(?:가|이) 평균 (?:얼마야|얼마지|얼마나 해|어느 정도야|얼마인가요|얼마 정도야)$/u,
      '$1 평균은'
    )
    .replace(
      / ([가-힣]{2,10})[은는이가] ([가-힣]{1,10}(?:명|번호|이름|코드|형|자|지))[은는이가] 뭐야$/u,
      ' $1의 $2은'
    )
    .replace(/([가-힣])[이가] 궁금해$/u, (_, word) => word + particle(word, '은', '는'))
    .replace(
      /([가-힣]) (?:좀 |쭉 )?(?:알려 줄래|보여 줄래|알려 줘|보여 줘)$/u,
      (_, last) => last + (/[을를]$/.test(last) ? '' : particle(last, '을', '를')) + ' 알려 줘'
    )
}

export function expandKorean(text) {
  if (
    typeof text !== 'string' ||
    text.length > 220 ||
    !/[가-힣]{2}/.test(text) ||
    /[\p{Cc}\p{Zp}\p{Zl}\x60{};\\:：]/u.test(text) ||
    invalid.test(text.replace(/\s/g, '')) ||
    !aggregate.test(text)
  )
    return null
  const original = text.normalize().replace(/\s+/g, ' ').trim()
  const units = [],
    implied = []
  const head = focus(original)
  const prop = imply(head, implied)
  const phrased = bounds(prop, units)
  if (
    !implied.length &&
    !surface.test(phrased) &&
    !/([이가은는] [가-힣0-9a-zA-Z]{1,15}(?:인 |이[고면] |고 |이면서 ))/.test(phrased)
  )
    return null
  const requested = phrased.match(
    /(?:내가 |제가 |우리 |평소에 )?(평균|최대|최소|최고|최저) 몇 (걸음|송이|마리|장|번|회|개)(?:나|이나)? [가-힣 ]+[.?？!]*$/u
  )
  const target = requested ? requested[2] + ' 수' : null
  const question =
    requested && requested.index > 0
      ? phrased.slice(0, requested.index) + requested[1] + ' ' + target + '는'
      : request(phrased)
  if (!implied.length && question === original.replace(punctuation, '')) return null
  return { question, implied, units, target }
}

// Keep long names, spaces and unusual inflections out of the copy task.
// A binding is substituted only when the actual query used both parts
// of that binding. Do not patch source code or perform fuzzy replacements.
const slots = [
  ['조건', '기준'],
  ['구분', '표본'],
  ['유형', '기타'],
]
const compact = (s) => s.replace(/\s/g, '')
function masked({ question, implied, target }) {
  let text = question
  const bindings = []
  for (const x of implied) {
    const pair = slots.find(([field, literal]) => !text.includes(field) && !text.includes(literal))
    if (!pair || text.split(x.as).length !== 2) return null
    const [field, literal] = pair
    text = text.replace(x.as, field + subject(field) + ' ' + literal + '인')
    bindings.push({ ...x, field, literal })
  }
  if (target) {
    if (text.includes('측정값') || text.split(target).length !== 2) return null
    text = text.replace(target, '측정값')
  }
  return { text, bindings }
}
function compatible(query, interpretation) {
  if (!query) return false
  const { implied, units, target } = interpretation
  return (
    (!target || query.target === target) &&
    implied.every((x) =>
      query.where.some((p) => p.column === x.column && p.cmp === '=' && p.value === x.value)
    ) &&
    units.every((x) =>
      query.where.some((p) => p.cmp !== '=' && p.value === x.value && (!x.cmp || x.cmp === p.cmp))
    )
  )
}
function restore(query, bindings, target) {
  const field = target ?? query.target
  if (target && query.target !== '측정값') return null
  const where = []
  for (const p of query.where) {
    const slot = bindings.find((b) => b.field === p.column)
    if (!slot) where.push(p)
    else if (p.cmp !== '=' || p.value !== slot.literal) return null
    else where.push({ column: slot.column, cmp: '=', value: slot.value })
  }
  const literals = [field, ...where.flatMap((c) => [c.column, c.value])].filter(Boolean)
  for (const value of literals)
    if (
      (target && value.includes('측정값')) ||
      bindings.some((b) => value.includes(b.field) || value.includes(b.literal))
    )
      return null
  return { op: query.op, target: field, where }
}
export function expandRecord(utterance, parse, prior) {
  const x = expandKorean(utterance)
  if (!x || x.implied.length > 3 || x.implied.length + x.units.length > 3) return null
  const { question, implied, units, target } = x
  // A guessed property cannot represent a disjunction or two values of
  // the same field. Each named field has one editable comparison.
  if (new Set(implied.map((i) => i.column)).size !== implied.length) return null
  if (prior && compatible(prior.query, x)) {
    const label = prior.query.target
    const clipped =
      label && /[을를이가]$/.test(label) && compact(utterance).includes(compact(label))
    if (!clipped || (!units.length && !/\d/.test(question)))
      return implied.length || units.length || target ? pack(prior.query, prior.score) : null
  }
  function pack(query, score) {
    if (!compatible(query, x)) return null
    const notes = implied.map(
      ({ phrase, column, value }) => '“' + phrase + '” → ' + column + ' = ' + value
    )
    if (target) notes.push('수치 항목 → ' + target)
    for (const { unit, value } of units) {
      if (!unit) continue
      const fields = query.where.filter((p) => p.cmp !== '=' && p.value === value)
      if (fields.length === 1) notes.push(fields[0].column + ' 단위 → ' + unit)
    }
    return { query, score: Math.min(score, 0.9), interpretation: Object.freeze(notes) }
  }
  const direct = parse(question)
  if (direct && compatible(direct.query, x)) return pack(direct.query, direct.score)
  if (!implied.length && !target) return null
  const mask = masked(x)
  if (!mask) return null
  const proposal = parse(mask.text)
  if (!proposal) return null
  return pack(restore(proposal.query, mask.bindings, target), proposal.score)
}
