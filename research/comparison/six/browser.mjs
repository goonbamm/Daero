// Offline Chromium worker. JSON lines over stdin/out. Only whitelisted declarative
// answers can reach a renderer. No model text is executed as JavaScript.
import { createHash } from 'node:crypto'
import { createInterface } from 'node:readline'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { cpus, arch, platform, availableParallelism } from 'node:os'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { isProgram } from '../../../public/program.js'
import { makePredictor } from '../../../public/flow.js'
import { mountable } from '../score.js'
import { judge, named, reversed } from './judge.mjs'

const here = (name) => new URL(name, import.meta.url)
const read = (name) => JSON.parse(readFileSync(here(name)))
const sha = (buf) => createHash('sha256').update(buf).digest('hex')
const send = (data) => process.stdout.write(JSON.stringify(data) + '\n')
const pilot = read('../pilot7.json')
const goals = read('./goals.json')
const tasks = new Map(goals.map((g) => [g.id, g]))
for (const goal of goals) {
  assert(
    goal.roles.every((p, i) => named(p, goal.inputs[i])) && named(goal.out, goal.output),
    goal.id
  )
  assert(
    [...goal.roles, goal.out].every((p) => !new RegExp(p).test('')),
    goal.id
  )
}
const weights = {}
const predictors = {}
function loadFlow(name, path, hash) {
  const buf = readFileSync(path)
  assert.equal(sha(buf), hash)
  weights[name] = hash
  predictors[name] = makePredictor(JSON.parse(buf.toString().replace(/^export default /, '')))
}
if (process.argv[2]) {
  loadFlow(
    'flow',
    here('../../../public/flow-weights.js'),
    read('../../scale/cpu/original.json').model.published_sha256
  )
  loadFlow(
    'natural403',
    join(process.argv[2], 'js-tune-natural-403/candidate.js'),
    read('../../scale/cpu/tune-natural-403/int8.json').browser_weights_sha256
  )
}

const code = (
  await build({
    entryPoints: [fileURLToPath(here('./probe.js'))],
    bundle: true,
    write: false,
    minify: true,
    format: 'iife',
    globalName: 'bench',
    define: { 'process.env.NODE_ENV': '"production"' },
  })
).outputFiles[0].text
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const urls = []
const failed = (stage, message) => ({ stage, error: String(message).split('\n')[0].slice(0, 180) })
const fixture = {
  id: 'warmup',
  roles: ['오전', '오후'],
  out: '총량',
  initial: 2,
  firstEdit: { index: 0, value: 9, expected: 10 },
  expected: pilot.vectors.map(([a, b]) => a + b),
  expectedSingles: [20, 17],
}
try {
  const page = await browser.newPage({
    offline: true,
    locale: 'ko-KR',
    viewport: { width: 1024, height: 768 },
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) urls.push(r.url())
  })
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  let active = null
  await page.exposeFunction('reportFirst', () => {
    if (active) send({ event: 'first', ...active })
  })
  await page.setContent('<!doctype html><html lang="ko"><body><main></main></body></html>')
  await page.addStyleTag({ content: readFileSync(here('../../../public/widgets.css'), 'utf8') })
  await page.addScriptTag({ content: code })
  await page.evaluate(() => document.fonts.ready.then(() => true))
  async function observe(spec, goal, reverse) {
    errors.length = 0
    try {
      const args = {
        ...spec,
        vectors: pilot.vectors,
        edit: { index: goal.firstEdit.index, value: goal.firstEdit.value },
        reverse,
      }
      const row = await page.evaluate((args) => window.bench.probe(args), args)
      if (errors.length) Object.assign(row, failed('browser', errors.join(' ')))
      return row
    } catch (e) {
      return failed('browser', e.message)
    }
  }
  async function measure(spec, goal) {
    const result = await observe(spec, goal, false)
    if (!result.error && reversed(goal, result.labels))
      result.swapped = await observe(spec, goal, true)
    assert(!urls.length, 'Unexpected online request')
    return result
  }
  // Each adapter gets the same worked example as a warm-up and a positive check.
  const warmed = []
  for (const [arm, [, raw]] of Object.entries(pilot.formats)) {
    const row = await measure(mountable(arm, raw), fixture)
    assert(judge(fixture, row).passed, JSON.stringify({ arm, row }))
    warmed.push(arm)
  }
  for (const predict of Object.values(predictors)) predict(pilot.example)
  send({
    event: 'ready',
    warmed,
    weights,
    environment: {
      browser: browser.version(),
      cpu: cpus()[0].model,
      parallelism: availableParallelism(),
      system: platform() + '-' + arch(),
      node: process.version,
      bundle: sha(code),
      lock: sha(readFileSync(here('../package-lock.json'))),
    },
  })

  for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
    const req = JSON.parse(line)
    const { id, arm } = req
    const goal = tasks.get(id)
    assert(goal)
    active = { id, arm }
    let row,
      spec,
      extra = {}
    if (Object.hasOwn(predictors, arm)) {
      const p = predictors[arm](goal.text)
      extra = { raw: p?.source ?? '', action: p?.nodes?.[15]?.op ?? null }
      if (!p) row = failed('declined', 'No direct prediction')
      else if (extra.action !== 'calculate' || !isProgram(p.source))
        row = failed('shape', 'Not a passive calculation')
      else spec = { arm: 'genlet', source: p.source }
    } else {
      assert(Object.hasOwn(pilot.formats, arm))
      if (req.finish !== 'stop') row = failed('generation', req.finish ?? 'Incomplete')
      else {
        try {
          spec = mountable(arm, req.raw)
        } catch (e) {
          row = failed('gate', e.message)
        }
      }
    }
    if (!row) row = await measure(spec, goal)
    active = null
    send({ event: 'complete', id, arm, ...extra, row, score: judge(goal, row) })
  }
  assert(!urls.length)
} finally {
  await browser.close()
}
