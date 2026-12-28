// Loaded only in the evaluator's child Node process. Replace the fixed-width
// forward pass with cached CPU logits. All filtering, decoding, compilation,
// VM actions and scoring use the original modules, independent of model size.
import { registerHooks } from 'node:module'

const network = new URL('../../public/wiring-net.js', import.meta.url).href

function createWiringNetwork(model) {
  // Flow also constructs an unused default predictor at import time.
  const scores = new Map(model.cases?.map((row) => [row.text, row]))
  return (text) => {
    if (!scores.has(text)) throw new Error('Missing CPU prediction for ' + text)
    return scores.get(text)
  }
}

registerHooks({
  load(url, context, nextLoad) {
    if (url !== network) return nextLoad(url, context)
    return {
      format: 'module',
      source: 'export ' + createWiringNetwork.toString(),
      shortCircuit: true,
    }
  },
})
