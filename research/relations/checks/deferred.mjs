import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { questions, read } from './evaluate.mjs'
import { createPlanner } from '../planner.js'
import { make } from '../training/generator.mjs'
import extra from '../dev/operations.json' with { type: 'json' }
import publicGoals from '../../flow/open.json' with { type: 'json' }
import { createMachine } from '../../../public/program.js'
const eager = createPlanner({ defer: false }),
  deferred = createPlanner({ defer: true })
const dev = questions([...read('first'), ...read('more')]).map((q) => q.text)
const outside = read('out')
const speech = readFileSync(new URL('../speech/traces.jsonl', import.meta.url), 'utf8')
  .trimEnd()
  .split('\n')
  .slice(1)
  .flatMap((l) => JSON.parse(l).events.map((e) => e[1]))
const digest = createHash('sha256')
function check(texts) {
  const out = {
    n: texts.length,
    emitted: 0,
    identical: 0,
    sourceChanged: 0,
    metadataChanged: 0,
    examples: [],
  }
  for (const [i, t] of texts.entries()) {
    const before = eager(t),
      after = deferred(t)
    digest.update(JSON.stringify([before?.source, after?.source]))
    if (after) out.emitted++
    if (JSON.stringify(before) === JSON.stringify(after)) out.identical++
    else {
      if (before?.source !== after?.source) out.sourceChanged++
      else out.metadataChanged++
      if (out.examples.length < 8)
        out.examples.push({
          index: i,
          full: before?.choices,
          lazy: after?.choices,
          rank: after?.rank,
        })
    }
  }
  return out
}
const all = dev.concat(extra)
const paths = all.flatMap((t) => {
  const p = Array.from(t, (_, i) => t.slice(0, i + 1))
  return [...p, ...p.toReversed(), t.replace(/\d+/g, '13.25'), t.slice(1), t]
})
const results = {}
for (const [k, ts] of Object.entries({
  dev,
  outside,
  extra,
  speech,
  regression: publicGoals.map((x) => x.text),
  paths,
  synthetic: make(8192).map((x) => x.text),
  validation: make(256, true).map((x) => x.text),
})) {
  results[k] = check(ts)
}
const wrongFact = () => ({
  facts: { kind: 'number', unit: '이름', named: true },
  normalized: '값',
  choices: [],
})
assert.equal(createPlanner({ parse: wrongFact, defer: true })('x'), null)
assert.equal(createPlanner({ parse: wrongFact, defer: false })('x'), null)
for (const t of all) createMachine(deferred(t).source)
const pass = Object.values(results).every((r) => r.n === r.identical)
console.log(JSON.stringify({ results, pass, digest: digest.digest('hex') }, null, 2))
if (!pass) process.exitCode = 1
