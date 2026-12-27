import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
try {
  const page = await browser.newPage({ offline: true, locale: 'ko-KR' })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url())
  })
  page.setDefaultTimeout(6000)
  await page.setContent(await readFile('dist/Daero-sprint.html', 'utf8'))
  const data = JSON.parse(await page.textContent('#data'))
  assert.deepEqual(
    data.map((r) => r.name),
    ['before', 'after', 'blind-before', 'blind-after']
  )
  assert.match(await page.title(), /^Daero · /)
  for (const width of [320, 768, 1240]) {
    await page.setViewportSize({ width, height: 810 })
    for (const [set, pair, n] of [
      ['dev', data.slice(0, 2), 16],
      ['blind', data.slice(2), 8],
    ]) {
      await page.click('[data-set=' + set + ']')
      assert.equal(await page.getAttribute('[aria-pressed=true]', 'data-set'), set)
      assert.equal(await page.locator('details').count(), n)
      assert.equal(await page.locator('#history').isVisible(), set === 'blind')
      if (set === 'blind') assert.match(await page.textContent('#history'), /\d+차 \d+\/8/)
      for (const [i, run] of pair.entries()) {
        const article = page.locator('article').nth(i)
        const timely = run.rows.filter((r) => r.timely).length
        const eventual = run.rows.filter((r) => r.passed).length
        assert.deepEqual(await article.locator('dd').allTextContents(), [
          timely + ' / ' + n,
          eventual + ' / ' + n,
          String(n - eventual),
        ])
        assert.equal(await article.locator('.badge').textContent(), run.met ? '목표 달성' : '목표 미달')
        const badges = page.locator('summary .badge:nth-child(' + (i + 2) + ')')
        assert.equal(await badges.and(page.locator('.good')).count(), timely)
        assert.equal(await badges.and(page.locator('.late')).count(), eventual - timely)
        assert.equal(await badges.and(page.locator('.miss')).count(), n - eventual)
      }
      const index = Math.max(
        0,
        pair[0].rows.findIndex((r) => !r.passed)
      )
      const entry = page.locator('details').nth(index)
      await entry.locator('summary').click()
      assert.ok(await entry.locator('.detail').isVisible())
      assert.ok((await entry.locator('summary').textContent()).includes(pair[0].rows[index].request))
      for (const [i, run] of pair.entries()) {
        const row = run.rows[index]
        const part = entry.locator('section').nth(i)
        assert.equal(await part.locator('.transcript').textContent(), row.transcript || '기록 없음')
        const times = await part.locator('.time dd').allTextContents()
        const expected = [row.firstLag, row.lag, row.finalLag]
        assert.deepEqual(
          times.map((s) => (s === '—' ? null : Number(s))),
          expected.map((v) => (v == null ? null : Number(v.toFixed(1))))
        )
        assert.equal(await part.locator('.fields dd').count(), row.terminal?.length ?? 0)
      }
      await page.evaluate(() =>
        document.querySelectorAll('details').forEach((d) => (d.open = true))
      )
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        'Horizontal overflow at ' + width + ' px'
      )
    }
  }
  assert.deepEqual(errors, [])
  console.log('Verified offline sprint scores, utterances, timing and layouts at three widths')
} finally {
  await browser.close()
}
