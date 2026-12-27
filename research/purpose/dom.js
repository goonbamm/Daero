// Only included in a Playwright init script for the research harness.
// Read the actual accessible labels and screen values, never application state.
import { exercise, retained } from './exercise.js'

function device() {
  const root = document.querySelector('#surface .program')
  if (!root) return null
  const visible = (el) =>
    el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
    el.getClientRects().length > 0
  const all = (selector) => [...root.querySelectorAll(selector)].filter(visible)
  const inputs = () => all('.pg-input :is(input,select):enabled')
  const actions = () => all('.pg-actions button')
  const groups = () => all('.pg-table,.pg-list,.pg-grid')
  function group(el) {
    if (el.tagName === 'TABLE')
      return {
        name: el.caption.textContent,
        labels: [...el.tHead.rows[0].cells].map((v) => v.textContent),
        rows: [...el.tBodies[0].rows]
          .filter((r) => !r.querySelector('.pg-blank') && visible(r))
          .map((r) => [...r.cells].map((v) => v.textContent)),
        action: false,
      }
    const cells = [...el.children].filter(visible)
    return {
      name: el.previousElementSibling?.textContent ?? '',
      labels: [],
      rows: cells.map((v) => [v.textContent]),
      action: Boolean(cells.length && cells.every((v) => v.matches('button:enabled'))),
    }
  }

  function read() {
    return {
      fields: inputs().map((v) => [
        v.ariaLabel,
        v.type,
        v.type === 'checkbox' ? v.checked : v.value,
      ]),
      actions: actions().map((v) => [v.textContent, !v.disabled]),
      outputs: all('.pg-value output').map((v) => [v.ariaLabel, v.value]),
      groups: groups().map(group),
      alerts: all('.pg-alert,.pg-error').map((v) => v.textContent),
    }
  }
  const send = ([kind, index, value]) => {
    if (kind === 'set') {
      const el = inputs()[index]
      if (el.type === 'checkbox') el.checked = value
      else el.value = String(value)
      el.dispatchEvent(new Event('input', { bubbles: true }))
      if (el.getAttribute('aria-invalid') === 'true') throw Error('Rejected input')
    } else {
      const button = kind === 'press' ? actions()[index] : groups()[index].children[value]
      if (!button.matches('button:enabled') || !visible(button)) throw Error('Cannot click')
      button.click()
    }
    return read()
  }
  return { read, send }
}

window.tryPurpose = (goal) => {
  const d = device()
  const trace = [d.read()]
  const at = window.study.events.length
  const probes = (window.study.probes ??= [])
  try {
    exercise(goal, trace[0], (command) => {
      const result = d.send(command)
      trace.push([command, result])
      return result
    })
    probes.push({ at, trace })
    return trace.at(-1)[1]
  } catch (error) {
    probes.push({ at, error: error.message, count: trace.length - 1 })
    return null
  }
}
window.purposeView = () => device()?.read() ?? null
window.keptPurpose = retained
