import { icon } from '/public/icons.js'

const fields = new Set(['점수', '금액', '시간', '무게'])
const ops = new Map([
  ['sum', '합계'],
  ['mean', '평균'],
  ['high', '최댓값'],
])

export function cues(partial) {
  const bits = []
  if (partial?.team) bits.push('팀별')
  if (fields.has(partial?.field)) bits.push(partial.field)
  if (partial?.filter) {
    const [test, k] = partial.filter
    if (['ge', 'gt'].includes(test) && [10, 20].includes(k))
      bits.push(String(k) + (test === 'ge' ? ' 이상' : ' 초과'))
  }
  if (ops.has(partial?.op)) bits.push(ops.get(partial.op))
  return bits
}

// The staging form is intentionally inert. No event writes rows until
// a validated program with an actual reducer replaces these inputs.
export function stage(old, partial) {
  let view = old
  if (!view) {
    const node = document.createElement('div')
    node.className = 'staging'
    const heading = document.createElement('h3')
    heading.append(icon('rows'), '기록 준비')
    const inputs = document.createElement('div')
    inputs.className = 'pg-inputs'
    const hint = document.createElement('p')
    hint.textContent = '지금은 입력만 할 수 있습니다. 계산을 확인한 뒤 추가를 눌러 기록하세요.'
    node.append(heading, inputs, hint)
    view = {
      node,
      hint,
      inputs,
      mode: 'staged',
      staging: true,
      edited: false,
      renderer: { destroy: () => node.remove() },
    }
  }
  const labels = [
    ...(partial.team ? ['팀'] : []),
    ...(fields.has(partial.field) ? [partial.field] : []),
  ]
  for (const b of [...view.inputs.querySelectorAll('input')]) {
    if (
      !labels.includes(b.dataset.variable) &&
      !b.value &&
      !b.validity.badInput &&
      document.activeElement !== b
    )
      b.parentElement.remove()
  }
  for (const label of labels) {
    if ([...view.inputs.querySelectorAll('input')].some((b) => b.dataset.variable === label))
      continue
    // Keep an edited numeric field separate if the predicted dimension changes.
    if (label !== '팀' && view.inputs.querySelector('input[type=number]')) continue
    const wrap = document.createElement('label')
    wrap.className = 'pg-input'
    const title = document.createElement('span')
    title.textContent = label
    const box = document.createElement('input')
    box.type = label === '팀' ? 'text' : 'number'
    box.dataset.variable = label
    box.setAttribute('aria-label', label)
    box.autocomplete = 'off'
    if (label === '팀') box.maxLength = 512
    else box.step = 'any'
    box.oninput = () => {
      view.edited = true
    }
    box.oncompositionstart = () => {
      view.edited = true
      view.composing = true
    }
    box.oncompositionend = () => {
      view.composing = false
    }
    wrap.append(title, box)
    if (label === '팀') view.inputs.prepend(wrap)
    else view.inputs.append(wrap)
  }
  return view
}

// Transfer by declared name and type, never by index. An invalid partial,
// uncommitted IME string or changed schema keeps the original draft intact.
export function migrate(starter, app) {
  if (starter.composing) return false
  const to = [...app.node.querySelectorAll('input[data-variable]')]
  for (const b of starter.inputs.querySelectorAll('input')) {
    if (b.validity.badInput) return false
    const dest = to.find((d) => d.dataset.variable === b.dataset.variable && d.type === b.type)
    if (!dest && b.value) return false
    if (!dest) continue
    if (b.value) {
      dest.value = b.value
      dest.dispatchEvent(new Event('input', { bubbles: true }))
      if (dest.getAttribute('aria-invalid') === 'true' || dest.value !== b.value) return false
    }
    if (b === document.activeElement) app.refocus = dest
  }
  return true
}
