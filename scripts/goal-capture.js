// Capture real apps after a deposit and three observations. Measurements
// are reported from separate trials.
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
  await page.getByRole('button', { name: '대기 시간', exact: true }).click()
  const surface = page.locator('#surface')
  const add = surface.locator('.pg-actions button').first()
  for (const [cafe, minutes] of [
    ['느티', 12],
    ['파도', 15],
    ['느티', 20],
  ]) {
    await surface.getByLabel('카페', { exact: true }).fill(cafe)
    await surface.getByLabel('대기 시간', { exact: true }).fill(String(minutes))
    await add.click()
  }
  await add.blur()
  await page.mouse.move(20, 20)
  await page.locator('#metric').evaluate((node) => {
    node.hidden = true
  })
  assert.deepEqual(await surface.locator('tbody td').allTextContents(), [
    '파도',
    '1',
    '15',
    '느티',
    '2',
    '16',
  ])
  await page.screenshot({
    path: 'docs/media/questions.jpg',
    quality: 90,
    fullPage: true,
    animations: 'disabled',
  })
} finally {
  await browser.close()
}
