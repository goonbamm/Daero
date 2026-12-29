// Post-score representation audit only. Nothing here infers a plan from text.
import assert from 'node:assert/strict'
import { compose } from '../compose.js'
import { make } from '../training/generator.mjs'
import { encode, decode } from '../codec.js'
import { numeric } from '../novelty/graph.mjs'
import { read, sha } from '../field/mask.mjs'
import { free } from './represent/free.mjs'
import { targeted } from './represent/targeted.mjs'

const file = (name) => read(new URL(name, import.meta.url))
const omit = new Set(['edit', 'remove', 'show', 'list', 'table'])
const unique = (xs) => [...new Set(xs)].sort()
const levels = ['ops', 'links', 'local']

export function localRule(op, ks, name) {
  const ids = [...new Set(ks)]
  return op + '(' + ks.map((k) => name(k) + '#' + ids.indexOf(k)).join(',') + ')'
}
export function signature(slots, full = false) {
  const remap = new Map()
  const rows = []
  for (const [i, [op, , ...args]] of slots.entries()) {
    if (!full && omit.has(op)) continue
    const ids = numeric(op)
      ? []
      : args.map((k) => {
          assert(remap.has(k), 'No omitted or forward dependency')
          return remap.get(k)
        })
    remap.set(i, rows.length)
    rows.push([op, ...ids])
  }
  const ops = unique(rows.map(([op]) => op))
  // Links alone cannot express unary inputs that have no parents.
  const links = unique([
    ...ops,
    ...rows.flatMap(([op, ...ks]) => ks.map((k) => rows[k][0] + '→' + op)),
  ])
  // Parent alias ids restart at each node, independent of its slot number.
  const local = unique(rows.map(([op, ...ks]) => localRule(op, ks, (k) => rows[k][0])))
  assert(rows.length > 0 && rows.length <= 16)
  return { rows, id: sha(JSON.stringify(rows)), ops, links, local }
}

// Exact minimum support for an already specified set of local signatures.
// At most 16 independent obligations. One selected shape can supply several.
export function cover(wanted, bank) {
  assert(wanted.length <= 16)
  const all = (1 << wanted.length) - 1
  const choices = new Map()
  for (const row of bank) {
    const mask = wanted.reduce((m, key, i) => (row.local.includes(key) ? m | (1 << i) : m), 0)
    if (mask && !choices.has(mask)) choices.set(mask, row.id)
  }
  const solved = new Map([[0, []]])
  function solve(rest) {
    if (solved.has(rest)) return solved.get(rest)
    let best = null
    // Every cover must cover the lowest still-uncovered bit somewhere.
    const first = rest & -rest
    for (const [mask, id] of choices) {
      if (!(mask & first)) continue
      const more = solve(rest & ~mask)
      if (more && (!best || best.length > more.length + 1)) best = [id, ...more]
      if (best?.length === 1) break
    }
    solved.set(rest, best)
    return best
  }
  const selected = solve(all)
  if (selected) {
    const support = bank.filter((x) => selected.includes(x.id)).flatMap((x) => x.local)
    assert(wanted.every((k) => support.includes(k)))
    assert.equal(selected.length, new Set(selected).size)
  }
  return selected
}

function audit(subject, bank) {
  const missing = {}
  for (const key of levels) {
    const observed = new Set(bank.flatMap((row) => row[key]))
    missing[key] = subject[key].filter((v) => !observed.has(v))
  }
  const localFrom = cover(subject.local, bank)
  const same = bank.some((u) => u.id === subject.id)
  if (same) assert.equal(localFrom.length, 1)
  assert.equal(!!localFrom, missing.local.length === 0)
  if (!missing.local.length) assert.equal(missing.links.length, 0)
  if (!missing.links.length) assert.equal(missing.ops.length, 0)
  return { shape: subject.id, same, missing, localFrom }
}
function summarize(rows) {
  const count = (fn) => rows.filter(fn).length
  const misses = (key) => {
    const tally = new Map()
    for (const r of rows)
      for (const term of r.missing[key]) tally.set(term, (tally.get(term) ?? 0) + 1)
    return Object.fromEntries([...tally].sort(([a, n], [b, m]) => m - n || (a < b ? -1 : 1)))
  }
  return {
    n: rows.length,
    covered: Object.fromEntries(levels.map((k) => [k, count((r) => !r.missing[k].length)])),
    same: count((r) => r.same),
    minSources: Object.fromEntries(
      Object.entries(Object.groupBy(rows, (r) => r.localFrom?.length ?? 'missing')).map(
        ([k, group]) => [k, group.length]
      )
    ),
    missing: Object.fromEntries(levels.map((k) => [k, misses(k)])),
    rows,
  }
}
function study(training, manual, auto, full) {
  const bank = [
    ...new Map(
      training.map((slots) => {
        const item = signature(slots, full)
        return [item.id, item]
      })
    ).values(),
  ]
  const run = (cases) =>
    summarize(cases.map(({ id, slots }) => ({ id, ...audit(signature(slots, full), bank) })))
  const leave = bank.map((s) =>
    audit(
      s,
      bank.filter((o) => o !== s)
    )
  )
  assert(leave.every((r) => !r.same))
  return {
    shapes: bank.length,
    dictionary: Object.fromEntries(bank.map((b) => [b.id, b.rows])),
    open: run(manual.filter((t) => !t.id.startsWith('H'))),
    targeted: run(manual.filter((t) => t.id.startsWith('H'))),
    captured: run(auto),
    leaveOneShapeOut: summarize(leave),
  }
}

export function inputs() {
  const examples = make(8192)
  const trainingHash = sha(JSON.stringify(examples))
  const expected = file('../results/proof-8192.json').cohorts.train.sha256
  assert.equal(trainingHash, expected)
  const training = examples.map((t) => decode(compose(t.facts, t.edges)))
  const manual = [...free(), ...targeted()]
  assert.equal(new Set(manual.map((r) => r.id)).size, 25)
  for (const { id, slots } of manual) assert.deepEqual(decode(encode(id, slots)), slots)
  const controls = file('../field/data/controls.json.gz')
  const auto = file('../field/data/score.json')
    .rows.filter((x) => x.arms.lab.success)
    .map((r) => {
      assert(r.arms.lab.direct)
      const source = controls.rows.find((x) => x.id === r.id).candidates[r.chosen]
      return { id: r.id, slots: decode(source.packet) }
    })
  assert.equal(auto.length, 6)
  return { trainingHash, training, manual, auto }
}

if (import.meta.main) {
  const { trainingHash, training, manual, auto } = inputs()
  const data = {
    trainingHash,
    logic: study(training, manual, auto, false),
    full: study(training, manual, auto, true),
  }
  console.log(JSON.stringify(data, null, 2))
}
