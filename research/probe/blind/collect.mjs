// Isolated inference. No criteria, judgments, training examples or tests are inputs.
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { cpus } from 'node:os'
import { join } from 'node:path'
import { createSession } from '../../../public/session.js'
import singleModel from '../single.json' with { type: 'json' }
import { createCompose } from '../../compose/planner.mjs'
import { createGuard } from '../../guard/planner.mjs'
import { createProbe } from '../planner.mjs'
import { archive, jsonl, mask, names, read, requests, save, sha, trials } from './common.mjs'

process.env.DAERO_REFERENCE_DATE ||= new Date().toISOString().slice(0, 10)
const [source, dir] = process.argv.slice(2)
assert(dir && process.argv.length === 4, 'Usage: node collect.mjs REQUESTS.jsonl OUT')
const raw = read(source)
const rows = requests(raw)
mkdirSync(dir, { recursive: true })
archive(join(dir, 'requests.jsonl'), raw)
const methods = {
  guard: { planner: createGuard() },
  compose: { planner: createCompose() },
  single: { planner: createProbe({ model: singleModel }) },
  direct: { planner: createProbe({ verify: false }) },
  probe: { planner: createProbe() },
}
try {
  assert.deepEqual(Object.keys(methods), names)
  const answers = Object.create(null)
  const ms = Object.create(null)
  for (const { id } of rows) {
    answers[id] = {}
    ms[id] = Object.fromEntries(names.map((k) => [k, []]))
  }

  // A Williams design for five methods. For each request, each method occupies
  // each position twice, and each directed adjacent pair occurs twice in ten rounds.
  const order = [0, 1, 4, 2, 3]
  for (let t = -1; t < trials; t++) {
    const round = t >= names.length ? order.toReversed() : order
    const shuffled = rows.map((row, i) => ({ ...row, i, sort: sha(JSON.stringify([t, row.id])) }))
    shuffled.sort((a, b) => (a.sort < b.sort ? -1 : a.sort > b.sort ? 1 : 0))
    for (const { id, text, i } of shuffled) {
      for (const offset of round) {
        const method = names[(offset + i + t + names.length) % names.length]
        const start = performance.now()
        const visible = createSession(methods[method])
          .begin({ policy: 'guarded' })
          .commit(text).visible
        const elapsed = performance.now() - start
        if (t === -1) answers[id][method] = visible
        else {
          assert.deepEqual(
            visible,
            answers[id][method],
            'First offer changed: ' + id + '/' + method
          )
          ms[id][method].push(+elapsed.toFixed(6))
        }
      }
    }
  }
  const data = {
    input: sha(raw),
    referenceDate: process.env.DAERO_REFERENCE_DATE,
    node: process.version,
    cpu: cpus()[0].model,
    trials,
    names,
    answers,
    ms,
  }
  const capture = JSON.stringify(data) + '\n'
  const masked = mask(rows, answers)
  save(join(dir, 'capture.json'), capture)
  save(join(dir, 'masked.jsonl'), jsonl(masked))
  console.log(
    'requests',
    rows.length,
    'masked offers',
    masked.length,
    'capture sha256',
    sha(capture)
  )
} finally {
  for (const { planner } of Object.values(methods)) planner.close?.()
}
