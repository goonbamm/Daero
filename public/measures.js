// Infer a target dimension independently of shape and conversion evidence.
// These are physical / accounting relations, not apps. No text is executed.
// All free variables become editable inputs. Unknown quantities stay marked.
import { predict } from './intent.js'
import * as model from './measure-weights.js'
import { rates } from './units.js'
import { quantities } from './ground.js'

// a -> b by multiplication, b -> a by division. Each relation is available
// only if inferred from the current turn. Several can compose in either order.
const relations = {
  flow: ['hours', 'volume', '시간당_부피', 'Volume_per_hour', 2],
  speed: ['hours', 'length', '시간당_거리', 'Distance_per_hour', 10],
  output: ['hours', 'quantity', '시간당_생산량', 'Items_per_hour', 5],
  sales: ['quantity', 'money', '개당_가격', 'Price_per_item', 10],
  power: ['hours', 'energy', '소비전력_W', 'Power_W', 20],
  material: ['quantity', 'length', '개당_길이', 'Length_per_item', 2],
  density: ['volume', 'mass', '부피당_질량', 'Mass_per_volume', 1],
  mass: ['quantity', 'mass', '개당_무게', 'Mass_per_item', 5],
  volumePrice: ['volume', 'money', '부피당_가격', 'Price_per_volume', 5],
  areaPrice: ['area', 'money', '면적당_가격', 'Price_per_area', 5],
  lengthPrice: ['length', 'money', '길이당_가격', 'Price_per_length', 5],
  massPrice: ['mass', 'money', '무게당_가격', 'Price_per_mass', 5],
  energyPrice: ['energy', 'money', 'Wh당_가격', 'Price_per_Wh', 0.2],
}
const dims = {
  volume: ['부피', 'Volume'],
  mass: ['무게', 'Mass'],
  money: ['금액', 'Amount'],
  hours: ['시간_h', 'Hours'],
  quantity: ['수량', 'Items'],
  length: ['길이', 'Length'],
  area: ['면적', 'Area'],
  energy: ['에너지_Wh', 'Energy_Wh'],
}
const parameters = {
  width: ['가로', 4],
  length: ['세로', 6],
  height: ['높이', 5],
  side: ['한변', 4],
  base: ['밑변', 4],
  altitude: ['밑면_높이', 3],
  top: ['윗변', 3],
  radius: ['반지름', 2],
  angle: ['중심각_도', 90],
  majorRadius: ['긴반지름', 3],
  minorRadius: ['짧은반지름', 2],
  surface: ['바닥_넓이', 10],
  depth: ['깊이', 0.1],
}
const area = {
  rect: 'width*length',
  equal: 'side*side',
  round: 'pi*radius*radius',
  triangle: 'base*altitude/2',
  trapezoid: '(base+top)*altitude/2',
  ellipse: 'pi*majorRadius*minorRadius',
  sector: 'pi*radius*radius*angle/360',
  sphere: '4*pi*radius*radius',
}
const boundary = {
  rect: '2*(width+length)',
  equal: '4*side',
  round: '2*pi*radius',
  sector: '2*radius+2*pi*radius*angle/360',
}
function solid(shape, taper, dimension, ko) {
  if (taper && dimension !== 'volume') return null
  let formula = dimension === 'length' ? boundary[shape] : area[shape]
  if (dimension === 'volume') {
    if (shape === 'sphere') formula = '4*pi*radius*radius*radius/3'
    else if (shape === 'flat') formula = 'surface*depth'
    else if (formula) formula = '(' + formula + ')*height' + (taper ? '/3' : '')
  }
  if (!formula) return null
  const inputs = [],
    checks = []
  const name = (k) => (ko ? parameters[k][0] : k)
  const seen = new Set()
  formula = formula.replace(/[a-zA-Z]+/g, (key) => {
    if (key === 'pi') return key
    if (!seen.has(key)) {
      inputs.push({ label: name(key), suggested: parameters[key][1] })
      if (key === 'angle') checks.push(name(key) + '<=360')
      seen.add(key)
    }
    return name(key)
  })
  const note =
    shape === 'flat'
      ? ko
        ? '평평한 바닥과 일정한 깊이로 추정'
        : 'Assuming uniform depth'
      : ko
        ? '길이는 같은 단위로 입력하세요'
        : 'Use consistent units of length'
  return { inputs, checks, formula, note }
}
export function roles(text) {
  return new Map(predict(text, model))
}

export function measure({ text, ko, bindings }, scores) {
  const select = (prefix, min = 0.67) =>
    [...scores]
      .filter(([key, w]) => key.startsWith(prefix + ':') && w >= min)
      .map(([key]) => key.split(':')[1])
  let targets = select('ask'),
    edges = select('rate')
  const forms = select('shape')
  // A specific price basis subsumes a generic sale. A perimeter or area
  // requested together with its price is an intermediate, still displayed.
  const priced = edges.filter((k) => k.endsWith('Price'))
  if (priced.length === 1 && targets.includes('money')) {
    edges = edges.filter((k) => k !== 'sales')
    targets = targets.filter((k) => k !== relations[priced[0]][0])
  }
  if (targets.length !== 1 || (!edges.length && !forms.length)) return null
  const target = targets[0]
  const taper = forms.includes('taper')
  const shapes = forms.filter((k) => k !== 'taper' && !(k === 'round' && forms.includes('sector')))
  if (shapes.length > 1 || (taper && !shapes.length)) return null
  // A fill can describe a steady volume or a duration. With a shape
  // and a mass target, the missing relation is density, not a flow.
  if (shapes.length && target === 'mass') {
    edges = edges.filter((k) => k !== 'flow')
    if (!edges.length) edges.push('density')
  }
  if (shapes.length && target === 'volume' && edges.length === 1 && edges[0] === 'flow') edges = []
  const dimension = (k) => dims[k][ko ? 0 : 1]
  const rules = edges.map((k) => relations[k])
  const links = rules.map(([a, b, kr, en, suggested]) => ({
    a: dimension(a),
    b: dimension(b),
    label: ko ? kr : en,
    suggested,
  }))
  const nodes = rules.flatMap(([a, b]) => [a, b])
  const origins = [...new Set(nodes)].filter(
    (k) => k !== target && nodes.filter((x) => x === k).length === 1
  )
  if (edges.length && origins.length !== 1) return null
  const start = origins[0] ?? target
  const base = shapes.length ? solid(shapes[0], taper, start, ko) : null
  if (shapes.length && !base) return null
  // Bare model names like "3D" are not a print quantity. Otherwise decline
  // when the physical role of a supplied value is ambiguous.
  const given = quantities(text.replace(/\b[23]d\b/gi, '').replace(/[23]차원/g, ''))
  let quantity
  if (given.length) {
    if (base || given.length > 1) return null
    const [n] = given
    if (start === 'hours' && /^(?:시간|hours?)$/i.test(n.unit)) quantity = n.value
    else if (
      start === 'quantity' &&
      n.kind === 'quantity' &&
      (n.unit === '' || /^(?:장|개|대|마리|회|명)$/.test(n.unit))
    )
      quantity = n.value
    else if (start === 'volume' && /^(?:리터|liters?|litres?|l)$/i.test(n.unit)) quantity = n.value
    else if (start === 'money' && n.kind === 'money') quantity = n.value
    else return null
  }
  const rounding = select('round')[0]
  const lines = rates({
    edges: links,
    from: dimension(start),
    to: dimension(target),
    ko,
    bindings,
    rounding,
    base,
    quantity,
  })
  if (!lines) return null
  if (target === 'hours' && /분|\bminutes?\b/i.test(text)) {
    lines.push(
      'show ' +
        (ko ? '분' : 'Minutes') +
        ' = _possible ? round(' +
        dimension(target) +
        '*60,5) : "—"'
    )
  }
  const cues = [
    'ask:' + target,
    ...edges.map((k) => 'rate:' + k),
    ...forms.map((k) => 'shape:' + k),
  ]
  if (rounding) cues.push('round:' + rounding)
  return {
    lines,
    confidence: Math.min(
      ...cues.map((k) =>
        k === 'rate:density' && target === 'mass' && shapes.length ? 0.8 : scores.get(k)
      )
    ),
    cues,
  }
}
