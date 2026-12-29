import { appendFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { withBrowser, sha } from './browser.mjs'
import { measure } from './measure.mjs'
import { goals, order, sample, arms, first } from './action-report.mjs'

const [release, guarded, lab, log, flag] = process.argv.slice(2)
assert(log && (flag == null || flag === '--smoke'))
const tasks = flag ? sample : order

async function screen() {
  await new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f)))
  const area = document.querySelector('#surface')
  const map = (selector, fn) =>
    Array.from(area.querySelectorAll(selector))
      .filter((el) => el.getClientRects().length > 0)
      .map(fn)
  const values = map('output', (el) => el.innerText.trim())
  const lists = map('.pg-list > div.pg-cell', (el) => el.innerText.trim())
  const tables = map('.pg-table', (el) =>
    Array.from(el.tBodies[0].rows, (row) => Array.from(row.cells, (c) => c.innerText.trim()))
  )
  const records = map('.pg-list > button.pg-cell', (el) => el.innerText.trim())
  const fields = map('[data-variable]', (el) => [el.dataset.variable, el.value])
  const undo = area.querySelector('button[aria-label="실행 취소"]')
  return {
    values,
    lists,
    tables,
    records,
    fields,
    canUndo: !!undo && !undo.disabled,
    elapsed: performance.now() - window.actionStart,
  }
}

async function track(page, row) {
  page.setDefaultTimeout(2000)
  await page.evaluate(() => {
    document.addEventListener(
      'input',
      function start(e) {
        if (e.target.id !== 'text') return
        window.actionStart = performance.now()
        document.removeEventListener('input', start, true)
      },
      true
    )
  })
  await measure(page, row)
  if (row.errors.length || row.declined) return
  const panel = page.locator('#surface')
  row.form = await panel
    .locator('[data-variable]')
    .evaluateAll((els) => els.map((e) => [e.dataset.variable, e.type]))
  const test = first(
    goals.find((q) => q.id === row.id),
    row.form
  )
  if (!test) return
  row.writes = []
  for (const [field, value] of test.fill) {
    const input = panel.locator('[data-variable=' + JSON.stringify(field) + ']')
    await input.fill(value)
    row.writes.push([field, await input.inputValue()])
  }
  const enabled = panel.locator('button.primary:enabled:visible')
  row.enabled = await enabled.allInnerTexts()
  const button =
    row.enabled.length > 1 ? enabled.filter({ hasText: /^(추가|저장|기록|등록)$/ }) : enabled
  if ((await button.count()) !== 1) {
    row.stop = 'unavailable'
    return
  }
  row.selected = await button.innerText()
  const { elapsed: when, ...before } = await page.evaluate(screen)
  row.before = before
  row.filledMs = when
  await button.click()
  row.after = await page.evaluate(screen)
  if (!row.after.canUndo) {
    row.stop = 'undo unavailable'
    return
  }
  await panel.getByRole('button', { name: '실행 취소', exact: true }).click()
  const { elapsed, ...restored } = await page.evaluate(screen)
  row.restored = restored
  row.undoMs = elapsed
}

await withBrowser(
  [release, guarded, lab],
  ['action.mjs', 'action-report.mjs', 'measure.mjs'],
  async (meta, visit) => {
    writeFileSync(
      log,
      JSON.stringify({ ...meta, inputs: sha(JSON.stringify(tasks)), smoke: !!flag }) + '\n',
      { flag: 'wx' }
    )
    for (const task of tasks) {
      const row = { ...task }
      await visit(row, (page) => track(page, row))
      appendFileSync(log, JSON.stringify(row) + '\n')
    }
    console.log(tasks.length, 'development visits')
  },
  arms
)
