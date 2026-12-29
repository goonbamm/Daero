// Make a separate, conservative index of programs already exercised during
// development. It is neither the training data nor a proof of global novelty.
import { keys, dates } from '../regression/manual.mjs'
import { encode } from '../codec.js'
import { createPlanner } from '../planner.js'
import { normalize } from '../novelty/index.mjs'
import examples from '../examples.json' with { type: 'json' }
import extra from '../dev/operations.json' with { type: 'json' }
import development from '../speech/development.json' with { type: 'json' }
import open from '../../flow/open.json' with { type: 'json' }
import { read, questions, correct } from '../checks/evaluate.mjs'
import { compose } from '../compose.js'
const familiar = {}
function record(id, packet) {
  for (const result of normalize(packet)) {
    const refs = (familiar[result.core] ??= [])
    if (!refs.includes(id)) refs.push(id)
  }
}
for (const [id, rows] of Object.entries({ ...keys, ...dates }))
  record('manual-' + id, encode('검사', rows))
const run = createPlanner()
for (const [name, texts] of [
  ['operations', extra],
  ['example', examples.map((x) => x[2])],
  ['speech', development.map((r) => r.text)],
  ['public', open.map((r) => r.text)],
]) {
  for (const [i, text] of texts.entries()) {
    const result = run(text)
    if (result) record(name + '-' + (i + 1), result.packet)
  }
}
for (const goal of questions([...read('first'), ...read('more')])) {
  const { facts, edges } = correct(goal)
  record('target-' + goal.id, compose(facts, edges))
  const actual = run(goal.text)
  if (actual) record('output-' + goal.id, actual.packet)
}
console.log(JSON.stringify(familiar, null, 2))
