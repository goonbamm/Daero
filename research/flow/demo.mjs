// Exercise an existing development contrast through the actual standalone UI.
import { readFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
const goal = JSON.parse(readFileSync(new URL('contrast.json', import.meta.url))).find(
  (v) => v.variant === '수정'
)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  for (const width of [1280, 360]) {
    const page = await browser.newPage({
      viewport: { width, height: 860 },
      reducedMotion: 'reduce',
      offline: true,
    })
    page.setDefaultTimeout(3000)
    await page.setContent(readFileSync('dist/Daero-flow.html', 'utf8'))
    await page.fill('#text', goal.text)
    await page.locator('#text').evaluate((el) => el.form.requestSubmit())
    const surface = page.locator('#surface')
    assert.match(await page.locator('#route').innerText(), /Flow Transformer/)
    for (const { actions, expected } of goal.cases) {
      for (const [op, label, value] of actions) {
        if (op === 'set')
          await surface.locator('[data-variable="' + label + '"]').fill(String(value))
        else if (value != null)
          await surface.locator('.pg-list').first().getByRole('button').nth(value).click()
        else await surface.getByRole('button', { name: label, exact: true }).click()
      }
      const values = await surface.locator('.pg-value').allInnerTexts()
      for (const [key, value] of Object.entries(expected)) {
        if (Array.isArray(value))
          assert.deepEqual(
            await surface.locator('.pg-list').last().getByRole('button').allInnerTexts(),
            value.map((row) => row.join(' · '))
          )
        else
          assert(
            values.some((s) => s.split('\n')[0] === key && s.split('\n')[1] === String(value)),
            JSON.stringify(values)
          )
      }
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    }
    console.log(width, await surface.innerText())
    if (process.argv[2]) {
      mkdirSync(process.argv[2], { recursive: true })
      await page.screenshot({ path: process.argv[2] + '/edit-' + width + '.png', fullPage: true })
    }
    await page.close()
  }
} finally {
  await browser.close()
}
