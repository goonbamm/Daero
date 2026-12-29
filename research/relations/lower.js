// Lower a bounded typed DAG into the existing Flow AST. Only scalar input
// labels are used as names. Relational scopes track their columns by identity,
// so a group cannot silently read a dropped value from the live form.
import { compileFlow } from '../../public/flow-compiler.js'
import { check, decode, fields } from './codec.js'
import { scalar, filled, safeDivide } from './scalars.js'

const row = (...xs) => ['array', ...xs]
const at = (xs, i) => ['at', xs, i]
const cell = (i) => at('$it', i)
const yes = (c, x, y) => ['if', c, x, y]
const len = (xs) => ['len', xs]
const map = (xs, x) => ['map', xs, x]
const keep = (xs, x) => ['filter', xs, x]
const equal = (x, y) => ['==', x, y]
const and = (...xs) => (xs.length ? xs.reduce((a, b) => ['&&', a, b]) : true)
const add = (x, y) => ['+', x, y]
const set = (xs, i, x) => ['set', xs, i, x]
const fold = (name, xs) => {
  const reducer = { high: 'max', low: 'min', sum: 'sum', mean: 'mean' }[name]
  check(reducer)
  return ['high', 'low'].includes(name) ? yes(len(xs), [reducer, xs], 0) : [reducer, xs]
}
const required = (xs) =>
  xs
    .filter((x) => ['text', 'date', 'time'].includes(x.type))
    .map((x) => filled(x.type === 'text' ? ['trim', x.symbol] : x.symbol))
const unique = (xs) => check(xs.length === new Set(xs).size, 'duplicate column')
const ref = (r) => {
  check(r?.cols, 'table required')
  return r.source
}
function column(r, x) {
  const n = r?.cols?.indexOf(x) ?? -1
  check(n >= 0, 'column required')
  return n
}
const name = (x) => {
  check(x.label, 'missing label')
  return x.label
}
const stored = (r) => check(r?.button, 'writable table required')
const keyed = (r) => check(r?.op === 'register' || r?.op === 'upsert', 'unique key required')
const identifier = (x) => '_v' + x.id
const symbol = (x) => '$' + identifier(x)

export function graphFor(packet) {
  const slots = decode(packet)
  const nodes = []
  const items = []
  const buttons = new Set()
  const labels = new Set()
  const storedFields = new Set(
    slots.flatMap(([op, , ...args]) =>
      op === 'appendTo' ? args.slice(1) : ['append', 'upsert', 'register'].includes(op) ? args : []
    )
  )
  const relation = (x, cols, tree, ...parents) => {
    unique(cols)
    x.cols = cols
    x.source = symbol(x)
    x.blocked = new Set(parents.flatMap((p) => [...p.blocked, ...p.cols]))
    const preservesRows = ['where', 'top', 'bottom', 'rank', 'joinSum', 'missing'].includes(x.op)
    x.lineage = new Set([x, ...(preservesRows ? parents[0].lineage : [])])
    if (tree) nodes.push(['let', identifier(x), tree])
  }
  // Limit expansion independently of Flow's AST and VM limits.
  let remaining = 2048
  function val(x, scope = null, hoist = false) {
    check(--remaining >= 0 && x?.type, 'scalar required')
    if (scope?.cols.includes(x)) return cell(column(scope, x))
    if (scope && x.field) check(!storedFields.has(x.id), 'field out of scope')
    if (x.bound) check(scope?.lineage.has(x.bound), 'conditional share out of scope')
    if (x.op !== 'global') check(!scope?.blocked.has(x), 'column out of scope')
    if (x.symbol !== undefined) return x.symbol
    check(x.f, 'unbound expression')
    if (x.op === 'global') return x.f()
    if (hoist && x.hoisted) return symbol(x)
    const expr = x.f(...x.args.map((a) => val(a, scope, hoist)))
    if (!hoist) return expr
    // Repeated scalar projections reuse the result. A row expression is
    // always expanded in its own scope, independent of this global cache.
    x.hoisted = true
    nodes.push(['let', identifier(x), expr])
    return symbol(x)
  }
  function output(op, x, ...rest) {
    check(!labels.has(name(x)), 'duplicate view')
    labels.add(x.label)
    const node = [op, x.label, ...rest]
    nodes.push(node)
    return node
  }
  function button(x, when, writes) {
    check(!buttons.has(name(x)), 'duplicate button')
    buttons.add(x.label)
    return output('button', x, when, writes)
  }
  function derived(x, expr) {
    x.type = 'num'
    x.symbol = symbol(x)
    nodes.push(['let', identifier(x), expr])
  }
  for (const [id, [op, label, ...operands]] of slots.entries()) {
    const args = ['num', 'const'].includes(op) ? [] : operands.map((i) => items[i])
    const x = { op, label, id, args }
    const [r, a, b, c, d] = args
    items.push(x)
    if (fields.has(op)) {
      x.type = op
      x.field = true
      x.symbol = '$' + label
      x.initial = op === 'num' ? operands[0] : op === 'check' ? false : op === 'time' ? '00:00' : ''
      output(op, x, x.initial)
      continue
    }
    switch (op) {
      case 'const':
      case 'literal':
        x.type = op === 'const' ? 'num' : 'text'
        x.symbol = op === 'const' ? operands[0] : label
        break
      case 'appendTo':
      case 'append':
      case 'upsert':
      case 'register': {
        const inputs = op === 'appendTo' ? args.slice(1) : args
        const append = op === 'append' || op === 'appendTo'
        check(
          inputs.every((a) => a.field),
          'writes require fields'
        )
        relation(x, inputs, null)
        const table = x.source,
          key = inputs[0].symbol,
          edit = '_e' + id
        const lookup = ['find', table, equal(cell(0), key)]
        const editing = slots.some((s) => s[0] === 'edit' && s[2] === id)
        const index = append ? (editing ? '$' + edit : -1) : lookup
        const adding = ['<', index, 0]
        const entry = row(...inputs.map((y) => y.symbol))
        let when = and(...required(inputs))
        if (op === 'appendTo') {
          keyed(r)
          check(r.cols[0] === a)
          x.keys = map(ref(r), cell(0))
          when = and(when, ['includes', x.keys, key])
        }
        let update
        if (op === 'register') {
          check(args.length >= 2 && a.type === 'text')
          x.blank = row(key, ...args.slice(1).map((y) => y.initial))
          when = and(...required([r]), adding)
          update = ['append', table, x.blank]
        } else {
          update =
            index === -1
              ? ['append', table, entry]
              : yes(adding, ['append', table, entry], set(table, index, entry))
        }
        // Declarations are also the VM's migration key. Empty tables with
        // different write schemas must not share the same initializer.
        const schema = row(op, ...inputs.map((y) => y.type + ' ' + y.label))
        const empty = ['slice', schema, 0, 0]
        nodes.push(['state', identifier(x), empty])
        const writes = [[identifier(x), update]]
        if (editing) {
          check(append, 'keyed rows use the key for editing')
          x.edit = edit
          nodes.push(['state', edit, ['-', len(empty), 1]])
          writes.push([edit, -1])
        }
        x.button = button(x, when, writes)
        break
      }
      case 'guard':
        stored(r)
        check(a.type === 'check')
        r.button[2] = and(r.button[2], val(a))
        // Guards apply to this write button. A predicate may use a let
        // declared after the table, such as a count of existing entries.
        nodes.splice(nodes.indexOf(r.button), 1)
        nodes.push(r.button)
        break
      case 'edit':
        stored(r)
        check(r.edit && !r.editor)
        r.editor = true
        output('list', x, ref(r), [[r.edit, '$i'], ...r.cols.map((f, i) => [f.label, cell(i)])])
        break
      case 'remove':
      case 'clear': {
        stored(r)
        check(
          !slots.some(
            ([action, , target]) =>
              target === r.id &&
              (action === 'appendTo' || (action === 'transfer' && op === 'remove'))
          ),
          'deletion would orphan a dependent row or split a transfer'
        )
        const writes = [[identifier(r), op === 'clear' ? row() : ['remove', ref(r), '$i']]]
        if (r.edit) {
          const editing = '$' + r.edit
          const next = yes(
            equal(editing, '$i'),
            -1,
            yes(['>', editing, '$i'], ['-', editing, 1], editing)
          )
          writes.push([r.edit, op === 'clear' ? -1 : next])
        }
        if (op === 'clear') button(x, ['>', len(ref(r)), 0], writes)
        else output('list', x, ref(r), writes)
        break
      }
      case 'replace': {
        const root = r.origin ?? r
        check(root.op === 'upsert', 'replace requires an upsert table')
        check(root.cols[0] === a && b !== a && b.type === c.type)
        const i = ['index', map(ref(root), cell(0)), '$it']
        const pos = column(root, b)
        // Bind to the one displayed row, even for a non-contiguous filter.
        // The live form is intentionally accessible via an explicit global.
        const selected = row(at(ref(r), '$i'))
        const next = at(map(selected, val(c, r)), 0)
        const updated = set(at(ref(root), i), pos, next)
        output('list', x, map(ref(r), cell(column(r, a))), [
          [identifier(root), set(ref(root), i, updated)],
        ])
        break
      }
      case 'acquire':
      case 'release': {
        check(r.op === 'register')
        const p = ['find', ref(r), equal(cell(0), r.cols[0].symbol)]
        const free = equal(at(at(ref(r), p), 1), '')
        const acquire = op === 'acquire'
        const enabled = and(
          ['>=', p, 0],
          acquire ? free : ['!', free],
          ...required(acquire ? r.cols : [r.cols[0]])
        )
        const next = acquire ? row(...r.cols.map((y) => y.symbol)) : r.blank
        button(x, enabled, [[identifier(r), set(ref(r), p, next)]])
        break
      }
      case 'transfer': {
        check(
          r.op === 'appendTo' &&
            !r.edit &&
            r.cols.length === 2 &&
            r.cols[0] === a &&
            a.field &&
            b.field &&
            a.type === b.type &&
            a.type === 'text' &&
            r.cols[1].type === 'num' &&
            c.type === 'num'
        )
        const from = val(a),
          to = val(b),
          amount = val(c)
        const cash = row(row(from, amount), row(to, ['-', amount]))
        button(
          x,
          and(
            ['includes', r.keys, from],
            ['includes', r.keys, to],
            ['!=', from, to],
            ['>', amount, 0]
          ),
          [[identifier(r), add(ref(r), cash)]]
        )
        break
      }
      case 'where':
        check(a.type === 'check')
        relation(x, r.cols, keep(ref(r), val(a, r)), r)
        x.origin = r.origin ?? r
        break
      case 'sum':
      case 'mean':
      case 'high':
      case 'low':
        check(a.type === 'num')
        derived(x, fold(op, map(ref(r), val(a, r))))
        break
      case 'count':
        derived(x, len(ref(r)))
        break
      case 'share': {
        check(a.type === 'num' && (!b || b.type === 'check'))
        const p = b ? val(b, r) : true
        const split = safeDivide(val(a), b ? ['count', ref(r), p] : len(ref(r)))
        x.type = 'num'
        if (!b) x.symbol = split
        else {
          x.bound = r
          x.args = [b]
          x.f = (member) => yes(member, split, 0)
        }
        break
      }
      case 'gCount':
      case 'gSum':
      case 'gMean':
      case 'gLow':
      case 'gHigh': {
        const values = args.slice(2)
        check(a.type && a.type !== 'display' && values.every((y) => y.type === 'num'))
        const projection = map(ref(r), row(val(a, r), ...values.map((y) => val(y, r))))
        const first = at(cell(0), 0)
        const aggregates = values.map((_, i) =>
          fold(op.slice(1).toLowerCase(), map('$it', cell(i + 1)))
        )
        if (!values.length) {
          x.type = 'num'
          values.push(x)
          aggregates.push(len('$it'))
        }
        relation(x, [a, ...values], map(['groupBy', projection, 1], row(first, ...aggregates)), r)
        break
      }
      case 'top':
      case 'bottom': {
        check(a.type === 'num')
        const score = val(a, r)
        const best = fold(op === 'top' ? 'high' : 'low', map(ref(r), score))
        // Hoist the reduction so it runs once even with many ties.
        nodes.push(['let', '_best' + id, best])
        relation(x, r.cols, keep(ref(r), equal(score, '$_best' + id)), r)
        break
      }
      case 'mirror': {
        check(a.type === b.type && c.type === d.type)
        unique([a, b, c, d])
        const pair = (l, k, m, n) => row(...[l, k, m, n].map((y) => cell(column(r, y))))
        const both = row(pair(a, b, c, d), pair(b, a, d, c))
        relation(x, [a, b, c, d], ['reduce', ref(r), row(), add('$acc', both)], r)
        break
      }
      case 'rank': {
        const keys = args.slice(1)
        check(keys.every((y) => y.type === 'num'))
        const indices = keys.map((y) => column(r, y))
        const sorted = indices.reduceRight((base, j) => ['orderBy', base, j, true], ref(r))
        const prev = at('$acc', -1)
        const tie = and(['>', len('$acc'), 0], ...indices.map((j) => equal(cell(j), at(prev, j))))
        const place = yes(tie, at(prev, r.cols.length), add('$i', 1))
        x.type = 'num'
        relation(
          x,
          [...r.cols, x],
          ['reduce', sorted, row(), ['append', '$acc', add('$it', row(place))]],
          r
        )
        break
      }
      case 'series': {
        check(args.every((y) => y.type === 'num'))
        const seq = map(['range', val(b)], row(add(val(r), ['*', '$it', val(a)])))
        x.type = 'num'
        relation(x, [x], yes(['>', val(a), 0], seq, row()))
        break
      }
      case 'joinSum': {
        const outer = cell(column(r, b))
        const inner = cell(column(a, b))
        check(c.type === 'num')
        const key = at(map(ref(r), outer), len('$acc'))
        const matches = keep(ref(a), equal(inner, key))
        const amount = ['sum', map(matches, val(c, a))]
        x.type = 'num'
        relation(
          x,
          [...r.cols, x],
          ['reduce', ref(r), row(), ['append', '$acc', add('$it', row(amount))]],
          r,
          a
        )
        break
      }
      case 'explode': {
        check(b.type === 'text')
        const values = [
          'unique',
          keep(map(['split', cell(column(r, b)), ','], ['trim', '$it']), filled('$it')),
        ]
        // Capture the outer key in a first pass. Map on indices in the
        // second pass so resetting the implicit inner "it" cannot lose it.
        const tagged = map(ref(r), row(cell(column(r, a)), values))
        const slice = map(cell(1), row(at(at('$_parts' + id, len('$acc')), 0), '$it'))
        nodes.push(['let', '_parts' + id, tagged])
        const nested = ['reduce', '$_parts' + id, row(), ['append', '$acc', slice]]
        x.type = 'text'
        relation(x, [a, x], ['reduce', nested, row(), add('$acc', '$it')], r)
        break
      }
      case 'missing': {
        // For each key in r append labels in a absent from b's matching rows.
        check(d.type === 'text')
        const key = at(map(ref(r), cell(column(r, c))), len('$acc'))
        const matches = keep(ref(b), equal(cell(column(b, c)), key))
        const present = map(matches, cell(column(b, d)))
        // Outer labels can be compared without capturing inner loop state
        // using the VM's includes on the completed list.
        const all = map(ref(a), cell(column(a, d)))
        const diff = ['join', keep(all, ['!', ['includes', present, '$it']]), ',']
        x.type = 'text'
        relation(
          x,
          [...r.cols, x],
          ['reduce', ref(r), row(), ['append', '$acc', add('$it', row(diff))]],
          r,
          a,
          b
        )
        break
      }
      case 'show':
        output(op, x, val(r, null, true))
        break
      case 'table':
        output(
          op,
          x,
          args.slice(1).map(name),
          map(ref(r), row(...args.slice(1).map((y) => val(y, r))))
        )
        break
      case 'list':
        output(op, x, map(ref(r), val(a, r)))
        break
      default:
        Object.assign(x, scalar(op, args))
    }
  }
  check(
    nodes.some((n) => ['show', 'list', 'table', 'button'].includes(n[0])),
    'no result'
  )
  return { title: packet.title, nodes }
}
export function lower(packet) {
  const graph = graphFor(packet)
  const source = compileFlow(graph)
  check(source, 'Flow validation failed')
  return { graph, source }
}
