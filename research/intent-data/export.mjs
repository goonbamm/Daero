// Export a training view which has no answer-side IDs or information from later turns.
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { encode } from '../relations/codec.js'
import { lower } from '../relations/lower.js'
import { byID, read, save, lines, sha, discover } from './catalog.mjs'
import { records } from './build.mjs'
export const resultDir = fileURLToPath(new URL('./results/', import.meta.url))
export const jsonl = (dir, file) => read(dir, file).trim().split('\n').map(JSON.parse)
function loadVerified(root, split) {
  const dir = resolve(root, split)
  const manifest = read(resultDir, split + '-manifest.json')
  assert.equal(read(dir, 'manifest.json'), manifest)
  for (const [file, digest] of Object.entries(JSON.parse(manifest).sha256))
    assert.equal(sha(read(dir, file)), digest)
  const scenes = new Map(jsonl(dir, 'cases.jsonl').map((x) => [x.scene.id, x]))
  const requests = byID(jsonl(dir, 'requests.jsonl'))
  const targets = jsonl(dir, 'targets.jsonl')
  const prompt = (t) => requests.get(t.id).text
  return { scenes, targets, prompt, manifest, dir }
}
function program({ scene, solutions }, side) {
  const { slots, source } = solutions[side]
  assert.equal(lower(encode(scene.title, slots)).source, source)
  return { action: 'build', title: scene.title, slots }
}
export function crossing(options, correct) {
  assert.equal(options.length, 2)
  assert([0, 1].includes(correct))
  return [0, 1].map((first) => ({
    options: [options[first], options[1 - first]],
    choice: first === correct ? 0 : 1,
    weight: 0.5,
  }))
}
function order(key, items, getId) {
  const ranks = items.map((item) => [sha(key + '/' + getId(item)), item])
  assert.equal(new Set(ranks.map((x) => x[0])).size, items.length)
  return ranks.sort(([a], [b]) => (a < b ? -1 : 1)).map((x) => x[1])
}
function answer(t, pair) {
  switch (t.action) {
    case 'ask':
      return { action: 'ask', question: t.question }
    case 'limit':
      return { action: 'limit', missing: t.missing, reply: t.reply }
    case 'build':
      return program(pair, t.side)
    default:
      throw Error(t.action)
  }
}
export function exportData(root) {
  const { scenes, targets, prompt, manifest, dir } = loadVerified(root, 'train')
  const seed = read(resultDir, 'review-seed.txt').trim()
  assert.match(seed, /^[\da-f]{48}$/)
  const first = [],
    follow = [],
    either = []
  for (const t of targets) {
    const pair = scenes.get(t.root)
    const input = prompt(t)
    assert.equal(sha(input).slice(0, 20), t.id)
    first.push({ input, target: answer(t, pair) })
    if (t.action === 'ask')
      for (const { reply, side } of t.branches)
        follow.push({ history: [input, t.question, reply], target: program(pair, side) })
    if (t.action === 'build') {
      const options = [program(pair, 0), program(pair, 1)]
      assert.notDeepEqual(...options)
      for (const example of crossing(options, t.side)) {
        assert.deepEqual(example.options[example.choice], first.at(-1).target)
        either.push({ input, ...example })
      }
    }
  }
  const sorted = (rows) => order('daero-intent-v1', rows, (x) => JSON.stringify(x))
  const examples = lines(sorted(first))
  const followups = lines(sorted(follow))
  // These optional rows represent an artificial forced-choice exercise only.
  // One comparison repeated in both orders, never two training requests.
  const pairs = lines(sorted(either))
  const sampled = order(seed + '/root', [...scenes.keys()], (id) => id).slice(0, 60)
  const rows = sampled.map((id) => {
    const options = targets.filter((t) => t.root === id)
    assert.equal(options.length, 8)
    const t = order(seed + '/request', options, (x) => x.id)[0]
    return { id: t.id, judgement: null, note: '' }
  })
  assert.equal(new Set(rows.map((r) => r.id)).size, 60)
  const version = sha(manifest + seed + lines(rows.map((r) => r.id)))
  const blank = { version, rows }
  const discovery = discover()
  const editorial = byID(records('./discovery/editorial.jsonl'))
  const selected = new Map([...scenes].map(([root, x]) => [x.scene.origin, root]))
  const inventory = lines(
    discovery.items.map((x) => ({
      ...x,
      ...editorial.get(x.id),
      derivedRoot: selected.get(x.id) ?? null,
    }))
  )
  const files = {
    'train/examples.jsonl': examples,
    'train/followups.jsonl': followups,
    'train/comparisons.jsonl': pairs,
    'review.json': JSON.stringify(blank, null, 2) + '\n',
    'ideas.jsonl': inventory,
  }
  const counts = Object.fromEntries(
    ['build', 'ask', 'limit'].map((action) => [
      action,
      rows.filter((r) => targets.find((t) => t.id === r.id).action === action).length,
    ])
  )
  const report = {
    first: first.length,
    followups: follow.length,
    comparisonRows: either.length,
    review: { version, roots: rows.length, counts },
    sha256: {},
  }
  for (const [path, data] of Object.entries(files)) {
    const base = path.startsWith('train/') ? dir : root
    save(base, path.split('/').at(-1), data)
    report.sha256[path] = sha(data)
  }
  save(root, 'export-report.json', JSON.stringify(report, null, 2) + '\n')
  return report
}
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]))
  console.log(exportData(process.argv[2]))
