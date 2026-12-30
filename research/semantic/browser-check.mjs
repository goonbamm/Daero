// Optional browser check for the real CPU pipeline, entirely on loopback.
import { once } from 'node:events'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
import { demoServer } from './serve.mjs'
import { createSemantic } from './planner.mjs'
import assert from 'node:assert/strict'
const folder = process.argv[2]
mkdirSync(folder)
const server = await demoServer(createSemantic())
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const url = 'http://127.0.0.1:' + server.address().port
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium' })
  for (const width of [390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 930 } })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.route('**/*', (route) =>
      new URL(route.request().url()).origin === url ? route.continue() : route.abort()
    )
    page.setDefaultTimeout(5000)
    await page.goto(url)
    const surface = page.locator('#surface')
    await surface.locator('button:enabled').first().waitFor()
    const before = await surface.innerText()
    await surface.getByRole('button', { name: '팀1 +1' }).click()
    assert.notEqual(await surface.innerText(), before)
    await page.screenshot({ path: folder + '/' + width + '.png', fullPage: true })
    if (width === 390) {
      await page.locator('#code').click()
      const result = page.waitForEvent('download')
      await page.getByText('HTML 저장', { exact: true }).click()
      await (await result).saveAs(folder + '/example.html')
      await page.locator('#close').click()
    }
    const input = page.locator('#text')
    for (const [txt, match] of [
      ['달걀 삶을 때 딱 8분만 재 줘', '08:00'],
      ['소모임에서 걷은 돈을 적고 멤버 단위로 합쳐 봐야겠어', '멤버'],
    ]) {
      await input.fill(txt)
      const next = page.waitForResponse((r) => r.url().endsWith('/plan'))
      await input.press('Enter')
      const { path, specs } = await (await next).json()
      await surface.getByText(match, { exact: false }).first().waitFor()
      assert.ok(specs.length)
      console.log(width, path, specs[0].type, match)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
    }
    assert.deepEqual(errors, [])
    await page.close()
  }
} finally {
  await browser?.close()
  server.close()
  server.closeAllConnections()
}
