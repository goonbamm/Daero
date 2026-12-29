// Streaming interface sees exactly one transcript per call.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createSession } from '../../../public/session.js'
import { createBook } from '../../../public/book.js'
import { withTransformer } from '../../relations/bridge.js'
const book = createBook({})
const planners = { release: book, research: withTransformer(book) }
const inputs = readFileSync(process.argv[2], 'utf8').trimEnd().split('\n').map(JSON.parse)
for (const input of inputs) {
  assert.deepEqual(Object.keys(input), ['id', 'prefixes', 'final'])
  const { id, prefixes, final } = input
  const result = { id }
  for (const [name, planner] of Object.entries(planners)) {
    const turn = createSession(planner).begin({ policy: 'guarded' })
    const proposals = []
    for (const text of prefixes) proposals.push(turn.preview(text).visible)
    result[name] = { proposals, commit: turn.commit(final).visible }
  }
  process.stdout.write(JSON.stringify(result) + '\n')
}
