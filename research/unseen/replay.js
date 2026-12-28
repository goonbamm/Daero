// Rerun the frozen head-to-head design. Logs are always exclusive to one
// invocation. The app sees a request, never the reference annotations.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { digest } from '../fields/corpus.js'
import { summarize } from './report.js'

const [before, after, output, cohort = 'first'] = process.argv.slice(2)
const index = ['first', 'second', 'final'].indexOf(cohort)
assert.ok(index >= 0)
if (!output)
  throw Error(
    'Usage: node research/unseen/replay.js BASELINE.html CANDIDATE.html NEW_DIRECTORY [first|second|final]'
  )
const fingerprints = [
  '23dbaec2113c92e8ca93848e213a478fcc3e52623b3236a5379053209a44f0e3',
  [
    'dfcfa44fb4425acb58906be90459b195ecc157006256f9dcece54d7e40e99413',
    'dc8a4293a36015c3b2fbcdcb73abdacde89f7d8d3758ac577bc06d5775e38061',
    '19ef4655ced0472ee7a079806ef031a498930f57a12c7d6cabcaef518434fca6',
  ][index],
]
const versions = [before, after]
versions.forEach((file, i) => assert.equal(digest(readFileSync(file)), fingerprints[i]))
mkdirSync(output)
for (const kind of ['records', 'groups']) {
  const script = kind === 'records' ? 'run.js' : 'groups.js'
  const questions = join('research/unseen', ['cases', 'cases2', 'cases3'][index], kind + '.jsonl')
  const files = []
  for (const [i, build] of [0, 1, 1, 0].entries()) {
    const file = join(output, kind + '-' + (i + 1) + '.jsonl')
    execFileSync(
      process.execPath,
      ['research/unseen/' + script, versions[build], questions, file],
      { stdio: 'inherit' }
    )
    files.push(file)
  }
  const audited = summarize(questions, files)
  writeFileSync(join(output, kind + '.json'), JSON.stringify(audited, null, 2) + '\n', {
    flag: 'wx',
  })
  for (const { html, first, pooled } of audited.builds) {
    console.log(
      kind,
      html.slice(0, 8),
      first.correct,
      first.n,
      'first run',
      first.frames,
      'pooled',
      pooled.frames
    )
  }
}
