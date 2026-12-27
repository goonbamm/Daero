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

// Number marking can be on a media noun, on its classifier or in a
// modifier of its length. A combined running time already covers all parts.
const media =
  /영상|비디오|강의|인강|강좌|강연|수업|에피소드|드라마|영화|클립|팟캐스트|오디오북|녹음|콘텐츠/
const pluralMedia = new RegExp('(?:' + media.source + ')들(?!으)')
const speedCue = /배속|재생속도/
const durationCue = /몇시간|몇분|몇초|걸리|걸릴|걸려|총시간|소요|재생시간|시청시간|듣는시간/
function multiple(s) {
  if (/총길이|전체길이|합친길이|총재생시간(?:이주어|을알|과|으로)|길이의합/.test(s)) return false
  return (
    /편당|한편에|한강당|강의당|영상당|편수|여러(?:편|강|개|회)|회차|(?:영상|강의|에피소드)(?:개수|수(?!강|업))/.test(
      s
    ) ||
    pluralMedia.test(s) ||
    (media.test(s) &&
      /여러|묶음|시리즈|길이(?:가|는)?(?:같|동일|비슷)|(?:같은|동일한|비슷한)길이/.test(s))
  )
}

function playback(s, target) {
  if (
    /구간|광고|반복|일부|각기|제각각|다른길이|길이(?:가|도)?다[르른]|서로다른|다른배속|여러배속|각각다른|시간차/.test(
      s
    )
  )
    return null
  const accelerated = speedCue.test(s)
  const episodes = multiple(s)
  const inverse =
    /몇배속|필요한배속|배속을얼마|재생속도를얼마/.test(s) &&
    !/몇배속.*(?:걸리|걸릴|걸려|몇분|몇시간|소요시간)/.test(s)
  const save = /절약|아끼|아낄|단축|줄어/.test(s)
  const pause = rest.test(s)
  const fixed = setup.test(s)
  const between = pause && /사이|편마다|편보고|강의마다|영상마다|한편씩|편끝/.test(s)
  const days = daily.test(s) && /며칠|몇일/.test(s)
  if (/몇(?:편|개|강|회)(?:을|를|이나|까지|나)?(?:볼|들|시청|재생|가능)/.test(s)) return null
  if ((save && (!accelerated || inverse || days)) || (between && !episodes)) return null
  if ((pause || fixed) && (save || inverse || /제외|빼고/.test(s))) return null
  const { time, input, count, result, notes } = calculation('playback')
  const unit = /초짜리|길이초/.test(s) ? '초' : /시간짜리/.test(s) ? '시간' : '분'
  let full = time(episodes ? '편당_길이' : '원본_길이', unit, unit === '시간' ? 2 : 45)
  const n = episodes ? count('편수', 3) : null
  if (episodes) {
    full += '*' + n
    notes.push('편당 길이 동일')
  }
  if (accelerated) notes.push('배속은 재생에만 적용')
  if (inverse) {
    const hours = /시간안에|시간이내/.test(s)
    const budget = time('목표_재생시간', hours ? '시간' : '분', hours ? 1 : 30)
    return result('필요한 재생 속도 · 배속', full + '/(' + budget + ')')
  }
  const speed = accelerated ? input('재생_배속', 1.5, save ? '>=1' : '>0') : null
  if (save) return result('절약한 시간', full + '*(1-1/' + speed + ')', target ?? unit)
  let elapsed = accelerated ? full + '/' + speed : full
  if (fixed) elapsed += '+' + time('준비', '분', 5, '>=0')
  if (between) {
    elapsed += '+(' + n + '-1)*' + time('편_사이_휴식', '분', 5, '>=0')
    notes.push('편 사이만 휴식')
  } else if (pause) elapsed += '+' + time('총_휴식', '분', 5, '>=0')
  if (days) {
    const per = time('하루_시청', '분', 30)
    notes.push('마지막 날 포함')
    return result('필요한 기간 · 일', 'ceil((' + elapsed + ')/(' + per + '))')
  }
  return result(fixed || pause ? '총 소요 시간' : '재생 시간', elapsed, target ?? unit)
}

const rest = /쉬는|쉬고|쉬어|쉬면|쉬면서|쉼|휴식|휴게|점심|식사시간|쉬었다/
const setup = /준비시간|준비까지|준비도|준비포함|준비와|세팅|설정시간|예열|초기준비|시작준비/
const daily = /매일|날마다|하루|일일|일마다/

// A window and a cadence define the gaps between consecutive events.
// At a known first event the count starts at one, even for a zero span.
const cadence = /간격|배차|주기|분마다|초마다|시간마다|분에한번|초에한번/
const bounds = /첫차|막차|첫출발|첫운행|시작부터|처음부터|시작과끝|첫번째|첫회|첫촬영/
function intervals(s) {
  const departures = /배차|첫차|막차|운행|출발|버스|전철|열차/.test(s)
  const countAsked = /몇번|몇회|몇대|몇장|몇편|횟수|대수|편수|개수/.test(s)
  if (!countAsked && !(bounds.test(s) && /시간|시각|몇분|몇초|막차/.test(s))) return null
  if (/배차간격(?:이|은|을)?(?:몇분|얼마|구해)|불규칙|평균|서로다른|간격을바꿔/.test(s)) return null
  const first =
    (bounds.test(s) || /시작하자마자|처음에도|시작할때도|첫.*포함|양끝/.test(s)) &&
    !/처음(?:은|을)?제외|시작(?:은|을)?제외|첫차(?:는|를)?빼/.test(s)
  const skipEnd = /(?:마지막|끝|막차|종료시각)(?:은|을|는|를)?(?:빼|제외)|끝나기전까지만/.test(s)
  const { time, notes, result } = calculation('intervals')
  const every = /초마다|초간격|몇초|초단위/.test(s)
    ? '초'
    : /시간마다|시간간격/.test(s)
      ? '시간'
      : '분'
  const span = /시간동안|몇시간|운행시간을시간/.test(s)
    ? '시간'
    : /몇분|분동안|몇분간|분차이/.test(s)
      ? '분'
      : every
  const duration = time(departures ? '운행시간' : '전체시간', span, span === '시간' ? 2 : 60, '>=0')
  const step = time(departures ? '배차간격' : '간격', every, every === '시간' ? 1 : 10)
  notes.push(
    '간격 일정',
    first ? '시작 포함' : '첫 간격 후 시작',
    skipEnd ? '끝 제외' : '끝에 맞으면 포함'
  )
  const ratio = duration + '/(' + step + ')'
  const slots = skipEnd ? 'ceil(' + ratio + ')-1' : 'floor(' + ratio + ')'
  const count = 'max(0,' + slots + (first ? '+1' : '') + ')'
  return result(departures ? '총 출발 횟수 · 회' : '총 횟수 · 회', count)
}

// A fixed allowance and the activities already occupying it. A negative
// balance means no time is available for the next activity.
const allowance =
  /점심시간|쉬는시간|휴게시간|휴식시간|공강|자유시간|주어진시간|제한시간|전체시간|총시간|남은시간|시간동안|시간안에/
const used = [
  [/밥먹|밥을먹|먹는|먹는데|먹고|식사/, '식사'],
  [/이동|걸어서|오가는|왕복/, '이동'],
  [/준비|세팅/, '준비'],
  [/줄서|기다리|대기/, '대기'],
  [/청소|정리/, '정리'],
  [/씻는|샤워/, '샤워'],
]
function remainder(s, target) {
  if (/몇개|몇번|몇회|반복|배속|세트|시간당|매일|초과|부족|기록/.test(s)) return null
  const roles = used.filter(([p]) => p.test(s)).map(([, name]) => name)
  const remaining =
    /쉴수|쉴시간|쉬어|휴식할|여유|남는|남아|남을|남지|남나|남았|남은시간|잔여|나머지|쓸수/.test(s)
  if (!remaining && !(roles.length && /몇분|몇초|걸리|소요|쓰는|사용한/.test(s))) return null
  if (!roles.length && !/쓴시간|걸린시간|사용한시간|지나간시간|소요시간/.test(s)) return null
  if (!roles.length) roles.push('사용')
  const { time, notes, result } = calculation('balance')
  const minutes = /몇분|분단위/.test(s)
  const unit = /몇시간동안|몇시간인지|시간단위/.test(s)
    ? '시간'
    : !minutes && target === '초'
      ? '초'
      : '분'
  const total = time(
    /점심/.test(s) ? '점심시간' : '전체시간',
    unit,
    unit === '시간' ? 1 : 60,
    '>=0'
  )
  const spent = roles.map((name) => time(name + '_소요시간', minutes ? '분' : unit, 10, '>=0'))
  notes.push('사용한 시간을 차감', '남은 시간은 최소 0')
  return result('남은 여유 시간', 'max(0,' + total + '-' + spent.join('-') + ')', target ?? unit)
}

// A complete week has two different daily rates. Keep these scopes
// independent of the activity and of the requested display unit.
const weekdays = /평일|병일|주중|월화수목금|월(?:요일)?(?:부터|~)금(?:요일)?/
const weekend = /주말|토(?:요일)?(?:과|이랑|하고|와|~)?일요일|토일/
function weekly(s, target) {
  if (
    /공휴일|휴일제외|한달|매달|주차|몇주|월간|각각합계|시간차|차이|시간당|몇번|몇회|몇개|몇쪽|주말에는얼마|목표|빼고|제외/.test(
      s
    )
  )
    return null
  const both = weekdays.test(s) && weekend.test(s)
  if (!both && !/일주일|한주|주간|주당/.test(s)) return null
  if (!/시간|몇분|몇초|분씩|초씩/.test(s)) return null
  const average = /하루평균|일평균|평균적으로하루|평균하루|하루에평균/.test(s)
  const { time, notes, result, checks } = calculation('week')
  const unit = /시간씩|시간단위로입력/.test(s) ? '시간' : /초씩/.test(s) ? '초' : '분'
  const terms = []
  for (const [group, name, days] of [
    [weekdays, '평일', 5],
    [weekend, '주말', 2],
  ]) {
    if (!group.test(s)) continue
    const elapsed = time(name + '_하루', unit, unit === '시간' ? 1 : 30, '>=0')
    checks.push(elapsed + '<=86400')
    terms.push(elapsed + '*' + days)
    notes.push(name + ' ' + days + '일')
  }
  notes.push('하루 기준으로 입력')
  const denominator = both ? 7 : weekdays.test(s) ? 5 : 2
  const total = '(' + terms.join('+') + ')'
  return result(
    average ? '하루 평균 시간' : '일주일 총 시간',
    average ? total + '/' + denominator : total,
    target ?? unit
  )
}

// Time-of-day nouns distinguish independent observations, even when
// the activity and its unit are only mentioned once at the end.
const dayParts = ['새벽', '아침', '오전', '점심', '낮', '오후', '저녁', '밤']
function sessions(s, parts, target) {
  if (
    /부터|까지의|사이|시각|차이|평균|몇번|몇회|더많|더적|제외|빼고|휴식|쉬는|목표|시간당|며칠걸/.test(
      s
    )
  )
    return null
  if (!/합|총|전부|더하|더해|몇분|시간|몇초/.test(s)) return null
  const { time, count, notes, result } = calculation('sessions')
  notes.push('시간대별 활동 시간을 합산')
  const unit = /시간씩|시간단위로입력/.test(s) ? '시간' : /초씩/.test(s) ? '초' : '분'
  const values = parts.map((name) => time(name, unit, unit === '시간' ? 1 : 15, '>=0'))
  let total = '(' + values.join('+') + ')'
  if (/일주일|한주|한달|며칠동안|일수/.test(s)) {
    const week = /일주일|한주/.test(s)
    notes.push(week ? '매일 같은 일정으로 7일' : '매일 같은 일정')
    total += '*' + (week ? '7' : count('일수', /한달/.test(s) ? 30 : 5))
  }
  return result('총 활동 시간', total, target ?? unit)
}

function work(s, target) {
  const clocks =
    /출근|시작시각|시작시간|시작한시각|시작한시간|시작과|시작부터/.test(s) &&
    /퇴근|종료|끝난|끝나는|끝까지|끝시각/.test(s)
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
  const perDay =
    /(?:하루|매일)(?:에|에평균|마다)?몇(?:분|시간|초)/.test(s) &&
    !/(?:총|모두|합해서|합쳐서)몇/.test(s)
  const duration = /며칠|몇일|일수|동안|기간|여러날/.test(s)
  const daysAsked = /며칠|몇일/.test(s) && !/며칠동안|며칠간/.test(s)
  if (!(week || month || freq || duration) || (month && week) || (perDay && daysAsked)) return null
  const { time, count, result, notes } = calculation('recurring')
  notes.push('매일 같은 시간 기준')
  if (daysAsked) {
    let goal = time('목표', '시간', 20)
    if (/이미|지금까지|현재까지/.test(s) && !/남은/.test(s)) {
      goal = 'max(0,' + goal + '-' + time('완료', '시간', 5, '>=0') + ')'
    }
    const per = /시간씩/.test(s) ? time('하루', '시간', 2) : time('하루', '분', 30)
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

// Independent speakers are sequential unless the request explicitly
// describes simultaneous activity. A team can itself be the timed unit.
const people =
  /발표자|발표|발언|참가자|참여자|지원자|면접자|면접|상담|연사|참석자|사람당|명당|인당|인원|한사람|한명|몇명|몇사람/
const team = /팀당|한팀|팀수|몇팀|조마다|조당|한조|발표팀/
const equalDurations =
  /시간(?:은|이|을)?(?:다|전부)?(?:똑같|같|동일)|동일한시간|같은시간|똑같은시간|한명씩|차례로|각자|한사람씩/
const items = [
  [/바퀴|랩타임|한랩|랩당|남은랩|랩수/, '바퀴'],
  [/구간당|남은구간|구간수|한구간/, '구간'],
  [team, '팀'],
  [people, '명'],
  [/판당|판마다|몇판|여러판|판수|한판|판씩|트레이/, '판'],
  [/배치당|배치마다|여러배치|몇배치/, '배치'],
  [/페이지|쪽수|몇쪽|쪽당|한쪽|책을|독서/, '쪽'],
  [/문제|문항|시험/, '문제'],
  [/세트|운동세트/, '세트'],
  [/라운드/, '라운드'],
  [/인쇄|출력|몇장|장당|한장/, '장'],
  [/몇건|건당|한건|건수/, '건'],
  [/강의|수업|영상|에피소드|몇편|편당/, '편'],
  [/반복|횟수|회당|매회|몇회|몇번|한번|사이클|여러번|여러차례|회차|차례마다|뽀모도로/, '회'],
  [/생산|제작|처리|작업|만들|포장|단어|몇개|개당|한개|수량/, '개'],
]

// Distribute the unused part of a time limit over the *remaining*
// units. Elapsed time is measured, not inferred from completed units.
function remainingPace(s, item, target) {
  if (!item || /속력|시속|시간당|며칠|하루|매일|동시(?!간)|예열|휴식|쉬는|준비시간/.test(s))
    return null
  if (!/목표시간|완주시간|제한시간|정해진시간|주어진시간|전체시간|총시간|시간안에|시간내에/.test(s))
    return null
  if (!/남은|남아|남았|남는|잔여|남겨/.test(s)) return null
  if (
    !/지금까지|여태|경과|지나간|지난시간|지났|누적|현재까지|사용한시간|걸린시간|쓴시간|소요된시간|뛴시간|달린시간|이미.*시간/.test(
      s
    )
  )
    return null
  if (/몇(?:개|장|문제|명|회|바퀴)(?:나|를|까지)?(?:할수|가능|해야|돌아야|풀어야)/.test(s))
    return null
  const { time, count, result, notes, checks } = calculation('remaining')
  const unit = /목표초|초단위로입력|몇초인지/.test(s)
    ? '초'
    : /몇시간인지|시간단위로입력/.test(s)
      ? '시간'
      : '분'
  const goal = time('목표시간', unit, unit === '시간' ? 2 : 40)
  const spent = time('경과시간', unit, unit === '시간' ? 1 : 15, '>=0')
  const remaining = count('남은_' + item + '_수', 5)
  checks.push(goal + '>' + spent)
  notes.push('목표에서 경과 시간을 뺀 뒤 남은 수량에 균등 배분')
  return result(item + '당 필요 시간', '(' + goal + '-' + spent + ')/' + remaining, target ?? unit)
}

// A changeover occurs between units. Setup occurs once at the start.
// The gap label comes from the action, independent of its spoken object.
function gapRole(s) {
  if (/바꾸는|바꿀때|바꿔끼|바꿔넣|교체|갈아끼|갈아넣|갈아주|교대|전환시간/.test(s)) return '교체'
  if (/식히|식는|식힘|식혀|냉각|쿨다운/.test(s)) return '냉각'
  if (/대기|기다리|기다려|기다림|사이간격|간격시간|빈시간/.test(s)) return '대기'
  if (/이동시간|옮기는시간/.test(s)) return '이동'
  if (rest.test(s)) return '휴식'
  return null
}

const repeated = /세트|반복|횟수|여러|라운드|편수|사이클|판당|판마다|판수|한판씩|차례마다|회차/

// T = setup + n * (duration + break) - break. Solve for T, for n,
// or for duration. A throughput is the reciprocal of a unit duration.
function tasks(s, target, item) {
  if (!item || /매주|매달|몇주|몇달|주당|매월|같이|동시(?!간)|함께|며칠|몇일/.test(s)) return null
  const participants = item === '명' || item === '팀'
  if (participants && /각기다른|서로다른|제각각|시간이다르|시간이다달라|시간이다른/.test(s))
    return null
  const equal = participants && equalDurations.test(s)
  const rateUnit = s.match(/(시간|분|초)당|한(시간|분|초)에/)
  const period = rateUnit?.[1] ?? rateUnit?.[2]
  const countQuestion =
    /몇(?:쪽|페이지|문제|문항|세트|라운드|장|명|사람|팀|건|편|회|번|개|판|배치)|최대(?:수량|횟수)|얼마나(?:많이|읽|풀|처리|생산)/.test(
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
  const howMany = countQuestion && !askDuration
  const perItem =
    equal ||
    /(?:한|매)(?:쪽|개|문제|문항|페이지|건|세트|장|편|명|번|회|판|배치|사람|팀|조|바퀴)|하나|(?:쪽|개|문제|문항|건|세트|장|편|인|명|회|번|페이지|판|배치|사람|팀|조|바퀴|구간|발표자|참가자)당|각각/.test(
      s
    )
  const split =
    perItem &&
    !howMany &&
    !period &&
    !/몇(?:시간|분|초)(?:씩)?(?:인지|걸리는지|걸릴지|이면|하면)|총몇|총시간|총발표|총소요|다합|전부합/.test(
      s
    ) &&
    /몇(?:시간|분|초)씩|배분|배정|배당|할애|균등|나눠|평균|쓸수|써야|안에.*(?:하나|한문제|한개|당)|당몇(?:시간|분|초)/.test(
      s
    ) &&
    !/전부몇|전체는/.test(s)
  if (
    daily.test(s) ||
    (!period && !perItem && !howMany && !repeated.test(s) && !/전부|다풀|다읽/.test(s))
  )
    return null
  if (
    !howMany &&
    !askRate &&
    !split &&
    !((repeated.test(s) || equal) && /시간|분씩|초씩/.test(s)) &&
    !/얼마나걸|걸리|걸릴|걸려|몇시간|몇분|몇초|총시간|소요시간|전체시간|필요한시간/.test(s)
  )
    return null
  const pause = gapRole(s)
  const skipLast = /마지막.{0,10}(?:제외|빼|없이|안쉬)/.test(s)
  if (pause && (askRate || /매시간|분마다|시간마다/.test(s) || (!skipLast && /제외|빼/.test(s))))
    return null
  const capacity = howMany && !askRate
  const { count, time, input, checks, notes, result } = calculation(
    askRate ? 'rate' : capacity ? 'capacity' : split ? 'allocation' : 'total'
  )
  const progress = /이미|지금까지|완료한|마친/.test(s) && /남은|남았|남을|남아/.test(s)
  if (progress && (capacity || split || askRate || setup.test(s))) return null
  const amount = item === '명' ? '인원_명' : item === '팀' ? '팀_수' : '수량_' + item
  let n = capacity ? null : count((!progress && /남은/.test(s) ? '남은_' : '전체_') + amount, 5)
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
      const u = /초씩|초걸|초단위|한쪽에몇초|당몇초|초가걸/.test(s)
        ? '초'
        : /시간씩|당몇시간/.test(s)
          ? '시간'
          : '분'
      each = time((item === '명' ? '한_사람' : item) + '당_시간', u, 5)
    }
  }
  notes.push(
    participants
      ? (item === '명' ? '한 명' : '한 팀') + '씩 같은 시간 사용'
      : item + '당 소요 시간 일정'
  )
  if (progress) {
    const done = input('완료_수량_' + item, 2, '>=0')
    checks.push('floor(' + done + ')==' + done, done + '<=' + n)
    n = '(' + n + '-' + done + ')'
    notes.push('남은 작업 기준')
  }
  const fixed = setup.test(s) ? time(/예열/.test(s) ? '예열' : '준비', '분', 5, '>=0') : '0'
  if (fixed !== '0') notes.push('준비 1회')
  const gap = pause ? time(pause, /초씩쉬|휴식초|교체초/.test(s) ? '초' : '분', 1, '>=0') : '0'
  const trailing = !skipLast && /마지막.*(?:까지쉬|휴식포함|도쉬|도식|도냉각|까지식|도대기)/.test(s)
  if (pause) notes.push(trailing ? '마지막 ' + pause + ' 포함' : item + ' 사이마다 ' + pause)
  const gaps = trailing ? n : progress ? 'max(0,' + n + '-1)' : '(' + n + '-1)'
  const overhead = fixed + (pause && n ? '+' + gaps + '*' + gap : '')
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
  return result(
    progress ? '남은 소요 시간' : '총 소요 시간',
    n + '*' + each + '+' + overhead,
    target ?? period ?? '분'
  )
}

export function inferDurations(text) {
  if (typeof text !== 'string' || text.length > 320) return null
  const s = text.replace(/[\s,.?!。]/g, '').replace(/모두/g, '전부')
  const play = speedCue.test(s)
  const item = items.find(([p]) => p.test(s))?.[1]
  const series =
    media.test(s) && multiple(s) && !daily.test(s) && !/당몇|몇편|몇개|분당|시간당/.test(s)
  const parts = dayParts
    .filter((name) => s.includes(name))
    .sort((a, b) => s.indexOf(a) - s.indexOf(b))
  const preview =
    ((people.test(s) || team.test(s)) && equalDurations.test(s) && /시간/.test(s)) ||
    (!!item && /남은|잔여/.test(s) && /목표시간|제한시간|완주시간/.test(s)) ||
    (cadence.test(s) && bounds.test(s)) ||
    (allowance.test(s) && used.some(([p]) => p.test(s))) ||
    (play && media.test(s)) ||
    (series && /길이|재생|시청|정주행/.test(s)) ||
    (weekdays.test(s) && weekend.test(s) && /시간|분씩|초씩/.test(s)) ||
    ((parts.length >= 2 || repeated.test(s)) && /시간|초씩|분씩/.test(s))
  if (
    !preview &&
    !/시간|몇분|몇초|분당|초당|걸리|걸릴|걸려|배속|재생속도|며칠|몇일|분씩|초씩/.test(s)
  )
    return null
  if (
    /\d|[%₩$]|금액|비용|요금|급여|시급|수당|가격|돈|전력|전기|기름|연료|거리|시속|속력|칼로리|배터리|충전|기록|버튼|누를|알림|타이머|체크|순위|비교|가장|말고|취소|삭제|몇시(?!간)|언제|두배|세배|반시간/.test(
      s
    )
  )
    return null
  if (!preview && !/얼마|몇|며칠|걸리|걸릴|걸려|총|소요|구하|계산|궁금|알고|절약|아낄|필요/.test(s))
    return null
  // A unit denominator ("한 시간에", "한 문제당") is a role, not a
  // measurement. Leave explicit amounts to the grounding planner.
  const ungrounded = text.replace(
    /한\s*(?:시간(?=\s*(?:에|당))|주|달|개|명|장|쪽|페이지|번|세트|회|팀|조)/g,
    ''
  )
  if (
    quantities(ungrounded).length ||
    /(?:(?<![가-힣])한시간(?:씩|동안|안에|이내|$)|이틀|사흘|나흘|닷새|보름|반나절|반배속)/.test(
      s
    ) ||
    /(?:두|세|네|다섯|여섯|일곱|여덟|아홉|십|백|천)(?:배속|시간|분|초|세트|문제|편|건|판|배치)/.test(
      s
    )
  )
    return null
  const target = [
    ...s.matchAll(/몇(시간|분|초)(?!씩)|(?:단위는)?(시간|분|초)(?:단위로|으로계산|으로환산)/g),
  ].at(-1)
  const unit = target?.[1] ?? target?.[2] ?? s.match(/몇(시간|분|초)씩/)?.[1]
  const pace = remainingPace(s, item, s.match(/몇(시간|분|초)씩/)?.[1] ?? unit)
  if (pace) return pace
  if (cadence.test(s)) return intervals(s)
  if (allowance.test(s)) {
    const plan = remainder(s, unit)
    if (plan) return plan
  }
  if (weekdays.test(s) || weekend.test(s)) return play || parts.length > 1 ? null : weekly(s, unit)
  if (play || (series && (preview || durationCue.test(s)))) return playback(s, unit)
  if (parts.length >= 2) return sessions(s, parts, unit)
  return work(s, unit) ?? recurring(s, unit) ?? tasks(s, unit, item)
}
