// Playwright injects this file only into its isolated benchmark context.
// The old functional judge runs unchanged against visible browser controls.
import { checkOpen } from './open.js'
import { passes } from '../generation/probe.js'

export function surface() {
  const root = document.querySelector('#surface .program')
  const all = (selector) => Array.from(root.querySelectorAll(selector))
  const controls = () =>
    all('.pg-input input,.pg-value output,.pg-actions button,.pg-list,.pg-grid')
  return {
    get view() {
      return controls().map((el, id) => {
        const label = el.dataset.variable ?? el.ariaLabel ?? el.textContent
        if (el.matches('input'))
          return {
            kind: el.type === 'number' ? 'num' : 'text',
            label,
            id,
            value: el.type === 'number' ? el.valueAsNumber : el.value,
          }
        if (el.matches('button')) return { kind: 'button', id, label, enabled: !el.disabled }
        if (el.matches('output')) {
          const s = el.value.replaceAll(',', '')
          const value = /^-?\d+(?:\.\d+)?$/.test(s) ? Number(s) : s
          return { kind: 'show', id, label, value }
        }
        const grid = el.classList.contains('pg-grid')
        const cols = grid
          ? Number(el.style.gridTemplateColumns.match(/repeat\((\d+)/)?.[1])
          : undefined
        return {
          kind: grid ? 'grid' : 'list',
          id,
          label,
          cols,
          interactive: !!el.querySelector('button'),
          value: [...el.children].map((e) => e.textContent),
        }
      })
    },
    set(name, value) {
      const input = all('.pg-input input').find((e) => e.dataset.variable === name)
      input.value = String(value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
      return input.getAttribute('aria-invalid') !== 'true'
    },
    press(id, index) {
      let node = controls()[id]
      if (index != null) node = node.children[index]
      if (node.disabled) return false
      node.click()
      return true
    },
  }
}

window.testField = (goal) => checkOpen(goal, null, surface)
window.exercise = async (goal, direct = false) => {
  const { request, id } = goal
  const $ = (s) => document.querySelector(s)
  const frame = () => new Promise((r) => requestAnimationFrame(r))
  const start = performance.now()
  const time = () => Math.round((performance.now() - start) * 10) / 10
  const input = $('#text')
  input.value = request
  input.dispatchEvent(new InputEvent('input', { bubbles: true }))
  if (direct) $('#ai').click()
  else $('#prompt').requestSubmit()
  let first = null
  let done = null
  const generated = !$('#generation-elapsed').hidden
  const enabled = () =>
    $(
      '#surface .program :is(.pg-input input,.pg-actions button,.pg-grid button,.pg-list button):enabled'
    )
  while (time() < 205000) {
    if (first === null && enabled()) first = time()
    if ($('#generation-elapsed').hidden) {
      done = time()
      break
    }
    await frame()
  }
  await frame()
  await frame()
  const painted = time()
  const passed =
    !!done &&
    !!enabled() &&
    (goal.test ? checkOpen(goal, null, surface) : passes(id, null, surface))
  const blocked = $('#message').textContent.includes('적용을 보류')
  return {
    first,
    done,
    painted,
    finished: time(),
    passed,
    generated,
    ...(blocked ? { blocked } : {}),
  }
}
