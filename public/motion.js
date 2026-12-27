// Constant rates in Korean speech. Parallel processes add rates while
// successive legs add distance and elapsed time separately. All expression
// fragments are bounded by the number of inferred roles and use fixed names.
import { quantities } from './ground.js'

function calculation(kind, note) {
  const lines = ['section ' + note]
  const conditions = []
  const cues = ['motion:' + kind]
  function field(name, initial, rule = '>0') {
    lines.push('num ' + name + ' = ' + initial)
    conditions.push(name + rule)
    return name
  }
  function count(name, initial) {
    const n = field(name, initial, '>=0')
    conditions.push('floor(' + n + ')==' + n)
    return n
  }
  function result(name, value, extra) {
    if (extra) conditions.push(extra)
    lines.push(
      'let _valid = ' + conditions.join(' && '),
      'show ' + name + ' = _valid ? round(' + value + ',8) : "—"',
      'alert !_valid => "' +
        (extra ? '첫 번째 값이 두 번째보다 커야 합니다. ' : '') +
        (conditions.some((c) => c.includes('>=0'))
          ? '입력 범위와 횟수를 확인하세요"'
          : '각 값은 0보다 크게 입력하세요"')
    )
    return { lines, cues, confidence: 0.9 }
  }
  return { field, count, result }
}

function duration(result, s, hours, extra) {
  if (/몇초|초단위|초로/.test(s)) return result('소요 시간 · 초', '(' + hours + ')*3600', extra)
  return /몇분|분단위|분으로/.test(s)
    ? result('소요 시간 · 분', '(' + hours + ')*60', extra)
    : result('소요 시간 · h', hours, extra)
}

// Retain the first measurement scale when a later clause changes only
// the answer's unit. All linear distances are normalized to kilometres.
const metres = /(?<!킬로|키로|센티)미터|(?<![kc])m(?![a-z])/
const kilometres = /킬로|키로|km/
const distanceWord = /거리|편도|이동량|길이|킬로|키로|미터|km|몇m/
const moving =
  /걷|걸었|걸어|걸은|산책|조깅|러닝|달리|달린|마라톤|뛰|뛴|자전거|수영|이동|운전|주행|트랙|코스|레인|왕복|바퀴|출퇴근/
const timeAsked =
  /얼마나걸|시간이얼마|몇시간|몇분|몇초|걸릴|걸리|걸려|소요시간|필요한시간|이동시간이/

// Extract the rate first, so its distance unit cannot accidentally become
// the route unit. Both can be named in either order in spoken Korean.
const linearRate =
  /(?:(?:한|일|1)?(시간|분|초)당|(?:한|일|1)(시간|분|초)(?:에|마다)|([시분초])속)(?:평균|대략|약|보통)?(?:몇|얼마나)?(킬로미터|키로미터|킬로|키로|미터|km|m)씩?|(km|m)\/(min|분|초|시간|s|h)/
const ratePeriods = {
  시간: ['시속', 'h', 1],
  분: ['분속', 'min', 60],
  초: ['초속', 's', 3600],
}

// Alternative journeys over the same distance have two elapsed times.
// Keep mode names in first-mention order even when the final clause
// changes their order or specifies which journey is the baseline.
const modes = [
  [/자전거|사이클|바이크/, '자전거'],
  [/버스/, '버스'],
  [/전철|지하철/, '지하철'],
  [/기차|열차/, '기차'],
  [/자동차|자가용|승용차|차로가/, '자동차'],
  [/택시/, '택시'],
  [/오토바이/, '오토바이'],
  [/킥보드/, '킥보드'],
  [/걷|걸어|걸을|도보/, '도보'],
  [/달리|뛰|달릴|조깅|러닝/, '달리기'],
]
function compareTimes(s) {
  if (!/속력|속도|시속|분속|초속|평균빠르기|페이스/.test(s)) return null
  if (!distanceWord.test(s) && !/같은(?:길|코스)|에서.{1,18}까지/.test(s)) return null
  if (
    /마주|합쳐|합계|전체시간|왕복|구간별|따라잡|추월|쉬는|정차|대기|기다리|환승|다른길|서로다른거리|평균속력차/.test(
      s
    )
  )
    return null
  const options = modes.filter(([p]) => p.test(s)).sort(([a], [b]) => s.search(a) - s.search(b))
  const delta = /차이|시간차|빠르|빠른|빨리|빨라|절약|아끼|아낄|줄어|단축|덜걸|더걸|더늦|비교/.test(
    s
  )
  const pair = /두(?:가지)?(?:속도|속력|시속|페이스)|속도.{0,8}속도|시속.{0,8}시속/.test(s)
  if (
    options.length > 2 ||
    (options.length < 2 && !pair && !(delta && /같은거리|같은길|같은코스/.test(s)))
  )
    return null
  if (!delta && !pair && !/평균|각각|시속|속력/.test(s)) return null
  const named = options.length === 2
  const roles = named ? options.map(([, name]) => name) : ['첫째', '둘째']
  const pace = /페이스/.test(s)
  const minute = /분속/.test(s)
  const second = /초속/.test(s)
  const scale = minute ? 60 : second ? 3600 : 1
  const unit = pace ? '분/km' : minute ? 'm/min' : second ? 'm/s' : 'km/h'
  const output = s.match(/몇(분|시간|초)/)?.[1] ?? '분'
  const { field, result } = calculation(
    'comparison',
    '같은 거리 · ' + (pace ? '페이스는 ' : '평균 속도는 ') + unit
  )
  const m = metres.test(s)
  const d =
    field(m ? '공통_거리_m' : '공통_거리_km', m ? 1000 : 10) +
    (m && scale === 1 ? '/1000' : !m && scale > 1 ? '*1000' : '')
  const values = roles.map((name, i) => {
    const rate = field(
      name + (pace ? '_페이스_분_per_km' : minute ? '_분속_m' : second ? '_초속_m' : '_시속_km'),
      i ? 20 : 10
    )
    return pace ? d + '*' + rate + '/60' : d + '/' + rate + '/' + scale
  })
  const before = s.split(/보다|대신/)[0]
  const baseline =
    named && before !== s
      ? options.findIndex(([p]) => new RegExp('(?:' + p.source + ')(?:을|를)?$').test(before))
      : -1
  const directed = baseline >= 0 && /빨라|빨리|빠르|덜걸|더걸|더늦|절약|아끼|아낄|단축/.test(s)
  const reverse = directed && (baseline === 1) !== /더걸|더늦/.test(s)
  const difference = reverse ? values[1] + '-' + values[0] : values.join('-')
  const expr = directed ? '(' + difference + ')' : 'abs(' + difference + ')'
  return result('이동 시간 차이 · ' + output, expr + '*' + ratePeriods[output][2])
}
function measuredRate(s, match) {
  const unit = match[4] ?? match[5]
  const denominator = match[1] ?? match[2] ?? match[3] ?? match[6]
  const period = /시|h/.test(denominator) ? '시간' : /분|min/.test(denominator) ? '분' : '초'
  const [name, suffix, scale] = ratePeriods[period]
  const length = metres.test(unit) ? 'm' : 'km'
  const rest = s.replace(match[0], '').replace(/몇(?=(?:시간|분|초)동안)/g, '')
  if (
    /평균속도차|다른|두구간|같은시간|구간|페이스|마주|추월|따라잡|시간차|각각|정차|쉬는|휴식|요금|키로그램|킬로그램|속도차|원단|생산|출력|인쇄|수도|유량|파도|파일|제작|바퀴/.test(
      s
    ) ||
    linearRate.test(rest)
  )
    return null
  const route = distanceWord.test(rest) || /에서.{1,20}까지/.test(rest)
  const movingTime = /걸린시간|걸린분|이동시간|주행시간|달린시간|초동안|분동안|시간동안/.test(rest)
  if (!route && !(movingTime && moving.test(rest))) return null
  const routeUnit = metres.test(rest) ? 'm' : kilometres.test(rest) ? 'km' : length
  const distanceScale = routeUnit === length ? '' : routeUnit === 'm' ? '/1000' : '*1000'
  const round = /왕복/.test(rest) && !/총거리|왕복거리|전체거리/.test(rest)
  const { field, result } = calculation(
    'uniform',
    '일정한 속도 · ' + length + '/' + suffix + (round ? ' · 같은 길로 왕복' : '')
  )
  const rate = () => field(name + '_' + length, length === 'km' ? 5 : period === '분' ? 80 : 4)
  const elapsed = () => {
    const timeUnit = /분동안|걸린분|분단위/.test(rest)
      ? '분'
      : /초동안|초단위/.test(rest)
        ? '초'
        : period
    return (
      field('이동_시간_' + timeUnit, timeUnit === '시간' ? 1 : 15) +
      '*' +
      scale +
      '/' +
      ratePeriods[timeUnit][2]
    )
  }
  if (
    movingTime &&
    /얼마나멀리|몇(?:미터|킬로|키로|km|m)|(?:이동|주행|달린)거리를(?:구|알|계산)/.test(rest) &&
    !timeAsked.test(rest)
  ) {
    const total = rate() + '*' + elapsed()
    const converted = routeUnit === length ? total : total + (routeUnit === 'm' ? '*1000' : '/1000')
    return result('이동 거리 · ' + routeUnit, converted)
  }
  if (!route) return null
  const distance =
    field((round ? '편도_거리_' : '거리_') + routeUnit, routeUnit === 'm' ? 800 : 5) +
    distanceScale +
    (round ? '*2' : '')
  if (movingTime && !timeAsked.test(rest)) {
    return result('평균 속도 · ' + length + '/' + suffix, distance + '/(' + elapsed() + ')')
  }
  const outputUnit = rest.match(/몇(시간|분|초)|(시간|분|초)단위/)
  const wanted = outputUnit?.[1] ?? outputUnit?.[2] ?? period
  return result(
    '소요 시간 · ' + wanted,
    distance + '/' + rate() + '*' + ratePeriods[wanted][2] + '/' + scale
  )
}

function lengthResult(result, s, km) {
  const output = s.split(/총|전체|합쳐|모두|결과|환산/).at(-1)
  const scales = output.match(/킬로미터|키로미터|킬로|키로|km|미터|m/g) ?? []
  const last = scales.at(-1) ?? ''
  const convert =
    metres.test(last) && (scales.length > 1 || output !== s || /미터로|m로|미터단위/.test(s))
  return convert ? result('이동 거리 · m', '(' + km + ')*1000') : result('이동 거리 · km', km)
}

function repeated(s) {
  const trip = /왕복|오가|왔다갔다|다녀온|갔다온|출퇴근/.test(s)
  const step = /보폭|걸음수|걸음길이|몇걸음/.test(s)
  const lap = /바퀴|랩수|트랙|코스|레인|수영장/.test(s)
  const repeats =
    /몇(?:번|회|차례|바퀴)|여러(?:번|회|바퀴)|횟수|회수|바퀴수|랩수|돌았는지|왕복수|출근일수|다닌날|걸음수|몇걸음/.test(
      s
    )
  if (!(step || lap || trip || (repeats && moving.test(s)))) return null
  if (!distanceWord.test(s) && !/보폭|한바퀴|레인|수영장|트랙/.test(s)) return null
  if (
    !repeats &&
    !(trip && /편도/.test(s) && /총거리|전체거리|왕복거리|몇(?:킬로|키로|km)/.test(s))
  )
    return null
  if (/시속|속도|속력|평균|시간|몇분|몇초|페이스|반지름|지름|원형|면적|각각|다른|매일|하루/.test(s))
    return null
  if (
    /몇(?:번|회|바퀴|걸음)(?:을|를|이나)?(?:해야|걸어야|돌아야|가야|뛰어야|가능|필요|할수)/.test(s)
  )
    return null
  const daily = /출근일수|다닌날/.test(s)
  const input = s.split(/몇번|몇회|몇바퀴|총|전체|합쳐/)[0]
  const cm = /센티|cm/.test(input) || (step && !metres.test(input))
  const m = metres.test(input) || (lap && !kilometres.test(input) && !/코스/.test(s))
  const unit = cm ? 'cm' : m ? 'm' : 'km'
  const label = step ? '보폭' : trip ? '편도_거리' : lap ? '한_바퀴_거리' : '한_번의_거리'
  const { field, count, result } = calculation(
    'lengths',
    (trip ? '왕복은 편도의 두 배' : '매번 같은 거리') + ' · 길이는 ' + unit
  )
  let length = field(label + '_' + unit, cm ? 70 : m ? 50 : 2)
  if (trip) length += '*2'
  if (repeats)
    length +=
      '*' +
      count(
        step ? '걸음_수' : daily ? '출근_일수' : trip ? '왕복_횟수' : lap ? '바퀴_수' : '횟수',
        10
      )
  return lengthResult(result, s, length + (cm ? '/100000' : m ? '/1000' : ''))
}

function pace(s) {
  if (
    !/페이스|(?:킬로미터|키로미터|킬로|키로|km)당/.test(s) ||
    (!moving.test(s) && !distanceWord.test(s))
  )
    return null
  if (/(?<!얼)마일|구간|왕복|시속|속도|속력|휴식|쉬|고도/.test(s)) return null
  if (!/페이스|몇분|몇초|걸린|시간/.test(s)) return null
  const given = /페이스(?:를유지|로|와|랑|에따라|대로|를알|가주어)|당걸리는시간/.test(s)
  const { field, result } = calculation('pace', '1 km당 걸린 시간 · 분은 소수로 입력')
  const km = metres.test(s) ? field('거리_m', 500) + '/1000' : field('거리_km', 5)
  if (given && timeAsked.test(s))
    return duration(result, s, km + '*' + field('페이스_분_per_km', 6) + '/60')
  const minutes = field('이동_시간_분', 30)
  return result('평균 페이스 · 분/km', minutes + '/(' + km + ')')
}

// Pace over a remaining length may use a fractional number of km. The
// duration planner handles discrete units such as circuits and sections.
function remainingDistance(s) {
  if (!/목표시간|제한시간|완주시간|시간안에|시간내에/.test(s)) return null
  if (!/남은거리|남은(?:킬로|키로|km)|잔여거리|거리가얼마나남/.test(s)) return null
  if (!/경과|현재까지|지금까지|달린시간|뛴시간|걸린시간|지난시간|누적|소요된시간/.test(s))
    return null
  if (/바퀴|휴식|쉬는|구간수|구간당|왕복|배속|연비/.test(s)) return null
  const speed = /시속|평균속력|평균속도|km\/h/.test(s)
  const pace = /페이스|(?:킬로미터|키로미터|킬로|키로|km)당|몇분씩|몇초씩/.test(s)
  if (speed && pace) return null
  const { field, result } = calculation(
    'remaining',
    '목표 시간에서 경과 시간을 차감 · 남은 거리 기준'
  )
  const total = field('목표시간_분', 60)
  const spent = field('경과시간_분', 25, '>=0')
  const km = metres.test(s) ? '(' + field('남은_거리_m', 800) + '/1000)' : field('남은_거리_km', 5)
  const available = '(' + total + '-' + spent + ')'
  const valid = total + '>' + spent
  if (speed) return result('필요한 평균 속도 · km/h', km + '*60/' + available, valid)
  const seconds = /몇초|초단위/.test(s)
  return result(
    '필요한 페이스 · ' + (seconds ? '초' : '분') + '/km',
    available + (seconds ? '*60' : '') + '/' + km,
    valid
  )
}

// A leg can be specified by its speed and either time or distance.
// Equal-weight legs share a symbolic unit, so no arbitrary distance or
// duration is needed to calculate their average speed.
function itinerary(s, sameDistance, sameTime, average, count) {
  if (sameDistance && sameTime) return null
  const elapsed = /시간|동안|분씩/.test(s)
  const timeWeights = sameTime || (!sameDistance && elapsed && average)
  if (timeWeights && !sameTime && /거리/.test(s)) return null
  const shared = sameTime || (sameDistance && average)
  const weight = timeWeights ? '시간_h' : '거리_km'
  const note = timeWeights ? '이동 시간' : '이동 거리'
  const { field, result } = calculation(
    'legs',
    '구간별 속도는 km/h · ' +
      (shared || sameDistance ? '모든 구간의 ' + note + ' 동일' : '각 구간에서 일정한 속도로 이동')
  )
  const common = sameDistance && !average ? field('구간당_거리_km', 10) : null
  const lengths = []
  const times = []
  for (const part of labels.slice(0, count)) {
    const speed = field(part + '_구간_속도_kmh', part === '첫' ? 4 : 6)
    const scale = shared ? '1' : (common ?? field(part + '_구간_' + weight, 2))
    lengths.push(timeWeights ? scale + '*' + speed : scale)
    times.push(timeWeights ? scale : scale + '/' + speed)
  }
  const time = '(' + times.join('+') + ')'
  if (!average) return duration(result, s, time)
  return result('평균 속도 · km/h', '(' + lengths.join('+') + ')/' + time)
}

function parallel(s, liquid, relative, subtract, count) {
  const solo = !relative && /혼자|단독|따로|각각.*(?:시간|걸리)/.test(s)
  if (subtract && solo) return null
  const label = relative ? '속도_kmh' : liquid ? '유량_Lh' : '시간당_작업량'
  const units = relative ? '속도는 km/h' : liquid ? '유량은 L/h' : '작업량은 같은 단위'
  const roles = !subtract
    ? '동시에 시작'
    : liquid
      ? '첫째는 급수, 둘째는 배수'
      : '첫째가 둘째를 추격'
  const { field, result } = calculation(
    subtract ? 'difference' : 'parallel',
    solo ? '각자 같은 일을 혼자 마치는 시간' : roles + ' · ' + units
  )
  const total = solo
    ? '1'
    : field(relative ? '초기_거리_km' : liquid ? '물의_양_L' : '전체_작업량', 12)
  const rates = labels
    .slice(0, count)
    .map((part) =>
      solo
        ? '1/' + field(part + '_단독_소요_시간', part === '첫' ? 4 : 6)
        : field(part + '_' + label, part === '첫' ? 6 : 4)
    )
  const rate = '(' + rates.join(subtract ? '-' : '+') + ')'
  return duration(result, s, total + '/' + rate, subtract ? rates[0] + '>' + rates[1] : null)
}

const labels = ['첫', '둘째', '셋째', '넷째']

// A speaker may specify the number of segments or participants but not
// their values. Refuse other explicit numbers to avoid changing the problem.
function arity(text) {
  const groups = [...text.matchAll(/(두|세|네|[0-9]+)\s*(?:명|사람|구간|대|개|팀|곳|가지)/g)]
  if (groups.length > 1) return null
  const rest = groups.length ? text.replace(groups[0][0], '') : text
  if (/\d|다섯|여섯|일곱|여덟|아홉|여러|몇\s*(?:명|개|구간)|[십백천만]\s*구간/.test(rest))
    return null
  try {
    if (quantities(rest).length) return null
  } catch {
    return null
  }
  if (!groups.length) return /셋이/.test(text) ? 3 : /넷이/.test(text) ? 4 : 2
  const n = groups[0][1]
  const count = { 두: 2, 세: 3, 네: 4 }[n] ?? Number(n)
  return count >= 2 && count <= labels.length ? count : null
}

// The starting points can be known even when the meeting place is not.
// Explicit requests for a location still require a different model.
export function asksMeetingPlace(compact) {
  return /어디|지점|어느곳|장소|어느위치/.test(
    compact.replace(/(?:두|양|각|서로다른)지점에서/g, '')
  )
}

export function inferMotion(text) {
  if (typeof text !== 'string' || text.length > 320) return null
  const s = text.toLowerCase().replace(/[\s,.?!。]/g, '')
  if (
    /비용|요금|연비|기름|칼로리|열량|전력|금액|가격|배속|생산|인쇄|정렬|순위|기록해|기록하|말고|버튼|취소|몇시(?!간)|가속|감속|분당요금/.test(
      s
    ) &&
    !/동시(?!간)|같이|함께/.test(s)
  )
    return null
  const normalized = text
    .replace(
      /(?:한|일|1)\s*(시간|분|초)\s*(에|마다|당)(?=\s*(?:몇|약|평균|미터|킬로|키로|km|m))/gi,
      '$1당'
    )
    .replace(/(?:1|한|일)\s*(?:km|킬로미터|키로미터|킬로|키로)\s*당/gi, 'km당')
    .replace(/한\s*(?:바퀴|걸음|번|회)(?=\s*(?:당|의|에|길이|거리|가|를))/g, '')
  const explicit =
    /\d|(?:두|세|네|다섯|여섯|일곱|여덟|아홉|열|십|백|천)\s*(?:번|회|바퀴|걸음|미터|킬로|키로|분|초|시간|km)|시속\s*[영일이삼사오육칠팔구십백천만]+(?:\s*(?:킬로|키로|으로|로)|$)/i.test(
      normalized
    )
  if (!explicit && /남은|잔여|거리.*남/.test(s) && !quantities(normalized).length) {
    const remaining = remainingDistance(s)
    if (remaining) return remaining
  }
  if (!explicit && /시속|속도|속력|분속|초속|페이스/.test(s) && arity(normalized) === 2) {
    const comparison = compareTimes(s)
    if (comparison) return comparison
  }
  if (/비교/.test(s)) return null
  const rateMatch = s.match(linearRate)
  if (rateMatch) {
    if (explicit || quantities(normalized).length || /\d/.test(s.replace(rateMatch[0], '')))
      return null
    return measuredRate(s, rateMatch)
  }
  if (
    !explicit &&
    /보폭|걸음|왕복|바퀴|레인|몇번|횟수|회수|페이스|당|출퇴근/.test(s) &&
    !quantities(normalized).length
  ) {
    const leg = repeated(s) ?? pace(s)
    if (leg) return leg
  }
  // Solve one continuous journey with a possible stop. A repeated leg
  // scales the variable time only. Do not average rates in this branch.
  if (
    !explicit &&
    !/\d|거리당|가속|몇시(?!간)|추월|중간속도|몇회|서로|구간|속력차|분속|초속|비용|금액|기름|연비|제외|몇번|횟수/.test(
      s
    ) &&
    /거리|편도|출발지/.test(s) &&
    /시속|속력|속도/.test(s) &&
    timeAsked.test(s) &&
    /왕복|쉬|휴식|정차|머무|체류/.test(s) &&
    !/달랐|다르|각각|갈때|올때/.test(s) &&
    !quantities(text).length
  ) {
    const round = /왕복/.test(s) && !/전체거리|왕복거리|총거리/.test(s)
    const stop = /쉬|휴식|정차|머무|체류/.test(s)
    const { field, result } = calculation(
      'journey',
      '속도는 km/h · 일정한 속도로 이동' + (stop ? ' · 전체 정지 시간을 한 번 합산' : '')
    )
    const label = round ? '편도_거리' : '거리'
    const km = metres.test(s) ? field(label + '_m', 500) + '/1000' : field(label + '_km', 20)
    const speed = field('속도_kmh', 60)
    const hours = km + (round ? '*2' : '') + '/' + speed
    const wait = stop ? '+' + field('총_휴식시간_분', 15, '>=0') + '/60' : ''
    return duration(result, s, hours + wait)
  }
  if (
    !/속도|속력|시속|초속|분속|거리|왕복|구간|마주|서로|양쪽|양끝|뒤쫓|따라잡|따라붙|추월|동시|함께|같이/.test(
      s
    )
  )
    return null
  // Do not reinterpret explicit measurements, other target quantities, or
  // non-constant speed and multi-part journeys as a two-rate calculation.
  if (
    /(?<!얼)마일|가속|감속|정차|휴식|쉬[어는고]|비용|요금|가격|연비|기록|비교|정렬|순위|몇시(?!간)|후출발|늦게|시차|뒤에출발|나중에|시속[영일이삼사오육칠팔구십백천만]+(?:킬로|키로|으로|로)/.test(
      s
    )
  )
    return null
  const count = arity(text)
  if (!count) return null

  const durationAsked = timeAsked.test(s) || /얼마만|얼마후|언제|걸린시간/.test(s)
  const speed = /속도|속력|시속|분속|초속|m\/s|km\/h/.test(s)
  const average =
    /평균(?:이동|주행)?(?:속도|속력|시속)(?!으로|로|와|과)/.test(s) ||
    (speed && /평균은|평균이얼마/.test(s))
  const roundTrip = /왕복|갔다(?:가)?[오올]|갈때.*올때|오르막.*내리막|등산.*하산/.test(s)
  const sameDistance =
    /같은(?:길|거리|구간|코스)|동일한?거리|거리가같|절반씩/.test(s) ||
    (roundTrip && !/다른길|다른코스|거리가다/.test(s))
  const sameTime = /같은시간|시간이같|동일한?시간/.test(s)
  if (
    /초속|분속|미터|키로/.test(s) &&
    /왕복|같은거리|구간|마주|함께|같이|따라잡|동시(?!간)/.test(s)
  )
    return null
  if (roundTrip && count !== 2) return null
  if (roundTrip || sameDistance || /구간|전반.*후반/.test(s) || (sameTime && average)) {
    if (average || (speed && durationAsked && !sameTime && !/평균/.test(s)))
      return itinerary(s, sameDistance, sameTime, average, count)
    return null
  }

  const chase = /뒤쫓|따라잡|추월|같은방향|따라붙/.test(s)
  const approach = /마주|서로(?:를)?향|양쪽에서|양끝에서|서로에게/.test(s)
  if (approach || chase) {
    if (!/만나|만날|만남|마주치|따라잡|추월|따라붙/.test(s) || asksMeetingPlace(s)) return null
    if (!durationAsked && !/만나는시간|따라잡는시간/.test(s)) return null
    return count === 2 ? parallel(s, false, true, chase, count) : null
  }
  if (durationAsked && /동시(?!간)|함께|같이/.test(s)) {
    const liquid = /수도|호스|펌프|배수|급수|유량|물탱크/.test(s)
    if (/원통|원기둥|정육면체|직육면체|반지름/.test(s)) return null
    if (!liquid && !/작업|일[하할해]|일을|완성|생산|제작/.test(s)) return null
    const drain = /배수|빼|빠지|새는|비우/.test(s)
    const subtract = liquid && drain && /채우|붓|주입|급수/.test(s)
    if (subtract && count !== 2) return null
    return parallel(s, liquid, false, subtract, count)
  }

  if (explicit || count !== 2 || /페이스|파일|전송|데이터|다운로드|출력|업로드|배수/.test(s))
    return null
  const distance = distanceWord.test(s)
  const time = /시간|분동안|초동안|걸린|몇분|몇초/.test(s)
  if (Number(speed) + Number(distance) + Number(time) < 2) return null
  const perSecond = /초속|m\/s/.test(s)
  const perMinute = /분속/.test(s)
  const unit = perSecond ? 'm/s' : perMinute ? 'm/min' : 'km/h'
  const { field, result } = calculation('uniform', '일정한 속도로 이동 · 속도는 ' + unit)
  const km = () =>
    metres.test(s.replace(/m\/s/g, '')) ? field('거리_m', 500) + '/1000' : field('거리_km', 10)
  const hours = () =>
    /분동안|분단위|몇분|시간_분/.test(s)
      ? field('이동_시간_분', 30) + '/60'
      : /초동안|몇초/.test(s)
        ? field('이동_시간_초', 30) + '/3600'
        : field('이동_시간_h', 2)
  const rate = () =>
    perSecond
      ? field('초속_m', 5) + '*3.6'
      : perMinute
        ? field('분속_m', 80) + '*0.06'
        : field('속도_kmh', 10)
  if (
    speed &&
    time &&
    !timeAsked.test(s) &&
    !average &&
    !/시속(?:이|은)?몇/.test(s) &&
    /얼마나(?:멀리|갈|가|이동)|(?:갈|간|이동한|달린|가능한)거리|거리가얼마|몇(?:킬로|키로|km|미터|m)|(?:이동|주행)거리를(?:알|계산|구)/.test(
      s
    )
  )
    return lengthResult(result, '총' + s, rate() + '*' + hours())
  if (
    distance &&
    time &&
    (((!durationAsked || /걸린시간|걸린분|주행시간으로|이동시간으로/.test(s)) && average) ||
      /(?:시속|속력|속도|초속|분속)(?:가|이|을|를|은|는)?(?:얼마|알고|구하|계산|궁금|몇)/.test(s))
  )
    return result(
      '평균 속도 · ' + unit,
      km() + '/(' + hours() + ')' + (perSecond ? '/3.6' : perMinute ? '/0.06' : '')
    )
  if (
    speed &&
    distance &&
    (durationAsked || /거리(?:랑|와|를|하고|에|가)|(?:속도|속력|시속)(?:와|과|랑|하고)거리/.test(s))
  )
    return duration(result, s, km() + '/(' + rate() + ')')
  return null
}
