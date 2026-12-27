// Monetary inputs are examples, never facts. Keep rates, amounts and counts
// distinct, and only emit identifiers from the vocabulary below.
import { quantities } from './ground.js'
import { components } from './charges.js'

function budget() {
  const fields = new Map()
  const guards = new Set()
  function input(key, value, min = '>=0') {
    fields.set(key, value)
    guards.add(key + min)
    return key
  }
  const won = (label, value = 10000) => input(label + '_원', value)
  function count(key, value = 5, min) {
    guards.add('floor(' + key + ')==' + key)
    return input(key, value, min)
  }
  function rate(key, value = 10, max = '<=100') {
    if (max) guards.add(key + max)
    return '(' + input(key, value) + '/100)'
  }
  function result(kind, label, expression, note, unit = '원') {
    if (fields.size < 2) return null
    const lines = [
      'section ' + note,
      ...Array.from(fields, ([key, value]) => 'num ' + key + ' = ' + value),
      'let _valid = ' + [...guards].join(' && '),
      'show ' + label + ' · ' + unit + ' = _valid ? round(' + expression + ',8) : "—"',
      'alert !_valid => "금액과 비율, 수량 범위를 확인하세요"',
    ]
    return { lines, cues: ['money:' + kind], confidence: 0.9 }
  }
  return { input, count, won, rate, guards, result }
}

const fee = /수수료|커미션/
const tax = /부가세|부가가치세|세금|세율|원천징수|소득세|세후/
const discount = /할인|세일/
const freight = /배송비|배달비|택배비|운송비|배달료|배송료/
const quantity = /판매량|판매수(?!수료)|수량|개수|갯수|팔린수|팔린개|판개|팔았|주식수|주수|장수/
const split =
  /나눠|나누|각자|더치페이|균등|똑같이(?:분배|부담|정산|내|나눌)|한명당얼마|인당얼마|한사람당얼마/
const halves = /반씩|반반|절반씩|반으로나|둘이서?나/
const coupon = /쿠폰|할인액|할인금액|정액할인/
const surcharge = /할증|가산[율률]|추가[율률]|추가비율|(?:야간|심야|주말)추가요금/

function capped(s) {
  return (
    /쿠폰|할인|깎/.test(s) &&
    /한도|상한|할인제한|최대할인|할인최대/.test(s) &&
    /퍼센트|프로|할인[율률]|정률|비율/.test(s)
  )
}

function commission(s, b, amount, sign) {
  if (!fee.test(s)) return amount
  if (/정액|고정수수료|수수료(?:금액|액)/.test(s))
    return '(' + amount + sign + b.won('수수료', 500) + ')'
  return amount + '*(1' + sign + b.rate('수수료율', 5) + ')'
}

function markedDown(s, b, amount) {
  if (capped(s)) {
    const rate = b.rate('할인율', 20)
    const limit = b.won('할인_한도', 5000)
    return '(' + amount + '-min(' + amount + '*' + rate + ',' + limit + '))'
  }
  // A fixed voucher is one reduction, even when called a 할인 쿠폰.
  // Only stack it with a rate when there is separate percentage evidence.
  const rateVoucher =
    /정률쿠폰|퍼센트쿠폰|할인[율률]쿠폰|쿠폰(?:으로|은|이)?(?:몇)?퍼센트|퍼센트(?:를)?깎.*쿠폰/.test(
      s
    )
  const repeated =
    /(?:퍼센트|할인[율률]).*(?:퍼센트|할인[율률])|할인.*(?:또|추가로|한번더).*할인/.test(s)
  if (repeated && (rateVoucher || !coupon.test(s))) {
    const first = b.rate(rateVoucher ? '쿠폰_할인율' : '첫_할인율', 20)
    const second = b.rate(/카드/.test(s) ? '카드_할인율' : '추가_할인율', 10)
    return amount + '*(1-' + first + ')*(1-' + second + ')'
  }
  const hasRate = /할인[율률]|퍼센트할인|할인후|할인하고|세일/.test(s)
  if (rateVoucher || (discount.test(s) && (!coupon.test(s) || hasRate))) {
    amount += '*(1-' + b.rate('할인율', 20) + ')'
    if (/연속|중복|추가할인|또할인|한번더|이중/.test(s))
      amount += '*(1-' + b.rate('추가_할인율') + ')'
  }
  if (coupon.test(s) && !rateVoucher) {
    const cut = b.won('할인액', 1000)
    b.guards.add(amount + '>=' + cut)
    amount = '(' + amount + '-' + cut + ')'
  }
  return amount
}

function payable(s, b, kind, amount, note) {
  if (halves.test(s))
    return b.result(kind, '한 명당 부담금', '(' + amount + ')/2', note + ' · 절반씩 분담')
  if (split.test(s)) {
    amount = '(' + amount + ')/' + b.count('인원', 4, '>0')
    return b.result(kind, '한 명당 금액', amount, note + ' · 균등 분배')
  }
  return b.result(kind, '총 결제 금액', amount, note)
}

// A margin uses the sale price as its base. A return or cost markup
// uses the original investment. The same quantity scales both sides.
function trade(s, b) {
  const stock = /주식|(?<![판구])매[도수]|투자금|투자원금|투자수익|평가액|평가금액/.test(s)
  const ratio = /마진[율률]|이익[율률]|수익[율률]|이윤[율률]|몇퍼센트/.test(s)
  const gross = /매출|판매대금|판매금액/.test(s)
  const profit = /이익|순익|마진|이윤|수익|차익|남(?:아|을|는|지|나|겨|길)/.test(s)
  const cost = /원가|매입|재료비|제작비|(?<![판구])매수|구매가|사온|비용|지출|원금|투자금/.test(s)
  if (!(gross || stock || /판매|팔[아면때고았]|팔린|원가|매입|마진|순이익/.test(s))) return null
  if (/이자|세금|부가세|세후|연간|배당|환율|평균|목표매출|손실률/.test(s)) return null
  const { won, count, result, guards, rate } = b
  const units = quantity.test(s) || (/단가|개당|장당/.test(s) && gross)
  const markup = stock || /수익[률율]|원가(?:기준|대비|에)|매입가대비/.test(s)
  if (
    ratio &&
    /얼마에팔|판매가(?:격)?[를을가은]?구|판매가(?:격)?(?:는|가|를|은)?얼마|받아야|책정/.test(s)
  ) {
    if (units || fee.test(s) || discount.test(s) || freight.test(s)) return null
    const price = won('원가')
    const pct = rate(markup ? '목표_수익률' : '목표_마진율', 20, markup ? null : '<100')
    return result(
      'price',
      '판매 가격',
      price + (markup ? '*(1+' : '/(1-') + pct + ')',
      markup ? '원가에 목표 수익률(%) 가산' : '판매가 대비 목표 마진율(%) 기준'
    )
  }
  if (!profit && !(gross && units) && !fee.test(s)) return null
  const label = stock
    ? units || /(?<![판구])매[도수]/.test(s)
      ? '매도가'
      : '평가액'
    : gross && !units
      ? '매출액'
      : '판매가'
  const sale = won(label, 20000)
  const n = units ? '*' + count(stock ? '주식_수' : '판매_수량') : ''
  const revenue = markedDown(s, b, sale + n)
  let net = commission(s, b, revenue, '-')
  if (freight.test(s)) net += '-' + won('배송비', 3000)
  if (!profit && (!cost || /총매출/.test(s)))
    return result(
      'sales',
      fee.test(s) || freight.test(s) ? '정산 금액' : '총 매출액',
      net,
      '판매가에 수량과 해당 비율(%) 적용'
    )
  if (!cost && !stock && !/이익|순익|마진|이윤|수익/.test(s) && fee.test(s))
    return result('sales', '실수령액', net, '판매 금액에서 수수료 등 차감')
  const basis = stock
    ? label === '매도가'
      ? '매수가'
      : '투자금'
    : units
      ? '개당_원가'
      : gross
        ? '총비용'
        : '원가'
  const expenses = [
    [/고정비/, '고정비'],
    [/임대료|월세/, '임대료'],
    [/인건비/, '인건비'],
    [/광고비/, '광고비'],
    [/재료비/, '재료비'],
    [/변동비/, '변동비'],
  ].filter(([pattern]) => pattern.test(s))
  const costs = expenses.map(([, name]) => won(name, 3000) + (/재료비|변동비/.test(name) ? n : ''))
  if (!costs.length || stock || /원가|매입|제작비/.test(s)) costs.unshift(won(basis) + n)
  const spent = costs.join('+')
  const gain = net + '-(' + spent + ')'
  if (!ratio)
    return result(
      'profit',
      stock ? '투자 손익' : '순이익',
      gain,
      '판매 금액에서 수수료와 비용 차감 · 손실은 음수'
    )
  const base = markup ? spent : revenue
  guards.add('(' + base + ')>0')
  return result(
    'margin',
    markup ? '수익률' : '마진율',
    '(' + gain + ')/(' + base + ')*100',
    markup ? '투입한 금액 대비 순이익' : '수수료 차감 전 매출 대비 순이익',
    '%'
  )
}

function exchange(s, b) {
  const currencies = [
    [/달러|불을|미화|usd/i, '달러', 1350],
    [/유로|eur/i, '유로', 1500],
    [/엔화|엔을|엔으로|엔이|엔당|jpy/i, '엔', 9],
    [/위안|cny/i, '위안', 190],
    [/파운드|gbp/i, '파운드', 1700],
  ].filter(([pattern]) => pattern.test(s))
  if (
    currencies.length !== 1 ||
    /우대|시세|매매|관세|오늘|최신|지금|찾아|조회|환율[이가은는]?(?:얼마|알려|몇)/.test(s)
  )
    return null
  const [, currency, example] = currencies[0]
  // "달러로 결제" describes the source of a payment, but "달러로
  // 바꿔" names the destination. A spoken purchase can contain both.
  const paying = /결제|구매|직구|지불|내야|청구/.test(s)
  const buying = /(?:달러|유로|엔화?|위안화?|파운드)(?:를|을)?(?:사면|살때|살수|바꿔받|받을)/.test(
    s
  )
  const toWon =
    /(?:원화|한화|한국돈|우리돈|원)(?:로|으로|을|은|이)(?:바꾸|바꿔|환전|환산|계산|얼마|따지)|몇원|(?:달러|유로|엔화|위안|파운드)(?:는|가|를|을)?(?:우리돈|한국돈|원화)/.test(
      s
    )
  const fromWon =
    buying ||
    (!toWon &&
      !paying &&
      /(?:원화|한국돈|한화|우리돈|원)(?:을|를|로부터)|(?:가진|보유한|있는)(?:원화|우리돈|한국돈)|달러로|유로로|엔화로|엔으로|위안으로|파운드로|몇달러/.test(
        s
      ))
  const rate = b.input(currency + '당_환율_원', example, '>0')
  const amount = fromWon
    ? b.won('환전_금액', 135000) + '/' + rate
    : b.input('금액_' + currency, 100) + '*' + rate
  if (fee.test(s) && /고정수수료|정액/.test(s)) return null
  if (fromWon && (freight.test(s) || discount.test(s) || tax.test(s))) return null
  let net = commission(s, b, markedDown(s, b, amount), paying && !fromWon ? '+' : '-')
  if (tax.test(s)) net += '*(1+' + b.rate('세율') + ')'
  if (freight.test(s) && !fromWon) net += '+' + b.won('배송비', 3000)
  return b.result(
    'exchange',
    paying ? '결제 금액' : '환전 금액',
    net,
    currency + ' 한 단위당 원화 환율 직접 입력 · 수수료는 %',
    fromWon ? currency : '원'
  )
}

function interest(s, b) {
  if (
    /적금|상환|대출|매달|매월|연금|중도|변동|월복리|금리가얼마|이자율이얼마|이율을구|몇퍼센트/.test(
      s
    )
  )
    return null
  const principal = b.won('원금', 1000000)
  const r = b.rate('연이율', 4, null)
  const days = /일수|며칠간|날짜수|일단위/.test(s)
  const months = /개월|달동안|달간|월단위/.test(s)
  if (months && days) return null
  const term = days
    ? b.count('기간_일', 90) + '/365'
    : months
      ? b.count('기간_개월', 6) + '/12'
      : b.count('기간_년', 2)
  const compound = /복리/.test(s)
  if ((months || days) && compound) return null
  let earned = compound
    ? principal + '*(pow(1+' + r + ',' + term + ')-1)'
    : principal + '*' + r + '*' + term
  if (tax.test(s)) earned += '*(1-' + b.rate('이자_세율', 15.4) + ')'
  const total = /원리금|합친|합쳐|합계|이자까지|수령액|만기금액|총액|총얼마|만기에?받/.test(s)
  return b.result(
    'interest',
    total ? '원리금 합계' : '이자',
    total ? principal + '+' + earned : earned,
    (compound ? '연 복리' : days ? '365일 단리' : '단리') + ' 기준 · 연이율과 이자 세율은 %'
  )
}

function workedHours(s, b, days, rest) {
  const shift = b.input(days ? '하루_근무시간' : '근무_시간', 8)
  if (!rest) return shift
  const minutes = /분으로|몇분|분단위|휴게분|휴식분|분을빼/.test(s)
  const pause = minutes ? b.input('휴게_분', 30) + '/60' : b.input('휴게_시간', 1)
  b.guards.add(shift + '>=' + pause)
  return '(' + shift + '-' + pause + ')'
}

// The tip pool is shared by workers. The worker's own base pay is not.
function tipIncome(s, b) {
  if (!/팁|봉사료|서비스료|사례금/.test(s) || !/나누|나눠|나눌|분배|균등|똑같이|반씩|반반/.test(s))
    return null
  const pay = /일당|일급|하루급|기본급|급여|임금|알바비|품삯|보수/.test(s)
  if (!pay && !/일한사람|직원|근무자|종업원|모인팁|모은팁/.test(s)) return null
  if (/시간에따라|비례|시급|퍼센트|식비|식사비|세후/.test(s)) return null
  const tips = b.won('모인_팁', 40000)
  const share = tips + '/' + (halves.test(s) ? '2' : b.count('근무_인원', 4, '>0'))
  const amount = pay ? share + '+' + b.won('일당', 80000) : share
  return b.result(
    'tips',
    pay ? '총 수령액' : '인당 팁',
    amount,
    pay ? '팁을 균등하게 나눈 뒤 개인 일당을 더함' : '본인을 포함한 인원으로 균등 분배'
  )
}

function wages(s, b) {
  if (/초과|야간|주휴|최저|연장|누진|보험|퇴직|역산/.test(s)) return null
  const rest = /휴게|휴식|쉰시간|쉬는시간|점심시간|쉬었던시간|쉬었던분/.test(s) && !/유급/.test(s)
  const paid = /일당|일급|하루급|받은돈|번돈|총급여|받은급여|알바비|월급|품삯|보수/.test(s)
  const askRate =
    /시급(?:이|은|을|으로)?(?:얼마|따지|구|환산|계산|궁금|알고)|시간당(?:으로)?(?:얼마|수입|급여)|(?:일당|일급|급여|번돈).*시간.*시급[이은]?$/.test(
      s
    )
  if (paid && /시간/.test(s) && (askRate || !/시급|시간당/.test(s))) {
    if (/세금|공제|세후|일수|주급/.test(s)) return null
    const salary = b.won(/일당|일급/.test(s) ? '일당' : '받은_급여', 80000)
    const worked = workedHours(s, b, false, rest)
    b.guards.add(worked + '>0')
    return b.result(
      'hourly',
      '실제 시급',
      salary + '/' + worked,
      '받은 금액을 실제 근무시간으로 나눈 값'
    )
  }
  if (rest && !/시급|시간당/.test(s)) return null
  const hours = /시급|시간당/.test(s)
  const daily = !hours && /일당|일급/.test(s)
  // A shift's actual hours already cover the whole day. Only multiply
  // a daily schedule when a number of shifts or longer period is given.
  const days =
    /일수|며칠간|근무일|일한날|날수|여러날/.test(s) ||
    (/하루|매일|일일/.test(s) && /월급|주급|한달|일주일|주간|월간/.test(s))
  const taxed = tax.test(s) || /실수령|공제/.test(s)
  if (!taxed && !fee.test(s) && !hours && !daily) return null
  const yearly = /연봉/.test(s)
  let amount = b.won(
    hours ? '시급' : daily ? '일당' : yearly ? '연봉' : '세전_급여',
    hours ? 12000 : 3000000
  )
  if (hours) amount += '*' + workedHours(s, b, days, rest)
  if (daily || (hours && days)) amount += '*' + b.count('근무_일수', 20)
  if (yearly && /매월|한달|월급|월실수령/.test(s)) amount += '/12'
  amount = commission(s, b, amount, '-')
  if (taxed) amount += '*(1-' + b.rate('공제율') + ')'
  return b.result(
    'pay',
    taxed ? '실수령액' : hours && !days && /하루|오늘|일당|일급/.test(s) ? '하루 급여' : '급여',
    amount,
    rest
      ? '근무시간에서 무급 휴게시간 차감' + (taxed ? ' 후 공제율(%) 적용' : '')
      : taxed
        ? '수수료 차감 후 단일 공제율(%) 적용 · 추정액'
        : '기본 급여 기준 · 별도 수당 제외'
  )
}

// A metered service can quote usage directly, an excess already measured,
// or a total with a covered allowance. Subtract that allowance only once.
function usageBill(s, b) {
  const fixed =
    /기본(?:요금|료|비|금|대여|이용|사용|가격)|고정(?:요금|비|료|금)|시작(?:요금|비)|초기(?:비|요금)|입장료|월정액|정액료|약정료|가입비|출장비|출동비|대관료/.test(
      s
    )
  const included =
    /무료|공짜|기본(?:제공|시간|사용량|거리|용량)|포함된(?:시간|용량|거리)|면제시간|제공량|허용량/.test(
      s
    )
  const over = /초과|넘[었은는긴겨]|추가(?:사용|이용|데이터|시간|거리|용량)|더쓴/.test(s)
  if (!fixed && !included && !over) return null
  if (
    !/요금|주차비|비용|기본료|단가|이용료|사용료|대여료|과금|얼마|추가금|정액|고정비|대관료|출장비|출동비/.test(
      s
    )
  )
    return null
  if (
    /할인|세금|부가세|상한|누진|부터무료|이상무료|전액무료|기본요금도무료|매출|이익|월급|근무|시급|몇분(?!넘|초과)/.test(
      s
    )
  )
    return null
  // Explicit rate units outrank the generic word 이용시간.
  const clues = /분당|분마다|분단위|초당|초마다/.test(s)
    ? s.replace(/이용시간|사용시간|대여시간|초과시간/g, '')
    : s
  const units = [
    [/분당|분마다|분에|분단위|몇분넘|초과분수/, '분', '이용시간', 90, 30],
    [
      /시간당|시간마다|시간단위|이용시간|사용시간|대여시간|초과시간|시간요금/,
      '시간',
      '이용시간',
      3,
      1,
    ],
    [/초당|초마다|초단위/, '초', '이용시간', 90, 20],
    [/킬로미터당|킬로당|키로당|km당|이동거리|초과거리|주행거리/i, 'km', '거리', 10, 2],
    [/기가바이트|기가당|몇기가|기가넘|기가마다|지비당|gb/i, 'GB', '사용량', 5, 2],
    [/메가바이트|메가당|몇메가|mb/i, 'MB', '사용량', 50, 20],
    [/리터당|리터마다|L당/i, 'L', '사용량', 10, 3],
    [/킬로그램당|키로그램당|kg당/i, 'kg', '무게', 5, 1],
    [/건당|건마다|건수/, '건', '이용', 10, 2],
    [/회당|한번당|회마다|횟수/, '회', '이용', 10, 2],
    [/개당|개마다|개수/, '개', '수량', 10, 2],
    [/장당|장마다|장수/, '장', '수량', 10, 2],
    [/일당요금|하루당|일마다|이용일수/, '일', '이용', 7, 2],
    [/명당|인당|명마다|초과인원/, '명', '인원', 5, 2],
  ].filter(([pattern]) => pattern.test(clues))
  if (units.length > 1) return null
  if (!units.length && !/사용량|이용량|단위당|초과량|단위마다|단위요금/.test(s)) return null
  const [, unit, label, used, allowance] = units[0] ?? [null, '단위', '사용량', 10, 2]
  const discrete = /건|회|개|장|명|일/.test(unit)
  const field = discrete ? b.count : b.input
  const direct =
    over &&
    (!included ||
      (/넘었|넘긴|초과(?:사용량|량|한|된)|더쓴/.test(s) &&
        !/총사용량|전체|이용시간|총이용/.test(s)))
  const base = fixed ? b.won('기본요금', 1000) : null
  let usage = field((direct ? '초과량' : label) + '_' + unit, used)
  if (included && !direct) usage = 'max(0,' + usage + '-' + field('무료_' + unit, allowance) + ')'
  const blocks = /과금단위|청구단위|단위마다|단위당|올림|단위별|단위로끊/.test(s)
  if (blocks) usage = 'ceil(' + usage + '/' + field('과금단위_' + unit, 10, '>0') + ')'
  const price = b.won((blocks ? '단위' : unit) + '당_요금', unit === '분' ? 100 : 1000)
  const amount = (base ? base + '+' : '') + usage + '*' + price
  const note =
    (over || included ? '초과량만 과금' : '이용량에 비례해 과금') +
    (blocks ? ' · 과금 단위로 올림' : '') +
    (fixed ? ' · 기본요금은 한 번만 합산' : '')
  if (split.test(s)) return payable(s, b, 'usage', amount, note)
  return b.result('usage', /주차/.test(s) ? '주차 요금' : '총 이용 요금', amount, note)
}

// An existing balance offsets a purchase once. A per-person cost
// scales with the number of members, but a common invoice does not.
function contribution(s, b) {
  const fund =
    /회비|공금|기금|공동예산|남은예산|지원금|보조금|모임돈|모인돈|모은돈|모아둔돈|걷은돈|잔액|잔고/.test(
      s
    )
  const members =
    /회원수|참가자수|참여자수|인원|사람수|멤버|구성원|참석자|인당|명당|사람당|회원당|각자|한명씩|똑같이|나눠|나누/.test(
      s
    )
  const shortage =
    /부족|모자[라란랄]|더내|더낼|더걷|보태|보탤|더부담|추가(?:로|부담|분담|납부)|얼마씩내/.test(s)
  if (!fund || !members || !shortage || /환불|돌려|모을|매월|매달|월회비|연회비/.test(s))
    return null
  const each =
    /인당|명당|사람당|회원당|한사람에|한명에|씩사|씩맞추|개당|장당|벌당|단가|한(?:개|장|벌)값/.test(
      s
    )
  const common = /총액|총비용|총금액|합계|전체비용|대관료|대관비|청구액|대여료|대여비/.test(s)
  if (!each && !common && !/단체|단체복|유니폼|입장료|티켓|옷값|티셔츠|티샤츠/.test(s)) return null
  if (each && common) return null
  const pool = b.won(/회비/.test(s) ? '남은_회비' : '공동_자금', 50000)
  const people = b.count('인원', 5, '>0')
  const cost = common ? b.won('총비용', 90000) : b.won('인당_가격', 18000) + '*' + people
  const total = adjusted(s, b, cost)
  const difference = 'max(0,' + total + '-' + pool + ')'
  return b.result(
    'shortfall',
    '한 명당 추가 부담금',
    difference + '/' + people,
    '공동 자금을 먼저 쓰고 부족한 금액만 똑같이 분담'
  )
}

// A contribution is per member, while a room rental or meal is a
// common expense. Preserve a negative balance to show a shortfall.
function pooled(s, b) {
  if (!/회비|참가비|참여비|분담금|모금액|모은돈|걷은돈|걷을돈|모임비/.test(s)) return null
  if (/매달|매월|월회비|연회비|나누|나눠|돌려|환불|더치|내야|걷어야|얼마씩/.test(s)) return null
  const perPerson =
    /인당|명당|사람당|각자|한명씩|한사람씩|회원당|인원|참석자수|참가자수|회원수|사람수|다들|다같이|똑같이|동일하게|같은금액|같은액수|씩내/.test(
      s
    )
  // The purpose of the remaining balance can itself be a cost noun.
  // A subject or destination immediately before the question is a target.
  const clause = s.replace(/(?:장소|공간)대여[비료]/g, '대관료')
  let purpose
  const expenses = [
    [/대관(?:비|료)|장소(?:비|대여|임대)|대실료|공간대여|방값/, '대관료'],
    [/(?<!간)식비|식사비|밥값|음식값|음식비|저녁값/, '식비'],
    [/(?:간식|다과)(?:비|값)?/, '간식비'],
    [/음료(?:비|값)?|커피값/, '음료비'],
    [/(?:숙박|숙소)(?:비|값)?/, '숙박비'],
    [/교통비|버스비|차량비/, '교통비'],
    [/주차비|주차료/, '주차비'],
    [/재료비|준비물|준비비/, '재료비'],
    [/대여료|대여비|렌탈비/, '대여료'],
    [/운영비|진행비/, '운영비'],
    [/고정비/, '고정비'],
  ].filter(([pattern, label]) => {
    const match = clause.match(pattern)
    if (!match) return false
    const tail = clause.slice(match.index + match[0].length)
    if (
      !/^(?:가|이|은|는|로|으로|에)(?:총|다합쳐서|모두|대략)?(?:얼마|남|쓸수|쓸돈|쓸금액)/.test(
        tail
      )
    )
      return true
    purpose = label
    return false
  })
  if (!expenses.length && !purpose && /빼|뺀|남|쓰고|쓴돈|쓰면|지출|비용|잔액/.test(s))
    expenses.push([null, '지출'])
  if (!perPerson && !expenses.length) return null
  let total = perPerson ? b.won('인당_회비') + '*' + b.count('인원') : b.won('모은_금액', 50000)
  for (const [, label] of expenses) total += '-' + b.won(label, 5000)
  return b.result(
    'fund',
    purpose ? '남은 ' + purpose : expenses.length ? '남은 금액' : '모인 금액',
    total,
    expenses.length ? '공동 비용은 한 번만 차감 · 부족하면 음수' : '모두 같은 금액을 낼 때'
  )
}

// Sum charges with a shared billing period before applying the duration.
// One-time expenses stay outside the product and any subsequent split.
function recurring(s, b) {
  const rent = /월세|월임대료/.test(s)
  const monthly =
    rent || /매달|달마다|매월|월마다|월요금|월정액|월이용료|월구독료|월회비|한달에/.test(s)
  const daily = /매일|날마다|하루|일일요금|일일비용/.test(s)
  const weekly = /매주|주마다|일주일에/.test(s)
  if (+monthly + +daily + +weekly !== 1) return null
  if (
    /이자|이득|대신|구입|구매|몇달|몇개월|나을|위약|절약|환불|바꾸|몇주|인상|얼마씩|회수|저축|임금|월급|시급|매출|수익|제외한|남는돈/.test(
      s
    )
  )
    return null
  const period = monthly ? '월' : daily ? '하루' : '주'
  const span = monthly ? '개월' : daily ? '일수' : '주'
  const charges = [
    [/구독/, '구독료'],
    [/관리비/, '관리비'],
    [/공과금/, '공과금'],
    [/통신비|휴대폰요금|핸드폰요금/, '통신비'],
    [/교통비|(?<!주)차비|버스비/, '교통비'],
    [/주차비|주차료/, '주차비'],
    [/숙박비|숙소비/, '숙박비'],
    [/(?<!간)식비|식대|밥값|식사비|점심값/, '식비'],
    [/간식비|간식값/, '간식비'],
    [/커피값|커피비/, '커피값'],
    [/회비/, '회비'],
    [/생활비/, '생활비'],
  ].filter(([pattern]) => pattern.test(s))
  if (
    !rent &&
    !charges.length &&
    !/요금|비용|사용료|이용료|월정액|렌탈|할부|대여료|임대료|지출액/.test(s)
  )
    return null
  const items = charges.map(([, key]) => b.won(period + '_' + key, 5000))
  if (rent) items.unshift(b.won('월세', 500000))
  if (!items.length) items.push(b.won(period + '_요금', 15000))
  const fixed = /가입비|설치비|초기비|보증금|등록비|입회비/.test(s)
  let amount = '(' + items.join('+') + ')'
  if (monthly && /연간|일년|한해/.test(s)) amount += '*12'
  else if (
    /기간|개월|달간|동안|총액|총비용|전체|일수|주수|며칠간|여러날/.test(s) ||
    (!rent && fixed)
  )
    amount += '*' + b.count('이용_' + span, daily ? 7 : 6)
  amount = markedDown(s, b, amount)
  if (tax.test(s)) amount += '*(1+' + b.rate('세율') + ')'
  if (/가입비|등록비|입회비/.test(s)) amount += '+' + b.won('가입비')
  if (/설치비|초기비/.test(s)) amount += '+' + b.won('설치비', 30000)
  if (/보증금/.test(s) && !/돌려|제외|뺀|빼/.test(s)) amount += '+' + b.won('보증금', 1000000)
  return payable(s, b, 'recurring', amount, period + ' 비용 합산 · 초기 비용은 한 번만 반영')
}

function adjusted(s, b, amount, net = false) {
  amount = markedDown(s, b, amount)
  if (surcharge.test(s)) amount += '*(1+' + b.rate('할증률', 20, null) + ')'
  amount = commission(s, b, amount, net ? '-' : '+')
  if (tax.test(s)) amount += (net ? '*(1-' : '*(1+') + b.rate('세율') + ')'
  if (/팁/.test(s)) amount += '*(1+' + b.rate('팁_비율') + ')'
  if (freight.test(s)) amount += (net ? '-' : '+') + b.won('배송비', 3000)
  return amount
}

// Prices by weight, volume or length accept fractional quantities.
// Identify the quoted unit separately from the unit on the scale.
function measuredPrice(s, b) {
  if (
    !/가격|단가|금액|요금|비용|얼마|값|정가|계산|결제|무게|중량|(?:킬로|키로|킬러|키러|그램|리터)당$/.test(
      s
    )
  )
    return null
  if (
    /기본료|기본요금|무료|연비|주유|주행|속도|거리|운행|택시|버스|이동|킬로미터|키로미터|[kK][mM]당|평방|제곱|세제곱|면적|넓이|부피당|농도|환율|환전|원가|이익|매출/.test(
      s
    )
  )
    return null
  if (/살수|몇그램까지|단가(?:는|를|가)얼마|단가를구|총액에서|얼마나살/.test(s)) return null
  const units = [
    [/킬로그램|키로그램|킬로그람|키로그람|킬로|키로|킬러|키러|kg|㎏/gi, 'kg', '무게', 1000],
    [/그램|그람|g/gi, 'g', '무게', 1],
    [/밀리리터|미리리터|ml|㎖/gi, 'mL', '용량', 1],
    [/리터|l|ℓ/gi, 'L', '용량', 1000],
    [/센티미터|센티|cm/gi, 'cm', '길이', 1],
    [/미터|m/gi, 'm', '길이', 100],
  ]
  // Remove longer units first so 킬로그램 isn't also read as 그램.
  const rates = []
  const measures = []
  let rest = s
  for (const [pattern, unit, quantity, scale] of units) {
    rest = rest.replace(pattern, (word, index) => {
      const tail = rest.slice(index + word.length)
      const target = /^(?:당|마다|에얼마|가격|단가|에파는)/.test(tail) ? rates : measures
      target.push({ unit, quantity, scale })
      return '_'
    })
  }
  if (!rates.length) return null
  const rate = rates[0]
  const amount = measures[0] ?? rate
  if (
    rates.some((v) => v.unit !== rate.unit) ||
    measures.some((v) => v.unit !== amount.unit || v.quantity !== rate.quantity)
  )
    return null
  if (/몇(?:킬로|키로|그램|리터|미터)(?:야|인가요|살|사면|까지|지|일까|필요)/.test(s)) return null
  const price = b.won(rate.unit + '당_가격', rate.scale === 1 ? 5 : 3000)
  const size = b.input(amount.quantity + '_' + amount.unit, amount.scale === 1 ? 500 : 2.5)
  const ratio = amount.scale / rate.scale
  const base = price + '*' + size + (ratio === 1 ? '' : '*' + ratio)
  const total = adjusted(s, b, base)
  return payable(
    s,
    b,
    'measure',
    total,
    rate.unit + '당 가격에 실제 ' + rate.quantity + ' 적용 · 소수 입력 가능'
  )
}

// Cash tendered and the amount due are two different quantities. With
// both present the recognizer may still be waiting for the word "change".
function changeDue(s, b) {
  const paid = /낸돈|낸금액|지불한|건넨|내민|준돈|받은돈|받은현금|낸현금|지폐|현금으로내/.test(s)
  const price =
    /(?:물건|상품|물품|장본|음식|밥)(?:값|갑|껄|걸|가격|금액)|구매금액|대금|가격|총액|청구액|요금/.test(
      s
    )
  const change = /거스름|거슬러|거슬릴|거스럼|거슬음|잔돈/.test(s)
  if (!(paid && price) && !(change && (paid || price || /현금|장봤|장보|계산대|계산해/.test(s))))
    return null
  if (/환전|환율|돌려준|환불|보증금|계약금|현금영수증|동전|몇장|나눠|나누|받은거스름/.test(s))
    return null
  const tendered = b.won('낸_돈', 20000)
  const goods =
    /단가|개당|장당/.test(s) && /수량|개수|갯수|장수/.test(s)
      ? b.won('개당_가격', 2000) + '*' + b.count('수량')
      : b.won('물건값')
  const due = adjusted(s, b, goods)
  b.guards.add(tendered + '>=(' + due + ')')
  return b.result(
    'change',
    '거스름돈',
    tendered + '-(' + due + ')',
    '낸 돈이 결제 금액 이상일 때 차액 계산'
  )
}

const bonus =
  /덤|증정|사은품|공짜|무상|보너스|서비스로|추가로받|더받|끼워주|무료(?!배송|배달|체험|시간|주차)/

// The retailer charges only for the paid units. Spread that expense
// across all units received, retaining fractional won in the unit price.
function effectivePrice(s, b) {
  if (
    /몇개더|할인[율률]을구|이익|매출|운임|사용량|포인트|마일리지|무료시간|기본료|분당|시간당/.test(
      s
    )
  )
    return null
  const perItem = s.match(
    /(묶음|봉지|상자|박스|팩|병|캔|잔|장|권|개|통|봉|입|세트)(?:당|마다)/
  )?.[1]
  const unit = perItem ?? '개'
  const purchase =
    /정가|단가|가격|원가|구매|구입|돈을?(?:내|주)|유료|유상|지불|결제|샀|산셈|산수량/.test(s)
  const basis = perItem || /하나당|한개에|단가|얼마꼴|산셈|평균가격/.test(s)
  if (!purchase || !basis) return null
  const total =
    /결제(?:한)?(?:총액|금액)|지불(?:한)?(?:총액|금액)|총구매액|총구입비|총비용|총낸돈/.test(s)
  const price = total ? b.won('결제_금액') : b.won(unit + '당_정가', 2000)
  const paid = b.count('구매_수량_' + unit, 4)
  const extra = b.count('증정_수량_' + unit, 1)
  const all = '(' + paid + '+' + extra + ')'
  b.guards.add(all + '>0')
  const amount = total ? price : adjusted(s, b, price + '*' + paid)
  return b.result(
    'unitPrice',
    unit + '당 실질 가격',
    '(' + amount + ')/' + all,
    '결제 금액을 증정품까지 포함한 전체 수량으로 나눈 값'
  )
}

// A relative child fare shares the adult price. Independent fares
// receive independent price fields. Counts remain editable in both cases.
function fares(s, b) {
  if (!/어른|성인|대인/.test(s) || !/어린이|아이|아동|소인|청소년|학생/.test(s)) return null
  if (!/요금|가격|입장료|관람료|표값|티켓|운임|표를|반값|절반/.test(s)) return null
  if (/무료|면제|나이|몇살|어른은반값|성인은반값/.test(s)) return null
  const teen = /청소년|학생/.test(s)
  if (teen && /어린이|아이|아동|소인/.test(s)) return null
  const youth = teen ? '청소년' : '어린이'
  const half = /절반|반값|반갑|반가격|반액|의반/.test(s)
  const adult = b.won('성인_요금')
  const child = half ? adult + '/2' : b.won(youth + '_요금', 7000)
  const adults = b.count('성인_수', 2)
  const children = b.count(youth + '_수', 1)
  const subtotal = '(' + adult + '*' + adults + '+' + child + '*' + children + ')'
  const amount = adjusted(s.replace(/(?:반값|반액|절반)할인/g, ''), b, subtotal)
  const note = half ? youth + ' 요금은 성인 요금의 절반' : '연령별 요금에 해당 인원수를 곱해 합산'
  return payable(s, b, 'fares', amount, note)
}

function checkout(s, b) {
  // Leave plain bills and discount reversals to the arithmetic solver.
  const vat = /부가세|부가가치세/.test(s)
  const net =
    /실수령|세후|원천징수|공제|남는|남아|남을/.test(s) ||
    (!coupon.test(s) && /떼[면고]|(?<!결)제[하한]|차감|빼고|빼면|뺀/.test(s))
  const prices = /단가|개당|장당|권당|수량|개수|갯수|한개가격|하나에|하나당|한개에/.test(s)
  const deposit = /계약금|선금|예약금|선납금|선불금|보증금/.test(s)
  const share = split.test(s) || halves.test(s)
  const premium = surcharge.test(s)
  const limited = capped(s)
  const steps =
    /연속|중복|추가할인|또할인|한번더|이중|(?:퍼센트|할인[율률]).*(?:퍼센트|할인[율률])|할인.*(?:또|추가로|한번더).*할인/.test(
      s
    )
  const extra = fee.test(s) || tax.test(s) || /팁/.test(s)
  if (
    vat &&
    /공급가|세전|부가세(?:는|가|만|액)|부가가치세액/.test(s) &&
    /포함|세후|빼면|제외|역산/.test(s) &&
    !prices &&
    !discount.test(s)
  ) {
    const value = b.won('세금_포함_금액', 11000)
    const base = value + '/(1+' + b.rate('세율') + ')'
    const askTax = !/공급가|세전/.test(s)
    return b.result(
      'vat',
      askTax ? '부가세' : '공급가액',
      askTax ? value + '-' + base : base,
      '세금 포함 금액을 기준으로 역산 · 세율은 %'
    )
  }
  if (!limited && /정가를|할인전|원래가격|세전금액을구/.test(s)) return null
  if (
    !limited &&
    discount.test(s) &&
    /할인액|할인금액|할인되는금액|얼마나싸|얼마나아끼/.test(s) &&
    !/쿠폰|적용|빼고|빼면|최종|결제|배송/.test(s)
  )
    return b.result(
      'discount',
      '할인 금액',
      b.won('정가') + '*' + b.rate('할인율', 20),
      '정가 기준 · 할인율은 %'
    )
  if (
    !deposit &&
    !limited &&
    !premium &&
    !coupon.test(s) &&
    !(discount.test(s) && (steps || (prices && !/할인[율률]|쿠폰/.test(s)))) &&
    !(extra && (prices || share || freight.test(s) || fee.test(s) || net || /쿠폰/.test(s)))
  )
    return null
  if (
    !limited &&
    !/가격|금액|상품|단가|식사|물건|구매|결제|정산|실수령|잔금|총액|요금|운임|택시비|교통비|차비|지불|나눠|비용|남는돈|팁|주문|배송비|개당|수량/.test(
      s
    )
  )
    return null
  let amount = prices
    ? b.won('개당_가격') + '*' + b.count('수량')
    : b.won(
        limited
          ? '주문_금액'
          : premium
            ? '할증전_금액'
            : net
              ? '세전_금액'
              : discount.test(s)
                ? '정가'
                : '기준_금액',
        50000
      )
  amount = adjusted(s, b, amount, net)
  if (deposit) {
    if (!/잔금|남은|나머지|빼면|뺀|차감|추가로|더내/.test(s)) return null
    const paid = /비율|계약금률|퍼센트/.test(s)
      ? '(' + amount + ')*' + b.rate('선납_비율')
      : b.won('선납금')
    b.guards.add(amount + '>=' + paid)
    return b.result('balance', '남은 잔금', amount + '-' + paid, '총금액에서 이미 낸 금액 차감')
  }
  if (net) return b.result('net', '실수령액', amount, '수수료와 세율(%)은 순서대로 차감')
  if (limited)
    return payable(s, b, 'cap', amount, '할인율(%)로 계산한 금액과 한도 중 작은 금액 차감')
  if (premium) return payable(s, b, 'surcharge', amount, '기준 금액에 할증률(%) 적용')
  return payable(s, b, 'checkout', amount, '비율(%) 순차 적용 후 배송비는 한 번만 합산')
}

export function inferMoney(text) {
  const s = text.replace(/[\s,.?!。]/g, '')
  if (/용돈|가스비|수도요금|출근일|통근일|왕복|등록비.*대여료/.test(s)) {
    const charges = combinedCharges(text, s)
    if (charges) return charges
  }
  return structuredMoney(text) ?? combinedCharges(text, s)
}

function combinedCharges(text, s) {
  if (
    /[\d%₩$€£]|[십백천만억]원|취소|지워|삭제|말고|기록|거스름|대신|할인율|예측|실시간|조회|검색|평균|손익|회수|이익|가격차|지출내역|얼마나걸|달러|유로|엔화|단가|개당|장당|한개에|권당|인당|명당/.test(
      s
    ) ||
    quantities(text).length
  )
    return null
  return components(s, budget())
}

function structuredMoney(text) {
  // Repair clipped currency syllables only in a conversion context.
  // Normalize before grounding so an amount in spoken dollars still
  // prevents placeholder values from taking its place.
  if (/환\s*[율률전산]|원\s*화|(?:우리|한국)\s*돈/.test(text)) {
    text = text
      .replace(/[딸달덜]\s*[러라]|[날달딸]\s*로(?=\s*당)/g, '달러')
      .replace(/원\s*화\s*[율률]/g, '원화환율')
      .replace(/환\s*률/g, '환율')
  }
  // "몇 분은 무료" describes an unknown allowance. Elsewhere "몇 분"
  // can ask for duration, which the forward charge cannot answer.
  const s = text
    .replace(/[\s,.?!。]/g, '')
    .replace(/각각(?=다른|달라|다르고|요금|표값|가격|단가|인원)/g, '')
    .replace(/몇(?=(?:분|시간|건|개|회)(?:까지|동안)?[은는이가]?(?:무료|공짜|면제))/g, '')
  if (
    !/[가-힣]/.test(s) ||
    /[\d%₩$€£]|기록|내역|장부|비교|로그(?![램람])|순위|제일|가장|조회|찾아줘|알아봐|검색|취소|말고|삭제|지워|하지마|실시간|예측|어느|추천|별로|각각|손익분기|본전|회수|증감|성장률|증가율|감소율|몇개|몇장|몇잔|몇명|몇시간|팔아야|최대(?!할인)|최소|누적|목표금액/.test(
      s
    )
  )
    return null
  if (
    /[십백천만억](?:원|달러|엔|유로|퍼센트|프로)|[일이삼사오육칠팔구십](?:년간|년동안|퍼센트|프로|유로|엔화)/.test(
      s
    )
  )
    return null
  const facts = text
    .replace(/세\s*일(?=\s*(?:가|금액|중|하|후|전|상품))/g, '할인')
    .replace(/한\s*(명|번|시간|개|장|벌|킬로그램|키로그램|킬로|키로|리터|미터)\s*당/g, '$1당')
    .replace(/한\s*(장|벌)\s*값/g, '$1당가격')
    .replace(/한\s*개\s*(?:에|가격)/g, '개당')
    .replace(/일\s+한\s*시간/g, '일한시간')
  if (quantities(facts).length) return null
  const b = budget()
  const tips = tipIncome(s, b)
  if (tips) return tips
  if (capped(s) || surcharge.test(s)) return checkout(s, b)
  if (/일당|일급|하루급|받은급여|번돈|받은돈|총급여|품삯/.test(s) && /시간/.test(s))
    return wages(s, b)
  const share = contribution(s, b)
  if (share) return share
  if (/예산/.test(s)) return null
  if (bonus.test(s)) {
    // Extra packaging counters absent from the general quantity parser.
    if (
      /(?:^|\s)(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉|열|[일이삼사오육칠팔구십]+)\s*(?:팩|병|캔|통|봉지|상자|세트)(?!당|에얼마)/.test(
        facts
      )
    )
      return null
    const effective = effectivePrice(s, b)
    if (effective) return effective
  }
  if (/평균/.test(s)) return null
  const change = changeDue(s, b)
  if (change) return change
  // Strong rate + quantity evidence often precedes the question ending.
  if (
    /시급|시간당/.test(s) &&
    /근무|일한|일하|일했|알바|노동|일당|일급|임금|급여|휴게|휴식/.test(s)
  )
    return wages(s, b)
  const bill = pooled(s, b) ?? usageBill(s, b) ?? measuredPrice(s, b) ?? fares(s, b)
  if (bill) return bill
  if (
    /환율|환전|환산|원화|한국돈|우리돈/.test(s) &&
    /환전|환산|바꾸|바꿔|결제|구매|가격|수수료|원화|한국돈|우리돈|가진|보유한/.test(s)
  )
    return exchange(s, b)
  if (/원금|예금/.test(s) && /금리|이자율|이율|복리|단리/.test(s)) return interest(s, b)
  if (
    coupon.test(s) &&
    /주문|배송|상품|구매|결제|나눠|수량/.test(s) &&
    !/판매|매출|원가|이익/.test(s)
  )
    return checkout(s, b)
  if (/기간|개월|달간|동안|일수|주수|여러날|며칠간|연간|초기비|가입비|설치비/.test(s)) {
    const cost = recurring(s, budget())
    if (cost) return cost
  }
  if (
    !/얼마|최종가격|결제금액|계산|구하|구해|알고|궁금|보여|알려|받을|받나|내야|남을|실수령|총액|총비용|총매출|합쳐|합산|다합|모두합|총합|이익|순익|마진[률율]|수익[률율]|잔금/.test(
      s
    )
  )
    return null
  if (/환율|환전|원화|달러|엔화|유로|위안|파운드/.test(s)) return exchange(s, b)
  if (/이자|금리|단리|복리|원리금|연이율/.test(s)) return interest(s, b)
  if (/급여|월급|연봉|시급|일당|일급|임금|알바비/.test(s)) return wages(s, b)
  return trade(s, b) ?? recurring(s, b) ?? checkout(s, b)
}
