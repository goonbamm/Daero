import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  const page = await browser.newPage({ offline: true, locale: 'ko-KR' })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url())
  })
  await page.setContent(await readFile('dist/Daero-compare.html', 'utf8'))
  page.setDefaultTimeout(6000)
  await page.waitForSelector('#summary tbody')
  assert.match(await page.title(), /^Daero · /)
  assert.match(await page.textContent('header'), /Daero/)
  const data = await page.evaluate(() => JSON.parse(document.getElementById('data').textContent))
  assert.equal(data.runs.length, 16)
  const fits = async () => {
    const [doc, win] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth])
    assert.ok(doc <= win + 1, 'overflow at ' + win + ' px: ' + doc)
  }
  for (const width of [320, 768, 1240]) {
    await page.setViewportSize({ width, height: 810 })
    await page.click('[data-mode=model]')
    await page.selectOption('#prompt', 'room')
    for (const key of ['passed', 'byLabel', 'independent']) {
      await page.selectOption('#policy', key)
      const count = data.runs.filter((r) => r.goal === 'room' && r[key]).length
      assert.equal(await page.locator('#table tbody .good').count(), count)
      assert.equal(await page.locator('#files details').count(), 4)
    }
    await page.locator('#files summary').first().click()
    await fits()
    await page.click('[data-mode=runtime]')
    for (const start of ['stress', 'main']) {
      await page.selectOption('#start', start)
      await page.selectOption('#fixture', 'roster')
      await page.selectOption('#arm', 'a2ui')
      await page.locator('#files summary').last().click()
      await fits()
      assert.equal(await page.locator('#table tbody tr').count(), 3)
      assert.ok((await page.textContent('#summary')).includes('/ ' + data[start].meta.rounds))
    }
    await page.click('[data-mode=speech]')
    await page.selectOption('#cohort', 'all')
    assert.equal(await page.locator('#table tbody tr').count(), 16)
    for (const [deadline, count] of [
      [0, 6],
      [250, 6],
      [500, 7],
      [60000, 8],
    ]) {
      await page.selectOption('#deadline', String(deadline))
      assert.equal(await page.locator('#table tbody .good').count(), count)
    }
    await page.selectOption('#deadline', '250')
    for (const [group, n, passed, final] of [
      ['familiar', 8, 6, 6],
      ['applied', 4, 0, 1],
      ['novel', 4, 0, 1],
    ]) {
      await page.selectOption('#cohort', group)
      assert.equal(await page.locator('#table tbody tr').count(), n)
      assert.equal(await page.locator('#table tbody .good').count(), passed)
      const [within, total] = await page
        .locator('#summary tbody tr:first-child td')
        .allTextContents()
      assert.equal(within, passed + ' / ' + n)
      assert.equal(total, final + ' / ' + n)
      await fits()
    }
  }
  assert.deepEqual(errors, [])
  console.log('Verified offline comparison tables, scoring modes and deadlines in three viewports')
} finally {
  await browser.close()
}
