// Replay every successful VM trace against the actual interactive renderer.
// The renderer gets only a normal program, never the expected table.
import { chromium } from 'playwright'
import { build } from 'esbuild'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { results } from '../research/purpose/cross-report.js'
import { checkRows } from '../research/purpose/cross-check.js'
import { readable } from '../public/program-view.js'

const bundle = await build({
  entryPoints: ['public/widgets.js'],
  bundle: true,
  format: 'iife',
  globalName: 'sdk',
  target: 'es2022',
  write: false,
})
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  const ctx = await browser.newContext({ locale: 'ko-KR', offline: true, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.setContent('<html lang="ko"><body><main></main></body></html>')
  await page.addStyleTag({
    content: readFileSync('public/widgets.css', 'utf8').replace("url('./valley.webp')", 'none'),
  })
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  for (const { rows, summary } of results()) {
    let checked = 0,
      comparisons = 0
    for (const [i, r] of rows.entries()) {
      if (!r.trace) continue
      const width = [360, 390, 768, 1280][i % 4]
      await page.setViewportSize({ width, height: 880 })
      await page.evaluate((source) => {
        window.view?.destroy()
        window.view = window.sdk.createRenderer(document.querySelector('main'))
        window.view.render([{ type: 'program', source }])
      }, r.source)
      const label = (k) => page.locator('main .pg-input').getByLabel(readable(k), { exact: true })
      const fill = async (k, v) => {
        const box = label(k)
        assert.ok(await box.isVisible(), r.id + ' hidden ' + k)
        await box.fill(String(v), { timeout: 1600 })
        assert.notEqual(await box.getAttribute('aria-invalid'), 'true', r.id + ' ' + k)
      }
      const cap = r.trace.find((x) => x.cap).cap
      assert.equal(+(await label(cap).inputValue()), r.goal.threshold, r.id)
      for (const step of r.trace) {
        if (step.fields) {
          for (const [k, v] of Object.entries(step.fields)) await fill(k, v)
          const button = page
            .locator('main .pg-actions')
            .getByRole('button', { name: step.button, exact: true })
          assert.ok(await button.isVisible())
          assert.equal(await button.isEnabled(), step.ok, r.id + ' duplicate behavior')
          if (step.ok) await button.click({ timeout: 2000 })
        } else {
          await fill(step.cap, step.threshold)
          const table = page.locator('main table.pg-table')
          assert.equal(await table.count(), 1, r.id)
          assert.ok(await table.isVisible())
          const actual = await table
            .locator('tbody tr')
            .evaluateAll((trs) =>
              trs
                .filter((t) => !t.querySelector('.pg-blank'))
                .map((t) => [...t.cells].map((v) => v.textContent.replaceAll(',', '')))
            )
          try {
            checkRows(r.goal, actual, step.rows)
          } catch (e) {
            throw Error(r.id + ' ' + e.message + ' ' + JSON.stringify({ step, actual }))
          }
          comparisons++
        }
      }
      checked++
    }
    assert.equal(checked, summary.passed)
    console.log(browser.version(), summary.name, checked, 'apps', comparisons, 'result tables')
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
