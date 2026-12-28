import { mounts } from '../adapters.js'

const host = document.querySelector('main')
const inputs = () => [...host.querySelectorAll('input')]
const frame = () => new Promise((ok) => requestAnimationFrame(ok))
const settle = async () => {
  await frame()
  await frame()
}
const visible = (el) =>
  el &&
  el.getClientRects().length &&
  el.getBoundingClientRect().height > 0 &&
  getComputedStyle(el).visibility !== 'hidden'

function output() {
  const normal = host.querySelectorAll('output')
  if (normal.length === 1) return [normal[0].getAttribute('aria-label'), normal[0]]
  const list = host.querySelectorAll('a2ui-basic-column > a2ui-basic-text .a2ui-text')
  return !normal.length && list.length === 2 ? [list[0].textContent.trim(), list[1]] : [null, null]
}
function ready() {
  const items = inputs()
  return (
    items.length === 3 &&
    items.every((el) => visible(el) && el.type === 'number' && !el.disabled && !el.readOnly) &&
    visible(output()[1])
  )
}
function number() {
  const raw = output()[1]?.textContent.trim().replaceAll(',', '')
  return raw && Number.isFinite(Number(raw)) ? Number(raw) : null
}
function labels() {
  return [
    ...inputs().map(
      (el) => el.getAttribute('aria-label') ?? el.labels?.[0]?.textContent.trim() ?? ''
    ),
    output()[0] ?? '',
  ]
}

export async function run({ arm, source, edit, vectors, singles, measured }) {
  const row = {}
  let dispose
  host.replaceChildren()
  try {
    dispose = mounts[arm](host, source)
    const stop = performance.now() + 1500
    while (!ready()) {
      if (performance.now() > stop) throw Error('No live three-field calculator')
      await frame()
    }
    await settle()
    row.labels = labels()
    row.initial = inputs().map((el) => el.valueAsNumber)
    row.initialResult = number()
    const want = [...row.initial]
    const change = (i, x) => {
      const el = inputs()[i]
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, String(x))
      el.dispatchEvent(new Event('input', { bubbles: true }))
      want[i] = x
    }
    const check = () => {
      if (!ready() || inputs().some((el, i) => el.valueAsNumber !== want[i]))
        throw Error('Edit lost')
    }
    change(edit.index, edit.value)
    await frame()
    row.first = [number()]
    await settle()
    row.first.push(number())
    check()
    if (measured) await window.reportFirst()
    row.readings = []
    for (const values of vectors) {
      for (let i = 0; i < 3; i++) {
        change(i, values[i])
        if (i < 2) await frame()
      }
      await settle()
      check()
      row.readings.push(number())
    }
    await settle()
    row.retained = number()
    row.singles = []
    for (const [i, values] of singles.entries()) {
      change(i, values[i])
      await settle()
      check()
      if (want.some((x, j) => x !== values[j])) throw Error('Bad probe configuration')
      row.singles.push(number())
    }
    if (labels().some((s, i) => row.labels[i] !== s)) throw Error('Label changed')
    return row
  } finally {
    dispose?.()
    host.replaceChildren()
  }
}
