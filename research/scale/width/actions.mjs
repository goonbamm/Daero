// Post hoc attribution, using the archived logits and the frozen selector.
// No changed cutoff, replacement op, altered answer, or retry.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { makePredictor } from '../../../public/flow.js'

const here = fileURLToPath(new URL('.', import.meta.url))
const sha = (b) => createHash('sha256').update(b).digest('hex')
const goals = JSON.parse(readFileSync(join(here, 'goals.json')))
const lock = sha(readFileSync(join(here, 'lock.json')))
const actions = new Set(['reject', 'calculate', 'toggle', 'append', 'insert', 'increase'])
function read(folder, kind, name) {
  const b = readFileSync(join(folder, kind, name + '.json.gz'))
  return gunzipSync(b, { maxOutputLength: 10_000_000 })
}

// This is the final slot of public/flow.js. The softmax denominator includes
// all op scores, while the winning action must be a permitted terminal op.
function topAction(scores, ops) {
  assert.equal(scores.length, ops.length)
  assert.equal(ops.filter((x) => actions.has(x)).length, actions.size)
  assert(scores.every(Number.isFinite))
  let j = -1
  for (const [i, v] of scores.entries()) if (actions.has(ops[i]) && (j < 0 || v > scores[j])) j = i
  return { action: ops[j], confidence: 1 / scores.reduce((z, s) => z + Math.exp(s - scores[j]), 0) }
}

function trace(folder, name) {
  assert(['published', 'natural403', '228k', '2m', '10m'].includes(name))
  const original = JSON.parse(read(folder, 'predictions', name))
  const buf = read(folder, 'logits', name)
  assert.equal(original.model, name)
  assert.equal(original.lock, lock)
  assert.equal(sha(buf), original.logits)
  const model = JSON.parse(buf)
  assert.deepEqual(
    model.cases.map((c) => c.text),
    goals.map((g) => g.text)
  )
  assert.deepEqual(
    original.rows.map((r) => r.id),
    goals.map((g) => g.id)
  )
  // The existing replay hook replaces only the forward pass. A getter
  // records whether the selector ever consulted a row after text checks.
  const seen = new Set()
  const predict = makePredictor({
    ...model,
    cases: model.cases.map(({ op, ...rest }, i) => ({
      ...rest,
      get op() {
        seen.add(i)
        return op
      },
    })),
  })
  const rows = goals.map(({ id, text }, i) => {
    const { prediction, result } = original.rows[i]
    assert.deepEqual(predict(text), prediction)
    if (!seen.has(i)) {
      assert.equal(prediction, null)
      assert.equal(result, 'declined')
      return { id, step: 'input' }
    }
    const { action, confidence } = topAction(model.cases[i].op[15], model.ops)
    if (prediction) {
      assert.equal(prediction.nodes[15].op, action)
      assert.equal(prediction.confidence, confidence)
      assert.notEqual(action, 'reject')
      assert(confidence >= 0.65)
      assert.notEqual(result, 'declined')
    } else assert.equal(result, 'declined')
    const step = prediction
      ? 'emitted'
      : action === 'reject'
        ? 'reject'
        : confidence < 0.65
          ? 'uncertain'
          : 'graph'
    return { id, step, action, confidence }
  })
  return { name, logits: original.logits, rows }
}

const [base, ...names] = process.argv.slice(2)
assert(
  base && names.length > 0,
  'Use node --import ./research/scale/replay.mjs actions.mjs FOLDER MODEL...'
)
console.log(JSON.stringify(names.map((n) => trace(base, n))))
