import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compileCalculator } from './compact.js'
import { judge, spec } from './score.mjs'
import { createMachine } from '../../../public/program.js'

const tasks = JSON.parse(readFileSync(process.argv[2] ?? new URL('goals.json', import.meta.url)))
const { formats, vectors, singles } = JSON.parse(
  readFileSync(new URL('formats.json', import.meta.url))
)
assert.equal(tasks.length, 24)
let negative = 0
for (const g of tasks) {
  const labels = g.inputs.map((s) => s.replaceAll(' ', ''))
  const output = g.output.replaceAll(' ', '')
  const line = [...labels, output, g.formula].join('|')
  const expression = g.formula.replace(/[abc]/g, (k) => labels['abc'.indexOf(k)])
  const answers = {
    genlet: compileCalculator(line),
    openui: compileCalculator(line, 'openui'),
    outline: labels.map((s) => s + '#1').join(' ') + ' | show ' + output + '=' + expression,
    compact: line,
  }
  for (const arm of Object.keys(formats)) {
    const accepted = spec(arm, answers[arm])
    assert.equal(accepted.arm, arm === 'openui' ? 'openui' : 'genlet')
    if (accepted.arm === 'genlet') {
      const vm = createMachine(accepted.source)
      for (const [i, values] of [...vectors, ...singles].entries()) {
        for (const [j, v] of values.entries()) assert(vm.set(labels[j], v))
        const value = vm.view.find((x) => x.kind === 'show').value
        assert(Math.abs(value - [...g.expected, ...g.expectedSingles][i]) <= 0.001, g.id)
      }
    }
  }
  const row = {
    labels: [...g.inputs, g.output],
    initial: [1, 1, 1],
    initialResult: g.initial,
    first: [g.firstEdit.expected, g.firstEdit.expected],
    readings: g.expected,
    retained: g.expected.at(-1),
    singles: g.expectedSingles,
  }
  assert(judge(g, row).passed, g.id)
  for (const change of [
    { labels: [g.inputs[0], g.inputs[1], g.inputs[0], g.output] },
    { labels: [...g.inputs, ''] },
    { initial: [1, 1, 0] },
    { initialResult: g.initial + 1 },
    { first: [g.firstEdit.expected, null] },
    { readings: [...g.expected.slice(0, -1), null] },
    { retained: NaN },
    { singles: [...g.expectedSingles.slice(0, -1), g.expectedSingles[2] + 1] },
    { stage: 'browser', error: 'missing surface' },
  ]) {
    assert(!judge(g, { ...row, ...change }).passed, g.id)
    negative++
  }
}
for (const [arm, [, example]] of Object.entries(formats)) {
  assert(spec(arm, example))
  // The OpenUI safety gate allows wrapped lines, then its parser decides.
  // Additional definitions and calls outside the passive subset must fail.
  assert.throws(() => spec(arm, example + '\npress 잘못된행동 = 0'))
  assert.throws(() => spec(arm, example + '\nNext()'))
}
console.log(tasks.length, 'keys · all three fields ·', negative, 'negative observations')
