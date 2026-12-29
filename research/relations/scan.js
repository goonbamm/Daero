// Deterministic segmentation and sparse cues. No question bank, example
// retrieval or dispatch by goal ID. Model and controls see identical spans.
import { mentionsMedication, missingCapability } from '../../public/capabilities.js'

const unitWords = [
  ['무게', /무게|중량|질량|몸무게|체중|킬로그램|그램|kg|\d+g/],
  ['거리', /거리|이동량|길이|킬로미터|미터|km|\dm/],
  [
    '금액',
    /금액|액수|경비|지출|비용|요금|돈|가격|매출|수입|비[를가]|예산|대금|결제|모금|기부금|금전|원씩|원어치|\d원/,
  ],
  ['점수', /점수|득점|평점|포인트|점수치|성적|스코어|배점|가점|\d점/],
  ['시간', /시간|걸린분|소요|체류|분씩|초씩|\d분|\d초/],
  [
    '수량',
    /수량|물량|갯수|개수|몇개|얼마나|분량|몇장|인원수|장수|페이지|권수|횟수|건수|개씩|\d[쪽장개권회통명대]/,
  ],
  ['값', /숫자|수치|측정값|기록값|값을|값이/],
]
const context =
  /기록|적[고어을는]|입력|적어|쌓|모[으아]|더해|더하|합[쳐산계]|합을|평균|총[량합액점계]|묶|누적|몇[건번명]|세[어고]|세줘|남기|등록|횟수|순위|점수|매번|계산|정리|장부|저장|확인|집계|건별|목록/
const named =
  /이름|성명|닉네임|명칭|항목|사람|개인|카테고리|분류|대상|종류|부문|누가|누구|코드|팀|이용자|회원|참가자|같은[가-힣]{1,7}(?:은|의|이|가|이면|라면)|[가-힣]별(?:로|합|총|누|평|점|기|시|금|무|수|거)/
const group =
  /별(?:로|합|총|누|평|점|기|시|금|무|수|거|집|각|로만|$)|각각의|끼리|따로따로|나눠서|그룹|사람당|한명당|개인마다|이름마다|항목마다|팀마다|누가|누구/
const together =
  /통틀|하나의|전부합|다합|총합하나|하나로|전체합|모두합|구분없이|따지지않|총합만|한데|한꺼번에|구별없이|상관없이|한숫자/
const replaced =
  /덮어|갈아치|갱신|교체|대체|바꿔|바꾸|바뀌|수정|최신|마지막|최근|새값|하나만|한번만|한개만|최종|이전.{0,5}(?:빼|지우|버리|빼고|없애|무시)/
const every =
  /매번|때마다|건마다|건건이|하나도빠짐없이|누적|모두더|전부더|그대로더|그때그때|새로추가|중복|빠짐없이|다포함|거듭|별개|전부반영/
const capped =
  /상한|한도|제한|최대한|최대\d|까지만|까지[는가-힣]{0,3}(?:인정|계산|반영)|잘라|넘는부분|초과분|더크면|넘어도|이상이어도|넘으면\d|넘지않게|넘길수없/
const strict =
  /초과|미만|넘[은는긴겨어고을]|보다(?:더)?(?:큰|높|많|무겁|길|긴|작|적|낮|짧|이르|일찍|빠르)|전까지만|전날|보다앞|기준일전|지난것|지났|더나가|일찍|빠른|뒤인/
const inclusive =
  /이상|이하|포함|같[아거은]|같으면|부터|까지|당일|이르[면렀]|도달|맞[아춰]|딱|또는같|빠르거나|넘지않|적어도|채운|최소|넘기거나/
const lower = /이하|미만|보다(?:더)?(?:적|작|가볍|낮|짧)|밑|넘지않|이르지|못미/
const before =
  /합(?:계|산|치|쳐|을)|누계|누적|총[점합액계량]|합한|더한|더하고|더해서|모은|묶은|모두더|합이/
const events =
  /건당|한건|각건|매건|한번에|회당|건별|매회|하나하나|기록당|각기록|개별|매번|한항목|하나씩|각각|입력마다|기록마다|회마다|경우만|기록만/
const gross =
  /빼지|빼면안|제외하지|차감하지|차감없이|포함|그대로|제하지|그사이전부|쉬어도|통째|전부세/
const breaks =
  /휴식|휴게|쉬[었는고어지]|쉰|중간|공백|쉬는|쉬던|멈춘|쉬었다|정지|제외|차감|빼[고줘야서]|빼면/
const minimum =
  /최소|최저|가장(?:적|낮|작|가볍|짧|느|싼)|제일(?:적|낮|작|가볍|짧|느|싼)|꼴찌|하위|맨아래|가장덜/
const maximum =
  /최대|최다|최고|가장(?:많|높|큰|긴|무겁|길)|제일(?:많|높|큰|긴|무겁|길)|우승|선두|일등|1등|수위/
const rank =
  /동점|공동|우승|선두|꼴찌|1등|일등|누구|누가|어느[가-힣]{0,8}(?:가|이)|모든이름|이름(?:을|만|도)?(?:다|전부|모두)|이름들을/
const add =
  /합계|합산|더[해하한한했]|다더|합쳐|합한|총(?:합|점|금|액|량|계|시간|거리|무게|수량)|누[계적]|모두얼마|합이|합을|총얼마|얼마나/
const count =
  /몇(?:번|개|건|명|사람|팀|회|줄|가지)|횟수|건수|갯수|개수|세[어줘고]|몇인지|기록수|사람수|이름수|항목수|수를알|얼마나많|총몇|몇줄/
const mean = /평균|평점|일평균|한(?:건|번)당얼마/
const deadline =
  /기준[으일날날짜시점]|정한날|선택한날|입력한날|지정한날|조회일|오늘|그날|특정날|마감|기한|기준으로/
const dates = /날짜|일자|기한|기일|마감|만료|기준일|종료일|예정일|기한|시작일|날을/
const starts =
  /시작|출발|출근|들어[가간온오]|입장|도착|탑승|문열|착수|입실|켜는|잠든|취침|첫시각|착용|열고|체크인/
const stops =
  /종료|끝[낸난나내인날시]|퇴근|도착|나[온간간올와갈]|퇴장|마친|마치는|마감|퇴실|꺼진|기상|일어난|체크아웃|중단/
const duration = /자정|밤[을이]|이튿날|익일|새벽|날이바뀌|다음날|다음날로|시각|시점|시분/
const inaccessible =
  /알람|푸시|문자(?:로|를)|알림(?:을)?(?:보내|울려)|예약해|예약을?잡|계좌이체|자동결제|카톡|카카오톡|메일(?:로|을)|이메일|로그인|연동|동기화|웹에서|스크래핑|실시간(?:으로)?(?:불러|가져|조회|위치|검색|시세|업데이트|알려)|환율|gps|위치정보|스캔|블루투스|카메라|마이크|api로|인스타그램|유튜브|구글(?:시트|드라이브|캘린더)|자동(?:측정|조회|감지|인식)|신용카드|비밀번호|메시지를?보내|대신신청|주식시세|날씨(?:를|가|예보)|지도에|전화걸|방금온|내연락처|내통장|은행앱|실시간버스|데이터베이스|서버에|공유링크/

export function unsupported(text) {
  if (typeof text !== 'string' || !text.trim() || text.length > 360) return 'input'
  const s = text.normalize('NFC').toLowerCase().replace(/\s+/g, '')
  if (missingCapability(text) || mentionsMedication(s) || inaccessible.test(s)) return 'external'
  if (/[{};=\n]|^app\s/i.test(text)) return 'syntax'
  return null
}

const digits = { 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9 }
function parseKorean(token) {
  if (!token.includes('십')) return digits[token]
  const [a, b] = token.split('십')
  return (digits[a] ?? 1) * 10 + (digits[b] ?? 0)
}
export function normalize(text) {
  const q = text
    .normalize('NFC')
    .toLowerCase()
    .replace(/(?<=\d),(?=\d{3}\b)/g, '')
    .replace(
      /[일이삼사오육칠팔구]?십[일이삼사오육칠팔구]?(?=\s*(?:원|점|분|초|명|개|키로|킬로|그[램람]|미터|장|회|이상|이하|초과|미만|부터|까지|넘))/g,
      parseKorean
    )
    .replace(
      /(\d+)\s*(만|천|백)\s*원/g,
      (_, n, u) => String(Number(n) * { 만: 10000, 천: 1000, 백: 100 }[u]) + '원'
    )
  const compact = q.replace(/[^가-힣a-z0-9.<>]/g, '').replace(/\.(?!\d)/g, '')
  const s = compact.replace(
    /(?:평균|합계|최댓?값|최솟?값|건수)(?:이|가|은|는)?(?:말고|대신|빼고|아니라|없이)/g,
    ''
  )
  return { q, s }
}

function unitFor(s) {
  // Prefer the explicit subject before the number to a unit suffix.
  const explicit = s.replace(/\d+(\.\d+)?[원점분장개명회g]|얼마나/g, '')
  return (
    unitWords.find(([, r]) => r.test(explicit))?.[0] ??
    unitWords.find(([, r]) => r.test(s))?.[0] ??
    null
  )
}
function last(text, re) {
  return Array.from(text.matchAll(new RegExp(re.source, 'g'))).at(-1)?.index ?? -1
}
function metricSet(s, ranked, limited) {
  const labels = []
  if (mean.test(s)) labels.push('mean')
  if (count.test(s) && !/수량|몇개씩|개수(?:를|는|가)?(?:적|기록|입력)/.test(s))
    labels.push('count')
  if (add.test(s)) labels.push('sum')
  if (!limited && !ranked) {
    if (maximum.test(s) || /최댓값|큰값|많은값|최장/.test(s)) labels.push('high')
    if (minimum.test(s) || /최솟값|작은값|적은값|최단/.test(s)) labels.push('low')
  }
  return labels
}
function pos(s, re) {
  return Math.max(0, s.search(re))
}
// The original option is retained to reproduce the first-pass archive.
// Contract mode repairs the *available arguments* before any model ranking.
export function scan(text, contract = false) {
  if (unsupported(text)) return null
  const { s, q } = normalize(text)
  if (!/[가-힣]/.test(s) || /(?:마이너스|-\s*)\d/.test(q)) return null
  const refs = Array.from(s.matchAll(/\d+(?:\.\d+)?/g))
  const date = dates.test(s) && deadline.test(s) && !/(?:출발|도착|하루에|일수|며칠|차이)/.test(s)
  const clock =
    !date &&
    ((starts.test(s) && stops.test(s)) || (duration.test(s) && /분|시간|휴[게식]|쉰|걸리/.test(s)))
  let unit = clock ? '시간' : unitFor(s)
  const explicit = /이름|성명|닉네임|명칭|제목|고유번호|항목|카테고리|키값|식별자|코드/.test(s)
  if (contract && !clock && !date) {
    if (!unit && /(?:원|달러|유로)(?:단위|화로)|총액|금전|단가|판매가|가격/.test(s)) unit = '금액'
    if (
      !unit &&
      /(?:개|마리|마릿|머릿|명|권|장|상자|대|봉지|병|건|회|쪽|팀|사람)수|(?:몇|총몇)(?:장|마리|권|대|쪽|병|인분)/.test(
        s
      )
    )
      unit = '수량'
  }
  const names = contract ? explicit || named.test(s.replace(/몇개인/g, '몇개')) : named.test(s)
  const groupCue = group.test(s) && (!contract || !clock || explicit)
  const ranking =
    !date &&
    (rank.test(s) ||
      (contract &&
        /동률|같은기록|기록이같|(?:가장|제일).{0,16}(?:의이름|이름을|이름만)/.test(s))) &&
    (maximum.test(s) || minimum.test(s) || /동점|선두|꼴찌/.test(s))
  const values = refs.filter((m) => !/^등/.test(s.slice(m.index + m[0].length)))
  if (values.length > 1 || (date && values.length)) return null
  const threshold = values.length ? Number(values[0][0]) : null
  if (threshold > 1e10 || threshold < 0) return null
  const hasBound = threshold != null || date
  const capHint = !date && threshold != null && capped.test(s)
  const metrics = metricSet(s, ranking, capHint)
  const tally = !unit && !clock && !date && count.test(s) && names && !hasBound
  if (!date && !clock && !tally) {
    const recording = contract && /적을|적으|남길|남기|남겨|모으|매일|어제|다시적|적습/.test(s)
    if (!unit || (!context.test(s) && !recording && !hasBound && !metrics.length && !ranking))
      return null
    if (
      !metrics.length &&
      !hasBound &&
      !ranking &&
      !recording &&
      !/(?:적어|기록|입력|저장|장부|모아|쌓)/.test(s)
    )
      return null
  }
  if (
    hasBound &&
    !date &&
    !capHint &&
    !strict.test(s) &&
    !inclusive.test(s) &&
    !lower.test(s) &&
    !(contract && /보다(?:멀|가까|오래|늦|일찍|적게|짧게|크게|작게|더)/.test(s)) &&
    !/[<>]/.test(s)
  )
    return null
  const kind = date ? 'date' : clock ? 'duration' : tally ? 'tally' : 'number'
  const afterDate =
    /(기준일|선택한날|정한날|오늘)(?:보다|의|을)?(?:뒤|이후|다음)|앞으로|나중인|이후인/.test(s)
  const below = date ? !afterDate : !capHint && (lower.test(s) || s.includes('<'))
  const namedField = names || groupCue || ranking || date
  const hasRank = maximum.test(s) || minimum.test(s)
  const totalCue = together.test(s)
  const postCount =
    count.test(s) && /(몇명|사람수|대상수|몇팀|몇그룹|항목수|이름수|경우의수)/.test(s)
  const postMean =
    mean.test(s) && /(합계|총액|합산|합한|총점).*(?:들의?|의|모아서|골라|대상).*평균/.test(s)
  const outer = date
    ? count.test(s)
      ? 'count'
      : null
    : groupCue && hasBound && !capHint && add.test(s)
      ? postCount
        ? 'count'
        : postMean
          ? 'mean'
          : null
      : null
  const facts = {
    kind,
    unit: date ? null : unit,
    named: contract ? explicit || date || ranking || tally : namedField,
    threshold,
    below,
    ranking,
    outer,
  }
  const choices = []
  function cue(role, pick, strength, location) {
    choices.push({ role, pick, strength, anchor: Math.max(0, location) })
  }
  if (clock) {
    const net = breaks.test(s) && !gross.test(s)
    cue('measure', net ? 'net' : 'gross', gross.test(s) ? 3 : net ? 1.8 : 0.8, pos(s, breaks))
  }
  if (namedField && !date && (!contract || !clock || explicit)) {
    const latest =
      replaced.test(s) &&
      !/(수정할수|수정도|수정가능|바꿀수|고칠수|마지막에|최근순|최근부터|마지막으로합|한번만더)/.test(
        s
      )
    const replace =
      latest &&
      (!every.test(s) || last(s, replaced) > last(s, every) || /최신|마지막값|덮어/.test(s))
    cue(
      'identity',
      replace ? 'replace' : 'event',
      replace ? 1.9 : every.test(s) ? 1.5 : 1,
      last(s, replace ? replaced : every)
    )
    const groupBy =
      ranking || !!outer || (groupCue && (!totalCue || last(s, group) > last(s, together)))
    cue(
      'partition',
      groupBy ? 'key' : 'global',
      ranking || outer ? 5 : groupCue || totalCue ? 1.6 : 0.7,
      last(s, groupBy ? group : together)
    )
  }
  if (hasBound) {
    const cut = values[0]?.index ?? pos(s, deadline)
    if (!date) cue('effect', capHint ? 'cap' : 'test', capHint ? 2.5 : 1.4, cut)
    if (!capHint) {
      const equal =
        inclusive.test(s) &&
        (!strict.test(s) ||
          last(s, inclusive) > last(s, strict) ||
          /같|당일|포함|까지|이상|이하/.test(s))
      const explicit = /(?:이상|이하|초과|미만|[<>])/.test(s)
      cue(
        'comparison',
        equal ? 'inclusive' : 'strict',
        explicit ? 4 : strict.test(s) || inclusive.test(s) ? 1.6 : 0.45,
        cut
      )
    }
    if (!date && (groupCue || names || capHint)) {
      const pre = s.slice(0, cut)
      const aggregateFirst =
        before.test(pre) && (!events.test(pre) || last(pre, before) > last(pre, events))
      const after =
        !!outer ||
        aggregateFirst ||
        /총합에|합계에|마지막에|다더한|모두합친|합친값|합계가|합이다|합이\d|총점이|합한결과|더하고나서/.test(
          s
        )
      cue(
        'attach',
        after ? 'reduced' : 'row',
        outer ? 4 : after ? 1.55 : events.test(s) ? 1.35 : 0.55,
        cut
      )
    }
  }
  if (!date && !tally) {
    const primary = outer
      ? 'sum'
      : ranking
        ? mean.test(s)
          ? 'mean'
          : metrics.includes('count') && !add.test(s)
            ? 'count'
            : 'sum'
        : (metrics[0] ?? 'sum')
    cue(
      'reducer',
      primary,
      outer ? 5 : metrics.length ? 1.75 : 1,
      Math.max(last(s, mean), last(s, add), last(s, count), hasRank ? last(s, maximum) : -1)
    )
    if (
      !ranking &&
      !outer &&
      !hasBound &&
      metrics.length === 2 &&
      /(?:평균|합계|최댓값|최솟값|건수)(?:과|와|도|하고|이랑|랑|그리고|및)/.test(s)
    )
      facts.secondary = metrics[1]
  }
  if (ranking)
    cue(
      'extreme',
      minimum.test(s) ? 'bottom' : 'top',
      hasRank ? 2 : 0.5,
      Math.max(last(s, minimum), last(s, maximum))
    )
  return { facts, choices, normalized: s }
}

export function blocked(text) {
  if (typeof text !== 'string') return false
  if (unsupported(text) === 'external') return true
  // Current capabilities end at the local interpreter. An operation that
  // needs another account, an outbound delivery or a remote change is vital.
  const s = text.replace(/\s+/g, '')
  if (
    /(?:온라인|다른서비스|채널|서버|단체방|링크를|사이트|외부|동료|공유문서|휴대폰으로|배송지|지도에).*(?:보내|게시|전달|공유|올려|접수|등록|바로|실시간|자동|저장|수정|변경|갱신)/.test(
      s
    )
  )
    return true
  return false
}
export function readContract(text) {
  return blocked(text) ? null : scan(text, true)
}
