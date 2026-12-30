// Development diagnostic only. This is one stock-ledger topology, not 20,000
// independent intents. The probes use the specification, never the mutated AST.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { createMachine } from '../../public/program.js'
import { compile } from './planner.mjs'

const mutations = {
  dropUpper: ([, , inc]) => {
    inc.guard = 'none'
  },
  dropLower: ([, , , dec]) => {
    dec.guard = 'none'
  },
  wrongIncrementSource: ([, , inc]) => {
    inc.source = 'one'
  },
  wrongDecrementSource: ([, , , dec]) => {
    dec.source = 'one'
  },
  capTooSmall: ([, , inc]) => {
    inc.value--
  },
  capTooLarge: ([, , inc]) => {
    inc.value++
  },
  wrongStart: ([state]) => {
    state.value++
  },
  omittedStart: ([state]) => {
    state.value = 0
  },
}

function ledger(initial, cap) {
  return [
    { op: 'state', target: 'main', label: '재고', value: initial },
    { op: 'input', label: '수량' },
    { op: 'inc', target: 'main', source: 'field', guard: 'cap', label: '입고', value: cap },
    { op: 'dec', target: 'main', source: 'field', guard: 'floor', label: '출고' },
  ]
}

// Positive amounts only. A rejected press must preserve the displayed balance.
// The first two actions are the smoke test. The rest probe both boundaries.
function probe(graph, initial, cap) {
  const specs = compile(graph)
  assert.equal(specs.length, 1)
  const vm = createMachine(specs[0].source)
  const shown = () => {
    const item = vm.view.find((x) => x.kind === 'show' && typeof x.value === 'number')
    assert(item, 'missing numeric output')
    return item.value
  }
  if (shown() !== initial) return 'start'
  const steps = [
    ['입고', 2, true, initial + 2, 'increment'],
    ['출고', 2, true, initial, 'decrement'],
    ['입고', cap - initial, true, cap, 'atCap'],
    ['입고', 1, false, cap, 'overCap'],
    ['출고', cap, true, 0, 'atZero'],
    ['출고', 1, false, 0, 'belowZero'],
  ]
  for (const [button, amount, enabled, balance, tag] of steps) {
    assert(vm.set('수량', amount), 'failed to supply probe amount')
    const pressed = vm.press(button)
    if (pressed !== enabled || shown() !== balance) return tag
  }
  return null
}

const configurations = 2500
const rows = {}
for (const [name, mutate] of Object.entries({ control: () => {}, ...mutations })) {
  const row = { n: configurations, smokeRejected: 0, rejected: 0, firstMismatch: {} }
  for (let i = 0; i < configurations; i++) {
    const cap = 20 + i
    const initial = 3 + ((i * 73 + 11) % (cap - 6))
    const graph = ledger(initial, cap)
    mutate(graph)
    const tag = probe(graph, initial, cap)
    if (tag) {
      if (['start', 'increment', 'decrement'].includes(tag)) row.smokeRejected++
      row.rejected++
      row.firstMismatch[tag] = (row.firstMismatch[tag] ?? 0) + 1
    }
  }
  rows[name] = row
}
const total = (key) => Object.keys(mutations).reduce((n, k) => n + rows[k][key], 0)
const cases = total('n')
const detected = total('rejected')
const report = {
  topology: 'one bounded inventory, two actions, one numeric input',
  configurations,
  mutationTemplates: Object.keys(mutations).length,
  cases,
  smokeDetected: total('smokeRejected'),
  detected,
  missed: cases - detected,
  detectionRate: detected / cases,
  controlFalsePositiveRate: rows.control.rejected / configurations,
  rows,
}
const body = JSON.stringify(report, null, 2) + '\n'
if (process.argv[2]) writeFileSync(process.argv[2], body, { flag: 'wx' })
else process.stdout.write(body)
