import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { file, json } from './deps.js'
import { relative } from '../goals/statistics.js'
import { interpretation } from '../goals/contract.js'

const read = async (p) =>
  (await readFile(file(p), 'utf8'))
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s))

// Historical Genlet-only timings, with the known meaning mismatch counted
// as a failure in both modes. Always keep this case in the denominator.
export async function everyday() {
  const goals = await read('../goals/everyday.jsonl')
  const [, ...text] = await read('../results/goals/everyday.jsonl')
  const { logs } = await json(
    '../results/goals/everyday-words-tail-field-zipformer-ko-review-early-refine.json'
  )
  // Cohorts from docs/goals.md, assigned by goal rather than by routing or success.
  const cohorts = {
    familiar: ['newgear', 'studio', 'archive', 'marathon', 'buddy', 'bags', 'outing', 'booth'],
    applied: ['ribbon', 'pool', 'apron', 'tools'],
    novel: ['walk', 'cutout', 'discount', 'hill'],
  }
  assert.deepEqual(
    goals.map((g) => g.id),
    Object.values(cohorts).flat()
  )
  const results = goals.map((g, i) => {
    const speech = logs[i]
    assert.equal(speech.id, g.id)
    assert.equal(text[i].id, g.id)
    const mismatch = !!interpretation(g, text[i].source)
    return {
      id: g.id,
      cohort: Object.keys(cohorts).find((key) => cohorts[key].includes(g.id)),
      request: g.request,
      mismatch,
      typed: !mismatch && text[i].ui.passed ? text[i].ui.finished : null,
      spoken: mismatch ? null : relative(speech),
    }
  })
  assert.deepEqual(
    results.filter((x) => x.mismatch).map((x) => x.id),
    ['tools']
  )
  assert.equal(results.length, 16)
  return results
}
