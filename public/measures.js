// Infer a target dimension independently of shape and conversion evidence.
// These are physical / accounting relations, not apps. No text is executed.
// All free variables become editable inputs. Unknown quantities stay marked.
import { path, rates } from './units.js'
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

// Score a target by whether a chain accounts for all mentioned quantities.
// One missing physical conversion (e.g. volume to mass) may be implicit.
// Never discard an explicit price or measurement, and reject ties between
// different paths. Every new factor remains visible and editable.
function complete(edges, targets, shape, taper, ko, scores) {
  const paths = []
  for (const add of [null, 'density', 'power']) {
    if (add && edges.includes(add)) continue
    if (add && !edges.length && !shape) continue
    const keys = add ? [...edges, add] : edges
    const links = keys.map((k) => ({ a: relations[k][0], b: relations[k][1] }))
    const nodes = new Set(links.flatMap(({ a, b }) => [a, b]))
    for (const target of targets) {
      const route = keys.length ? path(links, target) : { start: target }
      if (!route || targets.some((k) => k !== target && !nodes.has(k))) continue
      const { start } = route
      const base = shape && solid(shape, taper, start, ko)
      if (shape && !base) continue
      // Without a geometric input, avoid inventing another unknown at
      // the entrance of a chain the existing evidence already explains.
      if (add && !shape && !relations[add].slice(0, 2).includes(target)) continue
      const rank = scores.get('ask:' + target) - (add ? 0.2 : 0)
      paths.push({ start, base, keys, target, add, rank })
    }
  }
  paths.sort((a, b) => b.rank - a.rank)
  if (!paths[0] || (paths[1] && paths[0].rank - paths[1].rank < 0.04)) return null
  return paths[0]
}

// Bind a known fact only when one role fits. Keep geometry in consistent
// user units. No guessed centimetre-to-metre or currency conversion.
const dimensionTerms = {
  radius: '반지름|radius',
  height: '높이|height|tall|high',
  width: '가로|너비|폭|width|wide',
  length: '세로|length|long',
  angle: '각도|중심각|angle|degrees?',
  side: '한변|한 변|side',
  base: '밑변|base',
  depth: '깊이|deep|depth',
  altitude: '밑면 높이|altitude',
  top: '윗변',
  surface: '바닥 넓이|floor area',
  majorRadius: '긴반지름|major radius',
  minorRadius: '짧은반지름|minor radius',
}
function geometryValues(base, numbers, ko) {
  const used = new Set(),
    units = new Set()
  for (const n of numbers) {
    if (n.kind !== 'quantity' || n.value <= 0) return false
    const edge = n.before
      .trim()
      .replace(/(?:이|가|는|은|로|이랑|의| is| of|=|:)\s*$/i, '')
      .trim()
    const unit =
      n.after.match(
        /^\s*(millimeters?|centimeters?|meters?|metres?|cm|mm|m|ft|feet|inches|미터|센티미터|밀리미터)(?![a-z])/i
      )?.[1] ?? ''
    const tail = n.after.trim().slice(unit.length).trim()
    const matches = base.inputs.filter(({ label }) => {
      const key = ko ? Object.keys(parameters).find((k) => parameters[k][0] === label) : label
      const role = dimensionTerms[key]
      if (!role) return false
      return (
        new RegExp('(?:^|[^a-z])(?:' + role + ')$', 'i').test(edge) ||
        new RegExp('^(?:' + role + ')(?![a-z])', 'i').test(tail)
      )
    })
    if (matches.length !== 1 || used.has(matches[0])) return false
    if (unit) units.add(unit.toLowerCase())
    matches[0].value = n.value
    used.add(matches[0])
  }
  return units.size <= 1
}

function bind(given, start, base, links, rules, ko) {
  let quantity
  const sizes = []
  for (const n of given) {
    const rate = rules
      .map(([, b], i) => ({ b, i }))
      .filter(
        ({ b }) =>
          (b === 'money' && n.kind === 'money' && start !== 'money') ||
          (b === 'energy' && /^\s*(?:watts?\b|W\b|와트)/i.test(n.after))
      )
    if (rate.length === 1) {
      const edge = links[rate[0].i]
      if (edge.value != null || n.value <= 0) return null
      edge.value = n.value
    } else if (base) sizes.push(n)
    else if (quantity != null) return null
    else if (start === 'hours' && /^(?:시간|hours?)$/i.test(n.unit)) quantity = n.value
    else if (
      start === 'quantity' &&
      n.kind === 'quantity' &&
      (n.unit === '' || /^(?:장|개|대|마리|회)$/.test(n.unit))
    )
      quantity = n.value
    else if (start === 'volume' && /^(?:리터|liters?|litres?|l)$/i.test(n.unit)) quantity = n.value
    else if (start === 'money' && n.kind === 'money') quantity = n.value
    else return null
  }
  if (sizes.length && !geometryValues(base, sizes, ko)) return null
  return { quantity }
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
  if (!targets.length || (!edges.length && !forms.length)) return null
  const taper = forms.includes('taper')
  const shapes = forms.filter((k) => k !== 'taper' && !(k === 'round' && forms.includes('sector')))
  if (shapes.length > 1 || (taper && !shapes.length)) return null
  // A fill can describe a steady volume or a duration. With a shape
  // and a mass target, the missing relation is density, not a flow.
  if (
    shapes.length &&
    !targets.includes('hours') &&
    !targets.includes('energy') &&
    (targets.includes('mass') || targets.includes('volume'))
  )
    edges = edges.filter((k) => k !== 'flow')
  const route = complete(edges, targets, shapes[0], taper, ko, scores)
  if (!route) return null
  const { target, start, base, keys, add } = route
  const dimension = (k) => dims[k][ko ? 0 : 1]
  const rules = keys.map((k) => relations[k])
  const links = rules.map(([a, b, kr, en, suggested]) => ({
    a: dimension(a),
    b: dimension(b),
    label: ko ? kr : en,
    suggested,
  }))
  // Bare model names like "3D" are not a print quantity. Otherwise decline
  // when the physical role of a supplied value is ambiguous.
  const given = quantities(text.replace(/\b[23]d\b/gi, '').replace(/[23]차원/g, ''))
  const values = bind(given, start, base, links, rules, ko)
  if (!values) return null
  const { quantity } = values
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
  const cues = ['ask:' + target, ...keys.map((k) => 'rate:' + k), ...forms.map((k) => 'shape:' + k)]
  if (rounding) cues.push('round:' + rounding)
  return {
    lines,
    confidence: Math.min(...cues.map((k) => (add && k === 'rate:' + add ? 0.8 : scores.get(k)))),
    cues,
  }
}
