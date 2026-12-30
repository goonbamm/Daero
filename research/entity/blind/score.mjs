// No planner imports or inference. Score only the archived first visible arrays.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { archive, lines, loadRun, read, sha } from './common.mjs'
import { report } from './report.mjs'
import { judgments, reviewPacket } from './review.mjs'

const [dir, source] = process.argv.slice(2)
assert(source && process.argv.length === 4, 'Usage: node score.mjs OUT REVIEWS.jsonl')
const run = loadRun(dir)
const criteria = read(join(dir, 'criteria.jsonl'))
const packet = read(join(dir, 'review.jsonl'))
assert.deepEqual(lines(packet), reviewPacket(run, criteria))
const raw = read(source)
const reviews = judgments(run.masked, raw)

archive(join(dir, 'reviews.jsonl'), raw)
report(
  dir,
  run,
  { criteria: sha(criteria), review: sha(packet), reviews: sha(raw) },
  (_, __, key) => {
    const { pass, reason } = reviews.get(key)
    return { hit: pass, reason }
  }
)
