// Recreate the README with the exact self-contained build served by Pages.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  const page = await browser.newPage({
    locale: 'ko-KR',
    offline: true,
    viewport: { width: 1350, height: 834 },
    reducedMotion: 'reduce',
  })
  await page.setContent(await readFile('dist/index.html', 'utf8'))
  const app = page.locator('#surface')
  await app.getByLabel('금액 원', { exact: true }).fill('90000')
  await app.getByRole('button', { name: '저축' }).click()
  assert.deepEqual(await app.locator('output').allTextContents(), [
    '90,000',
    '360,000',
    '4,000',
    '20%',
  ])
  // Keep machine-dependent timings out of the illustration.
  await page.evaluate(() => {
    document.getElementById('metric').hidden = true
    document.activeElement.blur()
  })
  await page.mouse.move(0, 0)
  await page.screenshot({ path: 'docs/media/daero.png', animations: 'disabled' })
} finally {
  await browser.close()
}
