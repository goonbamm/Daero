// Score captured behavior without importing or running a text planner.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { execute } from './action.mjs'
import { inspect, prescribed } from './essential.mjs'
import { mask, lines, read, readText, sha } from './mask.mjs'
import { group, validate, ids } from './seal.mjs'
import familiar from '../results/familiar.json' with { type: 'json' }
export const builds = ['release', 'guarded', 'lab']
export const controls = ['rule', 'suffix', 'linear', 'records', 'flow228', 'flow2m']
const all = [...builds, ...controls]
const allowed = ['test', 'unsure', 'reject']
const buckets = ['free', 'targeted', 'outside', 'all']
const nonempty = (x) => typeof x === 'string' && x.trim().length > 0
const digest = (v) => sha(JSON.stringify(v))
const index = (rows, k) => {
  const map = new Map(rows.map((r) => [r[k], r]))
  assert.equal(map.size, rows.length, 'duplicate ' + k)
  return map
}
function sameSet(a, b) {
  assert.deepEqual([...a].sort(), [...b].sort())
}
export function plans(rows) {
  const map = index(rows, 'id')
  sameSet(map.keys(), ids)
  for (const plan of rows) {
    assert(['local', 'external', 'unclear'].includes(plan.scope))
    assert(nonempty(plan.focus) && nonempty(plan.difference))
    assert(
      Array.isArray(plan.dependencies) &&
        plan.dependencies.every((r) => Array.isArray(r) && r.length && r.every(nonempty))
    )
    if (plan.id[0] === 'H') assert.deepEqual(plan.dependencies, prescribed[plan.id.slice(0, 2)])
    if (plan.id[0] === 'X') assert.equal(plan.scope, 'external')
  }
  return map
}

export function judge(work, reviews, bindings, render) {
  const flat = work.flatMap((w) => w.submissions.map((s) => ({ ...s, task: w })))
  const cases = index(flat, 'token'),
    links = index(bindings, 'token')
  const ui = index(render.rows, 'token')
  sameSet(
    ui.keys(),
    bindings.filter((b) => b.ui).map((b) => b.token)
  )
  assert.equal(reviews.length, 2)
  const judges = reviews.map((votes) => {
    const byToken = index(votes, 'token')
    sameSet(cases.keys(), byToken.keys())
    for (const item of votes) assert(allowed.includes(item.verdict) && nonempty(item.reason))
    return byToken
  })
  for (const token of links.keys()) assert(cases.has(token))
  const result = {}
  for (const [token, { task, source }] of cases) {
    const votes = judges.map((m) => m.get(token).verdict)
    const possible = votes.some((x) => x !== 'reject')
    const unanimous = votes.every((x) => x === 'test')
    const binding = links.get(token)
    if (possible) assert(binding, 'unresolved ' + token)
    let vm = null,
      browser = null,
      complete = false
    if (binding) {
      assert(nonempty(binding.reason))
      if (binding.vm) {
        assert(source)
        vm = execute(source, binding.vm)
      }
      if (binding.ui) browser = ui.get(token).pass
      if (unanimous) assert((binding.ui && (!source || binding.vm)) || binding.blocked)
      if (binding.blocked) {
        assert(nonempty(binding.blocked))
        assert(!binding.vm && !binding.ui)
      } else {
        assert(binding.vm || binding.ui)
        if ((!source || vm?.pass) && browser) {
          const proof = binding.coverage
          assert.equal(proof.length, task.steps.length, token)
          assert(
            proof.every(
              (indices) =>
                Array.isArray(indices) &&
                indices.length &&
                indices.every(
                  (i) =>
                    Number.isInteger(i) &&
                    ['text', 'lines', 'includes', 'value'].includes(binding.ui[i]?.[0])
                )
            )
          )
          complete = true
        }
      }
    }
    const success = group(task.id) !== 'outside' && unanimous && complete
    result[token] = { id: task.id, votes, possible, vm, browser, complete, success }
  }
  return result
}

function time(values) {
  const a = values.filter(Number.isFinite).sort((a, b) => a - b)
  const n = a.length
  if (n === 0) return { n, p50: null, p95: null }
  return { n, p50: (a[(n - 1) >> 1] + a[n >> 1]) / 2, p95: a[Math.ceil(0.95 * n) - 1] }
}
function summarize(rows, arm) {
  const r = rows.map((t) => t.arms[arm])
  const count = (f) => r.filter(f).length
  const correct = r.filter((x) => x.success)
  const result = {
    n: r.length,
    direct: count((x) => x.success && x.direct),
    fallback: count((x) => x.success && !x.direct),
    success: correct.length,
    wrong: count((x) => !x.success && (x.token || x.failed)),
    declined: count((x) => !x.token && !x.failed),
    errors: count((x) => x.failed),
    ids: rows.filter((t) => t.arms[arm].success).map((t) => t.id),
    directIds: rows.filter((t) => t.arms[arm].success && t.arms[arm].direct).map((t) => t.id),
  }
  assert.equal(result.wrong + result.declined + result.success, r.length)
  if (!builds.includes(arm)) return result
  return {
    ...result,
    allMs: time(r.map((x) => x.ms)),
    correctMs: time(correct.map((x) => x.ms)),
    correct250: count((x) => x.success && x.ms <= 250),
    correct1000: count((x) => x.success && x.ms <= 1000),
    correct2000: count((x) => x.success && x.ms <= 2000),
    presented: count((x) => x.token),
    primaryInView: count((x) => x.visible),
    overflow: count((x) => x.overflow),
    successInView: count((x) => x.visible && x.success),
  }
}
export function paired(rows, other, direct = false) {
  const groups = { both: [], labOnly: [], otherOnly: [], neither: [], differentSource: [] }
  for (const { id, arms } of rows) {
    const lab = arms.lab,
      alt = arms[other]
    const yes = (x) => x.success && (!direct || x.direct)
    const tag = yes(lab) ? (yes(alt) ? 'both' : 'labOnly') : yes(alt) ? 'otherOnly' : 'neither'
    groups[tag].push(id)
    if ((direct && !lab.direct ? null : lab.token) !== (direct && !alt.direct ? null : alt.token))
      groups.differentSource.push(id)
  }
  return groups
}
function diagnose(rows) {
  const out = {
    direct: [],
    alternative: [],
    noMatch: [],
    empty: [],
    fallback: [],
    outsidePool: [],
    learned: [],
    ruleOnly: [],
  }
  for (const row of rows) {
    const { id, route, arms, pool, correctPool, chosen } = row
    if (arms.lab.success && !arms.lab.direct) out.fallback.push(id)
    if (arms.lab.direct && chosen < 0) out.outsidePool.push(id)
    if (arms.lab.direct) out[route === 'Daero · 관계 모델' ? 'learned' : 'ruleOnly'].push(id)
    const tag =
      arms.lab.direct && arms.lab.success
        ? 'direct'
        : correctPool.length
          ? 'alternative'
          : pool.length
            ? 'noMatch'
            : 'empty'
    out[tag].push(id)
  }
  return out
}
// This is only the final generalization gate. Device/timing/voice gates
// run earlier, on the separate development cohort.
export function eligibility(table, novel, diagnostics) {
  const { free, targeted, outside, all } = table
  const ahead = (side, key) => ['guarded', 'release'].every((a) => side.lab[key] > side[a][key])
  const safe = (side, key) => ['guarded', 'release'].every((a) => side.lab[key] <= side[a][key])
  const conditions = {
    minimumFree: free.lab.direct >= 4,
    higherFreeDirect: ahead(free, 'direct'),
    higherFreeOverall: ahead(free, 'success'),
    higherTotalDirect: ahead(all, 'direct'),
    higherTotalOverall: ahead(all, 'success'),
    freeNovel: novel.freeCores.length >= 2,
    minimumTargeted: targeted.lab.direct >= 4,
    noMoreWrong: safe(all, 'wrong'),
    noMoreOutside: safe(outside, 'wrong'),
    captureComplete: builds.every((a) => all[a].errors === 0),
    samePool: diagnostics.all.outsidePool.length === 0,
  }
  return { conditions, passed: Object.values(conditions).every(Boolean) }
}
export function evaluate({ goals, agenda, trace, control, overlap, reviews, bindings, render }) {
  validate(goals)
  const req = plans(agenda)
  const { work, key } = mask(goals, trace, control)
  const votes = judge(work, reviews, bindings, render)
  const links = index(bindings, 'token')
  const similarity = index(overlap.overlaps, 'id')
  sameSet(similarity.keys(), ids)
  const rows = goals.map(({ id }) => {
    const current = key[id]
    const { pool, packet, chosen } = current
    const apps = index(
      trace.filter((r) => r.id === id),
      'arm'
    )
    const arms = {}
    for (const a of all) {
      const alias = current.aliases[a]
      const item = { ...alias, success: !!alias.token && votes[alias.token].success }
      if (builds.includes(a)) {
        const r = apps.get(a)
        item.ms = r.ms ?? null
        item.visible = !!(
          alias.token &&
          r.control?.kind === 'button' &&
          r.control.inViewport &&
          r.control.unobstructed
        )
        item.overflow = !!(r.overflow || r.surfaceOverflow)
        item.route = r.route
      }
      arms[a] = item
    }
    const plan = req.get(id)
    const correctPool = pool.filter((t) => votes[t].success)
    const prompt = similarity.get(id)
    const duplicate = !!(prompt.normalized.length || prompt.duplicates.length || prompt.legacy)
    let novelty = null
    if (packet && arms.lab.success && plan.dependencies.length) {
      const entry = links.get(arms.lab.token)
      if (entry.focus) novelty = inspect(packet, entry, plan.dependencies, familiar)
    }
    return {
      id,
      group: group(id),
      scope: plan.scope,
      route: arms.lab.route,
      arms,
      pool,
      chosen,
      correctPool,
      novelty,
      duplicate,
    }
  })
  const table = {},
    comparisons = {},
    diagnostics = {}
  for (const kind of [...buckets, 'A', 'B', 'localFree']) {
    const selected = rows.filter(
      (r) =>
        kind === 'all' ||
        r.group === kind ||
        r.id[0] === kind ||
        (kind === 'localFree' && r.group === 'free' && r.scope === 'local')
    )
    table[kind] = Object.fromEntries(all.map((a) => [a, summarize(selected, a)]))
    comparisons[kind] = Object.fromEntries(
      all
        .filter((a) => a !== 'lab')
        .map((a) => [
          a,
          {
            direct: paired(selected, a, true),
            ...(builds.includes(a) ? { product: paired(selected, a) } : {}),
          },
        ])
    )
    diagnostics[kind] = diagnose(selected)
  }
  const cases = rows.filter((r) => r.novelty?.novel && !r.duplicate)
  const cores = (rows) => [...new Set(rows.map((r) => r.novelty.view.core))]
  const novel = {
    ids: cases.map((r) => r.id),
    freeCores: cores(cases.filter((r) => r.group === 'free')),
    allCores: cores(cases),
    notInDevelopment: cases.filter((r) => !r.novelty.priorExamples.length).map((r) => r.id),
  }
  const review = Object.values(votes)
  const panel = {
    questions: work.length,
    unique: review.length,
    agreed: review.filter((v) => v.votes[0] === v.votes[1]).length,
    unanimous: review.filter((v) => v.votes.every((x) => x === 'test')).length,
    potential: review.filter((v) => v.possible).length,
    verified: review.filter((v) => v.success).length,
    rendered: render.rows.length,
    stricterLoss: Object.keys(votes).filter((t) => votes[t].complete && !votes[t].success),
    disagreements: Object.keys(votes).filter((t) => votes[t].votes[0] !== votes[t].votes[1]),
  }
  return {
    gate: eligibility(table, novel, diagnostics),
    table,
    novel,
    panel,
    diagnostics,
    comparisons,
    rows,
    votes,
  }
}
export function score(dir) {
  const file = (name) => join(dir, name)
  const json = (name) => read(file(name + '.json'))
  const goals = json('goals')
  const original = json('authors.sha256')
  const requests = json('requests')
  for (const k of ['goals', 'requests', 'overlap'])
    assert.equal(sha(readText(file(k + '.json'))), original[k])
  assert.deepEqual(
    requests,
    goals.map(({ id, text }) => ({ id, text }))
  )
  const [meta, ...trace] = lines(file('trace.jsonl.gz'))
  assert.equal(meta.inputHash, original.requests)
  assert.equal(sha(readText(file('trace.jsonl.gz'))), readText(file('trace.sha256')).trim())
  assert.equal(sha(readText(file('controls.json.gz'))), readText(file('controls.sha256')).trim())
  const control = read(file('controls.json.gz'))
  const width = read(file('width.json.gz'))
  assert.equal(sha(readText(file('width.json.gz'))), readText(file('width.sha256')).trim())
  assert.equal(control.widthHash, readText(file('width.sha256')).trim())
  assert.equal(width.inputHash, meta.inputHash)
  assert.equal(width.rows.length, goals.length)
  for (const [i, { id, flow228, flow2m }] of width.rows.entries()) {
    assert.equal(id, goals[i].id)
    assert.equal(id, control.rows[i].id)
    assert.deepEqual(control.rows[i].other.flow2m, flow2m)
    assert.deepEqual(control.rows[i].other.flow228, flow228)
  }
  assert.equal(meta.inputHash, control.inputHash)
  const { work, key } = mask(goals, trace, control)
  assert.equal(digest(work), digest(lines(file('review.jsonl.gz'))))
  assert.deepEqual(read(file('key.json.gz')), key)
  const overlap = json('overlap')
  const legacy = json('legacy-overlap')
  assert.equal(legacy.goals.sha256, original.requests)
  const matched = new Set([
    ...Object.values(legacy.sources).flatMap((t) => Object.values(t.matches).flat()),
    ...Object.values(legacy.embedded.compact_substrings).flat(),
    ...Object.values(legacy.goals.duplicates).flat(2),
  ])
  for (const row of overlap.overlaps) row.legacy = matched.has(row.id)
  return evaluate({
    goals,
    agenda: json('intent'),
    trace,
    control,
    overlap,
    reviews: [json('review1'), json('review2')],
    bindings: json('bindings'),
    render: json('render'),
  })
}
if (import.meta.main) console.log(JSON.stringify(score(process.argv[2]), null, 2))
