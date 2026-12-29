// Replay a literal script against the captured program, never a new plan.
// An unmet precondition is a failure. It cannot prove a novel dependency.
import assert from 'node:assert/strict'
import { createMachine } from '../../../public/program.js'
const own = (o, k) => Object.hasOwn(o, k)
const canonical = (x) => JSON.stringify(x)
const unordered = (arr) => arr.map(canonical).sort()
export function execute(source, script) {
  const events = []
  let m,
    reason = 'program'
  try {
    assert(source && Array.isArray(script) && script.length)
    m = createMachine(source)
    let actions = 0,
      checks = 0
    for (const [index, step] of script.entries()) {
      const [kind, name, value, options = {}] = step
      reason = 'action'
      if (kind === 'set') {
        assert(step.length === 3)
        const fields = m.view.filter(
          (p) =>
            p.label === name &&
            ['num', 'text', 'paragraph', 'date', 'time', 'slider', 'choice', 'check'].includes(
              p.kind
            )
        )
        assert.equal(fields.length, 1)
        assert(m.set(name, value))
        assert.equal(m.view.find((p) => p.id === fields[0].id).value, value)
        actions++
      } else if (kind === 'press') {
        assert(step.length === 2 || step.length === 3)
        assert(m.press(name, value))
        actions++
      } else if (kind === 'undo') {
        assert.equal(step.length, 1)
        assert(m.undo())
        actions++
      } else {
        assert.equal(kind, 'expect')
        assert(actions > 0)
        assert(step.length === 3 || step.length === 4)
        assert(
          Object.keys(options).every((k) =>
            ['unordered', 'columns', 'tolerance', 'kind'].includes(k)
          )
        )
        reason = 'binding'
        const candidates = m.view.filter(
          (p) => p.label === name && (!options.kind || p.kind === options.kind)
        )
        assert.equal(candidates.length, 1)
        const c = candidates[0]
        assert(own(c, 'value'))
        let actual = c.value
        if (options.columns) {
          assert.equal(c.kind, 'table')
          assert(Array.isArray(options.columns) && options.columns.length)
          for (const n of options.columns)
            assert(Number.isInteger(n) && n >= 0 && n < c.headers.length)
          actual = actual.map((row) => options.columns.map((n) => row[n]))
        }
        let pass
        if (options.unordered) {
          assert(Array.isArray(actual) && Array.isArray(value) && options.tolerance == null)
          pass = canonical(unordered(actual)) === canonical(unordered(value))
        } else if (options.tolerance != null) {
          assert(
            Number.isFinite(actual) && Number.isFinite(value) && Number.isFinite(options.tolerance)
          )
          assert(options.tolerance >= 0)
          pass = Math.abs(actual - value) <= options.tolerance
        } else pass = canonical(actual) === canonical(value)
        events.push({ index, name, actual, expected: value, pass })
        checks++
      }
    }
    assert(actions > 0 && checks > 0)
    if (events.some((e) => !e.pass)) return { pass: false, reason: 'value', events }
    return { pass: true, events }
  } catch {
    return { pass: false, reason, events }
  }
}
