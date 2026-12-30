// Post-test diagnostic ONLY. These hand-written labels use the revealed
// objectives, are never imported during training or inference and score no wins.
// Count only constructions that implement the entire task, including ordering.
import assert from 'node:assert/strict'
import { compile } from './compile.mjs'
import { probe } from './verify.mjs'
import { createMachine } from '../../public/program.js'
import { read, lines, save } from './blind/common.mjs'

const labels = {
  R01: {},
  R02: { key: 'yes', flag: 'negative', reduce: 'count' },
  R03: { reduce: 'low' },
  R04: { key: 'yes', flag: 'yes', reduce: 'raw' },
  R05: { map: 'mul' },
  R06: { flag: 'negative', reduce: 'mean' },
  R07: { key: 'yes', write: 'upsert', reduce: 'count' },
  R08: { key: 'yes', group: 'yes', reduce: 'count' },
  R09: 'checkbox-controlled sign',
  R10: { window: 'last', n: 3 },
  R11: 'longest run',
  R12: { key: 'yes', write: 'upsert', flag: 'negative', reduce: 'distinct' },
  R13: 'bracket and ceiling',
  R14: 'sorted top k',
  R15: 'sum of per-key floor divisions',
  R16: 'sorted list',
  P01: {},
  P02: 'clamped remaining amount',
  P03: { key: 'yes', flag: 'negative', reduce: 'raw' },
  P04: { where: 'ge', limit: 8000, reduce: 'count' },
  P05: { map: 'mul' },
  P06: { reduce: 'low' },
  P07: 'sorted projection',
  P08: 'sorted groups',
  P09: 'current run',
  P10: { key: 'yes', flag: 'yes', reduce: 'distinct' },
  P11: { window: 'last', n: 3, reduce: 'mean' },
  P12: 'bracket, ceiling and conditional discount',
}
const defaults = {
  mode: 'record',
  key: 'no',
  group: 'no',
  write: 'append',
  flag: 'no',
  map: 'x',
  reduce: 'sum',
  where: 'any',
  window: 'all',
}
const equal = (a, b) =>
  Array.isArray(b)
    ? Array.isArray(a) && a.length === b.length && b.every((v, i) => equal(a[i], v))
    : typeof b === 'number'
      ? Number.isFinite(a) && Math.abs(a - b) < 1e-7
      : a === b
const results = {}
for (const set of ['records', 'pairs']) {
  const groups = {}
  for (const item of lines(read(new URL('results/prompts/' + set + '.jsonl', import.meta.url)))) {
    const id = item.family ?? item.id
    if (groups[id]) continue
    const gold = labels[id]
    assert(gold)
    if (typeof gold === 'string') {
      groups[id] = { unsupported: gold }
      continue
    }
    const spec = { ...defaults, ...gold }
    const app = compile(spec)
    const simulation = probe(app, spec)
    assert(simulation.ok, id)
    const vm = createMachine(app[0].source)
    const fields = vm.view.filter((x) => ['num', 'text', 'check'].includes(x.format || x.kind))
    assert.deepEqual(
      fields.map((x) => x.format || x.kind),
      item.fields.map((f) => f[0]),
      id
    )
    const button = vm.view.find((x) => x.kind === 'button').id
    const out = vm.view.find((x) => !x.interactive && x.kind === item.output).id
    const check = (i) => assert(equal(vm.view[out].value, item.expected.at(i)), id + ' step ' + i)
    item.rows.forEach((row, i) => {
      row.forEach((v, j) => assert(vm.set(fields[j].label, v)))
      assert(vm.press(button))
      check(i)
    })
    assert(vm.undo())
    check(-2)
    assert(vm.press(button))
    check(-1)
    groups[id] = { spec, steps: item.rows.length + 2 }
  }
  const solved = Object.values(groups).filter((x) => x.steps).length
  results[set] = { n: Object.keys(groups).length, solved, groups }
  console.log(set, solved, 'constructed of', results[set].n)
}
save(process.argv[2], JSON.stringify(results, null, 2) + '\n')
