// Fast headless error analysis for development. Never a speech score.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { createMachine, plan } from '../../public/index.js'
import { exercise } from './exercise.js'
import { lines } from './audit.js'
import { readable } from '../../public/program-view.js'

const fmt = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 8 })
const print = (v) =>
  typeof v === 'number'
    ? fmt.format(v)
    : typeof v === 'boolean'
      ? v
        ? '예'
        : '아니요'
      : Array.isArray(v)
        ? v.map(print).join(' · ')
        : v
export function virtual(machine) {
  const inputs = () =>
    machine.view.filter((v) =>
      ['num', 'text', 'date', 'time', 'slider', 'choice', 'check'].includes(v.kind)
    )
  const actions = () => machine.view.filter((v) => v.kind === 'button')
  const groups = () =>
    machine.view.filter(
      (v) => v.kind === 'table' || (['grid', 'list'].includes(v.kind) && v.value.length)
    )
  const read = () => ({
    fields: inputs().map((v) => [
      readable(v.label),
      v.format ??
        { num: 'number', slider: 'range', check: 'checkbox', choice: 'select-one' }[v.kind] ??
        v.kind,
      v.kind === 'check' ? v.value : String(v.value),
    ]),
    actions: actions().map((v) => [v.label, v.enabled !== false]),
    outputs: machine.view
      .filter((v) => v.kind === 'show' || v.kind === 'meter')
      .map((v) => [
        readable(v.label),
        v.kind === 'meter' ? print(Math.round(v.value * 1000) / 10) + '%' : print(v.value),
      ]),
    groups: groups().map((v) => ({
      name: v.label,
      labels: v.headers ?? [],
      action: !!v.interactive,
      rows: v.value.map((r) => (v.kind === 'table' ? r.map(print) : [print(r)])),
    })),
    alerts: machine.view.filter((v) => v.kind === 'alert' && v.enabled).map((v) => print(v.value)),
  })
  const send = ([op, id, value]) => {
    if (op === 'set') machine.set(inputs()[id].label, value)
    else if (op === 'press') machine.press(actions()[id].id)
    else machine.press(groups()[id].id, value)
    return read()
  }
  return { read, send }
}

export function check(goal, source) {
  if (!source) return { passed: false, reason: 'No program' }
  const trace = []
  try {
    const d = virtual(createMachine(source))
    trace.push(d.read())
    exercise(goal, trace[0], (action) => {
      const view = d.send(action)
      trace.push([action, view])
      return view
    })
    return { passed: true, trace }
  } catch (error) {
    return { passed: false, reason: error.message, trace }
  }
}

export function development() {
  return lines(readFileSync(new URL('development.jsonl', import.meta.url), 'utf8'))
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const stats = new Map()
  let passed = 0,
    total = 0
  for (const goal of development()) {
    const { id, group, task, request } = goal
    const filter = process.argv.find((arg) => arg.startsWith('--only='))?.slice(7)
    if (filter && ![id, group, task].some((s) => s.match(filter))) continue
    const source = plan(request)?.[0]?.source
    const result = check(goal, source)
    const stat = stats.get(group) ?? [0, 0]
    stats.set(group, stat)
    stat[0] += Number(result.passed)
    stat[1]++
    passed += Number(result.passed)
    total++
    if (!result.passed || process.argv.includes('--all'))
      console.log(id, task, result.reason ?? '✓', request)
    if (process.argv.includes('--source') && (!result.passed || process.argv.includes('--all')))
      console.log(source)
  }
  for (const [group, [n, count]] of stats) console.log(group, n + '/' + count)
  console.log('Development only · typed · no microphone', passed + '/' + total)
}
