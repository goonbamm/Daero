// Probe the ordinary Daero UI. Only the question (or waveform) reaches the
// planner. After observing the screen, send DOM actions without answers.
import assert from 'node:assert/strict'
import { controls, probes, mismatch } from '../fields/check.js'
import { align } from '../fields/voice-check.js'
import { designRecords } from 'realtime-genapp/records'

export function snapshot() {
  const root = document.getElementById('surface')
  const visible = (x) => x?.getBoundingClientRect().width > 0
  const enabled = (x) => visible(x) && !x.disabled && !x.readOnly
  const fields = Array.from(root.querySelectorAll('input'), (x) => ({
    label: x.dataset.variable,
    kind: x.type === 'number' ? 'num' : 'text',
    value: x.type === 'number' ? x.valueAsNumber : x.value,
    visible: enabled(x) && !!x.getAttribute('aria-label'),
  }))
  return {
    text: document.getElementById('text').value,
    title: root.querySelector('h2')?.textContent ?? null,
    fields,
    buttons: Array.from(root.querySelectorAll('button.primary'))
      .filter(visible)
      .map((x) => x.textContent),
    output: visible(root.querySelector('output,table')),
    route: document.getElementById('route').textContent,
  }
}

function exercise({ row, filters, steps, ko }) {
  const root = document.getElementById('surface')
  const byName = new Map(
    Array.from(root.querySelectorAll('input'), (el) => [el.dataset.variable, el])
  )
  const click = (el) => {
    if (!el || el.disabled || !el.getBoundingClientRect().width) throw Error('No action')
    el.click()
  }
  const press = (label) =>
    click([...root.querySelectorAll('button.primary')].find((el) => el.textContent === label))
  const set = (key, v) => {
    const el = byName.get(key)
    if (!el || el.disabled || el.readOnly || !el.getBoundingClientRect().width)
      throw Error('No input')
    el.value = String(v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    if (el.getAttribute('aria-invalid') === 'true') throw Error('Rejected edit')
  }
  const items = () => root.querySelectorAll('.pg-list button')
  return steps.map(({ action, args }) => {
    const [a, b] = args
    if (action === 'filter') set(filters[a], b)
    if (action === 'remove' || action === 'edit') click(items()[a])
    if (action === 'remove') press(ko ? '선택한 기록 삭제' : 'Remove')
    if (action === 'edit' || action === 'add') {
      const values = action === 'edit' ? b : a
      for (const [i, key] of row.entries()) set(key, values[i])
      if (action === 'add') press(ko ? '기록' : 'Add')
      else press(ko ? '수정 저장' : 'Save')
    }
    const result = root.querySelector('output,table')
    if (!result?.getBoundingClientRect().width) throw Error('No output')
    const answer =
      result.tagName === 'OUTPUT'
        ? result.value
        : [...result.tBodies[0].rows]
            .filter((r) => !r.querySelector('.pg-blank'))
            .map((r) => [...r.cells].map((x) => x.textContent))
    return { answer, length: items().length }
  })
}

export function inspect(expected, screen, ko = true, options) {
  if (
    !screen?.fields?.length ||
    screen.fields.some((f) => !f.visible) ||
    !screen.output ||
    !screen.buttons.includes(ko ? '기록' : 'Add')
  )
    return { reason: 'controls' }
  const app = designRecords(screen.text, options)
  if (!app || app.caption !== screen.title) return { reason: 'other app' }
  const target = ko ? align(expected, app.query) : expected
  const reason = mismatch(target, app.query)
  if (reason) return { reason }
  try {
    return { reason: null, target, bindings: controls(target, screen.fields, ko), app }
  } catch {
    return { reason: 'defaults' }
  }
}

export async function verify(page, expected, ko = true, screen = null, options) {
  screen ??= await page.evaluate(snapshot)
  const { reason, target, bindings } = inspect(expected, screen, ko, options)
  if (reason) return { reason, passed: 0 }
  const plan = probes(target)
  const steps = plan.map(({ action, args }) => ({ action, args }))
  const results = await page.evaluate(exercise, { ...bindings, steps, ko })
  const fmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 8 })
  for (const [i, { answer, length }] of plan.entries()) {
    const wanted = typeof answer === 'number' ? fmt.format(answer) : answer
    assert.deepEqual(results[i], { answer: wanted, length }, 'DOM ' + plan[i].action + ' step ' + i)
  }
  return { reason: null, passed: steps.length }
}

// Read the program through the same dialog a user can open. Evaluate
// expected actions only after measuring the rendered screen.
export async function confirmPage(page, expected, screen, options) {
  const { reason, app } = inspect(expected, screen, true, options)
  if (reason) return { source: null, actions: { reason, passed: 0 } }
  const source = await page.evaluate(() => {
    document.querySelector('#code').click()
    const dialog = document.querySelector('dialog[open]')
    const specs = JSON.parse(dialog.querySelector('pre').textContent)
    dialog.close()
    return specs.length === 1 ? (specs[0].source ?? null) : null
  })
  if (source !== app.source) return { source, actions: { reason: 'actual program', passed: 0 } }
  try {
    return { source, actions: await verify(page, expected, true, screen, options) }
  } catch (e) {
    // Do not discard this attempt or continue grading partial data.
    if (
      e.name !== 'AssertionError' &&
      !/No action|No input|Rejected edit|No output/.test(e.message)
    )
      throw e
    return { source, actions: { reason: 'DOM action', passed: 0 } }
  }
}
