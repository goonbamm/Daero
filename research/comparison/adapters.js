import { createRenderer } from '../../public/widgets.js'
import * as reference from './specs.js'
import { mount as a2ui, specs } from './a2ui.js'
import { openui, jsonRender } from './react.js'

function genlet(host, source) {
  const surface = createRenderer(host, { language: 'ko' })
  surface.render([{ type: 'program', source }])
  return () => surface.destroy()
}
export const mounts = { genlet, openui, jsonRender, a2ui }
export const sources = { ...reference, a2ui: specs }
