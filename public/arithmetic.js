// Make a small quantity graph from Korean evidence. All expressions are
// composed from internal symbols. User text never becomes executable source.
import { quantities } from './ground.js'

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
  // Each percentage modifies the balance left by the previous step.
  // Inversion is only valid when no fixed fees have been left out.
  const factors = []
  const discount = /할인|세일/.test(s)
  const fee = /수수료/.test(s)
  const tax = /세금|부가세|세율|부가가치세/.test(s)
  const tip = /팁/.test(s)
  const upward = /인상|상승/.test(s)
  const downward = /하락|인하/.test(s)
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
    /(?:할인율|할인률|몇퍼센트)(?:이|은|가)?(?:얼마|궁금|알고|몫|몇|일까|인지|야)/.test(s)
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
// duration, or forwards to compare the alternatives over a fixed interval.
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
  const budget = /예산|가진돈|남은돈|소지금/.test(s)
  const packageUnit = /봉지|상자|박스|묶음|포대|병에|포장|나누어담|나눠담|담으/.test(s)
  const count =
    /몇(?:개|대|명|장|벌|회|상자|봉지|박스|병|인분|조각|묶음|포대|세트|잔|통|번|권)|최대수량|몇이나/.test(
      s
    )
  if (!count || /가로|세로|지름|둘레|넓이|면적|최소판매|본전|승률|남았/.test(s)) return null
  if (!material && !budget && !packageUnit) return null
  if (material && /(?:과|와|하고|랑|및|,).{1,10}(?:으로|가지고|있어)/.test(s)) return null
  const whole = /최대|만들|제작|모자|자를|자르|살수|구입|살까|가능|뽑|만드/.test(s)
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
  const part = cover ? box : item
  const label = budget ? '예산' : cover ? '전체_수량' : '보유_' + (unit === 'm' ? '길이' : '재료량')
  let available = input(label + '_' + unit, budget ? 30000 : 20)
  const extra = s.match(/배송비|교통비|기본료|입장료|고정비|택배비/)?.[0]
  if (budget && extra) {
    const fee = input(extra + '_원', 3000)
    guards.add(available + '>=' + fee)
    available += '-' + fee
  }
  const per = input(
    part + '당_' + (budget ? '가격' : cover ? '용량' : '소모량') + '_' + unit,
    budget ? 2000 : 3
  )
  return show(
    (cover ? '필요' : '최대') + ' 수량 · ' + part,
    fraction(available, per, cover ? 'ceil' : 'floor'),
    cover ? '남는 분량도 한 묶음으로 계산' : '같은 단위로 입력 · 온전한 수량만 계산'
  )
}

export function inferArithmetic(text) {
  const s = text.replace(/[\s,.?!。]/g, '')
  if (
    !/[가-힣]/.test(s) ||
    /[\d%₩$]|기록|비교해|로그|순위|제일|가장|당번|알려주지|말고|취소|지우|삭제/.test(s)
  )
    return null
  // 세일 denotes a sale here, not the numeral 세 followed by a day unit.
  if (quantities(text.replace(/세일(?=\s*(?:가|금액|중|하|후|전|상품))/g, '할인')).length)
    return null
  return recovery(s) ?? adjustments(s) ?? allocation(s)
}
