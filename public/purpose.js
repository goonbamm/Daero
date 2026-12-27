import model from './signal-weights.js'
import { spans, compact } from './spans.js'
import { compileOutline } from './outline.js'
import { collection } from './records.js'
import { quantities } from './ground.js'
import { isName } from './expr.js'
import { projection } from './columns.js'

// A relation is a proposed data model, not a chosen application. Every axis
// can supply a column, a constraint, a projection, or a reduction. Lowering,
// including all handlers, is left to the same compiler that a host can use.
class Relation {
  fields = new Map()
  steps = []
  given = new Set()
  constructor(title) {
    this.title = title
  }
  field(name, type = '') {
    if (!this.fields.has(name)) this.fields.set(name, type)
    else if (this.fields.get(name) !== type) throw new Error('Incompatible roles')
    return name
  }
  step(...args) {
    this.steps.push(args.join(' '))
    return this
  }
  source() {
    const fields = [...this.fields].map(([name, type]) => name + type)
    return [fields.join(' '), ...this.steps].join(' | ')
  }
}

function analyze(text, interim, prior) {
  const values = spans(model, text)
  const signal = (key) => values.get(key)?.value ?? 0
  const keys = [...values.keys()].filter((k) => signal(k) >= 0.675)
  const tags = new Set(keys)
  const confidence = keys.length ? keys.reduce((sum, k) => sum + signal(k), 0) / keys.length : 0
  // Korean compounds may have the same syllable sequence across a word boundary.
  // Discount stems with a more specific reading in the same span.
  const uninterrupted = compact(text)
  if (/인분/.test(uninterrupted) && !/시간|분당|소요/.test(uninterrupted)) tags.delete('duration')
  if (
    /끝냈|해냈|보냈|꺼냈|마쳤/.test(uninterrupted) &&
    !/비용|결제|돈|회비|금액/.test(uninterrupted)
  ) {
    tags.delete('shared')
    tags.delete('dues')
  }
  if (
    /하루에/.test(uninterrupted) &&
    !/일자|날짜|매일|매주|당일|같은날|하루에(?:한|1)번/.test(uninterrupted)
  )
    tags.delete('date')
  if (/얼마나(?:오래|걸|기다)|걸린분|몇분씩/.test(uninterrupted)) tags.add('duration')
  if (/총\s*(?!무|기|회|리|명|소리|합리|점검)(?=[가-힣])/.test(text)) tags.add('sum')
  if (/산책/.test(uninterrupted) && !/쪽|페이지|독서|읽/.test(uninterrupted)) tags.delete('page')
  if (
    /(?:후보|선택지|항목).*(?:많이|최다)(?:뽑힌|받|선택)/.test(uninterrupted) &&
    !tags.has('score')
  )
    tags.add('votes')
  // Distinguish a clock point from a duration. Also, 먼저 asks for
  // precedence and does not itself say which end of a scale to prefer.
  if (
    tags.has('clock') &&
    /몇시간/.test(uninterrupted) &&
    !/시각|시작|몇시(?!간)|몇분에|시간순|오전|오후/.test(uninterrupted)
  )
    tags.delete('clock')
  if (values.get('low')?.phrase === '먼저' && (tags.has('high') || tags.has('priority')))
    tags.delete('low')
  if (
    tags.has('cost') &&
    tags.has('rotation') &&
    (tags.has('equal') || tags.has('peer')) &&
    /돌아가|차례|교대|번갈|교대로/.test(uninterrupted)
  )
    tags.add('shared')
  if (
    tags.has('owner') &&
    tags.has('memory') &&
    tags.has('person') &&
    /맡|담당|분담|분배|할당/.test(uninterrupted)
  )
    tags.add('work')
  if (
    tags.has('event') &&
    tags.has('when') &&
    tags.has('date') &&
    !tags.has('order') &&
    !tags.has('book')
  )
    tags.add('memo')
  if (
    tags.has('item') &&
    tags.has('gap') &&
    (tags.has('site') || tags.has('group')) &&
    !/예산|기한|며칠|얼마동안/.test(uninterrupted)
  )
    tags.add('stock')
  if (tags.has('back') && (tags.has('date') || tags.has('order'))) tags.add('deadline')
  if (tags.has('rotation') && tags.has('clock') && tags.has('order')) tags.delete('rotation')
  const has = (...labels) => labels.some((k) => tags.has(k))
  const raw = compact(text)
  const facts = quantities(text)
  const legacy = [...(prior?.options.flags ?? [])]
  function param(r, name, amount, kind = 'money') {
    const match = facts.filter((n) => n.kind === kind)
    if (match.length === 1 && match[0].value > 0) {
      r.given.add(name)
      amount = match[0].value
    }
    return name + '=' + amount
  }
  const paired = has('person', 'peer', 'owner', 'guest')
  const ranked =
    has('rank', 'extreme', 'order') ||
    (has('high', 'low') && has('place', 'person', 'owner', 'label', 'group'))
  const unique = has('once') || (has('care') && has('memory', 'peer', 'dependent', 'owner'))
  const dated = has('date', 'deadline', 'expiry', 'due', 'when')
  const logged = has('log', 'repeat', 'memo')
  const lower = has('low') && (!has('high') || values.get('low').end > values.get('high').end)
  return {
    text,
    raw,
    interim,
    prior,
    values,
    has,
    confidence,
    keys: [...tags],
    facts,
    trip:
      has('duration') &&
      /에서.+까지/.test(raw) &&
      /가는데|오는데|이동|걸어가|달려|걸릴|도착/.test(raw) &&
      !has('date', 'clock', 'mean', 'sum', 'score', 'cost', 'order') &&
      !/근무|출근부터|영업|인원|마감일|기차표|실제/.test(raw),
    legacy,
    param,
    paired,
    ranked,
    unique,
    dated,
    logged,
    lower,
  }
}

function keyLabel(c) {
  // Ground an arbitrary category in the user's words. The suffix makes its
  // role clear even for an unknown noun or a recognition spelling variant.
  const matches = [
    ...c.text.matchAll(/([가-힣a-zA-Z]{2,14})\s*별(?:로|마다|은|을|의|[이가]|(?=\s|$))/g),
  ]
  for (const [, label] of matches.reverse()) {
    if (!/날짜|일자|시간|요일|기록|매일|분류/.test(label) && isName(label)) return label + '_이름'
  }
  if (c.has('person', 'owner')) return '사람'
  if (c.has('place')) return '장소'
  return '항목'
}

// Candidates in common are a division of one relation by its distinct
// participants. Dates and arbitrary categories use the same operation.
function intersection(c) {
  const { has, raw, text } = c
  if (
    !has('align') ||
    has('speed', 'length', 'mean', 'cut', 'charge', 'score') ||
    /피하|없도록|빼고|제외|중복|충돌|서로다른|겹치지|미포함|없는항목/.test(raw)
  )
    return null
  const calendar =
    has('calendar', 'event', 'date', 'clock', 'book') || /일정|요일|가능한날|되는날|모임/.test(raw)
  const atTime = /시간대|시각|몇시|가능한시간/.test(raw)
  const dims = calendar
    ? null
    : text.match(
        /(?:모든|각|여러)\s+([가-힣a-zA-Z0-9]{1,14}?)(?:에서|에|마다|의|들에|들이|이|가)?\s+(?:모두\s+|전부\s+|공통(?:으로|인)?\s+|가지고\s+|있는\s+|하는\s+|담긴\s+|보유한\s+|갖춘\s+)*([가-힣a-zA-Z0-9]{2,14}?)(?:을|를|이|가|은|는|들)?(?:\s|[.?]|$)/
      )
  if (!calendar && (!dims || !/공통|교집합|모두|전부/.test(raw))) return null
  const r = new Relation(calendar ? '함께 가능한 일정' : '공통 항목')
  const who = r.field(calendar ? '참여자' : dims[1])
  const keys = calendar
    ? [r.field('가능한_날짜', '@'), ...(atTime ? [r.field('가능한_시각', '~')] : [])]
    : [r.field(dims[2])]
  r.step('unique', who, ...keys)
    .step('by', ...keys)
    .step('cover', who)
    .step('desc', who)
  return r.step(
    'note',
    calendar
      ? '가능한 일정을 하나씩 기록하세요. 기록이 없는 사람은 비교에 포함되지 않아요.'
      : '입력한 값만 비교해요. 적지 않은 대상은 결과에 포함되지 않아요.'
  )
}
function clockShift(c) {
  const { has, raw, facts } = c
  if (
    has('beginPoint') === has('endPoint') ||
    (has('priority', 'once', 'mean', 'rank', 'log', 'expiry', 'order') &&
      !/끝나|출발|도착/.test(raw))
  )
    return null
  if (
    has('deadline', 'moneyUnit', 'score', 'speed', 'length', 'days', 'date') ||
    /몇시간동안|지각|막차|교통상황|노선|운행정보|첫차|도착정보/.test(raw)
  )
    return null
  if (
    facts.length > 1 ||
    facts.some((n) => n.kind !== 'duration' || n.unit === '초') ||
    /[0-9한두세네다섯여섯일]{1,2}시(?!간)/.test(raw)
  )
    return null
  const backward = has('beginPoint')
  const r = new Relation(backward ? '시작 시각 계산' : '종료 시각 계산')
  const clock = r.field(backward ? '종료_시각' : '시작_시각', '~')
  const duration = facts[0]
  const mins = duration ? duration.value * (duration.unit === '시간' ? 60 : 1) : 45
  if (!Number.isInteger(mins) || mins <= 0) return null
  const value = r.field('소요_분', '#' + mins)
  if (duration) r.given.add(value)
  const result = 'minuteNumber(' + clock + ')' + (backward ? '-' : '+') + value
  return r
    .step('require', value + '>=0&&floor(' + value + ')==' + value)
    .step('show', (backward ? '시작_시각' : '종료_시각') + '=clockText(' + result + ')')
    .step('show', '날짜_차이_일=floor((' + result + ')/1440)')
    .step('note', '자정을 넘기면 날짜 차이가 바뀝니다. 입력한 시간만으로 계산합니다.')
}

function schedule(c) {
  const { raw, has, paired, dated, logged, unique } = c
  const expiry =
    has('expiry') ||
    (has('gap') &&
      /사용|쓰기|쓰고|먹을|먹기/.test(raw) &&
      /쿠폰|상품권|이용권|카드|교환권|티켓/.test(raw))
  const booking = has('book') && (has('once', 'duration', 'clock', 'date') || /받|잡/.test(raw))
  const owner = has('owner', 'guest') || (has('person') && has('event', 'work', 'loan'))
  const timetable = has('clock') || (has('event', 'work') && has('duration') && has('order'))
  if (
    has('days') &&
    has('gap', 'anchor', 'deadline', 'event', 'expiry') &&
    !has('page', 'perDay', 'perMonth', 'goal', 'speed')
  ) {
    const r = new Relation('남은 날짜')
    const a = r.field('기준일', '@')
    const b = r.field('목표일', '@')
    return r
      .step('show', '남은_일수=dayNumber(' + b + ')-dayNumber(' + a + ')')
      .step('note', '기준일을 빼고 계산해요. 지나간 날은 음수로 표시합니다.')
  }
  if (
    has('attendance') &&
    !has('freq', 'mean', 'sum') &&
    (has('log', 'date', 'once', 'event', 'memory', 'person') || /출석부|출결/.test(raw))
  ) {
    const r = new Relation('날짜별 출석')
    const person = r.field('참여자')
    const day = r.field('날짜', '@')
    return r.step('unique', person, day).step('by', person).step('count').step('desc', 'count')
  }
  if (
    has('care') &&
    !has('loan', 'back') &&
    (has('medicine', 'dependent', 'peer') || /돌봄|돌보|먹이|사료|물주|밥|먹었/.test(raw)) &&
    (unique || (has('medicine', 'dependent') && has('log', 'memory', 'peer', 'owner'))) &&
    !expiry
  ) {
    const med = has('medicine')
    if (med && /처방해|권장|얼마나먹|먹여도|먹어도|몇알|몇정|진단|치료/.test(raw)) return null
    const r = new Relation(med ? '투약 기록' : '돌봄 기록')
    const subject = r.field('대상')
    const medicine = med ? r.field('약품명') : null
    const day = r.field('날짜', '@')
    r.field('담당자')
    const slot = r.field('회차', '?')
    r.step('unique', ...[subject, medicine, day, slot].filter(Boolean)).step(
      'note',
      '현재 탭에서만 확인해요. 같은 날 여러 번이면 회차를 적으세요.'
    )
    if (med) r.step('note', '처방을 확인하세요. 기록만으로 투약 여부를 결정하지 마세요.')
    return r
  }
  if (
    (has('forward') &&
      !has('fee', 'wage', 'goal', 'stock', 'purchase', 'speed', 'page', 'score', 'cost') &&
      !/공부량|하루에몇|저축|갚|지출액|용돈|비율/.test(raw)) ||
    booking ||
    (timetable && !has('mean', 'sum', 'delta', 'score', 'freq')) ||
    (expiry && !has('cutLow')) ||
    has('deadline', 'due') ||
    (has('back') && !paired && /기[안한]|뭐부터|먼저/.test(raw)) ||
    (has('event') &&
      dated &&
      !has('pack', 'memo', 'sum', 'mean', 'cost', 'score') &&
      (has('order', 'memory', 'log') || owner || /행사|일정|약속/.test(raw))) ||
    (owner &&
      dated &&
      has('complete', 'work', 'guest') &&
      !has('score', 'sum', 'mean') &&
      (has('guest') || !has('pack')))
  ) {
    const r = new Relation(
      expiry ? '기한 관리' : booking ? '예약 일정' : timetable ? '시간표' : '일정 관리'
    )
    r.field(
      expiry && has('food')
        ? '식재료'
        : has('loan', 'back')
          ? '물건'
          : has('work')
            ? '할_일'
            : expiry || has('due')
              ? '항목'
              : '일정'
    )
    const day =
      !timetable || booking || (dated && !/오늘|하루에/.test(raw))
        ? r.field(
            expiry
              ? has('food')
                ? '소비기한'
                : '유효기한'
              : has('back')
                ? '반납일'
                : has('deadline')
                  ? '마감일'
                  : '날짜',
            '@'
          )
        : null
    const time = timetable || booking ? r.field('시작_시각', '~') : null
    if (owner && !booking) r.field(has('guest') ? '참여자' : '담당자')
    if (has('due')) r.field('금액_원', '#')
    if (booking || (unique && time)) r.step('unique', ...[day, time].filter(Boolean))
    r.step('asc', ...[day, time].filter(Boolean))
    r.step('done')
    if (booking) r.step('note', '같은 시각의 중복 예약을 막아요. 진행 시간은 계산하지 않아요.')
    return r
  }
  if (
    has('dues') &&
    has('person', 'peer', 'complete') &&
    !has('shared', 'equal', 'budget', 'goal', 'sum', 'mean', 'rank')
  ) {
    const r = new Relation('회비 납부')
    r.field('회원')
    return r.step('done').step('note', '아직 내지 않은 회원을 넣고, 납부하면 완료하세요.')
  }
  if (has('loan', 'back') && paired && !has('rank', 'mean', 'freq', 'cost', 'perMonth', 'income')) {
    // A previous lending program has the same semantics and two stable labels.
    if (c.legacy.includes('detail') && c.legacy.includes('open')) return null
    const r = new Relation('대여 관리')
    r.field('물건')
    r.field('빌린_사람')
    return r.step('done').step('note', '반납한 항목을 눌러 완료하세요.')
  }
  if (
    has('site') &&
    has('item', 'memory') &&
    !has(
      'extreme',
      'freq',
      'mean',
      'sum',
      'duration',
      'movement',
      'loan',
      'cost',
      'score',
      'quantity'
    )
  ) {
    const r = new Relation('물건 위치')
    r.field('물건')
    r.field('보관_장소')
    return r
  }
  if (
    ((has('work') && owner && has('complete', 'log', 'memory', 'person')) ||
      (has('pack') && has('item', 'work', 'memory', 'complete'))) &&
    !has(
      'priority',
      'score',
      'mean',
      'rotation',
      'freq',
      'sum',
      'pair',
      'draw',
      'votes',
      'cost',
      'length',
      'duration',
      'journey',
      'capacity'
    )
  ) {
    const r = new Relation(owner ? '업무 분담' : '준비 목록')
    r.field(owner ? '할_일' : '준비물')
    if (owner) r.field('담당자')
    return r.step('done')
  }
  if (
    has('memo') &&
    !has('income', 'duration', 'cost', 'score', 'mean', 'sum', 'length') &&
    (!has('quantity') || /문제|언제/.test(raw)) &&
    (dated || (logged && has('memory', 'repeat')))
  ) {
    const r = new Relation('날짜별 기록')
    r.field('기록일', '@')
    r.field('내용')
    return r.step('asc', '기록일')
  }
  return null
}

function balances(c) {
  const { has, raw, paired, param, logged } = c
  if (
    has('shared') &&
    (has('peer', 'person', 'owner', 'equal', 'rotation') || /정산|분담|각자/.test(raw)) &&
    !/이자|대출|가중|비례|비율|시간당|송금/.test(raw) &&
    !has('loan', 'cut', 'wage')
  ) {
    if (c.facts.some((n) => n.kind === 'money' || (n.kind === 'people' && n.value > 1))) return null
    const r = new Relation('함께 쓴 비용')
    const who = r.field('참여자')
    r.field('내역', '?')
    const money = r.field('결제_원', '#')
    return r.step('roster', who).step('by', who).step('sum', money).step('center')
  }
  const items =
    has('stock') ||
    (has('item', 'category') && has('movement', 'cutLow', 'threshold')) ||
    (has('quantity') && has('cutLow', 'threshold'))
  if (
    items &&
    !has('loan', 'back', 'pack', 'work', 'memo') &&
    !has('mean', 'speed', 'produce', 'purchase') &&
    !/이자|재고자산|이익|계산식/.test(raw)
  ) {
    const below = has('cutLow', 'threshold')
    const signed =
      has('movement') || (!below && has('stock') && has('gap', 'category', 'item', 'log', 'group'))
    const r = new Relation(below ? '보충할 품목' : '품목별 수량')
    const key = r.field('품목')
    const qty = r.field('수량', '#')
    if (signed && (!below || /입고|출고/.test(raw)))
      r.step('signed', qty).step('by', key).step('sum', qty)
    else if (!below) return null
    if (below) {
      r.step(/이하/.test(raw) ? 'le' : 'lt', qty, param(r, '최소_기준', 5, 'quantity')).step(
        'asc',
        qty
      )
    } else if (has('order', 'extreme')) r.step(c.lower ? 'asc' : 'desc', qty)
    return r
  }
  if (
    has('budget', 'goal') &&
    (has('gap') || (has('goal') && logged && !has('income', 'sum'))) &&
    !has('months', 'page', 'purchase', 'produce', 'perDay', 'cut') &&
    (has('log', 'repeat') || /적립|할때|쓸때|쓸수있는|입금/.test(raw)) &&
    !has('score', 'loan') &&
    !c.facts.some((n) => n.kind === 'period' || n.kind === 'duration')
  ) {
    const savings = has('goal') && !has('budget')
    const r = new Relation(savings ? '저축 기록' : '남은 예산')
    const amount = r.field(savings ? '저축액_원' : '지출액_원', '#')
    r.field('내용', '?')
    return r
      .step('require', amount + '>0')
      .step('sum', amount)
      .step('remain', param(r, savings ? '목표_금액' : '예산_원', 100000))
  }
  return null
}

function metric(c) {
  const { has, raw } = c
  if (has('priority')) return '중요도_점수'
  if (has('speed') && has('delta', 'relative') && !has('duration')) return '속도'
  if (has('score')) return '점수'
  if (has('length') && !has('duration')) return '거리_km'
  if (has('duration') || (has('low') && /빨리|빠르|빠른|빠를|걸리|짧/.test(raw)))
    return has('seconds')
      ? '시간_초'
      : /몇시간|시간단위|시간으로/.test(raw)
        ? '소요_시간'
        : '시간_분'
  if (has('income')) return '수입_원'
  if (has('cost', 'moneyUnit')) return has('log', 'repeat', 'sum') ? '금액_원' : '가격_원'
  if (has('length')) return '거리_km'
  if (has('quantity') || (has('mean') && has('high', 'low'))) return '수량'
  return null
}
function dailyUnranked(c) {
  return (
    c.dated &&
    !c.has('extreme', 'order', 'mean', 'sum', 'high', 'low', 'group', 'freq', 'priority') &&
    !/순서|비교|순위|추천/.test(c.raw)
  )
}
function observations(c) {
  const { has, raw, ranked, unique, logged, lower, dated, param } = c
  const key = keyLabel(c)
  const duration = has('duration') || /빨리|빠른|빠르|짧은|걸리/.test(raw)
  const limit = has('budget', 'cutHigh') && (!has('goal') || has('extreme', 'rank'))
  // A constraint on a different measure is independent of the objective.
  const target = metric(c)
  const constrained = target && !/원$/.test(target) && limit && ranked
  const unit =
    has('moneyUnit') || (has('cost') && has('weight', 'quantity') && has('low') && ranked)
  const priority = has('priority') && has('work', 'complete', 'order', 'item', 'score')
  const frequency =
    has('freq') ||
    (has('person', 'place', 'label') &&
      ranked &&
      !target &&
      /참여|참석|찾은|방문|다녀|출석|이용한|먹은/.test(raw))
  const traffic = frequency && !has('duration', 'cost', 'length', 'score', 'mean', 'sum')
  const self =
    (((has('delta', 'relative') && !has('mean', 'sum')) ||
      (has('best') && /내기록|내최고|개인기록/.test(raw))) &&
      !has('person', 'owner', 'place', 'group')) ||
    (has('log') &&
      !has('group', 'person', 'owner', 'place', 'category') &&
      /매번|때마다|내기록|지금까지|여러번/.test(raw))
  const compare =
    ranked &&
    !self &&
    !dailyUnranked(c) &&
    (has('person', 'owner', 'place', 'rank', 'label', 'group', 'category') ||
      (has('extreme') && !logged && /뭐|어딘|무슨|무엇|어떤|골라/.test(raw)) ||
      /어느|어디|누가|중에|중가장|중제일|여러|한곳|는곳|은곳|을곳|은데가|나열|후보|것부터|곳을|곳이|[가-힣]별/.test(
        raw
      ))
  const global = has('delta', 'mean', 'sum', 'best') || (has('extreme') && (logged || has('score')))
  const group =
    (has('group') || /[가-힣]{2,}별(?:로|합|평균)/.test(raw)) &&
    !/(?:날짜|날자|월|일자|시간)별/.test(raw)
  const daily = has('date') && !/오늘만|하루에얼마|하루에몇|하루당/.test(raw)
  const conflict = unique && daily
  if (!target && !traffic) return null

  const ratio = unit && (compare || has('low') || (has('label') && has('rank')))
  if (!priority && !constrained && !traffic && !ratio && !conflict) {
    if (
      !compare &&
      !(
        (dated && has('cost', 'income', 'quantity', 'length', 'score', 'duration')) ||
        (logged && (global || dated || has('length', 'cost', 'duration', 'score', 'quantity'))) ||
        (global && has('memory', 'gap', 'rank', 'best', 'score')) ||
        has('relative', 'best') ||
        (has('delta') && has('duration', 'score', 'length'))
      )
    )
      return null
    if (
      has(
        'speed',
        'box',
        'wage',
        'cut',
        'increase',
        'loan',
        'perMonth',
        'page',
        'budget',
        'produce',
        'goal',
        'purchase'
      ) &&
      !has('log', 'mean', 'delta', 'best') &&
      !group
    )
      return null
    if (
      target !== '속도' &&
      /속력|속도|이자|복리|확률|거리당|시간당|비율|운임|원금|왕복|도형|단면|테두리|가로|직사각|삼각|환율|세금|할부|손익|절약|원래|총무게/.test(
        raw
      )
    )
      return null
  }
  if (ratio) {
    const r = new Relation('단위 가격 비교')
    r.field('제품')
    const cost = r.field('가격_원', '#')
    const count = r.field(has('weight') ? '무게_g' : '수량', '#')
    const unitName = has('weight') ? '그램당_가격' : '개당_가격'
    return r
      .step('require', cost + '>=0&&' + count + '>0')
      .step('let', unitName + '=' + cost + '/' + count)
      .step(has('high') && !lower ? 'desc' : 'asc', unitName)
  }
  const grouped =
    traffic ||
    (!priority &&
      !constrained &&
      (compare || group || conflict) &&
      (has('mean', 'sum', 'freq') || conflict))
  const multi = priority || constrained || traffic || compare || grouped
  const r = new Relation(
    priority
      ? '일의 우선순위'
      : constrained
        ? '예산 안의 후보'
        : multi
          ? traffic
            ? '빈도 순위'
            : target.replaceAll('_', ' ') + ' 비교'
          : '누적 기록'
  )
  const label = multi ? r.field(priority ? '할_일' : constrained ? '후보_항목' : key) : null
  // A journal is still useful without a timestamp. Offer one for a
  // series even when the speaker doesn't explicitly specify a day.
  // A real daily constraint still requires a date, with no inferred clock.
  if (!multi && !daily && (logged || has('delta', 'best', 'mean'))) r.field('날짜', '@?')
  if (conflict || (!multi && daily)) {
    const date = r.field('날짜', '@')
    if (conflict) r.step('unique', ...[label, date].filter(Boolean))
  }
  if (constrained) {
    const cost = r.field('비용_원', '#')
    r.step('require', cost + '>=0')
    r.step('le', cost, param(r, '예산_원', 50000))
  }
  if (!traffic) r.field(target, '#')
  if (!multi) r.field('내용', '?')
  if (target === '소요_시간')
    r.step('note', '시간 단위로 적으세요. 예를 들어 1시간 30분은 1.5입니다.')
  let result = traffic ? 'count' : target
  if (grouped) r.step('by', label)
  if (traffic) r.step('count')
  else if (!multi || grouped) {
    let n = 0
    if (has('delta', 'relative') && !multi && !has('mean', 'sum')) {
      r.step('delta', target)
      n++
    }
    if (has('mean')) {
      r.step('mean', target)
      n++
    }
    if (has('sum') && !has('mean')) {
      r.step('sum', target)
      n++
    }
    if (!multi && has('best', 'extreme')) {
      r.step(lower || (duration && !has('high')) ? 'min' : 'max', target)
      n++
    }
    if (!n && (grouped || has('cost', 'duration', 'quantity', 'length'))) r.step('sum', target)
    else if (!n && !multi) r.step('mean', target)
  }
  if (multi) {
    const ascending =
      lower || (!has('high') && !traffic && (duration || (has('cost') && !constrained)))
    r.step(ascending ? 'asc' : 'desc', result)
  }
  if (priority) r.step('done')
  return r
}

// Separate the extent of a job from the amount completed in each
// interval. A spoken one is evidence too. Never swap two unlabeled numbers
// based on which is larger. The unit and a neighboring cue must agree.
function capacity(c) {
  const { has, raw, facts } = c
  if (
    !/얼마|몇|계산|필요|알고싶|궁금|최대|걸리|며칠|언제/.test(raw) ||
    has('mean', 'cut', 'stock', 'moneyUnit', 'fee', 'wage', 'increase') ||
    /배속|속도차|비례|제외|무게당|남은자리|빈자리|이미읽|몇쪽씩|몇장씩|몇페이지씩/.test(raw)
  )
    return null
  let formula
  if (
    (has('passenger') || facts.some((n) => n.kind === 'people')) &&
    has('journey') &&
    has('capacity', 'box', 'quantity')
  )
    formula = ['필요한 운행 횟수', '전체_인원', 25, '정원', 8, '운행_횟수', /^(?:명|인|자리|석)$/]
  else if (has('page') && has('perDay') && (has('days', 'gap') || /완독|다읽|걸리/.test(raw))) {
    const unit = facts.find((n) => /^(장|페이지|쪽)$/.test(n.unit))?.unit
    const label = unit === '장' ? '장수' : unit === '페이지' ? '페이지' : '쪽수'
    formula = [
      '읽기 속도',
      '전체_' + label,
      260,
      '하루_' + label,
      16,
      '필요한_일수',
      /^(?:장|쪽|페이지)$/,
    ]
  } else if (has('box') && has('capacity', 'quantity') && !has('cost', 'purchase', 'weight', 'log'))
    formula = [
      '포장 수량',
      '총_수량',
      28,
      '상자당_수량',
      6,
      '필요한_상자',
      /^(?:개|권|장|대|세트|마리|잔|컵)$/,
    ]
  if (!formula) return null
  const [title, extent, size, portion, amount, output, unit] = formula
  const matched = facts.filter((n) => unit.test(n.unit))
  if (
    matched.length > 2 ||
    new Set(matched.map((n) => n.unit)).size > 1 ||
    facts.some(
      (n) => !unit.test(n.unit) && !(n.value === 1 && /^(?:번|회|대|일|개|권)$/.test(n.unit))
    )
  )
    return null
  const known = new Map()
  const unassigned = []
  for (const n of matched) {
    if (!Number.isInteger(n.value) || n.value <= 0) return null
    const before = compact(n.before)
    const after = compact(n.after).slice(n.unit.length)
    const full = /(?:총|모두|합계|전체|총원|전부|합쳐서|인원)(?:이|은|가|는|약)?$/.test(before)
    const each =
      /^(씩|까지만|씩은|씩만)/.test(after) ||
      /(?:한번에|한회에|한상자에|한대에|회당|하루|매일|하루에|하루당|당|매회|정원|용량|최대)(?:이|은|는|가)?$/.test(
        before
      )
    if (each && full) return null
    if (!full && !each) {
      unassigned.push(n)
      continue
    }
    const key = each ? portion : extent
    if (known.has(key)) return null
    known.set(key, n.value)
  }
  if (unassigned.length) {
    if (unassigned.length !== 1 || known.size !== 1) return null
    known.set(known.has(portion) ? extent : portion, unassigned[0].value)
  }
  if (
    facts.length &&
    !matched.length &&
    !(has('passenger') && facts.every((n) => n.value === 1 && /^(대|번|회)$/.test(n.unit)))
  )
    return null
  const r = new Relation(title)
  for (const [name, initial] of [
    [extent, size],
    [portion, amount],
  ]) {
    r.field(name, '#' + (known.get(name) ?? initial))
    if (known.has(name)) r.given.add(name)
  }
  return r
    .step('require', extent + '>=0&&' + portion + '>0')
    .step('show', output + '=ceil(' + extent + '/' + portion + ')')
}

// Compose quantity, unit price, percentage and fee edges. The same edges can
// end at a per-person share or an overall cost. A capacity edge reverses
// direction and rounding depending on which side is bounded.
function arithmetic(c) {
  const { raw, has, prior } = c
  if (
    c.facts.some((n) => n.value > 1) ||
    /[02-9]|1(?!인분)|부가세|팁|마일리지|상환|환전|달러|수수료|세금|무료|이자|기간당/.test(raw)
  )
    return null
  if (!/얼마|몇|어느정도|계산|필요|알고싶|궁금|최대|얼만|수있|인분/.test(raw)) return null
  const ask = (title, names, output, floor) => {
    const r = new Relation(title)
    const [a, b] = names.map(([k, n]) => r.field(k, '#' + n))
    r.step('require', a + '>=0&&' + b + '>0')
    const ratio = a + '/' + b
    return r.step('show', output + '=' + (floor ? floor + '(' + ratio + ')' : ratio))
  }
  if (has('wage') && has('duration', 'income') && !/주휴|휴식|야간|연장/.test(raw)) {
    const r = new Relation('근무 수당')
    const a = r.field('시급_원', '#11000'),
      b = r.field('근무_시간', '#5')
    return r.step('require', a + '>=0&&' + b + '>=0').step('show', '총_급여_원=' + a + '*' + b)
  }
  const roundUp = (...args) => ask(...args, 'ceil')
  const roundDown = (...args) => ask(...args, 'floor')
  if (has('months') && has('perMonth') && has('goal'))
    return roundUp(
      '목표까지의 기간',
      [
        ['목표_금액', 1000000],
        ['매달_저축액', 80000],
      ],
      '필요한_개월'
    )
  if (
    has('purchase') &&
    has('cutHigh', 'budget') &&
    has('cost', 'moneyUnit') &&
    !has('fee', 'cut', 'score', 'duration')
  )
    return roundDown(
      '살 수 있는 수량',
      [
        ['예산_원', 20000],
        ['개당_가격', 3500],
      ],
      '최대_수량'
    )
  if (
    has('produce') &&
    has('gap', 'quantity', 'capacity') &&
    !has('cost', 'sum', 'mean', 'box', 'duration', 'log', 'moneyUnit') &&
    /인분|재료|남은|몇개/.test(raw)
  )
    return roundDown(
      '사용 가능한 분량',
      [
        ['남은_재료량', 600],
        ['한번에_쓰는_양', 80],
      ],
      '최대_수량'
    )
  if (
    has('equal', 'share') &&
    has('cost') &&
    !has('shared', 'cut', 'increase', 'fee', 'quantity', 'duration', 'log') &&
    /나누|나눠|분담|한명당|한사람|몫|인당|부담|각자/.test(raw)
  )
    return ask(
      '균등 분담',
      [
        ['총액_원', 24000],
        ['인원', 3],
      ],
      '한명당_금액'
    )
  if (
    (has('speed') || c.trip) &&
    has('length', 'duration') &&
    !/왕복|평균|만나|속도차|가속|분속|시차|걸음|반대/.test(raw)
  ) {
    if (/몇시간|시간이얼마|얼마나걸|걸릴|걸리는시간/.test(raw)) {
      const estimate = ask(
        '이동 시간',
        [
          ['거리_km', 150],
          ['시속_km', 60],
        ],
        '이동_시간'
      )
      if (c.trip)
        estimate.step(
          'note',
          '직접 적은 거리와 평균 속도로 계산합니다. 경로와 교통 상황은 조회하지 않아요.'
        )
      return estimate
    }
    if (/거리|얼마나가|얼마나갈|얼마나이동|몇킬로/.test(raw)) {
      const r = new Relation('이동 거리')
      const a = r.field('시속_km', '#60'),
        b = r.field('이동_시간', '#2')
      return r.step('require', a + '>=0&&' + b + '>=0').step('show', '거리_km=' + a + '*' + b)
    }
  }
  const plus = has('increase'),
    minus = has('cut')
  const pieces = has('quantity', 'moneyUnit') || /주문수|여러개|수량|개당/.test(raw)
  if (
    has('fee') ||
    ((plus || minus) && /정가|가격|기존|인상|월세|원래|결제|낸돈|임대료|금액/.test(raw))
  ) {
    if (
      (plus && minus) ||
      /정가가얼마|원래가격은|원래가격이|할인액|할인금액|최대할인|추가할인|할인전|쿠폰|환불|가격차|인상전/.test(
        raw
      )
    )
      return null
    if (!/가격|비용|금액|상품|정가|원래|월세|물건값|단가|값을|수량|한개|얼마나내|결제/.test(raw))
      return null
    const r = new Relation('비용 계산')
    let expr = r.field(
      pieces ? '개당_가격' : plus ? '기존_가격' : minus ? '정가_원' : '가격_원',
      '#15000'
    )
    const guard = [expr + '>=0']
    const add = (name, n) => {
      const key = r.field(name, '#' + n)
      guard.push(key + '>=0')
      return key
    }
    if (pieces) expr += '*' + add('수량', 3)
    if (plus || minus) {
      const rate = add(plus ? '인상률' : '할인율', 10)
      if (minus) guard.push(rate + '<=100')
      expr += '*(1' + (plus ? '+' : '-') + rate + '/100)'
    }
    if (has('fee')) expr += '+' + add('배송비_원', 3000)
    if (has('equal')) {
      const n = add('인원', 3)
      guard.push(n + '>0')
      expr = '(' + expr + ')/' + n
    }
    const label = has('equal') ? '한명당_금액' : plus ? '인상후_금액' : '총_결제_금액'
    return r.step('require', guard.join('&&')).step('show', label + '=' + expr)
  }
  return null
}

function discrete(c) {
  const { has, raw } = c
  if (/득표율|투표율|가중|익명|당첨확률|투표차|조별|단체전|비례/.test(raw)) return null
  if (has('votes')) return 'votes'
  if (has('attendance', 'journey', 'clock')) return null
  if (has('pair') && /짝|파트너|상대|매칭|한조|팀|같이|바꿔|교대|이인/.test(raw)) return 'pair'
  if (
    has('draw') &&
    !has('rank', 'score', 'cost', 'sum', 'mean', 'purchase') &&
    /사람|누구|누가|한명|제비|추첨|당첨|랜덤|명단|참여자|직원|대표/.test(raw)
  )
    return 'draw'
  if (
    has('rotation') &&
    !(has('cost') && has('equal', 'share')) &&
    !has('order', 'rank', 'clock', 'loan') &&
    !/일정|예약|마감일|상환|일시불/.test(raw) &&
    /당번|돌아가|담당|사람|교대로|번갈|순환|공평|역할|한명/.test(raw)
  )
    return 'rotate'
  return null
}

function compatible(c) {
  const { legacy, prior, raw, has } = c
  if (!prior?.lines?.length) return false
  if (
    legacy.some((k) => /^(geometry|motion|intensity|money|batches|durations|arithmetic):/.test(k))
  ) {
    if (has('mean') && has('person', 'place', 'group', 'label') && c.ranked) return false
    if (has('pack') && has('item', 'complete', 'work') && !c.facts.length) return false
    // Unit-price comparisons and journals take several observations rather
    // than the single-transaction or equal-batch interpretation.
    if (has('moneyUnit', 'weight') && has('low') && has('cost')) return false
    if (
      has('box') &&
      has('capacity') &&
      /몇(?:박스|상자)|상자는몇|박스는몇/.test(raw) &&
      !c.facts.some((n) => n.value > 1)
    )
      return false
    if (c.logged && c.dated && has('income', 'cost', 'quantity', 'score') && !has('speed'))
      return false
    if (has('shared') && c.paired && !c.facts.length) return false
    return true
  }
  if (
    legacy.includes('weighted') ||
    (legacy.includes('pair') && !has('attendance')) ||
    (legacy.includes('rotate') && !has('shared', 'clock', 'attendance', 'journey')) ||
    (legacy.includes('votes') && !has('score') && has('votes'))
  )
    return true
  if (
    legacy.includes('detail') &&
    !has('shared', 'cost') &&
    legacy.includes('open') &&
    !has('deadline', 'date', 'order', 'when') &&
    !/기[안한]/.test(raw)
  )
    return true
  if (legacy.includes('trend') && legacy.includes('lower') && !has('best', 'delta', 'mean', 'sum'))
    return true
  if (
    legacy.includes('balance') &&
    legacy.includes('floor') &&
    !has('category', 'group', 'threshold', 'cutLow', 'movement') &&
    !/품목|종류|물품|각각|제품별/.test(raw)
  )
    return true
  if (
    legacy.includes('groupBy') &&
    !c.unique &&
    !has('budget', 'cutLow', 'deadline', 'expiry') &&
    !legacy.some((k) =>
      /^(?:key:.*때$|key:(?:날|휴일|공휴일|매일|매번|하루)$|(?:sum|mean|count):(?:어디|누가|어느|언제)$)/.test(
        k
      )
    ) &&
    !has('relative', 'best') &&
    !/직전/.test(raw) &&
    !(has('log') && c.dated && !/어느|누가|항목별/.test(raw))
  )
    return true
  return false
}
export function purpose(text, interim, prior) {
  if (
    !/[가-힣]/.test(text) ||
    text.length < 4 ||
    text.length > 200 ||
    /[=<>:;{}[\]#\\]|하지\s*말|말고|취소|연동|취소해|지워|삭제|바꾸라고|보내|전송|이메일|전해\s*줘|추천\s*검색|조회|구글|뉴스|검색|기온|현위치|실제\s*시간|환율|주식|복리|어디\s*있어\s*$|정확한\s*위치|무슨\s*뜻|번역|알려\s*주지|예측|확률|미분|표준편차|중앙값|가중|자동\s*인식|자동\s*결제/.test(
      text
    )
  )
    return null
  const c = analyze(text, interim, prior)
  if (!c.keys.length) return null
  const open = projection(c, Relation) ?? intersection(c) ?? clockShift(c)
  const batch = open ? null : capacity(c)
  if (!open && !batch?.given.size && compatible(c)) return null
  if (
    /포인트|마일리지|보상|스탬프/.test(c.raw) ||
    (c.legacy.includes('capacity') && !c.has('purchase', 'box', 'journey')) ||
    (!batch && c.facts.filter((n) => n.value > 2).length > 1) ||
    /\d+도/.test(c.raw)
  )
    return null
  if (c.legacy.includes('weighted') || /비례|가중치|빚|대출금|환전|급여세|부가가치세/.test(c.raw))
    return null
  const options = {
    text,
    ko: true,
    numbers: c.facts,
    bindings: new Set(),
    flags: new Set(),
    equations: new Map(),
  }
  // Decisions involving people reuse bounded state transitions already
  // present in the VM. Selection remains independent of the entity noun.
  const balance = open ?? batch ?? balances(c)
  const rule = !balance && discrete(c)
  if (rule) {
    if (c.facts.some((n) => n.value > 2 || n.kind === 'money')) return null
    options.flags = new Set(['write', 'name', rule, 'purpose:people'])
    return { lines: collection(options), confidence: 0.87, options }
  }
  const r = balance ?? schedule(c) ?? arithmetic(c) ?? observations(c)
  if (!r) return null
  const outline = r.source()
  const source = compileOutline(outline, r.title)
  if (!source) return null
  const labels = c.keys.map((k) => 'role:' + k)
  options.flags = new Set([
    'purpose:outline',
    ...r.steps.map((s) => 'op:' + s.split(' ')[0]),
    ...labels,
  ])
  options.bindings = r.given
  const { confidence } = c
  return { outline, title: r.title, lines: source.split('\n').slice(1), confidence, options }
}
