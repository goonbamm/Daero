// Infer roles from short phrases. Domain nouns are extracted from the
// sentence and never used as keys into a catalog of applications.
import { compareOptions } from './objectives.js'
import { isName } from '../../public/expr.js'
import { programFor, Relation } from './relation.js'

const hints = {
  group:
    '공동 함께 각자 다같이 같이 동료끼리 친구끼리 모임 회식 일행 모둠 정산 나눠 나누 분담 엔분의일 여럿',
  person: '사람 누가 누구 개인별 사람별 각자의 가족 동료 회원 담당자 자기몫',
  paid: '내줬 대신낸 지불 지출 냈는 냈어 냈지 낸돈 냈던 쓴돈 대신결제 결제액 부담한 사용금액 낸금액',
  allocation: '정산 나눠 분담 몫 미정산 갚아 균등 반반 똑같이',
  memory: '헷갈 헛갈 기억 까먹 잊어 빠뜨려 놓쳐 모르겠 혼동 기억안 혼란 중복 깜빡',
  shared: '가족 식구 동거인 동료 둘이 조원 친구들 담당자 관리인 보호자 여럿 번갈아',
  care: '돌봄 돌보고 먹이 밥을 먹었 먹였 먹은지 사료 약을 투약 복용 산책 물주 물을줬 돌봤 청소했',
  once: '두번 중복 겹쳐 이미했 했는지 또했 또줄 한번만 한차례',
  medical: '투약 복용 약을 약먹 약줬 약먹였 약품 알약 약주는 약챙',
  expiry:
    '만료 소비기한 유통기한 유효기한 사용기한 유효기간 유통기간 상해서 상해버 상하기 상할까 상하네 상하더 버리게돼',
  stock: '재료 식품 반찬 음식 식재료 냉장고 먹거리 과일 야채 간식 우유 채소',
  deadline: '마감 마쳐야 기한이 반납해야 반납일 제출일 마감일 반납기한 제출기한',
  log: '적고 기록 적어 저장 남기 남겨 메모 모으 정리 확인 관리',
  repeat: '매번 마다 매일 자꾸 계속 날마다 때마다',
  date: '날짜 날마다 일자 며칠 매일 일별',
  sum: '합계 합산 총합',
  mean: '평균',
  high: '높은 높았 높은지 최고 최대 가장긴 제일큰',
  low: '낮은 낮았 낮은지 최저 최소 짧은',
  freq: '몇번씩 몇번이나 횟수순 자주 빈번 빈도',
}

function grams(word) {
  const parts = new Set()
  for (let i = 1; i < word.length; i++) parts.add(word.slice(i - 1, i + 1))
  return parts
}
const vocabulary = Object.entries(hints).flatMap(([tag, list]) =>
  list.split(' ').map((stem) => [tag, stem, grams(stem)])
)

export function tag(text) {
  const raw = text.replace(/[\s.,!?。]/g, '').replaceAll('예약을', '예약')
  const scores = new Map()
  const found = grams(raw)
  for (const [name, stem, features] of vocabulary) {
    if (scores.get(name) === 1) continue
    let score = 0
    if (raw.includes(stem)) score = 1
    else if (features.size >= 4) {
      let overlap = 0
      for (const part of features) if (found.has(part)) overlap++
      score = overlap / features.size
    }
    if (score >= 0.8 && (scores.get(name) ?? 0) < score) scores.set(name, score)
  }
  const has = (...tags) => tags.some((name) => scores.has(name))
  return { raw, text, scores, has }
}

// Decline supplied magnitudes we would otherwise lose, and tasks that
// cannot be resolved with inputs from the user alone.
function restricted(t) {
  return /[^\s가-힣a-zA-Z,.?!。·]|안해|하지마|말고|아니야|서로다른비율|가중|차등|비례|보내줘|전송|연동|자동|센서|진단|처방|결제해|송금|치료|검색|추천|알림|알람|촬영|예측|실시간|문자보내|음성인식|실제위치|시간대별|주가|누르는|버튼|먹어도되|먹여도되|복용량|투약량|(?<!사)용량|얼마나먹|얼마먹|건강상태|안전한지|내일날씨|계좌|이체/.test(
    t
  )
}

// Require delimited, bounded nouns. None of the following rules can supply
// a free expression, a value or a user-defined handler to the interpreter.
const token = '[가-힣a-zA-Z][가-힣a-zA-Z0-9]{0,14}?'
const boundary = '(?:^|[\\s,])'
const end = '(?=$|[\\s,.?!])'
const axis = new RegExp(
  boundary + '(' + token + ')(?:들)?\\s*(?:별(?:로|의)?|마다|에따라|에\\s+따라)' + end,
  'g'
)
const object = new RegExp(boundary + '(' + token + ')(?:들)?(?:을|를|은|는|의|가|이)' + end, 'g')
const measurable = new RegExp(
  boundary +
    '(' +
    token +
    ')(?:의|이|가|을|를|은|는)?\\s+(?:지금까지\\s*)?(평균|총합|합계|최대|최소|최저|최고|제일\\s*(?:높|낮|길|짧)|가장\\s*(?:높|낮|길|짧))'
)
const prefixMeasure = new RegExp(
  boundary +
    '(평균|총합|합계|최대|최소|최저|최고)\\s+(' +
    token +
    ')(?:이|가|을|를|은|는|의)?' +
    end
)
const ignore = new Set(
  (
    '내 나 내가 저 너 제 일 날 날짜 시간 매일 매주 매달 해 주 달 월 시 때 곳 언제 누가 처음 최근 마지막 이번 오늘 어제 지금 지금까지 ' +
    '대략 제일 얼마 그때 각각 하나 그거 기록 평균 합계 몇 우리 내일 가장 최대 최소 최고 최저 직접 측정해서 각자 기준 항목 결과 ' +
    '날마다 진짜 궁금 어떤 어느 종종 그중 가끔 누구 뭔지 하루 기록하고 적고 적어 재서 측정하고 기록한 모아서 구해서 계속 ' +
    '계산하고 나중에 보고 알고 기록해서 때마다 어딘지 모든 전부 중에 중에서 여러 비교해서 측정한 확인한 얼마나 어디 요일 단위 회 이름'
  ).split(' ')
)
const safe = (name) =>
  name &&
  !ignore.has(name) &&
  isName(name) &&
  !/(?:요일|부터|한번|주일|개월|년에|매년|기간|할때|날짜|기한|분기|시간|얼마씩|마감일|까지|가장|언제|오늘|이번|모임때|매번|매일)$/.test(
    name
  )

function objective(text) {
  const m = text.match(measurable)
  if (m && safe(m[1])) return [m[1], m[2]]
  const p = text.match(prefixMeasure)
  if (p && safe(p[2])) return [p[2], p[1]]
  return []
}
function reduction(word) {
  if (/평균/.test(word)) return 'mean'
  if (/총합|합계|합산/.test(word)) return 'sum'
  return /최저|최소|짧|낮/.test(word) ? 'min' : 'max'
}

const named = new RegExp('^' + token + '$')
function dataType(name) {
  if (/(?:여부|유무|확인함|완료함)$/.test(name)) return '!'
  if (
    /날짜$|일자$|^(?:검사|투입|작업|출고|입고|시작|종료|완료|정비|접수|구매|등록|입학|납품|설치|이용|입장|입실|방문)일$/.test(
      name
    )
  )
    return '@'
  if (/시각$/.test(name)) return '~'
  if (
    /(?:연비|여유분|개수|횟수|수량|부수|잔수|인원수|단가|비용|가격|무게|금액|온도|습도|농도|밀도|각도|밝기|크기|방문수|밑변|높이|길이|너비|넓이|두께|깊이|거리|속도|압력|소요분|수치|량|평점|점수|면적|부피|지름|둘레|률|율)$/.test(
      name
    )
  )
    return '#'
  return ''
}

function attributes(rest, keys, c) {
  if (
    !c.has('log', 'repeat', 'memory') ||
    /순위|제일|비교|평균|최대|최저|최소|합산|총합|누계|확률|차이|제한|각각몇|중복/.test(rest)
  )
    return null
  const body = rest
    .trim()
    .match(
      /^(.{3,85}?)(?:을|를|이|가|은|는|도)?\s*(?:자꾸\s*|함께\s*|한번에\s*|같이\s*|계속\s*|매번\s*)?(?:기록|메모|기억|적어|적고|저장|남겨|남기|헷갈|까먹|잊어)/
    )
  if (!body) return null
  const names = body[1].split(/\s*(?:,|이랑\s+|랑\s+|와\s+|과\s+|하고\s+|및\s+)\s*/).map((s) => {
    const words = s.split(/\s+/)
    return words.length <= 3 && dataType(words.at(-1)) ? words.join('') : s
  })
  if (names.length < 2 || names.length > 6 || new Set(names).size !== names.length) return null
  for (const name of names) {
    if (!named.test(name) || !isName(name) || keys.includes(name)) return null
    if (!safe(name) && !/^(?:날짜|일자|이름|시간)$|(?:일자|날짜)$/.test(name)) return null
  }
  const list = names.map((name) => [name, dataType(name)])
  return list.some(([, type]) => type) ? list : null
}

// Bind operands by clause before choosing an aggregate. The average of
// per-record rates is generally different from a ratio of totals.
const patterns = [
  [
    new RegExp(
      boundary +
        '(' +
        token +
        ')(?:을|를)\\s+(' +
        token +
        ')(?:으로|로)\\s*(나눈|나누|나눠|곱한|곱해)'
    ),
    false,
  ],
  [
    new RegExp(
      boundary +
        '(' +
        token +
        ')(?:에서|에)\\s+(' +
        token +
        ')(?:을|를)\\s*(뺀|빼|더한|더해|곱한|곱해)'
    ),
    false,
  ],
  [
    new RegExp(
      boundary +
        '(' +
        token +
        ')(?:와|과)\\s+(' +
        token +
        ')(?:의)?\\s+(차이|곱|합)(?=\\s|을|의|이|은|가)'
    ),
    false,
  ],
  [
    new RegExp(boundary + '(' + token + ')\\s+(대비)\\s+(' + token + ')(?:의|이|가|을|를)?' + end),
    true,
  ],
]
// Match a comparative word in the objective clause. A bare syllable such
// as 작 also appears in unrelated Korean nouns like 작업장 or 제작비.
function direction(text) {
  const s = text.replace(/\s+/g, '')
  if (/오름차순/.test(s)) return 'asc'
  if (/내림차순/.test(s)) return 'desc'
  return /낮(?:은|았|아|을|게)|작(?:은|았|아|을|게)|적은|짧(?:은|았|아|을|게)|가벼운/.test(s)
    ? 'asc'
    : 'desc'
}
function perObservation(c, keys, rest) {
  if (/합계끼리|총량끼리|평균끼리|비교해서|총합을|합의비|가중|단위환산|퍼센트|증가율/.test(c.raw))
    return null
  for (const [regex, reversed] of patterns) {
    const m = regex.exec(rest)
    if (!m || !safe(m[1])) continue
    const [left, right, verb] = reversed ? [m[3], m[1], m[2]] : [m[1], m[2], m[3]]
    if (
      !safe(left) ||
      !safe(right) ||
      left === right ||
      keys.includes(left) ||
      keys.includes(right)
    )
      continue
    const tail = rest.slice(m.index + m[0].length).replace(/\s/g, '')
    if (/다시|그후|나누|나눠|곱하|곱한|제외|아닌|빼고|더해|최신|개월|금액당/.test(tail)) return null
    const reduce = [...tail.matchAll(/평균|총합|합산|합계|최소|최저|최대|최고/g)]
    if (reduce.length !== 1) return null
    const operation = /^나|대비/.test(verb)
      ? 'ratio'
      : /^곱/.test(verb)
        ? 'product'
        : /^차/.test(verb)
          ? 'gap'
          : /^빼|뺀/.test(verb)
            ? 'subtract'
            : 'sum'
    const r = new Relation(keys.join(' · ') + ' 비교')
    for (const k of keys) r.field(k)
    r.field(left, '#')
    r.field(right, '#')
    r.calculation = { left, right, operation }
    r.step('by', ...keys).step(reduction(reduce[0][0]), '계산값')
    if (/순|제일|가장|높은|낮은|큰쪽|작은쪽/.test(tail)) r.step(direction(tail), '계산값')
    return r
  }
  return null
}

function observation(c) {
  const { text, raw, has } = c
  if (
    /저번주|지난달|언제까지|마감|미래|뉴스|예상|예정|현재시각|다음번|예약|진료|온라인|최신|어디서구|미세먼지|예보|확률|실시간방송|소식|투약|예산|상한|한도|세금|금리|며칠|얼마나남|앞으로|일정/.test(
      raw
    )
  )
    return null
  const matches = [...text.matchAll(axis)].filter((m) => safe(m[1]))
  const dates =
    /마지막|처음|최근/.test(raw) &&
    /언제|날짜|마지막날|처음본날/.test(raw) &&
    !/얼마|횟수|제일|평균|총합|높은|낮은|급한|가장(?!최근|처음|마지막)|까지|몇시|시각|할지|갈지|해야할/.test(
      raw
    )
  if (dates && !matches.length) {
    const i = text.search(/마지막|맨처음|처음|최근/)
    const o = [...text.slice(0, i).matchAll(object)].filter((m) => safe(m[1])).at(-1)
    if (o) matches.push(o)
  }
  const keys = matches.map((m) => m[1])
  if (!keys.length || keys.length > 2 || new Set(keys).size !== keys.length) return null
  const r = new Relation(keys.join(' · ') + ' 기록')
  for (const key of keys) r.field(key)
  if (dates) {
    const first = /처음/.test(raw)
    const last = /마지막|최근/.test(raw)
    if (first === last) return null
    r.field('날짜', '@')
    return r.step('by', ...keys).step(first ? 'earliest' : 'latest', '날짜')
  }
  const m = matches.at(-1)
  const rest = text.slice(m.index + m[0].length)
  const derived = perObservation(c, keys, rest)
  if (derived) return derived
  if (/차이|나눈|나눠|나누|곱한|곱해|대비|더한|뒤에|뺀|빼고|합산한/.test(rest)) return null
  const data = attributes(rest, keys, c)
  if (data) {
    for (const [name, type] of data) r.field(name, type)
    return r
  }
  if (
    has('paid', 'medical', 'deadline', 'expiry') ||
    /(?:와|과|이랑|랑|하고|또는|,|및)\s/.test(rest)
  )
    return null
  const [field, op] = objective(rest)
  if (!field || keys.includes(field)) return null
  if (/(?:평균|합계|최대|최소|최고|최저).*(?:평균|합계|최대|최소|최고|최저)/.test(rest)) return null
  if (!has('mean', 'sum', 'high', 'low', 'log', 'repeat', 'memory')) return null
  if (has('date') && /매일|날짜|날마다|일별/.test(raw)) r.field('날짜', '@')
  r.field(field, '#')
  r.step('by', ...keys).step(reduction(op), field)
  if (/순으로|순서|제일|가장|오름차순|내림차순|(?:높은|낮은|큰|작은|많은|적은)\s*순/.test(rest))
    r.step(direction(rest), field)
  return r
}

function assign(c) {
  const { has, raw } = c
  const byPerson = has('person') && has('paid')
  if (
    byPerson &&
    has('group', 'allocation', 'shared') &&
    !/비율|할인|세금|회비|매출|정기|급여/.test(raw)
  ) {
    const r = new Relation('함께 낸 돈')
    r.field('이름')
    r.field('결제액_원', '#')
    return r.step('by', '이름').step('sum', '결제액_원').step('center')
  }
  if (
    (has('care', 'medical') && has('memory', 'once') && has('person', 'shared', 'medical')) ||
    (has('once') && has('shared') && has('log', 'memory'))
  ) {
    const r = new Relation('중복 확인')
    const entity = r.field('대상')
    const job = r.field(has('medical') ? '약품' : '할_일')
    const when = r.field('날짜', '@')
    const turn = r.field('회차')
    r.field('담당자')
    return r.step('unique', entity, job, when, turn)
  }
  if (has('medical')) return null
  if (
    (has('expiry') && (has('stock') || /기한|만료|유효/.test(raw))) ||
    (has('deadline') && (has('memory', 'log') || /먼저|순서|뭐부터|언제까지/.test(raw)))
  ) {
    const r = new Relation('기한이 빠른 순서')
    const food = has('stock')
    r.field(food ? '식재료' : '항목')
    const when = r.field(food ? '소비기한' : '기한', '@')
    return r.step('asc', when).step('done')
  }
  if (has('freq') && !has('paid', 'mean', 'sum')) {
    const groups = [...c.text.matchAll(axis)].map((m) => m[1]).filter(safe)
    if (!groups.length && !/어느|무엇|어떤|누가|누구/.test(raw)) return null
    const r = new Relation('횟수 비교')
    if (!groups.length) groups.push(has('person') ? '이름' : '항목')
    for (const key of groups) r.field(key)
    return r
      .step('by', ...groups)
      .step('count')
      .step(/드문|적은|낮은/.test(raw) ? 'asc' : 'desc', 'count')
  }
  return observation(c)
}

export function generate(input) {
  if (typeof input !== 'string' || input.length > 200) return null
  const text = input.trim().normalize()
  if (text.length < 4 || !/[가-힣]/.test(text) || restricted(text.replace(/\s/g, ''))) return null
  try {
    const c = tag(text)
    const comparison = !c.has('medical') && compareOptions(text)
    if (comparison) return comparison
    const r = assign(c)
    if (!r) return null
    const source = programFor(r)
    const fields = Object.freeze([...r.fields].map(([name, type]) => Object.freeze({ name, type })))
    return Object.freeze({
      fields,
      roles: Object.freeze([...c.scores.keys()]),
      outline: r.outline(),
      program: Object.freeze({ type: 'program', source }),
    })
  } catch {
    return null
  }
}
