// Record both versions from immutable Git objects. A release ZIP includes
// the recorded outputs and can run the browser checks without Git.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { lines, sha } from './audit.js'
import assert from 'node:assert/strict'

const source = new URL('corpus/paper.jsonl', import.meta.url)
const data = readFileSync(source, 'utf8')
const digest = 'cd97e956172d3c60e66522746055cfbc60b69ae379477f175a78d8aaa6d56c56'
assert.equal(sha(data), digest)
const requests = lines(data)
assert.equal(requests.length, 24)
const revisions = {
  before: 'ba6218395df146db8ab94174786c2035478080f0',
  after: '82fbfe665a81c224e39d917413c192bb62657606',
  retest: 'c020c8f08f1fc031e85f01622f80cebd05788334',
}

async function capture(revision) {
  const base = mkdtempSync(join(tmpdir(), 'daero-notebook-'))
  try {
    const input = execFileSync('git', ['archive', revision, 'public', 'package.json'], {
      maxBuffer: 16 * 1024 * 1024,
    })
    execFileSync('tar', ['-xf', '-', '-C', base], { input })
    const { plan } = await import(pathToFileURL(join(base, 'public', 'index.js')))
    // The model sees no setting, identifier or previous interaction.
    return requests.map(({ id, request }) => ({ id, result: plan(request) }))
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
}
const output = (key) => new URL('../results/purpose/notebook-' + key + '.json', import.meta.url)
export function study(keys = ['before', 'after']) {
  const records = []
  for (const [key, revision] of Object.entries(revisions)) {
    if (!keys.includes(key)) continue
    const file = readFileSync(output(key), 'utf8')
    const block = JSON.parse(file)
    assert.equal(block.hash, digest)
    assert.equal(block.revision, revision)
    assert.deepEqual(
      block.rows.map((r) => r.id),
      requests.map((g) => g.id)
    )
    records.push({ key, revision, rows: block.rows, sha: sha(file) })
  }
  return records
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const recording = process.argv.includes('--record')
  const retest = process.argv.includes('--retest')
  for (const [key, revision] of Object.entries(revisions)) {
    if (recording && (key === 'retest') !== retest) continue
    const rows = await capture(revision)
    const file = JSON.stringify({ revision, hash: digest, rows }, null, 2) + '\n'
    if (recording) writeFileSync(output(key), file, { flag: 'wx' })
    else assert.equal(file, readFileSync(output(key), 'utf8'))
    console.log(key, revision, sha(file))
  }
}
