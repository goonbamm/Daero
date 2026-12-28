// Reproduce the evidence from immutable browser logs, without rerunning timings.
// --full also regenerates the training/development data and the VM fingerprints.
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
const dir = fileURLToPath(new URL('.', import.meta.url))
const root = fileURLToPath(new URL('../../', import.meta.url))
const work = mkdtempSync(join(tmpdir(), 'daero-verify-'))
const read = (name) => readFileSync(join(dir, name), 'utf8')
const data = (name) => JSON.parse(read(name + '.json'))
const python = process.env.PYTHON || 'python3'
function run(program, args) {
  const out = spawnSync(program, args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, cwd: root })
  if (out.error || out.status !== 0) throw Error(out.stderr || out.error || 'Child failed')
  return out.stdout
}
function check(name, contents) {
  assert.deepEqual(JSON.parse(contents), data(name), name)
}
const node = (file, ...args) => run(process.execPath, [join(dir, file + '.mjs'), ...args])
const all = []
const hashes = read('frozen.sha256')
  .trim()
  .split('\n')
  .map((line) => line.split('  '))
for (const [digest, name] of hashes)
  assert.equal(
    createHash('sha256')
      .update(readFileSync(join(root, name)))
      .digest('hex'),
    digest
  )
for (const part of ['open', 'targeted']) {
  const first = join(work, part + '-first.json')
  const goals = join(dir, part + '.json')
  check(
    part + '-summary',
    node('summarize', join(dir, part + '-runs.jsonl'), goals, '--first', first)
  )
  check(part + '-predictions', node('predict', goals, first))
  check(part + '-actions', node(part + '-actions'))
  const report = data(part + '-summary')
  assert.equal(report.html[2], hashes[0][0])
  assert(report.cssEqual)
  assert.deepEqual(report.changedOnRepeat, [])
  for (const arm of report.measures) {
    assert.deepEqual(arm.errors, [])
    assert.equal(arm.overflowDesktop + arm.overflowMobile, 0)
  }
  all.push(...data(part + '-predictions'))
}
check('manual', node('manual'))
const novelty = data('novelty')
assert(novelty.training.withheldVerified)
assert.equal(novelty.training.failures, 0)
assert.equal(novelty.predictions.length, 24)
const overlap = data('overlap')
assert.equal(overlap.distinct, 24)
assert.equal(overlap.exactTraining.length + overlap.exactDev.length, 0)
assert.deepEqual(overlap.matchedFiles, {})
const accepted = data('targeted-actions').summary[2]
const goals = data('open-actions').passed
const successfulNovel = novelty.predictions.filter(
  (p) => p.novel && (accepted.directWiring.includes(p.id) || goals.wiring.includes(p.id))
)
const margins = data('open-summary').deltas[2]
assert.equal(margins.reference, 'graph')
const speed = margins.medianMs <= 5 && margins.p95Ms <= 10
const better = goals.wiring.length > Math.max(goals.graph.length, goals.baseline.length)
if (process.argv.includes('--full')) {
  const generate = (...args) => run(python, [join(dir, 'data.py'), work, ...args])
  check('corpus', generate())
  check('overlap', generate(overlap.revision, join(dir, 'open.json'), join(dir, 'targeted.json')))
  check('dev', node('dev', work))
  writeFileSync(join(work, 'predictions.json'), JSON.stringify(all))
  check('novelty', node('novelty', join(work, 'targets.jsonl'), join(work, 'predictions.json')))
  check('collision', node('collision', join(work, 'targets.jsonl')))
}
console.log(
  JSON.stringify(
    {
      open: goals,
      targeted: accepted,
      openTimingPassed: speed,
      successfulNovel,
      advance: speed && better && successfulNovel.length > 0,
      full: process.argv.includes('--full'),
    },
    null,
    2
  )
)
