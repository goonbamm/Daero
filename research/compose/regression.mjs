import { readFileSync, writeFileSync } from 'node:fs'
import { createSession } from '../../public/session.js'
import { createParallel } from '../parallel/planner.mjs'

import { createGuard } from '../guard/planner.mjs'
import { createCompose } from './planner.mjs'
import { grades } from '../execute/traces.mjs'
import { testProgram } from '../intent-data/grade.mjs'
import assert from 'node:assert/strict'
const [dev, out, mode] = process.argv.slice(2)
const lines = (path) => readFileSync(path, 'utf8').trim().split('\n').map(JSON.parse)
const load = (name) =>
  new Map(lines(dev + '/' + name + '.jsonl').map((x) => [x.id ?? x.scene.id, x]))
const scenes = load('cases'),
  targets = load('targets')
const sets = {
  older: [...load('requests').values()].filter((x) => targets.get(x.id).action === 'build'),
  contrast: lines(new URL('../execute/dev.jsonl', import.meta.url)),
  held: lines(new URL('./results/held.jsonl', import.meta.url)),
}
if (mode === '--regress')
  for (const prefix of ['parallel', 'execute', 'guard', 'semantic'])
    sets[prefix] = lines(
      new URL(
        '../' +
          prefix +
          '/results/' +
          (['guard', 'semantic'].includes(prefix) ? 'records' : 'blind') +
          '/records.jsonl',
        import.meta.url
      )
    )
const planners = {
  parallel: createParallel(),
  unchecked: createCompose({ verify: false }),
  compose: createCompose(),
  guard: createGuard(),
}
try {
  const results = [],
    stats = {}
  for (const [name, items] of Object.entries(sets)) {
    const rows = items.map((item) => {
      const { id, text } = item
      const evaluate = (source) => {
        if (name !== 'older') return grades(source, item)
        const { root, side } = targets.get(id)
        const { scene, solutions } = scenes.get(root)
        return testProgram(source, scene, solutions[side])
      }
      const { specs, path, contract, checks, tags, rejected } = planners.compose.inspect(text)
      const row = { set: name, id, text, path, contract, checks, tags, rejected }
      for (const [key, planner] of Object.entries(planners)) {
        const visible = createSession({ planner }).begin().commit(text).visible
        const source = visible.length === 1 && visible[0].type === 'program' && visible[0].source
        row[key] = source ? evaluate(source) : { hit: false, reason: 'no-program' }
        if (key === 'compose' && specs) assert.deepEqual(visible, specs)
      }
      results.push(row)
      return row
    })
    const ids = (a, b) => rows.filter((x) => x[a].hit && !x[b].hit).map((r) => r.id)
    stats[name] = {
      n: rows.length,
      ...Object.fromEntries(
        Object.keys(planners).map((k) => [k, rows.filter((r) => r[k].hit).length])
      ),
      won: ids('compose', 'guard'),
      lost: ids('guard', 'compose'),
      lostVsUnchecked: ids('unchecked', 'compose'),
    }
  }
  writeFileSync(out + '.jsonl', results.map((x) => JSON.stringify(x)).join('\n') + '\n')
  writeFileSync(out + '.json', JSON.stringify(stats, null, 2) + '\n')
  console.table(
    Object.entries(stats).map(
      ([set, { n, parallel, unchecked, compose, guard, lost, lostVsUnchecked }]) => ({
        set,
        n,
        parallel,
        unchecked,
        compose,
        guard,
        lost: lost.length,
        lostVsUnchecked: lostVsUnchecked.length,
      })
    )
  )
} finally {
  planners.unchecked.close?.()
  planners.compose.close?.()
}
