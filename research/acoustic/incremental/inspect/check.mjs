import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'

const [path, stem] = process.argv.slice(2)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  const page = await browser.newPage({
    locale: 'ko-KR',
    viewport: { width: 1272, height: 920 },
    offline: true,
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', () => errors.push('Unexpected request'))
  await page.setContent(readFileSync(path, 'utf8'))
  const q = (id) => page.locator('#' + id)
  const count = await page.locator('#summary tr').count()
  assert([5, 6].includes(count), JSON.stringify(errors))
  assert.equal(await page.locator('#list button').count(), 180)
  await q('filter').selectOption('novel')
  assert.equal(await page.locator('#list button').count(), 24)
  const first = await q('title').innerText()
  await q('next').click()
  assert.notEqual(await q('title').innerText(), first)
  await q('prev').click()
  assert.equal(await q('title').innerText(), first)
  await page.locator('.metric button').last().click()
  assert.match(await q('selected').innerText(), /문자 모델/)
  await q('play').click()
  await page.waitForFunction(
    () =>
      Number(document.querySelector('#time').value) > 125 &&
      document.querySelector('#play').textContent === '멈춤'
  )
  await q('play').click()
  await q('query').fill('empty-result-unmatched')
  assert(await q('empty').isVisible())
  await q('query').fill('')
  await q('filter').selectOption('positive')
  assert.equal(await page.locator('#list button').count(), 120)
  await q('filter').selectOption('outside')
  assert.equal(await page.locator('#list button').count(), 60)
  await q('filter').selectOption('all')
  await page.locator('.metric button').first().click()
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
  assert(await fits())
  if (stem) await page.screenshot({ path: stem + '.png', fullPage: true })
  await page.setViewportSize({ width: 360, height: 800 })
  assert(await fits())
  assert(await q('quick').isVisible())
  await q('quick').selectOption({ index: 8 })
  assert.match(await q('ident').innerText(), /^009/)
  if (stem) await page.screenshot({ path: stem + '-phone.png', fullPage: true })
  assert.deepEqual(errors, [])
  console.log('Offline slider, filters, route selection, narrow layout and isolation OK', count)
} finally {
  await browser.close()
}
