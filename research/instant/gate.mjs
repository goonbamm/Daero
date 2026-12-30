import fs from 'node:fs'
import assert from 'node:assert/strict'
import { build } from '../compact/compiler.mjs'
import { verify } from '../compact/verify.mjs'
import { performance } from 'node:perf_hooks'
const read = (f) => JSON.parse(fs.readFileSync(f + '.json', 'utf8'))
const dev = process.argv[2] === 'dev'
const goals = read(dev ? '../clause/requests' : 'sealed')
assert.equal(goals.length, 20)
const unique = (s) => s.normalize('NFC').replace(/[^\p{L}\p{N}]/gu, '')
assert.equal(new Set(goals.map((r) => unique(r.text))).size, 20)
if (!dev) {
  const old = new Set(
    [
      ...read('../clause/requests'),
      ...fs.readFileSync('../forms/pilot.jsonl', 'utf8').trim().split('\n').map(JSON.parse),
    ].map((x) => unique(x.text))
  )
  for (const { text } of goals) assert(!old.has(unique(text)))
}
if (process.argv[2] === 'split') {
  for (const [i, k] of ['a', 'b', 'c'].entries())
    fs.writeFileSync(
      'input-' + k + '.json',
      JSON.stringify(
        goals.filter((_, j) => j % 3 === i).map(({ id, text }) => ({ id, text })),
        null,
        2
      )
    )
  process.exit()
}
const outputs = ['a', 'b', 'c'].flatMap((k) => read((dev ? 'dev-' : 'raw-') + k))
assert.equal(new Set(outputs.map((r) => r.id)).size, 20)
assert.equal(outputs.length, 20)
const cases = dev ? outputs : ['a', 'b', 'c'].flatMap((k) => read('tests-' + k))
assert.equal(cases.length, 20)
const items = goals.map(({ id, text, checks }) => {
  const { src } = outputs.find((x) => x.id === id)
  const { suites, note, complete = true } = cases.find((x) => x.id === id)
  const errors = []
  let runnable = false
  try {
    runnable = build(src).machine.view.length > 0
  } catch (e) {
    errors.push(e.message)
  }
  const results = checks.map((_, i) => {
    try {
      const steps = suites[i]
      assert(
        steps.some(
          (x) => x && typeof x === 'object' && Object.keys(x).some((k) => '=?!'.includes(k[0]))
        ),
        'No observable check'
      )
      return verify({ src, id, steps })
    } catch (e) {
      errors.push(e.message)
      return 0
    }
  })
  const passed = checks.length === 2 && results.every(Boolean) && complete && runnable
  return {
    id,
    title: src.split('\n')[0],
    text,
    checks,
    src,
    passed,
    runnable,
    results,
    errors,
    note: note || (passed ? '두 시나리오 통과' : '검증 실패'),
    size: 'GPT · ' + src.length + '자 · ' + src.split('\n').length + '줄',
  }
})
const times = []
for (let j = -3; j < 20; j++)
  for (const r of items.filter((r) => r.runnable)) {
    const t = performance.now()
    build(r.src).machine.view
    if (j >= 0) times.push(performance.now() - t)
  }
times.sort((a, b) => a - b)
const n = items.filter((r) => r.passed).length
console.log({
  passed: n,
  runnable: items.filter((r) => r.runnable).length,
  vmOnly: {
    n: times.length,
    p50: times[Math.floor(times.length / 2)],
    p95: times[Math.ceil(times.length * 0.95) - 1],
  },
})
for (const r of items.filter((r) => !r.passed))
  console.log(r.id, r.note, r.errors.join(' ').slice(0, 150))
fs.writeFileSync(dev ? 'dev.json' : 'items.json', JSON.stringify(items, null, 2))
if (n < (dev ? 16 : 12)) process.exitCode = 1
