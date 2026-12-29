// Supervision for a user's response to a clarification. The model sees one
// snapshot at a time. Full traces and assertions live outside the model input.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMachine } from '../../../public/program.js'
import { encode } from '../../relations/codec.js'
import { lower } from '../../relations/lower.js'
import { byID, read, save, lines, sha } from '../catalog.mjs'
import { jsonl, resultDir } from '../export.mjs'
import { matches } from '../exercises.mjs'
import { columnName } from '../compile.mjs'

const root = process.argv[2]
const dir = join(root, 'train')
const reports = join(root, 'routing')
const gold = read(resultDir, 'routing-report.json')
assert.equal(gold, read(reports, 'report.json'))
const exclusions = new Set(JSON.parse(gold).conservative.hold.union)
const requests = byID(jsonl(dir, 'requests.jsonl'))
const tasks = new Map(
  jsonl(dir, 'targets.jsonl')
    .filter((t) => t.action === 'ask')
    .map((t) => [t.root, t])
)
const mentions = readFileSync(new URL('mentions.txt', import.meta.url), 'utf8')
  .trim()
  .split('\n')
const anchors = new Map(mentions.map((r) => [r.slice(0, 4), r.slice(5).split('|')]))
assert.equal(tasks.size, 128)
assert.equal(anchors.size, 128)
const switches = readFileSync(new URL('switches.jsonl', import.meta.url), 'utf8')
  .trim()
  .split('\n')
  .map(JSON.parse)
assert.equal(new Set(switches.flatMap((x) => [x.withdraw, x.affirm])).size, 32)
const stops = []
const table = new Map()
const traces = [],
  items = []
const clean = (rows) => rows.filter((x) => !exclusions.has(x.root))
function snapshot(id, input, target) {
  const key = sha(JSON.stringify(input)).slice(0, 20)
  const observation = { root: id, input, target }
  if (table.has(key)) assert.deepEqual(table.get(key), observation)
  else table.set(key, observation)
  return key
}
function locations(phrase, text) {
  assert(phrase.length > 0 && phrase.trim() === phrase)
  const spans = []
  for (let j = 0; (j = text.indexOf(phrase, j)) >= 0; j++) {
    spans.push([j, j + phrase.length])
    assert.equal(text.slice(j, j + phrase.length), phrase)
  }
  assert(spans.length, phrase + ' absent from ' + text)
  return spans
}
function build(scene, solutions) {
  const id = scene.id
  const { id: uid, question, branches } = tasks.get(id)
  const request = requests.get(uid).text
  const cues = anchors.get(id)
  const size = scene.fields.length
  assert.equal(cues.length, size)
  // Keep neutral labels throughout this dialogue. For example, whether
  // breaks are paid cannot be inferred before the clarification in T046.
  const rename = { T024: { 1: '반납_기한' }, T046: { 2: '휴게_분' } }
  const names = scene.fields.map((f, i) => rename[id]?.[i] ?? columnName(f))
  const apps = solutions.map(({ source, submit, slots, runs }) => {
    assert.equal(lower(encode(scene.title, slots)).source, source)
    const next = structuredClone(slots)
    names.forEach((name, i) => {
      next[i][1] = name
    })
    const code = lower(encode(scene.title, next)).source
    return { source: code, submit, runs, program: { title: scene.title, slots: next } }
  })
  const declarations = (s) => s.split('\n').slice(0, size + 1)
  const head = declarations(apps[0].source)
  assert.deepEqual(head, declarations(apps[1].source))
  const fields = scene.fields.map(([type, , unit], i) => ({
    type,
    name: names[i],
    unit: unit ?? null,
    phrase: cues[i],
    spans: locations(cues[i], request),
  }))
  const draft = head.concat('show 준비 = "조건을 확인하고 있어요"').join('\n')
  const passive = (m) => {
    assert(!m.view.some((n) => n.interactive || n.label === '결과'))
    assert.equal(m.view.filter((n) => names.includes(n.label)).length, fields.length)
  }
  passive(createMachine(draft))
  const begin = snapshot(id, { request }, { action: 'ask', fields, question })
  items.push({ root: id, requestId: uid, fields, question, draft, begin })
  const answer = (reply, final) => ({ request, question, reply, final })
  const run = (first, mode) => {
    const other = branches[1 - first]
    const start = branches[first]
    const end = mode === 'plain' ? start : other
    const { withdraw, affirm } = switches[(Number(id.slice(1)) * 7 + first * 5) % switches.length]
    const fix = start.reply + ' ' + withdraw
    const text = mode === 'repair' ? fix + ' ' + end.reply : end.reply
    const final = apps[end.side]
    const path = [begin, snapshot(id, answer(start.reply, false), { action: 'preview', fields })]
    if (mode === 'repair') {
      path.push(snapshot(id, answer(fix, false), { action: 'wait', fields }))
      // An endpoint after a retraction must not resurrect the discarded plan.
      // A nearby affirmative ending can contain the same words or negation.
      const reask = snapshot(id, answer(fix, true), { action: 'ask', fields, question })
      const keep = snapshot(id, answer(start.reply + ' ' + affirm, true), {
        action: 'build',
        ...apps[start.side].program,
      })
      stops.push({ root: id, side: start.side, preview: path[1], pending: path[2], reask, keep })
      assert.equal(table.get(reask).target.slots, undefined)
      assert.deepEqual(
        table.get(keep).target,
        table.get(
          snapshot(id, answer(start.reply, true), { action: 'build', ...apps[start.side].program })
        ).target
      )
    }
    path.push(snapshot(id, answer(text, true), { action: 'build', ...final.program }))
    // No executable controls during ambiguity, provisional speech or correction.
    const keys = path.map((k) => table.get(k).target.action)
    assert.equal(keys[0], 'ask')
    assert.equal(keys.at(-1), 'build')
    assert(keys.slice(0, -1).every((v, i) => v !== 'build' && !table.get(path[i]).target.slots))
    // Exercise two independent histories for each episode. The app is only
    // submitted by an explicit test gesture after receiving the final reply.
    const witnesses = []
    for (const trial of [0, 1]) {
      const steps = final.runs[trial]
      const firstRow = steps[0].row
      let machine = createMachine(draft)
      names.forEach((k, j) => assert(machine.set(k, firstRow[j])))
      const retained = () => names.forEach((n, j) => assert.equal(machine.read(n), firstRow[j]))
      for (const key of path.slice(1, -1)) {
        const target = table.get(key).target
        assert.deepEqual(target.fields, fields)
        machine = machine.fork(draft)
        passive(machine)
        retained()
      }
      machine = machine.fork(final.source)
      retained()
      const result = (m) => m.view.find((v) => v.label === '결과').value
      const empty = result(createMachine(final.source))
      assert.deepEqual(result(machine), empty)
      let checks = 0
      for (const step of steps) {
        if (step.op !== 'submit') break
        if (checks > 0) names.forEach((key, k) => assert(machine.set(key, step.row[k])))
        assert(machine.press(final.submit))
        assert(matches(result(machine), step.expected), id + ' · ' + mode)
        if (checks === 0) {
          assert(machine.undo())
          retained()
          assert.deepEqual(result(machine), empty)
          assert(machine.press(final.submit))
          assert(matches(result(machine), step.expected))
        }
        ++checks
      }
      witnesses.push({ trial, input: firstRow, checks, expected: result(machine) })
    }
    traces.push({ root: id, mode, initialSide: start.side, finalSide: end.side, path, witnesses })
  }
  for (const first of [0, 1]) for (const mode of ['plain', 'replace', 'repair']) run(first, mode)
}
for (const { scene, solutions } of jsonl(dir, 'cases.jsonl')) build(scene, solutions)
assert.equal(items.length, 128)
assert.equal(traces.length, 768)
assert.equal(stops.length, 256)
assert.equal(table.size, 128 * 13)
const states = [...table.keys()].sort().map((id) => ({ id, ...table.get(id) }))
const usable = clean(states).map(({ input, target }) => ({ input, target }))
const summary = (states, traces, items) => ({
  roots: items.length,
  roles: items.reduce((s, x) => s + x.fields.length, 0),
  shared: items.filter((x) => new Set(x.fields.map((f) => f.phrase)).size < x.fields.length).length,
  repeated: items.flatMap((x) => x.fields).filter((f) => f.spans.length > 1).length,
  episodes: traces.length,
  stopPairs: items.length * 2,
  uniqueInputs: states.length,
  actions: Object.fromEntries(
    ['ask', 'preview', 'wait', 'build'].map((a) => [
      a,
      states.filter((t) => t.target.action === a).length,
    ])
  ),
  forkAndUndo: traces.reduce((s, x) => s + x.witnesses.length, 0),
  results: traces.flatMap((x) => x.witnesses).reduce((s, x) => s + x.checks, 0),
})
const files = {
  'routing/drafts.jsonl': items,
  'routing/episodes.jsonl': traces,
  'routing/stop-pairs.jsonl': stops,
  'routing/states.jsonl': states,
  'conservative/updates.jsonl': usable,
}
const report = {
  all: summary(states, traces, items),
  conservative: summary(clean(states), clean(traces), clean(items)),
  sha256: Object.fromEntries(Object.entries(files).map(([k, xs]) => [k, sha(lines(xs))])),
}
for (const [name, xs] of Object.entries(files)) save(root, name, lines(xs))
save(reports, 'draft-report.json', JSON.stringify(report, null, 2) + '\n')
console.log(report)
