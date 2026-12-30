// Exercise the real saved interface against the three blind positives.
// Kept out of the application bundle and the benchmark inference process.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { read, lines } from './blind/common.mjs'
const markup = read(process.argv[2])
const rows = lines(read(new URL('./results/free/grades.jsonl', import.meta.url))).filter(
  (r) => r.compose.hit
)
const run = JSON.parse(read(new URL('./results/free/capture.json', import.meta.url)))
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
})
try {
  for (const width of [390, 1280]) {
    for (const { id, text } of rows) {
      const page = await browser.newPage({ viewport: { width, height: 840 }, offline: true })
      page.setDefaultTimeout(4000)
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      await page.setContent(markup)
      const surface = page.locator('#surface')
      await page.locator('#text').fill(text)
      await page.locator('#prompt .primary').click()
      await page.locator('#code').click()
      const shown = JSON.parse(await page.locator('dialog pre').innerText())
      assert.deepEqual(shown, run.answers[id].compose, id)
      await page.locator('#close').click()
      const click = (name) => surface.getByRole('button', { name, exact: true }).click()
      const fill = (field, value) => surface.getByLabel(field, { exact: true }).fill(value)
      if (id === 'F01') {
        for (let j = 0; j < 3; j++) await click('한 번 추가')
        await surface.getByText('3', { exact: true }).first().waitFor()
      } else if (id === 'F29') {
        await fill('목표량', '1')
        await fill('재료', '김치')
        await fill('원래양', '240')
        await fill('단위', 'g')
        await click('추가')
        await surface.locator('tbody').getByText('60', { exact: true }).waitFor()
        await fill('목표량', '6')
        await surface.locator('tbody').getByText('360', { exact: true }).waitFor()
      } else if (id === 'F21') {
        for (const [s, t] of [
          ['A 발송', '2026-02-04'],
          ['B 발송', '2026-02-02'],
        ]) {
          await fill('일정', s)
          await fill('마감일', t)
          await click('추가')
        }
        const orders = surface.locator('.pg-list button')
        assert.match(await orders.first().innerText(), /B 발송/)
        await orders.first().click()
        assert.match(await orders.first().innerText(), /A 발송/)
      } else assert.fail(id)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
      assert.deepEqual(errors, [])
      console.log('PASS', width, id)
      await page.close()
    }
  }
} finally {
  await browser.close()
}
