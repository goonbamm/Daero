// Always calibrate on the independent synthetic split after proposal, using
// displayed actions. No controlled development requests enter this file.
import { make } from '../training/generator.mjs'
import { transcript } from '../training/behavior.mjs'
import { readContract } from '../scan.js'
import { expand, order } from '../candidates.js'

export function examples(parse = readContract) {
  return make(256, true).map((item) => {
    const analysis = parse(item.text)
    const candidates = expand(analysis, true)
    const pool = candidates.map((p) => {
      let correct = false
      try {
        transcript(item.facts, item.edges, p.source)
        correct = true
      } catch (e) {
        if (!['AssertionError', 'SyntaxError', 'RangeError'].includes(e.name)) throw e
      }
      return { ...p, correct }
    })
    return { analysis, pool }
  })
}
export function calibrate(examples, scorer) {
  const scales = [0, 0.0625, 0.125, 0.25, 0.5, 0.75, 1, 1.5, 2]
  const trials = examples.map(({ pool, analysis }) => {
    if (!pool.length) return []
    if (pool.length === 1) return [{ ...pool[0], logit: 0 }]
    return order(pool, analysis, scorer, 1)
      .map((c) => ({ ...c, logit: c.score - c.prior }))
      .sort((a, b) => a.rank - b.rank)
  })
  const stats = scales.map((weight) => {
    let correct = 0,
      nll = 0,
      reachable = 0,
      emitted = 0
    for (const pool of trials) {
      if (!pool.length) continue
      emitted++
      if (!pool.some((c) => c.correct)) continue
      reachable++
      const z = pool.map((c) => c.prior + c.logit * weight)
      const best = Math.max(...z),
        winner = z.indexOf(best)
      if (pool[winner].correct) correct++
      const exps = z.map((v) => Math.exp(v - best))
      const all = exps.reduce((s, x) => s + x, 0)
      const ok = exps.reduce((s, x, i) => s + (pool[i].correct ? x : 0), 0)
      nll -= Math.log(ok / all)
    }
    return { weight, total: examples.length, correct, emitted, reachable, nll: nll / reachable }
  })
  // Primary selection is end-to-end correct programs. Minimize NLL on
  // reachable candidates, then prefer the smaller adjustment in a tie.
  const chosen = [...stats].sort(
    (a, b) => b.correct - a.correct || a.nll - b.nll || a.weight - b.weight
  )[0]
  return { weight: chosen.weight, stats }
}
