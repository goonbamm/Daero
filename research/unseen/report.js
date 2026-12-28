// Re-score all action receipts without loading either HTML build. Supply every
// file in execution order. Each hash gets one primary (first) accuracy result.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { digest } from '../fields/corpus.js'
import { quantile, readRows } from '../fields/study.js'
import { gradeRecord } from './records.js'
import { gradeGroup } from './group-check.js'

const graders = { records: gradeRecord, groups: gradeGroup }
const clock = (value) => Number.isFinite(value) && value >= 0

export function audit(questions, file) {
  const [header, ...rows] = readRows(file)
  const goals = readRows(questions)
  assert.ok(Object.hasOwn(graders, header.kind))
  assert.match(header.html, /^[a-f0-9]{64}$/)
  assert.equal(header.goals, digest(readFileSync(questions)))
  assert.equal(rows.length, goals.length)
  assert.ok(rows.length > 0)
  for (const [i, row] of rows.entries()) {
    const question = goals[i]
    const { id, request, sync, frames, reason, passed, firstEffect } = row
    assert.equal(id, question.id)
    assert.equal(request, question.request)
    assert.deepEqual(
      { reason, passed, firstEffect },
      graders[header.kind](question, row),
      String(id)
    )
    if (frames === null) {
      assert.equal(sync, null)
      assert.equal(reason, 'runtime')
      continue
    }
    assert.ok(clock(sync) && clock(frames) && frames >= sync)
    if (reason === null) assert.ok(passed > 0 && clock(firstEffect) && firstEffect >= frames)
    else assert.equal(firstEffect, null)
    let prev = frames
    for (const { ms: at } of row.trace) {
      assert.ok(clock(at) && at >= prev)
      prev = at
    }
  }
  return { header, rows }
}

function timing(rows) {
  const distribution = (subset, key) => {
    const values = subset.map((row) => row[key])
    const missing = values.filter((v) => !clock(v)).length
    // A missing clock invalidates a latency claim, even when other rows passed.
    const at = (q) => (missing ? null : quantile(values, q))
    return { n: values.length, missing, p50: at(0.5), p95: at(0.95) }
  }
  return {
    sync: distribution(rows, 'sync'),
    frames: distribution(rows, 'frames'),
    firstEffect: distribution(
      rows.filter((row) => row.reason === null),
      'firstEffect'
    ),
  }
}

export function summarize(questions, files) {
  const runs = new Map()
  let setup
  for (const file of files) {
    const { header, rows } = audit(questions, file)
    const { html, ...environment } = header
    setup ??= environment
    assert.deepEqual(environment, setup, 'Different hardware, browser or cohort')
    if (!runs.has(html)) runs.set(html, [])
    runs.get(html).push(rows)
  }
  return {
    ...setup,
    builds: [...runs].map(([html, attempts]) => {
      const [first, ...later] = attempts
      const correct = first.filter((row) => row.reason === null)
      const reasons = {}
      for (const { reason } of first) if (reason) reasons[reason] = (reasons[reason] ?? 0) + 1
      return {
        html,
        first: {
          n: first.length,
          correct: correct.length,
          effects: correct.reduce((sum, r) => sum + r.passed, 0),
          within250: correct.filter((r) => r.firstEffect <= 250).length,
          reasons,
          ...timing(first),
        },
        repeats: later.map((rows) => ({
          changed: rows
            .filter((r, i) => r.reason !== first[i].reason || r.passed !== first[i].passed)
            .map((r) => r.id),
          ...timing(rows),
        })),
        pooled: timing(attempts.flat()),
      }
    }),
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [questions, ...files] = process.argv.slice(2)
  if (!files.length)
    throw Error('Usage: node research/unseen/report.js QUESTIONS.jsonl RUN.jsonl [...]')
  console.log(JSON.stringify(summarize(questions, files), null, 2))
}
