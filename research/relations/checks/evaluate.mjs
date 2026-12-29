import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { scan, readContract } from '../scan.js'
import { expand, order } from '../candidates.js'
import { realize, initialBindings } from '../compose.js'
import { challenge } from './contrast.mjs'

export function read(name) {
  const raw = readFileSync(new URL('../dev/' + name + '.json', import.meta.url))
  const hash = createHash('sha256').update(raw).digest('hex')
  const protocol = readFileSync(new URL('../PROTOCOL.ko.md', import.meta.url), 'utf8')
  assert(protocol.includes('| ' + hash + ' |'), 'changed development data: ' + name)
  return JSON.parse(raw)
}
export function questions(pairs) {
  return pairs.flatMap(({ axis, index, unit, threshold, a, b }) =>
    ['a', 'b'].map((side) => ({
      id: axis + '-' + index + '-' + side,
      original: process.argv.includes('--original'),
      minimal: process.argv.includes('--minimal'),
      text: side === 'a' ? a : b,
      axis,
      unit,
      threshold,
      side,
    }))
  )
}
export function correct(q) {
  const { axis, unit, threshold, side } = q
  const b = side === 'b'
  const date = axis === 'due',
    clock = axis === 'clock'
  const facts = {
    kind: date ? 'date' : clock ? 'duration' : 'number',
    unit,
    threshold: threshold ?? null,
    below: date,
    ranking: axis === 'rank',
    named: ['write', 'scope', 'order', 'rank', 'due'].includes(axis),
  }
  const edges = {
    measure: b && clock ? 'net' : 'gross',
    identity: axis === 'write' && b ? 'replace' : 'event',
    partition: axis === 'order' || axis === 'rank' || (axis === 'scope' && b) ? 'key' : 'global',
    comparison: (axis === 'bound' && b) || (date && !b) ? 'strict' : 'inclusive',
    effect: axis === 'cap' ? 'cap' : 'test',
    attach: b && ['cap', 'order'].includes(axis) ? 'reduced' : 'row',
    reducer: axis === 'bound' ? 'count' : 'sum',
    extreme: b && axis === 'rank' ? 'bottom' : 'top',
  }
  return { facts, edges }
}
// Counterfactual diagnostics. Keep all detected choices and scores unless
// the corresponding kind of supervision is explicitly supplied.
function oracle(q, analysis, phrase, links) {
  if (!phrase && !analysis) return false
  const { facts, edges } = correct(q)
  const chosen = phrase ? facts : analysis.facts
  const bindings = links
    ? edges
    : {
        ...initialBindings,
        ...Object.fromEntries((analysis?.choices ?? []).map((e) => [e.role, e.pick])),
      }
  try {
    return challenge(realize(chosen, bindings).source, q).pass
  } catch (e) {
    if (e instanceof SyntaxError) return false
    throw e
  }
}
export function capture(q, options = {}) {
  const parse = options.parse || scan
  const analysis = parse(q.text)
  const pool = expand(analysis, options.diverse)
  const outcomes = pool.map((p) => challenge(p.source, q))
  const truth = correct(q)
  const correctProgram = realize(truth.facts, truth.edges).source
  const opposite = { ...q, side: q.side === 'a' ? 'b' : 'a' }
  assert(challenge(correctProgram, q).pass, 'positive control ' + q.id)
  assert(!challenge(correctProgram, opposite).pass, 'undetected inversion ' + q.id)
  return { q, analysis, pool, outcomes }
}

export function report(cases, negatives, scorer = null, weight = 1, details = false, options = {}) {
  const rows = cases.map(({ q, analysis, pool, outcomes }) => {
    const ordered = order(pool, analysis, scorer, weight)
    const rank = ordered[0]?.rank ?? 0
    const top = outcomes[rank]
    const pass = top?.pass ?? false
    const any = outcomes.some((o) => o.pass)
    return {
      id: q.id,
      selected: ordered.length ? rank : null,
      success: pass,
      hit: any,
      n: pool.length,
      ...(top?.reason ? { reason: top.reason } : {}),
      ...(details
        ? {
            facts: analysis?.facts ?? null,
            candidates: pool.map((p, i) => ({ edges: p.bindings, score: p.prior, ...outcomes[i] })),
            goldSpans: oracle(q, analysis, true, false),
            goldLinks: oracle(q, analysis, false, true),
            both: oracle(q, analysis, true, true),
          }
        : {}),
    }
  })
  const count = (k) => rows.filter((row) => row[k]).length
  const pairs = (k) => rows.filter((row, i) => i % 2 && row[k] && rows[i - 1][k]).length
  assert.equal(new Set(rows.map((r) => r.id)).size, rows.length)
  const outside = negatives.map((item, i) => {
    const raw = typeof item === 'string' ? item : item.text
    assert(typeof raw === 'string')
    const parse = options.parse || scan
    return { index: i, emitted: !!expand(parse(raw), options.diverse).length }
  })
  const summary = {
    requests: rows.length,
    pairs: pairs('success'),
    success: count('success'),
    wrong: rows.filter((r) => r.n && !r.success).length,
    abstain: rows.filter((r) => !r.n).length,
    recall4: count('hit'),
    pairCeiling: pairs('hit'),
    outOfScope: outside.length,
    falseApps: outside.filter((x) => x.emitted).length,
    ...(details
      ? { goldSpans: count('goldSpans'), goldLinks: count('goldLinks'), both: count('both') }
      : {}),
  }
  return { summary, rows, outside }
}

export const typed = { parse: readContract, diverse: true }
