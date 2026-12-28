// Offline audit can run in CI without data, Python, microphones or network.
// Replay the original labels and the reference/learned/retrieved programs
// with --data=DIR. Use --audio=DIR to authenticate locally generated WAVs.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { englishAudit, checksum } from './audit.js'
import { koreanAudit } from './voice-audit.js'
import { encode, intervals } from './clusters.js'
import { readRows } from './study.js'

const option = (name) =>
  process.argv
    .slice(2)
    .find((v) => v.startsWith('--' + name + '='))
    ?.slice(name.length + 3)
const root = option('results') ?? fileURLToPath(new URL('../results/fields/', import.meta.url))
const data = option('data')
const audioDir = option('audio')
const paths = Object.fromEntries(
  ['text', 'dom', 'standard', 'drafts', 'ko', 'clusters'].map((name) => [
    name,
    join(root, 'test-' + name + '.jsonl'),
  ])
)
const hashes = Object.fromEntries(
  Object.entries(paths).map(([name, file]) => [name, checksum(file)])
)
const goals = new URL('goals.jsonl', import.meta.url)
const english = englishAudit(paths.text, paths.dom, data)
if (data) assert.deepEqual(await encode(paths.text, data), readRows(paths.clusters)[0])
const uncertainty = intervals(paths.text, paths.clusters)
const korean = koreanAudit({ ...paths, typed: paths.ko, goals, audioDir })
const output = { hashes, english, uncertainty, korean }
const target = join(root, 'summary.json')
if (process.argv.includes('--write')) {
  writeFileSync(target, JSON.stringify(output, null, 2) + '\n', { flag: 'wx' })
} else assert.deepEqual(output, JSON.parse(readFileSync(target, 'utf8')))
for (const key of ['primary', 'hard']) {
  const s = english.by[key]
  console.log(
    'Records',
    key,
    s.n,
    'learned',
    s.learned.ok,
    'retrieved',
    s.nearest.ok,
    'p50 and p95 ms',
    s.learned.timing.join(' / ')
  )
}
console.log(
  'Browser',
  english.ui.ok,
  '/',
  english.ui.n,
  'discrepancies',
  english.ui.differences.length
)
console.log('Korean', korean.overall)
console.log('All respective targets met? English', english.passed, 'Korean', korean.passed)
