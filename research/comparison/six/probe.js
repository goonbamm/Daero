// The same DOM observations for all renderers. No VM or model state is read.
import { mounts } from '../adapters.js'

const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
const settle = async () => {
  await frame()
  await frame()
}
const host = document.querySelector('main')
const fields = () => Array.from(host.querySelectorAll('input'))
const captions = () =>
  Array.from(host.querySelectorAll('a2ui-basic-column > a2ui-basic-text .a2ui-text'))
const outputs = () => {
  const normal = Array.from(host.querySelectorAll('output'))
  return normal.length ? normal : captions().slice(1)
}
const labelOf = (el) => el.getAttribute('aria-label') ?? el.labels?.[0]?.textContent.trim() ?? ''
const labels = () => [
  ...fields().map(labelOf),
  outputs()[0]?.getAttribute('aria-label') ?? captions()[0]?.textContent.trim() ?? '',
]
const visible = (el) =>
  !!(
    el &&
    el.getClientRects().length &&
    el.getBoundingClientRect().height > 0 &&
    getComputedStyle(el).visibility !== 'hidden'
  )
function ready() {
  const inputs = fields()
  const results = outputs()
  return (
    inputs.length === 2 &&
    inputs.every((el) => visible(el) && el.type === 'number' && !el.disabled && !el.readOnly) &&
    results.length === 1 &&
    visible(results[0])
  )
}
function value() {
  const el = outputs()[0]
  if (!visible(el)) return null
  const raw = el.textContent.trim().replaceAll(',', '')
  const x = Number(raw)
  return raw && Number.isFinite(x) ? x : null
}
function requireFields(want) {
  if (!ready() || fields().some((el, i) => el.valueAsNumber !== want[i]))
    throw Error('Input values changed unexpectedly')
}
function set(index, x) {
  const input = fields()[index]
  if (!visible(input) || input.disabled || input.readOnly) throw Error('Input missing or disabled')
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, String(x))
  input.dispatchEvent(new Event('input', { bubbles: true }))
}
async function mounted() {
  const end = performance.now() + 1500
  while (!ready()) {
    if (performance.now() > end) throw Error('No live two-field calculator')
    await frame()
  }
  await settle()
  if (!ready()) throw Error('Calculator disappeared')
}
export async function probe({ arm, source, vectors, edit, reverse }) {
  host.replaceChildren()
  let dispose
  const row = {}
  try {
    dispose = mounts[arm](host, source)
    await mounted()
    row.labels = labels()
    row.initial = fields().map((el) => el.valueAsNumber)
    row.initialResult = value()
    const want = [...row.initial]
    const change = (i, x) => {
      const j = reverse ? 1 - i : i
      set(j, x)
      want[j] = x
    }
    change(edit.index, edit.value)
    await frame()
    row.first = [value()]
    await settle()
    row.first.push(value())
    requireFields(want)
    // Python stamps this acknowledgment on the same monotonic clock as decode.
    // Correctness is only decided after all subsequent observations.
    if (!reverse) await window.reportFirst()
    row.readings = []
    for (const [a, b] of vectors) {
      // Keep physical input order for a reversed layout too.
      change(reverse ? 1 : 0, reverse ? b : a)
      await frame()
      change(reverse ? 0 : 1, reverse ? a : b)
      await settle()
      requireFields(want)
      row.readings.push(value())
    }
    await settle()
    requireFields(want)
    row.retained = value()
    row.singles = []
    for (const [i, x] of [
      [0, 12],
      [1, 5],
    ]) {
      change(i, x)
      await settle()
      requireFields(want)
      row.singles.push(value())
    }
    if (labels().some((s, i) => s !== row.labels[i])) throw Error('Labels changed')
    return row
  } catch (error) {
    return { ...row, error: String(error.message).split('\n')[0].slice(0, 150), stage: 'browser' }
  } finally {
    dispose?.()
    host.replaceChildren()
  }
}
