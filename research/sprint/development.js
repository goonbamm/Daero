// Diagnostic only. Inspect the text planner on RETIRED prompts.
// This has no microphone, browser or time component. Never use for a
// held-out score. Only run on data that was already used for development.
import { readFileSync } from 'node:fs'
import { plan, createMachine } from '../../public/index.js'
import { readable } from '../../public/program-view.js'

function test(goal) {
  const [app] = plan(goal.request) ?? []
  if (app?.type !== 'program') return 'unrecognized'
  const vm = createMachine(app.source)
  const fields = vm.view.filter((v) => v.kind === 'num')
  if (fields.length !== goal.inputs.length) return 'field count'
  const bound = []
  for (const rule of goal.inputs) {
    const field = fields.find(
      (v) =>
        !bound.includes(v) && new RegExp(rule, 'i').test(readable(v.label).replace(/[\s_·]/g, ''))
    )
    if (!field) return 'field names'
    bound.push(field)
  }
  let shown = vm.view.filter(
    (v) =>
      v.kind === 'show' &&
      new RegExp(goal.output, 'i').test(readable(v.label).replace(/[\s_·]/g, ''))
  )
  if (!shown.length) return 'output name'
  for (const vector of goal.vectors) {
    for (const [i, field] of bound.entries())
      if (!vm.set(field.label, vector[i])) return 'invalid input'
    const target = vector.at(-1)
    shown = shown.filter((v) => {
      const actual = vm.view.find((x) => x.id === v.id)?.value
      return (
        Number.isFinite(actual) &&
        Math.abs(actual - target) < Math.max(0.006, Math.abs(target) * 0.002)
      )
    })
  }
  return shown.length ? 'pass' : 'calculation'
}

for (const file of [
  'retired',
  'second',
  'third',
  'fourth',
  'fifth',
  'sixth',
  'seventh',
  'eighth',
  'ninth',
  'tenth',
  'eleventh',
]) {
  const goals = readFileSync(new URL(file + '.jsonl', import.meta.url), 'utf8')
    .trim()
    .split('\n')
    .map(JSON.parse)
  const scores = goals.map((goal) => ({ id: goal.id, diagnostic: test(goal) }))
  console.log(file, scores)
}
