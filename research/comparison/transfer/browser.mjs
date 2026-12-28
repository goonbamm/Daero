import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { spec, judge } from './score.mjs'
import { compileCalculator } from './compact.js'
import { named } from '../six/judge.mjs'

const file = (name) => new URL(name, import.meta.url)
const read = (name) => JSON.parse(readFileSync(file(name)))
const send = (data) => process.stdout.write(JSON.stringify(data) + '\n')
const { formats, vectors, singles } = read('formats.json')
const targets = ['openui', 'jsonRender', 'a2ui']
const controls = process.argv.includes('--controls')
const warm = process.argv.includes('--warm')
const goals = warm ? [] : read('goals.json')
const goalById = new Map(goals.map((g) => [g.id, g]))
for (const g of goals)
  assert(
    [...g.roles, g.out].every(
      (p, i) => named(p, [...g.inputs, g.output][i]) && !new RegExp(p).test('')
    ),
    g.id
  )
const total = (row) => row.reduce((v, x) => v + x, 0)
const example = {
  roles: ['월요일', '화요일', '수요일'],
  out: '총량',
  initial: 3,
  firstEdit: { index: 0, value: 9, expected: 11 },
  expected: vectors.map(total),
  expectedSingles: singles.map(total),
}
const code = (
  await build({
    entryPoints: [fileURLToPath(file('dom.js'))],
    bundle: true,
    minify: true,
    format: 'iife',
    globalName: 'bench',
    write: false,
    define: { 'process.env.NODE_ENV': '"production"' },
  })
).outputFiles[0].text
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const requests = [],
  errors = []
const fail = (stage, e) => ({ stage, error: String(e).split('\n')[0].slice(0, 180) })
try {
  const page = await browser.newPage({
    offline: true,
    locale: 'ko-KR',
    viewport: { width: 1024, height: 768 },
  })
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) requests.push(r.url())
  })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  let active
  await page.exposeFunction('reportFirst', () => send({ event: 'first', ...active }))
  await page.setContent('<!doctype html><html lang="ko"><body><main></main></body></html>')
  await page.addStyleTag({ content: readFileSync(file('../../../public/widgets.css'), 'utf8') })
  await page.addScriptTag({ content: code })
  await page.evaluate(() => document.fonts.ready.then(() => true))
  async function observe(program, g, measured = false) {
    const { index, value } = g.firstEdit
    errors.length = 0
    try {
      const data = { ...program, edit: { index, value }, vectors, singles, measured }
      const row = await page.evaluate((obj) => window.bench.run(obj), data)
      if (errors.length) return fail('browser', errors.join(' '))
      return row
    } catch (e) {
      return fail('browser', e.message)
    }
  }
  async function portable(raw, g) {
    const rows = {}
    for (const arm of targets) {
      const source = compileCalculator(raw, arm)
      const row = source ? await observe({ arm, source }, g) : fail('gate', 'Invalid compact plan')
      rows[arm] = { row, score: judge(g, row) }
    }
    return rows
  }
  async function controlsFor(g, answers) {
    for (const [arm, line] of Object.entries(answers)) {
      const row = await observe(spec(arm, line), g)
      assert(judge(g, row).passed, JSON.stringify({ arm, row, id: g.id }))
    }
    for (const [arm, result] of Object.entries(await portable(answers.compact, g)))
      assert(result.score.passed, JSON.stringify({ arm, result, id: g.id }))
  }
  await controlsFor(
    example,
    Object.fromEntries(Object.entries(formats).map(([arm, [, ans]]) => [arm, ans]))
  )
  const environment = {
    browser: browser.version(),
    node: process.version,
    bundle: createHash('sha256').update(code).digest('hex'),
  }
  if (controls) {
    for (const goal of goals) {
      const labels = goal.inputs.map((s) => s.replaceAll(' ', ''))
      const out = goal.output.replaceAll(' ', '')
      const expr = goal.formula
        .replace(/[abc]/g, (x) => labels['abc'.indexOf(x)])
        .replaceAll(' ', '')
      const compact = [...labels, out, goal.formula].join('|')
      const outline = labels.map((s) => s + '#1').join(' ') + ' | show ' + out + '=' + expr
      await controlsFor(goal, {
        genlet: compileCalculator(compact),
        openui: compileCalculator(compact, 'openui'),
        outline,
        compact,
      })
    }
    send({ checked: goals.length * 7, failed: 0, environment })
  } else {
    send({ event: 'ready', warmed: Object.keys(formats), environment })
    for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
      const { arm, id, raw, finish, transfer } = JSON.parse(line)
      const g = goalById.get(id)
      assert(g && Object.hasOwn(formats, arm))
      active = { arm, id }
      let row, program
      if (finish !== 'stop') row = fail('generation', finish ?? 'Incomplete')
      else
        try {
          program = spec(arm, raw)
        } catch (e) {
          row = fail('gate', e.message)
        }
      if (program) row = await observe(program, g, true)
      const msg = { event: 'complete', id, arm, row, score: judge(g, row) }
      if (transfer && arm === 'compact') {
        msg.portable = program
          ? await portable(raw, g)
          : Object.fromEntries(targets.map((t) => [t, { row, score: judge(g, row) }]))
      }
      assert(!requests.length)
      send(msg)
    }
  }
  assert(!requests.length)
} finally {
  await browser.close()
}
