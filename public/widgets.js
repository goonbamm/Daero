import { writeKey } from './program.js'
import { programView } from './program-view.js'
import { observationBody } from './question-review.js'
import { icon } from './icons.js'
import { valid, proposalFor } from './schema.js'
import { parseFormula } from './formula.js'

export function el(tag, cls, text) {
  const node = document.createElement(tag)
  if (cls) node.className = cls
  if (text != null) node.textContent = text
  return node
}

export function button(name, label, click, cls = '', compact = false) {
  const b = el('button', cls)
  if (name) b.append(icon(name))
  if (compact) b.setAttribute('aria-label', label)
  else b.append(label)
  b.title = label
  b.type = 'button'
  b.onclick = click
  return b
}

function input(name, type = 'text', max = 80) {
  const field = el('input')
  field.type = type
  field.placeholder = name
  field.setAttribute('aria-label', name)
  field.required = true
  if (type === 'number') {
    field.step = 'any'
    field.min = -max
    field.max = max
  } else field.maxLength = max
  return field
}

function timer(node, spec, ko) {
  let mode = 'seconds',
    left = spec[mode] * 1000,
    until = 0
  const wrap = el('div', 'clock')
  const switcher = el('div', 'modes')
  const focus = button('focus', ko ? '집중' : 'Focus', () => change('seconds'))
  const rest = button('coffee', ko ? '휴식' : 'Break', () => change('rest'))
  const digits = el('div', 'digits')
  digits.setAttribute('role', 'timer')
  const actions = el('div', 'controls')
  const start = button(null, '시작', toggle, 'primary')
  const reset = button(
    'reset',
    ko ? '타이머 초기화' : 'Reset timer',
    () => change(mode, true),
    'round',
    true
  )
  actions.append(start, reset)
  switcher.append(focus, rest)
  wrap.append(switcher, digits, actions)
  node.append(wrap)
  function change(next, force = false) {
    if (!force && next === mode) return
    mode = next
    until = 0
    left = spec[mode] * 1000
    draw()
  }
  function toggle() {
    if (until) {
      left = Math.max(0, until - Date.now())
      until = 0
    } else until = Date.now() + (left || spec[mode] * 1000)
    draw()
  }
  function draw() {
    focus.setAttribute('aria-pressed', mode === 'seconds')
    rest.setAttribute('aria-pressed', mode === 'rest')
    const labels = ko
      ? ['시작', '일시정지', '다시 시작', '계속']
      : ['Start', 'Pause', 'Restart', 'Resume']
    const label = labels[until ? 1 : left === 0 ? 2 : left < spec[mode] * 1000 ? 3 : 0]
    start.replaceChildren(icon(until ? 'pause' : 'play'), label)
    start.title = label
    tick()
  }
  function tick() {
    if (until) {
      left = Math.max(0, until - Date.now())
      if (!left) {
        until = 0
        draw()
        return
      }
    }
    const seconds = Math.ceil(left / 1000)
    const value = [Math.floor(seconds / 60), seconds % 60]
      .map((n) => String(n).padStart(2, '0'))
      .join(':')
    if (digits.textContent !== value) digits.textContent = value
  }
  draw()
  return { tick }
}

function counter(node, spec, ko) {
  let n = 0
  const text = el('strong'),
    bar = el('progress')
  bar.setAttribute('aria-label', ko ? '목표 달성도' : 'Progress')
  text.setAttribute('aria-live', 'polite')
  function draw() {
    bar.max = spec.goal
    bar.value = n
    text.textContent = n + ' / ' + spec.goal + (n >= spec.goal ? '  ✓' : '')
  }
  const actions = el('div', 'controls')
  actions.append(
    button(
      'minus',
      ko ? '줄이기' : 'Subtract one',
      () => {
        n = Math.max(0, n - 1)
        draw()
      },
      'round',
      true
    ),
    button(
      'plus',
      ko ? '하나 더' : 'Add one',
      () => {
        n++
        draw()
      },
      'primary'
    ),
    button(
      'reset',
      ko ? '카운터 초기화' : 'Reset count',
      () => {
        n = 0
        draw()
      },
      'round',
      true
    )
  )
  node.append(text, bar, actions)
  draw()
  return {
    update(next) {
      spec = next
      draw()
    },
  }
}

function split(node, spec, ko) {
  const edits = { amount: new Map(), people: new Map() }
  const amount = input(ko ? '총액' : 'Amount', 'number', 999999999),
    people = input(ko ? '인원' : 'People', 'number', 99)
  const linked = typeof spec.amount === 'object'
  amount.readOnly = linked
  amount.min = 0
  people.min = 1
  amount.step = people.step = 1
  const row = el('div', 'row')
  for (const [key, label, field] of [
    [
      'amount',
      linked
        ? spec.amount.sum + (ko ? ' 합계 (원)' : ' sum (KRW)')
        : ko
          ? '총액 (원)'
          : 'Total (KRW)',
      amount,
    ],
    ['people', ko ? '인원 (명)' : 'People', people],
  ]) {
    const l = el('label', null, label)
    l.append(field)
    row.append(l)
    field.oninput = () => {
      // Keep manual edits separate from speculative parameter changes.
      edits[key].set(spec[key], field.value)
      if (edits[key].size > 40) edits[key].delete(edits[key].keys().next().value)
      draw()
    }
  }
  const total = el('strong'),
    detail = el('p')
  node.append(row, total, detail)
  function draw() {
    const a = amount.valueAsNumber,
      p = people.valueAsNumber
    if (!Number.isInteger(a) || a < 0 || a > 999999999 || !people.validity.valid) {
      total.textContent = ''
      if (linked && people.validity.valid) {
        detail.textContent = ko
          ? '연결한 금액의 합계는 0~999,999,999원 사이 정수여야 해요.'
          : 'The linked sum must be a whole KRW value between 0 and 999,999,999.'
        return
      }
      detail.textContent = ko
        ? '총액과 인원(1~99명)을 정수로 입력하세요.'
        : 'Enter whole numbers and 1–99 people.'
      return
    }
    const each = Math.floor(a / p)
    total.textContent = ko
      ? '1인당 ' + each.toLocaleString('ko-KR') + '원'
      : '₩' + each.toLocaleString('en-US') + ' per person'
    detail.textContent = ko
      ? a % p
        ? (a % p) + '명은 1원씩 더 내면 딱 맞아요.'
        : p + '명이 똑같이 나눌 수 있어요.'
      : a % p
        ? 'Add ₩1 to ' + (a % p) + ' share(s).'
        : 'Split evenly between ' + p + '.'
  }
  function update(next, prev) {
    spec = next
    if (!linked && next.amount !== prev?.amount)
      amount.value = edits.amount.get(next.amount) ?? next.amount
    if (next.people !== prev?.people) people.value = edits.people.get(next.people) ?? next.people
    draw()
  }
  update(spec)
  function setTotal(n) {
    amount.value = String(n)
    draw()
  }
  return { update, setTotal }
}

function checklist(node, spec, ko) {
  const form = el('form', 'row'),
    field = input(ko ? '할 일 입력' : 'New task')
  const submit = button('plus', ko ? '추가' : 'Add', null, 'primary')
  submit.type = 'submit'
  form.append(field, submit)
  const list = el('div', 'list')
  node.append(form, list)
  const manual = new Set(),
    checked = new Set(),
    removed = new Set()
  function draw() {
    list.replaceChildren()
    for (const name of new Set([...spec.items, ...manual])) {
      if (removed.has(name)) continue
      const row = el('div', 'entry')
      const label = el('label')
      const box = el('input')
      box.type = 'checkbox'
      box.checked = checked.has(name)
      box.onchange = () => (box.checked ? checked.add(name) : checked.delete(name))
      label.append(box, el('span', null, name))
      row.append(
        label,
        button(
          'x',
          ko ? name + ' 삭제' : 'Remove ' + name,
          () => {
            manual.delete(name)
            checked.delete(name)
            removed.add(name)
            draw()
          },
          '',
          true
        )
      )
      list.append(row)
    }
  }
  form.onsubmit = (e) => {
    e.preventDefault()
    const name = field.value.trim()
    if (!name) return
    manual.add(name)
    removed.delete(name)
    field.value = ''
    draw()
    field.focus()
  }
  draw()
  return {
    update(next) {
      spec = next
      draw()
    },
  }
}

function notes(node, spec, ko) {
  const area = el('textarea')
  area.placeholder = ko ? '여기에 메모를 남겨 보세요.' : 'Write a note…'
  area.setAttribute('aria-label', ko ? '메모' : 'Note')
  node.append(area)
  return {}
}

function tracker(node, spec, ko, onRowsChanged) {
  const form = el('form', 'row'),
    totals = el('p'),
    list = el('div', 'list')
  const fields = spec.fields.map((f) => {
    const l = el('label', null, f.label + (f.unit ? ' (' + f.unit + ')' : ''))
    const control = input(f.label, f.kind, f.kind === 'number' ? 1e12 : 120)
    l.append(control)
    form.append(l)
    return control
  })
  const submit = button('plus', ko ? '기록' : 'Save', null, 'primary')
  submit.type = 'submit'
  form.append(submit)
  node.append(form, totals, list)
  const rows = new Set()
  const sums = new Map()
  function draw() {
    list.replaceChildren()
    totals.textContent = [
      rows.size + (ko ? '건' : ' entries'),
      ...spec.fields
        .map((f, i) => {
          if (f.kind !== 'number') return ''
          const sum = [...rows].reduce((acc, r) => acc + Number(r[i]), 0)
          sums.set(f.label, sum)
          return (
            f.label +
            (ko ? ' 합계 ' : ' total ') +
            sum.toLocaleString(ko ? 'ko-KR' : 'en-US', { maximumFractionDigits: 8 }) +
            (f.unit || '')
          )
        })
        .filter(Boolean),
    ].join(' · ')
    for (const values of rows) {
      const row = el('div', 'entry')
      values.forEach((value, i) =>
        row.append(el('span', null, value + (spec.fields[i].unit || '')))
      )
      row.append(
        button(
          'x',
          ko ? '기록 삭제' : 'Delete entry',
          () => {
            rows.delete(values)
            draw()
          },
          '',
          true
        )
      )
      list.append(row)
    }
    onRowsChanged()
  }
  form.onsubmit = (e) => {
    e.preventDefault()
    const values = fields.map((f) => f.value.trim())
    if (!values.every(Boolean)) return
    rows.add(values)
    form.reset()
    draw()
    fields[0].focus()
  }
  draw()
  return { sums }
}

function calculator(node, spec, ko) {
  const { fields, evaluate } = parseFormula(spec.formula)
  const row = el('div', 'row')
  const result = el('output')
  const reset = button(
    'reset',
    ko ? '값 초기화' : 'Reset values',
    () => {
      fields.forEach((f, i) => {
        inputs[i].value = f.value
      })
      draw()
    },
    'round',
    true
  )
  const inputs = fields.map((f) => {
    const label = el('label', null, f.label + (f.unit ? ' (' + f.unit + ')' : ''))
    const control = input(f.label, 'number', 1e10)
    control.value = f.value
    control.oninput = draw
    label.append(control)
    row.append(label)
    return control
  })
  const summary = el('div', 'summary')
  summary.append(result, reset)
  node.append(el('p', 'equation', spec.formula), row, summary)
  function draw() {
    const amount = evaluate(inputs.map((c) => c.valueAsNumber))
    result.textContent =
      amount === null
        ? ko
          ? '입력값을 확인하세요'
          : 'Check the inputs'
        : (ko ? '결과  ' : 'Result  ') +
          amount.toLocaleString(ko ? 'ko-KR' : 'en-US', { maximumFractionDigits: 8 })
  }
  draw()
  return {}
}

const kinds = { timer, split, notes, checklist, counter, tracker, calculator }
const korean = {
  split: '더치페이',
  notes: '메모장',
  checklist: '체크리스트',
  counter: '목표 카운터',
}
const english = {
  split: 'Split a bill',
  notes: 'Notepad',
  checklist: 'Checklist',
  counter: 'Counter',
}

function identity(spec) {
  const { type } = spec
  if (type === 'program') return 'program:' + spec.source
  if (type === 'split' && typeof spec.amount === 'object')
    return JSON.stringify([type, spec.amount.sum])
  if (type === 'timer') return [type, spec.seconds, spec.rest].join(':')
  if (type === 'tracker')
    return JSON.stringify([type, spec.title, spec.fields.map((f) => [f.label, f.kind, f.unit])])
  if (type === 'calculator') return JSON.stringify([type, spec.title, spec.formula])
  return type
}

// Transient app revisions cannot evict the last committed configuration.
// You can also use this view directly without the planner.
export function createRenderer(surface, { language } = {}) {
  const pool = new Map()
  const provisional = new Set()
  const ko = (language || surface.closest('[lang]')?.lang || 'en').startsWith('ko')
  const names = ko ? korean : english
  let active = [],
    lastCommittedProgram,
    interval,
    destroyed = false
  const root = el('div', 'genlet')
  root.lang = ko ? 'ko' : 'en'
  surface.replaceChildren(root)

  function refreshBindings() {
    const recipient = active.find((w) => w.spec.type === 'split')
    if (typeof recipient?.spec.amount !== 'object') return
    const source = active.find((w) => w.spec.type === 'tracker')
    recipient.setTotal(source.sums.get(recipient.spec.amount.sum))
  }
  // A hypothesis can disappear between two matching revisions. Within that
  // one turn, remember up to four edited drafts. For generated comparisons
  // the two projections of the exact same observations share one draft.
  // Grouped v0.6 statements also include the aggregation in their key.
  // For typed outlines a query-only change can safely retain the raw rows.
  function draftKey(program, proposal) {
    if (proposal.outline) return 'outline:' + writeKey(program.source, true)
    if (proposal.features?.includes('groupBy')) return observationBody(program.source)
    return program.source.slice(program.source.indexOf('\n'))
  }
  const branches = new Map()
  // Some inferred calculators use the same field names in unrelated
  // questions. Share an identity during one request, keep the original
  // identity on cancellation/history, and never put request text in the key.
  const owners = new WeakMap()
  let serial = 0,
    draftOwner
  function ownerOf(items, turn) {
    const proposal = proposalFor(items)
    if (!proposal?.isolated) return 0
    const identity = proposal.ownerToken ?? proposal
    if (!owners.has(identity)) {
      if (!turn || draftOwner?.turn !== turn.id) draftOwner = { turn: turn?.id, owner: ++serial }
      owners.set(identity, draftOwner.owner)
    }
    return owners.get(identity)
  }
  const scoped = (spec, owner) => (owner ? owner + ':' + identity(spec) : identity(spec))
  let activeTurn
  function render(specs, committed = specs, { sameTurn = false, turn } = {}) {
    if (destroyed) throw new Error('Renderer disposed')
    if (!valid(specs) || !valid(committed)) throw new TypeError('Invalid app definition')
    if (!turn || turn.id !== activeTurn || turn.phase === 'cancelled') branches.clear()
    const owner = ownerOf(specs, turn)
    // A committed item may be the initial snapshot, before any preview.
    const savedOwner = ownerOf(committed, committed === specs ? turn : undefined)
    const before = active.find((w) => w.machine)
    if (
      turn &&
      turn.id === activeTurn &&
      before?.branch &&
      (turn.phase === 'waiting' || turn.phase === 'preview' || turn.phase === 'committed')
    ) {
      branches.delete(before.branch)
      if (before.machine.canUndo) branches.set(before.branch, before.machine)
      if (branches.size > 4) branches.delete(branches.keys().next().value)
    }
    activeTurn = turn?.id
    // Streaming a new view must not steal the caret from an existing field.
    // Only restore focus for an extension of this exact prefix. Never move
    // focus from the request bar, a dialog, or a different application.
    const focus = surface.ownerDocument.activeElement
    const reading =
      focus &&
      active.find(
        (w) =>
          w.machine &&
          w.node.contains(focus) &&
          focus.matches('.pg-input :is(input,select,textarea)')
      )
    const caret =
      reading && focus.selectionStart != null
        ? [focus.selectionStart, focus.selectionEnd, focus.selectionDirection]
        : null
    active = specs.map((spec) => {
      const t = spec.type
      const key = scoped(spec, owner)
      let w = pool.get(key)
      // A new edit may revisit a prefix seen before. Carry forward the
      // latest values, but never mutate a snapshot needed for cancellation.
      let previous = t === 'program' ? active.find((p) => p.machine) : null
      // A clarification or a revised transcript can temporarily display
      // another title. Resume the last committed machine when its edit
      // arrives. Only the program's own fork can migrate compatible fields.
      if (t === 'program' && lastCommittedProgram && !sameTurn) {
        const base = pool.get(lastCommittedProgram)
        if (
          base &&
          previous?.machine.title !== base.machine.title &&
          spec.source.split('\n', 1)[0] === base.spec.source.split('\n', 1)[0]
        )
          previous = base
      }
      if (previous && owner !== previous.owner && (owner || previous.owner)) previous = null
      if (
        w &&
        previous &&
        previous !== w &&
        key !== lastCommittedProgram &&
        (sameTurn || previous.machine.title === w.machine.title)
      )
        w = null
      const branch =
        t === 'program' && turn && proposalFor(specs) && key !== lastCommittedProgram
          ? draftKey(spec, proposalFor(specs))
          : null
      const resume = branch && branches.get(branch)
      if (resume && resume !== w?.machine) w = null
      if (!w) {
        if (t === 'program' && proposalFor(specs) && !pool.has(key)) provisional.add(key)
        const node = el('article', 'widget ' + t)
        if (t !== 'timer' && t !== 'program') {
          const title = el('h2')
          title.append(icon(t === 'split' ? 'coins' : t), spec.title || names[t])
          node.append(title)
        }
        if (t === 'program') {
          w = {
            node,
            ...programView(
              node,
              spec,
              ko,
              resume || previous?.machine,
              sameTurn || !!resume,
              proposalFor(specs)
            ),
          }
        } else w = { node, ...kinds[t](node, spec, ko, refreshBindings) }
      } else if (JSON.stringify(spec) !== JSON.stringify(w.spec)) w.update?.(spec, w.spec)
      w.branch = turn?.phase === 'preview' ? branch : null
      w.owner = owner
      w.spec = spec
      pool.delete(key)
      pool.set(key, w)
      return w
    })
    if (turn?.phase !== 'preview' && turn?.phase !== 'waiting') {
      branches.clear()
      activeTurn = undefined
    }
    const base = committed.find((s) => s.type === 'program')
    lastCommittedProgram = base && scoped(base, savedOwner)
    // A cancelled hypothesis may be the first words of a later request.
    // Preserve actual commits in the pool, discard transient user edits.
    if (
      !specs.some((spec) => spec.type === 'program' && scoped(spec, owner) !== lastCommittedProgram)
    ) {
      for (const key of provisional) if (key !== lastCommittedProgram) pool.delete(key)
      provisional.clear()
    }
    if (pool.size > 40) {
      const keep = new Set([
        ...specs.map((s) => scoped(s, owner)),
        ...committed.map((s) => scoped(s, savedOwner)),
      ])
      for (const key of pool.keys()) {
        if (pool.size <= 40) break
        if (!keep.has(key)) {
          pool.delete(key)
          provisional.delete(key)
        }
      }
    }
    for (const child of [...root.children])
      if (!active.some((w) => w.node === child)) child.remove()
    active.forEach(({ node, tick }, i) => {
      if (root.children[i] !== node) root.insertBefore(node, root.children[i] || null)
      tick?.()
    })
    if (reading && !focus.isConnected) {
      const next = active.find(
        (w) => w.machine && (sameTurn || w.spec.source.startsWith(reading.spec.source + '\n'))
      )
      if (next) {
        const box = [...next.node.querySelectorAll('.pg-input :is(input,select,textarea)')].find(
          (v) => v.type === focus.type && v.dataset.variable === focus.dataset.variable
        )
        box?.focus({ preventScroll: true })
        if (caret && box?.value === focus.value) box.setSelectionRange(...caret)
      }
    }
    refreshBindings()
    const timed = active.some((w) => w.tick)
    if (timed && !interval) interval = setInterval(() => active.forEach((w) => w.tick?.()), 200)
    if (!timed && interval) {
      clearInterval(interval)
      interval = null
    }
  }

  function destroy() {
    clearInterval(interval)
    destroyed = true
    active = []
    pool.clear()
    branches.clear()
    root.remove()
  }
  // A recognizer may suggest an alternative while an edited provisional
  // branch is briefly hidden. A label preference must not discard it.
  function hasEditedDraft() {
    return branches.size > 0 || active.some((w) => w.branch && w.machine?.canUndo)
  }
  return { render, destroy, hasEditedDraft }
}
