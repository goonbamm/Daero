import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtempSync, openSync, writeFileSync, readFileSync, closeSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createMachine } from '../../public/program.js'
import { columnName, compile, alternatives } from './compile.mjs'

// Allow other orderings unless order is explicitly part of the contract.
// Never flatten columns, silently deduplicate rows or coerce strings.
export function matches(actual, expected) {
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || actual.length !== expected.length) return false
    const rest = [...actual]
    return expected.every((item) => {
      const index = rest.findIndex((candidate) =>
        Array.isArray(item)
          ? Array.isArray(candidate) &&
            candidate.length === item.length &&
            item.every((v, i) => scalar(candidate[i], v))
          : scalar(candidate, item)
      )
      if (index < 0) return false
      rest.splice(index, 1)
      return true
    })
  }
  return scalar(actual, expected)
}
function scalar(a, b) {
  return typeof b === 'number'
    ? Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) < 1e-7
    : a === b
}

function fieldType(kind, value) {
  if (kind === 'num') return Number.isFinite(value)
  if (kind === 'check') return typeof value === 'boolean'
  if (typeof value !== 'string' || !value.trim()) return false
  if (kind === 'date')
    return /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(value).toISOString().slice(0, 10) === value
  if (kind === 'time') return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)
  return kind === 'text'
}
export function trials(scene) {
  const { fields, events } = scene
  assert(events.length >= 4)
  for (const row of events) {
    assert(row.length === fields.length)
    fields.forEach(([kind], i) =>
      assert(fieldType(kind, row[i]), scene.id + ' invalid value ' + row[i])
    )
  }
  // Additional histories preserve intra-row constraints. A shifted key tests
  // whether the result depends on identity rather than a fixed set of examples.
  const rotated = events.slice(2).concat(events.slice(0, 2))
  const repacked = events.map((row, i) => {
    const [key, ...rest] = row
    if (fields[0][0] === 'text') return ['가상' + (((i + 1) % 3) + 1), ...rest]
    if (fields[0][0] === 'date') {
      const day = new Date(key)
      day.setUTCDate(day.getUTCDate() + 7)
      return [day.toISOString().slice(0, 10), ...rest]
    }
    return row
  })
  return [
    events,
    events.toReversed(),
    [rotated[0], ...rotated, rotated[1]],
    repacked.filter((_, i) => i % 2 === 0).concat(repacked.filter((_, i) => i % 2 === 1)),
    ...(scene.extra || []),
  ]
}

// Simulate user operations on the *history*, independently of the generated
// program. Recompute from scratch in Python for every observed state.
function script(rows, write) {
  const actions = []
  const step = (op, history, row) => actions.push({ op, history, row })
  for (let i = 0; i < rows.length; i++) step('submit', rows.slice(0, i + 1), rows[i])
  step('undo', rows.slice(0, -1))
  step('replay', rows)
  const first = rows[0][0]
  const current = write === 'upsert' ? rows.findLast((r) => r[0] === first) : rows[0]
  const next =
    rows.find((r) => JSON.stringify(r.slice(1)) !== JSON.stringify(current.slice(1))) ||
    rows.find((r) => r[0] !== first)
  assert(next, 'no change available')
  const replacement = write === 'upsert' ? [first, ...next.slice(1)] : next
  assert.notDeepEqual(current, replacement, 'replacement must change stored data')
  const edited = write === 'upsert' ? [...rows, replacement] : [replacement, ...rows.slice(1)]
  step('edit', edited, replacement)
  step('undo', rows)
  step('replay', edited)
  step('remove', write === 'upsert' ? edited.filter((r) => r[0] !== first) : edited.slice(1))
  step('undo', edited)
  return actions
}

function answerTrials(group, scenes, programs) {
  const queries = []
  const plans = {}
  for (const scene of scenes) {
    const id = scene.id
    plans[id] = programs[id].map(([write], side) =>
      trials(scene).map((rows) =>
        script(rows, write).map(({ op, history, row }) => {
          const index = queries.push([id, side, history]) - 1
          return { op, row, index }
        })
      )
    )
  }
  const batch = fileURLToPath(new URL('./oracles/batch.py', import.meta.url))
  // Regular files also work on systems where subprocess pipes are disabled.
  const dir = mkdtempSync(join(tmpdir(), 'daero-oracle-'))
  const src = join(dir, 'queries'),
    result = join(dir, 'answers')
  let answers
  const fds = []
  try {
    writeFileSync(src, JSON.stringify(queries) + '\n')
    fds.push(openSync(src, 'r'))
    fds.push(openSync(result, 'w'))
    const run = spawnSync(process.env.PYTHON || 'python3', ['-B', batch, group], {
      timeout: 20000,
      stdio: [...fds, 'inherit'],
    })
    assert.ifError(run.error)
    assert.equal(run.status, 0, 'oracle failed')
    answers = JSON.parse(readFileSync(result, 'utf8'))
  } finally {
    for (const fd of fds) closeSync(fd)
    rmSync(dir, { recursive: true, force: true })
  }
  assert.equal(answers.length, queries.length)
  for (const sides of Object.values(plans))
    for (const runs of sides)
      for (const steps of runs)
        for (const action of steps) {
          action.expected = answers[action.index]
          assert.notEqual(action.expected, null)
          delete action.index
        }
  return plans
}

function replay(scene, compiled, side, runs, onlySubmit) {
  const output = scene.outputs[side]
  const bad = []
  let checks = 0
  for (const [trial, steps] of runs.entries()) {
    const machine = createMachine(compiled.source)
    const setValues = (row) =>
      scene.fields.forEach((f, i) => assert(machine.set(columnName(f), row[i])))
    const press = (control, index = 0) =>
      assert(machine.press(control, index), 'disabled ' + control)
    for (const [index, { op, row, expected }] of steps.entries()) {
      if (onlySubmit && op !== 'submit') break
      if (op === 'submit' || op === 'edit') {
        if (op === 'edit' && compiled.write === 'append') press('수정')
        setValues(row)
        press(compiled.submit)
      } else if (op === 'replay') press(compiled.submit)
      else if (op === 'undo') assert(machine.undo())
      else if (op === 'remove') press('삭제')
      else throw Error(op)
      const node = machine.view.find((n) => n.label === '결과')
      assert.equal(node.kind, output)
      ++checks
      if (!matches(node.value, expected)) {
        bad.push({ trial, step: index + 1, op, expected, actual: node.value })
      }
    }
  }
  return { checks, bad }
}

function inspect(scene, side, pair, runs) {
  const instruction = pair[side]
  const compiled = compile(scene, instruction)
  const { checks, bad } = replay(scene, compiled, side, runs, false)
  assert.equal(bad.length, 0, scene.id + '-' + side + ' ' + JSON.stringify(bad[0]))
  const counterexamples = []
  // A wrong program must actually run on every input sequence and expose the
  // same kind of result. A disabled control or parser error gets no credit.
  const wrong = new Set()
  for (const { why, variant } of alternatives(instruction, pair[1 - side])) {
    let candidate, differences
    try {
      candidate = compile(scene, variant)
      differences = replay(scene, candidate, side, runs, true).bad
    } catch {
      continue
    }
    if (!differences.length) continue
    const signature = JSON.stringify(
      differences.map(({ trial, step, actual }) => [trial, step, actual])
    )
    if (wrong.has(signature)) continue
    wrong.add(signature)
    counterexamples.push({ why, variant, witness: differences[0] })
    if (counterexamples.length === 2) break
  }
  assert.equal(
    counterexamples.length,
    2,
    scene.id + '-' + side + ' insufficient mutants ' + counterexamples.map((n) => n.why)
  )
  return { side, instruction, ...compiled, runs, checks, counterexamples }
}

export function validate(group, scenes, programs) {
  assert.equal(Object.keys(programs).length, scenes.length)
  const plans = answerTrials(group, scenes, programs)
  const successes = [],
    errors = []
  for (const scene of scenes)
    try {
      const pair = programs[scene.id]
      assert.equal(pair.length, 2)
      const [a, b] = pair.map((_, i) => inspect(scene, i, pair, plans[scene.id][i]))
      const differences = a.runs[0].flatMap(({ op, expected }, i) =>
        op === 'submit' && !matches(expected, b.runs[0][i].expected) ? [i + 1] : []
      )
      assert(differences.length, 'pair did not differ on original events')
      successes.push({ scene, differences, solutions: [a, b] })
    } catch (e) {
      errors.push(scene.id + ' ' + e.message.slice(0, 320) + ' ' + e.stack.split('\n')[1])
    }
  if (errors.length) throw Error(errors.join('\n'))
  return successes
}
