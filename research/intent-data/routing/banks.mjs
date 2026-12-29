import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { join, resolve } from 'node:path'
import { byID, read, sha, save, lines } from '../catalog.mjs'
import { jsonl, resultDir } from '../export.mjs'
const order = (seed, xs, key) =>
  xs
    .map((x) => [sha(seed + '/' + key(x)), x])
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([, x]) => x)
export const names = ['lotus', 'mango', 'pine']
export function lists(dir) {
  const buckets = names.map(() => [])
  for (const group of ['dev', 'train']) {
    const d = join(dir, group)
    for (const [file, hash] of Object.entries(
      JSON.parse(read(resultDir, group + '-manifest.json')).sha256
    ))
      assert.equal(sha(read(d, file)), hash)
    const requests = byID(jsonl(d, 'requests.jsonl')),
      targets = jsonl(d, 'targets.jsonl')
    const roots = order('routing-v1', [...new Set(targets.map((t) => t.root))], (x) => x)
    for (const [i, root] of roots.entries()) {
      const items = targets.filter((t) => t.root === root)
      const build = items
        .filter((t) => t.action === 'build')
        .sort((a, b) => (a.id < b.id ? -1 : 1))[0]
      const selected = [build, ...items.filter((t) => t.action !== 'build')]
      assert.equal(new Set(selected.map((x) => x.action)).size, selected.length)
      const shuffled = order('branch', selected, (t) => t.id)
      const assigns = order('seats/' + root, [0, 1, 2], (x) => x)
      for (const [j, t] of shuffled.entries()) {
        const at = selected.length === 1 ? i % 3 : assigns[j]
        const { id, text } = requests.get(t.id)
        buckets[at].push({ group, t, id, text })
      }
    }
  }
  assert.equal(buckets.flat().length, 448)
  return buckets.map((items, k) => {
    assert.equal(items.length, new Set(items.map((x) => x.t.root)).size)
    const rows = order('read-v1', items, (x) => x.id)
    return { name: names[k], rows, source: lines(rows.map(({ id, text }) => ({ id, text }))) }
  })
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const { name, source, rows } of lists(process.argv[2])) {
    save(process.argv[3], name + '-input.jsonl', source)
    console.log(name, rows.length, sha(source))
  }
}
