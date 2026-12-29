// Browser entry point for offline replay. Receives no request, wish or target.
import { mount } from '../../../public/browser.js'
import { createBook } from '../../../public/book.js'
import { writeKey } from '../../../public/program.js'
import { withTransformer } from '../../relations/bridge.js'

const root = document.querySelector('main')
const book = createBook({})
const routes = { release: book, research: withTransformer(book) }
const source = (specs) => specs.find((s) => s.type === 'program')?.source
const frame = () => new Promise((r) => requestAnimationFrame(r))
const controls = () =>
  [...root.querySelectorAll('.program input[data-variable]')].filter(
    (el) => !el.disabled && el.checkVisibility()
  )
const read = (el) => (el.type === 'checkbox' ? el.checked : el.value)
const samples = { text: '연필47', number: '47', date: '2030-01-04', time: '08:32' }
function edit(visible, at) {
  const s = source(visible)
  if (!s) return null
  for (const el of controls()) {
    const { type } = el
    if (type !== 'checkbox' && !Object.hasOwn(samples, type)) continue
    const old = read(el)
    const value = type === 'checkbox' ? !old : samples[type]
    if (value === old) continue
    el.focus({ preventScroll: true })
    if (type === 'checkbox') el.checked = value
    else el.value = value
    el.dispatchEvent(new Event('input', { bubbles: true }))
    if (read(el) !== value || el.hasAttribute('aria-invalid')) throw Error('invalid test input')
    return { at, type, value, name: el.dataset.variable, s }
  }
  return null
}
function observe(modified, visible) {
  if (!modified) return null
  const { name, type, value, s, at } = modified
  const ending = source(visible)
  const field = controls().find((c) => c.dataset.variable === name && c.type === type)
  return {
    at,
    type,
    name,
    present: !!field,
    kept: !!field && read(field) === value,
    sameWrite: !!ending && writeKey(s, true) === writeKey(ending, true),
    sameSource: s === ending,
  }
}
window.replaySurface = async ({ route, changes, last, eligible }) => {
  const direct = route === 'direct'
  const proposals = routes[route]
  let timestamp
  const app = mount(root, {
    ...(direct
      ? {}
      : {
          ...proposals,
          planner: (text, base) => {
            const answer = proposals.planner(text, base)
            timestamp = performance.now()
            return answer
          },
        }),
    language: 'ko',
  })
  try {
    const spec = (s) => (s ? [{ type: 'program', source: s }] : [])
    const turn = app.session.begin({ policy: 'guarded' })
    let previous = '[]',
      write = null,
      overflow = false
    const history = []
    for (const [at, x] of changes) {
      const { visible } = direct ? turn.stage(spec(x.source)) : turn.preview(x)
      const key = JSON.stringify(visible)
      if (key !== previous) {
        history.push([at, visible])
        previous = key
        overflow ||= document.documentElement.scrollWidth > innerWidth + 1
      }
      if (!write && Object.hasOwn(eligible, at)) write = edit(visible, at)
    }
    if (direct) timestamp = performance.now()
    const { visible: final } = direct ? turn.finish(spec(last)) : turn.commit(last)
    const box = root.getBoundingClientRect()
    const dom = performance.now() - timestamp
    await frame()
    await frame()
    const present = performance.now() - timestamp
    if (!Number.isFinite(dom) || dom < 0 || dom > present) throw Error('invalid time')
    const outputs = root.querySelectorAll('article.widget').length
    if (outputs !== final.length || !!final.length !== !!box.height)
      throw Error('mismatched widget count')
    const widths = {
      preview: overflow,
      final: document.documentElement.scrollWidth > innerWidth + 1,
    }
    return {
      history,
      final,
      domMs: +dom.toFixed(3),
      frameMs: +present.toFixed(3),
      widgets: outputs,
      widths,
      edit: observe(write, final),
    }
  } finally {
    app.destroy()
    root.replaceChildren()
  }
}
