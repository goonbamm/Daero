// Post-score intervention on the frozen composer. No prompt parsing or model
// calls. The reconstructed frames are hypotheses, not recovered parser logs.
import assert from 'node:assert/strict'
import { decode } from '../codec.js'
import { compose, roles } from '../compose.js'
import { lower } from '../lower.js'
import { read, sha } from '../field/mask.mjs'
import { make } from '../training/generator.mjs'
import { inspect, prescribed } from '../field/essential.mjs'
import { execute } from '../field/action.mjs'
import { targeted } from './represent/targeted.mjs'
const data = (name) => read(new URL('../field/data/' + name, import.meta.url))
const base = (unit, named = true) => ({ kind: 'number', unit, named })
const jobs = {
  H1a: [base('수량'), {}],
  H1b: [
    { kind: 'tally', named: true },
    { kind: 'number', unit: '수량' },
  ],
  H3a: [base('수량', false), { threshold: 10, outer: 'mean' }],
  H3b: [{ ...base('시간'), threshold: 60 }, { outer: 'mean' }],
  H5b: [
    { ...base('금액'), ranking: true },
    { ranking: false, threshold: 12000 },
  ],
  H6a: [base('금액'), { threshold: 12000 }],
  H6b: [base('시간'), { threshold: 120 }],
}
const settings = Object.entries(roles).reduce(
  (xs, [role, vs]) => xs.flatMap((x) => vs.map((v) => ({ ...x, [role]: v }))),
  [{}]
)
assert.equal(settings.length, 640)

function reproduce(frame, original) {
  for (const { bindings, packet, source } of original) {
    const actual = compose(frame, bindings)
    assert.deepEqual(actual, packet)
    assert.equal(lower(actual).source, source)
  }
  return original.length
}

// Keep all action order, inputs, comparison options, expected values and
// extra rows unchanged. Relabel only the two inputs, write and required view.
function bind(t, slots) {
  const [key, value] = slots
  const write = slots.find(([op]) => ['append', 'upsert'].includes(op))
  const column = t.focus.column
  const displays = slots.filter(([op]) => op === (column == null ? 'show' : 'table'))
  if (key[0] !== 'text' || value[0] !== 'num' || !write || displays.length !== 1) return null
  const label = displays[0][1]
  const fieldNames = new Map([
    [t.slots[0][1], key[1]],
    [t.slots[1][1], value[1]],
  ])
  const rename = (rows) =>
    rows.map(([op, name, ...tail]) => {
      assert(['set', 'press', 'expect'].includes(op))
      if (op === 'set') assert(fieldNames.has(name))
      return [op, op === 'set' ? fieldNames.get(name) : op === 'press' ? write[1] : label, ...tail]
    })
  return { vm: rename(t.vm), extra: rename(t.extra), focus: { ...t.focus, label } }
}
function evaluate(t, frame, original) {
  const needs = prescribed[t.id.slice(0, 2)]
  const programs = new Map()
  let rejected = 0
  for (const edges of settings) {
    try {
      const packet = compose(frame, edges)
      const key = JSON.stringify(packet)
      if (!programs.has(key))
        programs.set(key, { packet, source: lower(packet).source, examples: [] })
      programs.get(key).examples.push(edges)
    } catch (e) {
      if (!(e instanceof SyntaxError)) throw e
      rejected++
    }
  }
  const totals = {
    rejected,
    constructed: settings.length - rejected,
    unique: programs.size,
    operators: 0,
    bindable: 0,
    behavior: 0,
    behaviorAndOperators: 0,
  }
  const matched = []
  const ops = new Set()
  for (const p of programs.values()) {
    const slots = decode(p.packet)
    const names = slots.map(([op]) => op)
    names.forEach((op) => ops.add(op))
    const contains = needs.every((group) => group.some((op) => names.includes(op)))
    if (contains) totals.operators++
    const script = bind(t, slots)
    if (!script) continue
    totals.bindable++
    const check = execute(p.source, script.vm)
    if (!check.pass || !execute(p.source, script.extra).pass) continue
    totals.behavior++
    if (!contains) continue
    totals.behaviorAndOperators++
    const proof = inspect(p.packet, script, needs)
    if (!proof.proven) continue
    const comparisons = p.examples.flatMap((edges) =>
      original.map(({ bindings }, i) => {
        const changes = Object.keys(roles).filter((k) => bindings[k] !== edges[k])
        return { candidate: i + 1, changes, edges }
      })
    )
    const nearest = comparisons.sort((a, b) => a.changes.length - b.changes.length)[0]
    matched.push({
      slots,
      sha256: sha(p.source),
      nearest,
      outputs: check.events.map((e) => e.actual),
      dependencies: proof.witnesses.map((v) => proof.tests[v[0]].change),
    })
  }
  return {
    totals,
    required: needs,
    missingInUnion: needs.filter((xs) => !xs.some((op) => ops.has(op))),
    programsHash: sha([...programs.keys()].sort().join('\n')),
    matched,
  }
}
// Check non-uniqueness within a declared neighborhood, not across all
// possible parser states. Holding the same source labels, jointly vary
// number vs tally, name requirement, comparison direction, rank, literal
// presence and the optional outer reduction.
function ambiguity(t, frame, original, sameFrame) {
  const limits = [null, 1, ...new Set(t.slots.filter(([op]) => op === 'const').map((x) => x[2]))]
  const compatible = []
  let tried = 0
  const bool = [true, false]
  function explore(f) {
    tried++
    try {
      for (const c of original) {
        if (JSON.stringify(compose(f, c.bindings)) !== JSON.stringify(c.packet)) return
      }
    } catch (error) {
      if (error instanceof SyntaxError) return
      throw error
    }
    const probe = evaluate(t, f, original)
    compatible.push({ frame: f, programsHash: probe.programsHash, solutions: probe.matched.length })
  }
  for (const kind of ['number', 'tally'])
    for (const named of bool)
      for (const below of bool)
        for (const ranking of bool)
          for (const threshold of limits)
            for (const outer of [null, ...roles.reducer])
              explore({ unit: frame.unit ?? '수량', kind, named, below, ranking, threshold, outer })
  assert(compatible.length > 0)
  return {
    tried,
    compatible,
    allIdentical: compatible.every((v) => v.programsHash === sameFrame.programsHash),
  }
}
function trainAudit() {
  const examples = make(8192)
  const sha256 = sha(JSON.stringify(examples))
  assert.equal(
    sha256,
    read(new URL('../results/proof-8192.json', import.meta.url)).cohorts.train.sha256
  )
  const facts = examples.map((t) => t.facts)
  const countBy = (fn) =>
    Object.fromEntries(
      Object.entries(Object.groupBy(examples, fn)).map(([k, vs]) => [k, vs.length])
    )
  const limits = facts.flatMap((f) => (f.threshold == null ? [] : [f.threshold]))
  const caps = examples.filter((t) => t.edges.effect === 'cap')
  return {
    sha256,
    rows: examples.length,
    roles: countBy((t) => t.role),
    inputs: countBy((t) => t.facts.kind),
    factKeys: [...new Set(facts.flatMap((f) => Object.keys(f)))].sort(),
    outer: facts.filter((f) => f.outer).length,
    thresholds: {
      n: limits.length,
      distinct: new Set(limits).size,
      min: Math.min(...limits),
      max: Math.max(...limits),
    },
    caps: caps.length,
    namedCaps: caps.filter((t) => t.facts.named).length,
    groupedCaps: caps.filter((t) => t.edges.partition === 'key').length,
  }
}
const controls = data('controls.json.gz')
const score = data('score.json')
const references = targeted()
assert.deepEqual(score.diagnostics.targeted.noMatch, Object.keys(jobs))
const rows = Object.entries(jobs).map(([id, [frame, changes]]) => {
  const t = references.find((r) => r.id === id)
  const { candidates } = controls.rows.find((r) => r.id === id)
  assert.equal(candidates.length, 4)
  const reproduced = reproduce(frame, candidates)
  const sameFrame = evaluate(t, frame, candidates)
  const edited = Object.keys(changes).length
    ? evaluate(t, { ...frame, ...changes }, candidates)
    : null
  const sensitivity = ambiguity(t, frame, candidates, sameFrame)
  const separate = ['H3a', 'H5b'].includes(id)
    ? Object.entries(changes).map(([key, value]) => {
        const only = { [key]: value }
        const single = evaluate(t, { ...frame, ...only }, candidates)
        return {
          only,
          totals: single.totals,
          solutions: single.matched.length,
          hash: single.programsHash,
        }
      })
    : []
  return { id, frame, reproduced, changes, sameFrame, edited, sensitivity, separate }
})
console.log(
  JSON.stringify(
    {
      train: trainAudit(),
      combinations: settings.length,
      reproduced: rows.reduce((n, t) => n + t.reproduced, 0),
      solvedSame: rows.filter((r) => r.sameFrame.matched.length).map((r) => r.id),
      solvedAfterEdits: rows.filter((r) => r.edited?.matched.length).map((r) => r.id),
      rows,
    },
    null,
    2
  )
)
