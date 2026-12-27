import { isName } from './expr.js'

// In "each A has B and C", A, B and C are spans in the request. Neither
// the names nor their combination have to occur in the signal lexicon.
// A suffix can specify a type even when the preceding noun is unfamiliar.
const atom = '[가-힣a-zA-Z][가-힣a-zA-Z0-9]{0,14}?'
const whole = new RegExp('^' + atom + '$')
const axis = new RegExp(
  '(?:^|[\\s,])(?:(' +
    atom +
    ')(?:와|과|이랑|랑|,)\\s*)?(' +
    atom +
    ')(?:들)?\\s*(?:별(?:로|의)?|마다|에\\s*따라)(?=$|[\\s,])',
  'g'
)
const reserved =
  /^(?:제가?|내가?|우리|모두|기록|가장|언제|어느|제일|직접|계속|그때|사이|매일|이번|편하게|오늘|지금|항상|총|매번|각각|이전|하나|그중|궁금|어떤|어디|모든|높은|낮은|평균|최대|최소|최저|최고|여러|처음|마지막|최근|확인|종종|가끔|기준|얼마|하면|할|될|하고|했을|얼마나|때|같은|적고|저장하고|기록하고)$/
const period =
  /^(?:날|주|월|달|해|일|분|초|시|회|주말|평일|시간|일주일|한달|요일|날짜|일자|하루|기간|시각|매년|매주|매월|매달|매시간)$|요일$|때$|부터$|까지$/
const valid = (s) => Boolean(s && whole.test(s) && isName(s) && !reserved.test(s))
function type(s) {
  if (/(?:여부|유무|확인함|완료함)$/.test(s)) return '!'
  if (
    /(?:날짜|일자|기한)$|^(?:검사|투입|작업|출고|입고|시작|종료|완료|정비|접수|구매|등록|입학|납품|설치|이용|입장|입실|방문|청구|반납|관측|측정|대여|점검|마감)일$/.test(
      s
    )
  )
    return '@'
  if (/시각$/.test(s)) return '~'
  if (
    /(?:연비|여유분|개수|횟수|수량|부수|잔수|인원|인원수|단가|비용|가격|무게|금액|온도|습도|농도|밀도|각도|밝기|크기|방문수|밑변|높이|길이|너비|넓이|두께|깊이|거리|속도|압력|소요분|수치|량|평점|점수|면적|부피|지름|둘레|률|율)$/.test(
      s
    )
  )
    return '#'
  return ''
}

// Match a complete enumerated phrase. The requirement for two names and
// at least one explicit type avoids converting vague prose into a form.
function columns(clause) {
  const prefix = clause.match(
    /^(.{3,85}?)(?:을|를|이|가|은|는|도)?\s*(?:자꾸\s*|함께\s*|한번에\s*|같이\s*|계속\s*|매번\s*)?(?:기록|메모|기억|적어|적고|저장|남겨|남기|정리|헷갈|까먹|잊어)/
  )
  if (!prefix) return null
  const names = prefix[1].split(/\s*(?:,|이랑\s+|랑\s+|와\s+|과\s+|하고\s+|및\s+)\s*/).map((s) => {
    const words = s.split(/\s+/)
    return words.length <= 3 && type(words.at(-1)) ? words.join('') : s
  })
  if (
    names.length < 2 ||
    names.length > 6 ||
    new Set(names).size !== names.length ||
    !names.every(valid) ||
    !names.some(type)
  )
    return null
  return names
}

const reduction = new Map([
  ['평균', 'mean'],
  ['최고', 'max'],
  ['최대', 'max'],
  ['최저', 'min'],
  ['최소', 'min'],
  ['합계', 'sum'],
  ['총합', 'sum'],
  ['합산', 'sum'],
])
const aggregate = '(' + [...reduction.keys()].join('|') + ')'
const after = new RegExp('^(' + atom + ')(?:이|가|을|를|의|은|는)?\\s+' + aggregate)
const before = new RegExp(
  '^' + aggregate + '\\s+(' + atom + ')(?:이|가|을|를|의|은|는)?(?=$|[\\s,.?!])'
)

// Order by the date of each subject's most recent observation. Taking
// the earliest row or looking at entry order would give different answers
// after a second visit. A subject is visible only after its first event.
function recency(c, keys, Relation) {
  const { raw, has } = c
  if (
    has('medicine', 'cost', 'wage', 'income', 'expiry', 'deadline', 'back') ||
    /[0-9]|몇번|몇일|며칠|얼마나|몇시|시각|소요|나이|간격|예정|기한|체류|기억력|수명|완료표시|누가더오래|평균|합계|횟수|자주|빈도|유통|대기시간|먹어도|식품|상했/.test(
      raw
    )
  )
    return null
  const first = /최초|처음/.test(raw) || /(?:^|\s)첫\s/.test(c.text)
  const recent = /마지막|최후|최근/.test(raw)
  const overdue =
    /(?:가장|제일)오(?:래|랫동안)|오래된/.test(raw) &&
    /(?:한|간|준|본|했던|만난|은|온)지|마지막|오래(?:동안)?(?:안|못)|오랫동안.{0,10}(?:못|안|없)|기록이없는/.test(
      raw
    ) &&
    /제일|가장|부터|순으로|누구|어떤|어느/.test(raw)
  if (overdue && first) return null
  if (
    !overdue &&
    (!keys.length ||
      first === recent ||
      !/언제|어느날|일자|날짜|던날|한날/.test(raw) ||
      !/비교|순위|가장|먼저|늦게|빠른|순서|부터|였던날|이었던날/.test(raw))
  )
    return null
  if (!keys.length) {
    const subject = c.text.match(
      /(?:어느|어떤|무슨)\s+([가-힣A-Za-z]{2,12}?)(?:이|가|을|를|은|는|한테)(?=\s|$)/
    )?.[1]
    keys = [
      subject && valid(subject) && !period.test(subject) && !/제일|가장|여기|누구/.test(subject)
        ? subject
        : has('peer', 'person') || /누구|누굴/.test(raw)
          ? '사람'
          : '대상',
    ]
  }
  if (
    keys.length > 2 ||
    new Set(keys).size !== keys.length ||
    keys.some((k) => !valid(k) || period.test(k))
  )
    return null
  const r = new Relation('기록 날짜 비교')
  for (const k of keys) r.field(k)
  const date = r.field('날짜', '@')
  r.step('by', ...keys).step(first ? 'earliest' : 'latest', date)
  if (overdue || /가장빠른|가장이른|오름차순|오래된순/.test(raw)) r.step('asc', date)
  else if (/가장늦|내림차순|최신순|최근순|가장최근/.test(raw)) r.step('desc', date)
  return r.step('note', '일어난 날을 기록하세요. 한 번 이상 기록한 대상만 비교합니다.')
}

export function attributes(c, Relation) {
  const { text, raw, has } = c
  // Do not elide additional constraints, supplied values or a second task.
  if (
    text.length > 200 ||
    /[\d%]|이상|이하|미만|초과|자동|예측|알림|추천|마다하루|지난주|이번주|이번달|지난달|하루에|매일|하루한|날마다|매주|매월|매년|시간대별|일자별|날짜별|일별로|중복|한번만|두번|번갈|돌아가|합계끼리|총량끼리|평균끼리|계산해서|비율로|단위당|제외|나눈|나눠|곱한|나누|더한|빼고|뺀값|차이|대비|한도|예산|개수제한|보내|기한이지나|출석부|기록한것만/.test(
      raw
    )
  )
    return null
  const matches = [...text.matchAll(axis)]
  const keys = matches.flatMap((m) => m.slice(1).filter(Boolean))
  const order = recency(c, keys, Relation)
  if (order || !matches.length) return order
  if (
    keys.length > 2 ||
    new Set(keys).size !== keys.length ||
    keys.some((s) => !valid(s) || period.test(s))
  )
    return null
  const last = matches.at(-1)
  const clause = text.slice(last.index + last[0].length).trim()
  const r = new Relation(keys.join(' · ') + ' 기록')
  for (const key of keys) r.field(key)
  const counts = clause.match(/평균|합계|총합|합산|최저|최고|최소|최대/g) ?? []
  if (counts.length > 1) return null
  if (
    !counts.length &&
    !/비교|순위|순서|짧은|높은|낮은|적은|긴쪽|뭐부터|먼저|제일(?!최근|처음|마지막)|많이|몇번|얼마|확률|할지|될지|할까|언제까지|빠른|계산|몇개|몇명|남은/.test(
      raw
    )
  ) {
    const names = columns(clause)
    if (
      names &&
      !names.some((k) => keys.includes(k)) &&
      !/확인해서|달라지는|추이|알려|추려|완료한것|가능한것|걸러|정렬|모아서|몇번|가장|중에서/.test(
        clause
      )
    ) {
      for (const name of names) r.field(name, type(name))
      return r
    }
    // Use the observation date, regardless of entry order. A time of
    // day or a deadline is not an observation date.
    const first = /처음|최초/.test(clause)
    const recent = /마지막|최근|최후/.test(clause)
    if (
      first !== recent &&
      /언제|날짜|일자/.test(clause) &&
      !/시각|기간|며칠|며칠째|현재|기한|예약|해야|예정|마감|시간|몇\s*시|,|(?:와|과|랑)\s/.test(
        clause
      ) &&
      /했|본|한\s*날|받은|발생|나온|봤|했었|관리|했던|왔|갔|간\s*날|봤던|방문|보낸|입고|출고|점검|검사|치른|쓴\s*날|만난|측정/.test(
        clause
      )
    ) {
      r.field('날짜', '@')
      return r.step('by', ...keys).step(first ? 'earliest' : 'latest', '날짜')
    }
    return null
  }
  if (
    counts.length !== 1 ||
    has(
      'deadline',
      'once',
      'medicine',
      'attendance',
      'clock',
      'stock',
      'due',
      'fee',
      'loan',
      'wage',
      'goal'
    ) ||
    /,|(?:와|과|랑|하고|또는|및)\s|(?:만|뿐인)\s|기록하고|합쳐|각각|얼마나\s*더/.test(clause)
  )
    return null
  const suffix = clause.match(after)
  const prefix = clause.match(before)
  const name = suffix?.[1] ?? prefix?.[2]
  if (
    !valid(name) ||
    keys.includes(name) ||
    period.test(name) ||
    (type(name) && type(name) !== '#') ||
    /^(?:시간|날짜|이름|제목|관리자)$/.test(name)
  )
    return null
  const sorting = clause.replace(/\s/g, '')
  const rank = /순으로|순서|제일|가장|오름차순|내림차순|(?:높은|낮은|큰|작은|많은|적은)순/.test(
    sorting
  )
  // Prefer the established measured-unit and group-query paths if they
  // already bound this noun. Their labels carry units and specialized hints.
  if (
    (c.legacy.includes('groupBy') && !/(?:높은|낮은|큰|작은)순으로/.test(sorting)) ||
    has('score', 'duration', 'moneyUnit', 'length', 'income', 'speed') ||
    (!rank && has('weight', 'quantity')) ||
    /금액|비용|가격|요금|지출|소득|급여|수입/.test(name)
  )
    return null
  r.field(name, '#')
  r.step('by', ...keys).step(reduction.get(counts[0]), name)
  // Inspect the direction in the comparison clause. A syllable in
  // the key (e.g. 작업실, 제작소) says nothing about numeric order.
  if (rank) {
    const ascending =
      !/내림차순/.test(sorting) &&
      /낮(?:은|아|았|게)|작(?:은|아|았|게)|적은|짧(?:은|아|았)|오름/.test(sorting)
    r.step(ascending ? 'asc' : 'desc', name)
  }
  return r
}
