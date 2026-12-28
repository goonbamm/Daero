// Only the bound controls and probe values cross into the browser.
import { run } from './driver.js'
import { gradeGroup, groupPlan } from './group-check.js'

function snapshot() {
  const box = document.getElementById('text')
  const root = document.getElementById('surface')
  const visible = (el) =>
    el?.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0
  const table = root.querySelector('table')
  const message = document.getElementById('message')
  return {
    text: box.value,
    title: root.querySelector('h2')?.textContent ?? null,
    route: document.getElementById('route').textContent,
    message: visible(message) ? message.textContent : null,
    fields: Array.from(root.querySelectorAll('input'), (el) => ({
      label: el.getAttribute('aria-label') ?? '',
      type: el.type,
      visible: visible(el) && !el.disabled && !el.readOnly,
    })),
    buttons: Array.from(root.querySelectorAll('button.primary'), (el) =>
      visible(el) ? el.textContent : ''
    ),
    headers: visible(table)
      ? Array.from(table.querySelectorAll('thead th'), (el) => el.innerText)
      : [],
  }
}

function exercise({ inputs, button, entries, start }) {
  const root = document.getElementById('surface')
  const fields = root.querySelectorAll('input')
  const add = root.querySelectorAll('button.primary')[button]
  const trace = []
  for (const entry of entries) {
    for (const [i, index] of inputs.entries()) {
      const el = fields[index]
      if (!el?.getBoundingClientRect().width || el.disabled || el.readOnly) return trace
      el.value = String(entry[i])
      el.dispatchEvent(new Event('input', { bubbles: true }))
      if (el.getAttribute('aria-invalid') === 'true') return trace
    }
    if (!add?.getBoundingClientRect().width || add.disabled) break
    add.click()
    const table = root.querySelector('table')
    if (!table?.getBoundingClientRect().width) break
    const rows = Array.from(table.querySelectorAll('tbody tr'), (tr) =>
      Array.from(tr.cells, (c) => (c.getBoundingClientRect().width ? c.innerText : ''))
    )
    trace.push({ rows, ms: Math.round((performance.now() - start) * 1000) / 1000 })
  }
  return trace
}

async function actions(page, start, question, screen) {
  const { inputs, button, entries } = groupPlan(question, screen)
  if (inputs) return { trace: await page.evaluate(exercise, { inputs, button, entries, start }) }
}

await run('groups', snapshot, actions, gradeGroup)
