// Infer one unknown in a time budget. Expressions use internal role names
// and unit scales only. All time arithmetic below is in seconds.
import { quantities } from './ground.js'

const seconds = { 초: 1, 분: 60, 시간: 3600 }

function calculation(kind) {
  const lines = []
  const checks = []
  const notes = []
  function input(name, example, rule = '>0') {
    lines.push('num ' + name + ' = ' + example)
    checks.push(name + rule)
    return name
  }
  function count(name, example) {
    const n = input(name, example)
    checks.push('floor(' + n + ')==' + n)
    return n
  }
  function time(role, unit, example, rule) {
    return input(role + '_' + unit, example, rule) + '*' + seconds[unit]
  }
  function result(name, expr, unit) {
    if (unit) expr = '(' + expr + ')/' + seconds[unit]
    lines.unshift('section ' + notes.join(' · '))
    lines.push(
      'let _valid = ' + checks.join(' && '),
      'show ' + name + (unit ? ' · ' + unit : '') + ' = _valid ? round(' + expr + ',8) : "—"',
      'alert !_valid => "시간과 수량의 범위를 확인하세요"'
    )
    return { lines, confidence: 0.9, cues: ['durations:' + kind] }
  }
  return { input, count, time, result, checks, notes }
}

function playback(s, target) {
  if (!/배속|재생속도/.test(s) || /구간|광고|반복|일부/.test(s)) return null
  const inverse = /몇배속|필요한배속|배속을얼마|재생속도를얼마/.test(s)
  const save = /절약|아끼|아낄|단축|줄어/.test(s)
  const pause = rest.test(s)
  const fixed = setup.test(s)
  if (save && inverse) return null
  if ((pause || fixed) && (save || inverse || /마다|제외|빼고|사이/.test(s))) return null
  const { time, input, count, result, notes } = calculation('playback')
  const unit = /초짜리|길이초/.test(s) ? '초' : /시간짜리/.test(s) ? '시간' : '분'
  const episodes = /편당|강의당|편수|여러편|여러강|강의수|회차/.test(s)
  let full = time(episodes ? '편당_길이' : '원본_길이', unit, unit === '시간' ? 2 : 45)
  if (episodes) full += '*' + count('편수', 3)
  notes.push('처음부터 끝까지 같은 속도로 재생')
  if (inverse) {
    const hours = /시간안에|시간이내/.test(s)
    const budget = time('목표_재생시간', hours ? '시간' : '분', hours ? 1 : 30)
    return result('필요한 재생 속도 · 배속', full + '/(' + budget + ')')
  }
  const speed = input('재생_배속', 1.5, save ? '>=1' : '>0')
  if (save) return result('절약한 시간', full + '*(1-1/' + speed + ')', target ?? unit)
  let elapsed = full + '/' + speed
  if (fixed) elapsed += '+' + time('준비', '분', 5, '>=0')
  if (pause) elapsed += '+' + time('총_휴식', '분', 5, '>=0')
  if (fixed || pause) notes.push('영상 길이에만 배속 적용')
  return result(fixed || pause ? '총 소요 시간' : '재생 시간', elapsed, target ?? unit)
}

const rest = /쉬는|쉬고|쉬어|쉬면|쉬면서|쉼|휴식|휴게|점심|식사시간|쉬었다/
const setup = /준비시간|준비까지|준비도|준비포함|준비와|세팅|설정시간/
const daily = /매일|날마다|하루|일일|일마다/

function work(s, target) {
  const clocks = /출근|시작시각|시작시간/.test(s) && /퇴근|종료|끝난|끝나는/.test(s)
  const pause = rest.test(s)
  const net = /실제|순수|순공|순근무|제외|빼고|뺀|빼면/.test(s)
  if (!clocks && !(pause && net)) return null
  if (/세트|마다|횟수|반복|당|씩|교대|출퇴근길/.test(s)) return null
  const { time, checks, input, count, result, notes } = calculation('net')
  let span
  if (clocks) {
    const start = input('시작_시각', 9, '>=0')
    const end = input('종료_시각', 18, '>=0')
    checks.push(start + '<24', end + '<=24', start + '!=' + end)
    span = '(' + end + '-' + start + '+(' + end + '<' + start + '?24:0))*3600'
    notes.push('24시간제 9시 반은 9.5', '밤샘 반영')
  } else {
    span = time('전체', /총몇분|전체시간을분|총시간을분/.test(s) ? '분' : '시간', 8)
  }
  if (pause) {
    const off = time('총_휴식', '분', 30, '>=0')
    checks.push(span + '>=' + off)
    span = '(' + span + '-' + off + ')'
    notes.push('휴식 합계')
  }
  if (/근무일수|근무한날|일한날|주간|한주|한달|월간/.test(s)) {
    span += '*' + count('근무_일수', 5)
    notes.push('매일 동일')
  }
  return result(/근무|일한|출근/.test(s) ? '실근무 시간' : '실제 소요 시간', span, target ?? '시간')
}

// A repeated activity can have both a frequency per day and a span in days.
function recurring(s, target) {
  if (!daily.test(s) || rest.test(s) || setup.test(s)) return null
  if (
    !/시간|몇분|몇초|분씩|초씩/.test(s) ||
    /몇(?:쪽|개|문제|페이지|회|번|권)|몇시간당|분당|시간당/.test(s)
  )
    return null
  const week = /일주일|한주|주간/.test(s)
  const month = /한달|월간/.test(s)
  const freq = /횟수|번씩|여러번|회씩|회당|한번에|한번당/.test(s)
  const perDay = /(?:하루|매일)(?:에|에평균|마다)?몇(?:분|시간|초)/.test(s)
  const duration = /며칠|몇일|일수|동안|기간|여러날/.test(s)
  const daysAsked = /며칠|몇일/.test(s) && !/며칠동안|며칠간/.test(s)
  if (!(week || month || freq || duration) || (month && week) || (perDay && daysAsked)) return null
  const { time, count, result, notes } = calculation('recurring')
  notes.push('매일 같은 시간 기준')
  if (daysAsked) {
    const goal = time('목표', '시간', 20)
    const per = time('하루', /시간씩/.test(s) ? '시간' : '분', 30)
    notes.push('마지막 날 포함')
    return result('필요한 기간 · 일', 'ceil(' + goal + '/(' + per + '))')
  }
  const byDay = !perDay && !freq
  const unit = perDay || /시간씩/.test(s) ? '시간' : /초씩/.test(s) ? '초' : '분'
  let total = time(perDay ? '목표' : byDay ? '하루' : '회당', unit, unit === '시간' ? 2 : 20)
  if (freq && !perDay) total += '*' + count('하루_횟수', 3)
  if (week || month || duration) {
    const days = week ? '7' : count('일수', month ? 30 : 10)
    if (week) notes.push('일주일은 7일')
    total += (perDay ? '/' : '*') + days
  } else if (perDay) return null
  return result(perDay ? '하루 필요 시간' : '총 시간', total, target ?? unit)
}

const items = [
  [/페이지|쪽수|몇쪽|쪽당|한쪽|책을|독서/, '쪽'],
  [/문제|문항|시험/, '문제'],
  [/세트|운동세트/, '세트'],
  [/라운드/, '라운드'],
  [/인쇄|출력|몇장|장당|한장/, '장'],
  [/상담|몇명|인당|명당|발표자/, '명'],
  [/몇건|건당|한건|건수/, '건'],
  [/강의|수업|영상|에피소드|몇편|편당/, '편'],
  [/반복|횟수|회당|매회|몇회|몇번|한번|사이클|여러번|뽀모도로/, '회'],
  [/생산|제작|처리|작업|만들|포장|단어|몇개|개당|한개|수량/, '개'],
]

// T = setup + n * (duration + break) - break. Solve for T, for n,
// or for duration. A throughput is the reciprocal of a unit duration.
function tasks(s, target) {
  const item = items.find(([p]) => p.test(s))?.[1]
  if (!item || /매주|매달|몇주|몇달|주당|매월|같이|동시|함께|며칠|몇일/.test(s)) return null
  const rateUnit = s.match(/(시간|분|초)당|한(시간|분|초)에/)
  const period = rateUnit?.[1] ?? rateUnit?.[2]
  const countQuestion =
    /몇(?:쪽|페이지|문제|문항|세트|라운드|장|명|건|편|회|번|개)|최대(?:수량|횟수)|얼마나(?:많이|읽|풀|처리|생산)/.test(
      s
    )
  // A rate mentioned as evidence may precede an explicit time question.
  const askDuration = /몇(?:시간|분|초)(?!씩)|얼마나걸|총소요시간/.test(s)
  const askRate =
    period &&
    !askDuration &&
    /(?:시간|분|초)(?:당|에)(?:평균|최소|최대)?몇(?!시간|분|초)|(?:처리|생산|작업)속도(?:가|를|는)?(?:얼마|궁금|계산)/.test(
      s
    )
  const howMany = countQuestion && !(period && askDuration)
  const perItem =
    /(?:한|매)(?:쪽|개|문제|건|세트|장|편|명|번|회)|하나|(?:쪽|개|문제|문항|건|세트|장|편|인|명|회|번|페이지)당|각각/.test(
      s
    )
  const split =
    perItem &&
    !howMany &&
    !period &&
    /몇(?:시간|분|초)씩|배분|배정|배당|할애|균등|나눠|평균|쓸수|써야|안에.*(?:하나|한문제|한개|당)|당몇(?:시간|분|초)/.test(
      s
    ) &&
    !/총몇|모두몇|전체는/.test(s)
  if (
    daily.test(s) ||
    (!period &&
      !perItem &&
      !howMany &&
      !/세트|반복|횟수|여러|라운드|편수|사이클|모두|전부|다풀|다읽/.test(s))
  )
    return null
  if (
    !howMany &&
    !askRate &&
    !split &&
    !/얼마나걸|걸리|걸릴|걸려|몇시간|몇분|몇초|총시간|소요시간|전체시간|필요한시간/.test(s)
  )
    return null
  const pause = rest.test(s)
  const skipLast = /마지막(?:에는|은|엔|에)?(?:휴식|쉬는시간)(?:은|을)?(?:제외|빼|없이)/.test(s)
  if (pause && (askRate || /매시간|분마다|시간마다/.test(s) || (!skipLast && /제외|빼/.test(s))))
    return null
  const capacity = howMany && !askRate
  const { count, time, input, checks, notes, result } = calculation(
    askRate ? 'rate' : capacity ? 'capacity' : split ? 'allocation' : 'total'
  )
  const n = capacity ? null : count((/남은/.test(s) ? '남은' : '전체') + '_수량_' + item, 5)
  const budgetUnit = /초안에|초동안/.test(s)
    ? '초'
    : /시간단위|시간동안/.test(s) || period === '시간'
      ? '시간'
      : '분'
  const budget =
    capacity || split || askRate ? time('전체', budgetUnit, budgetUnit === '시간' ? 2 : 60) : null
  let each
  if (!split && !askRate) {
    if (period) {
      each = seconds[period] + '/' + input(period + '당_수량_' + item, 10)
    } else {
      const u = /초씩|초걸|초단위/.test(s) ? '초' : /시간씩/.test(s) ? '시간' : '분'
      each = time(item + '당_시간', u, 5)
    }
  }
  notes.push(item + '당 소요 시간 일정')
  const fixed = setup.test(s) ? time('준비', '분', 5, '>=0') : '0'
  if (fixed !== '0') notes.push('준비 1회')
  const gap = pause ? time('휴식', /초씩쉬|휴식초/.test(s) ? '초' : '분', 1, '>=0') : '0'
  const trailing = !skipLast && /마지막.*(?:까지쉬|휴식포함|도쉬)/.test(s)
  if (pause) notes.push(trailing ? '마지막 휴식 포함' : '마지막 휴식 제외')
  const overhead = fixed + (pause && n ? '+(' + n + (trailing ? '' : '-1') + ')*' + gap : '')
  if (split || askRate) {
    checks.push(budget + '>' + overhead)
    const available = '(' + budget + '-(' + overhead + '))'
    if (askRate)
      return result(period + '당 수량 · ' + item, n + '*' + seconds[period] + '/' + available)
    return result(item + '당 시간', available + '/' + n, target ?? '분')
  }
  if (capacity) {
    notes.push('완료분만')
    const available = budget + '-' + fixed + (trailing ? '' : '+' + gap)
    return result(
      '최대 수량 · ' + item,
      'max(0,floor((' + available + ')/(' + each + '+' + gap + ')))'
    )
  }
  return result('총 소요 시간', n + '*' + each + '+' + overhead, target ?? period ?? '분')
}

export function inferDurations(text) {
  if (typeof text !== 'string' || text.length > 320) return null
  const s = text.replace(/[\s,.?!。]/g, '')
  if (!/시간|몇분|몇초|분당|초당|걸리|걸릴|걸려|배속|며칠|몇일|분씩|초씩/.test(s)) return null
  if (
    /\d|[%₩$]|금액|비용|요금|급여|시급|수당|가격|돈|전력|전기|기름|연료|거리|시속|속력|칼로리|배터리|충전|기록|버튼|누를|알림|타이머|체크|순위|비교|가장|말고|취소|삭제|몇시(?!간)|언제|주말|평일|두배|세배|반시간/.test(
      s
    )
  )
    return null
  if (!/얼마|몇|며칠|걸리|걸릴|걸려|총|소요|구하|계산|궁금|알고|절약|아낄|필요/.test(s)) return null
  // A unit denominator ("한 시간에", "한 문제당") is a role, not a
  // measurement. Leave explicit amounts to the grounding planner.
  const ungrounded = text.replace(
    /한\s*(?:시간(?=\s*(?:에|당))|주|달|개|명|장|쪽|페이지|번|세트|회)/g,
    ''
  )
  if (
    quantities(ungrounded).length ||
    /(?:(?<![가-힣])한시간(?:씩|동안|안에|이내|$)|이틀|사흘|나흘|닷새|보름|반나절|반배속)/.test(
      s
    ) ||
    /(?:두|세|네|다섯|여섯|일곱|여덟|아홉|십|백|천)(?:배속|시간|분|초|세트|문제|편|건)/.test(s)
  )
    return null
  const target = s.match(/몇(시간|분|초)(?!씩)|(?:단위는)?(시간|분|초)(?:단위로|으로계산|으로환산)/)
  const unit = target?.[1] ?? target?.[2] ?? s.match(/몇(시간|분|초)씩/)?.[1]
  if (/배속|재생속도/.test(s)) return playback(s, unit)
  return work(s, unit) ?? recurring(s, unit) ?? tasks(s, unit)
}
