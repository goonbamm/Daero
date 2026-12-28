// Guard the separation between authoring, freezing and grading.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const local = (file) => readFileSync(new URL(file, import.meta.url), 'utf8')
const git = (...args) => execFileSync('git', args, { maxBuffer: 10_000_000 })
for (const [from, to] of [
  ['ef913a2', '69a6459'],
  ['69a6459', '01ac4f9'],
  ['01ac4f9', '0d0f01a'],
])
  git('merge-base', '--is-ancestor', from, to)
git(
  'diff',
  '--exit-code',
  '01ac4f9',
  'HEAD',
  '--',
  'public',
  'scripts/build.js',
  'research/tiny/train.py',
  'research/tiny/data.py',
  'research/tiny/run.mjs'
)
git(
  'diff',
  '--exit-code',
  '0d0f01a',
  'HEAD',
  '--',
  'research/tiny/goals.json',
  'research/tiny/rubric.md',
  'research/tiny/author.jsonl'
)
const raw = local('author.jsonl').trim().split('\n').map(JSON.parse)
const prompts = JSON.parse(local('goals.json'))
assert.deepEqual(
  prompts,
  raw.flatMap((batch) =>
    batch.text
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 6)
      .map((text) => ({ text, seed: batch.seed }))
  )
)
assert.equal(prompts.length, 24)
const [meta, ...runs] = local('runs.jsonl').trim().split('\n').map(JSON.parse)
assert.equal(meta.css[0], meta.css[1])
assert.equal(runs.length, 96)
for (const [i, path] of process.argv.slice(2).entries()) {
  const file = readFileSync(path)
  assert.equal(createHash('sha256').update(file).digest('hex'), meta.html[i])
}
const actions = JSON.parse(local('steps.json'))
const proof = local('actions.jsonl').trim().split('\n').map(JSON.parse)
assert.deepEqual(
  proof.map(({ i, arm, actions }) => ({ i, arm, actions })),
  actions
)
for (const row of proof) {
  assert.ok(!row.error)
  assert.equal(row.trace.length, row.actions.length + 1)
}
console.log(
  'Verified frozen code, raw questions, 96 page loads and',
  proof.length,
  'interaction traces'
)
