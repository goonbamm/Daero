import { chromium } from 'playwright'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const data = JSON.parse(fs.readFileSync(process.argv[3] || 'graded.json'))
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
})
try {
  for (const width of [1280, 390]) {
    const p = await browser.newPage({ viewport: { width, height: 900 }, offline: true })
    const errors = []
    p.on('pageerror', (e) => errors.push(String(e)))
    const url = 'http://127.0.0.1:8081/'
    await p.route(url, (r) =>
      r.fulfill({ body: fs.readFileSync(process.argv[2]), contentType: 'text/html; charset=utf-8' })
    )
    await p.goto(url)
    const snap = (name) =>
      p.screenshot({ path: 'copygraph-' + name + '-' + width + '.png', fullPage: true })
    await snap('saved')
    for (const item of data) {
      await p.fill('#prompt', item.text)
      await p.click('#generate')
      assert.equal(await p.textContent('#request'), item.text)
      assert.equal(await p.textContent('#source'), item.src || '생성된 코드가 없습니다.')
      if (item.src) assert.equal(await p.locator('#app .program').count(), 1)
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
    }
    const dev = JSON.parse(fs.readFileSync('dev.json'))
    await p.fill('#prompt', dev[0])
    await p.click('#generate')
    const fields = p.locator('#app input')
    assert.equal(await fields.count(), 2)
    await fields.nth(0).fill('36')
    await fields.nth(1).fill('44')
    assert.equal(await p.locator('#app output').first().innerText(), '80')
    assert.equal(await p.locator('.pg-alert').isVisible(), false)
    await fields.nth(1).fill('45')
    assert.equal(await p.locator('#app output').first().innerText(), '81')
    assert.equal(await p.locator('.pg-alert').isVisible(), true)
    await snap('live')
    await p.click('#details')
    await snap('graph')
    assert.deepEqual(errors, [])
    await p.close()
    console.log(width, data.length, 're-generated, verified development example')
  }
} finally {
  await browser.close()
}
