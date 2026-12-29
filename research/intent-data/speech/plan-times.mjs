// Replay without access to target actions or reference texts.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createSession } from '../../../public/session.js'
import { createBook } from '../../../public/book.js'
import { withTransformer } from '../../relations/bridge.js'
const book = createBook({})
const planners = { release: book, research: withTransformer(book) }
function one(planner, signal) {
  let t = performance.now()
  const turn = createSession(planner).begin({ policy: 'guarded' })
  const cost = () => Math.round(1000 * (performance.now() - t))
  const us = [cost()]
  const history = []
  let last = '[]'
  for (const [time, text] of signal.changes) {
    t = performance.now()
    const { visible } = turn.preview(text)
    us.push(cost())
    const key = JSON.stringify(visible)
    if (key !== last) {
      history.push([time, visible])
      last = key
    }
  }
  t = performance.now()
  const final = turn.commit(signal.last).visible
  us.push(cost())
  return { history, final, us }
}
const files = readFileSync(process.argv[2], 'utf8').trim().split('\n').map(JSON.parse)
assert.equal(files.length, 128)
for (const planner of Object.values(planners)) one(planner, files[0].full.asr)
for (const [i, record] of files.entries()) {
  const out = { id: record.id, full: {}, auto: {} }
  const order = [
    ['auto', 'research'],
    ['full', 'release'],
    ['auto', 'release'],
    ['full', 'research'],
  ]
  const offset = (i + Math.floor(i / 4)) % 4
  for (const [mode, route] of [...order.slice(offset), ...order.slice(0, offset)])
    out[mode][route] = one(planners[route], record[mode].asr)
  process.stdout.write(JSON.stringify(out) + '\n')
}
