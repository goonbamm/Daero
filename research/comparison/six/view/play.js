// Only the local calculator subset can be mounted. Raw replies are never HTML.
import { createRenderer } from '../../../../public/widgets.js'
import { portable, downloadHTML } from '../../../../public/portable.js'
import { mountable } from '../../score.js'
import { compileCalculator } from '../../transfer/compact.js'

const previews = new WeakMap()
function mount(area, source) {
  previews.get(area)?.surface.destroy()
  previews.delete(area)
  const shadow = area.shadowRoot || area.attachShadow({ mode: 'open' })
  shadow.replaceChildren()
  if (!source) return
  const style = document.createElement('style')
  style.textContent = document.getElementById('widget-css').textContent
  const root = document.createElement('div')
  shadow.append(style, root)
  const surface = createRenderer(root, { language: document.documentElement.lang })
  const specs = [{ type: 'program', source }]
  surface.render(specs)
  previews.set(area, { surface, specs })
}

export async function downloadApp(area) {
  const current = previews.get(area)
  if (!current) throw new Error('No calculator to export')
  const html = await portable(current.specs, document.documentElement.lang)
  downloadHTML(html)
}

export function replay(area, r) {
  if (!r) return mount(area, null)
  if (!r.score.passed || r.finish !== 'stop' || !['genlet', 'outline'].includes(r.arm))
    throw new Error('Only admitted, correct calculators can be previewed.')
  mount(area, mountable(r.arm, r.raw).source)
}
export function preview(area, line) {
  const source = compileCalculator(line)
  mount(area, source)
  return !!source
}
export const exportSpec = (line, target) => {
  const raw = compileCalculator(line, target)
  if (raw && (target === 'jsonRender' || target === 'a2ui'))
    return JSON.stringify(JSON.parse(raw), null, 2)
  return raw || '—'
}
