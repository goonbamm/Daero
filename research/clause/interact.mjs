// node interact.mjs /path/to/Daero-Clause.html [graded.json]
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const html = readFileSync(process.argv[2] ?? 'Daero-Clause.html')
const items = JSON.parse(readFileSync(process.argv[3] ?? 'graded.json', 'utf8'))
const dev = items.find((x) => x.development === true && x.tests?.length)
assert(dev, 'A development example with input tests is required')
const alertCase =
  dev.tests.find(({ inputs, alert }) => alert && Object.values(inputs).every((n) => n !== 0)) ??
  dev.tests.find(({ inputs, alert }) => alert && Object.values(inputs).some((n) => n !== 0))
assert(alertCase, 'Provide an alert test with nonzero inputs for the screenshot')
const fmt = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 8 })
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
})
try {
  for (const width of [1280, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, offline: true })
    const errors = []
    page.on('pageerror', (err) => errors.push(String(err)))
    const url = 'http://127.0.0.1:8081/'
    await page.route(url, (route) =>
      route.fulfill({ body: html, contentType: 'text/html; charset=utf-8' })
    )
    await page.goto(url + '#' + encodeURIComponent(String(dev.id)))
    assert.match(await page.textContent('#name'), /개발 예시 · 평가 제외/)
    assert.equal(await page.textContent('#request'), dev.text)
    await page.fill('#prompt', dev.text)
    await page.click('#generate')
    assert.equal(new URL(page.url()).hash, '#live')
    assert.equal(await page.textContent('#source'), dev.src)
    assert.equal(await page.textContent('#status'), '미평가')

    const fields = page.locator('#app input[data-variable]')
    const names = await fields.evaluateAll((els) => els.map((el) => el.dataset.variable))
    const output = page.locator('#app output').first()
    const notice = page.locator('#app .pg-alert').first()
    assert(await output.isVisible())
    assert.equal(await notice.count(), 1)
    for (const test of dev.tests) {
      const { inputs, expected, alert } = test
      for (const [name, value] of Object.entries(inputs)) {
        const i = names.indexOf(name)
        assert(i >= 0, 'Missing input ' + name)
        const field = fields.nth(i)
        await field.fill(String(value))
        assert.notEqual(await field.getAttribute('aria-invalid'), 'true')
        await field.blur()
        assert.equal(await field.inputValue(), String(value))
      }
      assert.equal(await output.innerText(), fmt.format(expected))
      assert.equal(await notice.isVisible(), alert)
      assert.equal(Boolean((await notice.textContent()).trim()), alert)
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
        false
      )
      if (test === alertCase) {
        await page.screenshot({ path: 'clause-interact-' + width + '.png', fullPage: true })
      }
    }
    assert.deepEqual(errors, [])
    await page.close()
    console.log(width, dev.tests.length, 'live input/output and alert tests passed')
  }
} finally {
  await browser.close()
}
