// Supplemental raw goals. They are visible to authors and never part of the split.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, closeSync, openSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { createMachine } from '../../../public/program.js'
import { byID, lines, read, save, sha } from '../catalog.mjs'
import { records } from '../build.mjs'
import { matches } from '../exercises.mjs'
import { jsonl } from '../export.mjs'
import { buildOriginal } from './apps.mjs'
import { variants } from './variants.mjs'

const loaded = (file) => records('./original/' + file + '.jsonl')
function calculate(queries) {
  const worker = fileURLToPath(new URL('./oracle.py', import.meta.url))
  const dir = mkdtempSync(resolve(tmpdir(), 'daero-first-'))
  const src = resolve(dir, 'requests'),
    dst = resolve(dir, 'results')
  const fds = []
  try {
    writeFileSync(src, JSON.stringify(queries))
    fds.push(openSync(src, 'r'))
    fds.push(openSync(dst, 'w'))
    const child = spawnSync(process.env.PYTHON || 'python3', ['-B', worker], {
      stdio: [...fds, 'inherit'],
      timeout: 20000,
    })
    assert.ifError(child.error)
    assert.equal(child.status, 0)
    const answers = JSON.parse(readFileSync(dst, 'utf8'))
    assert.equal(answers.length, queries.length)
    return answers
  } finally {
    for (const fd of fds) closeSync(fd)
    rmSync(dir, { recursive: true, force: true })
  }
}
const settings = {
  a01: ['확인일 변경', { 2: '2035-01-03' }],
  b17: ['너비와 간격 변경', { 0: 250, 1: 2 }],
  c11: ['조회월 변경', { 4: '2032-01-01' }],
  d03: ['목적지 변경', { 3: '집' }],
}
// Remove an entity with all its revisions. Individual rows are removed for
// append-only apps. Month, destination, etc. are settings, not record data.
const entityWidth = { a01: 1, b16: 1, b25: 2, c07: 1, c11: 1, c27: 3, d01: 2, d03: 1 }
const single = new Set(['a06', 'a10', 'b32', 'c18'])
function setting(rows, values) {
  const copy = structuredClone(rows)
  Object.assign(copy.at(-1), values)
  return copy
}
function remaining(id, rows) {
  const n = entityWidth[id]
  const rest = n
    ? rows.filter((row) => row.slice(0, n).some((s, i) => s !== rows[0][i]))
    : rows.slice(1)
  const values = Object.keys(settings[id]?.[1] || {}).map((k) => [k, rows.at(-1)[k]])
  return setting(rest, Object.fromEntries(values))
}
function plan(id, rows, queries) {
  const actions = []
  const add = (op, input, history) =>
    actions.push({ op, input, index: queries.push([id, history]) - 1 })
  for (let i = 0; i < rows.length; i++) {
    const history = rows.slice(0, i + 1)
    add('submit', rows[i], history)
    if (i > 0) {
      add('undo', null, rows.slice(0, i))
      add('replay', null, history)
    }
  }
  if (settings[id]) {
    const [name, values] = settings[id]
    add(name, values, setting(rows, values))
    add('undo', null, rows)
  }
  if (id === 'a10') {
    const [first, count] = rows.at(-1)
    add('한 단 더', null, [[first, count + 1]])
    add('undo', null, rows)
  }
  if (!single.has(id)) {
    add('삭제', null, remaining(id, rows))
    add('undo', null, rows)
  }
  return actions
}
function observed(m, id) {
  const node = (s) => m.view.find((n) => n.label === s)
  const out = { value: node('결과').value }
  if (id === 'c11') out.links = node('보강 연결').value
  if (id === 'b17') out.warning = m.view.find((n) => n.kind === 'alert').enabled
  return out
}
function same(id, a, b) {
  if (id === 'c11' && !matches(a.links, b.links)) return false
  if (a.warning !== b.warning) return false
  if (['b17', 'c18', 'd02', 'd07'].includes(id)) {
    return (
      a.value.length === b.value.length && a.value.every((row, i) => matches([row], [b.value[i]]))
    )
  }
  return matches(a.value, b.value)
}
function exercise(app, runs, negative = false) {
  const { source, names, id, submit } = app
  const failures = []
  let checks = 0
  for (const { name, actions } of runs) {
    const m = createMachine(source)
    for (const [step, { op, input, expected }] of actions.entries()) {
      if (negative && op !== 'submit') continue
      if (input) for (const [key, value] of Object.entries(input)) assert(m.set(names[key], value))
      const command = op === 'submit' || op === 'replay' ? submit : op
      assert(command === 'undo' ? m.undo() : m.press(command), id + ' ' + name + ' ' + command)
      const actual = observed(m, id)
      if (!same(id, actual, expected)) failures.push({ name, step: step + 1, op, actual, expected })
      ++checks
    }
  }
  return { checks, failures }
}
function check(id, app, runs) {
  const { checks, failures } = exercise(app, runs)
  assert(!failures.length, id + ' ' + JSON.stringify(failures[0]))
  const negatives = variants(id, app.source).map(({ reason, source }) => {
    const { failures } = exercise({ ...app, source }, runs, true)
    assert(failures.length, id + ' ' + reason)
    return { reason, source, witness: failures[0] }
  })
  assert.equal(negatives.length, 2)
  assert.notDeepEqual(negatives[0].witness, negatives[1].witness, id)
  return { id, checks, runs, negatives }
}
export function original(root) {
  const dest = resolve(root, 'original')
  const goals = jsonl(root, 'ideas.jsonl').filter((x) => x.status === 'keep')
  const key = (s) => sha(s).slice(0, 12)
  const requests = goals
    .map(({ goal: text }) => ({ key: key(text), text }))
    .sort((a, b) => a.key.localeCompare(b.key, 'en'))
  assert.equal(
    sha(lines(requests)),
    '4da3e42490882172538be973d89d6a15545b2c43c81769b3b205c32071ce1afc'
  )
  const estimates = loaded('first-understanding')
  const lookup = new Map(estimates.map((x) => [x.key, x]))
  assert.equal(lookup.size, 56)
  assert.equal(estimates.length, 56)
  const responses = goals.map(({ id, goal, wish }) => {
    const r = lookup.get(key(goal))
    assert(r.purpose.trim() && ['build', 'ask'].includes(r.initial))
    assert.equal(r.initial === 'ask', !!r.question?.trim())
    assert.equal(r.initial === 'ask', r.uncertain.length > 0)
    return { id, ...r, wish }
  })
  const chosen = ['a', 'b', 'c', 'd'].flatMap((a) =>
    responses.filter((r) => r.id.startsWith(a)).slice(0, 4)
  )
  const specs = loaded('contracts'),
    extra = loaded('extra'),
    notes = loaded('refinements')
  for (const items of [specs, extra, notes])
    assert.deepEqual(
      items.map((r) => r.id),
      chosen.map((r) => r.id)
    )
  const apps = specs.map((spec, i) => {
    assert(notes[i].example <= spec.events.length && notes[i].example > 0)
    const text = byID(goals).get(spec.id).goal
    return { ...spec, ...notes[i], text, ...chosen[i], ...buildOriginal(spec) }
  })
  const queries = []
  const trials = apps.map(({ id, events }, i) => {
    const out = []
    for (const [name, rows] of [
      ['base', events],
      ['extra', extra[i].events],
    ]) {
      for (const [suffix, ordered] of [
        ['', rows],
        ['-reverse', rows.toReversed()],
        ['-repeat', [rows[0], ...rows, rows[1]]],
      ]) {
        out.push({ name: name + suffix, actions: plan(id, ordered, queries) })
      }
    }
    return out
  })
  const answers = calculate(queries)
  const evidence = apps.map((app, i) => {
    const runs = trials[i]
    for (const { actions } of runs)
      for (const a of actions) {
        a.expected = answers[a.index]
        delete a.index
      }
    return check(app.id, app, runs)
  })
  const files = { requests, responses, apps, evidence }
  const sha256 = {}
  for (const [k, rs] of Object.entries(files)) {
    const name = k + '.jsonl'
    save(dest, name, lines(rs))
    sha256[name] = sha(read(dest, name))
  }
  const count = (xs) => xs.reduce((s, v) => s + v.events.length, 0)
  const report = {
    usage: 'supplementary · AI review · neither training nor independent evaluation',
    goals: requests.length,
    initial: {
      ask: estimates.filter((r) => r.initial === 'ask').length,
      build: estimates.filter((r) => r.initial === 'build').length,
    },
    examples: apps.length,
    manual: apps.filter((x) => x.manual).map((x) => x.id),
    baseRows: count(specs),
    extraRows: count(extra),
    runs: trials.flat().length,
    checks: evidence.reduce((s, x) => s + x.checks, 0),
    exposed: evidence.reduce((s, x) => s + x.negatives.length, 0),
    sha256,
  }
  assert.equal(report.checks, queries.length)
  save(dest, 'report.json', JSON.stringify(report, null, 2) + '\n')
  return report
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) throw Error('Usage: node original/verify.mjs DATA')
  console.log(original(process.argv[2]))
}
