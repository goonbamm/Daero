// Derive a measurement first. Unit prices, work rates and packaging then
// apply to that measurement independently of the objects being described.
import { quantities } from './ground.js'
import { rates } from './units.js'

const forms =
  /직육면체|직사각(?:형|경)?|정사각(?:형|경)?|삼각형|사다리꼴|원기둥|원뿔|원통|원형|원모양|동그란|둥근|원판|원반|원둘레/g
const dimensions = {
  length: ['둘레_m', '미터당_단가_원', '시간당_길이_m', '한개당_길이_m'],
  area: ['면적_m²', '제곱미터당_단가_원', '시간당_면적_m²', '한개당_면적_m²'],
  volume: ['부피', '세제곱미터당_단가_원', '시간당_부피', '한개당_부피_m³'],
}

function shape(word) {
  if (/^직/.test(word)) return 'rectangle'
  if (/^정/.test(word)) return 'square'
  if (/^삼/.test(word)) return 'triangle'
  if (/^사다리/.test(word)) return 'trapezoid'
  return 'circle'
}

function size(kind, dimension, prefix, inputs, diameter, cone) {
  const factor = prefix === '제외_' ? 0.5 : 1
  const field = (key, suggested) => {
    const label = prefix + key
    inputs.push({ label, suggested: suggested * factor })
    return label
  }
  const perimeter = dimension === 'length'
  let expr
  if (kind === 'circle') {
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
    if (cone) expr += '/3'
  }
  return expr
}

export function inferGeometry(text) {
  // Speech can split a shape across arbitrary spaces, including a liaison
  // between 각 and 형. Require a geometric operation or rate as well.
  const s = text
    .replace(/[\s,.?!]/g, '')
    .replace(/사(?:가경|각경)/g, '사각형')
    .replace(/[제째재]곱(?:미터|미터스|미타)/g, '제곱미터')
    .replace(/(원|직사각형|정사각형|삼각형)의?너비가몇제곱/g, '$1의면적이몇제곱')
    .replace(/대각서(?:는|니|늘)/g, '대각선')
    .replace(/(?:사|4)다리(?:꼴|골|꼬리)/g, '사다리꼴')
  const metric = /센티|센치|cm/i.test(s) ? 'cm' : /밀리미터|mm/i.test(s) ? 'mm' : 'm'
  const litres = /리터|몇L/.test(s)
  if (metric !== 'm' && /(?<!센티|센치|밀리)미터/.test(s)) return null
  if (
    /\d|[₩$%]|그려|그림|무게|질량|농도|도형을만들|말고|취소|하지마|밀도|겉넓이|표면적|부채꼴|타원|구형|밀리리터|킬로|평당|인치|피트|야드|정육면체/.test(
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
  if (!words.length && /(?:^|\s)원의\s*(?:넓이|면적|둘레)/.test(text)) words.push('원형')
  const hasSides = /가로/.test(s) && /세로/.test(s)
  if (!words.length && /윗변|위쪽변/.test(s) && /아랫변|밑변/.test(s)) words.push('사다리꼴')
  if (!words.length && hasSides) words.push('직사각형')
  if (!words.length && /지름|직경/.test(s) && /둘레|원주|넓이|면적/.test(s)) words.push('원형')
  // The numeric binder in measures.js handles explicit dimensions. Don't
  // substitute samples for given values or assume an unspoken conversion.
  if (
    !words.length ||
    words.length > 2 ||
    quantities(text.replace(/4\s*다리\s*(?:꼴|골)/g, '사다리꼴')).length
  )
    return null
  if (
    /(?:한|두|세|네|두세|일|이|삼|사|오|육|칠|팔|구|십|백|천)미터|두개|세개|두장|여러개|다섯|여섯|일곱|여덟|아홉|열한/.test(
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
  // For a right angle the diagonal has the same length unit as the
  // measurements. Keep one input for a square and add depth only in 3D.
  if (/대각선|빗변/.test(s) && !/넓이|면적|부피|리터|가격|둘레|비용/.test(s)) {
    const kind = shape(words[0])
    if (
      words.length !== 1 ||
      !(kind === 'rectangle' || kind === 'square' || (kind === 'triangle' && /직각/.test(s)))
    )
      return null
    const square = kind === 'square'
    const sides = square ? ['한변'] : kind === 'triangle' ? ['밑변', '높이'] : ['가로', '세로']
    if (/직육면체|공간대각선/.test(s)) sides.push('높이')
    const inputs = sides.map((side, i) => ({ label: side + '_' + metric, suggested: 3 + i }))
    const powers = inputs.map(({ label }) => label + '*' + label)
    if (square) powers.push(powers[0])
    const from = (kind === 'triangle' ? '빗변' : '대각선') + '_' + metric
    const base = {
      inputs,
      formula: 'sqrt(' + powers.join('+') + ')',
      checks: [],
      note: '직각을 이루는 길이 · 단위 ' + metric,
    }
    const lines = rates({ edges: [], base, from, to: from, ko: true, bindings: new Set() })
    return { lines, cues: ['geometry:length', 'shape:' + kind, 'ask:' + from], confidence: 0.91 }
  }
  const remove = /제외|빼|뺀|덜어|도려|오려|잘라내/.test(s)
  const combine = remove || /합친|합계|합하|합치|더한|더하면/.test(s)
  if (combine !== (words.length === 2)) return null
  const perimeter = /[테태]두|둘레|원주|가장자리|울타리/.test(s)
  const area = /넓이|면적|제곱|너비가얼마나넓|얼마나넓|도배|덮|칠할|페인트|시공/.test(
    s.replaceAll('세제곱미터', '')
  )
  const solid = litres || /기둥|원통|원뿔|육면체|부피|세제곱미터|용량/.test(s)
  const pump = /펌프|모터|유량/.test(s)
  const fill = /채우|채울|채워|채운|비우|비울|가득|배수/.test(s)
  const timed = /몇시간|얼마나걸|걸리|소요|시간당|유량/.test(s) || (pump && fill)
  const priced =
    /가격|비용|단가|얼마가들|얼마들|금액|요금|미터(?:단위로|씩|당|에)(?:파는|팔|판매|사|구매)/.test(
      s
    )
  const count = /몇개|몇장|몇통|몇봉지|몇롤|몇포대|몇묶음/.test(s)
  if (Number(timed) + Number(priced) + Number(count) > 1) return null
  if (!solid && !perimeter && !area && !combine && !fill && !priced && !count) return null
  if (solid && (perimeter || area || combine)) return null
  if (perimeter && area) return null
  const dimension = solid || (pump && fill) ? 'volume' : perimeter ? 'length' : 'area'
  if (/분당|초당|하루|일당|시간에|시간동안|반원|넓혀|두께|간격|양끝/.test(s)) return null
  if (
    dimension === 'volume' &&
    !litres &&
    !/부피|용량|들어가|담|채|비우|가득|배수|세제곱미터/.test(s)
  )
    return null
  if (dimension === 'area' && !area && !combine && !count) return null
  if (dimension === 'area' && /미터당/.test(s) && !/제곱미터당/.test(s)) return null

  const inputs = []
  if (combine && (perimeter || /직경|(?<!반)지름/.test(s))) return null
  const prefixes = !combine ? [''] : remove ? ['전체_', '제외_'] : ['첫째_', '둘째_']
  const pieces = words.map((word, i) =>
    size(shape(word), dimension, prefixes[i], inputs, /직경|(?<!반)지름/.test(s), /원뿔/.test(word))
  )
  if (pieces.includes(null)) return null
  let formula = pieces.join(remove ? '-' : '+')
  let [unit, price, rate, capacity] = dimensions[dimension]
  if (metric !== 'm') {
    // The expression uses exactly the symbols in the list of inputs.
    if (/제곱미터|(?<!센티|센치|밀리)미터당/.test(s)) return null
    for (const input of inputs) {
      const newLabel = input.label + '_' + metric
      formula = formula.replaceAll(input.label, newLabel)
      input.label = newLabel
    }
    if (priced || count || timed) return null
    unit = dimension === 'volume' ? '부피_' + metric + '³' : unit.replace('_m', '_' + metric)
  }
  if (litres) {
    if (priced || count || timed || dimension !== 'volume') return null
    const conversion = { m: 1000, cm: 0.001, mm: 0.000001 }
    formula = '(' + formula + ')*' + conversion[metric]
    unit = '부피_L'
  }
  const from = (remove ? '남은_' : combine ? '합계_' : '') + unit
  const checks = remove ? [formula + '>=0'] : []
  let note =
    dimension === 'volume' ? '길이는 m, 부피는 m³로 입력하세요' : '길이는 m, 면적은 m² 기준입니다'
  if (metric !== 'm' || litres)
    note = '길이는 ' + metric + ' · 결과는 ' + (litres ? '리터' : unit.replace('_', ' '))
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
