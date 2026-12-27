// Constant rates in Korean speech. Parallel processes add rates while
// successive legs add distance and elapsed time separately. All expression
// fragments are bounded by the number of inferred roles and use fixed names.
import { quantities } from './ground.js'

function calculation(kind, note) {
  const lines = ['section ' + note]
  const conditions = []
  const cues = ['motion:' + kind]
  function field(name, initial) {
    lines.push('num ' + name + ' = ' + initial)
    conditions.push(name + '>0')
    return name
  }
  function result(name, value, extra) {
    if (extra) conditions.push(extra)
    lines.push(
      'let _valid = ' + conditions.join(' && '),
      'show ' + name + ' = _valid ? round(' + value + ',8) : "—"',
      'alert !_valid => "' +
        (extra ? '첫 번째 값이 두 번째보다 커야 합니다. ' : '') +
        '각 값은 0보다 크게 입력하세요"'
    )
    return { lines, cues, confidence: 0.9 }
  }
  return { field, result }
}

function duration(result, s, hours, extra) {
  return /몇분|분단위|분으로/.test(s)
    ? result('소요 시간 · 분', '(' + hours + ')*60', extra)
    : result('소요 시간 · h', hours, extra)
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

export function inferMotion(text) {
  if (typeof text !== 'string' || text.length > 320) return null
  const s = text.replace(/[\s,.?!。]/g, '')
  // Solve one continuous journey with a possible stop. A repeated leg
  // scales the variable time only. Do not average rates in this branch.
  if (
    !/\d|거리당|가속|몇시(?!간)|추월|중간속도|몇회|서로|구간|평균|속력차|분속|초속|비용|금액|기름|연비|제외/.test(
      s
    ) &&
    /거리|편도|출발지/.test(s) &&
    /시속|속력|속도/.test(s) &&
    /몇분|몇시간|얼마나걸|걸릴|소요시간|걸리나|몇분이나/.test(s) &&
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
    const km = field(round ? '편도_거리_km' : '거리_km', 20)
    const speed = field('속도_kmh', 60)
    const hours = km + (round ? '*2' : '') + '/' + speed
    const wait = stop ? '+' + field('총_휴식시간_분', 15) + '/60' : ''
    return duration(result, s, hours + wait)
  }
  if (
    !/속도|속력|시속|거리|왕복|구간|마주|서로|양쪽|양끝|뒤쫓|따라잡|따라붙|추월|동시|함께|같이/.test(
      s
    )
  )
    return null
  // Do not reinterpret explicit measurements, other target quantities, or
  // non-constant speed and multi-part journeys as a two-rate calculation.
  if (
    /초속|분속|(?<!얼)마일|미터|가속|감속|정차|휴식|쉬[어는고]|비용|요금|가격|연비|기록|비교|정렬|순위|몇시(?!간)|후출발|늦게|시차|뒤에출발|나중에|몇초|초단위|시속[영일이삼사오육칠팔구십백천만]+(?:킬로|키로|으로|로)|키로/.test(
      s
    )
  )
    return null
  const count = arity(text)
  if (!count) return null

  const durationAsked =
    /얼마나걸|얼마만|얼마후|시간이얼마|언제|몇시간|몇분|걸릴|걸리|걸려|걸린시간|소요시간|필요한시간/.test(
      s
    )
  const speed = /속도|속력|시속/.test(s)
  const average =
    /평균(?:이동|주행)?(?:속도|속력|시속)(?!으로|로|와|과)/.test(s) ||
    (speed && /평균은|평균이얼마/.test(s))
  const roundTrip = /왕복|갔다(?:가)?[오올]|갈때.*올때|오르막.*내리막|등산.*하산/.test(s)
  const sameDistance =
    /같은(?:길|거리|구간|코스)|동일한?거리|거리가같|절반씩/.test(s) ||
    (roundTrip && !/다른길|다른코스|거리가다/.test(s))
  const sameTime = /같은시간|시간이같|동일한?시간/.test(s)
  if (roundTrip && count !== 2) return null
  if (roundTrip || sameDistance || /구간|전반.*후반/.test(s) || (sameTime && average)) {
    if (average || (speed && durationAsked && !sameTime && !/평균/.test(s)))
      return itinerary(s, sameDistance, sameTime, average, count)
    return null
  }

  const chase = /뒤쫓|따라잡|추월|같은방향|따라붙/.test(s)
  const approach = /마주|서로(?:를)?향|양쪽에서|양끝에서|서로에게/.test(s)
  if (approach || chase) {
    if (!/만나|만날|만남|마주치|따라잡|추월|따라붙/.test(s) || /어디|지점/.test(s)) return null
    if (!durationAsked && !/만나는시간|따라잡는시간/.test(s)) return null
    return count === 2 ? parallel(s, false, true, chase, count) : null
  }
  if (durationAsked && /동시|함께|같이/.test(s)) {
    const liquid = /수도|호스|펌프|배수|급수|유량|물탱크/.test(s)
    if (/원통|원기둥|정육면체|직육면체|반지름/.test(s)) return null
    if (!liquid && !/작업|일[하할해]|일을|완성|생산|제작/.test(s)) return null
    const drain = /배수|빼|빠지|새는|비우/.test(s)
    const subtract = liquid && drain && /채우|붓|주입|급수/.test(s)
    if (subtract && count !== 2) return null
    return parallel(s, liquid, false, subtract, count)
  }

  if (/\d/.test(s) || count !== 2) return null
  const distance = /거리|이동량/.test(s)
  const time = /시간|분동안/.test(s)
  if (Number(speed) + Number(distance) + Number(time) < 2) return null
  if (!/얼마|몇|걸리|걸릴|구하|궁금|알고|계산|싶|평균/.test(s)) return null
  const { field, result } = calculation('uniform', '일정한 속도로 이동 · 속도는 km/h')
  if (
    speed &&
    time &&
    /얼마나(?:멀리|갈|가|이동)|(?:갈|간|이동한|달린|가능한)거리|거리가얼마/.test(s)
  )
    return result('이동 거리 · km', field('속도_kmh', 10) + '*' + field('이동_시간_h', 2))
  if (
    distance &&
    time &&
    (average || /(?:시속|속력|속도)(?:가|이|을|를|은|는)?(?:얼마|알고|구하|계산|궁금)/.test(s))
  )
    return result('평균 속도 · km/h', field('거리_km', 10) + '/' + field('이동_시간_h', 2))
  if (speed && distance && durationAsked)
    return duration(result, s, field('거리_km', 10) + '/' + field('속도_kmh', 5))
  return null
}
