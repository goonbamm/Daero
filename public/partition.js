// Equal linear partitions and uniform layers. The speaker supplies the
// roles and units. Only internal field names enter the expressions.
import { quantities } from './ground.js'

function calculation(kind) {
  const fields = [],
    checks = [],
    outputs = []
  function field(key, value, allowZero = false) {
    fields.push('num ' + key + ' = ' + value)
    checks.push(key + (allowZero ? '>=0' : '>0'))
    return key
  }
  function show(label, expr) {
    outputs.push('show ' + label + ' = _valid ? round(' + expr + ',8) : "—"')
  }
  function finish(note, message = '치수와 단위당 용량은 양수로 입력하세요') {
    return {
      lines: [
        'section ' + note,
        ...fields,
        'let _valid = ' + checks.join(' && '),
        ...outputs,
        'alert !_valid => "' + message + '"',
      ],
      cues: ['geometry:' + kind],
      confidence: 0.9,
    }
  }
  return { field, checks, show, finish }
}

const scale = { mm: 1, cm: 10, m: 1000 }
function convert(value, from, to) {
  return from === to ? value : '(' + value + '*' + scale[from] / scale[to] + ')'
}

// Parse metric powers before individual lengths so a square metre never
// silently supplies a depth unit.
function normalize(text) {
  return text
    .toLowerCase()
    .replace(/[\s.,?!。]/g, '')
    .replace(/두깨|두꼐/g, '두께')
    .replace(/칸마기|칸막히|칸막의/g, '칸막이')
    .replace(/센[티치](?:미터|미타)?|㎝/g, 'cm')
    .replace(/밀리(?:미터|미타)|㎜/g, 'mm')
    .replace(/밀리리터|㎖/g, 'ml')
    .replace(/리터|ℓ/g, 'l')
    .replace(/미터|미타/g, 'm')
    .replace(/(?:세제곱|입방)(cm|mm|m)/g, '$1³')
    .replace(/(?:제곱|재곱|평방)(cm|mm|m)/g, '$1²')
    .replace(/㎡/g, 'm²')
    .replace(/㎥/g, 'm³')
    .replace(/(cm|mm|m)2/g, '$1²')
    .replace(/(cm|mm|m)3/g, '$1³')
}
const packages =
  /포대|마대|자루|봉지|봉투|박스|상자|묶음|포장|팩|통(?!해)|병|캔|포(?=당|를|씩|에|로|가|필요|사야|구매|$)|봉/
function layer(s) {
  if (
    !/면적|넓이|²/.test(s) ||
    !/두께|깊이|높이|두껍|두텁/.test(s) ||
    !/몇|얼마|필요량|부피|최소|계산/.test(s) ||
    /무게|질량|kg|그램|밀도|수축|팽창|손실|여분|압축|다짐|다지는|가로.*세로|세로.*가로|테두리|원기둥|반지름|지름/.test(
      s
    )
  )
    return null
  const pack = s.match(packages)?.[0]
  if (!/깔|채우|채울|펴바|덮|뿌리|붓|부어|층|깊이/.test(s) && !pack) return null
  const area = s.match(/(cm|mm|m)²/)?.[1] ?? 'm'
  const lengths = [...new Set(s.replace(/(?:cm|mm|m)[²³]|ml/g, '').match(/cm|mm|m/g))]
  if (lengths.length > 1) return null
  const depth = lengths[0] ?? 'cm'
  const volume = s.includes('ml') ? 'mL' : (s.match(/(?:cm|mm|m)³/)?.[0] ?? 'L')
  const cubes = { 'm³': 1e9, L: 1e6, 'cm³': 1000, mL: 1000, 'mm³': 1 }
  const factor = (scale[area] ** 2 * scale[depth]) / cubes[volume]
  const { field, show, finish } = calculation('layer')
  const base = field('면적_' + area + '²', 5)
  const thickness = field('두께_' + depth, 3)
  const total = base + '*' + thickness + '*' + factor
  if (pack) {
    const capacity = field(pack + '당_용량_' + volume, 20)
    const count = 'max(1,ceil(round((' + total + ')/' + capacity + ',8)))'
    show('최소 구매 수량 · ' + pack, count)
  }
  show('전체 부피 · ' + volume, total)
  return finish('두께가 고르고 부피 변화가 없는 경우' + (pack ? ' · 포장 단위로 올림' : ''))
}

function linear(s) {
  const divider =
    /칸막이|분리판|중간판|구분판|가림판|선반판|판자|사이판|구획판|분할판|칸을나누는판/.test(s)
  const thickness = /두께|굵기|두꺼|두껍/.test(s)
  const limit = /최대|상한|한도|넘지않|넘으면안|이하|제한|허용/.test(s)
  const even = /똑같|같은|같게|일정|균등|고르게|동일|등분|나누|나눈|나눠|맞추/.test(s)
  const stairs = /계단|단높이|한단|단수|층고/.test(s)
  if (
    (!divider && !limit) ||
    (!even && !/한칸|칸마다|칸당|간격|단당|최소/.test(s)) ||
    !/길이|폭|너비|높이|간격|거리|가로|세로|층고|단차/.test(s) ||
    !/몇|얼마|계산|구하|궁금|알고싶|최소/.test(s) ||
    /면적|둘레|원형|사방|최대개수|최대몇개|최대몇칸|최대한많|가격|요금|부피|²|³|비용|여백|여유|경사|무게|마진/.test(
      s
    )
  )
    return null
  if (thickness && !divider) return null
  const vertical = stairs || /높이|세로/.test(s)
  const span = vertical ? '높이' : /폭|너비|가로/.test(s) ? '폭' : '길이'
  const lengths = [...new Set(s.match(/cm|mm|m/g))]
  const fallback = lengths[0] ?? (stairs || divider ? 'cm' : 'm')
  const large = s.match(/(?:전체|총|안쪽|내부|내측|층고|전체길이)[가-힣]{0,6}(cm|mm|m)/)?.[1]
  const small = s.match(/(?:최대|제한|한도|두께|굵기|허용)[가-힣]{0,6}(cm|mm|m)/)?.[1]
  if (lengths.length > 1 && (!large || !small || (thickness && limit))) return null
  const unit = small ?? fallback
  const extentUnit = large ?? fallback
  const output = s.match(/몇(cm|mm|m)(?:야|가|나|씩|일까|$)/)?.[1] ?? unit
  const { field, checks, show, finish } = calculation(limit ? 'spacing' : 'partition')
  const extent = convert(
    field('전체_' + span + '_' + extentUnit, stairs ? 260 : 100),
    extentUnit,
    unit
  )
  const width = thickness ? field('칸막이_두께_' + unit, 2, true) : null
  let count
  if (limit) {
    const max = field('최대_' + (stairs ? '단높이' : '간격') + '_' + unit, stairs ? 18 : 25)
    // N gaps contain N-1 interior dividers, so adding one thickness
    // to both the extent and the limit yields the minimum gap count.
    const ratio = width
      ? '(' + extent + '+' + width + ')/(' + max + '+' + width + ')'
      : extent + '/' + max
    count = 'max(1,ceil(round(' + ratio + ',8)))'
  } else {
    const givenGaps = /칸수|몇칸으로|몇칸을/.test(s) && !/칸막이(?:를|의)?(?:수|몇|개수)/.test(s)
    const given = field(givenGaps ? '칸_수' : '칸막이_개수', 3, !givenGaps)
    checks.push('floor(' + given + ')==' + given)
    count = givenGaps ? given : '(' + given + '+1)'
  }
  const clear = width ? '(' + extent + '-(' + count + '-1)*' + width + ')' : extent
  if (width) checks.push(clear + '>0')
  const label = stairs ? '한 단 높이' : divider ? '한 칸 ' + span : '실제 간격'
  show(label + ' · ' + output, convert(clear + '/' + count, unit, output))
  show((limit ? '최소 ' : '') + (stairs ? '단 수' : divider ? '칸 수' : '구간 수'), count)
  if (limit && /양끝|양쪽끝|시작과끝/.test(s) && /기둥|말뚝|지주/.test(s))
    show('양끝 포함 기둥 수', count + '+1')
  const note = limit ? '최대 간격을 넘지 않는 최소 구간 수' : '내부 칸막이보다 칸이 하나 더 많음'
  return finish(
    note + (width ? ' · 칸막이 두께 제외' : ' · 같은 간격으로 나눔'),
    '전체 길이와 간격, 칸막이 수와 두께를 확인하세요'
  )
}

export function inferPartition(text) {
  if (typeof text !== 'string' || text.length > 320 || !/[가-힣]/.test(text)) return null
  const s = normalize(text)
  if (
    /[\d%$₩<>=]|기록|비교|취소|말고|하지마|삭제|인치|피트|야드|킬로|퍼센트|수수료|확률|속도|금액|시간|배수|서로다른|각각다른/.test(
      s
    )
  )
    return null
  const unbound = text
    .replace(/(cm|mm|m)[23]/gi, '$1')
    .replace(
      /한\s*(?:칸|단|장|개|포대|자루|봉지|통|병|구간)\s*(?=당|에|의|마다|폭|간격|길이|높이|두께|최대)/g,
      ''
    )
  if (
    quantities(unbound).length ||
    /(?:^|[^가-힣])(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉|열|스무|[영일이삼사오육칠팔구십백천만]+)\s*(?:센티|센치|밀리|미터|단|포대|봉지|자루|칸|장|개|리터|cm|mm|m)/i.test(
      unbound
    )
  )
    return null
  return layer(s) ?? linear(s)
}
