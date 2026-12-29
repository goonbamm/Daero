// Freeze the action-only read and derive a conservative view, leaving every
// historical source, transcript, observation and original split untouched.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { lists } from './banks.mjs'
import { records } from '../build.mjs'
import { byID, sha, read, save, lines } from '../catalog.mjs'
import { resultDir, jsonl } from '../export.mjs'
const root = process.argv[2]
const folder = join(root, 'routing')
const training = join(root, 'conservative')
const load = (name) => records('./routing/' + name + '.jsonl')
const gold = (key) => JSON.parse(read(resultDir, key + '.json'))
const choices = ['build', 'ask', 'limit']
const rows = []
const manifest = {}
const tags = load('differences')
const flags = load('questions')
const tag = (items, id) => items.find((x) => x.root === id)
for (const { name, source, rows: batch } of lists(root)) {
  const records = load(name)
  assert.equal(batch.length, records.length)
  manifest[name] = { count: records.length, input: sha(source), judgements: sha(lines(records)) }
  for (const [i, { id, action, why }] of records.entries()) {
    const { id: key, text, t, group } = batch[i]
    assert.equal(id, key)
    assert(choices.includes(action))
    assert(typeof why === 'string' && why.trim().length >= 5)
    const different = t.action !== action
    const note = different ? tag(tags, t.root) : action === 'ask' ? tag(flags, t.root) : null
    if (different) assert(note?.kind && note.assessment, t.root)
    rows.push({
      id,
      root: t.root,
      group,
      reader: name,
      text,
      expected: t.action,
      read: action,
      why,
      ...(t.action === 'ask' ? { question: t.question, branches: t.branches } : {}),
      ...(t.action === 'limit' ? { missing: t.missing, reply: t.reply } : {}),
      ...(note ? { kind: different ? note.kind : 'options', assessment: note.assessment } : {}),
    })
  }
}
assert.equal(byID(rows).size, 448)
const flat = rows.toSorted((a, b) => (a.id < b.id ? -1 : 1))
const disputes = flat.filter((x) => x.read !== x.expected)
const more = flat.filter((x) => x.kind === 'options')
const roots = (rs) => rs.map((x) => x.root).sort()
assert.deepEqual(roots(disputes), roots(tags))
assert.deepEqual(roots(more), roots(flags))
assert(more.every((x) => x.read === 'ask' && x.expected === 'ask'))
const n = (xs, p) => xs.filter(p).length
const choicesMap = (f) => Object.fromEntries(choices.map((k) => [k, f(k)]))
function tally(xs) {
  const agreed = n(xs, (x) => x.read === x.expected)
  return {
    n: xs.length,
    agree: agreed,
    disagree: xs.length - agreed,
    matrix: choicesMap((want) =>
      choicesMap((got) => n(xs, (x) => x.expected === want && x.read === got))
    ),
    differentQuestion: n(xs, (x) => x.kind === 'options'),
  }
}
const holes = gold('profile-report').train.isolated.skip
const conflicts = roots(disputes.filter((x) => x.group === 'train'))
const questionFlags = roots(more.filter((x) => x.group === 'train'))
const remove = [...new Set([...holes, ...conflicts, ...questionFlags])].sort()
const allowed = new Set()
const train = join(root, 'train')
const targets = byID(jsonl(train, 'targets.jsonl'))
for (const t of targets.values()) if (!remove.includes(t.root)) allowed.add(t.root)
assert.equal(allowed.size + remove.length, 128)
const files = {}
const address = (text) => targets.get(sha(text).slice(0, 20)).root
function materialize(key, count) {
  const name = key + '.jsonl'
  assert.equal(sha(read(train, name)), gold('export-report').sha256['train/' + name])
  const origin = key === 'followups' ? (x) => address(x.history[0]) : (x) => address(x.input)
  const rows = jsonl(train, name).filter((x) => allowed.has(origin(x)))
  const coverage = new Map()
  for (const x of rows) coverage.set(origin(x), (coverage.get(origin(x)) || 0) + 1)
  assert.deepEqual([...coverage.keys()].sort(), [...allowed].sort())
  assert([...coverage.values()].every((t) => t === count))
  save(training, name, lines(rows))
  files[name] = { rows: rows.length, sha256: sha(lines(rows)) }
  return rows
}
const examples = materialize('examples', 8)
materialize('followups', 2)
materialize('comparisons', 12)
const profiles = jsonl(train, 'profiles.jsonl').filter((x) => allowed.has(x.root))
const devForms = new Set(jsonl(join(root, 'dev'), 'profiles.jsonl').map((x) => x.core))
assert(!profiles.some((x) => devForms.has(x.core)))
assert.equal(profiles.length, allowed.size * 2)
const numbers = (xs) => new Set(xs.map((x) => x.core)).size
const details = profiles.filter((x) => !x.ambiguous)
const summary = {
  observers: 'one AI reading per prompt, no human ratings',
  manifest,
  all: tally(flat),
  dev: tally(flat.filter((x) => x.group === 'dev')),
  train: tally(flat.filter((x) => x.group === 'train')),
  causes: Object.fromEntries(
    [...new Set(tags.map((t) => t.kind))].sort().map((k) => [k, n(tags, (x) => x.kind === k)])
  ),
  conservative: {
    hold: { shared: holes, action: conflicts, options: questionFlags, union: remove },
    roots: allowed.size,
    first: examples.length,
    counts: choicesMap((k) => n(examples, (x) => x.target.action === k)),
    programs: profiles.length,
    forms: numbers(profiles),
    resolvedForms: numbers(details),
    links: new Set(profiles.flatMap((x) => x.edges)).size,
    files,
  },
  ratings: sha(lines(flat)),
}
save(folder, 'ratings.jsonl', lines(flat))
save(folder, 'report.json', JSON.stringify(summary, null, 2) + '\n')
console.log(JSON.stringify(summary, null, 2))
