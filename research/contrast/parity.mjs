import assert from 'node:assert/strict'
import { predictor } from '../probe/network.mjs'
import { readIntent } from './reader.mjs'
import plain from './plain.json' with { type: 'json' }
import paired from './paired.json' with { type: 'json' }
import parity from './results/parity.json' with { type: 'json' }
for (const [name, f] of Object.entries({
  plain: predictor(plain),
  paired: predictor(paired),
  review: readIntent,
})) {
  for (const [text, expected] of parity[name]) assert.deepEqual(f(text).indices, expected, text)
  console.log(name, parity[name].length, 'sampled PyTorch predictions match')
}
