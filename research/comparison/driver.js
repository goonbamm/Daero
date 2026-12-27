// Runs entirely inside the browser. No framework store or VM is read by a probe.
import { mounts, sources } from './adapters.js'

const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
const settle = async () => {
  await frame()
  await frame()
}
const host = document.querySelector('main')
const fields = () => Array.from(host.querySelectorAll('input'))
const button = (label) =>
  Array.from(host.querySelectorAll('button')).find((b) => b.textContent.trim() === label)
// Identify the A2UI label and value by their visual order, independent of model-chosen ids.
const captions = () =>
  Array.from(host.querySelectorAll('a2ui-basic-column > a2ui-basic-text .a2ui-text'))
function outputs() {
  const values = Array.from(host.querySelectorAll('output'))
  return values.length ? values : captions().slice(1)
}
const labelOf = (input) =>
  input.getAttribute('aria-label') ?? input.labels?.[0]?.textContent.trim() ?? ''
const outputLabel = () =>
  outputs()[0]?.getAttribute('aria-label') ?? captions()[0]?.textContent.trim() ?? ''
function visible(el) {
  return !!(
    el &&
    el.getClientRects().length &&
    el.getBoundingClientRect().height > 0 &&
    getComputedStyle(el).visibility !== 'hidden'
  )
}
const enabled = (el) => visible(el) && !el.disabled && !el.readOnly
function number() {
  const value = outputs()[0]
  if (!visible(value)) return null
  const raw = value.textContent.trim().replaceAll(',', '')
  return raw !== '' && Number.isFinite(Number(raw)) ? Number(raw) : null
}
function set(index, value) {
  const input = fields()[index]
  if (!enabled(input)) throw Error('No editable field ' + index)
  // Bypass the React value tracker in the same way for every adapter.
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(
    input,
    String(value)
  )
  input.dispatchEvent(new Event('input', { bubbles: true }))
}
function click(label) {
  const el = button(label)
  if (!enabled(el)) throw Error('Unavailable button ' + label)
  el.click()
}

function waitFor(condition, description) {
  // Observe the first DOM update and poll on frames for property-only changes.
  return new Promise((resolve, reject) => {
    let timer,
      raf,
      closed = false
    const observer = new MutationObserver(check)
    function finish(error) {
      closed = true
      observer.disconnect()
      clearTimeout(timer)
      cancelAnimationFrame(raf)
      if (error) reject(error)
      else resolve()
    }
    function check() {
      if (closed) return
      try {
        if (condition()) finish()
      } catch (error) {
        finish(error)
      }
    }
    function poll() {
      check()
      if (!closed) raf = requestAnimationFrame(poll)
    }
    timer = setTimeout(
      () =>
        finish(
          Error(
            'Timeout: ' +
              description +
              ' ' +
              JSON.stringify([host.innerText.slice(0, 64), fields().map((f) => f.value)])
          )
        ),
      1500
    )
    observer.observe(host, {
      childList: true,
      subtree: true,
      attributes: true,
      characterData: true,
    })
    queueMicrotask(poll)
  })
}
const names = ['서윤', '도현', '하린']
const rows = () =>
  Array.from(host.querySelectorAll('.pg-cell,li,a2ui-list .a2ui-text'))
    .filter(visible)
    .map((el) => el.textContent.trim())
function ready(task) {
  const inputs = fields()
  if (!inputs.every(enabled)) return false
  if (task === 'product')
    return (
      inputs.length === 2 &&
      inputs[0].value === '2' &&
      inputs[1].value === '1000' &&
      number() === 2000
    )
  if (task === 'counter')
    return enabled(button('더하기')) && enabled(button('빼기')) && number() === 0
  if (task === 'roster')
    return (
      inputs.length === 1 &&
      inputs[0].value === '' &&
      enabled(button('등록')) &&
      rows().length === 0
    )
  return (
    inputs.length === 2 &&
    inputs.every((el) => el.type === 'number') &&
    outputs().length === 1 &&
    visible(outputs()[0])
  )
}

async function exercise(task, step) {
  const expected = task === 'product' ? [3000, 5700, 7600][step] : [1, 2, 1][step]
  if (task === 'product') {
    const [index, value] = [
      [0, 3],
      [1, 1900],
      [0, 4],
    ][step]
    set(index, value)
  } else if (task === 'counter') click(step === 2 ? '빼기' : '더하기')
  else {
    set(0, names[step])
    // Give both two-way bindings and asynchronous event contexts a turn.
    await frame()
    click('등록')
  }
  const correct = () =>
    task === 'roster'
      ? fields()[0]?.value === '' && rows().join('|') === names.slice(0, step + 1).join('|')
      : number() === expected
  await waitFor(correct, task + ' step ' + step)
  return correct
}

async function run(arm, source, runTest) {
  host.replaceChildren()
  let dispose
  try {
    const start = performance.now()
    const elapsed = () => +(performance.now() - start).toFixed(3)
    dispose = mounts[arm](host, source)
    return await runTest(elapsed)
  } finally {
    dispose?.()
    host.replaceChildren()
  }
}

export { sources }
export async function trial({ arm, task, waitFrames }) {
  await frame()
  return run(arm, sources[arm][task], async (elapsed) => {
    await waitFor(() => ready(task), 'initial ' + task)
    const readyMs = elapsed()
    for (let i = 0; i < waitFrames; i++) await frame()
    if (!ready(task)) throw Error('Initial view changed')
    const dispatchedMs = elapsed()
    const first = await exercise(task, 0)
    const actionMs = elapsed()
    await settle()
    if (!first()) throw Error('First action lost')
    const stableMs = elapsed()
    const second = await exercise(task, 1)
    await frame()
    if (!second()) throw Error('Second action lost')
    const last = await exercise(task, 2)
    await settle()
    if (!last()) throw Error('Last action lost')
    return { readyMs, dispatchedMs, actionMs, stableMs, checkedMs: elapsed() }
  })
}

export async function replay({ arm, source, vectors, reverse }) {
  return run(arm, source, async () => {
    await waitFor(() => ready('goal'), 'calculator inputs or result')
    await settle()
    const labels = [...fields().map(labelOf), outputLabel()]
    const initial = fields().map((el) => el.valueAsNumber)
    const readings = []
    for (const [a, b] of vectors) {
      set(0, a)
      await frame()
      set(1, b)
      await settle()
      if (fields()[0]?.valueAsNumber !== a || fields()[1]?.valueAsNumber !== b)
        throw Error('Inputs changed')
      readings.push(number())
    }
    await settle()
    const retained = number()
    // Supplementary check only. Move from [18,8] to [12,8], then [12,5],
    // changing a single logical field each time, even on reversed layouts.
    const singles = []
    try {
      for (const [index, value] of [
        [0, 12],
        [1, 5],
      ]) {
        set(reverse ? 1 - index : index, value)
        await settle()
        singles.push(number())
      }
    } catch {
      singles.push(null)
    }
    return { labels, initial, readings, retained, singles }
  })
}
