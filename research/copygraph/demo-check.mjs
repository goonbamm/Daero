import { chromium } from 'playwright'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
})
try {
  for (const width of [1280, 390]) {
    const p = await browser.newPage({ viewport: { width, height: 870 }, offline: true })
    const url = 'http://127.0.0.1:8081/'
    await p.route(url, (r) =>
      r.fulfill({ body: fs.readFileSync(process.argv[2]), contentType: 'text/html; charset=utf-8' })
    )
    await p.goto(url)
    for (const [id, checks] of Object.entries({
      33: [
        [12, 20, false],
        [13, 21, true],
      ],
      35: [
        [7, 6],
        [4, -3],
      ],
      36: [
        [10, 5, true],
        [12, 6, false],
      ],
      38: [
        [2, 2],
        [14, 5],
      ],
      39: [
        [9, 27, false],
        [10, 30, true],
      ],
    })) {
      await p.goto(url + '#' + id)
      await p.waitForFunction((id) => document.querySelector('#index').innerText === id, id)
      for (const [input, output, alert] of checks) {
        await p.locator('#app input').fill(String(input))
        assert.equal(await p.locator('#app output').last().innerText(), String(output))
        if (alert != null) assert.equal(await p.locator('#app .pg-alert').isVisible(), alert)
      }
      if (id === '33')
        await p.screenshot({ path: 'Daero-CopyGraph-' + width + '.png', fullPage: true })
    }
    console.log(width, '10 scenario checks passed')
    await p.close()
  }
} finally {
  await browser.close()
}
