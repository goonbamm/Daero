import { readFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'

const root = fileURLToPath(new URL('../../', import.meta.url))
const d = 'research/flow/'
const work = mkdtempSync(join(tmpdir(), 'flow-verify-'))
const read = (s) => readFileSync(join(root, s), 'utf8')
const data = (k) => JSON.parse(read(d + k + '.json'))
function node(k, ...args) {
  const x = spawnSync(process.execPath, [d + k + '.mjs', ...args], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  if (x.error) throw x.error
  if (x.status !== 0) throw Error(x.stderr)
  return x.stdout
}
const check = (expected, actual) => assert.deepEqual(JSON.parse(actual), data(expected), expected)
for (const file of [
  'sealed.sha256',
  'frozen.sha256',
  'runtime/locked.sha256',
  'frame/locked.sha256',
  'frame/guarded.sha256',
  'guarded/locked.sha256',
]) {
  for (const line of read(d + file)
    .trim()
    .split('\n')) {
    const [hash, name] = line.split('  ')
    if (name.startsWith('dist/') && !process.argv.includes('--built')) continue
    assert.equal(
      createHash('sha256')
        .update(readFileSync(join(root, name)))
        .digest('hex'),
      hash,
      name
    )
  }
}
for (const k of ['pilot', 'phase1', 'contrast', 'predict', 'perturb', 'result'])
  check({ predict: 'predictions', result: 'results' }[k] ?? k, node(k))
assert.equal(node('pass-T'), read(d + 'pass-T.txt'))
for (const g of ['open', 'targeted']) {
  for (const path of ['', 'runtime/', 'frame/', 'guarded/']) {
    const src = path + g
    const first = join(work, g + '-first.json')
    check(
      src + '-summary',
      node(
        'summarize',
        d + src + '-runs.jsonl',
        d + g + '.json',
        ...(path ? [] : ['--first', first])
      )
    )
    if (!path) check(g + '-first', readFileSync(first, 'utf8'))
  }
}
check('runtime/parity', node('runtime/compare'))
check('frame/parity', node('runtime/compare', 'frame'))
check('guarded/parity', node('runtime/compare', 'guarded'))
const inspected = data('frame/check')
const guarded = data('frame/guard').find((x) => x.build === 'guarded')
assert(inspected.pass && guarded.captured && guarded.applied)
assert.equal(inspected.builds[2], read(d + 'guarded/locked.sha256').split(' ')[0])
assert.equal(new Set(inspected.checks.map((x) => x.width)).size, 2)
check('gap-probes', node('gap-probes'))
const actions = data('actions').runs
const pass = data('results').targeted.rows.filter((x) => x.pass)
assert.equal(actions.length, pass.length * 2)
for (const row of pass)
  for (const w of [360, 1280]) {
    const hit = actions.find(
      (x) =>
        x.id === row.id && x.sample === row.sample && x.name === row.name && x.viewport.width === w
    )
    assert(
      hit.sourceMatched &&
        hit.checkpoints.length >= 2 &&
        !hit.errors.length &&
        hit.checkpoints.every((x) => !x.overflow)
    )
  }
const novelty = data('novelty')
assert(novelty.training.withheldVerified && novelty.training.failures === 0)
if (process.argv.includes('--training')) {
  const i = process.argv.indexOf('--training')
  check('novelty', node('novelty', process.argv[i + 1], d + 'predictions.json'))
}
node('voice/verify', d + 'open.json', d + 'voice/traces.jsonl', d + 'voice/paired.jsonl')
check('voice/summary', node('voice/score'))
console.log(
  'Verified locked files, public regressions, browser logs, grades, direct attribution, actions, novelty, voice and runtime comparison.'
)
