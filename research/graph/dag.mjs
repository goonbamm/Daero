// JSON DAG -> the existing closed Daero expression language. External names
// are labels only. No user-provided expressions or operator strings are emitted.
import { isName } from '../../public/expr.js'
import { createMachine } from '../../public/program.js'
import { valid } from '../../public/schema.js'

function check(ok, reason = 'invalid graph') {
  if (!ok) throw new TypeError(reason)
}
const short = (s) =>
  typeof s === 'string' && /^[가-힣A-Za-z0-9_ ·%()]{1,38}$/.test(s) && s.trim().length > 0
const finite = (n) => Number.isFinite(n) && Math.abs(n) <= 1e12 && !/e/i.test(String(n))
const binary = {
  add: '+',
  sub: '-',
  mul: '*',
  gt: '>',
  ge: '>=',
  lt: '<',
  le: '<=',
  eq: '==',
  and: '&&',
  or: '||',
}
const ops = ['sum', 'mean', 'min', 'max', 'count', 'distinct']
const isTable = (t) => t === 'rows' || t === 'group'
const idOK = (s) => typeof s === 'string' && /^[a-zA-Z][a-zA-Z0-9_]{0,30}$/.test(s)
function topo(nodes) {
  check(Array.isArray(nodes) && nodes.length > 0 && nodes.length <= 56)
  const ids = new Map(),
    sorted = [],
    open = new Set(),
    closed = new Set()
  for (const n of nodes) {
    check(
      idOK(n.id) &&
        !ids.has(n.id) &&
        typeof n.op === 'string' &&
        Array.isArray(n.args) &&
        n.args.length <= 12,
      'node'
    )
    ids.set(n.id, n)
  }
  function visit(id) {
    if (closed.has(id)) return
    check(ids.has(id), 'missing ' + id)
    check(!open.has(id), 'cycle')
    open.add(id)
    const n = ids.get(id)
    for (const x of n.args) visit(x)
    open.delete(id)
    closed.add(id)
    sorted.push(n)
  }
  for (const id of ids.keys()) visit(id)
  return sorted
}

export function compile(graph) {
  const { title, nodes, outputs, upsert } = graph
  check(short(title) && Array.isArray(outputs) && outputs.length && outputs.length <= 10)
  const order = topo(nodes)
  const hasRows = order.some((n) => n.op === 'rows')
  const labels = new Set(),
    columns = [],
    fields = [],
    before = [],
    after = [],
    views = [],
    seen = new Map()
  const schema = [],
    live = [],
    groups = new Map()
  function at(id) {
    check(seen.has(id), 'dangling reference')
    return seen.get(id)
  }
  function put(n, type, scope, expr, extra = {}) {
    const symbol = '_g' + seen.size
    let ref = expr
    if (n.op !== 'input' && n.op !== 'const' && n.op !== 'rows') {
      ref = symbol
      ;(scope === 'row' || scope === 'constant' ? before : after).push('let ' + ref + ' = ' + expr)
    }
    const node = { id: n.id, type, scope, ref, ...extra }
    if (scope === 'row') {
      node.col = columns.length
      columns.push(ref)
    }
    seen.set(n.id, node)
  }
  const col = (a, v = 'it') => {
    check(a.scope === 'row', 'expected row expression')
    return v + '[' + a.col + ']'
  }
  for (const n of order) {
    const { op } = n,
      a = n.args.map(at),
      [x, y, z] = a
    const arity = (k) => check(a.length === k, 'arity ' + op)
    if (op === 'input') {
      arity(0)
      const name = n.name
      check(
        typeof name === 'string' &&
          isName(name) &&
          !name.startsWith('_') &&
          !labels.has(name) &&
          short(name),
        'field name'
      )
      labels.add(name)
      check(['num', 'text', 'check', 'date', 'time'].includes(n.type), 'field type')
      const init = n.type === 'num' ? (n.value ?? 0) : n.type === 'check' ? false : ''
      check(n.type !== 'num' || finite(init))
      const scope = !hasRows || n.live ? 'scalar' : 'row'
      fields.push(n.type + ' ' + name + ' = ' + JSON.stringify(init))
      put(n, n.type, scope, name)
      ;(scope === 'row' ? schema : live).push(n)
    } else if (op === 'const') {
      arity(0)
      check(finite(n.value))
      put(n, 'num', 'constant', String(n.value))
    } else if (op === 'rows') {
      arity(0)
      put(n, 'rows', 'stream', '_history')
    } else if (op === 'filter') {
      arity(2)
      check(x.type === 'rows' && y.type === 'check')
      put(n, 'rows', 'stream', 'filter(' + x.ref + ',' + col(y) + ')')
    } else if (op === 'recent') {
      arity(1)
      check(x.type === 'rows' && Number.isInteger(n.size) && n.size >= 1 && n.size <= 128)
      put(n, 'rows', 'stream', 'slice(' + x.ref + ',-' + n.size + ')')
    } else if (op === 'group') {
      check(a.length >= 2 && a.length <= 4 && x.type === 'rows')
      const keys = a.slice(1)
      const shifted = keys.map((k) => col(k)).join(',')
      put(
        n,
        'group',
        'stream',
        'groupBy(map(' + x.ref + ',[' + shifted + ']+it),' + keys.length + ')',
        { keys: keys.length }
      )
      groups.set(n.id, at(n.id))
    } else if (ops.includes(op)) {
      arity(op === 'count' ? 1 : 2)
      check(
        isTable(x.type) && (!y || (y.scope === 'row' && (y.type === 'num' || op === 'distinct'))),
        'aggregate'
      )
      const grouped = x.type === 'group',
        s = grouped ? 'it' : x.ref
      const v = y ? 'map(' + s + ',it[' + (y.col + (x.keys || 0)) + '])' : ''
      const agg =
        op === 'count'
          ? 'len(' + s + ')'
          : op === 'distinct'
            ? 'len(unique(' + v + '))'
            : ['min', 'max'].includes(op)
              ? '(len(' + s + ')?' + op + '(' + v + '):0)'
              : op + '(' + v + ')'
      put(
        n,
        'num',
        grouped ? 'vector:' + x.id : 'scalar',
        grouped ? 'map(' + x.ref + ',' + agg + ')' : agg
      )
    } else if (op === 'fold') {
      arity(1)
      check(
        x.scope.startsWith('vector:') &&
          x.type === 'num' &&
          ['sum', 'mean', 'min', 'max'].includes(n.fn)
      )
      put(n, 'num', 'scalar', '(len(' + x.ref + ')?' + n.fn + '(' + x.ref + '):0)')
    } else {
      check(a.length > 0 && a.every((t) => !isTable(t.type)))
      const row = a.some((t) => t.scope === 'row')
      const vectors = new Set(a.filter((t) => t.scope.startsWith('vector:')).map((t) => t.scope))
      check(
        vectors.size <= 1 && (!row || a.every((t) => ['row', 'constant'].includes(t.scope))),
        'scope mismatch'
      )
      const vector = [...vectors][0]
      const scope =
        vector || (row ? 'row' : a.every((t) => t.scope === 'constant') ? 'constant' : 'scalar')
      const [l, r, t] = a.map((v) => v.ref + (v.scope.startsWith('vector:') ? '[i]' : ''))
      let type = 'num',
        value
      const numbers = () =>
        check(
          a.every((k) => k.type === 'num'),
          'numeric input required'
        )
      if (Object.hasOwn(binary, op)) {
        arity(2)
        if (op === 'and' || op === 'or') check(a.every((k) => k.type === 'check'))
        else if (op === 'eq') check(x.type === y.type)
        else numbers()
        if (!['add', 'sub', 'mul'].includes(op)) type = 'check'
        value = '(' + l + binary[op] + r + ')'
      } else if (op === 'div') {
        arity(2)
        numbers()
        value = '(' + r + '==0?0:' + l + '/' + r + ')'
      } else if (op === 'if') {
        arity(3)
        check(x.type === 'check' && y.type === z.type)
        type = y.type
        value = '(' + l + '?' + r + ':' + t + ')'
      } else if (op === 'not') {
        arity(1)
        check(x.type === 'check')
        type = 'check'
        value = '!' + l
      } else if (['floor', 'ceil', 'round', 'abs'].includes(op)) {
        arity(1)
        numbers()
        value = op + '(' + l + ')'
      } else if (['lower', 'upper'].includes(op)) {
        arity(2)
        numbers()
        value = (op === 'lower' ? 'max' : 'min') + '(' + l + ',' + r + ')'
      } else if (op === 'minutes') {
        arity(2)
        check(x.type === 'time' && y.type === 'time')
        value =
          '(' + l + '&&' + r + '?(minuteNumber(' + r + ')-minuteNumber(' + l + ')+1440)%1440:0)'
      } else throw new TypeError('unknown operator')
      put(
        n,
        type,
        scope,
        vector ? 'map(' + groups.get(vector.slice(7)).ref + ',' + value + ')' : value
      )
    }
  }
  check(fields.length > 0 && fields.length <= 10 && (!hasRows || schema.length > 0))
  const state = [],
    edit = []
  if (hasRows) {
    const key = upsert ? at(upsert) : null
    if (key)
      check(
        key.type === 'text' && key.scope === 'row' && schema.some((n) => n.id === key.id),
        'invalid key'
      )
    const init = JSON.stringify([
      upsert || '',
      order.filter((n) => at(n.id).scope === 'row' || at(n.id).scope === 'constant'),
    ])
    // The state declaration participates in Daero's compatibility check. Do not
    // reuse cached derived columns after a formula or field type has changed.
    const row = '[' + columns.join(',') + ']'
    const ready = schema
      .filter((n) => !['check', 'num'].includes(n.type))
      .map((n) => 'trim(' + n.name + ')!=""')
    const cap = Math.min(128, Math.floor(900 / columns.length))
    const signature = Array.from(init.matchAll(/[\s\S]{1,400}/g), (m) => JSON.stringify(m[0]))
    state.push(
      'state _history = slice([' + signature.join(',') + '],0,0)',
      key ? 'let _slot = index(map(_history,' + col(key) + '),' + key.ref + ')' : 'state _slot = -1'
    )
    ready.push('(_slot>=0||len(_history)<' + cap + ')')
    state.push(
      'button ' +
        (key ? '저장' : '추가') +
        ' if ' +
        ready.join('&&') +
        ' => _history=_slot<0?append(_history,' +
        row +
        '):set(_history,_slot,' +
        row +
        ')' +
        (key ? '' : '; _slot=-1')
    )
    state.push('alert len(_history)>=' + cap + ' => "기록 한도에 도달했습니다"')
    const display = 'map(_history,[' + schema.map((f) => col(at(f.id))).join(',') + '])'
    edit.push(
      'list 수정 = ' +
        display +
        ' => ' +
        (key ? '' : '_slot=i; ') +
        schema.map((n, i) => n.name + '=it[' + i + ']').join('; '),
      'list 삭제 = ' +
        display +
        ' => _history=remove(_history,i)' +
        (key ? '' : '; _slot=_slot==i?-1:(_slot>i?_slot-1:_slot)')
    )
  } else check(!upsert)
  const roots = new Set()
  for (const out of outputs) {
    check(short(out.label) && Array.isArray(out.refs) && out.refs.length > 0)
    const a = out.refs.map(at)
    for (const id of out.refs) roots.add(id)
    let value
    if (out.kind === 'show' || out.kind === 'meter') {
      check(a.length === 1 && ['scalar', 'constant'].includes(a[0].scope) && !isTable(a[0].type))
      check(out.kind !== 'meter' || a[0].type === 'num')
      value = a[0].ref
    } else {
      const [src, ...data] = a
      check(data.length && isTable(src.type) && ['table', 'list', 'chart'].includes(out.kind))
      const grouped = src.type === 'group'
      const vals = data.map((x) => {
        if (!grouped) return col(x)
        check(x.scope === 'vector:' + src.id)
        return x.ref + '[i]'
      })
      if (out.kind === 'table') {
        const heads = out.headers
        check(
          Array.isArray(heads) &&
            heads.length === vals.length + (src.keys || 0) &&
            heads.every(short)
        )
        const names = Array.from({ length: src.keys || 0 }, (_, i) => 'it[0][' + i + ']')
        value = 'map(' + src.ref + ',[' + [...names, ...vals].join(',') + '])'
        if (out.sort !== undefined) {
          check(Number.isInteger(out.sort) && data[out.sort]?.type === 'num')
          value =
            'orderBy(' + value + ',' + (out.sort + (src.keys || 0)) + ',' + Boolean(out.desc) + ')'
        }
        if (out.top != null) {
          check(Number.isInteger(out.top) && out.top >= 1 && out.top <= 128)
          value = 'slice(' + value + ',0,' + out.top + ')'
        }
        value = JSON.stringify(heads) + ',' + value
      } else {
        check(data.length === 1 && (out.kind !== 'chart' || data[0].type === 'num'))
        value = 'map(' + src.ref + ',' + vals[0] + ')'
      }
    }
    views.push(out.kind + ' ' + out.label + ' = ' + value)
  }
  const connected = new Set()
  const follow = (id) => {
    if (connected.has(id)) return
    connected.add(id)
    order.find((n) => n.id === id).args.forEach(follow)
  }
  roots.forEach(follow)
  // A descriptive input can be preserved solely as part of a saved row.
  for (const n of order)
    check(connected.has(n.id) || (n.op === 'input' && at(n.id).scope === 'row'), 'unused ' + n.id)
  const source = ['app ' + title, ...fields, ...before, ...state, ...after, ...views, ...edit].join(
    '\n'
  )
  const specs = [{ type: 'program', source }]
  check(valid(specs), 'VM schema')
  createMachine(source)
  return specs
}
