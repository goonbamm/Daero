import { chromium } from 'playwright'
import fs from 'node:fs'
const b = await chromium.launch({ executablePath: '/usr/bin/chromium' })
try {
  for (let width of [1300, 390]) {
    const p = await b.newPage({ viewport: { width, height: 900 }, offline: true })
    await p.route('http://127.0.0.1:8081/', (r) =>
      r.fulfill({ body: fs.readFileSync(process.argv[2]), contentType: 'text/html; charset=utf-8' })
    )
    await p.goto('http://127.0.0.1:8081/#84')
    const snap = async (name) =>
      p.screenshot({ path: './Daero-' + width + '-' + name + '.png', fullPage: true })
    for (const mode of ['original', 'dsl', 'dag', 'prefix']) {
      await p.click('[data-mode=' + mode + ']')
      await p.locator('.pg-grid button').nth(4).click()
      console.log(mode, await p.locator('#app output').innerText())
    }
    await p.reload()
    await snap('open')
    await p.locator('.pg-grid button').nth(4).click()
    console.log(width, await p.locator('#app output').innerText())
    await p.click('#code')
    await snap('code')
    await p.click('#code')
    await p.click('#browse')
    await p.fill('#search', '스도쿠')
    await p.locator('#list button').first().click()
    await snap('sudoku')
    await p.close()
  }
} finally {
  await b.close()
}
