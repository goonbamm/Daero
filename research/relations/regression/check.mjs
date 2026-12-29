import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { dates, keys, mutations } from './manual.mjs'
import { execute, replay } from './runner.js'
import { decode, encode } from '../codec.js'
import { lower } from '../lower.js'
import * as direct from '../../scale/decision/probes.mjs'
import { compileFlow } from '../../../public/flow-compiler.js'
import { createMachine } from '../../../public/program.js'

const read = (path) => readFileSync(new URL(path, import.meta.url))
const sha = (buf) => createHash('sha256').update(buf).digest('hex')
// A literal transcript of the callbacks in the pinned public test. The
// transcript must still pass the old programs, including undo on every edit.
assert.equal(
  sha(read('../../scale/decision/check.mjs')),
  '465303c4fea7363613bfde4a03e0e561116213391e5bb3637bb961eeaaaece31'
)
assert.equal(
  sha(read('./actions.json')),
  '4c70bde7f0b1317f4c17fc6f86bd835845fda73751744cabd74fee170edac43c'
)
const tests = JSON.parse(read('./actions.json'))
const cases = []
const original = []
for (const [family, apps] of Object.entries({ dates, keys })) {
  assert.deepEqual(Object.keys(apps), Object.keys(direct[family]))
  for (const [id, slots] of Object.entries(apps)) {
    const steps = tests[id]
    const ref = direct[family][id]
    original.push(execute(compileFlow(ref), steps))
    const packet = encode(ref.title, slots)
    assert.deepEqual(decode(JSON.parse(JSON.stringify(packet))), slots)
    const neg = structuredClone(slots)
    const [i, op, ...args] = mutations[id]
    if (args.length) neg[i].splice(2, 9, ...args)
    neg[i][0] = op
    cases.push({ id, family, steps, packet, negative: encode(ref.title, neg) })
  }
}
assert.equal(cases.length, 16)
assert.equal(Object.keys(tests).length, 16)
const observations = cases.map((c, i) => {
  const result = replay(c)
  assert.equal(result.checks, original[i].checks)
  assert.equal(result.caught, true, c.id)
  return result
})
// Cross the serialization boundary twice, then use the same closed VM in a
// real Chromium renderer. No source code from the packets is executed as JS.
let chromiumVersion = null
if (process.argv.includes('--browser')) {
  const { build } = await import('esbuild')
  const { chromium } = await import('playwright')
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL('./runner.js', import.meta.url))],
    write: false,
    bundle: true,
    format: 'iife',
    globalName: 'Regression',
    platform: 'browser',
  })
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    args: ['--disable-dev-shm-usage'],
  })
  try {
    chromiumVersion = browser.version()
    const context = await browser.newContext({ offline: true, serviceWorkers: 'block' })
    const page = await context.newPage()
    await page.addScriptTag({ content: outputFiles[0].text })
    const actual = await page.evaluate(
      (rows) => JSON.parse(rows).map((c) => globalThis.Regression.replay(c)),
      JSON.stringify(cases)
    )
    assert.deepEqual(actual, observations)
    await context.close()
  } finally {
    await browser.close()
  }
}
const bad = [
  (p) => (p.rows[0][0] = 999),
  (p) => (p.rows[0][1] = 999),
  (p) => (p.rows[0][2] = 1),
  (p) => (p.rows[2][4] = 3),
  (p) => (p.rows[3][3] = 2),
  (p) => (p.rows[2][6] = 1),
  (p) => p.rows[0].fill(0),
  (p) => (p.labels[1] = 'X\nbutton'),
  (p) => (p.labels[2] = p.labels[1]),
  (p) => p.rows.pop(),
  (p) => p.labels.push('x'),
  (p) => (p.version = 0),
  (p) => (p.rows[0][7] = NaN),
]
for (const change of bad) {
  const packet = structuredClone(cases.find((c) => c.id === 'R11').packet)
  change(packet)
  assert.throws(() => lower(packet))
}
assert.throws(() => encode('x', Array(17).fill(['text', 'x'])))
assert.throws(() =>
  lower(
    encode('x', [
      ['date', '날짜'],
      ['num', '금액', 0],
      ['add', '', 0, 1],
      ['show', '합', 2],
    ])
  )
)
assert.throws(() =>
  lower(
    encode('x', [
      ['text', '명'],
      ['num', '값', 0],
      ['append', '추가', 0, 1],
      ['gCount', '수', 2, 0],
      ['sum', '', 3, 1],
      ['show', '합', 4],
    ])
  )
)
function machine(id) {
  return createMachine(observations.find((x) => x.id === id).source)
}
const clock = machine('R10')
clock.set('출근', '23:59')
clock.set('퇴근', '00:01')
for (const invalid of [-1, 3]) {
  clock.set('휴게', invalid)
  const snapshot = clock.view
  assert.equal(clock.press('저장'), false)
  assert.deepEqual(clock.view, snapshot)
}
const date = machine('R12')
assert.throws(() => date.set('출발일', '2027-02-29'))
assert.throws(() => date.set('출발', '24:01'))
const tx = machine('S11')
tx.set('항목', 'a')
tx.set('받을항목', 'b')
tx.set('이체액', 10)
assert.equal(tx.press('이체'), false)
assert.equal(tx.press('추가'), false)
tx.press('설정')
assert.equal(tx.press('이체'), false)
tx.set('받을항목', 'a')
assert.equal(tx.press('이체'), false)
console.log(
  JSON.stringify(
    {
      node: process.version,
      chromiumVersion,
      cases: observations.map(({ source, ...data }, i) => ({
        ...data,
        family: cases[i].family,
        programSHA256: sha(source),
      })),
      assertions: observations.reduce((s, r) => s + r.checks, 0),
      undos: observations.reduce((s, r) => s + r.undos, 0),
      mutations: observations.filter((r) => r.caught).length,
      rejectedPackets: bad.length + 3,
    },
    null,
    2
  )
)
