// Compare already compiled VM programs. This is a conservative fingerprint,
// not an equivalence checker or another source validator. We erase constants
// (even fixed array indices), initial values, alert copy and rendering choices.
// The expression grammar below follows public/expr.js without executing it.
import { createReadStream } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import { pathToFileURL } from 'node:url'

const binding = new Map(
  ['||', '&&', '== !=', '< > <= >=', '+ -', '* / %', '**'].flatMap((group, i) =>
    group.split(' ').map((op) => [op, i + 1])
  )
)
const token =
  /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\d+(?:\.\d+)?|\.\d+|[\p{L}_][\p{L}\p{N}_]*|===?|!==?|>=|<=|&&|\|\||\*\*|=>|[-+*/]=|\S/gu

// An expression is an operator tree. A field leaf retains its identity only
// until the root has been numbered. Inlining lets removes aliases, shared vs
// duplicated subexpressions and unused declarations from the comparison.
function reader(raw, names) {
  const words = (raw.match(token) ?? []).map((w) => (w === '===' ? '==' : w === '!==' ? '!=' : w))
  let pos = 0
  const next = () => words[pos++]
  function take(word) {
    if (words[pos] !== word) return false
    pos++
    return true
  }
  function must(word) {
    if (!take(word)) throw new SyntaxError('Expected ' + word)
  }
  function sequence(end) {
    const args = []
    if (!take(end)) {
      do args.push(expr())
      while (take(','))
      must(end)
    }
    return args
  }
  function expr(min = 0) {
    const word = next()
    let node
    if (word === '(') {
      node = expr()
      must(')')
    } else if (word === '[') node = ['array', ...sequence(']')]
    else if (['-', '+', '!'].includes(word)) {
      const value = expr(8)
      node = word !== '!' && value[0] === 'number' ? value : ['unary' + word, value]
    } else if (/^['"]/.test(word)) node = ['string']
    else if (/^[\d.]/.test(word) || word === 'pi') node = ['number']
    else if (word === 'true' || word === 'false') node = ['boolean']
    else if (take('(')) node = ['call.' + word, ...sequence(')')]
    else if (names.has(word)) node = names.get(word)
    else if (['it', 'i', 'row', 'col', 'acc', 'px', 'py'].includes(word)) node = ['local.' + word]
    else throw new SyntaxError('Unknown reference ' + word)

    while (true) {
      if (take('[')) {
        node = ['index', node, expr()]
        must(']')
        continue
      }
      const op = words[pos]
      const level = binding.get(op)
      if (!level || level < min) break
      pos++
      node = [op, node, expr(level + (op === '**' ? 0 : 1))]
    }
    if (!min && take('?')) {
      const yes = expr()
      must(':')
      node = ['branch', node, yes, expr()]
    }
    return node
  }
  function writes() {
    const actions = []
    while (pos < words.length) {
      const target = names.get(next())
      if (!target?.field) throw new SyntaxError('Missing write target')
      const op = next()
      const value = expr()
      actions.push(['write', target, op === '=' ? value : [op[0], target, value]])
      if (!take(';')) break
    }
    finish()
    return actions
  }
  function finish() {
    if (pos !== words.length) throw new SyntaxError('Unexpected token ' + words[pos])
  }
  return { expr, writes, take, must, finish }
}

function rootsOf(source) {
  const names = new Map()
  const roots = []
  for (const line of source.split('\n').map((s) => s.trim())) {
    if (!line || /^(app|section) /.test(line)) continue
    const [, kind, raw] = line.match(/^(\w+)\s+(.+)$/)
    if (kind === 'alert') {
      const r = reader(raw, names)
      roots.push(['alert', r.expr()])
      r.must('=>')
      continue
    }
    if (kind === 'button') {
      const [, guard, action] = raw.match(/^.+?(?:\s+if\s+(.+?))?\s*=>\s*(.+)$/)
      const condition = guard ? ['guard', reader(guard, names).expr()] : ['always']
      roots.push(['button', condition, ...reader(action, names).writes()])
      continue
    }
    const [, name, rhs] = raw.match(/^([^=]+?)\s*=\s*(.+)$/)
    if (/^(num|text|date|time|paragraph|choice|check|slider|state)$/.test(kind)) {
      // Row layouts in slice([...],0,0) are migration metadata. Appends
      // and subsequent reads still carry the actual typed record structure.
      const type =
        kind !== 'state'
          ? kind
          : /^\[|^slice\(/.test(rhs)
            ? 'state.array'
            : /^['"]/.test(rhs)
              ? 'state.string'
              : /^(true|false)$/.test(rhs)
                ? 'state.boolean'
                : 'state.number'
      names.set(name, { field: type })
      continue
    }
    const r = reader(rhs, names)
    if (kind === 'table' || kind === 'grid') {
      r.expr()
      r.must(',')
    }
    const value = r.expr()
    if (kind === 'let') names.set(name, value)
    else if (r.take('=>')) {
      roots.push(['select', value, ...r.writes()])
    } else if (kind === 'table' && value[0] === 'call.map' && value[2][0] === 'array') {
      // A final projection only chooses the order of the displayed columns.
      // Preserve tuple order upstream, where another operation may index it.
      for (const cell of value[2].slice(1)) roots.push(['output', ['call.map', value[1], cell]])
    } else roots.push(['output', value])
    r.finish()
  }
  return roots
}

export function signatures(source) {
  const roots = new Set()
  const uses = new Map()
  const logic = new Set()
  for (const root of rootsOf(source)) {
    // First use within each root gives it a local, name-independent order.
    // Record which slots share a field across roots, using only root shapes
    // for identity. Symmetric roots may collapse. Write order is significant.
    const fields = new Map()
    function visit(node, role) {
      if (node.field) {
        if (!fields.has(node)) fields.set(node, fields.size)
        return node.field + '#' + fields.get(node)
      }
      const [op, ...args] = node
      if (op === 'guard' || op === 'write') role = op
      // Logic keeps only which effects and operators occur in each context.
      // Multiplicity, wiring, field types and literal values cannot make it new.
      if (args.length || op === 'array') logic.add(role + '/' + op)
      return op + '(' + args.map((arg) => visit(arg, role)).join(',') + ')'
    }
    const shape = visit(root, root[0])
    roots.add(shape)
    for (const [field, slot] of fields) {
      if (!uses.has(field)) uses.set(field, [])
      uses.get(field).push([shape, slot])
    }
  }
  // Refer to a root by its sorted rank to avoid serializing large inlined
  // expressions once for every field they reference.
  const shapes = [...roots].sort()
  const ranks = new Map(shapes.map((shape, i) => [shape, i]))
  const wiring = new Set()
  for (const slots of uses.values()) {
    const refs = new Set(slots.map(([shape, slot]) => ranks.get(shape) + '#' + slot))
    wiring.add([...refs].sort().join('|'))
  }
  return {
    structure: JSON.stringify([shapes, [...wiring].sort()]),
    logic: JSON.stringify([...logic].sort()),
  }
}

export async function compare(training, predictions) {
  const structure = new Map(),
    logic = new Map()
  const candidates = predictions.map(({ id, source }) => {
    if (!source) return { id }
    const sig = signatures(source)
    structure.set(sig.structure, 0)
    logic.set(sig.logic, 0)
    return { id, sig }
  })
  for await (const line of training) {
    if (!line.trim()) continue
    const { source, count } = JSON.parse(line)
    if (!source || !Number.isSafeInteger(count) || count <= 0) throw new Error('Bad training row')
    const sig = signatures(source)
    if (structure.has(sig.structure))
      structure.set(sig.structure, structure.get(sig.structure) + count)
    if (logic.has(sig.logic)) logic.set(sig.logic, logic.get(sig.logic) + count)
  }
  return candidates.map(({ id, sig }) => {
    const structureMatches = sig ? structure.get(sig.structure) : null
    const logicMatches = sig ? logic.get(sig.logic) : null
    return {
      id,
      predicted: !!sig,
      structureMatches,
      logicMatches,
      novel: structureMatches === 0 && logicMatches === 0,
    }
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [training, predictions] = process.argv.slice(2)
  const candidates = JSON.parse(await readFile(predictions, 'utf8'))
  const lines = createInterface({ input: createReadStream(training), crlfDelay: Infinity })
  const report = await compare(lines, candidates)
  console.log(JSON.stringify(report, null, 2))
}
