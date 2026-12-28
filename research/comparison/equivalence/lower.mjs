// Use the original admission code and the original compilers. No model,
// DOM or code execution. OpenUI captions have a separate recorded replay.
import { readFileSync } from 'node:fs'
import { mountable } from '../score.js'
import { spec } from '../transfer/score.mjs'
import { quoted } from '../six/labels.mjs'

const replies = JSON.parse(readFileSync(0, 'utf8'))
const lowered = replies.map(({ three, arm, raw, supplemental }) => {
  if (supplemental) {
    if (arm !== 'openui') throw new Error('Unexpected supplemental format')
    return quoted(raw, three)
  }
  return (three ? spec : mountable)(arm, raw)
})
console.log(JSON.stringify(lowered))
