import assert from 'node:assert/strict'
import { join } from 'node:path'
import { archive, jsonl, keyFor, names, trials } from './common.mjs'

function timing(values) {
  if (!values.length) return null
  const sorted = values.toSorted((a, b) => a - b)
  const rank = (p) => +sorted[Math.ceil(p * sorted.length) - 1].toFixed(6)
  return { n: values.length, p50: rank(0.5), p95: rank(0.95) }
}
// Group only after scoring every expression independently. The planner never
// receives family identifiers or the outcomes of an earlier phrasing.
function byFamily(families, grades) {
  const rows = new Map(grades.map((row) => [row.id, row]))
  const groups = [...families].map(([family, ids]) => ({
    family,
    ids,
    hits: Object.fromEntries(
      names.map((name) => [name, ids.filter((id) => rows.get(id)[name].hit).length])
    ),
  }))
  const n = groups.length
  const methods = {}
  const paired = {}
  for (const name of names) {
    const histogram = [0, 0, 0]
    for (const group of groups) histogram[group.hits[name]]++
    methods[name] = { n, hit: histogram[2], hitRate: histogram[2] / n, histogram }
    if (name === 'contrast') continue
    const ids = (test) =>
      groups.filter(({ hits }) => test(hits.contrast === 2, hits[name] === 2)).map((g) => g.family)
    const winIds = ids((a, b) => a && !b)
    const lossIds = ids((a, b) => !a && b)
    paired[name] = { n, wins: winIds.length, losses: lossIds.length, winIds, lossIds }
  }
  return { n, methods, paired, groups }
}

export function report(dir, run, digests, judge, families) {
  function grade(id, name) {
    const samples = run.ms[id][name]
    assert(Array.isArray(samples) && samples.length === trials)
    assert(samples.every((ms) => Number.isFinite(ms) && ms >= 0))
    const ms = timing(samples)
    const specs = run.answers[id][name]
    if (!specs.length) return { offered: false, hit: false, key: null, reason: 'no offer', ms }
    const key = keyFor(id, specs)
    return { ...judge(id, specs, key), offered: true, key, ms }
  }

  const grades = run.rows.map(({ id, text }) => ({
    id,
    text,
    ...Object.fromEntries(names.map((k) => [k, grade(id, k)])),
  }))
  const n = grades.length
  const methods = {}
  for (const name of names) {
    const offered = grades.filter((r) => r[name].offered)
    const hit = grades.filter((r) => r[name].hit).length
    const elapsed = (items) => timing(items.flatMap((r) => run.ms[r.id][name]))
    methods[name] = {
      n,
      offered: offered.length,
      noOffer: n - offered.length,
      hit,
      wrongOffers: offered.length - hit,
      hitRate: hit / n,
      precision: offered.length ? hit / offered.length : null,
      ms: elapsed(grades),
      offeredMs: elapsed(offered),
    }
  }

  // All comparisons use identical requests. An abstention is a failure even
  // when it suppresses a wrong offer, so also count the offer changes separately.
  const paired = {}
  for (const baseline of names.filter((name) => name !== 'contrast')) {
    const ids = (test) => grades.filter((r) => test(r.contrast, r[baseline])).map((r) => r.id)
    const winIds = ids((g, b) => g.hit && !b.hit)
    const lossIds = ids((g, b) => !g.hit && b.hit)
    paired[baseline] = {
      n,
      wins: winIds.length,
      losses: lossIds.length,
      bothPass: ids((g, b) => g.hit && b.hit).length,
      bothFail: ids((g, b) => !g.hit && !b.hit).length,
      winIds,
      lossIds,
      sameOffer: ids((g, b) => g.offered && g.key === b.key).length,
      changedOffer: ids((g, b) => g.offered && b.offered && g.key !== b.key).length,
      neitherOffered: ids((g, b) => !g.offered && !b.offered).length,
      contrastAdded: ids((g, b) => g.offered && !b.offered),
      contrastWithheldCorrect: ids((g, b) => !g.offered && b.hit),
      contrastWithheldWrong: ids((g, b) => !g.offered && b.offered && !b.hit),
    }
  }
  const summary = {
    n,
    trials,
    node: run.node,
    cpu: run.cpu,
    uniqueOffers: run.masked.length,
    sha256: {
      requests: run.input,
      capture: run.captureHash,
      ...digests,
    },
    methods,
    paired,
  }
  if (families?.size) {
    summary.families = byFamily(families, grades)
    console.log('Families passing both requests')
    console.table(summary.families.methods)
  }
  archive(join(dir, 'grades.jsonl'), jsonl(grades))
  archive(join(dir, 'summary.json'), JSON.stringify(summary, null, 2) + '\n')
  console.table(
    Object.fromEntries(
      names.map((name) => {
        const { offered, hit, wrongOffers, ms } = methods[name]
        return [name, { n, offered, hit, wrongOffers, p50: ms.p50, p95: ms.p95 }]
      })
    )
  )
  console.table(
    Object.entries(paired).map(([baseline, { wins, losses, bothPass, bothFail }]) => ({
      baseline,
      wins,
      losses,
      bothPass,
      bothFail,
    }))
  )
}
