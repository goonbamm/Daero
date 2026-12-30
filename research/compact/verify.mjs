import { build } from './compiler.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
export function verify({ id, src, steps }) {
  const { machine: m } = build(src)
  let checks = 0
  for (const [n, step] of steps.entries()) {
    try {
      if (typeof step === 'string') {
        if (step === '~') assert.ok(m.undo())
        else if (step === '*') m.reset()
        else assert.equal(m.press(step.replace(/^-/, '')), !step.startsWith('-'))
      } else if (Array.isArray(step)) {
        assert.ok(m.press(...step))
      } else
        for (const [key, value] of Object.entries(step)) {
          const k = key.slice(1)
          if (!'=!@?'.includes(key[0])) {
            assert.ok(m.set(key, value))
            continue
          }
          const v = m.view.find((x) => x.label === k)
          const actual =
            key[0] === '@' ? m.read(k) : key[0] === '!' ? (v?.enabled ?? v?.interactive) : v?.value
          if (key[0] === '?')
            assert.ok(
              JSON.stringify(actual)?.includes(String(value)),
              JSON.stringify(actual) + ' missing ' + value
            )
          else if (typeof actual === 'number' && typeof value === 'number')
            assert.ok(Math.abs(actual - value) < 1e-6, actual + ' != ' + value)
          else assert.deepEqual(actual, value)
          checks++
        }
    } catch (e) {
      throw Error(id + ' step ' + n + ' ' + JSON.stringify(step) + ' ' + e.message)
    }
  }
  return checks
}
if (process.argv[1]?.endsWith('/verify.mjs')) {
  for (const path of process.argv.slice(2)) {
    const data = JSON.parse(readFileSync(path))
    for (const c of data) {
      try {
        const n = verify(c)
        console.log(c.id, n)
      } catch (e) {
        console.error(c.id, e.message)
        process.exitCode = 1
      }
    }
  }
}
