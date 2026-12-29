import assert from 'node:assert/strict'
import { jsonl } from '../export.mjs'
import { byID, lines, read, save, sha } from '../catalog.mjs'
import { testProgram } from '../grade.mjs'
const dir = process.argv[2]
const inputs = jsonl(dir, 'turns.jsonl')
const targets = byID(jsonl(dir, 'turn-targets.jsonl'))
const offers = byID(jsonl(dir, 'turn-offers.jsonl'))
const pairs = new Map(jsonl(dir, 'cases.jsonl').map((p) => [p.scene.id, p]))
const result = { records: inputs.length, roots: pairs.size }
assert.equal(inputs.length, 192)
assert.equal(targets.size, inputs.length)
assert.equal(offers.size, inputs.length)
const grades = inputs.map(({ id, prefixes, final }) => {
  assert.equal(sha(JSON.stringify([prefixes, final])).slice(0, 20), id)
  const { root, mode, finalSide } = targets.get(id)
  const { scene, solutions } = pairs.get(root)
  const row = { id, root, mode, finalSide }
  for (const arm of ['release', 'research']) {
    const { proposals, commit } = offers.get(id)[arm]
    assert.equal(proposals.length, prefixes.length)
    const finalGrade =
      commit.length === 1 && commit[0].type === 'program'
        ? testProgram(commit[0].source, scene, solutions[finalSide])
        : null
    row[arm] = {
      first: !!proposals[0].length,
      provisional: !!proposals[1].length,
      ...(mode === 'repair' ? { afterRepair: !!proposals[2].length } : {}),
      offered: !!commit.length,
      hit: !!finalGrade?.hit,
    }
  }
  return row
})
const totals = (rows, field) => rows.filter((r) => r[field]).length
for (const arm of ['release', 'research']) {
  const initial = new Map()
  for (const { id, prefixes } of inputs) {
    const [prefix] = prefixes
    const value = offers.get(id)[arm].proposals[0]
    if (initial.has(prefix)) assert.deepEqual(initial.get(prefix), value)
    initial.set(prefix, value)
  }
  assert.equal(initial.size, 32)
  const detail = { sharedProposed: [...initial.values()].filter((x) => x.length > 0).length }
  for (const mode of ['plain', 'replace', 'repair']) {
    const rows = grades.filter((r) => r.mode === mode)
    assert.equal(new Set(rows.map((r) => r.root + '/' + r.finalSide)).size, 64)
    const arms = rows.map((r) => r[arm])
    const before = new Map(rows.map((r) => [r.root + '/' + r.finalSide, r[arm].hit]))
    const aligned = grades.filter((r) => r.mode === 'plain')
    let gained = 0,
      lost = 0
    for (const r of aligned) {
      const now = before.get(r.root + '/' + r.finalSide)
      gained += Number(now && !r[arm].hit)
      lost += Number(!now && r[arm].hit)
    }
    detail[mode] = {
      n: rows.length,
      provisional: totals(arms, 'provisional'),
      offered: totals(arms, 'offered'),
      hit: totals(arms, 'hit'),
      gained,
      lost,
    }
    if (mode === 'repair') detail[mode].afterRepairProposed = totals(arms, 'afterRepair')
  }
  result[arm] = detail
}
save(dir, 'turn-grades.jsonl', lines(grades))
result.sha256 = Object.fromEntries(
  ['turns', 'turn-targets', 'turn-offers', 'turn-grades'].map((k) => [
    k,
    sha(read(dir, k + '.jsonl')),
  ])
)
save(dir, 'turn-report.json', JSON.stringify(result, null, 2) + '\n')
console.log(result)
