import { normalize } from '../relations/scan.js'
// Lexical features are shared across domains, not names or whole prompts.
// Multi-hot attributes may conflict. Each component learns separate weights.
const group =
  /(?:[가-힣]별(?!명)|끼리|각각|따로따로|하나씩나눠|한줄씩|그룹|따로보고|따로알|별로|별(합|로|평균|집계|누적)|각[가-힣]{1,7}(?:의|에|마다|가|은|는)|[가-힣]별$)/
const label = /이름|명칭|별명|항목|제목|코드|닉네임|번호|누가|어느|종류|상호|분류|사람|누구/
const total =
  /총[액계합량점수비번시몇얼]|누적|합[계쳐친산하해]|더[한해하]|모두|전부|총얼마|모아서|이제까지|지금까지|통틀|전체/
const average = /평균|한번에보통|회당|한번당|한건당|보통얼마|보통몇|한번에얼마|하루당|한번에몇/
const max =
  /최[고대장다상]|가장[가-힣]{0,7}(?:높|많|긴|크|큰|오래|느|비싼|길|무거)|제일[가-힣]{0,7}(?:많|높|큰|비싼|긴|오래|크|길|무거)|베스트|가장잘|제일잘|높았|많았|최댓/
const min =
  /최[저단소하]|가장[가-힣]{0,7}(?:낮|적|싼|가벼|짧|작|빠|덜)|제일[가-힣]{0,7}(?:낮|적|싼|가벼|짧|작|빠|덜)|가성비|적었|저렴|최솟/
const count =
  /횟수|건수|몇(?:건|번|개인지|명이|명이야|명인|명이나|명씩|회|차례|팀|날|곳|종류|개나)|몇개나|세[어고줘]|세고싶|몇개야|개수를|며칠이나|갯수|세려|얼마나자주|빈도|카운트|인원수|건인지/
const list =
  /목록|명단|이름만|이름을|누구|뭐가|어떤[가-힣]{1,8}인지|제목[들만]|뭐였|찾고|찾아|골라|뽑아|추려|모아서보|한눈에보/
const distinct = /중복|한번씩만|서로다른|처음본|한번만|겹치|겹친|하나씩만|종류만/
const replace =
  /최신|최근|마지막|바[꾼뀌꿔]|덮어|교체|수정|고쳐|갱신|고칠|업데이트|새로쓴|새값|최종|대체|한건만|하나만/
const every =
  /할때마다|매번|여러번|매회|매일|그때그때|그대로쌓|올때마다|등록할때|하나씩|누적|매주|매일/
const yesno = /여부|체크|표시|는지|았는지|인지[도를와,적]|했나|됐나|유무|맞나|여부|했을때/
const negative =
  /미[납결완처수확발반정제지참달]|않|못|안[한된냈했받들갔준나온끝되]|빼고|제외|아닌|없는|없었던|안한|아직|빠진|제하고|아니|안들어|안낸/
const only =
  /만[세합더골보남표알모추따집계]|인것|인경우|했던|한거|라면|일때만|경우만|사람만|항목만|된것|된건|친것/
const sub =
  /차이|빼[고서면준기]|뺀|뺄|차감|수익|이익|손익|순[액익수]|마진|잔여|잔액|남는|남은|나머지|재고|얼마남|쓴돈|지출|비용|원가|실제[로는]|모자란|차액|초과분|부족분|남았|손해/
const add =
  /두[가-힣]{0,7}(?:합|더)|둘[을다]|더한|합[친산]|과[가-힣]+를더|까지더|더해서|같이더|합쳐/
const mul =
  /단가|개당|한개에|곱|하나에|판매가|시급|수량.{0,6}가격|가격.{0,6}수량|개수.{0,6}가격|가격.{0,6}개수|매출액|개값|한장에|한권에|킬로당|시간당요금/
const div =
  /나눈|나누|나눠|나눌|비율|배율|배인지|당평균|한사람당|인당|1인당|단위당|연비|속도|균등|공평|몇배/
const floor =
  /0으로|0원|음수|안되면0|넘는만큼|넘긴만큼|초과한|초과분|모자란|부족분|양수|더쓴|넘어간|마이너스면/
const measure =
  /금액|값|무게|시간|길이|몸무게|얼마|돈|비용|원씩|원으로|지출|수입|점수|득점|수치|단가|납부액|거래액|실적|매출|입금|수량|개수|인원|거리|온도|습도|분량|초단위|기록값|가격|사용량|양을|숫자/
const up = /넘[는은긴어으기고겼]|초과|보다[가-힣]{0,3}(?:큰|높|크|많|긴|무거)|웃도|초과/
const down =
  /미만|안되|못미|덜|보다[가-힣]{0,3}(?:작|적|낮|짧|가벼)|밑[인으만]|이하|넘지않|이내|아래/
const ge = /이상|부터|적어도|포함해|같거나|딱[0-9]+도|넘거나|채운|도달|넘으면포함/
const le = /이하|넘지않|이내|까지[는만]|까지포함|같거나작|같거나적/
const thresh =
  /\d+(?:\.\d+)?(?:만|천|백)?[가-힣a-z%]{0,6}(?:이상|이하|초과|미만|부터|까지|넘|보다|이내|못미|안되|밑|아래)/
const pair = /와|이랑|하고|랑|각각|두개|둘다|과[가-힣]{1,6}[을를]|[가-힣]과[가-힣]/
const scope = /전체|총[합액]|한데|통틀|구분없이|전부합|모든|다합쳐|몽땅/
const marker = /마다|각자|각각|각기|매장|사람당|나눠서|따로|한명당/
const common = [
  group,
  label,
  replace,
  every,
  total,
  average,
  max,
  min,
  count,
  list,
  distinct,
  yesno,
  negative,
  only,
  sub,
  add,
  mul,
  div,
  floor,
  measure,
  up,
  down,
  ge,
  le,
  thresh,
  pair,
  scope,
  marker,
]
const byAxis = {
  key: [group, label, replace, list, distinct, scope, marker],
  numbers: [measure, sub, mul, div, floor, thresh, list, count, distinct, yesno, pair, total],
  flag: [yesno, negative, only, thresh],
  write: [replace, every, distinct],
  group: [group, marker, scope, list, distinct],
  map: [sub, add, mul, div, floor, pair],
  filter: [yesno, negative, only, thresh, up, down, ge, le],
  reduce: [total, average, max, min, count, list, distinct, measure],
}
export const buckets = 2048
export const cols = buckets + common.length + 2
export const routes = Object.fromEntries(
  Object.entries(byAxis).map(([k, list]) => [k, list.map((r) => buckets + common.indexOf(r))])
)
export function signals(text) {
  const { q } = normalize(text)
  const s = q.replace(/[^\p{L}\d%.]/gu, '').replace(/\.(?!\d)/g, '')
  const grams = new Set()
  const t = '^' + s.replace(/\d+(\.\d+)?/g, '#') + '$'
  for (let i = 0; i < t.length; i++) {
    let h = 2166136261
    for (let j = i; j < Math.min(t.length, i + 4); j++) {
      h = Math.imul(h ^ t.charCodeAt(j), 16777619)
      if (j > i) grams.add((h ^ (h >>> 16)) & (buckets - 1))
    }
  }
  const cues = common.flatMap((r, i) => (r.test(s) ? [buckets + i] : []))
  const nums = [...s.matchAll(/\d+(?:\.\d+)?/g)]
  const comparison = nums.find((m) =>
    thresh.test(s.slice(m.index, m.index + m[0].length + 9).split(/(?<!^)(?<!\d)(?=\d)/)[0])
  )
  const number = comparison || nums.at(-1)
  if (number) cues.push(cols - 2)
  if (
    /(?:^|\s)(?:각\s+)?(?!때|회|건|한|일|매|주|날|번|할|줄|개|기록|매일|경기|판|시간|그때|입력|달)[가-힣a-z]{1,7}(?:마다|별)/.test(
      q
    )
  )
    cues.push(cols - 1)
  return { s, q, grams: [...grams], cues, limit: number ? Number(number[0]) : 0 }
}
export function names({ q, s }, plan) {
  const skip =
    /^(?:입력|그때|할때|기록|건|때|한번|한|날|매일|하루|일|매|달|주|분|번|회|판|장|줄|개|어느|몇|숫자|매번|각|각각|이|가|나|새로운|새|매회|다른|금액)$/
  const keyed = [...q.matchAll(/(?:^|[\s,])([가-힣]{1,9}?)(?:별|마다|끼리|명칭|이름|제목)/gu)]
    .map((m) => m[1])
    .find((v) => !skip.test(v) && !v.endsWith('때'))
  const tag =
    keyed ||
    q.match(/(?:같은|각|어느)\s+([가-힣]{1,7}?)(?:을|를|이|가|은|는|의|에)?(?=\s|[,.]|$)/)?.[1] ||
    s.match(/제목|품목|품명|사람|분류|항목|선수|학생|카테고리|팀|지점|장소|날짜|이름|종류/)?.[0] ||
    '이름'
  const words = [
    ...q.matchAll(
      /판매가|가격|단가|수량|개수|장수|거리|기간|비용|가로|세로|매출|원가|지출|수입|입고|출고|길이|시간|분량|무게|점수|금액|인원|몸무게|듣기|읽기|실제|목표|예상|온도|습도|측정값|속도|주문액|수수료|사용량|면적|요금|결제액|기록값|걸린\s*초|초\s*단위/g
    ),
  ].map((m) => m[0].replace(/\s/g, ''))
  const clean = [...new Set(words)].filter((w) => w !== tag)
  const nums =
    plan.map === 'sub' || plan.map === 'positiveDiff'
      ? ['기준값', '뺄값']
      : plan.map === 'mul'
        ? ['단가', '수량']
        : plan.map === 'div'
          ? ['분자', '분모']
          : ['수치', '두번째값']
  if (plan.numbers === '1') nums[0] = clean[0] || '수치'
  else if (clean.length >= 2 && plan.map !== 'div' && plan.map !== 'positiveDiff') {
    if (plan.map === 'sub' && /원가|비용|지출|출고|수수료/.test(clean[0])) clean.reverse()
    nums.splice(0, 2, ...clean.slice(0, 2))
  }
  const flag =
    q.match(/([가-힣]{1,7}?)\s*여부/)?.[1] ||
    s.match(
      /완료|반납|승인|입금|결제|참석|출석|납부|정산|수령|할인|발송|합격|사용|지급|취소|성공|제출/
    )?.[0] ||
    '해당'
  return { key: tag, nums, flag: flag + '여부' }
}
