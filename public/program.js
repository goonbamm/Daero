import {
  binary,
  defineRoutine,
  checked,
  dayNumber,
  minuteNumber,
  expression,
  isName,
  limit,
  numeric,
} from './expr.js'

// Programs are ordered declarations and event handlers. No browser APIs.
// All views are derived from one immutable state. Rejected edits never publish
// partial writes. Only the renderer decides how to draw a view.
const fields = new Set([
  'num',
  'text',
  'paragraph',
  'date',
  'time',
  'state',
  'slider',
  'choice',
  'check',
])
const outputs = new Set(['show', 'meter', 'list', 'grid', 'table', 'chart', 'draw', 'let'])
const identifier = /^([\p{L}_][\p{L}\p{N}_]*)\s*(\+=|-=|\*=|\/=|=(?!=))\s*(.+)$/u
const outputName = /^([^=]{1,48}?)\s*=\s*(.+)$/
const locals = ['i', 'it', 'row', 'col']
export const programLimit = 6144

function assert(ok) {
  if (!ok) throw new SyntaxError('Invalid statement')
}
function label(raw) {
  const s = raw.trim().replace(/^"(.*)"$/, '$1')
  assert(s.length > 0 && s.length <= 48)
  return s
}
// A quoted string can contain semicolons, arrows or commas.
function split(source, separator) {
  const items = []
  let quote = '',
    begin = 0,
    depth = 0
  for (let i = 0; i < source.length; i++) {
    const ch = source[i]
    if (quote) {
      if (ch === '\\') i++
      else if (ch === quote) quote = ''
    } else if (ch === '"' || ch === "'") quote = ch
    else if (ch === '[' || ch === '(') depth++
    else if (ch === ']' || ch === ')') depth--
    else if (!depth && source.startsWith(separator, i)) {
      items.push(source.slice(begin, i).trim())
      begin = i + separator.length
      i = begin - 1
    }
  }
  items.push(source.slice(begin).trim())
  return items
}
function action(source, model, local = []) {
  const updates = split(source.replace(/;\s*$/, ''), ';')
  assert(updates.length <= 16)
  return updates.map((s) => {
    const m = s.match(identifier)
    assert(m && model.inputs.has(m[1]))
    return {
      name: m[1],
      op: m[2],
      run: expression(m[3], model.names, { action: true, locals: local }),
    }
  })
}
function context(data, model, left = limit.work) {
  const memo = new Map()
  const vm = {
    left,
    get(name) {
      if (data.has(name)) return data.get(name)
      if (!memo.has(name)) memo.set(name, checked(model.derived.get(name)(vm), vm))
      return memo.get(name)
    },
    invalidate: () => memo.clear(),
  }
  return vm
}

function declare(kind, name, source, model) {
  assert(isName(name) && !model.names.has(name))
  const field =
    kind === 'date' || kind === 'time'
      ? { kind: 'text', format: kind, label: name }
      : kind === 'paragraph'
        ? { kind: 'text', multiline: true, label: name }
        : { kind, label: name }
  const vm = context(model.start, model)
  const initial = (s) => checked(expression(s, model.names)(vm), vm)
  const parts = split(source, ',')
  let value = initial(parts[0])
  if (kind === 'slider') {
    assert([3, 4].includes(parts.length))
    const [lo, hi, step = 1] = parts.slice(1).map((s) => numeric(initial(s)))
    assert(lo < hi && step > 0 && numeric(value) >= lo && value <= hi)
    Object.assign(field, { lo, hi, step })
  } else {
    assert(parts.length === 1)
    if (kind === 'num') numeric(value)
    if (field.kind === 'text') assert(typeof value === 'string')
    if (kind === 'check') assert(typeof value === 'boolean')
    if (kind === 'choice') {
      assert(
        Array.isArray(value) &&
          value.length > 0 &&
          value.length <= 32 &&
          value.every((v) => typeof v === 'string' && v.length > 0 && v.length <= 80)
      )
      field.options = value
      value = value[0]
    }
  }
  field.key = JSON.stringify([kind, source])
  model.start.set(name, value)
  model.names.add(name)
  model.inputs.set(name, field)
  if (kind !== 'state') model.views.push(field)
}
function statement(line, model) {
  const m = line.match(/^([a-z]+)\s+(.+)$/)
  assert(m)
  const [, kind, raw] = m
  if (kind === 'fn') {
    const def = raw.match(/^([^\s(]+)\(([^)]*)\)\s*=\s*(.+)$/)
    assert(def)
    return defineRoutine(
      model.names,
      def[1],
      def[2].trim() ? def[2].split(',').map((x) => x.trim()) : [],
      def[3]
    )
  }
  const expr = (s) => expression(s, model.names)
  if (kind === 'section') return model.views.push({ kind, label: label(raw) })
  if (kind === 'button' || kind === 'alert') {
    const parts = split(raw, '=>')
    assert(parts.length === 2)
    if (kind === 'alert')
      return model.views.push({ kind, condition: expr(parts[0]), run: expr(parts[1]) })
    const head = parts[0].match(/^(.+?)(?:\s+if\s+(.+))?$/)
    assert(head)
    const name = label(head[1])
    assert(!model.views.some((v) => v.kind === 'button' && v.label === name))
    model.views.push({
      kind,
      label: name,
      condition: head[2] ? expr(head[2]) : null,
      action: action(parts[1], model),
    })
    return
  }
  const parts = raw.match(outputName)
  assert(parts)
  const name = label(parts[1])
  const source = parts[2]
  if (fields.has(kind)) return declare(kind, name, source, model)
  assert(outputs.has(kind))
  if (kind === 'let') {
    assert(isName(name) && !model.names.has(name))
    model.derived.set(name, expr(source))
    model.names.add(name)
    return
  }
  const view = { kind, label: name }
  if (kind === 'table') {
    const args = split(source, ',')
    assert(args.length === 2)
    const headers = JSON.parse(args[0])
    assert(
      Array.isArray(headers) &&
        headers.length > 0 &&
        headers.length <= 12 &&
        headers.every((s) => typeof s === 'string' && s.trim() && s.length <= 48)
    )
    view.headers = headers
    view.run = expr(args[1])
  } else if (['list', 'grid', 'draw'].includes(kind)) {
    const pair = split(source, '=>')
    assert(pair.length <= 2)
    const args = split(pair[0], ',')
    if (kind === 'grid') {
      const n = Number(args.shift())
      assert(Number.isInteger(n) && n >= 1 && n <= 16)
      view.cols = n
    }
    assert(args.length === 1)
    view.run = expr(args[0])
    if (pair.length === 2)
      view.action = action(pair[1], model, kind === 'draw' ? ['px', 'py'] : locals)
  } else view.run = expr(source)
  model.views.push(view)
}

const dimensions = { dot: 3, box: 4, line: 4, text: 2 }
function drawing(a) {
  assert(Array.isArray(a) && a.length <= 160)
  for (const shape of a) {
    assert(Array.isArray(shape))
    const [kind, ...v] = shape
    assert(typeof kind === 'string' && Object.hasOwn(dimensions, kind))
    const n = dimensions[kind]
    assert(v.length === n + (kind === 'text' ? 2 : 1))
    for (let i = 0; i < n; i++) assert(Math.abs(numeric(v[i])) <= 10000)
    if (kind === 'text') assert(!Array.isArray(v[2]))
    const color = v.at(-1)
    assert(
      typeof color === 'string' &&
        /^(?:#[0-9a-f]{6}|blue|teal|red|gold|pink|green|purple|gray|white|black|orange)$/i.test(
          color
        )
    )
  }
}
function evaluate(data, model) {
  const vm = context(data, model)
  for (const [key, value] of data) {
    checked(value, vm)
    const f = model.inputs.get(key)
    const start = model.start.get(key)
    assert(typeof value === typeof start)
    if (f.kind === 'slider') assert(f.lo <= value && value <= f.hi)
    if (f.kind === 'choice') assert(f.options.includes(value))
    if (f.format && value !== '') (f.format === 'date' ? dayNumber : minuteNumber)(value)
  }
  const views = model.views.map((v, id) => {
    const { run, condition, action, key, ...props } = v
    const part = { ...props, id }
    if (condition) part.enabled = Boolean(condition(vm))
    if (v.kind === 'alert' && !part.enabled) return part
    if (action) part.interactive = true
    if (run) part.value = checked(run(vm), vm)
    else if (fields.has(v.kind)) part.value = data.get(v.label)
    if (v.kind === 'grid' || v.kind === 'list') assert(Array.isArray(part.value))
    if (v.kind === 'table')
      assert(
        Array.isArray(part.value) &&
          part.value.every(
            (r) =>
              Array.isArray(r) && r.length === v.headers.length && r.every((x) => !Array.isArray(x))
          )
      )
    if (v.kind === 'chart') {
      assert(Array.isArray(part.value))
      for (const n of part.value) numeric(n)
    }
    if (v.kind === 'meter') numeric(part.value)
    if (v.kind === 'draw') drawing(part.value)
    return part
  })
  return views
}

function compile(source) {
  assert(
    typeof source === 'string' &&
      source.length <= programLimit &&
      !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(source)
  )
  const lines = source.trim().split(/\r?\n/)
  assert(lines.length >= 2 && lines.length <= 80)
  const title = lines
    .shift()
    .trim()
    .match(/^app\s+(.+)$/)
  assert(title)
  const model = {
    title: label(title[1]),
    inputs: new Map(),
    names: new Set(),
    start: new Map(),
    derived: new Map(),
    views: [],
  }
  for (const [i, line] of lines.entries()) {
    if (!line.trim()) continue
    try {
      assert(line.length <= 1024)
      statement(line.trim(), model)
    } catch {
      throw new SyntaxError('Invalid program at line ' + (i + 2))
    }
  }
  assert(model.views.some((v) => v.kind !== 'section'))
  return model
}

// The same source crosses the planner, session, schema and DOM boundary
// several times per input event. Only cache checked initial programs inside
// a page. Servers never share request contents across invocations. There is
// no mutable machine, event history or user's field value in this cache.
const recent = typeof document === 'undefined' ? null : new Map()
function initialProgram(source) {
  if (recent?.has(source)) return recent.get(source)
  const model = compile(source)
  const initial = freeze(evaluate(model.start, model))
  const compiled = { model, initial }
  if (recent) {
    if (recent.size >= 4) recent.delete(recent.keys().next().value)
    recent.set(source, compiled)
  }
  return compiled
}
export function isProgram(source) {
  try {
    initialProgram(source)
    return true
  } catch {
    return false
  }
}
function freeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const part of Object.values(value)) freeze(part)
    Object.freeze(value)
  }
  return value
}

// A read-only projection is free to change between speech events. The
// query planner emits its typed row schema in the state initializer.
export function writeKey(source, exact = false) {
  return source
    .split('\n')
    .filter(
      (line) =>
        (/^(?:fn|state|text|paragraph|date|time|slider|choice|check|button|list|grid|draw) /.test(
          line
        ) &&
          !/ => entries = \[\]$/.test(line)) ||
        (exact && line.startsWith('num '))
    )
    .join('\n')
}

export function createMachine(source) {
  return build(source)
}
function build(source, prior) {
  const { model, initial } = initialProgram(source)
  let data = model.start,
    view = initial
  let history = []
  function publish(next, save = true) {
    const result = freeze(evaluate(next, model))
    if (save) {
      history.push(data)
      if (history.length > 30) history.shift()
    }
    data = next
    view = result
    return true
  }
  if (prior?.sameTurn ? prior.continuing : prior?.model.title === model.title) {
    const move = (store) => {
      const next = new Map(model.start)
      for (const [name, field] of model.inputs) {
        if (field.key === prior.model.inputs.get(name)?.key) next.set(name, store.get(name))
      }
      return next
    }
    // If an edit would make current values unusable, reject the migration.
    // The caller can choose an explicit reset to the new initial values.
    publish(move(prior.data), false)
    if (
      [...model.inputs].every(([name, f]) => f.key === prior.model.inputs.get(name)?.key) &&
      model.inputs.size === prior.model.inputs.size
    ) {
      // New derived expressions may reject values that were once valid.
      // An invalid undo entry must never strand all earlier undo entries.
      history = prior.history.filter((old) => {
        try {
          evaluate(old, model)
          return true
        } catch {
          return false
        }
      })
    }
  }
  return Object.freeze({
    get title() {
      return model.title
    },
    get view() {
      return view
    },
    get canUndo() {
      return history.length > 0
    },
    read(name) {
      assert(model.names.has(name))
      const vm = context(data, model)
      return freeze(checked(vm.get(name), vm))
    },
    set(name, value) {
      const field = model.inputs.get(name)
      assert(
        field && field.kind !== 'state' && ['boolean', 'number', 'string'].includes(typeof value)
      )
      if (value === data.get(name)) return true
      return publish(new Map(data).set(name, value))
    },
    press(control, index = 0, y = 0) {
      const id =
        typeof control === 'string'
          ? view.findIndex((v) => v.interactive && v.label === control)
          : control
      assert(Number.isInteger(id))
      const v = view[id]
      assert(v?.interactive)
      if (v.enabled === false) return false
      let local
      if (v.kind === 'draw') {
        assert(numeric(index) >= 0 && index <= 100 && numeric(y) >= 0 && y <= 100)
        local = { px: index, py: y }
      } else if (v.kind !== 'button') {
        assert(Number.isInteger(index) && index >= 0 && index < v.value.length)
        const n = v.cols ?? 1
        local = { i: index, it: v.value[index], row: Math.floor(index / n), col: index % n }
      }
      const next = new Map(data)
      const vm = context(next, model)
      for (const { run, name, op } of model.views[id].action) {
        const value = run(vm, local)
        next.set(name, checked(op === '=' ? value : binary(op[0], next.get(name), value), vm))
        vm.invalidate()
      }
      return publish(next)
    },
    undo() {
      if (!history.length) return false
      publish(history.at(-1), false)
      history.pop()
      return true
    },
    reset() {
      return publish(model.start)
    },
    // Fork a valid program, carrying values only across identical declarations.
    // Never mutate or evict the originating machine while a preview is active.
    fork(nextSource, { sameTurn = false } = {}) {
      // Recognizers revise a provisional title while the user is already
      // typing. Never migrate across different event or record schemas.
      // An extra numeric input can supply a late deadline. Keep old
      // declarations only if the entire prior set is still present.
      const numericNames = (s) => new Set([...s.matchAll(/^num (\S+) = /gm)].map((m) => m[1]))
      const nextNames = sameTurn && numericNames(nextSource)
      const continuing =
        sameTurn &&
        writeKey(source) === writeKey(nextSource) &&
        [...numericNames(source)].every((n) => nextNames.has(n))
      return build(nextSource, { model, data, history, continuing, sameTurn })
    },
  })
}
