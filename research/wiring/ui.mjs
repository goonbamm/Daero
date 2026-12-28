// Repeat the two credited build interactions offline, separate from timing.
import { chromium } from 'playwright'
import { readFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8')
const goals = JSON.parse(read('targeted.json'))
const html = readFileSync('dist/Daero-wiring.html')
assert.equal(createHash('sha256').update(html).digest('hex'), read('frozen.sha256').split(' ')[0])
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
const results = []
if (process.argv[2]) mkdirSync(process.argv[2], { recursive: true })
try {
  for (const width of [360, 1280]) {
    for (const id of ['T01', 'T07']) {
      const page = await browser.newPage({
        offline: true,
        viewport: { width, height: 960 },
        locale: 'ko-KR',
        reducedMotion: 'reduce',
      })
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      page.setDefaultTimeout(3500)
      await page.setContent(html.toString())
      await page.locator('#text').fill(goals.find((g) => g.id === id).text)
      await page.locator('#text').evaluate((node) => node.form.requestSubmit())
      const root = page.locator('#surface')
      const field = (k, v) => root.locator('[data-variable="' + k + '"]').fill(String(v))
      const click = (name) => root.getByRole('button', { name, exact: true }).click()
      const route = await page.locator('#route').innerText()
      const observed = []
      if (id === 'T01') {
        assert.match(route, /Wiring Transformer/)
        await field('분류', '독서 모임')
        for (const v of [20, 40, 80, 0]) {
          await field('분', v)
          await click('추가')
        }
        const mean = async () =>
          Number(await root.locator('table').first().locator('td').last().innerText())
        observed.push(await mean())
        await root.locator('button.pg-cell').last().click()
        await field('분', 12)
        await click('추가')
        observed.push(await mean())
        assert.deepEqual(observed, [25, 28])
      } else {
        assert.doesNotMatch(route, /Wiring Transformer/)
        for (const n of [9500, 10000, 10500, 10500, 8000]) {
          await field('입력_금액', n)
          await click('기록')
        }
        const count = async () =>
          Number(await root.locator('output[aria-label="건수"]').innerText())
        observed.push(await count())
        await root.locator('button.pg-cell').nth(1).click()
        await field('입력_금액', 10001)
        await click('수정 저장')
        observed.push(await count())
        assert.deepEqual(observed, [2, 3])
      }
      assert.deepEqual(errors, [])
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
      if (process.argv[2])
        await page.screenshot({
          path: process.argv[2] + '/' + id + '-' + width + '.png',
          fullPage: true,
        })
      results.push({ id, width, route, observed, screen: await root.innerText() })
      await page.close()
    }
  }
} finally {
  await browser.close()
}
console.log(JSON.stringify(results, null, 2))
