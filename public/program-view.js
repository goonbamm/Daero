import { createMachine } from './program.js'
import { icon } from './icons.js'
import { landscape } from './landscape.js'

// This is the only boundary between programs and the DOM. The interpreter
// returns data. It cannot supply HTML, tag names, styles, URLs or listeners.
const ns = 'http://www.w3.org/2000/svg'
const shapeFields = {
  dot: ['circle', 'cx', 'cy', 'r'],
  line: ['line', 'x1', 'y1', 'x2', 'y2'],
  box: ['rect', 'x', 'y', 'width', 'height'],
  text: ['text', 'x', 'y'],
}
const ink = {
  blue: '#3659ED',
  teal: '#007E70',
  red: '#D33C47',
  gold: '#E7A72A',
  pink: '#D94487',
  green: '#15834B',
  purple: '#7646CC',
  gray: '#ADB6CA',
  white: '#FFFFFF',
  black: '#20263D',
  orange: '#DE680A',
}
function draw(svg, shapes) {
  const nodes = shapes.map(([kind, ...args]) => {
    const [tag, ...fields] = shapeFields[kind]
    const node = document.createElementNS(ns, tag)
    for (const [i, name] of fields.entries()) {
      const value = ['r', 'height', 'width'].includes(name) ? Math.max(0, args[i]) : args[i]
      node.setAttribute(name, value)
    }
    const color = args.at(-1).toLowerCase()
    node.setAttribute(kind === 'line' ? 'stroke' : 'fill', ink[color] ?? color)
    if (kind === 'text') {
      node.textContent = args[2]
      node.setAttribute('font-size', '5')
    }
    return node
  })
  svg.replaceChildren(...nodes)
}

const formats = new Map()
// Preserve identifiers in the program, show readable names on the surface.
// Spoken and visible labels are identical, including for assistive technology.
const labels = new Map([
  ['남은일수', '남은 일수'],
  ['남은주', '남은 주 수'],
  ['남은개월', '남은 개월 수'],
  ['최소보유량', '최소 보유량'],
  ['그룹수', '그룹 수'],
  ['최소판매수량', '최소 판매 수량'],
  ['개당이익', '개당 이익'],
  ['기존비용', '기존 비용'],
  ['변경비용', '변경 후 비용'],
  ['단위가격', '단위 가격'],
  ['기존재료량', '기존 재료량'],
  ['기존인분', '기존 인분'],
  ['목표인분', '목표 인분'],
  ['한명당', '한 명당'],
  ['필요한양', '필요한 양'],
  ['필요수량', '필요 수량'],
  ['할인후금액', '할인 후 금액'],
  ['연료단가', '연료 단가'],
  ['소비전력W', '소비 전력 (W)'],
  ['높이차', '높이 차'],
])
export function readable(label) {
  return label
    .split('_')
    .map((t) => labels.get(t) ?? t.replace(/([a-z])([A-Z])/g, '$1 $2'))
    .join(' ')
}

function headline(title) {
  return title
    .replace(/^\d+(?:일|주|개월) (?:안에|동안) /, '')
    .replace(
      /(?:살|구할) 돈 \d+(?:[,.]\d+)?[십백천만]*\s*원[을를]? (?:모으고 싶어|저축할래)요?$/,
      '구입 자금'
    )
    .replace(/(?<=.{6}) (?:하고 싶어|궁금해|하고 싶다|알고 싶어|보고 싶어)요?$/u, '')
    .replaceAll('_', ' ')
}
// The display hierarchy depends on what the program does. It is the same
// in a saved file, where the original request and planner are absent.
function symbol(view) {
  const kinds = new Set(view.map((v) => v.kind))
  if (kinds.has('meter')) return 'target'
  if (kinds.has('chart')) return 'graph'
  if (kinds.has('grid')) return 'grid'
  if (kinds.has('draw')) return 'spark'
  if (kinds.has('table')) return 'rows'
  if (kinds.has('list')) return 'notes'
  return kinds.has('num') ? 'calculator' : 'program'
}

// Separate controls from their consequences only when the source order
// permits it. Keep keyboard order, list indices and all live nodes intact.
function arrange(node, groups) {
  const isResult = (g) => ['outputs', 'table', 'list', 'chart'].includes(g.kind)
  const first = groups.findIndex(isResult)
  if (
    first <= 0 ||
    groups.slice(first).some((g) => ['inputs', 'actions', 'grid', 'draw'].includes(g.kind))
  )
    return
  const form = groups.slice(0, first)
  if (!form.some((g) => g.kind === 'inputs')) return
  let split = first
  const action = form.map((g) => g.kind).lastIndexOf('actions')
  // A filter form follows the record action and belongs with its result.
  if (action >= 0) {
    const next = form.findIndex((g, i) => i > action && ['section', 'inputs'].includes(g.kind))
    if (next >= 0) split = next
  }
  let end = groups.length
  const history = groups.findIndex((g) => g.kind === 'list')
  if (history > first && groups.slice(history).every((g) => g.kind === 'list')) {
    end = groups[history - 1].kind === 'section' ? history - 1 : history
  }
  const pane = (name, entries) => {
    const box = document.createElement('div')
    box.className = name
    box.append(...entries.map((g) => g.element))
    return box
  }
  const panes = document.createElement('div')
  panes.className = 'pg-panes'
  panes.append(
    pane('pg-form', groups.slice(0, split)),
    pane('pg-results', groups.slice(split, end))
  )
  node.append(panes)
  if (end < groups.length) node.append(pane('pg-history', groups.slice(end)))
}

function actionStyle(button, label) {
  // Built-in actions get stable visual roles. Unknown labels are left
  // intact and keep the default action style, regardless of language.
  if (/^(?:선택한 기록 삭제|삭제|제거|Remove|Delete)$/i.test(label)) {
    button.classList.add('pg-destructive')
    button.prepend(icon('remove'))
  } else if (/^(?:수정 취소|취소|Cancel)$/i.test(label)) {
    button.classList.add('pg-secondary')
    button.prepend(icon('x'))
  } else if (/^(?:저장|수정 저장|Save)$/i.test(label)) button.prepend(icon('check'))
  else if (/(?:추가|기록|저축|^Add|^Record|^Deposit)$/i.test(label)) button.prepend(icon('plus'))
}

export function programView(node, spec, ko, previous, sameTurn = false, proposal) {
  let machine,
    resetForEdit = false
  try {
    machine = previous?.fork(spec.source, { sameTurn }) ?? createMachine(spec.source)
  } catch {
    machine = createMachine(spec.source)
    resetForEdit = true
  }
  const language = ko ? 'ko-KR' : 'en-US'
  if (!formats.has(language))
    formats.set(language, new Intl.NumberFormat(language, { maximumFractionDigits: 8 }))
  const fmt = formats.get(language)
  function display(v) {
    if (Array.isArray(v)) return v.map(display).join(' · ')
    if (typeof v === 'number') return fmt.format(v)
    if (typeof v === 'boolean') return v ? (ko ? '예' : 'Yes') : ko ? '아니요' : 'No'
    return v
  }
  function el(tag, cls, text) {
    const n = document.createElement(tag)
    if (cls) n.className = cls
    if (text != null) n.textContent = text
    if (tag === 'button') n.type = 'button'
    return n
  }
  const issue = el('p', 'pg-error')
  issue.setAttribute('role', 'status')
  issue.hidden = true
  const head = el('div', 'pg-heading')
  const heading = el(
    'h2',
    '',
    proposal?.caption ?? (proposal ? headline(machine.title) : machine.title)
  )
  const undo = el('button', 'pg-back', ko ? '실행 취소' : 'Undo')
  const reset = el('button', 'pg-back', ko ? '초기화' : 'Reset')
  const emblem = symbol(machine.view)
  if (emblem === 'target') {
    head.classList.add('pg-summit')
    head.append(landscape(/자전거|\b(?:bike|bicycle|cycling)\b/i.test(machine.title)))
  } else heading.prepend(icon(emblem))
  for (const [button, name] of [
    [undo, 'undo'],
    [reset, 'reset'],
  ]) {
    button.title = button.textContent
    button.setAttribute('aria-label', button.title)
    button.replaceChildren(icon(name), el('span', '', button.title))
  }
  head.append(heading, undo, reset)
  node.append(head, issue)
  const refresh = []
  function change(action, input) {
    try {
      action()
      issue.hidden = true
      input?.removeAttribute('aria-invalid')
      undo.disabled = !machine.canUndo
      for (const update of refresh) update(input)
    } catch {
      input?.setAttribute('aria-invalid', 'true')
      issue.textContent = ko
        ? '값 또는 계산 범위를 확인하세요. 마지막 결과를 유지합니다.'
        : 'Check the value or calculation limits. The last result is unchanged.'
      issue.hidden = false
    }
  }
  undo.onclick = () => change(machine.undo)
  reset.onclick = () => change(machine.reset)

  function field(v, container) {
    const label = el('label', 'pg-input')
    const caption = readable(v.label)
    const title = el('span', '', caption)
    // Keep the original accessible name, with units distinguished visually.
    const unit =
      v.kind === 'num' &&
      caption.match(/ (원|분|kg|km|cm|시간|일|개|명|장|잔|달러|초|회|점|권|mL|g|h)$/)
    if (unit) {
      title.textContent = caption.slice(0, -unit[0].length)
      title.append(el('small', 'pg-unit', unit[0]))
    }
    const badge = proposal?.examples.includes(v.label)
      ? el('small', 'pg-example', ko ? '예시' : 'Example')
      : null
    const box = el(v.kind === 'choice' ? 'select' : v.multiline ? 'textarea' : 'input')
    if (v.multiline) {
      box.rows = 4
      label.classList.add('pg-prose')
    }
    if (proposal?.outline && v.kind === 'text') {
      const fields = proposal.outline.split(' | ', 1)[0].split(' ')
      const mark = v.format === 'date' ? '@' : v.format === 'time' ? '~' : ''
      if (fields.includes(v.label + mark + '?')) {
        const hint = ko ? '선택 사항' : 'Optional'
        if (v.format) {
          title.append(el('small', 'pg-example', hint))
          box.setAttribute('aria-description', hint)
        } else box.placeholder = hint
      }
    }
    box.setAttribute('aria-label', caption)
    box.dataset.variable = v.label
    if (v.kind === 'choice') {
      for (const value of v.options) box.append(el('option', '', value))
    } else {
      if (!v.multiline)
        box.type =
          v.format ?? { num: 'number', text: 'text', slider: 'range', check: 'checkbox' }[v.kind]
      if (v.kind === 'text') box.maxLength = 512
      if (v.kind === 'num') box.step = 'any'
      if (v.kind === 'slider') Object.assign(box, { min: v.lo, max: v.hi, step: v.step })
    }
    const update = (focused) => {
      const value = machine.view[v.id].value
      if (v.kind === 'slider') title.textContent = caption + ' · ' + display(value)
      if (badge) badge.hidden = value !== v.value
      if (box === focused) return
      if (v.kind === 'check') box.checked = value
      else if (box.value !== String(value)) box.value = value
      box.removeAttribute('aria-invalid')
    }
    box.oninput = () => {
      const next =
        v.kind === 'check'
          ? box.checked
          : ['slider', 'num'].includes(v.kind)
            ? box.valueAsNumber
            : box.value
      change(() => machine.set(v.label, next), box)
    }
    box.onblur = () => {
      if (box.hasAttribute('aria-invalid')) update()
    }
    if (badge) title.append(badge)
    label.append(title, box)
    if (v.format === 'date') {
      // Only a user gesture reads today's local date. Exports stay deterministic.
      const wrap = el('div', 'pg-day')
      const today = el('button', 'pg-today', ko ? '오늘' : 'Today')
      today.setAttribute('aria-label', caption + (ko ? ' 오늘로 설정' : ' set to today'))
      today.onclick = () => {
        const now = new Date()
        const pad = (n) => String(n).padStart(2, '0')
        const iso = [now.getFullYear(), pad(now.getMonth() + 1), pad(now.getDate())].join('-')
        change(() => machine.set(v.label, iso))
      }
      wrap.append(label, today)
      container.append(wrap)
    } else container.append(label)
    return update
  }

  const groups = []
  let group, last
  for (const v of machine.view) {
    const { kind, id, label } = v
    const part = () => machine.view[id]
    const layout = {
      num: 'inputs',
      text: 'inputs',
      check: 'inputs',
      choice: 'inputs',
      slider: 'inputs',
      button: 'actions',
      show: 'outputs',
      meter: 'outputs',
    }[kind]
    if (!layout || layout !== last) {
      group = el('div', 'pg-' + (layout || 'block'))
      groups.push({ kind: layout || kind, element: group })
      node.append(group)
    }
    last = layout
    if (layout === 'inputs') refresh.push(field(v, group))
    else if (kind === 'section') {
      // A hint between fields and their buttons also works in exported
      // programs, where there is no proposal metadata.
      const isNote =
        (groups.at(-2)?.kind === 'inputs' && machine.view[id + 1]?.kind === 'button') ||
        proposal?.outline?.split(' | ').includes('note ' + label)
      const title = isNote ? el('p', 'pg-note', label) : el('h3', 'pg-section', label)
      if (isNote) title.prepend(icon('info'))
      group.append(title)
    } else if (kind === 'button') {
      const b = el('button', 'primary', label)
      actionStyle(b, label)
      group.append(b)
      b.onclick = () => change(() => machine.press(id))
      refresh.push(() => {
        b.disabled = part().enabled === false
      })
    } else if (kind === 'show' || kind === 'meter') {
      const card = el('div', 'pg-value')
      const out = el('output')
      const caption = readable(label)
      out.setAttribute('aria-label', caption)
      card.append(el('span', '', caption), out)
      const bar = el('progress')
      if (kind === 'meter') {
        card.classList.add('pg-meter')
        bar.max = 1
        bar.setAttribute('aria-label', caption)
        card.append(bar)
      }
      group.append(card)
      refresh.push(() => {
        const value = part().value
        if (kind === 'meter') {
          out.value = display(Math.round(value * 1000) / 10) + '%'
          bar.value = value
        } else out.value = display(value)
      })
    } else if (kind === 'alert') {
      const block = group
      const notice = el('p', 'pg-alert')
      notice.setAttribute('role', 'status')
      group.append(notice)
      refresh.push(() => {
        notice.hidden = block.hidden = !part().enabled
        notice.textContent = notice.hidden ? '' : display(part().value)
      })
    } else if (kind === 'table') {
      const box = el('div', 'pg-scroll')
      box.tabIndex = 0
      box.setAttribute('role', 'region')
      box.setAttribute('aria-label', label)
      const table = el('table', 'pg-table')
      const header = table.createTHead().insertRow()
      table.createCaption().textContent = label
      for (const name of v.headers) {
        const th = el('th', '', name)
        th.scope = 'col'
        header.append(th)
      }
      const body = table.createTBody()
      box.append(table)
      group.append(box)
      let previousRows
      refresh.push(() => {
        const rows = part().value
        if (rows === previousRows) return
        previousRows = rows
        for (let i = 0; i < header.cells.length; i++)
          header.cells[i].classList.toggle('pg-number-column', typeof rows[0]?.[i] === 'number')
        if (!rows.length) {
          const row = el('tr')
          const empty = el(
            'td',
            'pg-blank',
            ko
              ? '첫 기록을 추가하면 여기에 결과가 표시돼요.'
              : 'Add an observation to see the results.'
          )
          empty.colSpan = v.headers.length
          row.append(empty)
          body.replaceChildren(row)
          return
        }
        body.replaceChildren(
          ...rows.map((values) => {
            const row = el('tr')
            for (const val of values) {
              const cell = el('td', typeof val === 'number' ? 'pg-numeric' : '', display(val))
              row.append(cell)
            }
            return row
          })
        )
      })
    } else {
      group.append(el('div', 'pg-caption', label))
      if (kind === 'draw') {
        const svg = document.createElementNS(ns, 'svg')
        svg.setAttribute('class', 'pg-drawing')
        svg.setAttribute('viewBox', '0 0 100 100')
        svg.setAttribute('role', 'img')
        svg.setAttribute('aria-label', label)
        if (v.interactive) {
          const target = el('button', 'pg-canvas')
          target.setAttribute('aria-label', label)
          target.onclick = (e) => {
            const r = svg.getBoundingClientRect()
            const axis = (delta, max) =>
              e.detail ? Math.max(0, Math.min(100, Math.round((delta * 100) / max))) : 50
            change(() =>
              machine.press(id, axis(e.clientX - r.x, r.width), axis(e.clientY - r.y, r.height))
            )
          }
          target.append(svg)
          group.append(target)
        } else group.append(svg)
        refresh.push(() => draw(svg, part().value))
        continue
      }
      const table = el('div', 'pg-' + kind)
      const actionIcon =
        kind === 'list' && v.interactive
          ? /(?:삭제|제외|remove|delete)/i.test(label)
            ? 'remove'
            : /(?:전체 기록|수정|^records$|edit)/i.test(label)
              ? 'edit'
              : null
          : null
      if (v.cols) {
        table.style.gridTemplateColumns = 'repeat(' + v.cols + ',minmax(0,1fr))'
        table.style.maxWidth = Math.min(540, v.cols * 112) + 'px'
      }
      group.append(table)
      const empty = el('p', 'pg-empty', ko ? '아직 항목이 없어요.' : 'No entries yet.')
      group.append(empty)
      refresh.push(() => {
        const values = part().value
        // Size the whole grid once. The cells don't need intrinsic text
        // measurements, even on a grid with hundreds of buttons.
        if (v.cols && values.length)
          table.style.aspectRatio = v.cols + ' / ' + Math.ceil(values.length / v.cols)
        const max = kind === 'chart' ? Math.max(1, ...values.map(Math.abs)) : 0
        empty.hidden = values.length > 0
        table.hidden = !values.length
        while (table.children.length > values.length) table.lastChild.remove()
        values.forEach((value, index) => {
          let cell = table.children[index]
          if (!cell) {
            cell = el(v.interactive ? 'button' : 'div', 'pg-cell')
            if (v.interactive) cell.onclick = () => change(() => machine.press(id, index))
            table.append(cell)
          }
          const text = display(value)
          if (kind === 'chart') {
            const col = el('span')
            col.style.height = (Math.abs(value) * 100) / max + '%'
            cell.replaceChildren(col)
            cell.title = String(index + 1) + ' · ' + text
            cell.setAttribute('aria-label', cell.title)
          } else {
            if (cell.textContent !== text || (actionIcon && !cell.firstChild)) {
              cell.textContent = text
              if (actionIcon) cell.append(icon(actionIcon))
            }
            if (kind === 'grid') {
              cell.classList.toggle('filled', Boolean(value) && value !== '·' && value !== '□')
              cell.setAttribute('aria-label', label + ' ' + (index + 1) + ' · ' + text)
            }
            cell.title = text
          }
        })
      })
    }
  }
  arrange(node, groups)
  change(() => {})
  if (resetForEdit) {
    issue.hidden = false
    issue.textContent = ko
      ? '기존 값으로 새 규칙을 계산할 수 없어 초기값으로 표시합니다.'
      : 'The new rule cannot use the old values. Showing initial values.'
  }
  return { machine }
}
