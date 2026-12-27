import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  const page = await browser.newPage({ offline: true })
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url())
  })
  const path = 'dist/Daero-study.html'
  if (process.env.TEST_FILE_URLS) await page.goto(pathToFileURL(path).href)
  else await page.setContent(await readFile(path, 'utf8'))
  await page.waitForSelector('#view input')
  assert.match(await page.title(), /^Daero · /)
  assert.match(await page.textContent('header'), /Daero/)
  await page.locator('#view input').fill('100')
  assert.equal(await page.textContent('#view output'), '212')
  // A valid early field exists before the complete program. Typing into it
  // should be reflected by the later projection.
  const scrub = (ms) =>
    page.locator('#time').evaluate((input, ms) => {
      input.value = String(ms)
      input.dispatchEvent(new Event('input'))
    }, ms)
  await scrub(0)
  assert.equal(await page.isVisible('#view input'), false)
  await scrub(8000)
  await page.locator('#view input').fill('20')
  await scrub(19000)
  assert.equal(await page.textContent('#view output'), '68')
  await page.selectOption('#mode', '1')
  assert.equal(await page.textContent('#outcome'), '동작 불일치')
  await page.locator('#view input').fill('100')
  assert.equal(await page.textContent('#view output'), '232')
  await page.selectOption('#mode', '0')
  await page.selectOption('#case', '6')
  await page.getByRole('button', { name: 'Add White' }).click()
  assert.equal(await page.textContent('#view [aria-label=Difference]'), '1')
  for (const width of [320, 390, 1366]) {
    await page.setViewportSize({ width, height: 820 })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  const results = await page.evaluate(() => {
    const data = JSON.parse(document.querySelector('#data').textContent)
    const outcomes = []
    function choose(id, n) {
      const element = document.querySelector(id)
      element.value = String(n)
      element.dispatchEvent(new Event('change'))
    }
    for (const [i, item] of data.entries()) {
      choose('#case', i)
      for (const [j, trial] of item.runs.entries()) {
        choose('#mode', j)
        const text = document.querySelector('#code').textContent
        const title = document.querySelector('#request').textContent
        outcomes.push(text === (trial.frames.at(-1)?.source ?? '') && title === item.request)
      }
    }
    return outcomes
  })
  if (!process.argv.includes('--partial')) assert.equal(results.length, 86)
  assert.ok(results.every(Boolean))
  assert.deepEqual(errors, [])
  console.log('Verified offline replay, scrub and interaction for', results.length, 'attempts')
} finally {
  await browser.close()
}
