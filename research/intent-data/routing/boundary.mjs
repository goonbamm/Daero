// Same external noun, different actor. An auxiliary task only.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { records } from '../build.mjs'
import { byID, sha, norm, save, lines, read } from '../catalog.mjs'
import { jsonl } from '../export.mjs'
const root = process.argv[2]
const dir = join(root, 'conservative')
const train = join(root, 'train')
const output = join(dir, 'boundary')
const requests = byID(jsonl(train, 'requests.jsonl'))
const targets = jsonl(train, 'targets.jsonl')
const cases = new Map(jsonl(train, 'cases.jsonl').map((c) => [c.scene.id, c]))
const assignment = new Map(jsonl(dir, 'groups.jsonl').map((x) => [x.root, x.fold]))
const mask = (s) => norm(s).replace(/\p{N}+/gu, '0')
const seen = new Set(
  [...requests.values(), ...jsonl(join(root, 'dev'), 'requests.jsonl')].map((x) => mask(x.text))
)
for (const { goal } of jsonl(root, 'ideas.jsonl')) seen.add(mask(goal))
const edits = records('./routing/boundary.jsonl')
const revised = records('./reviews/boundary-edits.jsonl')
const firstDraft = process.argv[3] === '--initial'
assert.equal(new Set(revised.map((r) => r.root)).size, revised.length)
for (const r of revised) {
  const row = edits.find((x) => x.root === r.root)
  assert.equal(row.manual, r.manual)
  assert.notEqual(r.manual, r.before)
  if (firstDraft) row.manual = r.before
}
assert.deepEqual(
  edits.map((r) => r.root),
  [...assignment.keys()].sort()
)
const classes = ['device', 'external', 'extract', 'write']
const pairs = [],
  data = []
const span = (input, phrase) => {
  const at = input.indexOf(phrase)
  assert(phrase.length > 0 && at >= 0 && at === input.lastIndexOf(phrase))
  return [at, at + phrase.length]
}
for (const { root: key, anchor, cue, manual, requires } of edits) {
  const original = targets.filter((t) => t.root === key && t.action === 'limit')
  assert.equal(original.length, 1)
  const { id, manualSide } = original[0]
  const { text } = requests.get(id)
  const [start, end] = span(text, cue)
  const variant = text.slice(0, start) + manual + text.slice(end)
  assert.equal(variant.trim(), variant)
  assert(!/[\n\r\t]|  /.test(variant))
  assert(requires.length && requires.every((c) => classes.includes(c)))
  assert.deepEqual(requires, [...new Set(requires)].sort())
  assert(anchor.length >= 2 && cue.includes(anchor) && manual.includes(anchor))
  assert(!seen.has(mask(variant)), key)
  seen.add(mask(variant))
  const fold = assignment.get(key)
  const pair = cases.get(key)
  assert(pair.solutions[manualSide]?.source)
  const item = (input, phrase, tags) => ({
    input,
    target: { requires: tags, span: span(input, phrase) },
  })
  const orig = item(text, cue, requires)
  const local = item(variant, manual, [])
  const actions = [orig, local]
  for (const row of actions) {
    // Shuffle by observed text only. No label, pairing hint or ordering signal.
    const digest = sha(row.input)
    data.push({ row, digest, key, fold })
  }
  pairs.push({
    root: key,
    fold,
    id,
    anchor,
    cue,
    requires,
    manual,
    manualSide,
    localID: sha(variant).slice(0, 20),
  })
}
data.sort((a, b) => (a.digest < b.digest ? -1 : 1))
assert.equal(new Set(data.map((e) => e.digest)).size, 160)
const rows = lines(data.map((x) => x.row))
const groups = lines(
  data.map(({ row, key, fold }, i) => ({
    file: 'boundary.jsonl',
    line: i + 1,
    sha256: sha(JSON.stringify(row)),
    root: key,
    fold,
  }))
)
const scores = {}
for (const [name, f] of Object.entries({
  length: (s) => s.length,
  firstPerson: (s) => Number(/내가|제가/.test(s)),
  honorific: (s) => Number(s.endsWith('요.')),
  punctuation: (s) => s.match(/[?.!,·]/g)?.length || 0,
  spaces: (s) => s.split(/\s+/).length,
})) {
  // Each task sees both texts. Fit the orientation only on the other folds.
  const rows = edits.map((x) => {
    const [ext, local] = [true, false].map(
      (b) =>
        data.find((r) => r.key === x.root && Boolean(r.row.target.requires.length) === b).row.input
    )
    return { diff: f(ext) - f(local), fold: assignment.get(x.root) }
  })
  let correct = 0,
    ties = 0
  for (const r of rows) {
    const orientation = rows.filter((v) => v.fold !== r.fold).reduce((a, v) => a + v.diff, 0)
    const s = r.diff * orientation
    if (s > 0) correct++
    if (!s) ties++
  }
  scores[name] = { correct, ties, rate: (correct + ties / 2) / rows.length }
  if (!firstDraft) {
    // A fixed direction is useful when small differences flip across folds.
    const greater = rows.filter((r) => r.diff > 0).length
    const equal = rows.filter((r) => r.diff === 0).length
    scores[name].fixedExternalLarger = { greater, equal, rate: (greater + equal / 2) / rows.length }
  }
}
const manifest = {
  pairs: pairs.length,
  rows: data.length,
  primaryGroups: sha(read(dir, 'groups.jsonl')),
  files: { 'boundary.jsonl': sha(rows), 'groups.jsonl': sha(groups) },
}
if (!firstDraft) {
  save(output, 'boundary.jsonl', rows)
  save(output, 'groups.jsonl', groups)
  save(output, 'manifest.json', JSON.stringify(manifest, null, 2) + '\n')
}
const evidence = lines(pairs)
const report = {
  ...manifest,
  folds: [0, 1, 2, 3, 4].map((k) => pairs.filter((x) => x.fold === k).length),
  counts: Object.fromEntries(
    classes.map((c) => [c, pairs.filter((p) => p.requires.includes(c)).length])
  ),
  multi: pairs.filter((x) => x.requires.length > 1).map((x) => x.root),
  scores,
  sha256: sha(evidence),
}
if (!firstDraft) save(join(root, 'routing'), 'boundary-pairs.jsonl', evidence)
save(
  join(root, 'routing'),
  firstDraft ? 'boundary-first.json' : 'boundary-report.json',
  JSON.stringify(report, null, 2) + '\n'
)
console.log(report)
