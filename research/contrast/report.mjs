// Read-only offline explorer. Generated DSL is displayed as inert text.
import { readFileSync, writeFileSync } from 'node:fs'
import { read, lines, loadRun, names } from './blind/common.mjs'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
const local = (f) => new URL(f, import.meta.url)
const json = (f) => JSON.parse(read(local('results/' + f + '.json')))
const items = (f) => lines(read(local('results/' + f + '.jsonl')))
const index = (rows) => Object.fromEntries(rows.map((r) => [r.id, r]))
const data = {
  decisions: index(items('decisions')),
  labels: index(items('roles')),
  sets: {},
  names,
}
for (const set of ['free', 'pairs']) {
  const run = loadRun(fileURLToPath(local('results/' + set)))
  const summary = json(set + '/summary'),
    cases = items(set + '/grades'),
    questions = index(items('prompts/' + set))
  assert.equal(summary.sha256.capture, run.captureHash)
  for (const r of cases) {
    assert.equal(questions[r.id].text, r.text)
    assert.equal(data.decisions[r.id].set, set)
  }
  for (const k of names) assert.equal(summary.methods[k].hit, cases.filter((r) => r[k].hit).length)
  data.sets[set] = { summary, cases, questions, answers: run.answers }
}
writeFileSync(
  process.argv[2],
  readFileSync(local('report.html'), 'utf8').replace('__DATA__', () =>
    JSON.stringify(data).replaceAll('<', '\\u003c')
  )
)
