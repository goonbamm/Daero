import { chromium } from 'playwright'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
})
try {
  for (const width of [1280, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 950 }, offline: true })
    page.setDefaultTimeout(10000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    const url = 'http://127.0.0.1:8081/'
    await page.route(url, (r) =>
      r.fulfill({ body: fs.readFileSync(process.argv[2]), contentType: 'text/html; charset=utf-8' })
    )
    await page.goto(url)
    for (const [field, value] of Object.entries({ 원가: '23000', 배송비: '3500', 쿠폰: '5000' }))
      await page.locator('[data-variable="' + field + '"]').fill(value)
    assert.equal((await page.innerText('#view output')).replaceAll(',', ''), '21500')
    await page.screenshot({ path: 'cpu-' + width + '.png', fullPage: true })
    for (const [button, n] of [
      ['free', 6],
      ['short', 3],
    ]) {
      await page.click('#' + button)
      for (const k of ['smol', 'q25', 'q3', 'gemma']) {
        await page.selectOption('#model', k)
        for (let i = 0; i < n; i++) {
          await page.selectOption('#case', String(i))
          assert.equal(
            await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
            true
          )
          assert((await page.innerText('#goal')).trim())
        }
      }
    }
    await page.selectOption('#model','q25')
    await page.selectOption('#case','0')
    await page.locator('[data-variable="밑변"]').fill('7')
    await page.locator('[data-variable="높이"]').fill('5')
    assert.equal(await page.innerText('#view output'),'17.5')
    assert.deepEqual(errors, [])
    console.log(width, '36 outputs, Qwen3 price app OK')
    await page.close()
  }
} finally {
  await browser.close()
}
