// Replay only recorded hypotheses. There are no reference texts or answers in
// this process. Retain the program of every distinct visible preview.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createSession } from '../../../public/session.js'
import { createBook } from '../../../public/book.js'
import { withTransformer } from '../../relations/bridge.js'
const book = createBook({})
const planners = { release: book, research: withTransformer(book) }
function run(planner, prefixes, last) {
  const turn = createSession(planner).begin({ policy: 'guarded' })
  const history = []
  let previous = '[]'
  for (const [ms, text] of prefixes) {
    const { visible } = turn.preview(text)
    const k = JSON.stringify(visible)
    if (k !== previous) {
      history.push([ms, visible])
      previous = k
    }
  }
  return { history, final: turn.commit(last).visible }
}
const data = readFileSync(process.argv[2], 'utf8').trimEnd().split('\n').map(JSON.parse)
assert.equal(data.length, 128)
for (const { id, asr, direct } of data) {
  let before = 0
  for (const [ms, text] of asr.changes) {
    assert(ms > before && ms <= asr.stop && ms % 80 === 0 && typeof text === 'string')
    before = ms
  }
  const pair = {
    id,
    direct: {
      history: direct.changes.map(([ms, r]) => [
        ms,
        r.source ? [{ type: 'program', source: r.source }] : [],
      ]),
      final: direct.last ? [{ type: 'program', source: direct.last }] : [],
    },
  }
  for (const [name, planner] of Object.entries(planners)) {
    pair[name + 'Last'] = run(planner, [], asr.last)
    pair[name + 'Stream'] = run(planner, asr.changes, asr.last)
  }
  process.stdout.write(JSON.stringify(pair) + '\n')
}
