import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createMachine } from '../../public/program.js'
import { matches } from './exercises.mjs'
import { byID, read, save, lines, sha } from './catalog.mjs'

const inputs = new Set(['text', 'num', 'check'])
function mappings(fields, form) {
  const out = []
  const visit = (slot, used) => {
    if (slot === form.length) {
      out.push(used)
      return
    }
    const n = form[slot]
    const kind = n.format || n.kind
    for (const [i, [type]] of fields.entries()) {
      if (type === kind && !used.includes(i)) visit(slot + 1, [...used, i])
    }
    // Leave unmatched candidate fields untouched. This is never allowed
    // to erase a more complete mapping when reporting strict successes.
    visit(slot + 1, [...used, null])
  }
  visit(0, [])
  const count = (plan) => plan.filter((i) => i !== null).length
  return out.filter((x) => count(x) > 0).sort((a, b) => count(b) - count(a))
}
function projections(view, type) {
  const readings = []
  for (const node of view) {
    if (node.interactive) continue
    const { kind, id } = node
    if (kind === type && kind !== 'table') readings.push({ id, columns: null })
    if (kind === 'table' && type !== 'show') {
      const all = node.headers.map((_, i) => i)
      for (const i of all) {
        if (type === 'list') readings.push({ id, columns: [i] })
        else for (const j of all) if (i !== j) readings.push({ id, columns: [i, j] })
      }
    }
  }
  return readings
}
function value(view, { id, columns }) {
  const x = view.find((node) => node.id === id).value
  return !columns
    ? x
    : x.map((row) => (columns.length === 1 ? row[columns[0]] : columns.map((i) => row[i])))
}
export function testProgram(source, scene, solution) {
  const { side, runs } = solution
  const initial = createMachine(source).view
  const form = initial.filter((x) => inputs.has(x.kind))
  const buttons = initial.filter((x) => x.kind === 'button')
  const readouts = projections(initial, scene.outputs[side])
  const maps = mappings(scene.fields, form)
  const complete = maps.some((m) => m.filter((x) => x !== null).length === scene.fields.length)
  const facts = {
    form: form.map((n) => [n.format || n.kind, n.label]),
    complete,
    buttons: buttons.length,
    readouts: readouts.length,
  }
  const failed = (reason) => ({ ...facts, reason, hit: false, loose: false })
  if (!buttons.length) return failed('no-submit')
  if (!maps.length) return failed('input')
  if (!readouts.length) return failed(complete ? 'display' : 'input')
  let best = 0,
    example
  for (const mapping of maps)
    for (const button of buttons) {
      let possible = readouts
      let checked = 0
      for (const [trial, steps] of runs.entries()) {
        const machine = createMachine(source)
        for (const [i, step] of steps.entries()) {
          if (step.op === 'edit') break
          try {
            if (step.row)
              mapping.forEach((index, k) => {
                if (index !== null) machine.set(form[k].label, step.row[index])
              })
            if (!(step.op === 'undo' ? machine.undo() : machine.press(button.id))) {
              possible = []
              break
            }
            const old = possible
            possible = possible.filter((reading) =>
              matches(value(machine.view, reading), step.expected)
            )
            if (!possible.length) {
              if (checked >= best) {
                example = {
                  trial,
                  step: i + 1,
                  expected: step.expected,
                  observed: value(machine.view, old[0]),
                }
                best = checked
              }
              break
            }
            ++checked
          } catch (e) {
            if (!(e instanceof RangeError || e instanceof SyntaxError)) throw e
            possible = []
            break
          }
        }
        if (!possible.length) break
      }
      if (possible.length) {
        const hit = mapping.filter((x) => x !== null).length === scene.fields.length
        return {
          ...facts,
          hit,
          loose: true,
          reason: hit ? 'match' : 'missing-input',
          mapping,
          button: button.label,
          reading: possible[0],
          checked,
        }
      }
    }
  return {
    ...failed(!complete ? 'input' : best ? 'value-or-state' : 'value-or-control'),
    best,
    example,
  }
}
const totals = (rows, fn) => rows.filter(fn).length
const counts = (xs) =>
  Object.fromEntries([...new Set(xs)].sort().map((k) => [k, xs.filter((v) => v === k).length]))
export function evaluate(dir) {
  const load = (name) =>
    read(dir, name + '.jsonl')
      .trim()
      .split('\n')
      .map(JSON.parse)
  const manifest = JSON.parse(read(dir, 'manifest.json'))
  for (const [name, digest] of Object.entries(manifest.sha256))
    assert.equal(sha(read(dir, name)), digest)
  const cases = new Map(load('cases').map((x) => [x.scene.id, x]))
  const targets = byID(load('targets'))
  const offered = load('observations')
  assert.deepEqual(
    offered.map((x) => x.id),
    load('requests').map((x) => x.id)
  )
  const evals = offered.map(({ id, analysis, blocked, pool, first, rules, release, research }) => {
    const { root, side, action } = targets.get(id)
    const { scene, solutions } = cases.get(root)
    const grade = (source) => testProgram(source, scene, solutions[side])
    const session = (specs) => ({
      offered: !!specs?.length,
      types: specs.map((s) => s.type),
      ...(action === 'build' && specs.length === 1 && specs[0].type === 'program'
        ? grade(specs[0].source)
        : {}),
    })
    const row = {
      id,
      root,
      side,
      action,
      blocked,
      parsed: !!analysis,
      size: pool.length,
      release: session(release),
      research: session(research),
    }
    if (action !== 'build') return row
    assert(first >= -1 && first < pool.length && rules >= -1 && rules < pool.length)
    const results = pool.map(({ source, slots }) => {
      const result = grade(source)
      const write = slots.find((s) => s[0] === 'append' || s[0] === 'upsert')?.[0]
      const ops = slots.map((s) => s[0])
      const absent = Array.from(
        new Set(
          solutions[side].slots
            .map((s) => s[0])
            .filter((op) => !ops.includes(op) && !['edit', 'remove'].includes(op))
        )
      )
      return { ...result, write, absent }
    })
    const stage = !pool.length
      ? 'empty'
      : results.some((r) => r.hit)
        ? results[first].hit
          ? 'match'
          : 'other-choice'
        : results.some((r) => r.loose)
          ? 'missing-input'
          : !results.some((r) => r.complete)
            ? 'input'
            : !results.some((r) => r.readouts)
              ? 'display'
              : !results.some((r) => r.write === solutions[side].write)
                ? 'write'
                : 'logic'
    return { ...row, first, rules, stage, results }
  })
  const builds = evals.filter((r) => r.action === 'build')
  const aggregate = (key) => {
    const rows = evals.filter((x) => x.action === key)
    const pool = totals(rows, (r) => r.size > 0)
    const other = (arm) => ({
      offered: totals(rows, (x) => x[arm].offered),
      ...(key === 'build'
        ? { strict: totals(rows, (x) => x[arm].hit), loose: totals(rows, (x) => x[arm].loose) }
        : {}),
    })
    return {
      n: rows.length,
      parsed: totals(rows, (r) => r.parsed),
      pool,
      blocked: totals(rows, (r) => r.blocked),
      release: other('release'),
      research: other('research'),
    }
  }
  const gate = { denominator: builds.length, needed: 48 }
  for (const key of ['hit', 'loose']) {
    gate[key] = {
      first: totals(builds, (r) => r.results[r.first]?.[key]),
      rules: totals(builds, (r) => r.results[r.rules]?.[key]),
      any: totals(builds, (r) => r.results.some((candidate) => candidate[key])),
    }
  }
  gate.passed = gate.hit.any >= gate.needed
  const report = {
    dataset: manifest.dataset,
    requests: manifest.sha256['requests.jsonl'],
    observations: sha(read(dir, 'observations.jsonl')),
    build: aggregate('build'),
    ask: aggregate('ask'),
    limit: aggregate('limit'),
    stages: counts(builds.map((r) => r.stage)),
    candidates: builds.reduce((sum, row) => sum + row.size, 0),
    gate,
    details: sha(lines(evals)),
  }
  save(dir, 'grading.jsonl', lines(evals))
  save(dir, 'report.json', JSON.stringify(report, null, 2) + '\n')
  return report
}
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]))
  console.log(JSON.stringify(evaluate(process.argv[2]), null, 2))
