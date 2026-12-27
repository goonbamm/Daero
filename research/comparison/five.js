// Validate complete raw generations and browser receipts offline. No optional dependencies.
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { file, digest } from './deps.js'
import { validateRun } from './report.js'
import { arms } from './score.js'
import { names } from './stats.js'
import { modelTable } from './tables.js'

const read = async (path) =>
  (await readFile(path, 'utf8'))
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s))
const args = process.argv.slice(2).filter((s) => !s.startsWith('--'))
assert.ok(args.length === 0 || args.length === 2)
const answers = args[0] ?? file('../results/comparison/pilot7.jsonl')
const receipts = args[1] ?? file('../results/comparison/replay7.jsonl')
const all = [...arms, 'outline']
const { model, environment, runs } = await validateRun(
  'pilot7.json',
  all,
  await read(answers),
  await read(receipts)
)
assert.equal(model.cases, '967ca11fa3996e6d90b5cbc220129e67536b1263aa8c6f9f8ddf9f860f63c24d')
assert.equal(model.version, '0.3.38')
assert.equal(environment.lock, digest(await readFile(file('package-lock.json'))))
assert.equal(runs.length, 25)
const report = []
for (const ko of [true, false]) {
  const labels = {
    outline: ko ? 'Daero 한 줄 명세' : 'Daero outline',
    ...names,
    genlet: ko ? 'Daero 전체 문법' : 'Daero program',
  }
  const table = modelTable(runs, ko, labels)
  console.log(table + '\n')
  report.push(table)
  if (process.argv.includes('--check')) {
    const path = file(ko ? '../../README.ko.md' : '../../README.md')
    assert.ok(
      (await readFile(path, 'utf8')).includes(table),
      'Check the comparison table in ' + path
    )
  }
}
const compact = (r) =>
  [
    r.arm,
    r.goal,
    r.passed ? 'ordered' : r.independent ? 'by label' : r.byLabel ? 'combined only' : 'failed',
    r.done,
    r.retokenized,
    r.error ?? '',
  ].join(' · ')
if (process.argv.includes('--all')) for (const r of runs) console.log(compact(r))
if (process.argv.includes('--check')) {
  assert.ok((await readFile(file('../../docs/comparison.md'), 'utf8')).includes(report[0]))
  assert.ok((await readFile(file('FIVE.md'), 'utf8')).includes(report[1]))
}
