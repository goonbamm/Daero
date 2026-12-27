// The application only gets the request string. The capture process never
// supplies the grading operations, answers, seed or task labels to it.
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { resolve, join } from 'node:path'
import { dataset } from './crossed.js'
import { lines } from './audit.js'
import assert from 'node:assert/strict'

const run = (name, args, opts = {}) =>
  execFileSync(name, args, { maxBuffer: 32 * 1024 * 1024, ...opts })
const read = (path) => readFileSync(path, 'utf8')
export const cases = [
  'research/purpose/development.jsonl',
  'research/purpose/corpus/first.jsonl',
  'research/purpose/corpus/second.jsonl',
]
export const references = () => cases.flatMap((path) => lines(read(path)))
export async function collect(rev, folder, destination) {
  const revision = run('git', ['rev-parse', '--verify', '--end-of-options', rev + '^{commit}'])
    .toString()
    .trim()
  assert.match(revision, /^[a-f0-9]{40}$/)
  const root = mkdtempSync(join(tmpdir(), 'daero-crossed-'))
  run('tar', ['-xf', '-', '-C', root], {
    input: run('git', ['archive', revision, 'public', 'package.json']),
  })
  const { plan } = await import(pathToFileURL(join(root, 'public/index.js')).href)
  const tasks = dataset(folder)
  const generate = ({ request }) => plan(request)?.[0]?.source ?? null
  const sources = tasks.map(generate)
  const known = references().map(generate)
  const result = { revision, sources, known }
  mkdirSync(resolve(destination, '..'), { recursive: true })
  writeFileSync(destination, JSON.stringify(result) + '\n', { flag: 'wx' })
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [rev, folder, destination] = process.argv.slice(2)
  if (!rev || !folder || !destination)
    throw Error('Specify a commit, the corpus directory and a new output file')
  await collect(rev, folder, destination)
}
