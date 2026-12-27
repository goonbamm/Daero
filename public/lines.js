import { valid, validSpec } from './schema.js'

// An alternate wire format for the same app. Exact arity prevents a truncated
// or extended tuple from silently falling back to a widget's default values.
const layouts = new Map([
  ['timer', ['seconds', 'rest']],
  ['checklist', ['items']],
  ['counter', ['goal']],
  ['split', ['amount', 'people']],
  ['notes', []],
  ['tracker', ['title', 'fields']],
  ['calculator', ['title', 'formula']],
])

function invalid() {
  throw new TypeError('Invalid Genlet record')
}

export function decodeLine(line) {
  if (typeof line !== 'string' || line.length > 16384 || /[\r\n]/.test(line)) invalid()
  let tuple
  try {
    tuple = JSON.parse(line)
  } catch {
    invalid()
  }
  if (!Array.isArray(tuple)) invalid()
  const [type, ...values] = tuple
  const names = layouts.get(type)
  if (!names || values.length !== names.length) invalid()
  if (type === 'tracker') {
    if (!Array.isArray(values[1]) || values[1].length > 4) invalid()
    values[1] = values[1].map((field) => {
      if (!Array.isArray(field) || ![2, 3].includes(field.length)) invalid()
      const [label, kind, unit] = field
      return field.length === 3 ? { label, kind, unit } : { label, kind }
    })
  }
  const spec = { type }
  names.forEach((name, i) => {
    spec[name] = values[i]
  })
  if (!validSpec(spec)) invalid()
  return spec
}

export function encodeLine(spec) {
  if (!validSpec(spec)) invalid()
  const { type } = spec
  if (type === 'tracker') {
    return JSON.stringify([
      type,
      spec.title,
      spec.fields.map(({ label, kind, unit }) => (unit ? [label, kind, unit] : [label, kind])),
    ])
  }
  return JSON.stringify([type, ...layouts.get(type).map((name) => spec[name])])
}

export function compileRecipes(markdown) {
  if (typeof markdown !== 'string' || markdown.length > 1_000_000) invalid()
  const recipes = new Map()
  let aliases = [],
    records = null,
    otherFence = false
  for (const [n, raw] of markdown.split(/\r?\n/).entries()) {
    const line = raw.trim()
    const fail = () => {
      throw new SyntaxError('Invalid Genlet recipe at line ' + (n + 1))
    }
    if (otherFence) {
      if (line === '```') otherFence = false
    } else if (records) {
      if (line === '```') {
        if (!records.length || !valid(records)) fail()
        for (const alias of aliases) {
          if (!alias || alias.length > 64 || recipes.has(alias)) fail()
          recipes.set(alias, records)
        }
        aliases = []
        records = null
      } else if (line) {
        try {
          records.push(decodeLine(line))
        } catch {
          fail()
        }
        if (records.length > 7) fail()
      }
    } else if (line.startsWith('## ')) {
      aliases = line.slice(3).split('|').map(normalizeAlias)
    } else if (line === '```genlet') {
      if (!aliases.length) fail()
      records = []
    } else if (line.startsWith('```')) otherFence = true
  }
  if (records) throw new SyntaxError('Unclosed Genlet block')
  return recipes
}

export function normalizeAlias(input) {
  return input.normalize().trim().toLowerCase().replace(/\s+/g, ' ')
}
