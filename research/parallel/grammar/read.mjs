// Linguistic evidence only. Keep candidate construction independent of noun identity.
import { normalize } from '../../relations/scan.js'

const native = ['영', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열']
function readNumbers(text) {
  const clean = text
    .normalize('NFC')
    .replace(/(\d),(?=\d{3}(?:,|\D|$))/g, '$1')
    .replace(
      /(^|[^\p{L}])(열[한두세네]|열|다섯|여섯|일곱|여덟|아홉|[두세네])(?=\s*(?:명|개|점|분|시간|장|배|건|번|권|잔|회|마리|대|일|주|킬로|원|쪽|통|병|팀))/gu,
      (_, a, w) =>
        a + (w.length === 2 && w.startsWith('열') ? 10 + native.indexOf(w[1]) : native.indexOf(w))
    )
    .replace(
      /(^|[\s,])([천백만])\s*원/g,
      (_, a, u) => a + { 만: 10000, 천: 1000, 백: 100 }[u] + '원'
    )
  const { q } = normalize(clean)
  return { q, s: q.replace(/[^\p{L}\d%.\-]/gu, '').replace(/\.(?!\d)/g, '') }
}

// "-마다" and "-별" mark the grouping noun. Temporal distributives
// describe the event frequency instead. A named input need not be a group.
function entity(q) {
  const marked = [...q.matchAll(/(?:^|[\s,])([가-힣a-z]{1,12}?)(별|마다|끼리|당)/g)]
  const group = marked.find(
    ([, x]) =>
      !/^(때|번|한번|그때|건|개|기록|회|한|장|입력|매|구|분|식|판|할때|경우|각각|날|단계|사건|한명|시간|일)$/.test(
        x
      ) && !x.endsWith('때')
  )?.[1]
  const fallback = q.match(
    /(?:같은|각|어느|어떤)\s+([가-힣]{1,10}?)(?:은|는|이|가|를|을|도|에도|에|로|으로|에서|마다|의)?(?=\s|[.,])/
  )?.[1]
  const label = q.match(/([가-힣]{1,5})\s+(?:이름|제목|번호)/)?.[1]
  const subject = q.match(
    /(?:^|\s)([가-힣]{1,8}?)(?:이랑|랑|과|와|,)\s+(?:[가-힣]+\s+)?(?:개수|수량|이름|돈|금액|시간|길이|무게|점수|인원|가격|수치)/
  )?.[1]
  const noun =
    group ??
    fallback ??
    label ??
    (subject && !dimensions.some(([, re]) => re.test(subject)) ? subject : null)
  return { noun: noun?.replace(/들$/, '') || null, group, fallback }
}

const dimensions = [
  ['시간', /시간|분으로|걸린|몇분|\d분/],
  ['수량', /수량|개수|몇[개장권잔대]|갯수|장수/],
  ['단가', /단가|개당|장당|당가격/],
  ['인원', /인원|몇명|사람수|명수/],
  ['키', /키를|키가|평균키/],
  ['길이', /길이|센티|밀리/],
  ['무게', /무게|킬로|중량/],
  ['거리', /거리|미터/],
  ['점수', /점수|득점|스코어|평점|\d점/],
  ['금액', /금액|액수|비용|금[은을이]|돈|가격|얼마|비[를는]|원씩|결제|낸|대금|비용|\d원/],
  ['횟수', /횟수|건수/],
  ['온도', /온도|기온/],
  ['습도', /습도/],
  ['속도', /속도/],
  ['양', /나온양|나오는양|양을|양이/],
  ['수치', /수치|측정값/],
  ['득표수', /득표|표를|투표수/],
  ['일수', /일수|며칠/],
  ['너비', /너비|가로|폭/],
  ['높이', /세로|높이/],
]
function numericNames(q, s, size) {
  const measured = dimensions
    .map(([x, re]) => [x, s.search(re)])
    .filter(([, i]) => i >= 0)
    .sort((a, b) => a[1] - b[1])
    .map(([x]) => x)
  const named = [
    ...q.matchAll(
      /(?:^|[\s,])([가-힣]{1,7}?(?:량|금|비|액|습도|온도|농도|속도|비율|폭|률|율|가격|기간|일수|인원|수량|길이|시간|장수|횟수|금액|무게|점수|개수|분량|갯수|거리|수치|명수)|[가-힣]{1,7}\s+수|[가-힣]{1,4}(?:개수|장수|횟수|점수|인원수))(?:은|는|이|가|을|를|와|과|랑|이랑|만|도|의)?(?=[\s.,]|$)/g
    ),
  ]
    .map((m) => m[1].replace(/\s+/g, ''))
    .filter((x) => !/(?:[을할될줄둘쓸갈낼볼탈알낼]수|있는수|소수|정수|양수|음수)$/.test(x))
  if (size === 1 && /분으로|분은|분을|몇분|분씩|\d분/.test(s)) return ['시간_분', ...measured]
  if (size === 1 && /점수|\d점/.test(s)) return ['점수', ...measured]
  if (size >= 2) {
    if (/인원|명수|사람수/.test(s) && /금액|비용|요금|회비/.test(s)) return ['금액', '인원']
    if (/운동시간|작업시간|근무시간/.test(s) && /휴식|휴게/.test(s)) return ['전체시간', '휴식시간']
    if (/시간/.test(s) && /득표|표수/.test(s)) return ['시간_분', '득표수']
    if (/무게/.test(s) && /길이/.test(s))
      return s.indexOf('무게') < s.indexOf('길이') ? ['무게', '길이'] : ['길이', '무게']
    if (/낸돈|받은돈|총액|원금/.test(s) && /비용|비를|비까지|공제/.test(s)) return ['금액', '비용']
    if (/수입|입금/.test(s) && /지출|출금/.test(s)) return ['수입', '지출']
    if (/예상|예측/.test(s) && /실제|걸린|차이/.test(s))
      return /시간|분으로/.test(s) ? ['예상분', '실제분'] : ['예상값', '실제값', ...measured]
    if (/신청|주문|요청/.test(s) && /받|수령|실제|배송/.test(s))
      return ['신청량', '실제량', ...measured]
    if (/단가|개당|장당/.test(s) && /개수|수량|장수/.test(s)) return ['수량', '단가', ...measured]
    if (/률|퍼센트|비율|백분/.test(s)) return ['전체수', '해당수', ...measured]
  }
  return [...new Set([...named, ...measured, '값', '비교값', '기준값', '추가값'])]
}
const more =
  /(?:가장|제일)[가-힣]{1,7}?[이가](?:높|큰|많|긴|늦)|가장(?:많|크|큰|높|긴|길|무겁|오래|늦|비싼)|최고|최다|최대|최장|최댓|제일(?:많|크|큰|높|긴|길|무겁|늦|최근|비싼)|1위|일등|1등|선두|우승/
const less =
  /(?:가장|제일)[가-힣]{1,7}?[이가](?:낮|작|적|짧|이른)|가장(?:적|낮|작|가볍|짧|덜|싼|빠|이른)|제일(?:적|낮|작|가볍|짧|덜|싼|오래전|빠|이른)|최저|최소|최단|최솟|꼴찌|맨앞/
const aggregate =
  /합계|합산|합을|합친|누적|더한|더해|더하|다합[친쳐하산]|합쳐|총합|총[액수개점량]|총몇|총얼마|모두몇|지금까지/
const joint = /통틀|구분없이|한데|전체적으로|전부합쳐|전부더해|한숫자|모두몇|총몇/
const inclusive = /이상|이하|이내|포함|부터|까지|같아도|적어도/
const lower = /미만|이하|이내|아래|보다작|못미|낮|적게|덜|짧|넘지않/
const conditions =
  /초과|미만|이상|이하|이내|넘[고기거는으면게어]|보다(?:큰|높|적|낮|작|많|덜|긴|무겁)|넘지않|못미|부터|사이/
const recent =
  /최종|최신|갱신|마지막(?:에|으로|값|기록|표시|것|선택|입력|수치)|최근(?:에|값|기록)|고[쳐친칠]|수정|변경|덮어|바꿔|바꾸|바뀐|교체|새답/
const event = /매번|때마다|건마다|매회|한번에|여러번|그때그때|누적|계속|매일|매경기|매주/
const counting =
  /건수|횟수가|횟수를|몇(?:번|건|회|팀|사람|곳|가지)|수(?:를|가)?세|개수를세|얼마나많/
const negative = /못|않|아직|없이|안한|안된|안낸|안온|안쓴|제외|빼고|없는|없고|없으|미완|미처|아닌/
const or = /혹은|또는|거나|중하나|하나라도|한명이라도|적어도한/
const datePattern =
  /날짜|일자|[가-힣](?:입|실|행|작|조|예정|종료|출발|도착|마감|납|료|만|정)일|며칠|며칠간|몇박|다녀온날|날부터|평일|주말|요일|기한/
const dateRange = /부터.*까지|양끝|몇박|며칠|일수차|첫날|끝날|시작일.*종료일|기간|평일|요일|주말/
const timed = /시각|몇시|출퇴근|출근.*퇴근|시작.*종료|자정|입차.*출차/
const countOf = (a, k) => a.filter((v) => v === k).length
export function read(text, hints) {
  const { q, s } = readNumbers(text)
  const fields = Array.isArray(hints.fields) ? hints.fields : []
  const { noun, group, fallback } = entity(q)
  const category =
    !/쉼표|콤마/.test(s) &&
    /선택|투표|고른|뽑힌|한표/.test(s) &&
    /당한표|사람|이름|회원|각자|참가자|한명/.test(s) &&
    !/점수|시간|수량/.test(s)
  const split = /쉼표|콤마|컴마/.test(s)
  const twin = /양쪽|두팀|홈.*원정|두선수|양팀/.test(s)
  const rate = /퍼센트|비율|[가-힣]률|[가-힣]율|백분율|%/.test(s)
  const perTime = /분당|시간당|일당|개당|단가|장당/.test(s)
  const byDate =
    /날짜(?:별|마다)|일자(?:별|마다)|같은날짜|되는날|가능한날|하루마다/.test(s) ||
    (/날짜|일자/.test(s) &&
      !dateRange.test(s) &&
      !noun &&
      /몸무게|점수|온도|시간|수량|개수|금액|거리|매일/.test(s))
  const date = datePattern.test(s) && !byDate
  const shift =
    date &&
    /보관|일수|며칠뒤|간격|기한|주기|다음날|며칠후/.test(s) &&
    !/날부터|두날|종료일|끝날|몇박|평일|요일/.test(s)
  const clock = !date && timed.test(s.replace(/몇시간/g, ''))
  const elapsed = clock && /종료|퇴근|나온|끝시각|끝나는시간과|출차|마친시각|시작과끝|걸린/.test(s)
  const dates = date ? (shift ? 1 : dateRange.test(s) ? 2 : 1) : 0
  const times = clock ? (elapsed ? 2 : 1) : 0
  const checks = [
    ...q.matchAll(
      /(?:^|[\s,])([가-힣]{1,9}?)(?:\s*여부|했는지|았는지|었는지|인지|하는지|했나|체크)/g
    ),
  ]
    .map((m) => m[1])
    .filter((x) => !/^몇|^얼마|^언제|몇분|소수점/.test(x))
  const boolWords =
    /여부|체크|했는지|표시|받았는지|가능한날|가능여부|참석|하는지|인지적|하는가/.test(s)
  const pair =
    /둘다|하나라도|두[가-힣]{1,4}를?모두|한명이라도|한쪽만|했는데|기는했|나랑|두가지/.test(s)
  const flags = Math.min(
    3,
    boolWords || (byDate && pair)
      ? Math.max(pair ? 2 : 1, (s.match(/여부|했는지|하는지|받았는지|인지[적표,]/g) || []).length)
      : 0
  )
  const companion = q.match(/(?:나랑|나와|저와|저랑)\s*([가-힣]+?)(?:가|의|이)?(?=\s|$)/)?.[1]
  if (flags === 2 && companion) checks.splice(0, 2, '내가능', companion + '가능')
  const both = /둘다(?:없|안|아니)|모두(?:안|미|없)|둘모두없/.test(s)
  const either = or.test(s)
  const invert = negative.test(s.replace(/없으면0|한번도없|아직못채운|음수[면로]/g, ''))
  const numbers = [...s.matchAll(/-?\d+(?:\.\d+)?/g)]
    .map((m) => ({
      v: Number(m[0]),
      i: m.index,
      right: s.slice(m.index + m[0].length),
      left: s.slice(0, m.index),
    }))
    .filter((x) => !/^(?:위|등|일차|시간미만|번째)/.test(x.right))
  const usable = numbers.filter(
    (x) =>
      (x.v !== 0 || /^(?:원|명|건|점|개|분)?(?:이상|이하|미만|초과)/.test(x.right)) &&
      !(x.v === 1 && /^(?:일|명|회|번|개)/.test(x.right))
  )
  const c = usable[0]
  const cap = /상한|한도|최대\d|까지만|초과분은빼/.test(s)
  const free = /공짜|무료|공제|기본분|면제/.test(s)
  const chunks =
    c &&
    c.v > 0 &&
    /(?:씩|묶|한단위|까지들|단위로|모을때|모일때|한묶음|최소몇|올림|내림|버림|나머지|정수몫|몇[대개장]필요)/.test(
      c.right
    ) &&
    !/^원/.test(c.right) &&
    !cap
  const goal =
    c && /목표|예산|얼마더|얼마나더|더필요|남은돈|잔액/.test(s) && !free && !cap && !chunks
  const fee = free && usable.length >= 3 && /원/.test(usable[2].right)
  const between =
    usable.length >= 2 &&
    /사이|범위|(?:이상|초과|부터).{0,10}(?:이하|미만|까지)/.test(s) &&
    !/거나|또는/.test(s)
  const threshold =
    c &&
    !goal &&
    !chunks &&
    !cap &&
    !free &&
    (conditions.test(s) || /기준|보다|이상|넘|포함/.test(c.right))
  const after =
    c &&
    (aggregate.test(c.left) || /평균|최고|최저/.test(c.left)) &&
    !/한번에|번마다|매번|건당/.test(c.left.slice(-10))
  const comparison = (span) => {
    const part = span.right.split(/\d/)[0].slice(0, 18)
    const inc = !/초과|미만|빼고|제외/.test(part) && inclusive.test(part)
    return lower.test(part) ? (inc ? 'le' : 'lt') : inc ? 'ge' : 'gt'
  }
  const cmp = c ? comparison(c) : 'gt'
  const cmp2 = usable[1] ? comparison(usable[1]) : null
  const average = /평균/.test(s)
  const count = category || (counting.test(s) && !chunks && !clock && !date)
  const min = less.test(s) && !chunks && !/최소\d/.test(s)
  const max = more.test(s) && !cap
  const extrema = min || max
  const range = extrema && /차이|편차|격차/.test(s) && (average || (min && max))
  const order = /순위|등수|내림차순|순위를|순서대로/.test(s)
  const winner =
    extrema &&
    !range &&
    (/동점|동률|1위|1등|누구|어느|어디|누가|제목|이름|공동|우승|꼴찌|일등|같은곳|고른|골라|찾아|날짜를/.test(
      s
    ) ||
      hints.output === 'list')
  const rank = winner ? (min ? 'bottom' : 'top') : null
  const summary = /합계|총액|합산|누적|더해|합친|합쳐|합한|총점/.test(s)
  const sum = aggregate.test(s)
  const labels = /이름|제목|분류|번호|코드|담당자|품목|종류|명칭|성명/.test(s)
  const identity =
    category ||
    noun ||
    labels ||
    split ||
    byDate ||
    twin ||
    rank ||
    recent.test(s) ||
    /각각|각자|별로|같은[가-힣]|(?:사람|회원|이름)당/.test(s)
  const key = identity ? (byDate ? 'date' : 'text') : null
  const named = category
    ? (fallback ?? '이름')
    : noun ||
      (/품목/.test(s)
        ? '품목'
        : /번호/.test(s)
          ? '번호'
          : /종류/.test(s)
            ? '종류'
            : /사람|회원|이름/.test(s)
              ? '이름'
              : '항목')
  const write = !key
    ? 'append'
    : category
      ? 'upsert'
      : recent.test(s) && !(/때마다|매번|여러번/.test(s) && !/고쳐|마지막|최신|수정/.test(s))
        ? 'upsert'
        : event.test(s) || sum || average || range
          ? 'append'
          : (hints.write ?? 'upsert')
  const money = /돈|금액|\d원|비용|가격|판매액|납부(?!여부)|결제|합계|매출|얼마/.test(s)
  const quantity =
    /시간|인원|금액|수량|개수|장수|무게|길이|거리|점수|\d점|몇개|몇명|분으로|분씩/.test(s)
  const product = (perTime && /수량|개수|장수/.test(s)) || /넓이|면적|곱하|곱해/.test(s)
  const compared = /보다덜|덜받|못받|모자란|부족한/.test(s)
  const delta =
    /차이|오차|늦었|남은수량|빼[면서고]|차감|잔액|남아|마이너스|격차|뺀금액|얼마남|모자란|차액/.test(
      s
    )
  const perHead = /(?:한명|한사람|사람|인|명)당|한명몫/.test(s) && /인원|사람수|명수/.test(s)
  const paired =
    perHead ||
    product ||
    compared ||
    (rank &&
      threshold &&
      /점수|득표|순위|성적|평점/.test(s) &&
      /시간|무게|길이|날짜|가격/.test(s)) ||
    (!flags &&
      !range &&
      !chunks &&
      ((delta && !free && !goal && !threshold) ||
        rate ||
        /각각합|각각누적|까지더하|예상.*실제|입고.*출고|수입.*지출|무게.*길이|길이.*무게/.test(
          s
        ))) ||
    (threshold && usable.length >= 2 && !between)
  const n = category
    ? 0
    : times
      ? elapsed
        ? /휴식|휴게|쉬는|인원/.test(s)
          ? 1
          : 0
        : 1
      : dates
        ? Number(shift)
        : paired || twin
          ? 2
          : (flags && !money && !quantity) ||
              (split && !money && !quantity) ||
              (!flags && count && !threshold && !quantity && !money)
            ? 0
            : 1
  const names = numericNames(q, s, n)
  const logic =
    flags === 2 && /한쪽만|딱하나|다른|정확히하나/.test(s) ? 'ne' : either ? 'or' : 'and'

  const grouping = Boolean(
    key &&
      (group || /각각|각자|별로|끼리/.test(s) || split || twin || rank) &&
      !(
        joint.test(s) &&
        !/(?:별로|마다|각각|따로|각자).*?(?:총|합|얼마)|각각에|각자|한사람당/.test(
          s.slice(Math.max(0, s.search(joint) - 12))
        )
      )
  )
  const grouped =
    category ||
    split ||
    twin ||
    (range && Boolean(key)) ||
    (write === 'append' &&
      grouping &&
      !(rank && !average && !summary && !count && !split && !/한번만|중복을빼/.test(s)) &&
      !(count && !/별로.*몇번|마다.*횟수|마다.*몇번/.test(s)))
  const predicate = Boolean(threshold || (flags && !n) || compared)
  const listOnly = /이름만|이름을|누구|제목만|목록만|명단/.test(s) && !split
  const outer = grouped && /합쳐서평균|합계의평균|합한뒤평균|합산한뒤평균/.test(s) ? 'mean' : null
  const output = outer
    ? 'show'
    : rank ||
        (predicate && listOnly && !count) ||
        (predicate && !count && !sum && !average && !/얼마|몇[장개명]|각각얼마/.test(s))
      ? 'list'
      : grouped ||
          order ||
          (key &&
            write === 'upsert' &&
            !count &&
            !average &&
            !rate &&
            (!sum || dates || times || !summary))
        ? 'table'
        : 'show'
  const reduction = outer
    ? 'sum'
    : average
      ? 'mean'
      : count || (!n && !dates && !times)
        ? 'count'
        : extrema && !rank && !range
          ? min
            ? 'low'
            : 'high'
          : 'sum'
  const ratio = rate && n >= 2 && !product
  const arithmetic = perHead
    ? 'div'
    : ratio
      ? 'ratio'
      : product
        ? 'mul'
        : compared || delta || /입고|출고|지출|제하|남는|잔량/.test(s)
          ? /예상|마이너스|늦었/.test(s)
            ? 'reverse'
            : 'sub'
          : 'add'
  const filterBool = flags && (!n || /아예|제외|통째|빼고|경우만|것만|날만|가능한|해당하는/.test(s))
  const conditional = filterBool
    ? 'filter'
    : /절반|반만/.test(s)
      ? 'half'
      : /차감|음수|환불|마이너스|취소분/.test(s)
        ? 'negate'
        : 'zero'
  const transform = !c
    ? null
    : fee
      ? 'fee'
      : chunks
        ? /남지|남아|나머지|잔여|남은/.test(s)
          ? 'mod'
          : /최소|남는것|필요|올림|다담|모두담/.test(s)
            ? 'ceil'
            : 'floor'
        : cap
          ? 'cap'
          : free || /빼주|차감/.test(s)
            ? 'free'
            : null
  return {
    s,
    fields,
    names,
    named,
    checks,
    split,
    twin,
    write,
    key,
    n,
    flags,
    dates,
    times,
    logic,
    category,
    categoryName: group,
    outer,
    between,
    cmp2,
    goal,
    grouped,
    output,
    reduction,
    rank,
    range,
    order,
    arithmetic,
    ratio,
    conditional,
    transform,
    invert: both ? 'all' : invert ? 'last' : 'none',
    values: usable.map((x) => x.v),
    threshold: Boolean(threshold),
    cmp,
    either,
    compared,
    after: Boolean(after || (transform && chunks) || /인당|사람당|한번만/.test(s)),
    weighted: /각각합|전체합|다합|전부합|합치|총합/.test(s),
    postRank: Boolean(rank && threshold && s.search(/1위|최고|제일|가장/) < c.i),
    clamp: /음수(?:면|는)0|모자라면0|음수는없|최소0|0으로보|양수만/.test(s),
    absolute: /절대|절댓|오차|어느쪽|일찍.*늦|빠르.*늦/.test(s) && !/마이너스|음수/.test(s),
    average,
    share: /똑같이나|균등|공평|나눠내|나눠가/.test(s),
    inclusive: /양끝|모두포함|양쪽.*포함|첫날.*포함|둘다포함/.test(s),
    shiftFirst: /당일|그날|만든날|시작일|첫날/.test(s) && /1일차|포함|첫날/.test(s),
    explicitWrite: recent.test(s) || event.test(s),
    sum,
    quantity,
    extrema,
    product,
  }
}
export const countFields = countOf
