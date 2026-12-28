// node research/flow/render.mjs > research/flow/render.json
// Replay the locked, hand-written fixtures only. The browser machine is read
// for comparison, never driven directly. The reference is always the raw VM.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { compileFlow } from '../../public/flow-compiler.js'
import { createMachine } from '../../public/program.js'
import { cases as events } from './events.mjs'
import { cases as groups } from './groups.mjs'
import { cases as other } from './other.mjs'

const fixtures = { ...events, ...groups, ...other }
const { result } = JSON.parse(readFileSync(new URL('phase1.json', import.meta.url)))
assert.equal(result.length, 16)
assert.deepEqual(new Set(result.map(({ id }) => id)), new Set(Object.keys(fixtures)))
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL('../../public/program-view.js', import.meta.url))],
  bundle: true,
  write: false,
  format: 'iife',
  globalName: 'renderer',
})
const asset = (name) => readFileSync(new URL('../../public/' + name, import.meta.url))
const css = asset('widgets.css')
  .toString()
  .replaceAll('./valley.webp', 'data:image/webp;base64,' + asset('valley.webp').toString('base64'))
// The standalone shell dimensions from portable.js, without the planner.
const shell = `<!doctype html><html lang="ko"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{margin:0;background:#f8faff}main{margin:6vh auto;width:min(92%,940px)}${css}</style>
<main><div class="genlet" lang="ko"><article class="widget program"></article></div></main></html>`

function snapshot() {
  const all = (selector, read) => Array.from(document.querySelectorAll(selector), read)
  return {
    view: window.vm.view,
    canUndo: window.vm.canUndo,
    overflow: document.documentElement.scrollWidth - innerWidth,
    errors: all(
      '.pg-error:not([hidden]), [aria-invalid="true"]',
      (el) => el.textContent || el.dataset.variable
    ),
    fields: all('[data-variable]', (el) => [el.dataset.variable, el.value]),
    buttons: all('.pg-actions button', (el) => [el.textContent, !el.disabled]),
    shows: all('.pg-value output', (el) => el.value),
    alerts: all('.pg-alert', (el) => (el.hidden ? null : el.textContent)),
    lists: all('.pg-list', (el) => Array.from(el.children, (cell) => cell.textContent)),
    tables: all('.pg-table tbody', (body) =>
      Array.from(body.rows)
        .filter((row) => !row.querySelector('.pg-blank'))
        .map((row) => Array.from(row.cells, (cell) => cell.textContent))
    ),
  }
}

const number = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 8 })
function display(value) {
  if (Array.isArray(value)) return value.map(display).join(' · ')
  if (typeof value === 'number') return number.format(value)
  if (typeof value === 'boolean') return value ? '예' : '아니요'
  return value
}
function expected(vm) {
  const of = (...kinds) => vm.view.filter((v) => kinds.includes(v.kind))
  return {
    view: vm.view,
    canUndo: vm.canUndo,
    overflow: 0,
    errors: [],
    fields: of('text', 'num').map((v) => [v.label, String(v.value)]),
    buttons: of('button').map((v) => [v.label, v.enabled !== false]),
    shows: of('show').map((v) => display(v.value)),
    alerts: of('alert').map((v) => (v.enabled ? display(v.value) : null)),
    lists: of('list').map((v) => v.value.map(display)),
    tables: of('table').map((v) => v.value.map((row) => row.map(display))),
  }
}

async function interact(page, vm, [op, label, value]) {
  const field = page.locator('[data-variable="' + label + '"]')
  if (op === 'set') return field.fill(String(value))
  if (op === 'read') return assert.equal(await field.inputValue(), String(vm.read(label)))
  if (op === 'undo' || op === 'reset')
    return page
      .getByRole('button', { name: op === 'undo' ? '실행 취소' : '초기화', exact: true })
      .click()
  assert.equal(op, 'press')
  const target = vm.view.find((v) => v.interactive && v.label === label)
  if (target.kind === 'list') {
    const index = vm.view.filter((v) => v.kind === 'list').indexOf(target)
    return page.locator('.pg-list').nth(index).getByRole('button').nth(value).click()
  }
  assert.equal(target.kind, 'button')
  const control = page.getByRole('button', { name: label, exact: true })
  // Allow an attempted pointer click on a known disabled button. Chromium
  // must suppress it. An ordinary Playwright click would wait for enablement.
  await control.click({ force: target.enabled === false })
}

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
})
async function suite(arm, viewport) {
  const page = await browser.newPage({ viewport, locale: 'ko-KR', reducedMotion: 'reduce' })
  page.setDefaultTimeout(3500)
  let errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  await page.setContent(shell)
  await page.addScriptTag({ content: outputFiles[0].text })
  const rows = []
  for (const { id, raw, flow } of result) {
    assert(raw.pass && flow.pass)
    assert.deepEqual(raw.actions, flow.actions)
    const { source, graph } = fixtures[id]
    const vm = createMachine(source)
    const row = { id, steps: 0, firstChange: null, disabledPresses: 0, overflow: 0, errors }
    async function check() {
      const actual = await page.evaluate(snapshot)
      row.overflow = Math.max(row.overflow, actual.overflow)
      assert.deepEqual(actual, expected(vm))
    }
    try {
      const code = arm === 'raw' ? source : compileFlow(structuredClone(graph))
      assert(code)
      await page.evaluate((source) => {
        const root = document.querySelector('article')
        root.replaceChildren()
        window.vm = window.renderer.programView(root, { source }, true).machine
        window.scrollTo(0, 0)
      }, code)
      await check()
      for (const action of raw.actions) {
        const [op, ...args] = action
        const before = vm.view
        await interact(page, vm, action)
        const accepted = vm[op](...args)
        if (op === 'press' && !accepted) row.disabledPresses++
        await check()
        row.steps++
        if (!row.firstChange && !isDeepStrictEqual(before, vm.view)) row.firstChange = row.steps
      }
      assert(row.firstChange, 'No changed view')
    } catch (e) {
      row.nextAction = raw.actions[row.steps]
      errors.push(e.message.slice(0, 700))
      console.error(arm, viewport.width, id, row.steps, row.nextAction, errors)
    }
    rows.push(row)
    errors = []
  }
  await page.close()
  return { arm, viewport, rows }
}

try {
  const sizes = [
    { width: 360, height: 820 },
    { width: 1280, height: 880 },
  ]
  const suites = await Promise.all(
    sizes.flatMap((size) => ['raw', 'flow'].map((arm) => suite(arm, size)))
  )
  const rows = suites.flatMap((s) => s.rows)
  const counts = {
    passes: rows.filter((r) => !r.errors.length && !r.overflow && r.firstChange).length,
    steps: rows.reduce((n, r) => n + r.steps, 0),
    disabledPresses: rows.reduce((n, r) => n + r.disabledPresses, 0),
  }
  console.error(counts)
  console.log(JSON.stringify({ browser: browser.version(), counts, suites }, null, 2))
  assert.equal(counts.passes, 64)
} finally {
  await browser.close()
}
