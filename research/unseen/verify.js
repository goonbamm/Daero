// Recompute scores from saved action traces. Exploratory decisions require
// judgment, so check their evidence and mapping, but do not claim to automate them.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readRows } from '../fields/study.js'
import { audit, summarize } from './report.js'

const baseline = '23dbaec2113c92e8ca93848e213a478fcc3e52623b3236a5379053209a44f0e3'
const first = 'dfcfa44fb4425acb58906be90459b195ecc157006256f9dcece54d7e40e99413'
const second = 'dc8a4293a36015c3b2fbcdcb73abdacde89f7d8d3758ac577bc06d5775e38061'
const final = '19ef4655ced0472ee7a079806ef031a498930f57a12c7d6cabcaef518434fca6'
const requests = new Set()
const register = (path, count) => {
  const goals = readRows(path)
  assert.equal(goals.length, count)
  assert.equal(new Set(goals.map((g) => g.id)).size, count)
  for (const { request } of goals) {
    const key = request
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]/gu, '')
    assert.ok(key && !requests.has(key))
    requests.add(key)
  }
  return goals
}

for (const [suffix, candidate, sides] of [
  ['', first, ['left', 'right']],
  ['2', second, ['right', 'left']],
  ['3', final, ['left', 'right']],
]) {
  const dir = 'research/unseen/'
  const inputs = dir + 'cases' + suffix + '/'
  const results = dir + 'results' + suffix + '/'
  console.log('Candidate', candidate.slice(0, 8))
  for (const [kind, count] of [
    ['records', 40],
    ['groups', 20],
  ]) {
    const file = inputs + kind + '.jsonl'
    const goals = register(file, count)
    const files = [1, 2, 3, 4].map((i) => results + kind + '-' + i + '.jsonl')
    assert.deepEqual(
      files.map((path) => readRows(path)[0].html),
      [baseline, candidate, candidate, baseline]
    )
    const report = summarize(file, files)
    assert.deepEqual(report, JSON.parse(readFileSync(results + kind + '.json', 'utf8')))
    const [before, after] = report.builds.map((b) => b.pooled.frames)
    for (const { html, first, pooled, repeats } of report.builds) {
      console.log(
        kind,
        html.slice(0, 8),
        first.correct + '/' + first.n,
        'within 250 ms',
        first.within250,
        'pooled frame p50/p95',
        pooled.frames.p50,
        pooled.frames.p95,
        'first effect p50/p95',
        first.firstEffect.p50,
        first.firstEffect.p95,
        'repeat changes',
        repeats[0].changed
      )
    }
    assert.equal(before.missing + after.missing, 0)
    const rows = files.slice(0, 2).map((f) => readRows(f).slice(1))
    const strata = {}
    let wins = 0,
      losses = 0
    for (const [i, { stratum }] of goals.entries()) {
      const [a, b] = rows.map((run) => Number(run[i].reason === null))
      wins += Number(b > a)
      losses += Number(a > b)
      const group = (strata[stratum] ??= [0, 0, 0])
      group[0] += a
      group[1] += b
      group[2]++
    }
    console.log(
      'Paired wins/losses',
      wins,
      losses,
      'speed goal',
      after.p50 <= before.p50 + 5,
      strata
    )
  }
  const goals = register(inputs + 'free.jsonl', 12)
  const reviews = readRows(results + 'review.jsonl')
  const snapshots = readRows(results + 'free-observations.jsonl')
  assert.deepEqual(
    reviews.map((r) => r.id),
    goals.map((g) => g.id)
  )
  for (const [i, goal] of goals.entries()) {
    assert.ok(goal.acceptance.trim())
    for (const side of sides) {
      const grade = reviews[i][side]
      assert.equal(typeof grade.pass, 'boolean')
      assert.ok(grade.evidence.trim())
      assert.ok(
        snapshots.some((s) => s.id === goal.id && s.side === side && typeof s.state === 'string')
      )
    }
  }
  console.log(
    'Reviewer decisions, baseline and candidate',
    sides.map((s) => reviews.filter((r) => r[s].pass).length),
    'of 12'
  )
}
console.log(requests.size, 'distinct normalized goals')

// Familiar prompts have their own denominators. They never contribute
// to any of the first-exposure counts or speed comparisons above.
for (const name of ['conversation', 'meaning']) {
  const { header, rows } = audit(
    'research/' + name + '/goals.jsonl',
    'research/unseen/regression/' + name + '.jsonl'
  )
  assert.equal(header.html, final)
  console.log(
    'Development replay',
    name,
    rows.filter((r) => r.reason === null).length,
    'of',
    rows.length
  )
}
