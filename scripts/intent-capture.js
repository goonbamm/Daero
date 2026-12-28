// Exercise an ordinary sample in the standalone build, with no access to
// the planner or to reference queries. Capture before changing the filter.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  const context = await browser.newContext({
    locale: 'ko-KR',
    offline: true,
    reducedMotion: 'reduce',
    viewport: { width: 1140, height: 960 },
  })
  const page = await context.newPage()
  page.setDefaultTimeout(6000)
  const errors = []
  context.on('page', (p) => p.on('pageerror', (e) => errors.push(e.message)))
  await page.setContent(await readFile('dist/index.html', 'utf8'))
  await page.click('#other')
  await page.locator('#rules').getByRole('button', { name: '유리 공예', exact: true }).click()
  await page.click('#other')
  const app = page.locator('#surface')
  const fill = (label, value) => app.getByLabel(label, { exact: true }).fill(String(value))
  const rows = () => app.locator('table tbody td').allTextContents()
  for (const [name, material, thickness, weight] of [
    ['하린', '유리', 3, 240],
    ['도윤', '도자기', 6, 280],
    ['하린', '유리', 2, 215],
    ['소율', '유리', 4, 260],
  ]) {
    await fill('제작자', name)
    await fill('두께', thickness)
    await fill('무게', weight)
    await fill('재질', material)
    await app.getByRole('button', { name: '추가', exact: true }).click()
  }
  const glass = ['하린', '2.5', '240', '소율', '4', '260']
  assert.deepEqual(await rows(), glass)
  await page.evaluate(() => {
    document.getElementById('metric').hidden = true
    document.activeElement.blur()
    window.scrollTo(0, 0)
  })
  await page.mouse.move(0, 0)
  if (!process.argv.includes('--check')) {
    await app
      .locator('.program')
      .screenshot({ path: 'docs/media/composition.png', animations: 'disabled' })
  }
  await fill('일치 재질', '도자기')
  assert.deepEqual(await rows(), ['도윤', '6', '280'])
  assert.equal(await app.locator('.pg-list button').count(), 4)
  await fill('일치 재질', '유리')
  assert.deepEqual(await rows(), glass)
  await page.click('#follow')
  await page.getByRole('button', { name: '평균이 높은 순으로 보여 줘' }).click()
  assert.deepEqual(await rows(), [...glass.slice(3), ...glass.slice(0, 3)])
  assert.equal(await app.locator('.pg-list button').count(), 4)
  await page.click('#code')
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: 'HTML 저장' }).click()
  const file = await (await pending).path()
  const exported = await context.newPage()
  await exported.setContent(await readFile(file, 'utf8'))
  await exported.setViewportSize({ width: 340, height: 800 })
  assert.equal(await exported.getByLabel('일치 재질', { exact: true }).inputValue(), '유리')
  assert.equal(await exported.locator('.pg-list button').count(), 0)
  assert.ok(await exported.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  if (await page.locator('dialog[open]').count()) await page.keyboard.press('Escape')
  // A fresh request with the same columns must not inherit the other rows.
  await page.fill('#text', '재질이 금속인 컵만 제작자별로 두께 평균이랑 무게 최댓값을 보고 싶어')
  await page.press('#text', 'Enter')
  assert.equal(await app.getByLabel('일치 재질', { exact: true }).inputValue(), '금속')
  assert.equal(await app.locator('.pg-list button').count(), 0)
  assert.deepEqual(errors, [])
  console.log('Verified editable filters, two aggregates, preserved history and standalone export')
} finally {
  await browser.close()
}
