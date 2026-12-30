// A partial, independent reading of the request. No model scores or proposed
// fields are inputs to this pass. Unsupported scope is explicit, never a pass.
import { normalize } from '../relations/scan.js'

const protectedOps =
  /상한|한도|까지만|최대\d|절[댓대]|오차|예상|예측|늦었|차이가|격차|편차|빨[랐리]|빠르든|늦든|무료|공짜|나머지|올림|내림|버림|묶음|씩묶|단위로올|나누어떨어|반올림|정수|절반|반값|퍼센트|[%률율]|비중|비례|선착순|초과분|사이|순위|순서대로정렬|동[점률]|꼴찌|일등|1등|1위|공동|상위|하위|정렬|높은순|낮은순|중앙값|연속|날짜|시각|자정|요일|첫날|끝날|기간|일자|지난주|이번주|일주일|지난달|이번달|며칠|몇시|몇월|오늘|어제|내일|달력|기한|마감|최근(?:\d|두|세|네|다섯)|분당요금|\d+[^\d]{0,3}씩모|한번도없|없으면0|없어도0|더내|가장.{0,15}(누구|어디|어느|사람|이름|제목|팀|선수)(?!마다|별)|누가|어느.{0,8}(제일|가장)|최고와최저|최대와최소|(?:\d+|[두세네]|다섯|여섯|일곱|여덟|아홉|열)(?:개|장|명|팀|건)씩|인원수?.{0,18}(?:명넘|명이상)|명넘.{0,18}(?:모두|총)몇명|최소몇|까지들어|다녀온날|같은날|한[번건]만\d|합(?:친|산한|한|하고|쳐서)(?:뒤|다음|나서)|합계에서.{0,14}합계|(?:날|경우|때|건)도?0(?:분|원|점)?으로|(?:[두세네]|다섯|여섯|일곱|여덟|아홉|열)(?:개|명|분|점|장|건|회)(?:넘|이상|부터|보다|미만|이하|초과)/
const actions =
  /입력|작성|기록|적[어으고는을]|등록|기입|남[기길겨]|쓸때|쌓|매번|마다|총몇|총액|합계|집계|평균|누적|몇번|횟수|모아서|확인|정리|장부|보여|알고싶|궁금/
const disabled =
  /알림|사진|푸시|전송|공유|연동|동기화|조회해|가져와|자동으로불러|카메라|위치추적|마이크|녹음|백그라운드|gps|채팅|파일|첨부/
const capture =
  /(?:이름|명칭|제목|번호|코드|닉네임|품목|항목|종류|분류|카테고리|사람|장소|지점|고객명|[가-힣]명(?:과|이랑|을|도))/
const mention =
  /(?:[가-힣]량|[가-힣]액|가[격로]|금액|키로|무게|길이|수치|값을|비용|거리|시간|점수|가격|온도|속도|횟수|인원|갯수|개수|사용료|요금|비용|[가-힣]수(?:를|와|랑)|[가-힣]비(?:를|와|랑))/
const latest = /최신|마지막|최근|새정보|교체|고쳐|덮어|갱신|바꿔|바뀐|새값/
const neverGroup =
  /^(?:할|올|볼|갈|기록|입력|측정|그때|매|매번|하루|건|판|건건|거래|때|시간|날|번|한번|회|건네|하나|작업할|한|입장|주문|매일|회차)$/

function limits(s) {
  const found = []
  for (const m of s.matchAll(
    /(-?\d+(?:\.\d+)?)(?:[a-z가-힣°℃]{0,5}?)(이상|이하|초과|미만|이내|넘지않|넘[어는으면긴게]|보다(?:더)?(?:많|높|크|작|적|낮)|못미)/g
  )) {
    const [, n, cue] = m
    const op = /이상/.test(cue)
      ? 'ge'
      : /이하|이내|넘지않/.test(cue)
        ? 'le'
        : /미만|못미|작|적|낮/.test(cue)
          ? 'lt'
          : 'gt'
    found.push({ op, n: Number(n) })
  }
  return found
}
function flagName(q, s) {
  const explicit = q.match(/([가-힣]{1,8}?)\s*여부/)
  if (explicit) return explicit[1]
  // A question about a quantity ("몇 … 했는지") is not a checkbox.
  if (/몇.{0,5}인지(?:적|표시|를기록)/.test(s)) return null
  const word = s.match(
    /(완료|결제|납부|참석|반납|성공|실패|확인|처리|발송|제출|배송|승인|입금|수령|취소|할인|불량|품절|출석|체크)(?:한것|한건|한사람|된|만|하지|하지않|하지못|안한|표시|체크|한경우|했는지|여부|한항목|안된)/
  )
  if (word && !/이상인|초과인|미만인|이하인/.test(s) && !/몇.{0,8}했는지|얼마.{0,8}했는지/.test(s))
    return word[1]
  if (/체크|유무|했는지(?:를)?(?:기록|적|표시)|인지(?:를)?(?:기록|적|표시)/.test(s))
    return s.match(/반납|완료|대여|출석|승인|참석|입금|성공|결제|수령|제출|납부/)?.[0] || '해당'
  return null
}
function operation(s) {
  if (/미납액|부족|모자라|적자.{0,5}0|음수.{0,5}0|0으로(?:잡|쳐|처리)/.test(s))
    return 'positiveDiff'
  if (
    /에서.{0,9}(?:뺀|빼|차감)|[을를](?:빼|뺀|차감)|순이익|순수익|차액|마진|손익|입고.*(?:출고|판매량)|매출.*(?:원가|비용|지출)|수입.*지출/.test(
      s
    )
  )
    return 'sub'
  if (
    /곱[해한하]|단가.*(?:개수|수량|장수)|(?:수량|개수|장수).*단가|가로.*세로|개당.*(?:수량|개수)|(?:수량|개수).*개당|1인당.*료.*인원/.test(
      s
    )
  )
    return 'mul'
  if (
    /나눈|나눠|나누어|연비|리터당|킬로그램당|키로당|킬로미터당|1박요금|1인당|한명당|시간당/.test(s)
  )
    return 'div'
  if (
    /두.{0,6}(?:합이|합친|합을|더한|합쳐)|[에와과].{1,8}(?:더한값|더한금액)|[을를]합(?:쳐서|친)|합친전체|까지더하/.test(
      s
    )
  )
    return 'add'
  return 'x'
}
function aggregate(s, group) {
  if (
    /이름만|명단만|제목만|명만보|만뽑|이름을보|이름을알|이름이나|목록만/.test(s) &&
    !/몇명|합계|평균/.test(s)
  )
    return /중복없이|한번씩만|겹치지|한번만/.test(s) ? 'distinct' : 'raw'
  if (/평균/.test(s)) return 'mean'
  if (/(?:가장|제일)(?:낮|작|적|짧|싼|빠른|저렴|덜)|최저|최소(?!\d)|최단|최솟/.test(s)) return 'low'
  if (/(?:가장|제일)(?:많|큰|높|긴|길었|느린|비싼|오래|비쌌)|최고|최대(?!\d)|최장|최댓/.test(s))
    return 'high'
  if (/건수|횟수|몇(?:번|건|회|곳|명|팀)|세어|세줘|건을세|(?:여부|해당|된).{0,14}몇개/.test(s))
    return 'count'
  if (
    /합계|합산|누적|총(?:액|량|합|점|계|몇|얼마|금액|시간|거리|비용)|모두몇|다더|전부더|합쳐|합친|더해서|모두더|지금까지.*얼마|얼마씩/.test(
      s
    )
  )
    return 'sum'
  if (/중복없이|한번씩만|겹치지않|중복제거/.test(s)) return 'distinct'
  if (/명단|목록|이름들|누구|제목들/.test(s)) return 'raw'
  if (group && latest.test(s) && mention.test(s)) return 'sum' // one row per key
  return null
}
export function requirements(text) {
  const clean = text
    .replace(/(\d+)\s*(만|천|백)\s*원/g, (full, n, u) =>
      text.includes(u + ' 원 단위') ? n + '원' : full
    )
    .replace(
      /(^|\s)(만|천|백)\s*원(?=\s*(?:을|이|인|미|초|넘|보다|부터))/g,
      (_, gap, u) => gap + { 만: 10000, 천: 1000, 백: 100 }[u] + '원'
    )
  const { q } = normalize(clean)
  const s = q.replace(/[^\p{L}\d%.\-]/gu, '').replace(/\.(?!\d)/g, '')
  if (disabled.test(s)) return { scope: 'external' }
  if (!actions.test(s) || protectedOps.test(s)) return { scope: 'delegate' }
  const bound = limits(s)
  if (
    (s.match(/이상|이하|초과|미만|이내/g) || []).length > bound.length ||
    bound.length > 2 ||
    /(?:합계|평균|총액|누적)(?:가|이|은|는)?-?\d/.test(s) ||
    (/(?:이상|초과|미만|이하)/.test(s) && !bound.length) ||
    (s.match(/여부|했는지|았는지/g) || []).length > 1 ||
    (/둘다|한쪽만|하나라도|거나|또는/.test(s) && bound.length !== 2)
  )
    return { scope: 'delegate' }
  const flag = flagName(q, s)
  const negative =
    /안(?:한|된|낸|받|온)|미(?:납|완료|제출|반납|수령)|아직|못받|못한|되지않|하지않|제외|빼고|체크하지|체크안|비워|체크되지|빠진|없는것|아닌|않은|받지|않았|안한|멀쩡/.test(
      s
    ) ||
    (flag === '야간' && s.includes('주간'))
  const explicit = [...q.matchAll(/(?:^|[\s,])([가-힣a-z]{1,9}?)\s*별(?=로|\s|[.,]|$)/gu)].at(
    -1
  )?.[1]
  const per = [...q.matchAll(/(?:^|[\s,])([가-힣a-z]{1,9}?)마다/g)]
    .map((x) => x[1])
    .filter((x) => !neverGroup.test(x) && !x.endsWith('때'))
  const global =
    /통틀|구분없이|상관없이|다합쳐|전부합쳐|모든.{0,7}기록|전체|몇곳|몇명|총몇번|모두몇번|그중|한번에가장/.test(
      s
    )
  const groupName = explicit || (!global && per.at(-1)) || ''
  const reduce = aggregate(s, groupName)
  if (!reduce) return { scope: 'delegate' }
  const list = ['raw', 'distinct'].includes(reduce)
  const group =
    !!groupName &&
    !list &&
    (!!explicit || !latest.test(s) || !/합계|평균|전체|그중|최[대소]|가장/.test(s))
  const map = operation(s)
  const write = latest.test(s) ? 'upsert' : 'append'
  const subject = q.match(/(?:^|[\s,])([가-힣]{1,8}?)(?:과|와|이랑|랑)\s/)?.[1]
  const key =
    group ||
    list ||
    write === 'upsert' ||
    capture.test(s) ||
    !!per.length ||
    (!!subject && !mention.test(subject) && (map === 'x' || /(?:과|와|랑)\s*[^,.]{1,14},/.test(q)))
  const numbers =
    map !== 'x'
      ? 2
      : Number(
          bound.length > 0 ||
            (!list && reduce !== 'count') ||
            /(?:금액|가격|수량|점수|무게|시간|거리)(?:과|와|이랑|을|를)?(?:적|남|입력|기록)/.test(s)
        )
  // A bounded certificate cannot speak for unknown time windows, a second
  // measure without a formula, or two different mandatory aggregates.
  if (
    (!numbers && !key && !flag) ||
    (map !== 'x' && !bound.length && (list || reduce === 'count')) ||
    (bound.length > 1 &&
      /온도.*습도|습도.*온도|무게.*길이|길이.*무게|국어.*수학|수학.*국어/.test(s)) ||
    (bound.length === 2 && flag && /거나|또는/.test(s)) ||
    (map === 'x' && /수치두개|두수치|무게.*길이|길이.*무게|수입.*비용|필기.*실기/.test(s)) ||
    /(?:합계|총액)(?:와|랑|하고)평균|평균(?:과|이랑|하고)합계|평균도|합계도|그래프|추이|주별|월별|일별|제외하지/.test(
      s
    )
  )
    return { scope: 'delegate' }
  // Only assert operand names when both semantic roles are identifiable.
  const roles = [
    ['매출', '비용'],
    ['매출', '원가'],
    ['판매액', '제작비'],
    ['판매액', '경비'],
    ['수입', '지출'],
    ['입고', '출고'],
    ['입고량', '판매량'],
    ['청구액', '수금액'],
    ['목표', '실제'],
    ['필요량', '보유량'],
    ['회비', '납부액'],
  ].find(([a, b]) => s.includes(a) && s.includes(b))
  const operands = roles && ['sub', 'positiveDiff'].includes(map) ? roles : []
  return {
    scope: 'record',
    operands,
    key,
    group,
    groupName,
    write,
    numbers,
    flag,
    polarity: flag ? (negative ? 'no' : 'yes') : null,
    bound,
    logic: /또는|거나/.test(s) ? 'or' : 'and',
    map,
    reduce,
  }
}
