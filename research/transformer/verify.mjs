// Cross-check the archived evidence. Human first-attempt judgements are in assessment.md.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { infer, propose } from '../../public/transformer.js'

const bytes = (file) => readFileSync(new URL(file, import.meta.url))
const json = (file) => JSON.parse(bytes(file))
const hash = (file) => createHash('sha256').update(bytes(file)).digest('hex')
const predictions = json('predictions.json')
const control = json('controlled.json')
const maps = (rows) => new Map(rows.map((r) => [r.id, r]))
const novelty = maps([...json('novelty.json'), ...json('controlled-novelty.json')])
const programs = maps([...predictions, ...control])
const overlap = json('overlap.json')
assert.equal(novelty.size, 48)
assert.equal(programs.size, 48)
assert.equal(
  hash('../../public/transformer-weights.js'),
  '625650c989c58895fa6e61c484cbad9c53ee40c8ce0f41f94d85ca08132e9297'
)
for (const { id, text, accepted, ...output } of predictions) {
  assert.deepEqual({ ...infer(text) }, output)
  assert.equal(Boolean(propose(text)), accepted)
  assert.deepEqual(overlap.matchedFiles[id], [])
  assert.equal(novelty.get(id).overlap, false)
}
const [meta, ...main] = readRuns('')
const short = readRuns('short-').slice(1)
const controls = readRuns('control-').slice(1)
const [warmInfo, ...warm] = readRuns('warm-')
function readRuns(prefix) {
  const [head, ...rows] = bytes(prefix + 'runs.jsonl')
    .toString()
    .trim()
    .split('\n')
    .map(JSON.parse)
  assert.equal(
    head.goals,
    hash(
      prefix === 'short-'
        ? 'short.json'
        : prefix === 'control-'
          ? 'control-goals.json'
          : 'goals.json'
    )
  )
  assert.equal(new Set(head.css).size, 1)
  assert.equal(rows.length, 6 * head.count)
  for (const [k, r] of rows.entries()) {
    const i = Math.floor(k / 6)
    assert.equal(r.i, i + 1)
    assert.equal(r.j, k % 6)
    assert.equal(r.arm, (i + Math.min(r.j, 5 - r.j)) % 3)
    assert.deepEqual(r.errors, [])
    if (r.route.includes('Transformer')) {
      const model = programs.get(r.id)
      assert.equal(r.arm, 2)
      assert.equal(r.source, model.source)
      assert.ok(propose(model.text))
    }
  }
  return [head, ...rows]
}
assert.equal(meta.html[2], '70afc7daa12c128c30735da493de1f7874b9ab8e24f8505873368d712b5b71cf')
assert.deepEqual(meta.html.slice(0, 2), warmInfo.html.slice(0, 2))
assert.equal(meta.css[2], warmInfo.css[2])
assert.equal(warmInfo.html[2], '16b47ea01fcf1c40a1ec719ac16cbb591f45c4a57237b0e59d1b33f860272a88')
const changed = []
for (const [k, r] of main.entries()) {
  const fields = [
    'arm',
    'id',
    'j',
    'source',
    'tools',
    'declined',
    'route',
    'screen',
    'message',
  ].filter((key) => !isDeepStrictEqual(r[key], warm[k][key]))
  if (fields.length) changed.push({ id: r.id, j: r.j, fields })
}
const actions = json('short-actions.json')
const paired = json('paired-control.json')
for (const r of [actions, paired]) assert.deepEqual(r.html, meta.html)
const compare = (rows, results) => {
  const neural = rows
    .filter((r) => r.j < 3 && r.arm === 2 && r.route.includes('Transformer'))
    .map((r) => r.id)
  const accepted = predictions
    .filter((r) => r.accepted && rows.some((s) => s.id === r.id))
    .map((r) => r.id)
  return {
    accepted,
    neural,
    successful: results.filter((id) => neural.includes(id)),
    novelAccepted: accepted.filter((id) => novelty.get(id).novel),
    novelSuccess: results.filter((id) => neural.includes(id) && novelty.get(id).novel),
  }
}
const mask = (x) => ({ ...x, fields: x.fields.map(({ name, ...rest }) => rest) })
const exact = control.filter((r) => r.passed).map((r) => r.id)
const matching = control
  .filter((r) => r.ir && isDeepStrictEqual(mask(r.ir), mask(r.expected)))
  .map((r) => r.id)
for (const id of exact) assert.equal(novelty.get(id).novel, true)
console.log(
  JSON.stringify(
    {
      primary: compare(main, []), // Manual failure review, see assessment.md
      short: compare(short, actions.summary[2].ids),
      controls: {
        exact,
        matchingWithoutLabels: matching,
        integrated: compare(controls, paired.summary[2].ids).novelSuccess,
      },
      warmReplay: { compared: main.length, changed },
    },
    null,
    2
  )
)
