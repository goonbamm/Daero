// Make a small quantity graph from Korean evidence. All expressions are
// composed from internal symbols. User text never becomes executable source.
import { quantities } from './ground.js'
import { conversion } from './conversion.js'

function calculation(kind) {
  const fields = new Map()
  const guards = new Set()
  function input(label, value, min = '>=0') {
    fields.set(label, value)
    guards.add(label + min)
    return label
  }
  function fraction(numerator, denominator, rounding) {
    guards.add('(' + denominator + ')>0')
    const quotient = '(' + numerator + ')/(' + denominator + ')'
    return rounding ? rounding + '(' + quotient + ')' : quotient
  }
  function show(target, expr, note) {
    const lines = [
      'section ' + note,
      ...Array.from(fields, ([key, value]) => 'num ' + key + ' = ' + value),
      'let _valid = ' + [...guards].join(' && '),
      'show ' + target + ' = _valid ? round(' + expr + ',8) : "—"',
      'alert !_valid => "입력값과 계산 조건을 확인하세요"',
    ]
    return { lines, cues: ['arithmetic:' + kind, 'ask:' + target], confidence: 0.9 }
  }
  return { input, fraction, show, guards }
}

function adjustments(s) {
  if (/팁/.test(s) && /식사|식당|음식|밥값|달러|유로|엔화/.test(s)) return null
  // Each percentage modifies the balance left by the previous step.
  // Inversion is only valid when no fixed fees have been left out.
  const factors = []
  const discount = /할인|세일/.test(s)
  const fee = /수수료/.test(s)
  const tax = /세금|부가세|세율|부가가치세/.test(s)
  const tip = /팁/.test(s)
  const upward = /인상|상승/.test(s)
  const downward = /하락|(?<!할)인하(?:율|률|전|후|된|한|하면|했)/.test(s)
  const inverse = /원래|정가|할인전|세전|인상전|인하전|기존가격|처음가격/.test(s)
  const later = /세일가|할인가|할인된|할인후|세후|인상된|인상후|인하후|최종가격|수령액/.test(s)
  if (!(discount || fee || tax || tip || upward || downward)) return null
  if (
    /나누|정산|인당|각자|배송|쿠폰|중복|추가할인|비교|원가|이익|면세|연속|할인금액|할인액/.test(s)
  )
    return null
  if (upward && downward) return null
  const { input, fraction, show, guards } = calculation('percent')
  if (
    discount &&
    !fee &&
    !tax &&
    !tip &&
    inverse &&
    later &&
    /(?:할인율|할인률|몇퍼센트)(?:이|은|가)?(?:얼마|궁금|알고|몫|몇|일까|인지|야)|몇퍼센트(?:나|가|를)?(?:할인|세일|깎)/.test(
      s
    )
  ) {
    const base = input('정가_원', 10000, '>0')
    const reduced = input('할인가_원', 7500)
    guards.add(reduced + '<=' + base)
    return show(
      '할인율 · %',
      '100*(1-' + reduced + '/' + base + ')',
      '정가를 기준으로 할인 비율 계산'
    )
  }
  // A mention of the original cost alone does not imply inversion.
  const reverse =
    inverse &&
    later &&
    /(?:원래|정가|할인전|세전|기존가격|처음가격|인상전|인하전)(?:의|물건|상품|판매|구매|가격|금액|은|는|이|가|를|을|값|얼마|궁금|알|뭘|구|찾|계산|$)/.test(
      s
    ) &&
    !/(정가|원래가격).*(?:할인후|할인가|세일가|인상후|최종가)/.test(s)
  if (inverse && !reverse && !later) return null
  if (!reverse && !/얼마|가격|금액|최종|실수령|내야|지불|결제|계산|알고|받을/.test(s)) return null
  if (!reverse && /(?:율|률|퍼센트)(?:이|은|가)?(?:얼마|일까|궁금|몇)/.test(s)) return null
  if (fee && !/수수료율|수수료률|퍼센트|제하고|떼|빼|실수령/.test(s)) return null
  const base = discount ? '정가' : fee ? '판매가' : tax ? '공급가액' : '기존_가격'
  const final = fee ? '실수령액' : tax || tip ? '최종_결제금액' : discount ? '할인가' : '변경_가격'
  const value = input((reverse ? final : base) + '_원', 10000)
  function change(label, sign, example) {
    const pct = input(label, example)
    if (sign === '-') guards.add(pct + '<=100')
    factors.push('(1' + sign + pct + '/100)')
  }
  if (discount) change('할인율', '-', 20)
  if (upward) change('인상률', '+', 5)
  if (downward) change('인하율', '-', 5)
  if (fee) change('수수료율', '-', 5)
  if (tax) change('세율', '+', 10)
  if (tip) change('팁_비율', '+', 10)
  const scale = factors.join('*')
  return show(
    (reverse ? base : final) + ' · 원',
    reverse ? fraction(value, scale) : value + '*' + scale,
    '비율은 %로 입력 · ' + (reverse ? '적용 전 금액 역산' : '각 비율을 차례로 적용')
  )
}

// A recurring cost or saving is a rate. Work backwards to solve for a
// duration, distinguishing a saving from the gross rental cost.
function recovery(s) {
  const rent = /대여|대여료|렌탈|렌트|임대|빌리|빌려/.test(s)
  const buy = /구매|구입|매입|사버리|사는게|산다면|사면|샀|구입비|초기비|설치비|투자/.test(s)
  const saving = /절약|절감|아끼|아낄/.test(s)
  const monthly = /월|달/.test(s)
  const yearly = /연간|매년|몇년|해마다/.test(s)
  if (!buy || !(rent || saving) || monthly === yearly || /이자|수익률|보증금|중고|감가/.test(s))
    return null
  if (
    !/회수|본전|걸리|걸릴|몇달|몇개월|몇년|이득|유리|손익|언제|얼마만/.test(s) &&
    !(rent && /대신|비교/.test(s))
  )
    return null
  const { input, fraction, show } = calculation('duration')
  const period = monthly ? '월' : '연간'
  const price = input((rent ? '구매' : '초기') + '_비용_원', 120000)
  const saved = input(period + (rent ? '_대여료_원' : '_절약액_원'), 20000)
  const upkeep = /유지|관리비|운영비/.test(s) ? input(period + '_유지비_원', 1000) : null
  const rate = upkeep ? saved + '-' + upkeep : saved
  return show(
    '비용 회수 기간 · ' + (monthly ? '개월' : '년'),
    fraction(price, rate, 'ceil'),
    '순절약액이 양수일 때 첫 회수 시점 · 이자와 잔존 가치 제외'
  )
}

function allocation(s) {
  const material = /원단|천을|옷감|가죽|목재|실타래|리본|끈을|재료|밀가루|반죽|보유량|재고/.test(s)
  if (
    /잔액|충전금|교통카드|선불카드|남은금액/.test(s) &&
    /몇번|몇회|횟수|최대/.test(s) &&
    /요금|타|탈|이용|사용|가격/.test(s) &&
    !/추가|환승|할인/.test(s)
  ) {
    const { input, fraction, show } = calculation('capacity')
    const credit = input('잔액_원', 10000)
    const cost = input('회당_요금_원', 1500)
    return show(
      '최대 이용 횟수 · 회',
      fraction(credit, cost, 'floor'),
      '각 회차에 동일한 요금을 한 번 지불'
    )
  }
  const budget = /예산|가진돈|남은돈|소지금/.test(s)
  const packageUnit = /봉지|상자|박스|묶음|포대|병에|포장|나누어담|나눠담|담으/.test(s)
  const count =
    /몇(?:개|대|명|장|벌|회|상자|봉지|박스|병|인분|조각|묶음|포대|세트|잔|통|번|권)|최대수량|몇이나/.test(
      s
    )
  if (!count || /가로|세로|지름|둘레|넓이|면적|최소판매|본전|승률|남았/.test(s)) return null
  if (!material && !budget && !packageUnit) return null
  if (
    packageUnit &&
    !budget &&
    ((/리터|mL|ml/.test(s) && /나누|나눠|똑같이|균등/.test(s)) ||
      (/남아|남을|남는|남지|남나/.test(s) && /필요|사야|구매|주문|구입/.test(s)))
  )
    return null
  if (material && /(?:과|와|하고|랑|및|,).{1,10}(?:으로|가지고|있어)/.test(s)) return null
  const fullPacks = packageUnit && /꽉|가득|온전|빈틈없이|완전히|남김없이채|채울수|채우면몇/.test(s)
  const whole = fullPacks || /최대|만들|제작|모자|자를|자르|살수|구입|살까|가능|뽑|만드/.test(s)
  const cover = !whole && packageUnit && /필요|담|나누|포장|주문|구매/.test(s)
  if (!whole && !cover && !budget) return null
  const { input, fraction, show, guards } = calculation(cover ? 'coverage' : 'capacity')
  const unit = budget
    ? '원'
    : /원단|옷감|실타래|리본|끈을|목재/.test(s)
      ? 'm'
      : /밀가루|반죽|무게|그램/.test(s)
        ? 'g'
        : /물|우유|용량|리터/.test(s)
          ? 'L'
          : '개'
  const item = s.match(/몇(벌|명|장|회|인분|세트|잔|권|대|조각)/)?.[1] ?? '개'
  const box = s.match(/몇(상자|봉지|박스|병|묶음|포대|통)/)?.[1] ?? '상자'
  const part = cover || fullPacks ? box : item
  const label = budget
    ? '예산'
    : cover || fullPacks
      ? '전체_수량'
      : '보유_' + (unit === 'm' ? '길이' : '재료량')
  let available = input(label + '_' + unit, budget ? 30000 : 20)
  const extra = s.match(/배송비|교통비|기본료|입장료|고정비|택배비/)?.[0]
  if (budget && extra) {
    const fee = input(extra + '_원', 3000)
    guards.add(available + '>=' + fee)
    available += '-' + fee
  }
  const per = input(
    part + '당_' + (budget ? '가격' : cover || fullPacks ? '용량' : '소모량') + '_' + unit,
    budget ? 2000 : 3
  )
  return show(
    (cover ? '필요' : '최대') + ' 수량 · ' + part,
    fraction(available, per, cover ? 'ceil' : 'floor'),
    cover ? '남는 분량도 한 묶음으로 계산' : '같은 단위로 입력 · 온전한 수량만 계산'
  )
}

// Compose a base charge, variable quantities, adjustments, and the
// number sharing the final cost. Each feature can occur independently.
const fixedCharges = [
  [/배송비|택배비|배달비|운송비/, '배송비'],
  [/기본료|기본요금|기본비/, '기본요금'],
  [/대여료|대관료|장소비|대관비/, '대관료'],
  [/고정비/, '고정비'],
  [/교통비|(?<!주)차비/, '교통비'],
  [/설치비|가입비/, '초기비용'],
]
const unitCharges = [
  [/시급|시간당|한시간에|한시간마다/, '시간당_요금', '이용_시간'],
  [/일당|하루에|하루당|하루요금/, '하루_요금', '일수'],
  [/인당|명당|사람당|한명에/, '인당_요금', '인원'],
  [/분당|일분에/, '분당_요금', '이용시간_분'],
  [/킬로미터당|킬로당|키로당/, '거리당_요금', '거리_km'],
  [/킬로그램당|키로그램당/, '단가', '무게_kg'],
  [/박당|하룻밤/, '일박_요금', '숙박_일수'],
  [/개당|장당|권당|대당|한개에|한장에|한개가격|한장가격|단가|수량/, '개당_가격', '수량'],
]
// Invert a total once the question selects a unit instead of a total.
// Separate fixed costs first, then distribute only the billable amount.
function unitPrice(s) {
  // An advertised number of uses is a divisor, not a request for a counter.
  if (
    /횟수|몇번|몇회/.test(s) &&
    /회당|한번당|할때마다|쓸때마다|사용가능|한번에|한번쓸|매번|사용할때/.test(s) &&
    /금액|비용|가격|요금|얼마꼴|구입비|회비|값이/.test(s) &&
    !/기간|개월|추가비|손익|시간당|비교|어느|총얼마|남은|얼마나쓸/.test(s)
  ) {
    const { input, fraction, show, guards } = calculation('unitPrice')
    const price = input('전체_가격_원', 20000)
    const times = input('사용_횟수', 50, '>0')
    guards.add('floor(' + times + ')==' + times)
    return show('회당 비용 · 원', fraction(price, times), '매번 같은 양을 사용하는 경우')
  }
  if (/수익|이익|마진|무료|어느|제일|기름|연비|분배|환율|할인|전력|시간당|시급|세금|고정비/.test(s))
    return null
  const unit = s.match(
    /(?:한|일)?(개|장|병|봉지|상자|명|인|사람|권|리터|킬로그램|그램|박)(?:당|에|씩|의)?(?:가격|단가|금액|요금|얼마|몇원|비용|꼴)/
  )?.[1]
  if (!unit || !/하나|한|당|평균|단가|일인|씩/.test(s)) return null
  const people = /명|인|사람/.test(unit)
  if (!/총|전체|결제|합계|묶음|세트|한명당|한사람당|인당|더치페이|나눠|나누|갯수|개수|수량/.test(s))
    return null
  if (/단가와|단가를|시간당|인당요금|인당가격|총얼마|모두얼마|몇개나|몇명이/.test(s)) return null
  const { input, guards, show, fraction } = calculation('unitPrice')
  let total = input(people ? '전체_비용_원' : '총_가격_원', 30000)
  if (/배송비|배달비|택배비/.test(s)) {
    if (/빼|제외|포함된/.test(s)) return null
    total += '+' + input('배송비_원', 3000)
  }
  const n = input(
    people
      ? '인원'
      : unit === '그램'
        ? '무게_g'
        : unit === '킬로그램'
          ? '무게_kg'
          : unit === '리터'
            ? '용량_L'
            : '총_수량_' + unit,
    4,
    '>0'
  )
  if (!/그램|리터/.test(unit)) guards.add('floor(' + n + ')==' + n)
  return show(
    (people ? '한 명당 금액' : unit + '당 가격') + ' · 원',
    fraction(total, n),
    '같은 단위로 균등 분배'
  )
}

function bill(s) {
  if (!/금액|비용|요금|가격|단가|얼마|지불|계산|총액|내야|정산|나누|나눠/.test(s)) return null
  if (
    /몇개|몇장|몇시간|몇명|매출|남은|이익|이윤|본전|손익|단가가얼마|예산|권당얼마|연비|낮은|어느|대신|농도|할인전|부피|전력|면적|넓이/.test(
      s
    )
  )
    return null
  const share = /나누|나눠|각자|더치페이|똑같이|균등|한명당얼마|한사람당얼마/.test(s)
  const fixed = fixedCharges.filter(([pattern]) => pattern.test(s))
  const variable = unitCharges.filter(
    ([pattern, , label]) => pattern.test(s) && !(share && label === '인원')
  )
  if (variable.length > 1 || (!variable.length && !fixed.length)) return null
  if (!/총|합|들까|드나|얼마|계산|청구|지불|내야|나눠|나누|비용|정산|결제/.test(s)) return null
  if (/인원수|몇명이/.test(s) && !share && !variable.length) return null
  const { input, fraction, show, guards } = calculation('bill')
  let cost
  if (variable.length) {
    const [, price, amount] = variable[0]
    const salary = price === '시간당_요금' && s.includes('시급')
    const count = input(salary ? '근무_시간' : amount, 5)
    if (/수량|인원|일수/.test(amount)) guards.add('floor(' + count + ')==' + count)
    cost = input((salary ? '시급' : price) + '_원', 1000) + '*' + count
  } else {
    if (!share && !/상품|음식|식사|물건|주문|숙박|음료|식비/.test(s)) return null
    cost = input(/식사|음식|식비/.test(s) ? '식사비_원' : '상품_금액_원', 25000)
  }
  if (/할인율|할인률/.test(s)) {
    const pct = input('할인율', 10)
    guards.add(pct + '<=100')
    cost += '*(1-' + pct + '/100)'
  } else if (/할인|쿠폰/.test(s)) {
    if (!/할인액|할인금액|쿠폰/.test(s)) return null
    const cut = input('할인액_원', 500)
    guards.add(cost + '>=' + cut)
    cost += '-' + cut
  }
  if (/세금|부가세|팁|수수료/.test(s)) return null
  for (const [, label] of fixed) cost += '+' + input(label + '_원', 3000)
  if (share) {
    const count = input('인원', 4, '>0')
    guards.add('floor(' + count + ')==' + count)
    cost = fraction(cost, count)
  }
  return show(
    share ? '한 명당 금액 · 원' : '총 금액 · 원',
    cost,
    (share ? '균등 분배 · ' : '') +
      (fixed.length ? '고정 비용은 한 번만 합산' : '단가가 일정한 경우')
  )
}

// The target and observation determine whether to solve a ratio for its
// numerator, divisor, or number of whole periods. Units remain editable.
function pace(s) {
  const reading = /페이지|쪽수|몇쪽|장씩|책을|독서/.test(s)
  const production = /생산|제작|처리|작업|만들|포장|인쇄|출력/.test(s)
  const learning = /공부|단어|문제집|학습|외우/.test(s)
  const saving = /목표금액|저금|저축|모으|모을|모아|모았/.test(s)
  if (Number(reading) + Number(production) + Number(learning) + Number(saving) !== 1) return null
  if (
    /매번|기록|체크|표시|언제까지|달성률|나아|전력|함께|동시|수입|단축|이자|최대|쉬는|주말|이틀|반씩|몇명/.test(
      s
    )
  )
    return null
  const periods = [
    [/일주일|매주|몇주|주당/, '주', '한주'],
    [/매달|매월|개월|몇달|한달에/, '개월', '한달'],
    [/매일|하루|며칠|몇일|일수|날마다/, '일', '하루'],
    [/시간당|한시간|몇시간/, '시간', '시간'],
    [/분당|몇분/, '분', '분'],
  ].filter(([p]) => p.test(s))
  if (periods.length !== 1) return null
  const [, time, each] = periods[0]
  const askTime = /며칠|몇일|몇주|몇달|몇개월|몇시간|몇분|얼마나걸|걸리는시간|필요한시간/.test(s)
  const askRate =
    /(하루|주|시간|달|분)(?:마다|에|당|씩)?(?:몇|얼마)|씩(?:해야|모아|읽어|공부|풀어|만들어)/.test(
      s
    )
  if (askTime === askRate) return null
  const { input, fraction, show } = calculation('pace')
  const unit = reading ? '쪽' : saving ? '원' : learning && /문제/.test(s) ? '문제' : '개'
  const fullLabel = reading ? '전체_페이지' : saving ? '목표_금액' : '전체_수량'
  const remaining = /남은|남아/.test(s)
  let amount = input((remaining ? '남은_분량' : fullLabel) + '_' + unit, saving ? 500000 : 150)
  if (
    !remaining &&
    /이미|지금까지|완료한|현재까지|중간까지|읽다가?말|읽은|해놓은|해둔|모아둔|모은돈|모았|진도|풀다가?말|푼문제/.test(
      s
    )
  )
    amount +=
      '-' +
      input(
        (saving ? '현재_금액' : reading ? '이미_읽은_쪽수' : '완료한_분량') + '_' + unit,
        saving ? 10000 : 30
      )
  const scale = askTime
    ? input(
        each + (saving ? '_저축액_' : reading ? '_독서량_' : '당_분량_') + unit,
        saving ? 50000 : 20
      )
    : input('남은_기간_' + time, 7)
  const discrete = askTime ? !/시간|분/.test(time) : true
  return show(
    askTime
      ? (time === '일' ? '필요한 일수' : '필요한 기간') + ' · ' + time
      : each + '당 필요량 · ' + unit,
    fraction('max(0,' + amount + ')', scale, discrete ? 'ceil' : null),
    '일정한 속도 기준' + (discrete ? ' · 소수점 올림' : '')
  )
}

// Totals and averages can be reconstructed from a value and its weight.
// Increment, combine and target inversion share the same weighted sum.
function summary(s) {
  if (/비교|순위|어느|기록|빼고|제외|학점|중간고사.*기말고사|성적표/.test(s)) return null
  if (/일교차|최고기온.*최저기온|최저기온.*최고기온/.test(s)) {
    const { input, guards, show } = calculation('range')
    const high = input('최고_기온_섭씨', 10, '>=-273.15')
    const low = input('최저_기온_섭씨', -1, '>=-273.15')
    guards.add(high + '>=' + low)
    return show('일교차 · °C', high + '-' + low, '같은 날의 최고 기온과 최저 기온 · 영하는 음수')
  }
  if (
    /승률|승리비율|이긴비율|이긴경기.*몇퍼센트/.test(s) &&
    /진경기|패배|패한|승패|무승부가없|비긴적이없|비기지않/.test(s)
  ) {
    const { input, guards, fraction, show } = calculation('share')
    const count = (key, n) => {
      const field = input(key, n)
      guards.add('floor(' + field + ')==' + field)
      return field
    }
    const wins = count('이긴_경기수', 5)
    const losses = count('진_경기수', 3)
    const ties = /무승부수|비긴경기수/.test(s) ? '+' + count('비긴_경기수', 1) : ''
    return show(
      '승률 · %',
      fraction(wins, wins + '+' + losses + ties) + '*100',
      ties ? '비긴 경기도 전체 횟수에 포함' : '승패가 결정된 경기 기준'
    )
  }
  if (!/평균/.test(s) || !/점수|시험|성적|평점|평균점|몇점|후기|리뷰/.test(s)) return null
  if (!/지난|지금까지|이번|기존|이전|추가|합친|하나더|다음/.test(s)) return null
  const { input, guards, fraction, show } = calculation('weighted')
  const reviews = /리뷰|평점|후기/.test(s)
  const n = input(reviews ? '기존_리뷰수' : '이전_시험_횟수', 4, '>0')
  guards.add('floor(' + n + ')==' + n)
  const previous = input('기존_평균_점수', reviews ? 4 : 75)
  const total = n + '*' + previous
  if (/목표|받아야|맞아야/.test(s)) {
    const target = input('목표_평균_점수', reviews ? 4.1 : 77)
    return show(
      '필요한 점수 · 점',
      target + '*(' + n + '+1)-' + total,
      '평가별 비중 동일 · 범위 초과 시 목표 달성 불가'
    )
  }
  const next = input('새_점수', reviews ? 5 : 90)
  return show(
    '새 평균 점수 · 점',
    fraction(total + '+' + next, n + '+1'),
    '평가별 비중 동일 · 새 점수 한 건 반영'
  )
}

function comparison(s) {
  if (/팁|봉사료/.test(s)) return null
  if (/기록|어느|매일|가장|누가|가격차|세금|퍼센트포인트|남은양|완료한목록/.test(s)) return null
  const difference =
    /증가율|증감률|변화율|성장률|감소율|몇퍼센트(?:늘|줄|오르|올라|오른|올랐|떨어|내렸|증가|감소)|(?:작년|지난달|이전).*(?:올해|이번달|현재).*퍼센트/.test(
      s
    )
  const share =
    /비율|차지|몇퍼센트|퍼센트인지|참석률|결석률|출석률|실패율|오답률|할당률|승률|불참률|도달률|완료율|달성률|진행률|정답률|불량률|합격률|성공률|점유율|(?:예매|예약|판매|이용|가동|투표|응답|참여|소진|할당|출석|탈락|취소|반품|불량)[율률]/.test(
      s
    )
  if (!difference && !share) return null
  const { input, fraction, show, guards } = calculation('ratio')
  if (difference) {
    const label = /월세|임대료/.test(s)
      ? '월세_원'
      : /매출/.test(s)
        ? '매출액'
        : /가격/.test(s)
          ? '가격'
          : /무게|중량|질량|체중/.test(s)
            ? '무게_' + (/킬로|키로|체중/.test(s) ? 'kg' : 'g')
            : /수량|개수|재고/.test(s)
              ? '수량'
              : /시간/.test(s)
                ? '시간_분'
                : /인구|인원|회원수/.test(s)
                  ? '인원_명'
                  : '값'
    const initial = /처음|시작|무게|질량|중량/.test(s)
    const before = input((initial ? '처음_' : '이전_') + label, 100, '>0')
    const now = input((initial ? '최종_' : '현재_') + label, 120)
    const down = /감소율|줄었|몇퍼센트(?:줄|감소|내렸)/.test(s)
    return show(
      (down ? '감소율' : '증감률') + ' · %',
      fraction(down ? before + '-' + now : now + '-' + before, before) + '*100',
      '이전 값 기준'
    )
  }
  const seats = /좌석|자리|객석|몇석|공연장|극장/.test(s)
  const people = /인원|명|사람|회원|학생|수강|정원/.test(s)
  const whole = seats ? '전체_좌석수' : people ? '전체_인원' : '전체_수량'
  const size = seats ? '_좌석수' : people ? '_인원' : '_수량'
  const entities = [
    [
      /예매|예약|판매[율률]|이용[률율]|점유율|가동[률율]|소진[율률]|할당[율률]|반품[율률]|취소[율률]|응답[률율]|투표[율률]|탈락[률율]/,
      whole,
    ],
    [/결석|빠진학생|안온학생/, '전체_학생수', '결석_인원', '결석률'],
    [/불참|안온사람/, '전체_인원', '불참_인원', '불참률'],
    [/실패/, '시도_횟수', '실패_횟수', '실패율'],
    [/승률|이긴/, '전체_경기수', '이긴_경기수', '승률'],
    [/오답|틀린/, '전체_문제수', '오답_수', '오답률'],
    [/완료|진행률/, '전체_수량', '완료한_수량', '진행률'],
    [/출석|참석|참여/, '전체_인원', '참석_인원', '참석률'],
    [/정답|맞힌|맞은문제/, '전체_문제_수', '정답_수', '정답률'],
    [/합격/, '응시자_수', '합격자_수', '합격률'],
    [/불량/, '전체_수량', '불량_수량', '불량률'],
    [/성공/, '시도_횟수', '성공_횟수', '성공률'],
    [/점유율|전체에서|전체중/, '전체', '부분', '비율'],
  ]
  const entity = entities.find(([p]) => p.test(s))
  if (!entity) return null
  let [, total, part, label] = entity
  if (!part) {
    const verb = s.match(entity[0])[0].replace(/[율률]$/, '')
    // 율 follows an open syllable or a final ㄴ, 률 other consonants.
    const coda = (verb.charCodeAt(verb.length - 1) - 0xac00) % 28
    label = verb + (coda === 0 || coda === 4 ? '율' : '률')
    part = verb + size
  }
  // P = T × R. Infer which of the three quantities is requested.
  // A final noun for the remainder complements the supplied fraction.
  const knownRate =
    /(?:[가-힣][률율]|퍼센트)(?:이랑|과|랑|을|를|이|가|도|만|로|하고|알|주어|기준|보면)/.test(s)
  const amount = /몇(?:석|명|개|건|회|문제|자리)|얼마나남|할당량|필요인원/.test(s)
  const totalAsked =
    /(?:전체|총)(?:좌석|인원|수량|자리|학생|문제|경기|[가-힣]{1,3}수)?(?:이|가|는|은|으로)?몇/.test(
      s
    )
  const remainder = /남[은아을는]|빈자리|빈좌석|잔여|안팔린|나머지|아직|미완료|불합격/.test(s)
  if (
    knownRate &&
    !/몇퍼센트|[률율](?:이|은|가|을)?(?:얼마|몇|궁금|인지|을구|계산)/.test(s) &&
    (amount || /전체|정원|총수|시도횟수|응시자수/.test(s))
  ) {
    const unit = seats
      ? '석'
      : people || /인원|학생|응시자/.test(total)
        ? '명'
        : /문제/.test(total)
          ? '문제'
          : /시도|경기/.test(total)
            ? '회'
            : '개'
    const rate = input(label + '_퍼센트', 80)
    guards.add(rate + '<=100')
    const note = '비율은 % · 정수로 반올림하지 않은 계산값'
    if (totalAsked)
      return show(
        total.replaceAll('_', ' ') + ' · ' + unit,
        fraction(input(part, 80) + '*100', rate),
        note
      )
    const n = input(total, 100)
    const pct = remainder ? '(100-' + rate + ')' : rate
    return show(
      (remainder ? '남은 수량' : part.replaceAll('_', ' ')) + ' · ' + unit,
      n + '*' + pct + '/100',
      note
    )
  }
  const divisor = input(total, 100, '>0')
  const numerator = input(part, 80)
  guards.add(numerator + '<=' + divisor)
  return show(
    label + ' · %',
    fraction(numerator, divisor) + '*100',
    '전체에서 해당 항목이 차지하는 비중'
  )
}

// Scale an observed quantity by the ratio between two comparable bases.
// Stay within one unit per role, and make the proportionality explicit.
function proportion(s) {
  if (
    /줄어|증가|더필요|가격|얼마치|얼마어치|비용|칼로리소모|주문|남는|정산|얼마나걸|걸리는|재고|섞어|넓이|면적|밀도|부피|두배/.test(
      s
    )
  )
    return null
  const recipe = /레시피|조리법|인분/.test(s)
  const nutrient = /열량|칼로리|단백질|탄수화물|나트륨/.test(s)
  const map = /축척|지도에서|도면에서/.test(s)
  if (Number(recipe) + Number(nutrient) + Number(map) !== 1) return null
  if (!/얼마|어느정도|알고|몇|계산|바꿔|맞춰|늘리|줄이|필요|궁금/.test(s)) return null
  const { input, fraction, show } = calculation('proportion')
  if (map && /실제(?:거리|길이)|몇킬로|몇미터/.test(s)) {
    const km = /킬로|키로|km/.test(s)
    const a = input('지도_거리_cm', 4)
    const b = input('축척_분모', 50000, '>0')
    return show(
      '실제 거리 · ' + (km ? 'km' : 'm'),
      a + '*' + b + '/' + (km ? 100000 : 100),
      '축척은 1 대 분모로 표시 · 지도 길이는 cm'
    )
  }
  if (recipe) {
    if (!/재료|무게|분량|얼마나넣|필요|그램|리터|몇컵|몇스푼/.test(s)) return null
    const unit = /킬로그램|키로그램/.test(s)
      ? 'kg'
      : /밀리리터/.test(s)
        ? 'mL'
        : /리터/.test(s)
          ? 'L'
          : /컵/.test(s)
            ? '컵'
            : /스푼/.test(s)
              ? '스푼'
              : 'g'
    const baseline = input('기존_인분', 2)
    const amount = input('기존_재료량_' + unit, 180)
    const count = input('목표_인분', 3)
    return show(
      '필요한 재료량 · ' + unit,
      fraction(amount + '*' + count, baseline),
      '인분에 비례해 조절 · 재료 하나 기준'
    )
  }
  if (nutrient && /섭취|식품|먹|마신|영양/.test(s)) {
    const unit = /마신|밀리리터/.test(s) ? 'mL' : 'g'
    const type = s.match(/단백질|탄수화물|나트륨/)?.[0] ?? '열량'
    const output = type === '열량' ? 'kcal' : type === '나트륨' ? 'mg' : 'g'
    const serving = input('기준량_' + unit, 100)
    const per = input('기준량당_' + type + '_' + output, 80)
    const total = input('섭취량_' + unit, 150)
    return show(
      '총 섭취 ' + type + ' · ' + output,
      fraction(total + '*' + per, serving),
      '같은 식품의 영양 정보 기준'
    )
  }
  return null
}

// Translate rate units to one common scale before applying a product or
// inverse. Fixed ratios are unit definitions, never estimated data.
function flow(s) {
  if (
    !/유량|유속|수도|물통|수조|물탱크|펌프|급수|배수|분당|시간당/.test(s) ||
    /동시|함께|여러|원형|원통|사각|기둥|면적|높이|가격|요금|비용|거리|속도|넘치|두개|두대|빨리|비교/.test(
      s
    )
  )
    return null
  const fill = /채우|채워|채울|가득|차려|받으|넣어|급수/.test(s)
  const drain = /비우|비울|빠져|빼내|빼려|배수/.test(s)
  if (fill === drain || !/몇분|몇시간|소요시간|얼마나걸|얼마만|시간이얼마|걸릴/.test(s)) return null
  const unit = /세제곱미터/.test(s) ? 'm³' : 'L'
  const minutes = /몇분|분으로|분단위/.test(s)
  const perMin = /분당|매분|일분에/.test(s) || (!/시간당/.test(s) && minutes)
  const { input, guards, fraction, show } = calculation('flow')
  let total = input(drain ? '물의_양_' + unit : '전체_용량_' + unit, 150)
  if (fill && /채워진|현재|이미|들어있/.test(s)) {
    const initial = input('현재_물의_양_' + unit, 30)
    guards.add(initial + '<=' + total)
    total += '-' + initial
  }
  const rate = input((perMin ? '분당' : '시간당') + '_유량_' + unit, 10)
  const scale = minutes === perMin ? '' : minutes ? '*60' : '/60'
  return show(
    '소요 시간 · ' + (minutes ? '분' : '시간'),
    fraction(total, rate) + scale,
    '유량 일정 · ' + (drain ? '배수' : '급수') + ' 기준'
  )
}

export function inferArithmetic(text) {
  const s = text
    .replace(/[\s,.?!。]/g, '')
    .replace(/1교차/g, '일교차')
    .replace(/(최고|최저)기운/g, '$1기온')
  if (
    !/[가-힣]/.test(s) ||
    /[\d%₩$]|기록|비교해|로그|순위|제일|가장|당번|알려주지|말고|취소|지우|삭제/.test(s)
  )
    return null
  // 세일 denotes a sale here, not the numeral 세 followed by a day unit.
  if (
    quantities(
      text
        .replace(/1교차/g, '일교차')
        .replace(/세\s*일(?=\s*(?:가|금액|중|하|후|전|상품))/g, '할인')
        .replace(/한\s*(개|장|병|봉지|상자|명|사람|권|리터|킬로그램|그램|박|시간)\s*당/g, '$1당')
    ).length
  )
    return null
  return (
    summary(s) ??
    conversion(s, calculation) ??
    recovery(s) ??
    proportion(s) ??
    flow(s) ??
    allocation(s) ??
    unitPrice(s) ??
    bill(s) ??
    adjustments(s) ??
    comparison(s) ??
    pace(s)
  )
}
