// Text-only inference. This program has no import of the corpus builder,
// adjudications, target descriptions, trace scripts or Python references.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { createSession } from '../../public/session.js'
import { createBook } from '../../public/book.js'
import { withTransformer } from '../relations/bridge.js'
import { readRequest } from '../relations/arguments.js'
import { createPlanner, proposals, blocked } from '../relations/planner.js'
import { decode } from '../relations/codec.js'
const lines = readFileSync(process.argv[2], 'utf8').trim().split('\n')
const generate = proposals({ cache: false })
const select = createPlanner({ cache: false })
const rules = createPlanner({ cache: false, learned: false })
const base = createBook({})
const lab = withTransformer(base)
const submit = (planner, text) =>
  createSession(planner).begin({ policy: 'guarded' }).commit(text).visible
function observe(text) {
  const analysis = readRequest(text)
  const pool = generate(analysis).map(({ packet, source }) => ({ source, slots: decode(packet) }))
  assert(pool.length <= 4)
  const index = (planner) => {
    const p = planner(text)
    if (!p) {
      assert.equal(pool.length, 0)
      return -1
    }
    const i = pool.findIndex(({ source }) => source === p.source)
    assert(i >= 0)
    return i
  }
  return {
    blocked: blocked(text),
    analysis: analysis?.facts ?? null,
    pool,
    first: index(select),
    rules: index(rules),
    release: submit(base, text),
    research: submit(lab, text),
  }
}
for (const line of lines) {
  const record = JSON.parse(line)
  assert.deepEqual(Object.keys(record).sort(), ['id', 'text'])
  const { id, text } = record
  assert.equal(id, createHash('sha256').update(text).digest('hex').slice(0, 20))
  const result = observe(text)
  process.stdout.write(JSON.stringify({ id, ...result }) + '\n')
}
