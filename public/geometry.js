// Derive a measurement first. Unit prices, work rates and packaging then
// apply to that measurement independently of the objects being described.
import { quantities } from './ground.js'
import { rates } from './units.js'
import { spatial } from './spatial-rates.js'

const forms =
  /정육면체|직육면체|(?:직|정)사각(?:뿔|기둥)|직사각(?:형|경)?|정사각(?:형|경)?|평행사변형|마름모|삼각형|사다리꼴|원기둥|원뿔|원통|구형|구체의|원형|원모양|동그란|둥근|원판|원반/g
const dimensions = {
  length: ['둘레_m', '미터당_단가_원', '시간당_길이_m', '한개당_길이_m'],
  area: ['면적_m²', '제곱미터당_단가_원', '시간당_면적_m²', '한개당_면적_m²'],
  volume: ['부피', '세제곱미터당_단가_원', '시간당_부피', '한개당_부피_m³'],
}

function shape(word) {
  if (/^구/.test(word)) return 'sphere'
  if (/^마름/.test(word)) return 'rhombus'
  if (/^평행/.test(word)) return 'parallelogram'
  if (/^직/.test(word)) return 'rectangle'
  if (/^정/.test(word)) return 'square'
  if (/^삼/.test(word)) return 'triangle'
  if (/^사다리/.test(word)) return 'trapezoid'
  return 'circle'
}

function size(kind, dimension, prefix, inputs, diameter, tapered) {
  const factor = prefix === '제외_' ? 0.5 : 1
  const field = (key, suggested) => {
    const label = prefix + key
    inputs.push({ label, suggested: suggested * factor })
    return label
  }
  const perimeter = dimension === 'length'
  let expr
  if (kind === 'sphere') {
    if (perimeter) return null
    const r = diameter ? '(' + field('지름', 4) + '/2)' : field('반지름', 2)
    return '4*pi*' + r + '*' + r + (dimension === 'volume' ? '*' + r + '/3' : '')
  } else if (kind === 'rhombus') {
    if (dimension === 'volume') return null
    const a = field('긴_대각선', 6)
    const b = field('짧은_대각선', 4)
    return perimeter ? '2*sqrt(' + a + '*' + a + '+' + b + '*' + b + ')' : a + '*' + b + '/2'
  } else if (kind === 'parallelogram') {
    if (dimension === 'volume') return null
    const a = field('밑변', 6)
    return perimeter ? '2*(' + a + '+' + field('옆변', 4) + ')' : a + '*' + field('높이', 3)
  } else if (kind === 'triangle' && perimeter) {
    return [field('첫째_변', 3), field('둘째_변', 4), field('셋째_변', 5)].join('+')
  } else if (kind === 'circle') {
    const radius = diameter ? '(' + field('지름', 4) + '/2)' : field('반지름', 2)
    expr = perimeter ? '2*pi*' + radius : 'pi*' + radius + '*' + radius
  } else if (kind === 'square') {
    const side = field('한변', 4)
    expr = perimeter ? '4*' + side : side + '*' + side
  } else if (kind === 'rectangle') {
    const x = field('가로', 6)
    const y = field('세로', 4)
    expr = perimeter ? '2*(' + x + '+' + y + ')' : x + '*' + y
  } else {
    if (dimension !== 'area') return null
    const bottom = field(kind === 'trapezoid' ? '아랫변' : '밑변', 6)
    const span = kind === 'trapezoid' ? '(' + bottom + '+' + field('윗변', 4) + ')' : bottom
    expr = span + '*' + field('높이', 3) + '/2'
  }
  if (dimension === 'volume') {
    expr += '*' + field('높이', 3)
    if (tapered) expr += '/3'
  }
  return expr
}

// Invert one observed invariant into the missing length. Keep all derived
// dimensions visible when a later speech fragment specifies which to use.
function inverse(s, metric, kind) {
  if (/제외|뺀|가격|단가|비용|용량|부피|제곱근|반원|둘레와면적의합/.test(s)) return null
  const edge = s.search(/둘레|원주|한바퀴/)
  const area = s.search(/넓이|면적|제곱|평방|[cm]²/i)
  if (edge < 0 && area < 0) return null
  const edgeKnown = edge >= 0 && (area < 0 || edge < area)
  const perimeter = '둘레_' + metric
  const surface = '면적_' + metric + '²'
  const given = edgeKnown ? perimeter : surface
  const field = (key, value) => 'num ' + key + ' = ' + value
  const lines = [field(given, edgeKnown ? 20 : 24)]
  const knownAt = edgeKnown ? edge : area
  let condition = given + '>0'
  const outputs = []
  const length = (label) => label + '_' + metric
  if (['rectangle', 'triangle', 'parallelogram'].includes(kind)) {
    if (kind !== 'rectangle' && edgeKnown) return null
    const sides = Array.from(s.matchAll(/가로|너비|폭|한변|세로|높이|밑변/g))
    if (!sides.length || sides.length > 2) return null
    const side = sides[0]
    // Don't reverse a forward request naming both sides before the target.
    if (
      sides.length === 2 &&
      (sides[1].index < knownAt || /(?:넓이|면적|둘레)(?:를|을|는|은)(?:가로|세로|너비|폭)/.test(s))
    )
      return null
    if (
      side.index < knownAt &&
      !/알면|알때|알아|알고|주어|재면|쟀|재고|안다/.test(s.slice(knownAt))
    )
      return null
    const vertical = /세로|높이/.test(side[0])
    const [x, y] = kind === 'rectangle' ? ['가로', '세로'] : ['밑변', '높이']
    const a = length(vertical ? y : x),
      b = length(vertical ? x : y)
    lines.push(field(a, 6))
    condition += ' && ' + a + '>0'
    if (edgeKnown) condition += ' && ' + perimeter + '>2*' + a
    outputs.push([
      b,
      edgeKnown ? perimeter + '/2-' + a : (kind === 'triangle' ? '2*' : '') + surface + '/' + a,
    ])
    if (kind === 'rectangle')
      outputs.push(edgeKnown ? [surface, a + '*' + b] : [perimeter, '2*(' + a + '+' + b + ')'])
  } else if (kind === 'circle' || kind === 'square') {
    if (kind === 'circle' && /원통|원기둥|원뿔/.test(s)) return null
    const sideAt = s.search(/반지름|지름|직경|한변/)
    if (sideAt >= 0 && sideAt < knownAt) return null
    if (
      sideAt < 0 &&
      /(?:면적|넓이|둘레|원주)(?:와|과|랑|이랑|하고)(?:면적|넓이|둘레|원주)/.test(s)
    )
      return null
    if (
      (area < 0 || edge < 0) &&
      sideAt < 0 &&
      !/알면|알때|주어|재면|쟀|재고/.test(s.slice(knownAt))
    )
      return null
    const circle = kind === 'circle'
    const a = length(circle ? '반지름' : '한변')
    const factor = circle ? '2*pi' : '4',
      scale = circle ? 'pi' : '1'
    outputs.push([
      a,
      edgeKnown ? perimeter + '/(' + factor + ')' : 'sqrt(' + surface + '/' + scale + ')',
    ])
    if (circle) outputs.push([length('지름'), '2*' + a])
    outputs.push(edgeKnown ? [surface, scale + '*' + a + '*' + a] : [perimeter, factor + '*' + a])
  } else return null
  lines.push('let _possible = ' + condition)
  for (const [label, expr] of outputs) {
    lines.push('let ' + label + ' = _possible ? ' + expr + ' : 0')
    lines.push('show ' + label + ' = _possible ? round(' + label + ',8) : "—"')
  }
  lines.push('alert !_possible => "치수로 양수인 변을 구할 수 없습니다"')
  return { lines, cues: ['geometry:inverse', 'shape:' + kind], confidence: 0.91 }
}

export function inferGeometry(text) {
  // Speech can split a shape across arbitrary spaces, including a liaison
  // between 각 and 형. Require a geometric operation or rate as well.
  // Normalize structural numbers before checking for supplied measurements.
  // A single sheet or one complete circuit describes an object and its
  // boundary. Other quantities must not disappear into suggested values.
  const normalized = text
    .replace(/(?:한|(?<!\d)1)\s*(장|개|바퀴)(?!\s*(?:당|마다|씩|에몇))/g, '한$1')
    .replace(/(?<!\d)3\s*(?:개(?:의)?\s*)?변/g, '세변')
    .replace(/(?<!\d)3\s*각\s*형/g, '삼각형')
    .replace(/(?<!\d)4\s*다리\s*(?:꼴|골)/g, '사다리꼴')
    .replace(/(kg|g)\s*\/\s*(cm|m)[3³]/gi, '밀도$1/$2³')
  const s = normalized
    .replace(/[\s,.?!]/g, '')
    .replace(/([정직])(?:사|4)(?:각|가|갓|각형)(?:뿔|불|풀|뿌리|뿌)(?!기)/g, '$1사각뿔')
    .replace(/(?:제|전|정)(?:육|륙|6)(?:면|명)(?:체|채|재)/g, '정육면체')
    .replace(/(?:밀리|미리)(?:리터|리타)|m[lℓ]|㎖/gi, '밀리리터')
    .replace(/한바[키귀]/g, '한바퀴')
    .replace(/(?:세|새|쎄)(?:개의?|가지)?(?:변|편)(?=이|의|을|길이|모두|다)/g, '세변')

    .replace(/세모난|세모꼴|세모모양/g, '삼각형')
    .replace(/평행(?:사|4)(?:변|번|병)(?:형|경|영)/g, '평행사변형')
    .replace(/마[름른늠]모|마르모/g, '마름모')
    .replace(/대각썬|대각성/g, '대각선')
    .replace(/(?:직|지|즉)(?:육|륙|6)(?:면|명)(?:체|채|재)/g, '직육면체')
    .replace(/(?:겉|것|건|건너|겉에|겉의)(?:넓이|널비|너비|넓기|넓|넙이)/g, '겉넓이')
    .replace(/널비|널비이|넙이|너비(?=가?몇(?:제곱|평방))/g, '넓이')
    .replace(/경사루|경사료|경사노/g, '경사로')
    .replace(/세(?:제곱|재곱)|입방/g, '세제곱')
    .replace(/평방|[재제]곱|[재제]고(?=센[치티]|밀리)/g, '제곱')
    .replace(/(?:cm|㎝)2/gi, 'cm²')
    .replace(/사(?:가경|각경|각형|각영|각혀)/g, '사각형')
    .replace(/(?:삼|3)(?:가경|각경|각영|각형)/g, '삼각형')
    .replace(/(?:직|직사)가경/g, '직사각형')
    .replace(/재고(?:미터|미타|미터스)|제곱미터스/g, '제곱미터')
    .replace(/(?:지름|지름이)(?=랑)/g, '지름')
    .replace(/밑뼌|밑편|믿변|밑면(?=이?랑높이)/g, '밑변')
    .replace(/[제째재]곱(?:미터|미터스|미타)/g, '제곱미터')
    .replace(/(원|직사각형|정사각형|삼각형)의?너비가몇제곱/g, '$1의면적이몇제곱')
    .replace(/[정전]사(?:각형|각경|가경)/g, '정사각형')
    .replace(/(?:직|정)육면채/g, (w) => w[0] + '육면체')
    .replace(/네모난|네모모양/g, '직사각형')
    .replace(/직껑|직꼉/g, '직경')
    .replace(/돌래|둘래|돌레/g, '둘레')
    .replace(/넓기(?:는|가|를)/g, '넓이')
    .replace(/대각서(?:는|니|늘)/g, '대각선')
    .replace(/(?:사|4)다리(?:꼴|골|꼬리)/g, '사다리꼴')
  const metric = /센티|센치|cm/i.test(s) ? 'cm' : /밀리미터|mm/i.test(s) ? 'mm' : 'm'
  const areaRate =
    /(?<!세)제곱(?:미터|센티미터)당|면적당|페인트|도료|칠하|칠할|도배|벽지|덮을|덮는|덮이/.test(s)
  const litres = !areaRate && /리터|몇L/.test(s)
  const density = /밀도|비중|세제곱(?:센티|센치|밀리)?(?:미터)?당|부피당/.test(s)
  const mass = /무게|질량|중량|밀도|비중|킬로그램/.test(s)
  if (/킬로미터/.test(s) || (!density && /킬로(?!그램)/.test(s))) return null
  if (mass && !areaRate && !density && !/미터당/.test(s)) return null
  if (metric !== 'm' && /(?<!센티|센치|밀리)미터(?!당|마다|에몇)/.test(s)) return null
  if (
    /\d|[₩$]|그려|그림|농도|도형을만들|말고|취소|하지마|부채꼴|타원|(?:두|세|네|여러)바퀴|평당|인치|피트|야드/.test(
      s
    )
  )
    return null
  // Centered material leaves the same allowance on the two sides.
  // Derive the dimension from the noun and the direction from the verb.
  if (
    /가운데|중앙|중심|양옆|양쪽/.test(s) &&
    /양옆|양쪽|좌우|위아래|한쪽|양끝/.test(s) &&
    /남|여유|나와|나오|튀어나|남을|남는|여백|덮|모자라|간격/.test(s) &&
    /폭|너비|가로|길이|높이|세로/.test(s) &&
    !/면적|가격|요금|배수|원형|간격마다|여러개/.test(s) &&
    !quantities(text).length
  ) {
    const span = /높이|세로|위아래/.test(s) ? '높이' : /길이/.test(s) ? '길이' : '폭'
    const names = s.match(
      /([가-힣]{2,7}?)(?:이랑|랑|과|와|하고)([가-힣]{2,7}?)(?:의|을|를|은|는|가로|폭|너비|길이|높이|세로)/
    )
    const pair = names && names[1] !== names[2] ? names.slice(1) : ['기준', '비교']
    const inputs = pair.map((name, i) => ({
      label: name + '_' + span + '_' + metric,
      suggested: i ? 120 : 100,
    }))
    const from = '한쪽_길이_' + metric
    const base = {
      inputs,
      formula: 'abs(' + inputs[0].label + '-' + inputs[1].label + ')/2',
      checks: [],
      note: '중심을 맞춰 양옆에 같은 길이 · 두 치수 차이의 절반',
    }
    const lines = rates({ edges: [], from, to: from, base, ko: true, bindings: new Set() })
    return { lines, cues: ['geometry:center', 'ask:' + from], confidence: 0.89 }
  }
  const words = s.match(forms) ?? []
  if (!words.length && /(?:^|\s)구의\s*(?:겉넓이|표면적|부피|반지름|지름)/.test(text))
    words.push('구형')
  if (
    !words.length &&
    /반지름|직경|지름/.test(s) &&
    /공모양|공의|공처럼/.test(s) &&
    /겉넓이|표면적|부피/.test(s)
  )
    words.push('구형')
  if (
    !words.length &&
    /(?:각|모든|모두|모서리).*?(?:모서리|세변|길이).*?(?:같|동일)/.test(s) &&
    /상자|육면체|입체|부피/.test(s)
  )
    words.push('정육면체')
  if (
    !words.length &&
    /지름|직경/.test(s) &&
    /높이|깊이/.test(s) &&
    /물통|수조|용기|탱크|부피|용량|리터/.test(s)
  )
    words.push('원기둥')
  if (
    !words.length &&
    /한변|한편/.test(s) &&
    /네변|사방|네면|네쪽|사각형/.test(s) &&
    !/가로|세로/.test(s)
  )
    words.push('정사각형')
  if (!words.length && /원주(?:와|로|를|가|가로|의|에서)/.test(s) && /넓이|면적|직경|지름/.test(s))
    words.push('원형')
  if (!words.length && /(?:^|\s)원의?\s*(?:넓이|면적|둘레)/.test(text)) words.push('원형')
  const grade = /경사|비탈|구배|기울기|오르막|내리막/.test(s)
  const incline =
    (grade || /사다리(?!꼴)|빗면/.test(s)) &&
    /거리|수평|밑변|간격|바닥|가로|평면/.test(s) &&
    /높이|수직|단차|고도|고저|높낮이|낙차/.test(s)
  if (/%|퍼센트|프로센트/.test(s) && !incline) return null
  if (incline && /(?:사다리|경사로|빗면)의?길이(?:를?알|가주어|랑|와|로|를재)/.test(s)) return null
  if (!words.length && incline) words.push('삼각형')
  const hasSides = /가로/.test(s) && /세로/.test(s)
  if (!words.length && /밑변/.test(s) && /높이/.test(s) && !/아랫변|윗변|위쪽변|평행사변/.test(s))
    words.push('삼각형')
  if (!words.length && /윗변|위쪽변/.test(s) && /아랫변|밑변/.test(s)) words.push('사다리꼴')
  if (!words.length && /긴대각선/.test(s) && /짧은대각선/.test(s) && /마름|마른/.test(s))
    words.push('마름모')
  if (!words.length && hasSides && /높이/.test(s) && /겉넓이|표면적/.test(s)) words.push('직육면체')
  if (!words.length && (hasSides || (/둘레|제곱|넓이|면적/.test(s) && /가로|세로/.test(s))))
    words.push('직사각형')
  if (!words.length && /지름|직경/.test(s) && /둘레|원주|넓이|면적/.test(s)) words.push('원형')
  // The numeric binder in measures.js handles explicit dimensions. Don't
  // substitute samples for given values or assume an unspoken conversion.
  if (
    !words.length ||
    words.length > 2 ||
    quantities(normalized).some(
      (q) =>
        q.value !== 1 ||
        !/^(장|개)$/.test(q.unit) ||
        /^(?:장|개)\s*(?:당|마다|씩|에몇)/.test(q.after.trim())
    )
  )
    return null
  if (
    /(?:한|두|세|네|두세|일|이|삼|사|오|육|칠|팔|구|십|백|천)미터|두개|세개|두장|다섯|여섯|일곱|여덟|아홉|열한/.test(
      s
    )
  )
    return null
  if (
    /(?:가로|세로|높이|지름|한변|밑변|윗변)(?:가|는|이|은)?(?:한|두|세|네|열|일|이|삼|사|오|육|칠|팔|구|십|백|천)(?:인|이고|이며|짜리|씩|자|$)/.test(
      s
    )
  )
    return null
  const cube = words.length === 1 && words[0] === '정육면체'
  const prism = words.length === 1 && /직육면체|사각기둥|원기둥|원통/.test(words[0])
  const sphere = words.length === 1 && shape(words[0]) === 'sphere'
  const tapered = /원뿔|사각뿔/.test(s)
  const solidShape = cube || prism || sphere || tapered
  const triangleSides =
    words.length === 1 &&
    shape(words[0]) === 'triangle' &&
    /세변|모든변|각변|세모서리|세쪽|변마다|변의길이가(?:모두|다|각각)다른/.test(s)
  const spacing = /간격/.test(s) && !solidShape && !incline
  const diagonals = words.length === 1 && shape(words[0]) === 'rhombus' && /대각선/.test(s)
  const surface = /겉넓이|겉면|표면적|옆면|전체넓이/.test(s)
  if (surface && !(cube || prism || sphere)) return null
  if (prism && /밑면|뚜껑|열린|개방/.test(s)) return null
  // A constant border changes both ends of each span but only one
  // radius. Resolve inside/outside before applying any measurement rate.
  const rim =
    words.length === 1 &&
    !cube &&
    ['rectangle', 'square', 'circle'].includes(shape(words[0])) &&
    /사방|가장자리|둘레|테두|태두|네변|내변|네쪽|사면|안쪽|바깥|외곽|네면|네방향|모서리|가운데/.test(
      s
    ) &&
    /통로|산책로|보도|띠를|띠의|여백|같은폭|일정한폭|일정한너비|같은너비|테두리의?폭|길의?폭|테두리두께|너비의길|폭의길|균일한폭|동일한폭|길을내|길을만들|길을놓/.test(
      s
    )
  const repeat =
    words.length === 1 &&
    /여러|같은크기|동일한크기|똑같은|개수|장수|수량/.test(s) &&
    /합|모두|전체|총|전부|모은/.test(s) &&
    !/몇개|몇장/.test(s)
  if (!repeat && /여러개|여러장/.test(s)) return null
  if (
    words.length === 1 &&
    !rim &&
    !solidShape &&
    !repeat &&
    !areaRate &&
    !spacing &&
    !triangleSides
  ) {
    const reversed = inverse(s, metric, shape(words[0]))
    if (reversed) return reversed
  }
  // For a right angle the diagonal has the same length unit as the
  // measurements. Keep one input for a square and add depth only in 3D.
  if (
    !diagonals &&
    (incline || /대각선|빗변/.test(s)) &&
    !/넓이|면적|부피|리터|가격|둘레|비용/.test(s)
  ) {
    const kind = shape(words[0])
    if (
      words.length !== 1 ||
      !(
        kind === 'rectangle' ||
        kind === 'square' ||
        (kind === 'triangle' && (incline || /직각/.test(s)))
      )
    )
      return null
    const square = kind === 'square'
    const sides = incline
      ? ['수평거리', '높이']
      : square
        ? ['한변']
        : kind === 'triangle'
          ? ['밑변', '높이']
          : ['가로', '세로']
    if (!cube && /직육면체|공간대각선/.test(s)) sides.push('높이')
    const inputs = sides.map((side, i) => ({ label: side + '_' + metric, suggested: 3 + i }))
    const powers = inputs.map(({ label }) => label + '*' + label)
    if (square) powers.push(powers[0])
    if (cube) powers.push(powers[0])
    const slope = grade && incline && !/각도|몇도/.test(s)
    if (incline && /각도|몇도/.test(s)) return null
    const from = (kind === 'triangle' ? '빗변' : '대각선') + '_' + metric
    const base = {
      inputs,
      formula: 'sqrt(' + powers.join('+') + ')',
      checks: [],
      note: '직각을 이루는 길이 · 단위 ' + metric,
    }
    const lines = rates({ edges: [], base, from, to: from, ko: true, bindings: new Set() })
    if (slope) {
      lines.push(
        'let 경사율_퍼센트 = _possible ? ' + inputs[1].label + '*100/' + inputs[0].label + ' : 0',
        'show 경사율_퍼센트 = _possible ? round(경사율_퍼센트,8) : "—"'
      )
    }
    return { lines, cues: ['geometry:length', 'shape:' + kind, 'ask:' + from], confidence: 0.91 }
  }
  const remove = !rim && /제외|빼|뺀|덜어|도려|오려|잘라내/.test(s)
  const combine = remove || (!repeat && !triangleSides && /합친|합계|합하|합치|더한|더하면/.test(s))
  if (combine !== (words.length === 2)) return null
  const perimeter =
    !rim &&
    ((triangleSides && !/넓이|면적|제곱/.test(s)) ||
      /[테태]두|둘레|원주|가장자리|울타리|펜스|둘러|두르|두를|한바퀴|빙돌|둘러쌀|둘러싸/.test(s))
  const workArea =
    !solidShape &&
    !perimeter &&
    /시간당|분당/.test(s) &&
    /작업|청소|시공|깎|깍|예초|수확|수리|시트|칠|포장|처리|세척|깔|갈아|덮|심|도장|정리|잔디/.test(
      s
    )
  const volumeRate =
    solidShape && /세제곱(?:센티|센치|밀리)?(?:미터)?당|리터당|부피당|용량당/.test(s)
  const area =
    rim ||
    workArea ||
    surface ||
    (prism &&
      /높이/.test(s) &&
      (hasSides || /지름|직경/.test(s)) &&
      !litres &&
      !density &&
      !volumeRate &&
      !/부피|세제곱|용량|물|채우|들어가|가득|담|펌프|배수|넣으|넣어|붓|부으/.test(s)) ||
    (diagonals && !perimeter) ||
    areaRate ||
    /표면적|넓이|면적|제곱|너비가얼마나넓|얼마나넓|도배|덮|칠할|페인트|타일|바닥재|깔려|깔면|깔고|(?:바닥|벽)시공/.test(
      s.replaceAll('세제곱', '').replace(/[cm]²/gi, '면적')
    )
  const solid =
    !(solidShape && area) &&
    (litres ||
      volumeRate ||
      (density && solidShape) ||
      /원기둥|사각기둥|원통|원뿔|사각뿔|육면체|부피|세제곱|용량/.test(s))
  const pump = /펌프|모터|유량/.test(s)
  const fill = /채우|채울|채워|채운|비우|비울|가득|배수/.test(s)
  const timed = /몇시간|얼마나걸|걸리|소요|시간당|분당|유량/.test(s) || (pump && fill)
  const priced =
    (volumeRate && !timed && !mass && /당$/.test(s)) ||
    /가격|비용|단가|얼마가들|얼마들|금액|요금|미터(?:단위로|씩|당|에)(?:파는|팔|판매|사|구매)/.test(
      s
    )
  const count = /몇개|몇장|몇통|몇봉지|몇롤|몇포대|몇묶음/.test(s)
  if (Number(timed) + Number(priced) + Number(count) > 1) return null
  if (!solid && !perimeter && !area && !combine && !fill && !priced && !count) return null
  if (solid && (perimeter || area || combine)) return null
  const dual =
    perimeter &&
    area &&
    !combine &&
    !repeat &&
    !solidShape &&
    !areaRate &&
    !priced &&
    !timed &&
    !count &&
    /둘레|원주/.test(s) &&
    ['rectangle', 'square', 'circle', 'rhombus'].includes(shape(words[0]))
  if (perimeter && area && !dual) return null
  const dimension = solid || (pump && fill) ? 'volume' : perimeter ? 'length' : 'area'
  if (dimension === 'length' && shape(words[0]) === 'triangle' && !triangleSides) return null
  if (triangleSides && dimension !== 'length') return null
  if (spacing && dimension !== 'length') return null
  if (tapered && dimension !== 'volume') return null
  if (/초당|하루|일당|시간동안|반원|넓혀|양끝/.test(s) || (!rim && /두께/.test(s))) return null
  if (
    dimension === 'volume' &&
    !litres &&
    !density &&
    !volumeRate &&
    !(tapered && /틀|용기|수조|물통/.test(s)) &&
    !(timed && /넣으|넣어|붓|부으/.test(s)) &&
    !/부피|용량|들어가|담|채|비우|가득|배수|세제곱/.test(s)
  )
    return null
  if (dimension === 'area' && !area && !combine && !count) return null
  if (dimension === 'area' && /미터당/.test(s) && !/제곱미터당/.test(s)) return null

  const inputs = []
  if (combine && (perimeter || /직경|(?<!반)지름/.test(s))) return null
  if (rim && dimension !== 'area') return null
  const prefixes = !combine ? [''] : remove ? ['전체_', '제외_'] : ['첫째_', '둘째_']
  const pieces = words.map((word, i) =>
    size(shape(word), dimension, prefixes[i], inputs, /직경|(?<!반)지름/.test(s), /뿔/.test(word))
  )
  if (pieces.includes(null)) return null
  let formula = pieces.join(remove ? '-' : '+')
  let adjusted
  if (triangleSides) {
    const [a, b, c] = inputs.map((v) => v.label)
    adjusted = {
      checks: [a + '+' + b + '>' + c, b + '+' + c + '>' + a, c + '+' + a + '>' + b],
      note: '세 변을 더한 둘레',
      warning: '두 변의 합이 나머지 한 변보다 커야 합니다',
    }
  }
  if (dual) {
    const extra = size(shape(words[0]), 'area', '', [], /직경|(?<!반)지름/.test(s), false)
    adjusted = {
      extra,
      extraUnit: '면적_' + metric + '²',
      extraPrefix: '',
      checks: [],
      note: '둘레와 넓이',
    }
  }
  if (prism && dimension === 'area') {
    if (combine || rim || /부피|용량|리터/.test(s)) return null
    const perimeter = size(shape(words[0]), 'length', '', [], /직경|(?<!반)지름/.test(s), false)
    inputs.push({ label: '높이', suggested: 3 })
    const lateral = perimeter + '*높이'
    formula = /옆면/.test(s) ? lateral : '2*(' + formula + ')+' + lateral
  }
  if (cube) {
    if (dimension === 'length' || /밑면|한면만/.test(s)) return null
    inputs.length = 1
    formula = dimension === 'volume' ? '한변*한변*한변' : '6*한변*한변'
  }
  if (rim) {
    if (/세로만|가로만|한쪽만|양옆만/.test(s)) return null
    const outer = /바깥|외부|밖으로|밖에|외곽에/.test(s) && !/안쪽|내부/.test(s)
    const band =
      /(?:통로|길|보도|테두리|여백|띠|산책로)(?:의|자체의|이차지하는|에해당하는)?(?:넓이|면적)|차지하는면적/.test(
        s
      )
    const span = '테두리_폭'
    const sign = outer ? '+' : '-'
    const sides = inputs.map((v) => v.label)
    const extent = sides.map((k) => '(' + k + sign + (k === '반지름' ? '' : '2*') + span + ')')
    const enclosed = extent.reduce((e, v, i) => e.replaceAll(sides[i], v), formula)
    const strip = outer
      ? '(' + enclosed + ')-(' + formula + ')'
      : '(' + formula + ')-(' + enclosed + ')'
    inputs.push({ label: span, suggested: 0.5 })
    adjusted = {
      checks: outer ? [] : extent.map((x) => x + '>0'),
      prefix: band ? '테두리_' : outer ? '전체_' : '남은_',
      note: outer ? '바깥쪽에 일정한 폭을 더함' : '안쪽에 같은 폭을 두르고 남은 부분과 띠를 구분',
      extra: band ? (outer ? formula : enclosed) : strip,
      extraPrefix: band ? (outer ? '안쪽_' : '남은_') : '테두리_',
    }
    formula = band ? strip : enclosed
  }
  if (repeat) {
    inputs.push({ label: '개수', suggested: 3 })
    formula = '(' + formula + ')*개수'
    adjusted = {
      ...adjusted,
      checks: [...(adjusted?.checks ?? []), 'floor(개수)==개수'],
      prefix: '합계_',
      note: '동일한 크기의 도형 · 개수는 양의 정수',
    }
    if (adjusted.extra) adjusted.extra = '(' + adjusted.extra + ')*개수'
  }
  return finishGeometry({
    s,
    dimension,
    inputs,
    formula,
    metric,
    remove,
    combine,
    words,
    litres,
    priced,
    timed,
    count,
    adjusted,
    mass,
  })
}

function finishGeometry({
  s,
  dimension,
  inputs,
  formula,
  metric,
  remove,
  combine,
  words,
  litres,
  priced,
  timed,
  count,
  adjusted,
  mass,
}) {
  // A unit price can appear before the closing cost question.
  const linked = spatial({ s, priced, dimension, inputs, formula, metric, remove, combine, words })
  if (linked) return linked
  if (mass || /간격/.test(s) || (/리터/.test(s) && !litres)) return null
  let [unit, price, rate, capacity] = dimensions[dimension]
  if (metric !== 'm') {
    // The expression uses exactly the symbols in the list of inputs.
    if (/제곱미터|(?<!센티|센치|밀리)미터당/.test(s)) return null
    for (const input of inputs) {
      if (input.label === '개수') continue
      const newLabel = input.label + '_' + metric
      formula = formula.replaceAll(input.label, newLabel)
      if (adjusted) {
        adjusted.checks = adjusted.checks.map((c) => c.replaceAll(input.label, newLabel))
        if (adjusted.extra) adjusted.extra = adjusted.extra.replaceAll(input.label, newLabel)
      }
      input.label = newLabel
    }
    if (priced || count || timed) return null
    unit = dimension === 'volume' ? '부피_' + metric + '³' : unit.replace('_m', '_' + metric)
  }
  if (litres) {
    if (priced || count || timed || dimension !== 'volume') return null
    const ml = /밀리리터/.test(s)
    const conversion = ml ? { m: 1000000, cm: 1, mm: 0.001 } : { m: 1000, cm: 0.001, mm: 0.000001 }
    formula = '(' + formula + ')*' + conversion[metric]
    unit = ml ? '부피_mL' : '부피_L'
  }
  const from = (adjusted?.prefix ?? (remove ? '남은_' : combine ? '합계_' : '')) + unit
  const checks = remove ? [formula + '>=0'] : (adjusted?.checks ?? [])
  let note =
    dimension === 'volume' ? '길이는 m, 부피는 m³로 입력하세요' : '길이는 m, 면적은 m² 기준입니다'
  if (metric !== 'm' || litres) note = '길이는 ' + metric + ' · 결과는 ' + unit.replace('_', ' ')
  if (adjusted) note = adjusted.note + ' · ' + metric + ' 기준'
  if (count) note += ' · 자투리 재사용 기준으로 올림'
  const base = { formula, checks, inputs, note }
  const edges = []
  let to = from
  if (priced) {
    to = '총비용_원'
    edges.push({ a: from, b: to, label: price, suggested: 1000 })
  } else if (timed) {
    to = '시간_h'
    edges.push({ a: to, b: from, label: rate, suggested: 2 })
  } else if (count) {
    to = '필요_수량'
    edges.push({ a: to, b: from, label: capacity, suggested: 2 })
  }
  const lines = rates({
    edges,
    from,
    to,
    base,
    ko: true,
    bindings: new Set(),
    rounding: count ? 'ceil' : null,
  })
  if (!lines) return null
  if (adjusted && !adjusted.extraUnit)
    lines[lines.length - 1] =
      'alert !_possible => "' +
      (adjusted.warning ?? '양수인 치수와 안쪽에 남는 길이, 개수를 확인하세요') +
      '"'
  if (adjusted?.extra) {
    const other = adjusted.extraPrefix + (adjusted.extraUnit ?? unit)
    lines.push(
      'let ' + other + ' = _possible ? ' + adjusted.extra + ' : 0',
      'show ' + other + ' = _possible ? round(' + other + ',8) : "—"'
    )
  }
  if (remove)
    lines[lines.length - 1] =
      'alert !_possible => "치수와 단가는 양수이고 제외할 면적은 전체 이하여야 합니다"'
  if (timed && /몇분|분이나|분정도/.test(s))
    lines.push('show 시간_분 = _possible ? round(시간_h*60,5) : "—"')
  const cues = ['geometry:' + dimension, ...words.map((word) => 'shape:' + shape(word))]
  if (combine) cues.push(remove ? 'geometry:difference' : 'geometry:sum')
  if (to !== from) cues.push('ask:' + to)
  return { lines, cues, confidence: 0.92 }
}
