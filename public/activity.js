// Stable Korean intent evidence for a single activity. Derive the record
// schema from roles rather than from its title. During speech the activity
// or venue can change spelling without changing the stored observations.
import { quantities } from './ground.js'
import { collection, series } from './records.js'

function roles(s) {
  const recurring = /매번|매일|매주|매회|매달|매년|매시간|마다|항상|늘같|번갈|날별/.test(s)
  const alternate = /다른|다르게|바꿔|바뀌|번갈|돌아가|돌려|겹치지|중복없이|같은.{1,8}않/.test(s)
  const partners = /짝꿍|짝[을이과지매]|파트너|대진|상대(?:를|와|랑|가|방)/.test(s)
  const together = /(?:사람|친구|회원|팀원|학생|동료|참가자|멤버|분)(?:과|와|랑|이랑|하고)/.test(s)
  if (
    (partners && (alternate || recurring || /지어|지으|맺|정하|정해|매칭/.test(s))) ||
    (recurring && alternate && together && !/당번|담당|순번|추첨|투표/.test(s))
  )
    return ['name', 'pair']

  const duty = /당번|담당|역할|순번|차례|교대|(?:할|맡을|도울|가는|하는|나갈|보낼|갈)사람/.test(s)
  if (
    duty &&
    !/차례로|소요|시간까지|몇분|몇초|각각의|비용|가격/.test(s) &&
    /공평|공정|번갈|돌아가|차례|순서|돌려|돌리|순환/.test(s) &&
    !/랜덤|무작위|뽑기|추첨|투표/.test(s)
  )
    return ['name', 'rotate']

  // Money loans and aggregate comparisons need other field shapes.
  if (
    /빌려|빌린|빌렸|대여|반납/.test(s) &&
    /누가|누구|빌려(?:가|갔|준|간|줬|주|온|왔)|반납/.test(s) &&
    !/빌려(?:줄까|줄수|줘)|돈|대출|대금|이자|원금|상환|월세|기간|날짜|언제|금리|카드값/.test(s)
  )
    return ['name', 'detail', 'open']
  if (/투표|다수결/.test(s) && !/득표율|참여율|비율|익명|차이|몇표/.test(s))
    return ['name', 'votes']

  // When tracking a race time, a smaller observation is an improvement.
  // Make the same-distance assumption visible when inferring this unit.
  const timed = /달리기|달리는|달리고|러닝|런닝|조깅|마라톤|수영|경주/.test(s)
  if (
    timed &&
    (recurring || /기록|단축|나아지|나아졌|향상|빨라|추세|변화/.test(s)) &&
    !/거리(?!달리기)|몇번|몇회|횟수|회당|칼로리|걸음|몇바퀴|목표|비교|평균속|속도|몸무게|심박|수영장|몇초|초단위|선수별|수업|여부|목록|일정|스케줄|명단|준비물/.test(
      s
    )
  )
    return ['amount', 'trend', 'duration', 'lower']

  const count =
    /몇(?:개|장|봉지|병|권|묶음|상자|통|자루|팩|대|벌|켤레)|재고량|수량|재고(?:를|가|의|는)?(?:관리|기록|확인|파악|현황|체크|정리)/.test(
      s
    )
  const remaining = /남아|남았|남은|남는|잔여|남을|남지|보유|재고/.test(s)
  if (
    (count || (/재고/.test(s) && /남아|남았|남은/.test(s))) &&
    remaining &&
    /재고|입고|출고|창고|보관|소모품|매장|진열|가게|매점|비품|상품|물품|물건|비축|판매점/.test(s) &&
    !/만들|필요|나누|나눠|포장하|최대|최소|팔면|쓰면|사용하면|빼면|보충하|팔아야|계산|예약|좌석|마감일/.test(
      s
    )
  )
    return ['amount', 'balance', 'debit', 'floor']
  return null
}

export function inferActivity(text) {
  if (typeof text !== 'string' || text.length > 320 || !/[가-힣]/.test(text)) return null
  const s = text.replace(/[\s,.!?。]/g, '')
  // Route quantitative constraints, grouping, sorting and competing
  // accounting intents to the existing specialized planners.
  if (
    /\d|금액|비용|매출|가격|정산|배분|분배|얼마|어디가|어느|가장|제일|순위|별로|별평균|평균이높|비교|득표차|많이|적게|하지마|필요없|대신|말고|취소/.test(
      s
    )
  )
    return null
  const features = roles(s)
  if (!features || quantities(text).length) return null
  const flags = new Set(['write', ...features])
  const options = { text, ko: true, numbers: [], bindings: new Set(), equations: new Map(), flags }
  const lines = flags.has('name') ? collection(options) : series(options)
  if (!lines) return null
  if (flags.has('duration')) lines.unshift('section 같은 거리에서 걸린 시간을 분 단위로 기록하세요')
  return { options, lines, confidence: 0.9 }
}
