// Separate diagnostic run. Replay archived first offers, including undo and resubmission.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { grades } from '../../execute/traces.mjs'
import { archive, lines, loadRun, nonempty, read, sha } from './common.mjs'
import { report } from './report.mjs'

const [dir, source] = process.argv.slice(2)
assert(source && process.argv.length === 4, 'Usage: node records.mjs OUT RECORDS.jsonl')
const run = loadRun(dir)
const raw = read(source)
const requests = new Map(run.rows.map((r) => [r.id, r.text]))
const records = new Map()
const families = new Map()
for (const row of lines(raw)) {
  const { id, text, fields, output, rows, expected } = row
  assert(requests.has(id) && requests.get(id) === text, 'Mismatched record for ' + id)
  assert(!records.has(id), 'Duplicate record for ' + id)
  assert(['show', 'table', 'list'].includes(output))
  assert(Array.isArray(fields) && fields.length)
  assert(Array.isArray(rows) && rows.length >= 4)
  assert(rows.every((r) => Array.isArray(r) && r.length === fields.length))
  assert(Array.isArray(expected) && expected.length === rows.length)
  records.set(id, row)
  if ('family' in row) {
    assert(nonempty(row.family), 'Invalid family for ' + id)
    if (!families.has(row.family)) families.set(row.family, [])
    families.get(row.family).push(id)
  }
}
assert.equal(records.size, requests.size, 'Missing records')
if (families.size) {
  for (const [family, ids] of families) {
    assert.equal(ids.length, 3, 'Expected three expressions for ' + family)
  }
  assert.equal(records.size, families.size * 3, 'Missing family labels')
}
archive(join(dir, 'records.jsonl'), raw)
report(
  dir,
  run,
  { records: sha(raw) },
  (id, specs) => {
    if (specs.length !== 1 || specs[0].type !== 'program')
      return { hit: false, reason: 'no-program' }
    return grades(specs[0].source, records.get(id))
  },
  families
)
