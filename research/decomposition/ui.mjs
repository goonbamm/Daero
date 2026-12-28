// Post-study interaction check on the graph build, independent of VM replay.
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const goals = JSON.parse(readFileSync(new URL('held.json', import.meta.url)))
const html = readFileSync('dist/Daero-graph.html')
assert.equal(
  createHash('sha256').update(html).digest('hex'),
  '805f22cca37fea1030b3c8ede56428273b1a585e050bf1b92091ed9fa64dc556'
)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const results = []
try {
  for (const width of [360, 1280]) {
    const page = await browser.newPage({
      offline: true,
      viewport: { width, height: 960 },
      locale: 'ko-KR',
      reducedMotion: 'reduce',
    })
    page.setDefaultTimeout(4000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    const root = page.locator('#surface')
    const field = (key, v) => root.locator('[data-variable="' + key + '"]').fill(String(v))
    const button = (name) => root.getByRole('button', { name, exact: true })
    const out = async (key) =>
      (await root.locator('output[aria-label="' + key + '"]').innerText())
        .replaceAll(',', '')
        .trim()
    for (const id of ['H01', 'H02', 'H04']) {
      await page.goto('about:blank')
      await page.setContent(html.toString())
      await page.locator('#text').fill(goals.find((g) => g.id === id).text)
      await page.locator('#text').evaluate((node) => node.form.requestSubmit())
      assert.match(await page.locator('#route').innerText(), /Graph Transformer/)
      if (id === 'H01') {
        for (const item of ['양말', '충전기']) {
          await field('항목', item)
          await button('추가').click()
        }
        await field('항목', '양말')
        assert.ok(await button('추가').isDisabled())
        await field('항목', '')
        const toggle = root.locator('button.pg-cell').filter({ hasText: /[○✓].*양말/ })
        await toggle.click()
        const table = root.locator('table')
        assert.match(await table.innerText(), /충전기/)
        assert.doesNotMatch(await table.innerText(), /양말/)
        await toggle.click()
        assert.match(await table.innerText(), /양말/)
      } else if (id === 'H02') {
        for (const item of ['민지', '지호', '수현']) {
          await field('항목', item)
          await button('추가').click()
        }
        const drawn = new Set()
        for (const remaining of [2, 1, 0]) {
          await button('중복 없이 추첨').click()
          drawn.add(await out('추첨 결과'))
          assert.equal(await out('남은 후보'), String(remaining))
        }
        assert.deepEqual([...drawn].sort(), ['민지', '지호', '수현'].sort())
        assert.ok(await button('중복 없이 추첨').isDisabled())
      } else {
        await field('예산', 20000)
        for (const [item, price, count, balance] of [
          ['사과', 1500, 4, 14000],
          ['우유', 2500, 2, 9000],
        ]) {
          await field('분류', item)
          await field('값', price)
          await field('수량', count)
          await button('추가').click()
          assert.equal(await out('잔액'), String(balance))
          assert.ok((await root.innerText()).replaceAll(',', '').includes(String(price * count)))
        }
      }
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
      assert.deepEqual(errors, [])
      if (process.argv[2])
        await page.screenshot({
          path: process.argv[2] + '/' + id + '-' + width + '.png',
          fullPage: true,
        })
      results.push({ id, width, screen: await root.innerText() })
    }
    await page.close()
  }
} finally {
  await browser.close()
}
console.log(JSON.stringify(results, null, 2))
