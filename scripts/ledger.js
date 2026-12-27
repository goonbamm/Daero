// Capture the linked expense example. All values below are fictitious.
import { chromium } from 'playwright'
import { once } from 'node:events'
import { mkdir } from 'node:fs/promises'
import { createApp } from '../server.js'
import assert from 'node:assert/strict'

const server = createApp({ ai: false }).listen(0, '127.0.0.1')
await once(server, 'listening')
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
  const page = await browser.newPage({ viewport: { width: 1152, height: 900 }, locale: 'ko-KR' })
  await page.goto('http://127.0.0.1:' + server.address().port)
  await page.fill('#text', '여섯 명 여행 가계부')
  await page.press('#text', 'Enter')
  for (const entry of [
    ['2026-05-02', '숙소', '245000'],
    ['2026-05-02', '기차', '126000'],
    ['2026-05-03', '시장 식비', '43000'],
  ]) {
    for (const [i, value] of entry.entries())
      await page.locator('.tracker input').nth(i).fill(value)
    await page.click('.tracker .primary')
  }
  assert.equal(await page.textContent('.split strong'), '1인당 69,000원')
  await page.locator('.tracker h2').click()
  await page.evaluate(() => window.scrollTo(0, 0))
  await mkdir('docs/media', { recursive: true })
  await page.screenshot({ path: 'docs/media/ledger.jpg', fullPage: true, quality: 90 })
} finally {
  await browser?.close()
  server.close()
  server.closeAllConnections()
}
