import { rates } from './units.js'

// Connect a measured quantity to another by cancellation. For example,
// area × litres per unit area and area / coverage per litre are different
// contracts. The two labels must give the direction, even during speech.
export function spatial({
  s,
  dimension,
  inputs,
  formula,
  metric,
  remove,
  combine,
  priced = false,
}) {
  if (inputs.some(({ label }) => label === '개수' || /폭/.test(label))) return null
  if (/몇개씩|시작시간|최대몇|일부만|남는금액|두께|기본료|부가세|할인/.test(s)) return null
  const order = { length: 1, area: 2, volume: 3 }[dimension]
  const quantity = { length: '길이', area: '면적', volume: '부피' }[dimension]
  const exponent = ['', '', '²', '³'][order]
  const rateUnit = ['', '미터', '제곱미터', '세제곱미터'][order]
  const geometric =
    /면적|넓이|제곱|평방|둘레|테두리|길이|깊이|바닥|벽|칠|부피|용적|높이|지름|가로|세로|변|울타리|타일|도배|원주|원통|원뿔|기둥|육면체|사각|삼각|구형|원형/.test(
      s
    )
  if (!geometric) return null
  const spacing = order === 1 && /간격/.test(s)
  const density = order === 3 && /밀도|비중/.test(s)
  const good =
    priced ||
    /비용|단가|가격|금액|요금|돈이|단가는|가격은|미터당얼마|재료값|얼마(?:가|나)?(?:들|드|나와|내야)|값은|값이|값으로|값을|공사비|재료비|시공비/.test(
      s
    )
  const time = /시간당|분당|몇시간|몇분|소요|얼마나걸|걸리|걸릴|걸려/.test(s)
  const mass = density || /무게|중량|그램|킬로|키로|kg/i.test(s)
  const liquid = order !== 3 && /리터|페인트가얼마나|페인트양|도료의?양|밀리리터/.test(s)
  const count = spacing || /몇(?:장|개|통|롤|봉지|포대|묶음|인분)|몇개나|개수|장수/.test(s)
  const material = s.match(
    /타일|벽지|페인트|도료|씨앗|비료|잔디|모래|목재|시멘트|흙|자갈|벽돌|천|유리|기름|물감|물|끈|테이프|리본|몰딩|원단|장판/
  )?.[0]
  const per =
    spacing ||
    /당|씩|한(?:장|개|통|롤|봉지|리터|시간|분)(?:에|으로)|덮을수|한번에|커버|바를수|칠할수|붙일수|처리하는|작업속도|필요한양|소요량|들어가|드는양|소모량/.test(
      s
    )
  if (!(per || good || count || time || mass) || !(good || time || mass || liquid || count))
    return null
  if ((good && (time || count)) || (time && count)) return null
  // For tanks the observation can be cubic metres while the flow, price
  // or package size is specified in litres. Keep that conversion on the
  // volume side of the relation and invert only the rate.
  const litres = order === 3 && /리터|유량.*L|L당/.test(s)
  if (order === 3 && count && !litres) return null
  if (litres && !good && !count && !time && !mass) return null
  // Keep the established input contracts for simple prices and work rates.
  if (
    metric === 'm' &&
    !count &&
    !mass &&
    !liquid &&
    !litres &&
    ((good && !/시공비|재료비|공사비|값/.test(s)) ||
      (time && !/분당|초당|에몇|당몇분|당몇시간/.test(s)))
  )
    return null
  const explicitRate = s.match(/((?:센티|센치|밀리)?미터)(?:당|에몇|마다)/)?.[1]
  const target = !explicitRate
    ? metric
    : explicitRate.startsWith('밀리')
      ? 'mm'
      : explicitRate.startsWith('센')
        ? 'cm'
        : 'm'
  const scale = { m: 1, cm: 100, mm: 1000 }
  const coefficient = litres ? 1000 / scale[metric] ** 3 : (scale[target] / scale[metric]) ** order
  const unit = litres ? 'L' : target + exponent
  const dimensionName = litres
    ? '리터'
    : target === 'm'
      ? rateUnit
      : rateUnit.replace('미터', target === 'mm' ? '밀리미터' : '센티미터')
  const from =
    (remove ? '남은_' : combine ? '합계_' : '') + (order === 1 ? '둘레' : quantity) + '_' + unit
  const named = inputs.map(({ label, ...rest }) => {
    if (metric === 'm' || label.endsWith('_' + metric)) return { label, ...rest }
    const key = label + '_' + metric
    formula = formula.replaceAll(label, key)
    return { label: key, ...rest }
  })
  if (coefficient !== 1)
    formula =
      '(' +
      formula +
      ')' +
      (coefficient > 1 ? '*' + coefficient : '/' + Math.round(1 / coefficient))
  const item = count && (s.match(/몇(장|개|통|롤|봉지|포대|묶음)/)?.[1] ?? '개')
  const minute = /분당|한분에|몇분|분씩/.test(s) && !/시간당/.test(s)
  const duration = minute ? '분' : '시간'
  const kg = /킬로|키로|kg/i.test(s) || (!/그램|그람/.test(s) && !(density && metric !== 'm'))
  const ml = /밀리리터/.test(s)
  const type = good ? '원' : time ? duration : item || (mass ? (kg ? 'kg' : 'g') : ml ? 'mL' : 'L')
  const reverse =
    !!item ||
    (time && !/(?:리터|미터)당(?:걸리는|소요|몇|작업시간|시간)/.test(s)) ||
    (!time &&
      !good &&
      !litres &&
      !density &&
      /리터(?:당|로|에)|킬로그램(?:당|으로)|한통으로|킬로당|그램으로/.test(s))
  const name = good
    ? '총비용_원'
    : time
      ? '소요_시간_' + (minute ? '분' : 'h')
      : item
        ? '필요_수량_' + item
        : mass
          ? '총_무게_' + type
          : '필요한_' + (material ?? '용량') + '_' + type
  const label = spacing
    ? '배치_간격_' + unit
    : density
      ? '밀도_' + type + '_per_' + target + '³'
      : reverse
        ? (time ? duration + '당' : item ? '한' + item + '당' : type + '당') +
          '_' +
          quantity +
          '_' +
          unit
        : dimensionName +
          '당_' +
          (good ? '단가' : time ? '소요시간' : mass ? '무게' : (material ?? '사용량')) +
          '_' +
          type
  const base = {
    formula,
    inputs: named,
    checks: remove ? [formula + '>=0'] : [],
    note:
      '길이는 ' +
      metric +
      ' · ' +
      dimensionName +
      ' 기준' +
      (spacing
        ? ' · 닫힌 둘레에 균등 배치, 간격은 최대값'
        : density
          ? ' · 밀도는 ' + type + '/' + unit
          : item
            ? ' · 자투리 재사용 가능, 구매 수량 올림'
            : ''),
  }
  const edge = {
    a: reverse ? name : from,
    b: reverse ? from : name,
    label,
    suggested: good ? 1000 : 2,
  }
  const lines = rates({
    base,
    edges: [edge],
    from,
    to: name,
    ko: true,
    bindings: new Set(),
    rounding: item ? 'ceil' : null,
  })
  if (!lines) return null
  if (time && !minute && /몇분|분이나|분정도/.test(s))
    lines.push('show 소요_시간_분 = _possible ? round(' + name + '*60,5) : "—"')
  return { lines, cues: ['geometry:' + dimension, 'ask:' + name], confidence: 0.91 }
}
