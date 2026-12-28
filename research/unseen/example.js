// Revisit a success after scoring. Only the request goes into the demo.
// Save an empty standalone app, and show an independent worked example.
import { readFile, copyFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { readRows } from '../fields/study.js'

const { request } = readRows('research/unseen/cases3/records.jsonl').find((g) => g.id === 'k19')
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  const ctx = await browser.newContext({
    locale: 'ko-KR',
    offline: true,
    reducedMotion: 'reduce',
    viewport: { width: 1140, height: 970 },
  })
  const page = await ctx.newPage()
  await page.setContent(await readFile('dist/index.html', 'utf8'))
  await page.fill('#text', request)
  await page.press('#text', 'Enter')
  const app = page.locator('#surface')
  const input = (name) => app.getByLabel(name, { exact: true })
  const value = () => app.locator('output').innerText()
  for (const [amount, account, changes] of [
    [240000, '봄기획', 1],
    [500000, '봄기획', 3],
    [120000, '여름기획', 2],
    [320000, '봄기획', 2],
  ]) {
    await input('입력 작업비').fill(String(amount))
    await input('입력 의뢰처').fill(account)
    await input('입력 수정 횟수').fill(String(changes))
    await app.getByRole('button', { name: '기록', exact: true }).click()
  }
  assert.equal(await value(), '280,000')
  await page.evaluate(() => document.activeElement.blur())
  await page.mouse.move(1, 1)
  await app
    .locator('.program')
    .screenshot({ path: 'research/unseen/k19.png', animations: 'disabled' })
  await input('이하 수정 횟수').fill('3')
  assert.equal(await value(), '353,333.33333333')
  await page.click('#code')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'HTML 저장' }).click()
  const file = await (await download).path()
  const exported = await ctx.newPage()
  await exported.setContent(await readFile(file, 'utf8'))
  assert.equal(await exported.locator('.pg-list button').count(), 0)
  assert.equal(await exported.getByLabel('이하 수정 횟수', { exact: true }).inputValue(), '2')
  await copyFile(file, 'dist/Daero-k19.html')
  console.log('Verified example and exported dist/Daero-k19.html')
} finally {
  await browser.close()
}
