// Korean rate inference for missing quantities. Build fields as each factor
// becomes known. The user's words select units but never enter an expression.
import { quantities } from './ground.js'

function calculation(kind) {
  const fields = [],
    checks = [],
    results = []
  function field(key, value, min = 0, max) {
    fields.push('num ' + key + ' = ' + value)
    if (min !== null) checks.push(key + '>=' + min)
    if (max != null) checks.push(key + '<=' + max)
    return key
  }
  function show(label, expression) {
    results.push('show ' + label + ' = _valid ? round(' + expression + ',8) : "—"')
  }
  function finish(note, message = '단위와 입력 범위를 확인하세요') {
    const lines = [
      'section ' + note,
      ...fields,
      'let _valid = ' + checks.join(' && '),
      ...results,
      'alert !_valid => "' + message + '"',
    ]
    return { lines, cues: ['intensity:' + kind], confidence: 0.9 }
  }
  return { field, checks, show, finish }
}

function electricity(s) {
  if (/가스비|수도세|가스요금|수도요금|임대료|관리비/.test(s)) return null
  if (/계량기|기량기|검침|지침|눈금/.test(s)) {
    if (!/기준|이전|지난|전월|저번|시작|처음/.test(s)) return null
    const { field, checks, show, finish } = calculation('meter')
    const a = field('지난달_계량기_kWh', 1200)
    const b = field('이번달_계량기_kWh', 1350)
    const usage = '(' + b + '-' + a + ')'
    const price = /당|단가|얼마꼴|평균요금/.test(s)
    checks.push(usage + (price ? '>0' : '>=0'))
    show('전력 사용량 · kWh', usage)
    if (price) show('평균 단가 · 원/kWh', field('전기요금_원', 30000) + '/' + usage)
    return finish('동일 계량기의 연속 검침값 · 초기화가 없는 경우')
  }
  // Consumption in kWh, regardless of whether the input was W, kW or
  // already an energy. Bill estimates assume a flat marginal tariff.
  if (
    /누진|기본료|손실|효율|충전|전기차|전압|전류|전기세율|매년|연간|일년|비교|절약|대기전력/.test(s)
  )
    return null
  const bill =
    /전기(?:료|세|요금|값|비)|전력(?:비|요금)|비용|얼마(?:가)?들|요금|얼마(?:를)?내/.test(s)
  const consumption =
    /사용량|소비량|전력량|에너지|얼마나(?:쓰|쓸|사용|소비)|몇(?:k?wh|킬로와트시)/.test(s)
  if ((!bill && !consumption) || /몇시간|얼마나(?:오래|쓸수|걸)|지속시간|가동시간을구/.test(s))
    return null
  const { field, show, finish } = calculation('electricity')
  const monthly = /한달|매달|월간|월별|월전기|월요금|월사용/.test(s)
  const daily = /하루|매일|일일|날마다|시간씩/.test(s)
  const days = /일수|며칠|몇일|사용한날/.test(s) || (monthly && daily)
  const prefix = monthly && !days ? '월_' : days || daily ? '하루_' : ''
  const energyGiven =
    /(?:사용량|소비량|전력량|kwh|킬로와트시)(?:과|랑|하고|를알|으로|만알|이주어|기준)/.test(s)
  if (energyGiven && (!bill || /소비전력(?!량)|시간/.test(s))) return null
  let energy
  if (energyGiven) energy = field(prefix + '전력사용량_kWh', 3)
  else {
    const watts = /킬로와트(?!시)|kw(?!h)/.test(s)
      ? field('소비전력_kW', 1)
      : field('소비전력_W', 500) + '/1000'
    const minutes = /분동안|사용분|분단위/.test(s)
    const time = minutes
      ? field(prefix + '사용시간_분', 30, 0, days || daily ? 1440 : undefined) + '/60'
      : field(prefix + '사용시간_h', 2, 0, days || daily ? 24 : undefined)
    energy = watts + '*' + time
  }
  if (days) energy += '*' + field('사용_일수', 30, 1, monthly ? 31 : undefined)
  if (/몇대|대수|여러대/.test(s)) energy += '*' + field('기기_대수', 2, 1)
  const period = monthly ? '월 ' : days ? '총 ' : daily ? '하루 ' : ''
  show(period + '전력 사용량 · kWh', energy)
  if (!bill && !/kwh|킬로와트시/.test(s)) show(period + '전력 사용량 · Wh', energy + '*1000')
  if (bill) show(period + '전기 요금 · 원', energy + '*' + field('kWh당_단가_원', 150))
  return finish(bill ? '단일 요금제 추정 · 기본료와 세금 제외' : '표시한 전력으로 일정하게 작동')
}

function fuel(s) {
  if (
    /연료비절감|할인|충전|전기차|경유지|비교|탄소|배출|기록|마일|갤런|평균연비|고속도로와/.test(s)
  )
    return null
  const price = /유류비|기름(?:값|갑|비)|주유(?:비|금액)|연료비|비용|얼마(?:가)?들|총액/.test(s)
  const range =
    /얼마나(?:멀리|더|갈|가|이동|주행)|갈수있는거리|몇(?:킬로|키로|km)|주행가능거리/.test(s)
  const efficiency =
    /리터당몇(?:킬로|키로|km)|(?:실제)?연비(?:가얼마|를(?:계산|구하|알고)|는얼마|가궁금|를확인|가몇)/.test(
      s
    )
  const volume = /몇리터|소모량|사용량|필요한(?:기름|연료)|얼마나(?:쓰|쓸|필요|먹|소모)/.test(s)
  if (!price && !range && !efficiency && !volume) return null
  const { field, checks, show, finish } = calculation('fuel')
  if (efficiency) {
    if (price || /기준|리터당가격/.test(s)) return null
    const litres = field('사용한_연료_L', 10)
    checks.push(litres + '>0')
    show('연비 · km/L', field('주행_거리_km', 120) + '/' + litres)
    return finish('실제 주행 거리와 사용한 총 연료', '사용한 연료는 0보다 커야 합니다')
  }
  if (price && /주유량|주유한양|넣은양|주유리터/.test(s)) {
    if (range || /연비|거리/.test(s)) return null
    show('총 주유 비용 · 원', field('주유량_L', 20) + '*' + field('리터당_가격_원', 1650))
    return finish('리터당 가격이 일정한 경우')
  }
  const rate = field('연비_km_per_L', 12)
  checks.push(rate + '>0')
  if (range) {
    if (price) return null
    show('주행 가능 거리 · km', field('남은_연료_L', 15) + '*' + rate)
    return finish('연비가 일정하다고 가정')
  }
  const roundTrip = /왕복|다녀오|갔다(?:가)?[오올]/.test(s) && !/총거리|왕복거리|전체거리/.test(s)
  const distance = roundTrip ? field('편도_거리_km', 30) + '*2' : field('주행_거리_km', 60)
  const litres = distance + '/' + rate
  show('필요한 연료 · L', litres)
  if (price) {
    let cost = litres + '*' + field('리터당_가격_원', 1650)
    show('총 유류비 · 원', cost)
    if (/통행료|톨비|톨게이트/.test(s)) {
      cost += '+' + field('총_통행료_원', 0)
      show('총 비용 · 원', cost)
    }
    if (/한명당|한사람당|인당|나눠|나누면|더치페이/.test(s))
      show('한 명당 금액 · 원', '(' + cost + ')/' + field('인원', 2, 1))
  }
  return finish(
    roundTrip ? '같은 길로 왕복 · 연비는 km/L' : '전체 주행 거리 기준 · 연비는 km/L',
    '연비는 양수이고 다른 값은 음수가 아니어야 합니다'
  )
}

function mixture(s) {
  if (
    !/섞|혼합|합치|합친|혼합물|희석|물을?(?:더|추가로)?(?:타|탄|붓|부어|넣|추가)/.test(s) ||
    /얼마나(?:넣|부|더)|만들려|맞추|목표|증발|냉각|얼음|끓|화학|반응|질량과부피/.test(s)
  )
    return null
  const temperature = /온도|몇도/.test(s)
  const concentration = /농도|염도|당도|진하기|함량|퍼센트/.test(s)
  const price = /평균(?:단가|가격|매입가)|가중평균가/.test(s)
  if (Number(temperature) + Number(concentration) + Number(price) !== 1) return null
  const { field, checks, show, finish } = calculation('mixture')
  const dilute =
    concentration &&
    /희석|물을?(?:더|추가로)?(?:타|탄|붓|부어|넣|추가)|맹물|깨끗한물|순수한물|증류수|소금물에물을|설탕물에물을|용액에물을/.test(
      s
    )
  const count = /세종류|세가지|세통|셋을/.test(s) ? 3 : 2
  if ((dilute && count > 2) || /네종류|네가지|네통/.test(s)) return null
  const weights = [],
    weighted = []
  const unit = price ? (/질량|무게|kg|킬로그램/.test(s) ? '질량_kg' : '수량') : '질량_g'
  for (const part of ['첫째', '둘째', '셋째'].slice(0, count)) {
    const water = dilute && part === '둘째'
    const amount = field(water ? '추가할_물_g' : part + '_' + unit, part === '첫째' ? 100 : 50)
    weights.push(amount)
    if (water) continue
    const value = price
      ? field(part + '_단가_원', part === '첫째' ? 1000 : 1300)
      : temperature
        ? field(part + '_온도_섭씨', part === '첫째' ? 60 : 20, null)
        : field(part + '_농도_퍼센트', part === '첫째' ? 10 : 5, 0, 100)
    weighted.push(amount + '*' + value)
  }
  const sum = '(' + weights.join('+') + ')'
  checks.push(sum + '>0')
  show(
    price ? '평균 단가 · 원' : temperature ? '혼합 온도 · °C' : '혼합 농도 · %',
    '(' + weighted.join('+') + ')/' + sum
  )
  if (price) return finish('수량과 단가는 같은 단위 기준')
  return finish(
    temperature
      ? '비열이 같고 열 손실이나 상태 변화가 없다고 가정'
      : '질량 백분율 · 혼합 중 질량 보존'
  )
}

export function inferIntensity(text) {
  if (typeof text !== 'string' || text.length > 320 || !/[가-힣]/.test(text)) return null
  const s = text.toLowerCase().replace(/[\s,.!?。]/g, '')
  const electric = /전력|전기(?:를|가|료|값|세|비|요금|사용|소비)|킬로와트|와트|kwh/.test(s)
  const vehicle = /연비|휘발유|기름값|기름양|쓴기름|남은기름|경유차|유류비|주유|연료/.test(s)
  const mix = /섞|혼합|희석|합치|합친|물을?(?:더|추가로)?(?:타|탄|붓|부어|넣|추가)/.test(s)
  if (Number(electric) + Number(vehicle) + Number(mix) !== 1) return null
  // Do not silently replace an actual amount with an example field. A
  // calendar month and per-person are scopes rather than supplied counts.
  if (
    /\d|[₩$%]|어느|가장|순위|변화|추세|누적|기록|비교|하지마|말고|지난달보다|마이너스|영하|할인|와트당|분당가격/.test(
      s
    )
  )
    return null
  if (quantities(text.replace(/한\s*달|한\s*(?:사람|명)\s*당/g, '')).length) return null
  if (
    /(?:^|[^가-힣])(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉|[영일이삼사오육칠팔구십백천만]+)\s*(?:시간|킬로|와트|리터|분씩|퍼센트|대의|그램|도씩)/.test(
      text
    )
  )
    return null
  if (electric) return electricity(s)
  if (vehicle) return fuel(s)
  return mixture(s)
}
