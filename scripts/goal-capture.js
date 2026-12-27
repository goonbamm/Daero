// Capture a real running app after a deposit. Measurements are reported
// from the separate trials, never from this illustration.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 1120 },
    offline: true,
    locale: 'ko-KR',
    reducedMotion: 'reduce',
  })
  await page.setContent(await readFile('dist/index.html', 'utf8'))
  await page.waitForSelector('#surface .program')
  await page.locator('#metric').evaluate((node) => {
    node.hidden = true
  })
  await page.locator('#surface').getByLabel('금액 원', { exact: true }).fill('45000')
  const save = page.locator('#surface .pg-actions').getByRole('button', { name: '저축' })
  await save.click()
  await save.blur()
  await page.mouse.move(20, 20)
  const outputs = await page.locator('#surface output').allTextContents()
  for (const amount of ['45,000', '405,000', '4,500']) assert.ok(outputs.includes(amount))
  await mkdir('docs/media', { recursive: true })
  await page.screenshot({
    path: 'docs/media/goals.jpg',
    quality: 90,
    fullPage: true,
    animations: 'disabled',
  })
} finally {
  await browser.close()
}
