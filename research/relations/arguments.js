// Optional shared composition layer, applied to every competing selector.
// Input spans are recognized by rules. No domain dispatch by goal or ID.
import { blocked, normalize, scan, unsupported } from './scan.js'

const repeated =
  /기록|남기|남길|남겨|적[어고을으]|입력|누적|쌓|등록|마다|매번|모아|별로|장부|내역|집계/
const metric =
  /합계|합산|총합|총액|총량|총점|더한|더하|누계|누적|합친|합해|합이|더해서|합을|다더|합쳐/
const participants = /이름|성명|명칭|팀|사람|개인|참가|회원|참여|키값|코드|항목|분류|종류|구분|각자/
const unitCount =
  /마릿?수|쪽수|개수|장수|대수|병수|권수|횟수|인원|몇개|몇잔|수량|총몇(?:분|초|시간|장|쪽|개|권|번|마리|잔|병)/
const listed = /이름|제목|성명|명칭|품목|코드|담당자|항목|종류|분류|닉네임/
const oneIdentity =
  /(?:한(?:명|사람|개)당?|사람마다|각자|인당|1인당?|한명에|한사람에).{0,9}(?:한|하나|1)(?:개|곳|가지|표|번|명|팀|장|칸|만)|옮기|바꿔|바꾸|최종|다시선택|재선택|취소하고/
const categorical =
  /선택|고른|고르|골랐|투표|뽑[은아을]|지지|득표|한표|희망|고를|신청한|정한곳|배정/
const frequency =
  /많|인기|받은|적은|최다|최소|공동|전부|동률|동점|모두|얼마나|몇명|별[로인]?|횟수|건수|집계|표수|득표/
const countPeople =
  /몇(?:명|팀|사람|곳|가지|개|그룹|개사)|(?:대상|인원|참가자|그룹|팀|업체|항목|사람|이름|종류|분류|부서|집단|조)의?수|개수(?:를|가|만)?(?:세|계산)/
const earlier =
  /전날|이전|이르[거나면]|앞선|앞서|빠른|더빠|보다앞|먼저|미만|지나[간버]|그전|어제|일찍/
const lastValue =
  /덮어|교체|갱신|최근|최신|맨나중|제일나중|새기록만|이번것만|나중에.{0,12}만|마지막(?:에|으로|으로남긴)?[^.]{0,12}(?:만|값|기록|것)|끝에.{0,8}만|앞(?:의|선)?.{0,7}(?:버리|지우|대체|없애|무시)/
const group =
  /[가-힣]별|묶어|묶은|묶고|묶음|끼리|사람당|개인당|개인마다|팀마다|이름마다|같은[가-힣]{1,7}(?:끼리|으로묶|에속한)/
const indiv =
  /건마다|건당|때마다|건별|한번에|개별|각(?:각의)?(?:회|입력|건|기록)|회당|회마다|매번|번마다|입력마다|나눠서/
const beforeCap =
  /각자|인당|개인당|한명당|한사람당|명당|팀당|그룹당|한팀당|그룹마다|각팀|각사람|이름마다|합친뒤|합친다음|더한뒤|합계에|누적치|합산후|더한후|최종합/
const hardExternal =
  /지금(?:가격|위치|시세)|내(?:계좌|카드|메일함|앨범|갤러리|공유폴더|주소록)|연락처|연락을?돌|결제(?:해|를진행)|결제내역을?불러|입금해|송금|인증번호|택배사|티켓.{0,12}(?:예매|구매)|(?:주문|예약).{0,9}(?:대신하|넣어|발송|진행해|취소해|완료해)|(?:다른|여러|동시).{0,10}(?:기기|접속|컴퓨터|브라우저|공동편집)|지도(?:위|에서|를)|길찾기|실시간교통|달력에.{0,9}(?:추가|등록)|알림|알람|깨워|진동|종이울|전화해|푸시|백그라운드|푸쉬|구독해|자동.{0,9}(?:감시|불러|촬영|전송|발송|검색|가져오|가져와|수집|접속|잠금|갱신해)|(?:사진|카메라|음성|영수증|얼굴).{0,8}(?:찍|읽|인식|분석)|(?:카톡|슬랙|카카오|이메일|문자메시지|지메일|텔레그램|디스코드|앱으로|사이트에|친구들?에게|상대방에게).{0,14}(?:보내|발송|공유|공지|올리|전송|올려)|공공데이터|엑셀에서|파일을불러|근처.{0,7}(?:추천|찾아)|클라우드|스마트워치|와이파이|이어폰|qr코드|바코드|스마트홈|센서/

// Some incompatible requirements used to fall through as a single sum or
// date list. A partial response from that fallback would still look usable.
// Only decline combined obligations for which the local planner has no path.
export function unmet(text) {
  if (typeof text !== 'string' || /^(?:app\s|체크리스트[:：])|[{}=]/i.test(text.trim())) return ''
  const s = text.toLowerCase().replace(/\s+/g, '')
  if (blocked(text) || hardExternal.test(s))
    return '외부 연결이나 기기 접근이 필요한 작업은 이 실험판에서 실행할 수 없어요.'
  if (/평일|공휴일|주말/.test(s) && /만|제외|빼고|빼서|남은/.test(s))
    return '요일에 따라 달라지는 날짜 계산은 아직 지원하지 않아요.'
  if (
    /순번|차례|연속|건너뛰|자동으로다음|앞당겨/.test(s) &&
    /최장|유지|돌리|차례대로|대기|자동|건너뛰|연속으로|순환/.test(s)
  )
    return '순서를 기억하면서 자동으로 넘기는 규칙은 아직 지원하지 않아요.'
  if (/승점|승수|승패|득실|가중치|우선순위/.test(s) && /정렬|같으면|순위|차이|순서|앞이/.test(s))
    return '여러 기준으로 순서를 매기는 설계는 아직 지원하지 않아요.'
  if (
    /여러|모두|전부|겹치|각자|공통|가능|사람마다/.test(s) &&
    /겹치는시간|시간대|가능한날|못오는|참석하지|모일수|빠지는사람|참석못/.test(s)
  )
    return '여러 일정의 교집합이나 누락된 사람을 계산해야 하는 요청이에요.'
  if (
    /시각|몇시|시간|언제/.test(s) &&
    /거꾸로|역산|배차|첫차|몇시.{0,8}(?:나가|출발|일어나|시작해야)|(?:앞|빠른)순으로/.test(s)
  )
    return '시간표를 펼치거나 시작 시각을 역산하는 기능은 아직 지원하지 않아요.'
  if (
    /이틀|사흘|일주일|[하이사]루|\d+일/.test(s) &&
    /따로|구분|나눠|분리/.test(s) &&
    /기한|마감|날짜/.test(s)
  )
    return '여러 날짜 구간을 동시에 나누는 요청은 아직 지원하지 않아요.'
  if (/틀린|정답|맞힌|맞았|오답|맞히/.test(s) && /다시풀|연습|시험|틀린것만|퀴즈/.test(s))
    return '답을 대조하고 틀린 항목을 다시 출제하는 기능은 아직 지원하지 않아요.'
  if (
    /내림|올림|반올림|이어붙이지|최대한|최소한|채우면서|몇[가-힣]을?더/.test(s) &&
    /여백|얼마나남|나머지|몇개|남을지|남는(?:양|길이)|더필요|바둑판/.test(s)
  )
    return '정수 단위로 나눈 뒤 배치와 남는 양을 함께 계산해야 하는 요청이에요.'
  return ''
}
export function unavailable(text) {
  return Boolean(unmet(text))
}
const num = (name) => ['num', name]
function quantity(s) {
  if (/단가|개당가격|한개가격|판매가/.test(s) && /수량|몇개|개수|갯수|개씩|수효/.test(s))
    return {
      unit: '금액',
      expression: ['mul', num('단가'), num('수량')],
      description: '단가 × 수량',
    }
  if (/수입|들어온돈|입금/.test(s) && /지출|나간돈|출금/.test(s))
    return {
      unit: '순금액',
      expression: ['sub', num('수입'), num('지출')],
      description: '수입 − 지출',
    }
  if (/입고|들어온수량|받은수량/.test(s) && /출고|나간수량|쓴수량/.test(s))
    return {
      unit: '순수량',
      expression: ['sub', num('입고'), num('출고')],
      description: '입고 − 출고',
    }
  if (
    /시작일|출발일|첫날|시작날짜/.test(s) &&
    /종료일|도착일|마지막날|끝날짜/.test(s) &&
    /며칠|일수|기간|차이/.test(s)
  ) {
    const diff = ['sub', ['day', ['date', '종료일']], ['day', ['date', '시작일']]]
    const both = /(?:첫날|양끝|시작일|양쪽|두날).{0,8}(?:포함|까지세|다세)/.test(s)
    return {
      unit: '일수',
      expression: both ? ['add', diff, 1] : diff,
      description: both ? '시작일과 종료일 포함' : '종료일 − 시작일',
    }
  }
  if (/가로|너비/.test(s) && /세로|높이/.test(s) && /넓이|면적/.test(s))
    return {
      unit: '넓이',
      expression: ['mul', num('가로'), num('세로')],
      description: '가로 × 세로',
    }
  return null
}

function target(s) {
  const progress = /진행률|달성률|진척률|몇퍼센트|달성비율/.test(s)
  const remaining = /남(?:은|았|는|니|게|아)|잔액|잔량|부족|더필요|더해야|더모아|얼마더/.test(s)
  const budget =
    /예산|한도|초기(?:액|금|잔액)|시작(?:할때의?|금액)|처음(?:에)?(?:넣|있|준)|(?:돈|금액).{0,12}나눠/.test(
      s
    )
  if (!(progress || remaining) || !(budget || /목표|필요한양|정원/.test(s))) return null
  const nums = [...s.matchAll(/\d+(?:\.\d+)?/g)]
  if (nums.length > 1 || Number(nums[0]?.[0]) > 1e10 || /이상|초과|미만|이하/.test(s)) return null
  return { name: budget ? '예산' : '목표', initial: Number(nums[0]?.[0] ?? 0), remaining, progress }
}

function refine(analysis) {
  const byRole = new Map(analysis.choices.map((c) => [c.role, c]))
  const s = analysis.normalized
  function cue(role, pick, anchor, strength = 2.4) {
    const pos = anchor instanceof RegExp ? s.search(anchor) : Number(anchor ?? 0)
    const old = byRole.get(role)
    if (old?.pick === pick && old.strength >= strength) return
    const edge = { role, pick, anchor: Math.max(0, pos), strength }
    if (old) Object.assign(old, edge)
    else {
      analysis.choices.push(edge)
      byRole.set(role, edge)
    }
  }
  function sorted() {
    const order = [
      'measure',
      'identity',
      'partition',
      'effect',
      'comparison',
      'attach',
      'reducer',
      'extreme',
    ]
    analysis.choices.sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role))
    return analysis
  }
  return { cue, sorted, get: (role) => byRole.get(role)?.pick }
}
function category(s) {
  const single = oneIdentity.test(s)
  const least = /가장적|제일적|최소|꼴찌/.test(s)
  const rank = least || /공동|최다|가장|제일|동률|동점|가장많|일등|1등|가장인기/.test(s)
  const facts = {
    kind: 'tally',
    unit: null,
    named: true,
    ranking: rank,
    below: false,
    threshold: null,
  }
  if (single || participants.test(s)) {
    facts.category = '대상'
    facts.description = '이름은 기록한 사람 · 대상은 선택한 항목'
  } else facts.keyName = '대상'
  const a = { facts, choices: [], normalized: s }
  const { cue, sorted } = refine(a)
  cue('identity', single ? 'replace' : 'event', oneIdentity, single ? 2.5 : 1)
  cue('partition', 'key', categorical, 3)
  if (rank) cue('extreme', least ? 'bottom' : 'top', frequency, 2.5)
  return sorted()
}
// Return facts and alternative readings. Resolve the status of reference
// values first so a goal amount is never silently consumed as a predicate.
export function readRequest(text) {
  if (unsupported(text) || unavailable(text)) return null
  const { s: raw, q } = normalize(text)
  if (!raw || /(?:마이너스|-\s*)\d/.test(q)) return null
  if (
    categorical.test(raw) &&
    frequency.test(raw) &&
    !unitCount.test(raw) &&
    !/날짜|기준|시간|수량|점수|금액|무게|기간|날을|선택한날|인원수|비율|이상|이하|초과|미만/.test(
      raw
    )
  )
    return category(raw)
  // "한 번당" scopes a rate, it is not the numeric cutoff of a test.
  const cleaned = q.replace(
    /(?<!\d)1\s*(?=(?:인|건|번|명|팀|회|사람|게임|개)(?:당|마다|씩|에\s))/g,
    '한'
  )
  const s = normalize(cleaned).s
  const expression = repeated.test(s) ? quantity(s) : null
  const ref = repeated.test(s) ? target(s) : null
  const clock = /시각|시간|출근|퇴근|자정|휴게|쉬는|쉰|시작|종료/.test(s)
  const clockValue = clock && /시급|시간당(?:요금|금액|임금|단가|비용)/.test(s)
  const hasNames = listed.test(s)
  const groups =
    group.test(s.replace(/(?:개|구|분|건|회|기록|식|회차|차수|입력|사건)별/g, '')) ||
    /각자|한명당|인당|팀당|조당|종류마다|회원마다/.test(s)
  const datesAsKey = /(?:날짜|일자|날)별|하루별|하루치씩|일자마다|같은날끼리/.test(s)
  const perRow =
    /(?:건|개|기록|회차|회|입력|날짜)별로도|각(?:각|기록|건|입력).{0,9}(?:도보고|도보여|표시|도알려|표로)/.test(
      s
    )
  const overall =
    /전체(?:도|총|합|로|를|가|는|의|기록|시간|금액|양|잔액)|통틀|전부합쳐|모두합쳐|다합친|전부더해서/.test(
      s
    )
  const refInput = ref ? cleaned.replace(/[\d,.]+/g, '') : cleaned
  let a = scan(refInput, true)
  const shifted =
    /며칠(?:간격|마다|뒤)|간격|경과한날|주기|일뒤|일후|\d일마다/.test(s) &&
    /갱신|예정|다음|날짜|마지막|날을|기한/.test(s) &&
    /기준일|오늘|해당|도래/.test(s)
  const schedule = shifted ? s.match(/(\d+)일(?:뒤|마다|후|간격)/) : null
  if (shifted && (schedule || !/\d/.test(s)) && (hasNames || /(?:마다|각자).{0,12}간격/.test(s))) {
    const gap = schedule ? Number(schedule[1]) : num('간격일')
    if (typeof gap === 'number' && (!Number.isSafeInteger(gap) || gap > 36600 || !gap)) return null
    const due = /전날|미만|당일제외|당일은빼/.test(s) ? 'strict' : 'inclusive'
    a = {
      facts: {
        kind: 'date',
        unit: null,
        named: true,
        ranking: false,
        below: true,
        threshold: null,
        expression: ['shift', ['date', '기록일'], gap],
        description: '기록일 + ' + (schedule ? schedule[1] + '일' : '간격일'),
      },
      choices: [],
      normalized: s,
    }
    const { cue, sorted } = refine(a)
    if (/넘기|갱신버튼|다음차례|오늘로(?:변경|바꿔)|다시시작|눌러.{0,6}갱신/.test(s))
      a.facts.advance = true
    cue(
      'identity',
      a.facts.advance || /최근|마지막|최신|갱신|교체|다시/.test(s) ? 'replace' : 'event',
      lastValue
    )
    cue('comparison', due, /오늘|기준일/)
    return sorted()
  }
  if (expression) {
    if (!a || a.facts.kind !== 'number')
      a = scan('값 기록 ' + refInput.replace(/시작일|종료일|날짜|출발일|도착일/g, ''), true)
    if (!a && !/\d/.test(s))
      a = {
        facts: { kind: 'number', threshold: null, below: false, named: hasNames, ranking: false },
        choices: [],
      }
    if (!a || a.facts.kind !== 'number') return null
    Object.assign(a.facts, expression)
  }
  if (!a && !/\d/.test(s) && repeated.test(s) && unitCount.test(s))
    a = scan('수량 ' + refInput, true)
  if (!a && ref) a = scan((ref.name === '예산' ? '금액' : '값') + ' 기록 ' + refInput, true)
  const adjustable = /(기준|경계|정한|설정한)\s*(값|숫자|금액|점수|수치|선|치)/
  if (!expression && !ref && adjustable.test(s) && !/\d/.test(s)) {
    const candidate = scan(refInput.replace(adjustable, '$1$2 0'), true)
    if (candidate?.facts.threshold === 0) {
      a = candidate
      a.facts.dynamic = true
    }
  }
  if (!a) return null
  a.normalized = s
  const f = a.facts
  const { cue, sorted, get } = refine(a)
  if (f.kind === 'date') {
    const count =
      /건수|몇(?:건|개|명|곳|종|번)|개수|갯수|세[어고줘]|갯수|건인지|항목수|대상수|모두몇/.test(s)
    if (count) {
      f.outer = 'count'
      f.dateOnly = !hasNames
      f.named = hasNames
    }
    if (
      /당일.{0,5}(?:제외|빼|세지|포함하지)|전날|전까지만|그전까지|이전까지만|전인|보다(?:더)?(?:이르|빠르|앞)|기준일전(?!후)|그날.{0,4}제외/.test(
        s
      )
    )
      cue('comparison', 'strict', earlier, 3)
    else if (
      /당일|그날까지|그날도|기준일(?:과같|까지|포함)|같은날|같거나|이하|넘기지|이르거나|포함|해당일도/.test(
        s
      )
    )
      cue('comparison', 'inclusive', /당일|까지|같은|포함/, 3)
    else if (earlier.test(s)) cue('comparison', 'strict', earlier, 1.7)
    if (/기준일.{0,5}(?:뒤에|다음날|후인|늦은)|이후에|이후인/.test(s)) f.below = false
    if (hasNames && /덮어|교체|같은.{1,9}최신|최신.{0,8}하나만/.test(s))
      cue('identity', 'replace', lastValue)
    return sorted()
  }
  if (f.kind === 'duration') {
    const omit = /휴식|휴게|쉰|쉬었|쉬는|쉬던|중간|쉼|이탈/
    const include = /포함|그대로|합치|합쳐|더해서|제외하지|빼지|통째|전부세/
    const subtract = /제외|빼[고거서]|뺀|차감|제하|빼줘|빼면|빼야|덜어|실제|순수/
    const rest = s.search(omit)
    const close = rest < 0 ? s : s.slice(rest, rest + 25)
    if (
      omit.test(s) &&
      include.test(close) &&
      (!subtract.test(close) || /제외하지|빼지/.test(close))
    )
      cue('measure', 'gross', rest, 3)
    else if (omit.test(s) && subtract.test(s)) cue('measure', 'net', rest, 2.7)
    if (groups || (participants.test(s) && hasNames)) {
      f.named = true
      if (!get('identity')) cue('identity', 'event', 0, 1.2)
      if (groups) cue('partition', 'key', group, 2)
    }
    if (clockValue && !groups && f.threshold == null) f.rate = '시급'
  }
  if (datesAsKey && f.kind !== 'tally') {
    f.named = true
    f.keyName = '날짜'
    f.keyType = 'date'
    cue('partition', perRow && overall ? 'global' : 'key', group)
    cue('identity', 'event', /일자|날짜/)
  }
  if (perRow && (f.kind === 'duration' || f.expression) && f.threshold == null) f.perRow = true
  if (
    groups &&
    overall &&
    !perRow &&
    !f.outer &&
    !f.ranking &&
    f.threshold == null &&
    /(?:도|별로|별).{0,12}(?:전체도|전체합|전부합쳐|전체로|전체총)/.test(s)
  ) {
    f.overall = true
    cue('partition', 'key', group, 3)
  }
  if (ref && !f.ranking && f.kind === 'number' && f.threshold == null) {
    f.reference = ref
    if (groups && !f.expression) {
      f.named = true
      f.reference.perKey = true
      if (/옮기|옮겨|이동|넘겨주/.test(s)) f.reference.transfer = true
      f.description = '이름마다 ' + ref.name + ' 설정 후 기록 추가'
      cue('identity', 'event', 0)
      cue('partition', 'key', group)
    }
    cue('reducer', 'sum', metric, 3)
  }
  if (f.kind === 'tally') return sorted()
  // An explicit whole-population projection is strong evidence even
  // when the measurement noun separates the scope from its operator.
  if (
    !groups &&
    get('partition') &&
    !f.ranking &&
    !f.outer &&
    /전체|통틀어|모든기록|전부한데/.test(s)
  )
    cue('partition', 'global', /전체|통틀어|모든기록|전부한데/, 4)
  if (
    (f.named || participants.test(s)) &&
    lastValue.test(s) &&
    !/합산한?뒤마지막|마지막으로합|마지막에합|최신순|최근순|기존기록도/.test(s)
  ) {
    cue('identity', 'replace', lastValue)
  }
  // Resolve count of records separately from the amount inside a record.
  const countRows =
    /몇(?:건|번|회|줄|사람|명|팀|팀이나|회나)|횟수|건수|행수|기록수|몇개인지|개수를세|갯수를세|건인지/
  const sumWanted =
    metric.test(s) ||
    /총(?:무게|시간|수량|개수|거리|마리|마릿|얼마)|전체.{0,8}(?:무게|거리|돈|시간|수량)/.test(s)
  const byAmount = unitCount.test(s) && !countRows.test(s.replace(/입력한횟수|몇번씩/g, ''))
  const totalUnits =
    /총몇(?:분|초|시간|장|쪽|개|권|마리|잔|병|원|점|킬로)|(?:장|마리|개|병|권|인원|마릿|쪽|장)수(?:를|는|가)?(?:남|적|기록|입력)/
  if (!/평균|최댓?값|최솟?값|평점/.test(s) && !f.ranking && !f.outer) {
    if (
      (sumWanted && !countRows.test(s)) ||
      totalUnits.test(s) ||
      (byAmount && sumWanted) ||
      f.rate
    )
      cue('reducer', 'sum', metric, 2.5)
    else if (countRows.test(s) && !sumWanted) cue('reducer', 'count', countRows, 2.3)
  }
  const thresholded = f.threshold != null
  const extremes =
    /최댓?값|최고[치점]|최솟?값|최저[치점]|가장(?:큰|작은|높은|낮은|비싼|무거운|가벼운)|제일(?:큰|작은|낮은|높은)/
  const ranked =
    /최하위|가장(?:느리|짧|빠르|작|적|낮|높|길|크|많|잘)|제일(?:낮|적|작|높|크|많)|꼴찌|최고|최저|최소|최대/
  const bottom = /가장(?:작|적|낮|짧|빠르)|제일(?:작|적|낮|짧|빠르)|최하위|꼴찌|최저|최소/
  if (
    !f.ranking &&
    /동점|동률|공동|누가|누구|어느|같으면(?:모두|다)|여럿이면/.test(s) &&
    ranked.test(s) &&
    (groups || /평균|사람|이름/.test(s))
  ) {
    f.ranking = true
    f.named = true
    cue('extreme', bottom.test(s) ? 'bottom' : 'top', ranked)
    cue('partition', 'key', group, 5)
  }
  if (f.ranking && /평균|한번당|매회당/.test(s)) cue('reducer', 'mean', /평균|한번당|매회당/, 3)
  if (!f.ranking && !f.secondary && !thresholded && extremes.test(s) && !/평균/.test(s)) {
    cue('reducer', bottom.test(s) || /최솟?값/.test(s) ? 'low' : 'high', extremes, 2.5)
    if (get('identity') === 'replace') cue('partition', 'global', extremes, 2.5)
  }
  if (thresholded) {
    const at = s.search(/\d/)
    const grouped = groups || /묶|사람마다|팀마다|인당|별로/.test(s)
    const cap =
      /상한|한도|까지만|초과분|넘어도|최대\d|로잘라|제한|인정|많아도|깎|에서멈/.test(s) &&
      !/이상|이하|미만/.test(s.replace(/이상이어도/g, ''))
    const above = /넘[은는긴겨어었]|초과|보다(?:큰|크|많|높|긴)|웃도|많은|넘긴|넘긴것/
    const equal = /이상|이하|같거나|같아도|딱.{0,7}포함|부터|도달|적어도/
    const totalThenTest =
      grouped &&
      sumWanted &&
      !cap &&
      (/합(?:계|산|친|한|이|을)|누적|총점|총액|총량|더한|더해서/.test(s.slice(0, at)) ||
        /(?:합계|합산|누적|총점|총액|다더한값).*평균/.test(s))
    if (totalThenTest) {
      if (countPeople.test(s)) f.outer = 'count'
      else if (/평균|평균값|평균액/.test(s)) f.outer = 'mean'
    }
    if (f.outer) {
      f.named = true
      cue('effect', 'test', at, 5)
      cue('partition', 'key', group, 5)
      cue('attach', 'reduced', at, 5)
      cue('reducer', 'sum', metric, 5)
    }
    if (cap) {
      cue('effect', 'cap', at, 3)
      if (
        /건당|회당|개별|한번에|각(?:입력|건|기록)|기록마다|매번|입력마다|건별|때마다.{0,7}최대/.test(
          s
        ) &&
        !beforeCap.test(s)
      )
        cue('attach', 'row', indiv, 2.6)
      else if (
        beforeCap.test(s) ||
        /총(?:합|점|액|량).{0,6}(?:최대|상한|한도)|모두더한|다더한/.test(s)
      )
        cue('attach', 'reduced', beforeCap, 2.6)
      if (grouped && !get('partition')) cue('partition', 'key', group, 2.5)
    } else if (get('effect') !== 'cap') {
      if (above.test(s) && !equal.test(s)) cue('comparison', 'strict', above, 3)
      if (equal.test(s)) cue('comparison', 'inclusive', equal, 3)
    }
  }
  return sorted()
}
