import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { testProgram } from '../intent-data/grade.mjs'
import { propose, createParallel } from './planner.mjs'
import { predict } from './network.mjs'
import { createSession } from '../../public/session.js'
const load = (k) =>
  readFileSync(process.argv[2] + '/' + k + '.jsonl', 'utf8')
    .trim()
    .split('\n')
    .map(JSON.parse)
const targets = new Map(load('targets').map((x) => [x.id, x]))
const obs = new Map(load('observations').map((x) => [x.id, x]))
const cases = new Map(load('cases').map((x) => [x.scene.id, x]))
const methods = ['release', 'research', 'relations', 'network', 'typed', 'grammar', 'parallel']
const plans = Object.fromEntries(methods.slice(3).map((k) => [k, createParallel(k)]))
const rows = load('requests').map(({ id, text }) => {
  const { root, action, side } = targets.get(id)
  const old = obs.get(id),
    isBuild = action === 'build'
  const score = (source) => {
    if (!isBuild || !source) return false
    const { scene, solutions } = cases.get(root)
    return testProgram(source, scene, solutions[side]).hit
  }
  const scores = {}
  for (const k of methods) {
    let specs,
      pool = []
    if (k === 'relations') {
      pool = old.pool
      specs = old.first < 0 ? [] : [pool[old.first]]
    } else if (plans[k]) {
      pool = propose(text, k)
      specs = createSession({ planner: plans[k] }).begin().commit(text).visible
      if (pool.length) assert.equal(specs[0].source, pool[0].source)
    } else specs = old[k]
    assert(pool.length <= 4)
    const source = specs.length === 1 ? specs[0].source : null
    const hit = score(source)
    scores[k] = {
      offered: specs.length > 0,
      hit,
      any: hit || pool.some((c) => score(c.source)),
      n: pool.length,
      origin: pool[0]?.origin,
      ops: (k === 'relations' ? pool[old.first] : pool[0])?.slots?.map((x) => x[0]),
      source,
    }
  }
  return { id, root, side, action, route: predict(text).action, scores }
})
const stats = {}
const builds = rows.filter((r) => r.action === 'build')
assert.equal(builds.length, 64)
for (const k of methods) {
  const yes = (flag) => builds.filter((r) => r.scores[k][flag])
  const both = (flag) =>
    [...new Set(builds.map((r) => r.root))].filter(
      (root) => yes(flag).filter((r) => r.root === root).length === 2
    ).length
  const over = (action) => rows.filter((r) => r.action === action && r.scores[k].offered).length
  stats[k] = {
    offers: yes('offered').length,
    hit: yes('hit').length,
    pairs: both('hit'),
    any: yes('any').length,
    anyPairs: both('any'),
    ask: over('ask'),
    limit: over('limit'),
  }
}
console.table(stats)
writeFileSync(process.argv[3] + '/dev.json', JSON.stringify(stats, null, 2) + '\n')
writeFileSync(process.argv[3] + '/dev.jsonl', rows.map((x) => JSON.stringify(x)).join('\n') + '\n')
