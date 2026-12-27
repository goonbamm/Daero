// Missing quantities only. A batch converts an outer count to an inner
// quantity. Reversing that edge requires knowing whether to cover the
// demand, fill complete groups or divide among a fixed number of groups.
import { quantities } from './ground.js'

const containers =
  '상자|박스|묶음|봉지|포대|세트|다발|자루|꾸러미|봉투|바구니|보따리|팩|통|병|판|캔|롤|줄|봉|포'
const groups = '모둠|학급|그룹|팀|조|반|가구|가정|교대|테이블|객실|방'
const parts = '인분|조각|마리|켤레|송이|페이지|사람|개|장|권|알|잔|컵|벌|매|명|대|번|회|쪽|석|건'
const units = '(' + [parts, containers, groups].join('|') + ')'
const per = new RegExp('(?:' + units + '(?:당|마다)|한' + units + '(?:에는|에|의|기준))', 'g')
const ask = new RegExp('몇' + units + '(?![월년])')
const packageName =
  /상자|박스|묶음|봉지|포대|세트|다발|자루|꾸러미|봉투|바구니|보따리|팩|통(?!해)|병|판|캔|롤|줄(?=에|당|로|을|씩)|봉(?!투|지)/
const singular = new RegExp('한\\s*' + units + '\\s*(?=당|에|마다|기준|의)', 'g')
// ground.js recognizes common counters. Also check spoken amounts next
// to less common packaging units, including unspaced native numbers.
const amount = new RegExp(
  '(?:다섯|여섯|일곱|여덟|아홉|두|세|네|열|스무|스물|서른|마흔|(?:^|[^가-힣])(?:한|[일이삼사오육칠팔구십백천만]+))\\s*(?:' +
    units +
    '|리터|그램|미터|시간|킬로|종류|가지|끼|kg|ml|g)'
)

function calculator(kind) {
  const fields = [],
    checks = [],
    results = []
  function field(key, value, positive = false, whole = true) {
    fields.push('num ' + key + ' = ' + value)
    checks.push(key + (positive ? '>0' : '>=0'))
    if (whole) checks.push('floor(' + key + ')==' + key)
    return key
  }
  function show(label, expr) {
    results.push('show ' + label + ' = _valid ? round(' + expr + ',8) : "—"')
  }
  function finish(note) {
    const lines = [
      'section ' + note,
      ...fields,
      'let _valid = ' + checks.join(' && '),
      ...results,
      'alert !_valid => "수량과 단위를 확인하세요. 나누는 값은 양수, 개수는 정수로 입력하세요"',
    ]
    return { lines, confidence: 0.9, cues: ['batches:' + kind] }
  }
  return { field, checks, show, finish }
}

function measure(s) {
  if (/밀리리터|ml|㎖|cc/.test(s)) return 'mL'
  if (/킬로그램|키로그램|kg/.test(s)) return 'kg'
  if (/그램|몇g|g씩/.test(s)) return 'g'
  if (/몇l|l씩/.test(s)) return 'L'
  if (
    /리터|용량|음료|주스|우유|생수|액체|기름|(?<!선|화|동|식|사|작|내|산)물(?:을|이|만|의|로|통)/.test(
      s
    )
  )
    return 'L'
  if (/밀가루|반죽|원두|사료|쌀|무게|중량/.test(s)) return 'g'
  if (/센티미터|cm/.test(s)) return 'cm'
  if (/미터|길이|원단|천을|리본|끈을|목재|철사|테이프/.test(s)) return 'm'
  return null
}

// Empty packaging contributes once per package. Both the gross and
// net inputs are totals, even if tare is measured individually.
function weight(s) {
  if (!/무게|중량|그램|kg/.test(s) || !/포장|용기|상자|박스|봉투|병|빈통/.test(s)) return null
  const content =
    /만(?:의|은|이|을|는|따로)?(?:총|합쳐서|모두)?(?:무게|중량|몇|얼마)|내용물만/.test(s)
  if (/몇(?:상자|박스|병|봉투|개|통)/.test(s)) return null
  const net = content || /순중량|순무게|내용물만|내용물의?무게|실제무게|빼면|제외/.test(s)
  const gross = /총중량|총무게|전체무게|합친무게|포함|다합|총몇/.test(s)
  if (!net && !gross) return null
  const inverse = net && (content || !gross || /빼면|제외|순중량이|순무게가|내용물만/.test(s))
  const unit = /킬로|키로|kg/.test(s) ? 'kg' : 'g'
  const { field, checks, show, finish } = calculator('weight')
  const total = field((inverse ? '총중량_' : '순중량_') + unit, 500, false, false)
  let tare = field('포장_무게_' + unit, 20, false, false)
  const multiple = /여러|각각|용기수|개수|상자수|박스수|병수|당|마다/.test(s)
  if (multiple) tare += '*' + field('용기_개수', 4, true)
  if (inverse) checks.push(total + '>=' + tare)
  show((inverse ? '순중량' : '총중량') + ' · ' + unit, total + (inverse ? '-' : '+') + tare)
  return finish(
    multiple ? '포장 무게는 한 개 기준 · 내용물은 전체 기준' : '총중량은 내용물과 포장 무게의 합'
  )
}

// One-off stock changes are different from an inventory log. Only
// synthesize these when the offsets and the end balance are explicit.
function balance(s) {
  if (
    !/남을|남아|남지|남는|잔량|잔여|남나/.test(s) ||
    /당|마다|씩|하루|며칠|만들|담으|포장|나누|나눠|몇개를/.test(s)
  )
    return null
  const incoming = /입고|추가로|더사고|더사면|더받|보충|새로들어/.test(s)
  const outgoing = /출고|팔면|팔고|판매한|사용하면|쓰면|쓰고|버리면|빼면|소모하면|소진한/.test(s)
  if (!outgoing && !incoming) return null
  const unit = s.match(ask)?.[1]
  if (!unit || !/수량|재고|기존|보유|처음|창고|현재|입고|출고|가지고|남은/.test(s)) return null
  const { field, show, finish } = calculator('balance')
  let amount = field('처음_' + unit, 20)
  if (incoming) amount += '+' + field('추가_' + unit, 8)
  if (outgoing) amount += '-' + field('사용_' + unit, 5)
  show('남는 수량 · ' + unit, 'max(0,' + amount + ')')
  if (outgoing) show('부족한 수량 · ' + unit, 'max(0,-(' + amount + '))')
  return finish('같은 단위로 더하고 빼기 · 초과 사용분은 부족량으로 표시')
}

// A new copy must start on a fresh sheet even when the previous
// copy left its last side blank.
function printing(s) {
  if (
    !/몇장|몇매|종이.*필요|용지.*필요|필요한.*(?:용지|종이)|매수/.test(s) ||
    /몇부|몇쪽|몇페이지|제본|표지|비교|버리|실패/.test(s) ||
    (/양면/.test(s) && /단면/.test(s))
  )
    return null
  const { field, show, finish } = calculator('printing')
  const copies = /부수|여러부|여러권|복사본|인원|각자|학생|사람|배부|배포/.test(s)
  const pages = field('문서_쪽수', 7)
  const multi = /모아찍|모아인쇄|여러쪽|여러페이지|면당/.test(s)
  const perSide = multi ? field('면당_쪽수', 2, true) : '1'
  const duplex = /양면/.test(s)
  const sheets = 'ceil(' + pages + '/(' + perSide + (duplex ? '*2' : '') + '))'
  if (copies) show('한 부당 용지 · 장', sheets)
  const total = copies ? sheets + '*' + field('인쇄_부수', 4) : sheets
  show('필요한 용지 · 장', total)
  return finish((duplex ? '양면' : '단면') + ' 인쇄 기준 · 각 부의 마지막 장은 올림')
}

function batches(amount, size, whole, roundDown) {
  const ratio = '(' + amount + ')/(' + size + ')'
  return (roundDown ? 'floor' : 'ceil') + '(' + (whole ? ratio : 'round(' + ratio + ',8)') + ')'
}

// A rate may describe an entire day or just one use. Only expand it
// into multiple uses when the speaker supplies a per-use scope.
function consumption(s) {
  const session =
    /매번|매회|매끼|한끼|끼니마다|식사마다|끼당|끼에|끼니당|회당|번당|한번에|할때마다|줄때마다|먹을때마다|쓸때마다|급여횟수|사용횟수|한번분량|한번먹/.test(
      s
    )
  const daily = /하루|매일|날마다|일일|일당|하루치|매끼/.test(s)
  const span = /여행|캠핑|출장|기간|일수|일정|휴가|숙박|합숙|며칠동안|여러날|여러일/.test(s)
  const duration = /며칠(?!동안|간|치|분)|몇일(?!동안|간|치|분)|얼마나오래/.test(s)
  if (
    !(session || daily || span) ||
    /몇명|몇마리|얼마씩|몇[가-힣]{1,3}씩|[주달]말|공부|문제집|독서|페이지|생산|조립|포장무게|인쇄|목표|작업량/.test(
      s
    )
  )
    return null
  const mass = measure(s)
  const supplies =
    /소모|소비|먹|마시|마실|사료|끼니|식량|급여량|물통|생수|원두|기저귀|물티슈|세제|샴푸|소모품|간식|식재료|사용량|챙겨|챙길/.test(
      s
    )
  if (!supplies && !(mass && /필요|준비|사용|챙|쓸|쓰/.test(s))) return null
  if (!duration && !/필요|준비|사야|구입|챙|얼마|총|사용량|소모량|주문|가져|몇|합계/.test(s))
    return null
  const askUnit = s.match(ask)?.[1]
  if (askUnit && /^(?:회|번|사람|명|마리|팀|조|그룹|대)$/.test(askUnit)) return null
  const pack =
    askUnit && packageName.test(askUnit) && (mass || /[장개알]씩|당개수|당수량/.test(s))
      ? askUnit
      : null
  const counted = s.match(/(장|개|알|잔|컵|병|포|팩)씩/)?.[1]
  const unit = (pack ? null : askUnit) ?? counted ?? mass ?? (/기저귀|물티슈/.test(s) ? '장' : '개')
  const whole = unit !== mass
  const dayOnly =
    !span &&
    !duration &&
    /하루(?:에|동안|치|분|전체)?(?:총|모두|필요|얼마|몇|사용량|소비량|먹는양)|일일총/.test(s)
  const perPerson = /인당|명당|사람당|한명에|한사람에|인원수/.test(s)
  const perPet = /마리당|한마리에|마릿수|여러마리/.test(s)
  const extra = /여유분|여분|예비분|추가분|여유있게|넉넉하게|비상용/.test(s)
  if (dayOnly && !session && !perPerson && !perPet && !extra && !pack) return null
  const { field, show, finish } = calculator(
    duration ? 'capacity' : pack ? 'coverage' : 'consumption'
  )
  const quantity = (label, value, positive = false) =>
    field(label + '_' + unit, value, positive, whole)
  let rate = quantity(session ? '회당_사용량' : '하루당_사용량', 30, true)
  const multiplyDays = !dayOnly && (span || duration || daily)
  if (session) rate += '*' + field(multiplyDays || daily ? '하루_횟수' : '총_횟수', 3, true)
  if (perPerson || perPet) rate += '*' + field(perPet ? '마릿수' : '인원', 2, true)
  if (duration) {
    const have = quantity('보유량', 500)
    const days = batches(have, rate, whole, true)
    show('사용 가능 기간 · 일', days)
    show('하루 사용량 · ' + unit, rate)
    show('남는 양 · ' + unit, have + '-' + days + '*' + rate)
    return finish('하루 사용량이 일정한 경우 · 온전히 사용할 수 있는 날짜만 계산')
  }
  let total = rate
  if (multiplyDays) total += '*' + field('일수', 4)
  if (extra) total += '+' + quantity('여유분', 10)
  show((dayOnly ? '하루 필요량' : '총 필요량') + ' · ' + unit, total)
  if (multiplyDays && (session || perPerson || perPet)) show('하루 사용량 · ' + unit, rate)
  if (/이미|보유량|사둔|남아있는|기존재고/.test(s)) {
    total = 'max(0,' + total + '-' + quantity('보유량', 20) + ')'
    show('추가 필요량 · ' + unit, total)
  }
  if (pack) {
    const size = quantity(pack + '당_용량', 100, true)
    const count = batches(total, size, whole, false)
    show('필요 수량 · ' + pack, count)
    show('남는 양 · ' + unit, count + '*' + size + '-(' + total + ')')
  }
  return finish(
    (session ? '매번 같은 양을 사용' : '매일 같은 양을 사용') +
      (extra ? ' · 여유분은 한 번만 추가' : '') +
      (pack ? ' · 포장 수량은 올림' : '')
  )
}

// Build a quantity from the outside in. This same product can be
// displayed as a total, divided among recipients or used as stock.
function groupedAmount(field, outer, inner, whole) {
  const countLabel = (unit) => (unit === '명' ? '인원' : unit === '일' ? '일수' : unit + '_수')
  let amount = field(countLabel(outer[0]), 4)
  for (const [i, unit] of outer.entries()) {
    const next = outer[i + 1]
    amount +=
      '*' +
      field(
        (unit === '명' ? '인' : unit === '일' ? '하루' : unit) + '당_' + (next ?? inner),
        3,
        true,
        !!next || whole
      )
  }
  return amount
}

// A speaker may name counts rather than give numbers. Bind the repeated
// noun in "A 수 ... A당 B 수" even if ASR joined it to a particle. Only
// short Hangul nouns, never arbitrary spans, may become field names.
const countSuffix = /^(?:개수|수량|수)(?:랑|와|과|로|를|가|는|에|하고|및|만|도|이|알|기준|입력|$)/
const countWord = new RegExp('^(?:몇)?' + units + '(?=씩|인지|인가|이나|들|담|$)')
const packageUnit = new RegExp('^(?:' + containers + ')$')
function countAfter(rest) {
  const measure = rest.match(countWord)?.[1]
  if (measure) return measure
  if (/^(?:개수|수량)/.test(rest)) return '개'
  const noun = rest.match(/^[가-힣]{1,8}/)?.[0] ?? ''
  for (let n = 1; n <= noun.length; n++) {
    if (countSuffix.test(rest.slice(n)) || /^수[가-힣]{1,5}(?:당|마다)/.test(rest.slice(n)))
      return noun.slice(0, n)
  }
  return null
}

function namedCounts(text, s) {
  if (
    !/당|마다|한[가-힣]{1,4}에/.test(s) ||
    !/총|모두|전부|합계|전체|다합|다해서|필요|최소|사야|주문|구매/.test(s)
  )
    return null
  if (
    /나누|나눠|똑같|균등|남는|모자|부족|교대|하루|매일|매번|시간|페이지|일수|퍼센트|중량|무게|용량|리터|미터|그램|인당|사람당|명당|마리당/.test(
      s
    )
  )
    return null
  const questions = Array.from(s.matchAll(new RegExp(ask.source, 'g')))
  const last = questions.at(-1)
  if (!last || s.slice(last.index + last[0].length).startsWith('씩')) return null
  const target = last[1]
  const cover =
    packageUnit.test(target) &&
    /필요|최소|사야|주문|구매/.test(s) &&
    (s.includes(target + '당') || s.includes(target + '마다'))
  const sum = /총|합계|전체|다합|다해서|전부|모두/.test(s)
  if (!cover && !sum) return null

  // Keep separators on the right so that "A당 B 수, C당..." is
  // distinguishable from a compound containing the syllable 수.
  const terms = text
    .replace(/갯수/g, '개수')
    .replace(/[ .,，?!。]+/g, (m) => (m.trim() ? '|' : ''))
    .replace(new RegExp('한(' + containers + ')에(?:는)?', 'g'), '$1당')
  const rates = []
  for (const m of terms.matchAll(/([가-힣]{1,18}?)(?:당|마다)/g)) {
    const left = m[1]
    const rest = terms.slice(m.index + m[0].length).split('|')[0]
    let unit
    for (let n = Math.min(8, left.length); n > 0; n--) {
      const name = left.slice(-n)
      const repeated = terms
        .split(name)
        .slice(1)
        .some((after) => countSuffix.test(after.split('|')[0]))
      if (repeated || packageUnit.test(name) || (name.length > 1 && s.includes('몇' + name))) {
        unit = name
        break
      }
    }
    if (!unit || /시간|하루|주|달|연도|금액|무게|기간|거리|날짜/.test(unit)) continue
    const inner = countAfter(rest)
    if (!inner && /[을를](?:붙|달|놓|끼|넣|깔|배치|설치|씌|걸|장착)/.test(rest)) continue
    if (unit === inner || rates.some((r) => r.unit === unit)) return null
    rates.push({ unit, inner })
  }
  const pack = cover ? rates.find((r) => r.unit === target) : null
  // "B마다 C를 붙인다" is a one-for-one link. It contributes no
  // editable third rate unless a C count per B was actually requested.
  const source = rates.filter(
    (r) =>
      r.unit !== target &&
      (r.inner || !cover || !rates.some((other) => other !== pack && other.inner === r.unit))
  )
  if (!source.length || source.length > 2 || (cover && !pack)) return null
  if (!cover && rates.length !== source.length) return null
  if (source.length === 2) {
    if (source[1].inner === source[0].unit) source.reverse()
    if (source[0].inner !== source[1].unit || source[1].inner === source[0].unit) return null
  }
  const outer = source.map((r) => r.unit)
  const inner = source.at(-1).inner ?? (cover ? pack.inner : target)
  if (!inner || outer.includes(inner)) return null
  const product = pack?.inner ?? inner
  const oneEach = product !== inner
  if (oneEach && !s.includes(inner + '마다') && !s.includes(inner + '당')) return null
  if (!cover && /여유분|여분|재고|보유량|추가분/.test(s)) return null
  const { field, show, finish } = calculator(cover ? 'coverage' : 'total')
  let total = groupedAmount(field, outer, inner, true)
  if (!cover) {
    show('합계 · ' + target, total)
    return finish('같은 개수씩 들어 있다고 가정 · 단위별 수량을 곱함')
  }
  if (/여유분|여분|추가분/.test(s)) total += '+' + field('여유분_' + product, 2)
  show('총 필요량 · ' + product, total)
  if (/재고|보유량|이미있는/.test(s))
    total = 'max(0,' + total + '-' + field('보유량_' + product, 3) + ')'
  const size = field(target + '당_' + product, 8, true)
  const count = batches(total, size, true, false)
  show('필요 수량 · ' + target, count)
  show('포장 여유분 · ' + product, count + '*' + size + '-(' + total + ')')
  return finish(
    (oneEach ? inner + '마다 ' + product + ' 한 개 · ' : '') +
      '전체 필요량을 합산한 뒤 포장 수량 올림'
  )
}

// A question such as "the number of cups ... how many mL in each?"
// contains two counters. The last one asks for the continuous share,
// while the earlier cup count is an editable whole-number divisor.
const vessels = '물병|물통|용기|그릇|수통|컵|잔|병|통|봉지|팩|캔|접시|공기'
const perVessel = new RegExp('(?:한|각)?(' + vessels + ')(?:당|마다|에|에는|은|는|의)')
const vesselName = new RegExp(vessels)
function measuredShare(s) {
  if (
    !/나누|나눠|나눌|배분|분배|분할|공평|동일|균등|똑같|고르게|소분|따르|따라|부어/.test(s) ||
    /가득|최대|최소|필요한병|몇개까지|얼마나남|몇명까지|구입|구매|주문|각기다른|섞어/.test(s)
  )
    return null
  const question = s.slice(s.lastIndexOf('몇'))
  const kind = /^(?:몇)(?:밀리리터|리터|킬로그램|그램|센티미터|미터|ml|㎖|cc|l|kg|g|cm|m)/.test(
    question
  )
  const each = /얼마씩|얼마나씩|얼마가|얼마나들|당얼마|한잔분량|나눈양|담을양|각각얼마/.test(s)
  if (!kind && !each) return null
  const vessel = s.match(perVessel)?.[1] ?? s.match(vesselName)?.[0]
  const person = /인당|한명당|사람당|각자|한사람에|한명에/.test(s)
  if (!vessel && !person) return null
  const output = kind ? measure(question) : measure(s)
  if (!output) return null
  const prefix = kind ? s.slice(0, s.lastIndexOf('몇')) : s
  const source = /밀리리터|리터|킬로그램|그램|센티미터|미터|ml|㎖|cc|kg|cm|몇[lgm]/.test(prefix)
    ? measure(prefix)
    : output
  const scale = { L: 1000, mL: 1, kg: 1000, g: 1, m: 100, cm: 1 }
  const family = { L: 'volume', mL: 'volume', kg: 'mass', g: 'mass', m: 'length', cm: 'length' }
  if (family[source] !== family[output]) return null
  const { field, show, finish, checks } = calculator('share')
  let amount = field('전체_분량_' + source, 900, false, false)
  if (/빼고|제외|남겨|따로두/.test(s)) {
    const reserve = field('제외할_분량_' + source, 20, false, false)
    checks.push(amount + '>=' + reserve)
    amount = '(' + amount + '-' + reserve + ')'
  }
  const divisor = field(person ? '인원' : vessel + '_수', 5, true)
  if (source !== output) amount += '*' + scale[source] / scale[output]
  show((person ? '한 명' : vessel) + '당 분량 · ' + output, amount + '/' + divisor)
  return finish('같은 양으로 나누기 · 나눈 분량은 소수점까지 계산')
}

const saleUnit = new RegExp('(' + containers + ')(?:당|마다|단위|으로만|로만|씩만|에든|에들|에담)')
function purchasedPack(s) {
  if (
    !/사야|사면|살때|사서|살수|구매|주문|구입|묶음판매|단위로만|으로만팔|로만팔/.test(s) ||
    !/남[아을는지나게니고았]|나머지|여분|잔량|잉여|초과|더사게/.test(s) ||
    /몇[가-힣]{1,3}씩나누|최대|팔면|팔고/.test(s)
  )
    return null
  return s.match(saleUnit)?.[1] ?? s.match(packageName)?.[0]
}

function plan(s) {
  const purchase = purchasedPack(s)
  const target = purchase ?? s.match(ask)?.[1]
  const scopes = [...new Set(Array.from(s.matchAll(per), (m) => m[1] ?? m[2]))]
  const ratePerson =
    /인당|사람당|명당|학생당|손님당|참가자당|직원당|친구당|한사람에|한명에|각자|한명씩|한사람씩/.test(
      s
    )
  const people =
    ratePerson ||
    /인원|사람|인수|학생|아이들|친구|손님|참가|참석|직원|명씩|단체|회원|동료|어린이|한명이|일행|각자|모두에게/.test(
      s
    )
  const group = s
    .match(
      /모둠|학급|그룹|팀|조(?!각|금|립|합|건|절|리|명)|교대|테이블|객실|가구|가정|한반|반당|반수|몇반|몇방/
    )?.[0]
    ?.replace(/한반|반당|반수|몇반/, '반')
    .replace('몇방', '방')
  const transport = /버스|차량|승합차|자동차|택시|승용차/.test(s)
  const seats = transport || /테이블|객실|의자|자리|좌석|숙소|숙박|정원|승객|탑승/.test(s)
  const box = s.match(packageName)?.[0]
  const distribute = /배분|분배|나눠|나누|나눌|나눴|분할|배정|똑같|균등|공평/.test(s)
  const pack = /포장|담으|담을|담아|담기|담는|싣|실으|실을|채우|묶어|묶으|묶을|들어가/.test(s)
  const produce = /만들|만드|생산|제작|자르|자를|재단|뽑을|구울|조립|인쇄/.test(s)
  const need =
    /필요|준비|사야|사면|살까|구입|주문|구매|예약|빌려|대여|최소|충분|모두담|전부담/.test(s)
  const complete = /최대|완성|온전|가득|꽉|채울|가능|할수|만들수|나오|나올|쓸수|먹을수|줄수/.test(s)
  const remainder = /나머지|남는|남을|남나|남아|남지|남고|남니|남게|잔량|여분|모자|부족/.test(s)
  const total = /총|전체|모두합|전부합|합계|다합|다해서|합치/.test(s)
  const byUnit = /몇[가-힣]{1,3}씩|얼마씩|얼마나씩|각자얼마|한명몫|한사람몫/.test(s)
  const askGroup =
    !byUnit &&
    target &&
    (target === group ||
      (packageName.test(target) && need) ||
      (target === box && (!total || scopes.includes(target))) ||
      (transport && target === '대'))
  const each = ratePerson || /씩|개수만큼/.test(s)
  const periodic = /며칠|몇일|하루|매일|날마다/.test(s)
  const mass = measure(s)
  const rate = scopes.filter((u) => !['명', '사람'].includes(u))
  if (
    !target &&
    !(distribute && remainder) &&
    !/얼마|며칠|나머지|남는|부족|계산|합계|총량|총수량|총개수|필요한수|필요량|최대수량|총인원/.test(
      s
    )
  )
    return null
  if (rate.length > 2 || (rate.length > 1 && ratePerson)) return null
  const countedPeople = seats || (group && !each && people) || target === '명'
  const pieces = s.match(
    /조각|인분|마리|켤레|송이|페이지|(?:장|권|병|개|알|잔|벌|대|매|명|자루|캔|팩)(?=씩|수량|개수)/
  )?.[0]
  const item = pieces ?? (countedPeople ? '명' : /피자/.test(s) ? '조각' : '개')
  const reserved = /따로|빼고|제외|남겨|남기고|예비로|덜어/.test(s)
  const stock =
    /이미|사둔|사놓|사둬|샀|보유|가지고있|남아있|남은수량|기존|재고|있는것|갖고있|남은거|남은것|미리산|있는분량/.test(
      s
    )
  const extra =
    /여유분|예비분|추가분|여유있게|넉넉하게|비상용|여유수량|예비로/.test(s) ||
    (purchase ? /여분(?:까지|을더|도더)/.test(s) : /여분/.test(s))

  // A supply is exhausted only after whole days / runs / servings.
  const days = /며칠|몇일/.test(s) && /먹|소비|소모|쓸|쓰|사용|버틸|가능|지속/.test(s)
  const capacity =
    days ||
    (!purchase &&
      !need &&
      !(distribute && (byUnit || remainder)) &&
      (produce || complete) &&
      (mass || pack || box || group || /재료|부품|수량|보유|재고/.test(s)))
  const coverage =
    !capacity &&
    (purchase ||
      askGroup ||
      (seats && target !== '명' && need) ||
      (box && need && !byUnit && !total && target !== '명' && !ratePerson && !scopes.length))
  if (capacity || coverage) {
    if (/의자/.test(s) && !transport && !group) return null
    if (!days && !target && !group && !box && !transport && !produce) return null
    const outer = days
      ? '일'
      : target === '개' && (transport || group)
        ? transport
          ? '대'
          : group
        : (target ?? (transport ? '대' : (group ?? box ?? '개')))
    const consumer =
      !seats && !group && people && (each || need || days || distribute) && target !== '명'
    // Leave plain single-step packaging and material requests to the
    // original arithmetic planner. Multiple ingredients use capacities().
    if (produce && /(?:과|와|하고|랑|및).{1,10}(?:으로|가지고|있어)/.test(s)) return null
    if (
      !days &&
      !seats &&
      !group &&
      !consumer &&
      !remainder &&
      !purchase &&
      !reserved &&
      !extra &&
      !stock &&
      !rate.length &&
      /상자|박스|묶음|봉지|포대|원단|옷감|밀가루|반죽|목재|리본/.test(s)
    )
      return null
    const discrete = /개수|낱개|병수|캔수|장수|자루수/.test(s)
    const counted = /병수/.test(s)
      ? '병'
      : /캔수/.test(s)
        ? '캔'
        : /장수/.test(s)
          ? '장'
          : /자루수/.test(s)
            ? '자루'
            : '개'
    const remainderUnit =
      purchase &&
      Array.from(s.matchAll(new RegExp(ask.source, 'g')), (m) => m[1]).find((u) => u !== purchase)
    const inner =
      remainderUnit ||
      (seats || (group && people)
        ? '명'
        : pieces && pieces !== outer
          ? pieces
          : discrete
            ? counted
            : (mass ?? (item === outer ? '개' : item)))
    const whole = inner !== mass
    const { field, show, finish, checks } = calculator(capacity ? 'capacity' : 'coverage')
    const quantity = (name, value, positive = false) =>
      field(name + '_' + inner, value, positive, whole)
    const demand = consumer && !capacity
    let amount = demand
      ? field('인원', 12) + '*' + quantity('인당_필요량', 2, true)
      : quantity(capacity ? '보유량' : purchase ? '필요량' : '전체', 25)
    // Extra demand is a single addition. Existing stock is subtracted
    // before rounding, even if it already covers the entire request.
    if (extra && !capacity) amount += '+' + quantity('여유분', 2)
    if (reserved && (capacity || (!extra && !stock))) {
      const reserve = quantity('제외할_분량', 2)
      checks.push(amount + '>=' + reserve)
      amount += '-' + reserve
    }
    const gross = amount
    let existing
    if (stock && !capacity) {
      existing = quantity('이미_있는_수량', 3)
      amount = 'max(0,' + gross + '-' + existing + ')'
    }
    let size = quantity((days ? '하루' : outer) + '당_' + (capacity ? '사용량' : '용량'), 6, true)
    if (consumer && capacity) size += '*' + field('인원', 3, true)
    const count = batches(amount, size, whole, capacity)
    if (demand || existing) show('총 필요량 · ' + inner, gross)
    if (existing) show('추가 필요량 · ' + inner, amount)
    show(
      (capacity ? '최대 수량' : purchase ? '최소 구매 수량' : '필요 수량') + ' · ' + outer,
      count
    )
    const used = count + '*' + size
    show(
      (capacity || existing || purchase ? '남는 양' : seats ? '빈자리' : '여유 용량') +
        ' · ' +
        inner,
      capacity ? amount + '-' + used : used + (existing ? '+' + existing : '') + '-(' + gross + ')'
    )
    return finish(
      capacity
        ? '온전히 채울 수 있는 단위만 계산'
        : purchase
          ? '포장 단위로 올려 구매 · 사용 후 남는 양 계산'
          : '전체를 담도록 올림 · 마지막 단위의 여유 포함'
    )
  }

  // Fixed recipients take equal whole shares. Measured volumes and
  // lengths can instead be divided continuously.
  if (
    (distribute || byUnit || (ratePerson && !need && !total)) &&
    !produce &&
    !/부족|모자/.test(s) &&
    (byUnit || remainder || !need) &&
    (people || group || box || byUnit)
  ) {
    const contents = rate.filter((unit) => packageName.test(unit) && unit !== target)
    const recipient =
      group ??
      (people || (contents.length && /전부|모두|모아|합쳐|나눠주/.test(s))
        ? '명'
        : (rate[0] ?? box ?? '명'))
    const inner = target ?? pieces ?? (countedPeople ? '명' : (mass ?? item))
    const whole = inner !== mass
    const { field, show, finish, checks } = calculator('share')
    const source = contents.filter((unit) => unit !== recipient && unit !== inner)
    let amount = source.length
      ? groupedAmount(field, source, inner, whole)
      : field('전체_' + inner, 23, false, whole)
    if (source.length) show('전체 수량 · ' + inner, amount)
    if (reserved) {
      const reserve = field('제외할_분량_' + inner, 3, false, whole)
      checks.push(amount + '>=' + reserve)
      amount += '-' + reserve
    }
    amount = '(' + amount + ')'
    const n = field(recipient === '명' ? '인원' : recipient + '_수', 5, true)
    const share = amount + '/' + n
    show(
      (recipient === '명' ? '한 명' : recipient) + '당 · ' + inner,
      whole ? 'floor(' + share + ')' : share
    )
    if (whole) show('남는 수량 · ' + inner, amount + '%' + n)
    const note = source.length ? '포장별 수량을 합산 · ' : ''
    return finish(
      note + (whole ? '같은 개수씩 나누고 나머지는 따로 표시' : '같은 단위로 균등하게 분배')
    )
  }

  // Compose repeated scopes such as class × students × handouts.
  if (
    !(total || need || remainder) ||
    byUnit ||
    (!rate.length && !ratePerson && !each && !periodic && !(people && need))
  )
    return null
  if (target && rate.includes(target)) return null
  if (!target && !mass && !/수량|개수|인원|필요량|총량|남는/.test(s)) return null
  const inner = target ?? pieces ?? (countedPeople ? '명' : (mass ?? item))
  const outer = rate.length ? [...rate] : ratePerson || people ? ['명'] : []
  if (ratePerson && !outer.includes('명')) outer.push('명')
  if (periodic && !/하루총|하루에총|하루동안|하루전체/.test(s)) outer.unshift('일')
  if (!outer.length || outer.length > 2 || outer.includes(inner)) return null
  const whole = inner !== mass
  const { field, show, finish } = calculator('total')
  let amount = groupedAmount(field, outer, inner, whole)
  if (extra) amount += '+' + field('여유분_' + inner, 2, false, whole)
  show((need ? '총 필요량' : '합계') + ' · ' + inner, amount)
  if (stock || (remainder && !extra)) {
    const have = field('보유량_' + inner, 20, false, whole)
    show('부족한 양 · ' + inner, 'max(0,' + amount + '-' + have + ')')
    show('남는 양 · ' + inner, 'max(0,' + have + '-(' + amount + '))')
  }
  return finish('각 단위의 수량이 같다고 가정 · 단위당 수량을 차례로 곱함')
}

export function inferBatches(text) {
  if (typeof text !== 'string' || text.length > 320 || !/[가-힣]/.test(text)) return null
  const s = text
    .toLowerCase()
    .replace(/[\s,.!?。]/g, '')
    .replace(/갯수/g, '개수')
    .replace(
      /(?:미리리터|밀리리터|밀리리타|미리리타|밀리ℓ|밀리리틀|밀리(?=씩|야|지|가|를|인지|$))/g,
      'ml'
    )
  if (
    /[\d%₩$=<>{}[\]\x00-\x1f]|기록|순위|평균|비교|확률|가격|금액|이익|요금|정산|매출|예산|비용|단가|할인|원씩|원짜리|몇원|수수료|퍼센트|비율|농도|연비|전력|부피|넓이|가로|세로|면적|거리|속도|몇시간|몇분|몇초|기한|목표|달성|입력|목록|명단|당번|돌아가며|돌아가면서|랜덤|무작위|투표|순서|시간표|말고|하지마|취소|삭제|지우|알림|서로다른|각각다른/.test(
      s
    )
  )
    return null
  if (/[\x00-\x1f]/.test(text)) return null
  const unbound = text
    .toLowerCase()
    .replace(singular, ' ')
    .replace(/한\s*(?:컵|잔|병|통|그릇|용기|접시)\s*(?=은|는|마다|당|에|의)/g, ' ')
    .replace(/한\s*(?:명|사람)(?:이|은|는|에게)\s*(?=몇|얼마)/g, ' ')
    .replace(/한\s*끼(?:니)?\s*(?=에|당|마다|기준)/g, ' ')
  if (amount.test(unbound) || quantities(unbound).length) return null
  if (
    /기록|변화|분담금|나눠내|더치|회비|시급|수입|월급|용돈|저축|총액|거스름|지불|내야|결제|배달비|배송비|시간당|(?<![가-힣])분당|초당|칼로리|열량|매주|매달|이자|주식|구간|최저|비교|반반|반씩|반으로|할인|작년|날짜|어제|추첨/.test(
      s
    )
  )
    return null
  if (/인쇄|프린트|출력|복사/.test(s) && /페이지|쪽수|양면|단면|부수|매수|복사본/.test(s))
    return printing(s)
  if (
    /하루|매일|날마다|며칠|몇일/.test(s) &&
    /공부|문제집|독서|페이지|읽어|읽을|저금|저축|외우|진도|생산|제작/.test(s)
  )
    return null
  const use = measuredShare(s) ?? consumption(s)
  if (use || /매번/.test(s)) return use
  return weight(s) ?? balance(s) ?? namedCounts(text, s) ?? plan(s)
}
