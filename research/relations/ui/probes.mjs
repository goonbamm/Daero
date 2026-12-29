// Public Flow regression fixtures only. These exercise UI/state transitions,
// independently of any new planner scores or timing measurements.
import { isDeepStrictEqual } from 'node:util'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { withBrowser, arms, viewports } from './browser.mjs'

const [control, candidate, out] = process.argv.slice(2)
assert(out && process.argv.length === 5, 'node probes.mjs CONTROL.html CANDIDATE.html OUT.json')
assert(!existsSync(out), 'Use a new output filename')
const fixture = (file) => JSON.parse(readFileSync(new URL('../../flow/' + file, import.meta.url)))
const edit = fixture('contrast.json').find((x) => x.variant === '수정').text
const other = fixture('targeted.json').find((x) => x.id === 'T13').text

async function probe(page, row) {
  const prompt = page.locator('#text')
  const surface = page.locator('#surface')
  const button = (name) => surface.getByRole('button', { name, exact: true })
  const checks = row.checks
  async function inspect(key) {
    const state = await surface.evaluate(async (el) => {
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
      return {
        query: document.querySelector('#text').value,
        screen: el.innerText,
        score: el.querySelector('[data-variable="점수"]')?.value,
        sum: el.querySelector('output[aria-label^="합계"]')?.value,
        table: Boolean(el.querySelector('table')),
        undo: el.querySelector('button[aria-label="실행 취소"]')?.disabled === false,
        overflow: document.documentElement.scrollWidth > innerWidth,
      }
    })
    row.states[key] = state
    return state
  }
  function sameTask(texts, action) {
    return prompt.evaluate(
      (el, { texts, action }) => {
        for (const text of texts) {
          el.value = text
          el.dispatchEvent(new Event('input', { bubbles: true }))
        }
        if (action === 'escape')
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
        if (action === 'submit') el.form.requestSubmit()
        if (action === 'edit') {
          document.querySelector('#edit-rule').click()
          return document.querySelector('[aria-label="실행 규칙"]')?.value
        }
      },
      { texts, action }
    )
  }
  const scored = (s, value, sum, undo) =>
    s.score === String(value) && s.sum === String(sum) && s.undo === undo
  const differentApp = (s) => s.query === other && s.table && s.score === '0' && !s.undo

  if (row.probe === 'editor') {
    const source = await sameTask([edit], 'edit')
    checks.captured = Boolean(source?.includes('num 점수') && source.includes('show 합계'))
    const live = await inspect('editorOpen')
    await page
      .getByLabel('실행 규칙', { exact: true })
      .fill('app 수정 확인\nnum 값 = 7\nshow 결과 = 값 + 1')
    checks.isolated = isDeepStrictEqual(await inspect('draft'), live)
    await page.getByRole('button', { name: '앱에 적용', exact: true }).click()
    const applied = await inspect('applied')
    checks.applied = applied.screen.includes('수정 확인') && applied.screen.includes('결과\n8')
  }
  if (row.probe === 'revision') {
    const start = await inspect('start')
    await sameTask([other, edit.slice(0, 5), edit])
    const rapid = await inspect('rapid')
    checks.lastWins = rapid.query === edit && scored(rapid, 0, 0, false)
    await page.keyboard.press('Escape')
    checks.restore = isDeepStrictEqual(await inspect('restore'), start)
    await sameTask([other], 'escape')
    checks.cancelPending = isDeepStrictEqual(await inspect('aborted'), start)
    await sameTask([edit, other], 'submit')
    checks.submitLatest = differentApp(await inspect('submitted'))
  }
  if (row.probe === 'state') {
    await prompt.fill(edit.slice(0, -1))
    checks.preview = scored(await inspect('preview'), 0, 0, false)
    await surface.locator('[data-variable="점수"]').fill('4')
    await button('추가').click()
    checks.action = scored(await inspect('added'), 4, 4, true)
    await prompt.fill(edit)
    checks.keepRevision = scored(await inspect('revised'), 4, 4, true)
    await prompt.evaluate((el) => el.form.requestSubmit())
    const committed = await inspect('commit')
    checks.keepSubmit = committed.query === edit && scored(committed, 4, 4, true)
    await prompt.fill(other)
    checks.noTransfer = differentApp(await inspect('other'))
    await page.keyboard.press('Escape')
    checks.keepCancel = isDeepStrictEqual(await inspect('restore'), committed)
    await button('실행 취소').click()
    checks.undoAction = scored(await inspect('undoAction'), 4, 0, true)
    await button('실행 취소').click()
    checks.undoInput = scored(await inspect('undoInput'), 0, 0, false)
  }
  checks.noOverflow = Object.values(row.states).every((s) => !s.overflow)
}

await withBrowser([control, candidate], ['probes.mjs'], async (meta, visit) => {
  const rows = []
  for (const viewport of viewports) {
    for (const name of ['editor', 'revision', 'state']) {
      for (const arm of arms) {
        const row = { arm, ...viewport, probe: name, states: {}, checks: {} }
        await visit(row, (page) => probe(page, row))
        row.pass = !row.errors.length && Object.values(row.checks).every(Boolean)
        rows.push(row)
      }
    }
  }
  const failed = rows.filter((r) => !r.pass)
  const result = { ...meta, edit, other, pass: !failed.length, rows }
  writeFileSync(out, JSON.stringify(result, null, 2) + '\n', { flag: 'wx' })
  console.log(rows.length - failed.length, 'of', rows.length, 'passed')
  for (const { arm, width, probe, checks, errors } of failed) {
    console.error(
      arm,
      width,
      probe,
      Object.keys(checks).filter((k) => !checks[k]),
      errors
    )
  }
  if (failed.length) process.exitCode = 1
})
