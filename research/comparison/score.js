// Reference readers share these checks. Only declarative numeric controls
// and elementary arithmetic are admitted to the offline model replay.
import { isProgram } from '../../public/program.js'
import { compileOutline } from '../../public/outline.js'
import { operations } from './operators.js'

export const arms = ['genlet', 'openui', 'jsonRender', 'a2ui']
export const tasks = ['product', 'counter', 'roster']

const allowedName = (s) =>
  typeof s === 'string' && /^[\w가-힣]+$/u.test(s) && !(s in Object.prototype)
const valid = (condition) => {
  if (!condition) throw Error('Outside the calculator subset')
}
function fields(x, names) {
  valid(x && typeof x === 'object' && !Array.isArray(x))
  valid(Object.keys(x).every((k) => names.includes(k)))
}
function literal(x) {
  return (
    (typeof x === 'number' || (typeof x === 'string' && x.trim())) && Number.isFinite(Number(x))
  )
}
function scalarMap(x) {
  valid(x && typeof x === 'object' && !Array.isArray(x))
  const names = Object.keys(x)
  valid(names.length === 2 && names.every((key) => allowedName(key) && literal(x[key])))
}
const localPath = (p) => typeof p === 'string' && p.startsWith('/') && allowedName(p.slice(1))
function operand(x, style, depth = 0) {
  valid(depth < 14)
  if (literal(x)) return
  const [ref, call, first, second] =
    style === 'a2ui' ? ['@path', '@call', 'x', 'y'] : ['$state', '$computed', 'a', 'b']
  if (x?.[ref] != null) {
    fields(x, [ref])
    valid(localPath(x[ref]))
    return
  }
  fields(x, [call, 'args'])
  valid(Object.hasOwn(operations, x[call]))
  fields(x.args, [first, second])
  operand(x.args[first], style, depth + 1)
  operand(x.args[second], style, depth + 1)
}

function jsonSpec(x) {
  fields(x, ['root', 'state', 'elements'])
  scalarMap(x.state)
  const keys = Object.keys(x.elements)
  valid(keys.length === 4 && keys.every(allowedName) && keys.includes(x.root))
  const root = x.elements[x.root]
  fields(root, ['type', 'props', 'children'])
  valid(
    root.type === 'Stack' &&
      Array.isArray(root.children) &&
      root.children.length === 3 &&
      new Set(root.children).size === 3
  )
  if (root.props != null) fields(root.props, [])
  for (const id of root.children) {
    valid(keys.includes(id) && id !== x.root)
    const el = x.elements[id]
    fields(el, ['type', 'props', 'children'])
    valid(!el.children || (Array.isArray(el.children) && el.children.length === 0))
    fields(el.props, ['label', 'value'])
    valid(typeof el.props.label === 'string')
    if (el.type === 'Field') {
      fields(el.props.value, ['$bindState'])
      valid(localPath(el.props.value.$bindState))
    } else {
      valid(el.type === 'Result')
      operand(el.props.value, 'jsonRender')
    }
  }
}
function surface(x) {
  fields(x, ['version', 'createSurface'])
  const r = x.createSurface
  fields(r, ['surfaceId', 'catalogId', 'dataModel', 'components'])
  valid(
    x.version === '1.0' && r.surfaceId === 'main' && r.catalogId === 'https://example.org/math.json'
  )
  scalarMap(r.dataModel)
  valid(Array.isArray(r.components) && r.components.length === 5)
  const keys = r.components.map((el) => el.id)
  valid(new Set(keys).size === 5 && keys.includes('root') && keys.every(allowedName))
  for (const el of r.components) {
    if (el.id === 'root') {
      fields(el, ['id', 'component', 'children'])
      valid(
        el.component === 'Column' &&
          Array.isArray(el.children) &&
          el.children.length === 4 &&
          new Set(el.children).size === 4
      )
      valid(el.children.every((k) => keys.includes(k) && k !== 'root'))
    } else if (el.component === 'TextField') {
      fields(el, ['id', 'component', 'label', 'value', 'variant'])
      valid(el.component === 'TextField' && el.variant === 'number' && typeof el.label === 'string')
      fields(el.value, ['@path'])
      valid(localPath(el.value['@path']))
    } else {
      fields(el, ['id', 'component', 'variant', 'text'])
      valid(el.component === 'Text' && el.variant === 'caption')
      if (typeof el.text !== 'string') operand(el.text, 'a2ui')
    }
  }
}
export function admit(arm, raw) {
  valid(typeof raw === 'string' && raw.length <= 4096)
  if (arm === 'genlet') {
    valid(isProgram(raw))
    const lines = raw
      .trim()
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)
    valid(
      lines.length === 4 &&
        ['app ', 'num ', 'num ', 'show '].every((p, i) => lines[i].startsWith(p))
    )
  } else if (arm === 'openui') {
    valid(/^[\w가-힣$=",.[\]\s()+*/%-]+$/u.test(raw))
    const calls = [...raw.matchAll(/([\w$]+)\s*\(/g)].map((m) => m[1])
    valid(calls.sort().join(',') === 'Field,Field,Result,Stack')
    valid(
      raw
        .trim()
        .split(/\r?\n/)
        .every((s) => /^\s*(?:root|\$[a-zA-Z_]\w*)\s*=/.test(s) || !s.trim() || !s.includes('='))
    )
  } else if (arm === 'jsonRender') jsonSpec(JSON.parse(raw))
  else if (arm === 'a2ui') surface(JSON.parse(raw))
  else throw Error('Unknown renderer')
}

// A passive outline must explicitly ask for exactly two numeric fields
// and one live result. Use the release compiler, without grammar-guided
// decoding, role hints, repair or any local natural-language inference.
export function mountable(arm, raw) {
  if (arm !== 'outline') {
    admit(arm, raw)
    return { arm, source: raw }
  }
  valid(typeof raw === 'string' && raw.length <= 2048)
  const source = compileOutline(raw.trim())
  valid(source && source.split('\n').length === 5)
  const [, a, b, ready, output] = source.split('\n')
  valid(
    a.startsWith('num ') &&
      b.startsWith('num ') &&
      ready === 'let _ready = true' &&
      output.startsWith('show ')
  )
  return { arm: 'genlet', source }
}

export function reversed(goal, labels) {
  if (!labels || labels.length !== 3) return false
  const match = (pattern, i) => new RegExp(pattern, 'i').test(labels[i])
  return !goal.roles.every(match) && goal.roles.every((pattern, i) => match(pattern, 1 - i))
}

export function verdict(goal, observation) {
  const { labels, readings, retained, error } = observation
  const semantic = !!(
    labels &&
    labels.length === 3 &&
    [...goal.roles, goal.out].every((pattern, i) => new RegExp(pattern, 'i').test(labels[i]))
  )
  const matches = (value, i) =>
    Number.isFinite(value) && Math.abs(value - goal.expected[i]) <= 0.001
  const numeric = !!(
    readings &&
    readings.length === goal.expected.length &&
    readings.every(matches) &&
    matches(retained, readings.length - 1)
  )
  return { numeric, semantic, passed: !error && numeric && semantic }
}

export function supplementary(goal, row) {
  const other = row.swapped
  const byLabel =
    verdict(goal, row).passed ||
    !!(
      other &&
      other.labels?.every((s, i) => s === row.labels[i]) &&
      verdict({ ...goal, roles: [...goal.roles].reverse() }, other).passed
    )
  const { initial, singles } = other ?? row
  const expected = [
    { stamps: 96, room: 4, canoe: 1.5, frame: 40, swim: 10, example: 20 }[goal.id],
    goal.expected[2],
  ]
  const independent =
    byLabel &&
    initial?.length === 2 &&
    initial.every((v) => v === 1) &&
    singles?.length === 2 &&
    singles.every((v, i) => Number.isFinite(v) && Math.abs(v - expected[i]) <= 0.001)
  return { byLabel, independent: !!independent }
}
