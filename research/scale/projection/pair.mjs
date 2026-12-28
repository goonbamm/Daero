// In Node, load both selectors from disk with the same dependencies.
// The projection module has a distinct URL. No public files are written.
import { registerHooks } from 'node:module'
import { attached, flowURL } from './attach.mjs'
import { makePredictor } from '../../../public/flow.js'

const target = flowURL.href + '?projection'
const hook = registerHooks({
  load(url, context, nextLoad) {
    if (url !== target) return nextLoad(url, context)
    return {
      format: 'module',
      source: attached(new URL('./project.js', import.meta.url).href),
      shortCircuit: true,
    }
  },
})
const projected = await import(target)
hook.deregister()
export const pair = (model) => ({
  original: makePredictor(model),
  projected: projected.makePredictor(model),
})
