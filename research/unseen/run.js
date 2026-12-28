import { run } from './driver.js'
import { snapshot } from '../conversation/screen.js'
import { prepare, gradeRecord } from './records.js'

// Same controls and probes as conversation/screen.js, with a clock and a
// receipt for each observation. No expected answer goes into the browser.
function interact({ start, row, filters, steps }) {
  const root = document.getElementById('surface')
  const inputs = new Map([...root.querySelectorAll('input')].map((el) => [el.dataset.variable, el]))
  const items = () => root.querySelectorAll('.pg-list button')
  const active = (el) => el && !el.disabled && !el.readOnly && el.getBoundingClientRect().width
  function click(button) {
    if (!active(button)) throw Error('No action')
    button.click()
  }
  function set(key, value) {
    const field = inputs.get(key)
    if (!active(field)) throw Error('No input')
    field.value = String(value)
    field.dispatchEvent(new Event('input', { bubbles: true }))
    if (field.getAttribute('aria-invalid') === 'true') throw Error('Rejected edit')
  }
  function press(label) {
    click([...root.querySelectorAll('button.primary')].find((el) => el.textContent === label))
  }
  const trace = []
  try {
    for (const {
      action,
      args: [a, b],
    } of steps) {
      if (action === 'filter') set(filters[a], b)
      if (action === 'remove' || action === 'edit') click(items()[a])
      if (action === 'remove') press('선택한 기록 삭제')
      if (action === 'add' || action === 'edit') {
        const values = action === 'add' ? a : b
        row.forEach((field, i) => set(field, values[i]))
        press(action === 'add' ? '기록' : '수정 저장')
      }
      const result = root.querySelector('output,table')
      if (!active(result)) throw Error('Missing output')
      const answer =
        result.tagName === 'OUTPUT'
          ? result.value
          : [...result.tBodies[0].rows]
              .filter((r) => !r.querySelector('.pg-blank'))
              .map((r) => [...r.cells].map((cell) => cell.textContent))
      trace.push({
        answer,
        length: items().length,
        ms: Math.round((performance.now() - start) * 1000) / 1000,
      })
    }
    return { trace }
  } catch (err) {
    return { trace, interactionError: err.message }
  }
}

async function actions(page, start, question, screen) {
  const { plan, bindings } = prepare(question, screen)
  if (!plan) return
  const steps = plan.map(({ action, args }) => ({ action, args }))
  return page.evaluate(interact, { start, ...bindings, steps })
}
await run('records', snapshot, actions, gradeRecord)
