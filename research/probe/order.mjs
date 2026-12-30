// Post-hoc sensitivity check. No model runs, remapping, projection search or new offers.
// node research/probe/order.mjs OUTPUT.json
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createMachine } from '../../public/program.js'
import { matches } from '../intent-data/exercises.mjs'
import { keyFor, lines, loadRun, names, read, save, sha } from './blind/common.mjs'

// Keep the original scalar tolerance. Compare the outer dimension positionally,
// including duplicate list items and whole table rows.
function ordered(actual, expected) {
  if (!Array.isArray(expected)) return matches(actual, expected)
  return (
    Array.isArray(actual) &&
    actual.length === expected.length &&
    expected.every((item, i) => ordered(actual[i], item))
  )
}

function project(view, { id, columns }) {
  const node = view.find((n) => n.id === id)
  assert(node && !node.interactive)
  if (!columns) return node.value
  return node.value.map((row) =>
    columns.length === 1 ? row[columns[0]] : columns.map((index) => row[index])
  )
}

function replay(specs, record, grade) {
  const { id, family, fields, rows, expected } = record
  const { mapping, reading } = grade
  assert.equal(keyFor(id, specs), grade.key)
  assert(specs.length === 1 && specs[0].type === 'program')
  const vm = createMachine(specs[0].source)
  const initial = vm.view
  const form = initial.filter((n) => ['text', 'num', 'check'].includes(n.kind))
  const button = initial.find((n) => n.kind === 'button' && n.label === grade.button)
  assert(button)
  assert.deepEqual(
    form.map((n) => [n.format || n.kind, n.label]),
    grade.form
  )
  assert.equal(form.length, mapping.length)
  assert.deepEqual(
    mapping.filter((i) => i !== null).sort((a, b) => a - b),
    fields.map((_, i) => i)
  )
  const extra = grade.form.filter((_, i) => mapping[i] === null)
  let checked = 0
  let failure
  function check(op, i) {
    if (op === 'undo') assert(vm.undo())
    else {
      mapping.forEach((index, k) => {
        if (index !== null) vm.set(form[k].label, rows[i][index])
      })
      assert(vm.press(button.id))
    }
    ++checked
    const actual = project(vm.view, reading)
    // Replay must agree with the original grade even after a strict failure.
    assert(matches(actual, expected[i]), 'Archived hit did not replay at ' + id + '/' + checked)
    if (!failure && !ordered(actual, expected[i])) {
      failure = { id, family, step: checked, op, prefix: i + 1, expected: expected[i], actual }
    }
  }
  rows.forEach((_, i) => check('submit', i))
  check('undo', rows.length - 2)
  check('resubmit', rows.length - 1)
  assert.equal(checked, grade.checked)
  return { id, family, checked, failure, extra }
}

function audit(set) {
  const dir = fileURLToPath(new URL('./results/' + set + '/', import.meta.url))
  const run = loadRun(dir)
  const summary = JSON.parse(read(join(dir, 'summary.json')))
  const raw = read(join(dir, 'records.jsonl'))
  const rawGrades = read(join(dir, 'grades.jsonl'))
  const records = new Map(lines(raw).map((r) => [r.id, r]))
  const grades = lines(rawGrades)
  assert.equal(records.size, run.rows.length)
  assert.deepEqual(
    grades.map(({ id, text }) => ({ id, text })),
    run.rows
  )
  assert.deepEqual(summary.sha256, {
    requests: run.input,
    capture: run.captureHash,
    records: sha(raw),
  })
  const groups = new Map()
  for (const { id, text } of run.rows) {
    const record = records.get(id)
    assert.equal(record.text, text)
    if (set === 'pairs') {
      assert(record.family)
      if (!groups.has(record.family)) groups.set(record.family, [])
      groups.get(record.family).push(id)
    }
  }
  for (const ids of groups.values()) assert.equal(ids.length, 3)
  const methods = {}
  for (const name of names) {
    const hits = grades
      .filter((row) => row[name].hit)
      .map((row) => replay(run.answers[row.id][name], records.get(row.id), row[name]))
    assert.equal(hits.length, summary.methods[name].hit)
    const firstFailures = hits.flatMap((r) => (r.failure ? [r.failure] : []))
    const lostIds = firstFailures.map((r) => r.id)
    const extraFields = hits
      .filter((r) => r.extra.length)
      .map(({ id, family, extra, failure }) => ({ id, family, ordered: !failure, fields: extra }))
    methods[name] = {
      n: grades.length,
      hit: hits.length,
      ordered: hits.length - lostIds.length,
      lostIds,
      steps: hits.reduce((sum, r) => sum + r.checked, 0),
      firstFailures,
      extraFields,
    }
    if (groups.size) {
      const passed = new Set(hits.map((r) => r.id))
      const families = [...groups].filter(([, ids]) => ids.every((id) => passed.has(id)))
      assert.equal(families.length, summary.families.methods[name].hit)
      const lost = families.filter(([, ids]) => ids.some((id) => lostIds.includes(id)))
      methods[name].families = {
        n: groups.size,
        hit: families.length,
        ordered: families.length - lost.length,
        lostIds: lost.map(([family]) => family),
        failedExpressions: Object.fromEntries(
          lost.map(([family, ids]) => [family, ids.filter((id) => lostIds.includes(id))])
        ),
      }
    }
  }
  return { sha256: { ...summary.sha256, grades: sha(rawGrades) }, methods }
}

assert.equal(process.argv.length, 3, 'Usage: node research/probe/order.mjs OUTPUT.json')
const report = {
  scope:
    'Post-hoc audit of archived hits using the original mapping, button and projection. No alternate bindings tested.',
  criterion:
    'Exact output order at every prefix, undo and resubmission. Original scalar tolerance. Extra fields left untouched.',
  records: audit('records'),
  pairs: audit('pairs'),
}
save(process.argv[2], JSON.stringify(report, null, 2) + '\n')
