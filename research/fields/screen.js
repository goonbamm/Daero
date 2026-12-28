// The page gets only text until the controls and visible output are
// captured. Later calls issue actions, never answers or reference programs.
import assert from 'node:assert/strict'
import { controls, probes } from './check.js'

export async function present(question) {
  const el = (id) => document.getElementById(id)
  const input = el('query')
  const start = performance.now()
  if (question !== null) {
    input.value = question
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const sync = performance.now() - start
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const frames = performance.now() - start
  const visible = el('app').getBoundingClientRect().width > 0
  const fields = [...document.querySelectorAll('#columns input,#filters input')].map((f) => ({
    kind: f.type === 'number' ? 'num' : 'text',
    label: f.dataset.key,
    value: f.type === 'number' ? f.valueAsNumber : f.value,
    name: f.parentElement.textContent,
    visible: !f.disabled && !f.readOnly && f.getBoundingClientRect().width > 0,
  }))
  return {
    sync,
    frames,
    text: input.value,
    source: visible ? el('source').textContent : null,
    title: el('title').textContent,
    fields,
  }
}

export function exercise({ row, filters, steps }) {
  const el = (id) => document.getElementById(id)
  const inputs = new Map(
    [...document.querySelectorAll('#columns input,#filters input')].map((f) => [f.dataset.key, f])
  )
  function set(key, value) {
    const input = inputs.get(key)
    if (!input || input.disabled || !input.getBoundingClientRect().width) throw Error('No input')
    input.value = String(value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
    if (input.getAttribute('aria-invalid') === 'true') throw Error('Rejected change')
  }
  function click(button) {
    if (!button || button.disabled || !button.getBoundingClientRect().width)
      throw Error('No action')
    button.click()
  }
  return steps.map(({ action, args }) => {
    const [a, b] = args
    if (action === 'filter') set(filters[a], b)
    if (action === 'remove' || action === 'edit')
      click(document.querySelector('[data-edit="' + a + '"]'))
    if (action === 'remove') click(el('remove'))
    if (action === 'edit' || action === 'add') {
      const values = action === 'edit' ? b : a
      row.forEach((key, i) => set(key, values[i]))
      click(el('apply'))
    }
    return {
      result: el('result').textContent,
      names: [...el('matches').children].map((v) => v.textContent),
      length: el('rows').children.length,
      visible:
        el('result').getBoundingClientRect().width > 0 &&
        (!el('rows').children.length || el('grid').getBoundingClientRect().width > 0),
      error: !el('error').hidden,
    }
  })
}

const norm = (s) => s.trim().toLowerCase().replace(/[-_]/g, ' ')
const labels = {
  list: 'Lookup',
  mean: 'Average',
  count: 'Count',
  sum: 'Total',
  min: 'Minimum',
  max: 'Maximum',
}
const korean = {
  list: '조회',
  mean: '평균',
  count: '건수',
  sum: '합계',
  min: '최솟값',
  max: '최댓값',
}
const formatted = new Intl.NumberFormat('ko-KR', { maximumSignificantDigits: 12 })

export async function verifyScreen(page, state, query, ko = false) {
  let passed = 0
  if (!state.source) return { reason: 'no plan', passed }
  const op = (ko ? korean : labels)[query.op]
  if (norm(state.title) !== norm(op + (query.target ? ' · ' + query.target : '')))
    return { reason: 'heading', passed }
  let form
  try {
    form = controls(query, state.fields, ko)
    const fields = new Map(state.fields.map((f) => [f.label, f]))
    for (const field of state.fields) assert.ok(field.visible)
    const tests = { '=': '일치', '>': '초과', '<': '미만', '>=': '이상', '<=': '이하' }
    query.where.forEach(({ column, cmp }, i) => {
      assert.equal(norm(fields.get(form.filters[i]).name), norm(column + ' · ' + tests[cmp]))
      assert.equal(norm(fields.get(form.row[i]).name), norm(column))
    })
    if (query.target) assert.equal(norm(fields.get(form.row.at(-1)).name), norm(query.target))
  } catch {
    return { reason: 'controls', passed }
  }
  const steps = probes(query)
  try {
    const seen = await page.evaluate(exercise, {
      ...form,
      steps: steps.map(({ action, args }) => ({ action, args })),
    })
    for (const [i, { length, answer }] of steps.entries()) {
      const state = seen[i]
      assert.equal(state.visible, true)
      assert.equal(state.error, false)
      assert.equal(state.length, length)
      if (Array.isArray(answer)) {
        assert.equal(state.result, answer.length + '건')
        assert.deepEqual(state.names, answer.flat())
      } else {
        assert.equal(state.result, typeof answer === 'number' ? formatted.format(answer) : answer)
      }
      passed++
    }
    return { reason: null, passed }
  } catch {
    return { reason: 'interaction', passed }
  }
}
